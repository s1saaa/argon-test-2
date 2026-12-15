// НИВО 1 – THE BURNED VILLAGE
// До залез Аргон трябва да: събере 5 сухи дърва, намери кремък, запали огъня,
// събере 4 храни, изработи дървена брадва и меч, и да не замръзне.
// Нивото учи събиране и комуникация. Няма повторение: накрая се показва името на ниво 2.
import * as THREE from 'three';
import { ROLES } from '../shared/roles.js';
import { zoneById, SPAWNS, START_ZONE } from '../shared/layout.js';
import { PROCEDURES, KINDS, KNOWS, TIPS } from '../shared/recipes.js';
import { makeItem } from '../world/props.js';
import { loadCharacter } from '../characters/characters.js';
import { shuffle } from '../util/random.js';

const NEED_LOGS = 5;
const NEED_FOOD = 4;
const DAY_LENGTH = 480; // секунди до залез (8 мин.) = едно денонощие в играта за ленти
// --- ЗДРАВЕ, ТОПЛИНА, ГЛАД (всички от 0 до 100) ---
// Топлината може да падне от 100 до 0 за едно денонощие, гладът – наполовина (100 → 50).
// Когато топлината е 0, здравето пада бързо; когато гладът е 0 – умерено (двете се събират).
// Здраве 0 → Аргон умира и нивото започва отначало.
const WARMTH_DRAIN = 100 / DAY_LENGTH; // на секунда, когато е студено (далеч от огъня)
const NIGHT_MULT = 1.5; // нощем студът е по-силен
const HUNGER_DRAIN = 50 / DAY_LENGTH; // на секунда, когато не се храниш
const HUNGER_START = 60; // Аргон се събужда гладен – без храна гладът свършва малко след залез
const FOOD_GAIN = 30; // всяка добра храна
const ROTTEN_HIT = 15; // развалената храна взима здраве
const HEALTH_COLD = 100 / 45; // на секунда при топлина 0 (бързо – ~45 с от пълно здраве)
const HEALTH_HUNGER = 100 / 150; // на секунда при глад 0 (умерено – ~2.5 мин.)
const HEALTH_REGEN = 0.25; // бавно оздравяване, когато си топъл и сит (над 50)
const FIRE_GAIN = 5;
const FIRE_RADIUS = 7;
const REACH = 9; // от колко метра се взима предмет

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Level1 {
  constructor(ctx) {
    // ctx: scene, world, rig, camera, hud, interaction, teleporter, fade, net, sound, narrator, panel, wolves
    Object.assign(this, ctx);
    this.items = new Map();
    this.flying = [];
    this.beacons = [];
    this.ghosts = {};
    this.state = 'idle';
    this.flintSite = Math.random() < 0.5 ? 'mountain' : 'ruins';
    this.netTimer = 0;
    this.tooFarCooldown = 0;
    this._v = new THREE.Vector3();

    this.interaction.onTooFar = () => {
      if (this.tooFarCooldown > 0 || this.state !== 'play') return;
      this.hud.showMessage('Too far away. Teleport closer.', '#cfd8e3', 3);
      this.tooFarCooldown = 3;
    };

    const { fire, bench } = this.world;
    fire.hit.userData.interact = { maxDist: REACH, onSelect: () => this.useFire(), onHover: (h) => (fire.hover.visible = h) };
    bench.hit.userData.interact = { maxDist: REACH, onSelect: () => this.useBench(), onHover: (h) => (bench.hover.visible = h) };
    this.interaction.add(fire.hit);
    this.interaction.add(bench.hit);

    this.teleporter.onTeleport = (zone) => {
      this.zone = zone;
      this.closePanel();
    };

    for (const id of Object.keys(ROLES)) {
      loadCharacter('spirit_' + id).then((c) => {
        c.root.visible = false;
        c.life = 0;
        this.scene.add(c.root);
        this.ghosts[id] = c;
      });
    }
  }

  // ---------- Начало ----------
  start() {
    this.inv = { logs: [], flint: false };
    this.pitLogs = 0;
    this.fireReady = false; // дървата са подредени (след стъпката „Teepee“), още не горят
    this.food = 0;
    this.flintFound = false;
    this.fireLit = false;
    this.crafted = { axe: false, sword: false };
    this.warmth = 100;
    this.hunger = HUNGER_START;
    this.health = 100;
    this.dayT = 0;
    this.flags = {};
    this.proc = null;
    this.spawnItems();

    this.rig.rotation.y = 0;
    this.teleporter.placeAt(START_ZONE);
    this.teleporter.locked = true;
    this.zone = START_ZONE;
    this.world.setTimeOfDay(0);
    this.state = 'intro';
    this.introT = 0;
    this.hud.showTitle('LEVEL 1', 'THE BURNED VILLAGE', 5);
    this._updateHud();
  }

  spawnItems() {
    const dry = shuffle(SPAWNS.wood.map((_, i) => i < 6)); // 6 сухи, 3 мокри
    SPAWNS.wood.forEach((s, i) => this._addItem('w' + i, dry[i] ? 'log_dry' : 'log_wet', s));

    const groups = {
      berries: shuffle(['berry_blue', 'berry_blue', 'berry_night', 'berry_night']),
      deer: shuffle(['deer', 'deer_rotten']),
      goat: shuffle(['goat', 'goat_rotten']),
      safe_berry: ['berry_blue'],
    };
    SPAWNS.food.forEach((s, i) => this._addItem('f' + i, groups[s.group].shift(), s));

    // кремъкът е само на едно място (Планината или Руините); навсякъде другаде има примамки
    const atSite = SPAWNS.stone.map((s, i) => i).filter((i) => SPAWNS.stone[i].zone === this.flintSite);
    const flintIdx = atSite[Math.floor(Math.random() * atSite.length)];
    const decoys = shuffle(['stone_chalk', 'stone_chalk', 'stone_chalk', 'stone_granite', 'stone_granite', 'stone_basalt', 'stone_basalt']);
    SPAWNS.stone.forEach((s, i) => this._addItem('s' + i, i === flintIdx ? 'stone_flint' : decoys.pop(), s));
  }

  _addItem(id, kind, spawn) {
    const Z = zoneById[spawn.zone], x = Z.x + spawn.dx, z = Z.z + spawn.dz, def = KINDS[kind];
    const root = new THREE.Group();
    root.position.set(x, this.world.groundHeight(x, z), z);
    const visual = makeItem(kind);
    visual.rotation.y = Math.random() * Math.PI * 2;
    root.add(visual);
    const r = kind.startsWith('deer') || kind.startsWith('goat') ? 0.75 : 0.5;
    const hit = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    hit.position.y = 0.3;
    const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.85, r, 28), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    ring.visible = false;
    root.add(hit, ring);
    root.userData.interact = { maxDist: REACH, onSelect: () => this.collect(id), onHover: (h) => (ring.visible = h) };
    this.scene.add(root);
    this.interaction.add(root);
    this.items.set(id, { id, kind, cat: def.cat, good: def.good, zone: spawn.zone, x, z, root });
  }

  // ---------- Събиране ----------
  collect(id) {
    if (this.state !== 'play') return;
    const it = this.items.get(id);
    if (!it) return;
    this.items.delete(id);
    this.interaction.remove(it.root);
    this.flying.push({ root: it.root, from: it.root.position.clone(), t: 0 });

    if (it.cat === 'wood') {
      this.inv.logs.push(it.good);
      this.sound.pickup();
      this.hud.showMessage(`Picked up a log (${this.inv.logs.length} carried)`, '#e9e2cf', 3);
    } else if (it.cat === 'stone') {
      if (it.good) {
        this.inv.flint = true;
        this.flintFound = true;
        this.sound.success();
        this.narrator.say('flint');
      } else {
        this.sound.bad();
        this.hud.showMessage('Just a common stone. Useless.', '#cfd8e3', 3);
      }
    } else if (it.cat === 'food') {
      if (it.good) {
        this.food++;
        this.hunger = Math.min(100, this.hunger + FOOD_GAIN);
        this.sound.pickup();
        this.hud.showMessage(`${KINDS[it.kind].name} gathered (${Math.min(this.food, NEED_FOOD)}/${NEED_FOOD})`, '#e9e2cf', 3);
        if (this.food === NEED_FOOD) this.narrator.say('food');
      } else {
        this.health = Math.max(1, this.health - ROTTEN_HIT);
        this.sound.bad();
        this.hud.showMessage('Rotten! Your stomach turns. (−health)', '#ff8a7a', 4);
      }
    }
    this._updateHud();
    this._checkDone();
  }

  // ---------- Огнището ----------
  useFire() {
    if (this.state !== 'play' || this.panel.isOpen) return;
    if (this.fireLit) return this.hud.showMessage('The fire burns. Stay close to keep warm.', '#ffd28a', 3);
    if (this.inv.logs.length) {
      let wet = 0;
      for (const dry of this.inv.logs) {
        if (!dry) wet++;
        else if (this.pitLogs < NEED_LOGS) this.pitLogs++;
      }
      this.inv.logs = [];
      this.world.fire.setLogs(this.pitLogs);
      if (wet) { this.sound.bad(); this.hud.showMessage(`${wet} wet log${wet > 1 ? 's' : ''}: useless. Tossed aside.`, '#ff8a7a', 4); }
      this._updateHud();
    }
    if (this.pitLogs < NEED_LOGS) return this.hud.showMessage(`The fire needs ${NEED_LOGS} dry logs (${this.pitLogs}/${NEED_LOGS}).`, '#cfd8e3', 4);
    if (!this.inv.flint) return this.hud.showMessage('You need flint to strike a spark.', '#cfd8e3', 4);
    this.openProcedure('fire', this.world.fire.position);
  }

  // ---------- Работната маса ----------
  useBench() {
    if (this.state !== 'play' || this.panel.isOpen) return;
    const left = ['axe', 'sword'].filter((k) => !this.crafted[k]);
    if (!left.length) return this.hud.showMessage('Nothing more to craft today.', '#cfd8e3', 3);
    const pos = this.world.bench.position;
    this.panel.open(pos, this.camera.getWorldPosition(this._v));
    this.panel.setContent('Workbench', 'What will you craft?', left.map((k) => ({ label: PROCEDURES[k].title, value: k })), (v) => {
      if (v === '__leave') return this.closePanel();
      this.openProcedure(v, pos);
    });
  }

  // ---------- Процедури (огън, брадва, меч) ----------
  openProcedure(key, stationPos) {
    // ако дървата вече са подредени, огънят продължава от „Strike the flint“
    const start = key === 'fire' && this.fireReady ? PROCEDURES.fire.steps.findIndex((st) => st.label === 'Teepee') + 1 : 0;
    this.proc = { key, step: start };
    if (!this.panel.isOpen) this.panel.open(stationPos, this.camera.getWorldPosition(this._v));
    this._renderStep();
  }

  _renderStep() {
    const P = PROCEDURES[this.proc.key], correct = P.steps[this.proc.step].label;
    const pool = shuffle([...P.decoys, ...P.steps.map((s) => s.label).filter((l) => l !== correct)]);
    const options = shuffle([correct, ...pool.slice(0, 5)]).map((l) => ({ label: l, value: l }));
    this.panel.setContent(P.title, `Step ${this.proc.step + 1} of ${P.steps.length}`, options, (v) => this._pick(v));
  }

  _pick(v) {
    if (v === '__leave') return this.closePanel();
    const P = PROCEDURES[this.proc.key], correct = P.steps[this.proc.step].label;
    if (v === correct) {
      if (this.proc.key === 'sword' && this.proc.step === P.steps.length - 1 && !this.fireLit) {
        return this.hud.showMessage('There is no fire to harden the blade. Light the fire first.', '#ffb35c', 5);
      }
      if (this.proc.key === 'fire' && correct === 'Teepee') this._setFireReady(true);
      this.proc.step++;
      this.sound.chime(620 + this.proc.step * 80);
      if (this.proc.step >= P.steps.length) return this._complete(this.proc.key);
      this._renderStep();
    } else {
      this.warmth = Math.max(1, this.warmth - 5);
      this.sound.bad();
      this.hud.showMessage('That was wrong. Start again from the first step.', '#ff8a7a', 4);
      if (this.proc.key === 'fire' && !this.fireLit) this._setFireReady(false); // дървата се разпадат
      this.proc.step = 0;
      this._renderStep();
    }
  }

  _setFireReady(v) {
    this.fireReady = v;
    this.world.fire.setReady(v);
  }

  _complete(key) {
    this.closePanel();
    if (key === 'fire') {
      this.fireLit = true;
      this.inv.flint = false;
      this.world.fire.setLit(true);
      this.sound.setFire(1);
      this.sound.success();
      this.narrator.say('fire');
      this.net.broadcast({ t: 'msg', text: 'The fire is lit!' });
    } else {
      this.crafted[key] = true;
      this.world.bench.setCrafted(key);
      this.sound.success();
      this.narrator.say(key);
      this.net.broadcast({ t: 'msg', text: `${PROCEDURES[key].title} crafted!` });
    }
    this._updateHud();
    this._checkDone();
  }

  closePanel() {
    if (this.panel.isOpen) this.panel.close();
    this.proc = null;
  }

  // ---------- Цели и HUD ----------
  _tasks() {
    return [
      { id: 'logs', text: `Logs ${this.pitLogs}/${NEED_LOGS}`, done: this.pitLogs >= NEED_LOGS },
      { id: 'flint', text: 'Flint', done: this.flintFound },
      { id: 'fire', text: 'Fire', done: this.fireLit },
      { id: 'food', text: `Food ${Math.min(this.food, NEED_FOOD)}/${NEED_FOOD}`, done: this.food >= NEED_FOOD },
      { id: 'axe', text: 'Axe', done: this.crafted.axe },
      { id: 'sword', text: 'Sword', done: this.crafted.sword },
    ];
  }
  _updateHud() {
    const c = [];
    if (this.inv.logs.length) c.push(`${this.inv.logs.length} log${this.inv.logs.length > 1 ? 's' : ''}`);
    if (this.inv.flint) c.push('flint');
    this.hud.setTasks(this._tasks().map(({ text, done }) => ({ text, done })), 'Carrying: ' + (c.join(' · ') || 'nothing'));
  }
  _clockText() {
    return this.dayT < DAY_LENGTH ? `Sunset in ${fmt(DAY_LENGTH - this.dayT)}` : 'Night';
  }
  _checkDone() {
    if (this._tasks().every((t) => t.done) && this.state === 'play') this._finish();
  }

  // ---------- Край (без повторение) ----------
  _finish() {
    this.state = 'ending';
    this.endT = 0;
    this.teleporter.locked = true;
    this.closePanel();
    this.narrator.say('end', 6);
    this.net.broadcast({ t: 'end', next: 'Level 2: The First Forged Steel' });
  }

  // ---------- Смърт: здравето падна до 0 ----------
  _die() {
    this.state = 'dead';
    this.teleporter.locked = true;
    this.closePanel();
    this.sound.bad();
    this.net.broadcast({ t: 'msg', text: 'Argon has died. The level starts again…' });
    this.fade.out(2).then(() => {
      this.hud.setGameVisible(false);
      this.hud.showTitle('YOU DIED', 'The cold and hunger took Argon', 5);
      return new Promise((r) => setTimeout(r, 5200));
    }).then(() => this._restart());
  }

  // нивото отначало: махаме всичко събрано и построено и викаме start()
  _restart() {
    for (const it of this.items.values()) { this.interaction.remove(it.root); this.scene.remove(it.root); }
    this.items.clear();
    this.flying.forEach((f) => this.scene.remove(f.root));
    this.beacons.forEach((b) => this.scene.remove(b.mesh));
    this.flying = [];
    this.beacons = [];
    const { fire, bench } = this.world;
    fire.setLit(false); fire.setReady(false); fire.setLogs(0);
    bench.setCrafted('axe', false); bench.setCrafted('sword', false);
    this.wolves?.hide();
    this.sound.setFire(0);
    this.start();
    this.fade.in(1.5);
  }

  // ---------- Посочване и команди от координаторите ----------
  _targetPos(id) {
    if (id === 'fire') return this.world.fire.position.clone();
    if (id === 'bench') return this.world.bench.position.clone();
    if (id.startsWith('zone:')) {
      const Z = zoneById[id.slice(5)];
      return Z ? new THREE.Vector3(Z.x, 0, Z.z) : null;
    }
    const it = this.items.get(id);
    return it ? it.root.position.clone() : null;
  }

  ping(roleId, id) {
    const role = ROLES[roleId], pos = this._targetPos(id);
    if (!role || !pos) return;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 8, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: role.hex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
    );
    beacon.position.set(pos.x, pos.y + 4, pos.z);
    this.scene.add(beacon);
    this.beacons.push({ mesh: beacon, life: 6 });

    const ghost = this.ghosts[roleId];
    if (ghost && !id.startsWith('zone:')) {
      const head = this.camera.getWorldPosition(this._v);
      const toP = new THREE.Vector3(head.x - pos.x, 0, head.z - pos.z).normalize();
      const side = new THREE.Vector3(-toP.z, 0, toP.x);
      ghost.root.position.set(pos.x + side.x * 0.9 + toP.x * 0.3, pos.y, pos.z + side.z * 0.9 + toP.z * 0.3);
      ghost.root.lookAt(head.x, ghost.root.position.y, head.z);
      ghost.root.visible = true;
      ghost.life = 6;
    }
    this.sound.chime(520 + Object.keys(ROLES).indexOf(roleId) * 90);
    this.hud.showMessage(`${role.name} points at something…`, role.color, 4);
  }

  _resolveInstruction(key, role) {
    const [kind, a, b] = String(key).split(':');
    if (kind === 'tip' && a === role && TIPS[a]?.[+b]) {
      return TIPS[a][+b].replace('{site}', zoneById[this.flintSite].name);
    }
    if (kind === 'step' && PROCEDURES[a]?.role === role && PROCEDURES[a].steps[+b]) {
      return `${PROCEDURES[a].title} ${+b + 1}: ${PROCEDURES[a].steps[+b].hint}`;
    }
    return null;
  }

  // знанието на ЕДНА роля – другите роли не го виждат
  _knowledge(role) {
    return {
      role,
      tips: (TIPS[role] || []).map((t, i) => ({ key: `tip:${role}:${i}`, text: t.replace('{site}', zoneById[this.flintSite].name) })),
      procedures: Object.entries(PROCEDURES).filter(([, p]) => p.role === role).map(([k, p]) => ({
        key: k, title: p.title, steps: p.steps.map((s, i) => ({ key: `step:${k}:${i}`, hint: s.hint })),
      })),
    };
  }

  // кои роли са заети (всяка роля – само един човек)
  takenRoles(except = null) {
    return [...this.net.clients.values()].filter((c) => c !== except && c.role).map((c) => c.role);
  }
  broadcastRoles() {
    for (const c of this.net.clients.values()) if (!c.role) this.net.send(c, { t: 'roles', taken: this.takenRoles() });
  }

  onPhoneMessage(client, m) {
    if (!m || typeof m !== 'object') return;
    if (m.t === 'hello') return this.net.send(client, { t: 'roles', taken: this.takenRoles(client) });
    if (m.t === 'join') {
      if (client.role || !ROLES[m.role]) return;
      if (this.takenRoles(client).includes(m.role)) {
        return this.net.send(client, { t: 'rejected', reason: `The ${ROLES[m.role].name} is already taken.`, taken: this.takenRoles(client) });
      }
      client.role = m.role;
      client.name = String(m.name || '').slice(0, 16);
      this.net.send(client, { t: 'welcome', role: m.role, level: 'Level 1: The Burned Village', knowledge: this._knowledge(m.role) });
      const role = ROLES[m.role];
      if (this.state !== 'idle') this.hud.showMessage(`${client.name || role.spirit} watches over you as the ${role.name}`, role.color, 4);
      this.sound.chime(880);
      this.net.onClientsChanged();
      return;
    }
    const role = ROLES[client.role];
    if (!role || (this.state !== 'play' && this.state !== 'intro')) return;
    const roleIdx = Object.keys(ROLES).indexOf(role.id);
    if (m.t === 'ping') this.ping(role.id, String(m.id));
    if (m.t === 'say' && role.commands[m.key]) {
      this.hud.showMessage(`${role.name}: ${role.commands[m.key]}`, role.color, 5);
      this.sound.tone(700 + roleIdx * 90, 0.2, 'triangle', 0.1);
    }
    if (m.t === 'go' && role.places.includes(m.zone)) {
      this.hud.showMessage(`${role.name}: Go to the ${zoneById[m.zone].name}!`, role.color, 5);
      this.sound.tone(700 + roleIdx * 90, 0.2, 'triangle', 0.1);
    }
    if (m.t === 'instr') {
      const text = this._resolveInstruction(m.key, role.id);
      if (text) {
        this.hud.showMessage(`${role.name}: ${text}`, role.color, 9);
        this.sound.tone(600, 0.25, 'sine', 0.12);
      }
    }
  }

  _stateFor(client) {
    const head = this.camera.getWorldPosition(this._v);
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const items = [];
    for (const it of this.items.values()) {
      const o = { id: it.id, kind: it.kind, x: +it.x.toFixed(2), z: +it.z.toFixed(2) };
      if (KNOWS[it.cat] === client.role) o.good = it.good; // само своята роля вижда кое е добро
      items.push(o);
    }
    return {
      t: 'state', state: this.state, zone: this.zone, warmth: Math.round(this.warmth), health: Math.round(this.health), hunger: Math.round(this.hunger), clock: this._clockText(),
      tasks: this._tasks(), fireLit: this.fireLit, fireReady: this.fireReady, pitLogs: this.pitLogs, crafted: this.crafted, sky: +(this.skyK || 0).toFixed(3),
      proc: this.proc ? { title: PROCEDURES[this.proc.key].title, step: this.proc.step + 1, total: PROCEDURES[this.proc.key].steps.length, role: PROCEDURES[this.proc.key].role } : null,
      player: { x: +head.x.toFixed(2), z: +head.z.toFixed(2), dx: +dir.x.toFixed(2), dz: +dir.z.toFixed(2) },
      items,
    };
  }

  // ---------- Всеки кадър ----------
  update(dt, t) {
    if (this.state === 'idle') return;
    this.tooFarCooldown -= dt;

    if (this.state === 'intro') {
      const t0 = this.introT;
      this.introT += dt;
      const at = (s) => t0 < s && this.introT >= s;
      if (at(5)) this.fade.in(3);
      if (at(6)) this.narrator.say('intro1', 6);
      if (at(8)) {
        this.state = 'play';
        this.teleporter.locked = false;
        this.hud.setGameVisible(true);
      }
    }
    if (this.state === 'play' || this.state === 'revive') {
      const t0 = this.introT;
      this.introT += dt;
      if (t0 < 12.5 && this.introT >= 12.5) this.narrator.say('intro2', 7);
      if (t0 < 20 && this.introT >= 20) this.narrator.say('intro3', 7);
    }

    if (this.state === 'play') {
      const before = this.dayT;
      this.dayT += dt;
      const night = this.dayT >= DAY_LENGTH;
      if (before < DAY_LENGTH - 90 && this.dayT >= DAY_LENGTH - 90) this.narrator.say('sunset');
      if (before < DAY_LENGTH && night) {
        this.narrator.say('night');
        setTimeout(() => { this.wolves?.howl(); this.sound.howl(); }, 2500); // вълкът вие в мъглата
      }
      this.skyK = night ? 1 + Math.min(0.12, ((this.dayT - DAY_LENGTH) / 40) * 0.12) : this.dayT / DAY_LENGTH;
      this.world.setTimeOfDay(this.skyK);

      const head = this.camera.getWorldPosition(this._v);
      const F = this.world.fire.position;
      const nearFire = this.fireLit && Math.hypot(head.x - F.x, head.z - F.z) < FIRE_RADIUS;
      this.warmth += (nearFire ? FIRE_GAIN : -WARMTH_DRAIN * (night ? NIGHT_MULT : 1)) * dt;
      this.warmth = Math.max(0, Math.min(100, this.warmth));
      this.hunger = Math.max(0, this.hunger - HUNGER_DRAIN * dt);
      if (this.warmth < 25 && !this.flags.cold) { this.flags.cold = true; this.narrator.say('cold', 4); }
      if (this.warmth > 45) this.flags.cold = false;
      if (this.hunger < 20 && !this.flags.hungry) { this.flags.hungry = true; this.hud.showMessage('You are starving. Find food!', '#e0a27a', 5); }
      if (this.hunger > 35) this.flags.hungry = false;
      // здраве: пада от студа (бързо) и от глада (умерено), бавно се възстановява, когато си топъл и сит
      let dh = 0;
      if (this.warmth <= 0) dh -= HEALTH_COLD;
      if (this.hunger <= 0) dh -= HEALTH_HUNGER;
      if (!dh && this.warmth > 50 && this.hunger > 50) dh = HEALTH_REGEN;
      this.health = Math.max(0, Math.min(100, this.health + dh * dt));
      if (dh < 0 && this.health < 30 && !this.flags.dying) { this.flags.dying = true; this.hud.showMessage('You are dying!', '#ff6a6a', 4); }
      if (this.health > 45) this.flags.dying = false;
      if (this.health <= 0) this._die();
    }

    if (this.state === 'ending') {
      this.endT += dt;
      if (!this.flags.endHowl && this.endT > 2) { this.flags.endHowl = true; this.wolves?.howl(); this.sound.howl(); }
      if (this.endT >= 6 && !this.flags.endFade) {
        this.flags.endFade = true;
        this.fade.out(3).then(() => {
          this.wolves?.hide();
          this.hud.setGameVisible(false);
          this.hud.showTitle('LEVEL 2', 'THE FIRST FORGED STEEL', Infinity);
          this.state = 'done';
          this.sound.setFire(0);
        });
      }
    }

    // вълците обикалят в мъглата след залез и в края на нивото
    if ((this.dayT >= DAY_LENGTH || this.state === 'ending') && this.state !== 'done') {
      const Z = zoneById[this.zone];
      this.wolves?.show(new THREE.Vector3(Z.x, 0, Z.z));
    } else this.wolves?.hide();
    this.wolves?.update(dt);

    this.hud.setBars(this.health, this.warmth, this.hunger);
    this.hud.setClock(this._clockText());

    // предмети, които летят към играча
    const head = this.camera.getWorldPosition(new THREE.Vector3());
    head.y -= 0.4;
    this.flying = this.flying.filter((f) => {
      f.t += dt / 0.35;
      f.root.position.lerpVectors(f.from, head, Math.min(1, f.t));
      f.root.scale.setScalar(Math.max(0.01, 1 - f.t));
      if (f.t >= 1) { this.scene.remove(f.root); return false; }
      return true;
    });
    this.beacons = this.beacons.filter((b) => {
      b.life -= dt;
      b.mesh.material.opacity = 0.6 * Math.min(1, (6 - b.life) / 0.3, b.life);
      if (b.life <= 0) { this.scene.remove(b.mesh); b.mesh.geometry.dispose(); return false; }
      return true;
    });
    for (const g of Object.values(this.ghosts)) {
      g.mixer?.update(dt);
      if (g.life > 0) {
        g.life -= dt;
        g.root.userData.setOpacity(Math.max(0, Math.min(1, (6 - g.life) / 0.6, g.life)));
        if (g.life <= 0) g.root.visible = false;
      }
    }

    this.netTimer -= dt;
    if (this.netTimer <= 0) {
      this.netTimer = 0.25;
      for (const c of this.net.clients.values()) if (c.role) this.net.send(c, this._stateFor(c));
    }
  }
}
