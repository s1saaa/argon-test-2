// ЕКРАНЪТ НА КООРДИНАТОРА (телефон или компютър)
// Вижда целия свят в 3D (без мъгла), къде е Аргон, кое е добро и кое лошо (според ролята си),
// и праща команди, посочва предмети и предава инструкциите на своята роля.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PhoneNetwork } from '../net/network.js';
import { ROLES } from '../shared/roles.js';
import { zoneById } from '../shared/layout.js';
import { createWorld } from '../world/world.js';
import { makeItem } from '../world/props.js';
import { initLoaders, loadCharacter } from '../characters/characters.js';

const $ = (id) => document.getElementById(id);
const net = new PhoneNetwork();
let myRole = null, state = null, view = null, connected = false, taken = [];

// ================= ВХОД =================
// Всеки играч избира ЕДНА свободна роля. Заетите роли са заключени.
$('code').value = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
function renderRoles() {
  $('roles').innerHTML = Object.values(ROLES)
    .map((r) => {
      const busy = taken.includes(r.id);
      return `<button class="role${busy ? ' taken' : ''}" data-role="${r.id}" style="--c:${r.color}" ${busy ? 'disabled' : ''}><b>${r.name}</b><small>${busy ? 'taken' : r.spirit}</small><span>${r.desc}</span></button>`;
    })
    .join('');
}
renderRoles();
$('roles').addEventListener('click', (e) => {
  const btn = e.target.closest('.role');
  if (!btn || btn.disabled) return;
  document.querySelectorAll('.role').forEach((b) => b.classList.toggle('picked', b === btn));
});
$('btn-join').addEventListener('click', join);

// свързва се веднага щом има код, за да види кои роли са заети
let connP = null;
function ensureConnection(code) {
  if (!connP) {
    connP = net.connect(code).then(() => { connected = true; net.send({ t: 'hello' }); })
      .catch((e) => { connP = null; throw e; });
  }
  return connP;
}
async function connectEarly() {
  const code = $('code').value.trim().toUpperCase();
  if (connected || code.length !== 4) return;
  status('Reaching through the runes…');
  try {
    await ensureConnection(code);
    status('');
  } catch {
    status('No game with this code yet. Check it and try again.');
  }
}
$('code').addEventListener('input', connectEarly);
connectEarly();

async function join() {
  const code = $('code').value.trim().toUpperCase();
  const role = document.querySelector('.role.picked')?.dataset.role;
  if (code.length !== 4) return status('Enter the 4-letter code from the headset.');
  if (!role) return status('Choose your role.');
  $('btn-join').disabled = true;
  if (!connected) {
    status('Reaching through the runes…');
    try {
      await ensureConnection(code);
    } catch {
      $('btn-join').disabled = false;
      return status('No game with this code. Check it and try again.');
    }
  }
  net.send({ t: 'join', role, name: $('name').value.trim() });
}
function enterGame(role) {
  myRole = role;
  const r = ROLES[role];
  document.documentElement.style.setProperty('--role', r.color);
  $('role-name').textContent = `${r.name} · ${r.spirit}`;
  $('screen-join').classList.add('hidden');
  $('screen-game').classList.remove('hidden');
  buildCommands();
  view = createView($('view'));
  goFullscreen();
}
function status(t) { $('join-status').textContent = t; }

// ================= СЪОБЩЕНИЯ =================
net.onMessage = (m) => {
  if (m.t === 'roles') { taken = m.taken; const picked = document.querySelector('.role.picked')?.dataset.role; renderRoles(); if (picked && !taken.includes(picked)) document.querySelector(`.role[data-role=${picked}]`)?.classList.add('picked'); }
  if (m.t === 'rejected') { taken = m.taken; renderRoles(); $('btn-join').disabled = false; status(m.reason + ' Choose another role.'); }
  if (m.t === 'welcome') { enterGame(m.role); buildKnowledge(m.knowledge); }
  if (m.t === 'state') { state = m; updateOverlay(); view?.sync(m); }
  if (m.t === 'msg') toast(m.text);
  if (m.t === 'end') $('end').classList.remove('hidden');
};
net.onClose = () => toast('Lost the connection to the headset. Reload the page.', 60000);

