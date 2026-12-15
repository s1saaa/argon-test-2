// ВХОДНА ТОЧКА НА VR ИГРАТА (отваря се в браузъра на очилата)
import * as THREE from 'three';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { createWorld } from './world/world.js';
import { Fade } from './xr/fade.js';
import { Teleporter } from './xr/teleport.js';
import { Interaction } from './xr/interaction.js';
import { Arms } from './xr/arms.js';
import { DesktopControls } from './xr/desktop.js';
import { Hud } from './ui/hud.js';
import { ActionPanel } from './ui/panel.js';
import { Sound } from './audio/sound.js';
import { Narrator } from './game/narrator.js';
import { HostNetwork } from './net/network.js';
import { initLoaders } from './characters/characters.js';
import { WolfPack } from './world/creatures.js';
import { Level1 } from './game/level1.js';
import { ROLES } from './shared/roles.js';

// --- рендер ---
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.xr.enabled = true;
renderer.xr.setFoveation(1); // по-малко детайл в периферията = повече FPS
document.body.appendChild(renderer.domElement);
initLoaders(renderer);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 300);
camera.position.set(0, 1.6, 0); // височина на очите без очила (във VR идва от очилата)
const rig = new THREE.Group(); // „тялото“ на играча – местим него при телепорт
rig.add(camera);
scene.add(rig);

// --- системи ---
// гъста мъгла = ограничена видимост във VR; сенки 1024 за скорост на очилата
const world = createWorld(scene, { fogDensity: 0.06, renderer, shadowSize: 1024 });
const wolves = new WolfPack(scene, world.groundHeight);
const fade = new Fade(camera);
const hud = new Hud(camera);
const interaction = new Interaction({ renderer, scene, camera, rig });
const arms = new Arms(renderer, rig); // татуираните ръце на Аргон
const teleporter = new Teleporter({ rig, camera, fade, interaction, labels: world.labels });
const panel = new ActionPanel({ scene, interaction });
const desktop = new DesktopControls(camera, renderer);
const sound = new Sound();
const narrator = new Narrator(hud);
const net = new HostNetwork();
const level = new Level1({ scene, world, rig, camera, hud, interaction, teleporter, fade, net, sound, narrator, panel, wolves });

const vrButton = VRButton.createButton(renderer);

// --- лоби: код и QR за координаторите ---
const $ = (id) => document.getElementById(id);
net.start()
  .then(async (code) => {
    hud.setRoom(code);
    $('room-code').textContent = code;
    const url = new URL(`phone.html?room=${code}`, location.href).href;
    $('join-url').textContent = url;
    try {
      const QRCode = (await import('qrcode')).default;
      const canvas = document.createElement('canvas');
      await QRCode.toCanvas(canvas, url, { width: 220, margin: 1 });
      $('qr').appendChild(canvas);
    } catch {
      const img = new Image(220, 220);
      img.src = 'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=' + encodeURIComponent(url);
      $('qr').appendChild(img);
    }
  })
  .catch((err) => {
    console.warn(err);
    $('room-code').textContent = '----';
    $('join-url').textContent = 'Multiplayer is unavailable (no internet?). You can still play alone.';
  });

// всяка роля – точно един човек; VR започва, когато и четирите роли са заети
net.onClientsChanged = () => {
  const list = [...net.clients.values()].filter((c) => ROLES[c.role]);
  $('players').innerHTML = list
    .map((c) => `<li><span style="color:${ROLES[c.role].color}">${ROLES[c.role].name}</span>: ${c.name || ROLES[c.role].spirit}</li>`)
    .join('');
  const taken = new Set(list.map((c) => c.role));
  const missing = Object.values(ROLES).filter((r) => !taken.has(r.id)).map((r) => r.name);
  const ready = missing.length === 0;
  $('missing').textContent = ready ? 'All four spirits are here. Enter VR!' : `Waiting for: ${missing.join(', ')}`;
  $('missing').classList.toggle('ready', ready);
  vrButton.style.visibility = ready ? 'visible' : 'hidden';
  level.broadcastRoles();
};
net.onMessage = (client, msg) => level.onPhoneMessage(client, msg);

// --- старт ---
let started = false;
function startGame() {
  if (started) return;
  started = true;
  $('lobby').classList.add('hidden');
  level.start();
}

vrButton.addEventListener('click', () => sound.init());
document.body.appendChild(vrButton);
vrButton.style.visibility = 'hidden'; // скрит, докато не дойдат всички роли
renderer.xr.addEventListener('sessionstart', startGame);

$('btn-desktop').addEventListener('click', () => {
  sound.init();
  desktop.enabled = true;
  $('desktop-help').classList.remove('hidden');
  startGame();
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --- главен цикъл ---
const clock = new THREE.Clock();
const playerPos = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;
  desktop.update();
  camera.getWorldPosition(playerPos);
  interaction.update();
  arms.update();
  teleporter.update(dt);
  world.update(dt, t, playerPos);
  level.update(dt, t);
  fade.update(dt);
  hud.setXR(renderer.xr.isPresenting);
  hud.update(dt);
  renderer.render(scene, camera);
});

window.argon = { scene, level, world, teleporter, panel }; // за тестове от конзолата