function toast(text, ms = 3500) {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.add('hidden'), ms);
}
function sent(btn) {
  navigator.vibrate?.(20);
  btn.classList.add('sent');
  setTimeout(() => btn.classList.remove('sent'), 350);
}

// ================= КОМАНДИ (само на моята роля) =================
function buildCommands() {
  const r = ROLES[myRole];
  $('quick').innerHTML = Object.entries(r.commands).map(([k, v]) => `<button data-k="${k}">${v}</button>`).join('');
  $('quick').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    net.send({ t: 'say', key: b.dataset.k });
    sent(b);
  };
  $('zones').innerHTML = r.places.map((z) => `<button data-z="${z}">${zoneById[z].name}</button>`).join('');
  $('zones').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    net.send({ t: 'go', zone: b.dataset.z });
    sent(b);
  };
  document.querySelector('.tabs').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
    $('tab-cmd').classList.toggle('hidden', b.dataset.tab !== 'cmd');
    $('tab-know').classList.toggle('hidden', b.dataset.tab !== 'know');
  };
}

function buildKnowledge({ role, tips, procedures }) {
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const r = ROLES[role];
  $('tab-know').innerHTML = `<section class="know" style="--c:${r.color}">
      ${tips.map((t) => `<div class="line"><span>${esc(t.text)}</span><button data-key="${t.key}">Send</button></div>`).join('')}
      ${procedures.map((p) => `<h4>${p.title}</h4>${p.steps.map((s, i) => `<div class="line step"><b>${i + 1}</b><span>${esc(s.hint)}</span><button data-key="${s.key}">Send</button></div>`).join('')}`).join('')}
    </section>`;
  $('tab-know').onclick = (e) => {
    const b = e.target.closest('button[data-key]');
    if (!b) return;
    net.send({ t: 'instr', key: b.dataset.key });
    sent(b);
  };
}

function updateOverlay() {
  $('hud-tasks').innerHTML = state.tasks.map((t) => `<span class="${t.done ? 'done' : ''}">${t.done ? '✓' : '○'} ${t.text}</span>`).join('');
  $('clock').textContent = state.clock;
  $('warmth-fill').style.width = state.warmth + '%';
  $('health-fill').style.width = (state.health ?? 100) + '%';
  $('hunger-fill').style.width = (state.hunger ?? 100) + '%';
  $('warmth-fill').style.background = state.warmth < 30 ? '#5aa9e6' : '#ff9a3c';
  const p = state.proc;
  $('proc').classList.toggle('hidden', !p);
  if (p) $('proc').textContent = p.role === myRole ? `Argon needs YOU: ${p.title}, step ${p.step} of ${p.total}` : `Argon is at: ${p.title}, step ${p.step} of ${p.total}`;
  $('proc').classList.toggle('mine', !!p && p.role === myRole);
}

// ================= ЦЯЛ ЕКРАН =================
function goFullscreen() {
  const el = document.documentElement;
  (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {});
}
$('btn-full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : goFullscreen());

// ================= 3D ИЗГЛЕД НА СВЕТА =================
function createView(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.prepend(renderer.domElement);
  initLoaders(renderer);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 600);
  camera.position.set(0, 55, 48);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = 1.35;
  controls.minDistance = 6;
  controls.maxDistance = 170;
  const world = createWorld(scene, { spectator: true, renderer, shadowSize: 2048 });

  // Аргон: светеща фигура + стрелка + кръг на видимостта му
  const argon = new THREE.Group();
  // моделът на Аргон (models/characters/argon.glb или заместител) + светещ пръстен под него
  const body = new THREE.Group();
  loadCharacter('argon').then((c) => { body.add(c.root); argonChar = c; });
  let argonChar = null;
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.06;
  body.add(halo);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 4), new THREE.MeshBasicMaterial({ color: 0xffcf7a }));
  arrow.rotation.x = Math.PI / 2;
  arrow.position.set(0, 0.2, 1.4);
  const heading = new THREE.Group();
  heading.add(arrow);
  const sight = new THREE.Mesh(new THREE.RingGeometry(17.5, 18, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false }));
  sight.rotation.x = -Math.PI / 2;
  sight.position.y = 0.2;
  argon.add(body, heading, sight);
  body.userData.setFacing = (a) => (body.rotation.y = a);
  scene.add(argon);
  const argonTarget = new THREE.Vector3();

  // предмети
  const items = new Map();
  const pinGeo = new THREE.ConeGeometry(0.35, 0.9, 8);
  function addItem(it) {
    const root = new THREE.Group();
    root.position.set(it.x, world.groundHeight(it.x, it.z), it.z);
    root.add(makeItem(it.kind));
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1.0, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.y = 0.4;
    hit.userData.pingId = it.id;
    root.add(hit);
    if (it.good !== undefined) {
      const color = it.good ? 0x6fe06f : 0xff5c5c;
      const pin = new THREE.Mesh(pinGeo, new THREE.MeshBasicMaterial({ color }));
      pin.rotation.x = Math.PI;
      pin.position.y = 2.0;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.9, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      root.add(pin, ring);
      root.userData.pin = pin;
    }
    scene.add(root);
    items.set(it.id, { root, hit });
  }

  // посочване с докосване
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) return (down = null);
    down = null;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const targets = [...[...items.values()].map((i) => i.hit), world.fire.hit, world.bench.hit, ...world.labels.map((l) => l.group)];
    for (const h of ray.intersectObjects(targets, true)) {
      let o = h.object;
      while (o && !o.userData.pingId) o = o.parent;
      if (!o) continue;
      net.send({ t: 'ping', id: o.userData.pingId });
      navigator.vibrate?.(30);
      flash(h.point);
      break;
    }
  });
  const flashes = [];
  function flash(p) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.1, 32), new THREE.MeshBasicMaterial({ color: ROLES[myRole].hex, transparent: true, depthWrite: false, depthTest: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(p.x, p.y + 0.2, p.z);
    m.renderOrder = 80;
    scene.add(m);
    flashes.push({ m, t: 0 });
  }

  let follow = true;
  $('btn-follow').onclick = () => { follow = !follow; $('btn-follow').classList.toggle('on', follow); };
  controls.addEventListener('start', () => { if (follow) { follow = false; $('btn-follow').classList.remove('on'); } });

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(container);
  resize();

  const clock = new THREE.Clock(), delta = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
    argon.position.lerp(argonTarget, Math.min(1, dt * 6));
    if (follow) {
      delta.copy(argon.position).sub(controls.target).multiplyScalar(Math.min(1, dt * 3));
      controls.target.add(delta);
      camera.position.add(delta);
    }
    controls.update();
    if (argonChar) { // ходи, докато се придвижва към новото място, иначе стои (idle)
      const moving = argon.position.distanceTo(argonTarget) > 0.3;
      if (moving !== argonChar.walking) { argonChar.walking = moving; argonChar.root.userData.play(moving ? 'walk' : 'idle', { timeScale: moving ? 1.4 : 1 }); }
      argonChar.mixer?.update(dt);
    }
    for (const it of items.values()) if (it.root.userData.pin) it.root.userData.pin.position.y = 2.0 + Math.sin(t * 3) * 0.2;
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.t += dt;
      f.m.scale.setScalar(1 + f.t * 4);
      f.m.material.opacity = Math.max(0, 1 - f.t / 0.8);
      if (f.t > 0.8) { scene.remove(f.m); flashes.splice(i, 1); }
    }
    world.update(dt, t, argon.position, camera.position);
    renderer.render(scene, camera);
  });

  return {
    sync(s) {
      argonTarget.set(s.player.x, world.groundHeight(s.player.x, s.player.z), s.player.z);
      heading.rotation.y = Math.atan2(s.player.dx, s.player.dz);
      body.userData.setFacing(heading.rotation.y);
      world.fire.setLit(s.fireLit);
      world.fire.setLogs(s.pitLogs);
      world.fire.setReady(s.fireReady);
      world.bench.setCrafted('axe', s.crafted.axe);
      world.bench.setCrafted('sword', s.crafted.sword);
      if (s.sky !== undefined) world.setTimeOfDay(s.sky);
      const ids = new Set(s.items.map((i) => i.id));
      for (const [id, it] of items) if (!ids.has(id)) { scene.remove(it.root); items.delete(id); }
      for (const it of s.items) if (!items.has(it.id)) addItem(it);
    },
  };
}
