// Play mode: you go down to the city as a person, walk, get into any vehicle
// and drive. Running over pedestrians gives points (they fly off, no blood) and combos multiply.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createPerson } from './person.js';
import { createPlayAgents } from './play/agents.js';
import { gatherResources, disposeResources } from './gpu.js';
import { openCustomizer, loadPlayerLook } from './customizer.js';
import { rng, pick, ease } from './kit.js';
import { icon } from './icons.js';
import { createPolice } from './play/police.js';
import { createRaiders, GANGS } from './play/raiders.js';
import { FLOOR_Y } from './hq/index.js';
import { openWasteland } from './play/wasteland.js';
import { makeKatana, slashTrail, cutPerson } from './play/katana.js';
import { createWeapons } from './play/weapons.js';
import { say, num } from './i18n.js';

const SHIRTS = [0xe07a5f, 0x3d5a80, 0x81b29a, 0xf2cc8f, 0x9b5de5, 0xf15bb5, 0x00bbf9, 0xfee440, 0x8d99ae, 0xef476f];
const WALK = 4.2, RUN = 8.5, JUMP = 7, G = 24;
const PLAYER_R = 0.45;
const escHtml = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// wasteland gangs: only in the "wasteland" style (there is no police there). ?raiders=1 forces them in any style (tests)
const RAIDERS_FLAG = typeof location !== 'undefined' && new URLSearchParams(location.search).get('raiders') === '1';

export function createPlay({ scene, renderPass, labels, backdrop, orthoCamera, getCity, getHQ, T, onStart, onStop, isBlocked = () => false, getAgents = () => [], onKillAgent = null, onTalk = null, onBoard = null, onWhipAgent = null, renderer = null, bloom = null, hemi = null, rim = null, sun: sunLight = null }) {
  const cam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 9000);
  scene.add(cam);
  const r = rng(99);
  // when you kill an agent the game pauses while you decide whether to really remove it
  let paused = false;
  const agents = createPlayAgents({ getAgents: () => (realm ? [] : getAgents()), onKilled: async (a) => {
    if (!onKillAgent) { a.person.restore?.(); return; }
    paused = true; keys.clear();
    try { await onKillAgent(a); } catch { a.person.restore?.(); }
    paused = false;
  } });
  const keys = new Set();
  let active = false;
  let city = null;
  let player = null; // { person, pos, vel, yaw, onGround }
  let car = null; // car you are driving (traffic record)
  let drive = null; // { heading, vel, steer }
  let peds = [];
  let colliders = [];
  let camYaw = 0, camPitch = 0.42, camDist = 10, lastDrag = -10;
  let score = 0, combo = 1, comboUntil = 0, best = Number(localStorage.getItem('rsc-best') || 0), hits = 0;
  let shake = 0, time = 0;
  let hud = null, mini = null, miniCtx = null;
  const fx = []; // particles and rising texts
  let audio = null;
  let police = null;
  // the Wasteland: a world apart you travel to from play mode (N). realm = null → the agents' city
  const cityT = T; // the style of the city (in the Wasteland, T becomes the Wasteland theme)
  let realm = null;
  const gangsOn = () => !!realm || RAIDERS_FLAG;
  const hqNow = () => (realm ? null : getHQ());
  // are you inside the HQ? There the roof opens and the camera does not go through the walls
  const indoors = () => { const q = hqNow(); return !!q && !!player && !car && q.inside(player.pos.x, player.pos.z); };
  let roofOpen = false;
  let raiders = null, lastGang = -1, lastGangAt = -10, shownGangs = -1; // who hit you last
  let katana = null, armed = false, slashCd = 0; // katana in hand
  let gunOut = false, gunCd = 0, mouseFire = false; // gun on foot
  // crosshair: the mouse pointer projected on the ground
  const mouseNdc = new THREE.Vector2(0, 0), aimAt = new THREE.Vector3(), aimRay = new THREE.Raycaster();
  let mouseIn = false, aimOk = false;
  let nitro = 1; // turbo tank (0-1)
  let shownStars = -1, bustedUntil = 0;
  let weapons = null, mgHeld = false, cannonHeld = false;
  let hp = 100, lastHurt = -10, dead = false;
  const wrecks = []; // traffic cars that have been blown up
  // the ground: the agents' city is flat and has an edge (nothing outside); the Wasteland brings
  // its own world (relief, obstacles, water). world = the Wasteland's or null
  let world = null, sun = null, sunOff = null, sunHome = null, shadowHome = null;
  // ground height for you (in the city, the pavement) and for a vehicle
  const groundY = (x, z) => (world ? world.heightAt(x, z) : hqNow()?.inside(x, z) ? FLOOR_Y : 0.26);
  const carY = (x, z) => (world ? world.heightAt(x, z) + ((T.vehicleY ?? 0.3) - 0.1) : (T.vehicleY ?? 0.3));
  // in the Wasteland: can you step on it? (not on water or void)
  const blocked = (x, z) => !!world && /^(water|void)$/.test(world.surfaceAt(x, z));
  // the people standing still in the city (benches, terraces, groups, stops): they can be run over too
  const lifeTargets = () => (!realm && city?.life ? city.life.targets.filter((tg) => tg.state === 'ok' && tg.person.root.visible) : []);

  // ---------- HUD ----------
  function buildHud() {
    hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="hscore"><small>${say('POINTS')}</small><b class="pts">0</b><span class="combo"></span><em class="best">${say('Best {n}', { n: num(best) })}</em></div>
      <div class="hstars">${[0, 1, 2, 3, 4].map(() => `<i>${icon('star', { size: 22, stroke: 2.2 })}</i>`).join('')}<u class="hbust"><b></b></u></div>
      <!-- wasteland (or ?raiders=1, .gangs class of the HUD): instead of stars, the danger of each gang and the loot -->
      <div class="hgangs"><small>${icon('warn', { size: 12 })} ${say('Danger · your kills')}</small>${GANGS.map((g) => `<p style="--c:${g.css}"><i></i><b>${g.name}</b><u><s></s></u><em>0</em></p>`).join('')}<span class="hloot">${icon('tool', { size: 13 })} ${say('Loot <b>0</b>')}</span></div>
      <button class="hrealm"></button>
      <div class="hlife"><span class="hhp"><b></b></span><span class="hvhp"><b></b></span></div>
      <div class="hguns"><span>${icon('zap', { size: 13 })} ${say('Machine gun <kbd>J</kbd> / click')}</span><span class="hcannon">${icon('rocket', { size: 13 })} ${say('Cannon <kbd>K</kbd> / right click')}<i><u></u></i></span><span class="hgunhint">${icon('compass', { size: 13 })} ${say('Aim with the mouse')}</span></div>
      <div class="hbanner"></div>
      <div class="hhint"></div>
      <div class="hspeed"><b>0</b><small>km/h</small><i><u></u></i><em class="hnitro">${icon('zap', { size: 12 })}<i><u></u></i></em></div>
      <div class="hkeys">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> ${say('move')}</span>
        <span><kbd>⇧</kbd> ${say('run')}</span><span>${say('<kbd>Space</kbd> jump · handbrake')}</span>
        <span><kbd>F</kbd> ${say('get in / out')}</span><span><kbd>Q</kbd> ${say('katana / gun / nothing')}</span><span>${say('<kbd>Click</kbd> slash or shoot at the pointer')}</span>
        <span><kbd>⇧</kbd> ${say('in a car: turbo · <kbd>H</kbd> horn')}</span><span>${say('<kbd>J</kbd> machine gun · <kbd>K</kbd> cannon')}</span><span><kbd>C</kbd> ${say('customize your character')}</span><span><kbd>Enter</kbd> ${say('next to an agent: talk to it · <kbd>L</kbd> whip')}</span><span>${say('<kbd>Mouse</kbd> aim · right-click drag: turn the camera')}</span><span><kbd>M</kbd> ${say('sound')}</span><span><kbd>N</kbd> ${say('Wasteland / city')}</span><span><kbd>Esc</kbd> ${say('leave')}</span>
      </div>
      <canvas class="hmini" width="220" height="220"></canvas>
      <div class="hflash"></div>
      <div class="hreticle"><i></i><i></i><i></i><i></i><b></b></div>
      <div class="hfade"></div>`;
    document.body.appendChild(hud);
    hud.querySelector('.hrealm').addEventListener('click', (e) => { e.stopPropagation(); travel(); });
    mini = hud.querySelector('.hmini');
    miniCtx = mini.getContext('2d');
  }
  const $ = (s) => hud.querySelector(s);

  // ---------- sound (synthesised, no files) ----------
  function initAudio() {
    if (audio) { audio.ctx.resume(); return; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain();
    master.gain.value = localStorage.getItem('rsc-mute') === '1' ? 0 : 0.5;
    master.connect(ctx.destination);
    const eng = ctx.createOscillator(); eng.type = 'sawtooth';
    const eng2 = ctx.createOscillator(); eng2.type = 'square';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const eg = ctx.createGain(); eg.gain.value = 0;
    eng.connect(lp); eng2.connect(lp); lp.connect(eg); eg.connect(master);
    eng.start(); eng2.start();
    audio = { ctx, master, eng, eng2, lp, eg };
  }
  function blip(freq, to, dur, type = 'square', vol = 0.25) {
    if (!audio) return;
    const { ctx, master } = audio;
    const o = ctx.createOscillator(); o.type = type;
    const g = ctx.createGain();
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(master);
    o.start(); o.stop(ctx.currentTime + dur);
  }
  function noise(dur, vol = 0.3, freq = 900) {
    if (!audio) return;
    const { ctx, master } = audio;
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ctx.createBufferSource(); s.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master);
    s.start();
  }

  // ---------- world: obstacles and pavements ----------
  function buildColliders() {
    colliders = [];
    // the edge of the city (wall, seafront, force field, fence): no going past it
    const W2 = city.sw / 2 - 1.1, D2 = city.sd / 2 - 1.1;
    const walls = 50;
    if (!world) colliders.push({ minX: -W2 - walls, maxX: -W2, minZ: -D2 - walls, maxZ: D2 + walls, edge: true });
    if (!world) colliders.push({ minX: W2, maxX: W2 + walls, minZ: -D2 - walls, maxZ: D2 + walls, edge: true });
    if (!world) colliders.push({ minX: -W2, maxX: W2, minZ: -D2 - walls, maxZ: -D2, edge: true });
    if (!world) colliders.push({ minX: -W2, maxX: W2, minZ: D2, maxZ: D2 + walls, edge: true });
    for (const c of hqNow()?.colliders || []) colliders.push(c); // walls, desks, partitions and the court
    for (const h of city.houses) {
      const p = h.group.position;
      colliders.push({ minX: p.x - 2.9, maxX: p.x + 2.9, minZ: p.z - 2.9, maxZ: p.z + 2.9 });
    }
    // buildings, stands, stalls and pillars of the districts (h = height, for shots and camera)
    if (!realm) for (const o of city.obstacles || []) colliders.push({ ...o });
  }

  // pushes a circle out of the obstacles; returns the normal of the collision (or null)
  function collide(pos, rad) {
    let hitN = null;
    // the city bus: a moving box
    if (!realm) for (const mv of city?.life?.movers || []) {
      const cx = Math.max(mv.x - mv.hx, Math.min(pos.x, mv.x + mv.hx)), cz = Math.max(mv.z - mv.hz, Math.min(pos.z, mv.z + mv.hz));
      const dx = pos.x - cx, dz = pos.z - cz, d = Math.hypot(dx, dz);
      if (d < rad && d > 1e-4) { pos.x = cx + (dx / d) * rad; pos.z = cz + (dz / d) * rad; hitN = new THREE.Vector3(dx / d, 0, dz / d); }
    }
    if (world) {
      for (const o of world.obstacles(pos.x, pos.z, rad + 6)) {
        const dx = pos.x - o.x, dz = pos.z - o.z;
        const d = Math.hypot(dx, dz), min = o.r + rad;
        if (d < min && d > 1e-4) { pos.x = o.x + (dx / d) * min; pos.z = o.z + (dz / d) * min; hitN = new THREE.Vector3(dx / d, 0, dz / d); }
      }
    }
    for (const c of colliders) {
      if (c.circle) {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const d = Math.hypot(dx, dz), min = c.r + rad;
        if (d < min && d > 1e-4) { pos.x = c.x + (dx / d) * min; pos.z = c.z + (dz / d) * min; hitN = new THREE.Vector3(dx / d, 0, dz / d); }
        continue;
      }
      const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - cx, dz = pos.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < rad) {
        if (d > 1e-4) { pos.x = cx + (dx / d) * rad; pos.z = cz + (dz / d) * rad; hitN = new THREE.Vector3(dx / d, 0, dz / d); }
        else {
          // fully inside: leave through the nearest side
          const opts = [[c.minX - rad - pos.x, 0], [c.maxX + rad - pos.x, 0], [0, c.minZ - rad - pos.z], [0, c.maxZ + rad - pos.z]];
          opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
          pos.x += opts[0][0]; pos.z += opts[0][1];
          hitN = new THREE.Vector3(Math.sign(opts[0][0]), 0, Math.sign(opts[0][1]));
        }
      }
    }
    return hitN;
  }

  // the pavements: lines at ±SIDE of each street; pedestrians go from crossing to crossing
  let LX = [], LZ = [];
  function sidewalks() {
    LX = []; LZ = [];
    for (let k = 0; k <= city.n; k++) LX.push(city.roadX(k) - city.SIDE, city.roadX(k) + city.SIDE);
    for (let k = 0; k <= city.m; k++) LZ.push(city.roadZ(k) - city.SIDE, city.roadZ(k) + city.SIDE);
  }
  const offLimits = (ix, iz) => !!city.inCampus?.(LX[ix], LZ[iz]); // people go round the campus
  const nodePos = (ix, iz) => new THREE.Vector3(LX[ix], realm ? groundY(LX[ix], LZ[iz]) : 0.26, LZ[iz]);

  function spawnPed(ped) {
    let ix, iz;
    do { ix = Math.floor(r() * LX.length); iz = Math.floor(r() * LZ.length); } while (offLimits(ix, iz));
    ped.ix = ix; ped.iz = iz;
    ped.person.root.position.copy(nodePos(ix, iz));
    ped.person.root.rotation.set(0, 0, 0);
    ped.person.restore?.();
    ped.flee = 0;
    ped.person.root.scale.setScalar(1.25);
    ped.person.root.visible = true;
    ped.state = 'walk';
    ped.target = null;
    nextTarget(ped);
  }
  function nextTarget(ped) {
    const opts = [];
    if (ped.ix > 0) opts.push([ped.ix - 1, ped.iz]);
    if (ped.ix < LX.length - 1) opts.push([ped.ix + 1, ped.iz]);
    if (ped.iz > 0) opts.push([ped.ix, ped.iz - 1]);
    if (ped.iz < LZ.length - 1) opts.push([ped.ix, ped.iz + 1]);
    const [ix, iz] = pick(opts.filter(([x, z]) => !offLimits(x, z)), r) || [ped.ix, ped.iz];
    ped.ix = ix; ped.iz = iz;
    ped.target = nodePos(ix, iz);
  }

  function makePeds() {
    let count = Math.min(70, 26 + city.n * 4);
    if (gangsOn()) count = Math.round(count * 0.35); // few civilians are left in the wasteland (scavengers)
    for (let i = 0; i < count; i++) {
      const person = createPerson('peaton-' + i, 'claude', { shirt: pick(SHIRTS, r), logo: false });
      person.setPose('walk');
      person.walkSpeed = 1.3 + r() * 0.6;
      scene.add(person.root);
      const ped = { person, vel: new THREE.Vector3(), spin: new THREE.Vector3(), timer: 0 };
      spawnPed(ped);
      peds.push(ped);
    }
  }

  // ---------- effects ----------
  const confettiGeo = new THREE.BoxGeometry(0.18, 0.18, 0.05);
  function burst(pos, n = 26) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(confettiGeo, new THREE.MeshBasicMaterial({ color: pick([0xffd166, 0xef476f, 0x06d6a0, 0x118ab2, 0xffffff, 0xf78c6b], r), transparent: true }));
      m.position.copy(pos).add(new THREE.Vector3(0, 1, 0));
      const v = new THREE.Vector3((r() - 0.5) * 12, 5 + r() * 9, (r() - 0.5) * 12);
      scene.add(m);
      fx.push({ mesh: m, v, life: 1.4 + r() * 0.6, max: 2, spin: (r() - 0.5) * 20 });
    }
  }
  function floatText(pos, html, cls = '') {
    const el = document.createElement('div');
    el.className = 'hpop ' + cls;
    el.innerHTML = html;
    const obj = new CSS2DObject(el);
    obj.position.copy(pos).add(new THREE.Vector3(0, 2.6, 0));
    scene.add(obj);
    fx.push({ label: obj, life: 1.3, max: 1.3 });
  }
  function flash(color) {
    const f = $('.hflash');
    f.style.background = color;
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  }
  function addScore(pts, pos, label) {
    const now = performance.now() / 1000;
    combo = now < comboUntil ? Math.min(8, combo + 1) : 1;
    comboUntil = now + 4;
    const gain = pts * combo;
    score += gain;
    if (score > best) { best = score; localStorage.setItem('rsc-best', String(best)); }
    floatText(pos, `+${gain}${label ? `<small>${label}</small>` : ''}${combo > 1 ? `<i>COMBO x${combo}</i>` : ''}`, combo > 2 ? 'big' : '');
    const b = $('.pts');
    b.textContent = num(score);
    b.classList.remove('pump'); void b.offsetWidth; b.classList.add('pump');
    $('.best').textContent = say('Best {n}', { n: num(best) });
  }

  // ---------- going in and out ----------
  function start(opts = {}) {
    city = getCity();
    if (!city || active) return;
    active = true;
    onStart?.();
    document.body.classList.add('playing');
    buildHud();
    initAudio();
    scene.traverse((o) => { if (!sun && o.isDirectionalLight && o.castShadow) sun = o; });
    if (sun) {
      sunHome = { p: sun.position.clone(), t: sun.target.position.clone() };
      sunOff = sun.position.clone().sub(sun.target.position);
      const sc = sun.shadow.camera;
      shadowHome = { left: sc.left, right: sc.right, top: sc.top, bottom: sc.bottom };
    }
    const person = createPerson('player', 'claude', { look: loadPlayerLook(), logo: false });
    scene.add(person.root);
    player = { person, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, onGround: true };
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
    renderPass.camera = cam;
    if (backdrop) cam.add(backdrop.group);
    score = 0; combo = 1; hits = 0; nitro = 1; shownStars = -1;
    katana = makeKatana();
    armed = false; gunOut = false; mouseFire = false;
    setupSession();
    hint(gangsOn() ? say('Three gangs are killing each other and, if you come close or shoot them, they will come for you. Pick up the loot they drop.') : say('Go into the HQ through the door ahead: <kbd>Enter</kbd> talks to your agents. Or get into a vehicle with <kbd>F</kbd>.'));
    setTimeout(() => hint(''), 6000);
    if (opts.world === 'wasteland') travel(); // for the interface button that plays in the Wasteland
  }

  // ---------- a "session" = the world you play in: the agents' city or the Wasteland ----------
  // Sets up everything that depends on the world: ground, collisions, pedestrians, your starting point, police or gangs
  function setupSession() {
    // Wasteland: everything is ground of its world. City: flat and closed by its edge
    world = realm ? realm.world : null;
    // shadows: in the city, a small box that follows you (sharp); in the Wasteland, the usual one
    if (sun && shadowHome) {
      const sc = sun.shadow.camera, sp = 75;
      Object.assign(sc, realm ? shadowHome : { left: -sp, right: sp, top: sp, bottom: -sp });
      sc.updateProjectionMatrix();
    }
    // vehicle weapons (and their fixed pool of explosion lights): one per session, taken down when travelling
    weapons = createWeapons({ scene, r, sfx: { blip, noise }, onShake: (v) => { shake = Math.max(shake, v); }, hitRay, solidAt, blast });
    buildColliders();
    sidewalks();
    makePeds();
    spawnPoint(player.pos);
    player.vel.set(0, 0, 0);
    player.person.root.position.copy(player.pos);
    world?.warm(player.pos.x, player.pos.z);
    camYaw = realm ? Math.atan2(player.pos.x - realm.center.x, player.pos.z - realm.center.z) : 0; // the camera starts behind, looking at the HQ door
    player.person.root.rotation.y = camYaw + Math.PI;
    camPitch = 0.38;
    camDist = 9;
    cam.position.copy(player.pos).add(new THREE.Vector3(Math.sin(camYaw) * 9, 4, Math.cos(camYaw) * 9));
    police = gangsOn() ? null : createPolice({
      scene, T, r, getCity: () => city, collide,
      getTarget: () => ({ pos: player.pos, inCar: !!car, carPos: car?.mesh.position, vel: drive?.vel || player.vel, speed: drive ? drive.vel.length() : 0 }),
      onBusted: busted, sfx: { blip, noise }, burst, floatText, addScore,
      explode: (...a) => weapons?.explode(...a), smoke: (...a) => weapons?.smoke(...a), shoot: copShoots,
      carY: (x, z) => (world ? carY(x, z) : (T.vehicleY ?? 0.3)), footY: (x, z) => (world ? groundY(x, z) : 0.26),
      blocked: (x, z) => (world ? blocked(x, z) : false),
    });
    // gangs: in the Wasteland (or with ?raiders=1); there is no police there
    raiders = gangsOn() ? createRaiders({
      scene, T, r, getCity: () => city, getWorld: () => world, collide,
      getTarget: () => ({ pos: player.pos, inCar: !!car, carPos: car?.mesh.position, vel: drive?.vel || player.vel, speed: drive ? drive.vel.length() : 0 }),
      getTraffic: () => city.cars, sfx: { blip, noise }, burst, sparks, floatText, addScore,
      explode: (...a) => weapons?.explode(...a), smoke: (...a) => weapons?.smoke(...a),
      carY: (x, z) => (world ? carY(x, z) : (T.vehicleY ?? 0.3)), footY: (x, z) => (world ? groundY(x, z) : 0.26),
      blocked: (x, z) => (world ? blocked(x, z) : false), rayWalls,
      hitPlayer: gangHitsPlayer, onLoot: takeLoot, runOverPeds: gangRunsOverPeds,
      gates: realm?.gates, // the gates of the fort
    }) : null;
    lastGang = -1; shownGangs = -1;
    hp = 100; dead = false; lastHurt = -10;
    hud?.classList.toggle('gangs', gangsOn());
    hud?.classList.toggle('wasteland', !!realm);
    document.body.classList.toggle('wasteland', !!realm); // hides the city labels (main.js shows them again every frame)
    if (hud) $('.hrealm').innerHTML = realm ? `${icon('city', { size: 14 })} ${say('Back to the city')} <kbd>N</kbd>` : `${icon('compass', { size: 14 })} ${say('Go to the Wasteland')} <kbd>N</kbd>`;
  }
  // where you appear: in the city, in front of the HQ door; in the Wasteland, the fort (next to a vehicle)
  function spawnPoint(out) {
    if (realm) return realm.spawn(out); // next to a parked car of the fort
    return out.copy(getHQ().spawn);
  }
  // takes down what depends on the world (you, the camera, the weapons and the score stay)
  function teardownSession() {
    if (car) leaveCar();
    police?.dispose(); police = null;
    raiders?.dispose(); raiders = null;
    world = null;
    if (sun && sunHome) { sun.position.copy(sunHome.p); sun.target.position.copy(sunHome.t); sun.target.updateMatrixWorld(); }
    if (sun && shadowHome) { Object.assign(sun.shadow.camera, shadowHome); sun.shadow.camera.updateProjectionMatrix(); }
    for (const w of wrecks) { w.c.stunned = 0; w.c.wrecked = false; w.c.mesh.rotation.set(0, w.c.mesh.rotation.y, 0); city.releaseCar(w.c); }
    wrecks.length = 0;
    for (const p of peds) { if (p.parts) for (const pt of p.parts) pt.o.parent?.remove(pt.o); scene.remove(p.person.root); }
    peds = [];
    agents.clear();
    for (const f of fx) {
      if (f.mesh) scene.remove(f.mesh); if (f.shot) scene.remove(f.shot); if (f.trail) scene.remove(f.trail);
      if (f.label) { scene.remove(f.label); f.label.element.remove(); }
    }
    fx.length = 0;
    weapons?.dispose(); weapons = null; // tracers, smoke and explosion lights
  }

  // ---------- travelling between the city and the Wasteland (a world apart) ----------
  let traveling = false, hiddenCity = null;
  const fadeTo = (on) => new Promise((res) => {
    const f = hud?.querySelector('.hfade');
    if (!f) return res();
    f.classList.toggle('on', on);
    setTimeout(res, on ? 420 : 50);
  });
  // hides the whole city (towers, houses, traffic, people and their labels) and gives it all back later
  function hideCity(only) {
    const objs = [], tags = [];
    for (const o of scene.children) {
      if (!only.has(o)) continue; // what the Wasteland has added is left alone
      if (o === cam || o === player?.person.root || o.isLight || !o.visible) continue;
      o.visible = false; objs.push(o);
      o.traverse((x) => { if (x.isCSS2DObject && x.visible) { x.visible = false; tags.push(x); } });
    }
    const bd = backdrop?.group; // the sky of the city style
    if (bd?.visible) bd.visible = false;
    return () => { for (const o of objs) o.visible = true; for (const x of tags) x.visible = true; if (bd) bd.visible = true; };
  }
  // lights, bloom and renderer the Wasteland puts its look on (if main.js does not pass them, the lights are searched in the scene)
  function lookTargets() {
    let h = hemi, rm = rim, sn = sunLight;
    if (!h || !rm || !sn) scene.traverse((o) => {
      if (o.isHemisphereLight && !h) h = o;
      else if (o.isDirectionalLight) { if (o.castShadow) sn ||= o; else rm ||= o; }
    });
    return { renderer, bloom, hemi: h, rim: rm, sun: sn, camera: cam, scene, hide: [] };
  }
  async function travel() {
    if (!active || traveling || dead) return;
    traveling = true;
    keys.clear(); mgHeld = cannonHeld = false; mouseFire = mouseMG = mouseCannon = false;
    try {
      await fadeTo(true);
      // when coming back from the Wasteland: note down everything there is now (its world, gangs, cars…) to release it later
      const leaving = realm ? gatherResources(scene) : null;
      teardownSession();
      if (!realm) {
        const before = new Set(scene.children); // the city, as it is now
        const P = openWasteland({ scene, seed: 1234 });
        hiddenCity = hideCity(before); // city, traffic, people, labels and the sky of the style
        P.applyLook(lookTargets()); // lights, exposure, bloom, fog, background and its sky
        realm = P;
        T = P.T;
        city = wastelandCity(P);
      } else leaveWasteland();
      setupSession();
      // what belonged only to the Wasteland (what is no longer in the scene) leaves the graphics card
      if (leaving) disposeResources(leaving, gatherResources(scene));
      hint(realm ? say('<b>The Wasteland</b>: three gangs are killing each other and, if you come close or shoot them, they will come for you. There is a vehicle next to you (<kbd>F</kbd>).') : '');
      setTimeout(() => hint(''), 6000);
    } catch (err) {
      console.error('Could not travel', err);
    } finally {
      await fadeTo(false);
      traveling = false;
    }
  }
  function leaveWasteland() {
    realm.restoreLook();
    realm.dispose();
    hiddenCity?.(); hiddenCity = null;
    realm = null;
    T = cityT;
    city = getCity();
  }
  // the Wasteland fort seen as a "city" by the rest of play mode: its grid of streets
  // (pavements for the scavengers, navigation of the gangs, minimap) and its parked cars to steal
  function wastelandCity(P) {
    const h = P.hub;
    return {
      wasteland: true, group: h.group, n: h.n, m: h.m, roadX: h.roadX, roadZ: h.roadZ, sw: h.sw, sd: h.sd, W: h.W, D: h.D,
      SIDE: 4, houses: [], cars: P.parked,
      releaseCar(c) { c.driven = false; },
    };
  }

  // ---------- with the agents ----------
  // whip crack: the agent you point at with the mouse or, failing that, the nearest one in front of you
  let lashCd = 0, snapCam = false;
  const _camT = new THREE.Vector3();
  function lashAgent() {
    if (car || dead || lashCd > 0 || realm) return;
    const list = agents.targets;
    let best = null, bd = Infinity;
    for (const a of list) {
      const p = a.person.root.getWorldPosition(new THREE.Vector3());
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (d > 3.6) continue;
      const score = aimOk ? Math.hypot(p.x - aimAt.x, p.z - aimAt.z) + d * 0.25 : d;
      if (score < bd) { bd = score; best = { a, p }; }
    }
    if (!best) { hint(say('Get close to an agent to whip it')); setTimeout(() => { hint(''); }, 2000); return; }
    lashCd = 0.6;
    const pr = player.person.root;
    pr.rotation.y = Math.atan2(best.p.x - player.pos.x, best.p.z - player.pos.z);
    player.person.attack?.();
    const hand = new THREE.Vector3();
    if (player.person.handR) player.person.handR.getWorldPosition(hand); else hand.copy(player.pos).setY(player.pos.y + 1.4);
    onWhipAgent?.(best.a.id, hand);
  }

  // the agent in front of you (to talk to it)
  function agentNear() {
    if (realm || !player) return null;
    let best = null, bd = 2.6;
    for (const a of agents.targets) {
      const p = a.person.root.position, d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  function stop() {
    if (!active) return;
    if (car) leaveCar();
    active = false; roofOpen = false; talkTo = null; boardBy = null;
    teardownSession();
    if (realm) leaveWasteland();
    sun = null; sunHome = null; shadowHome = null;
    weapons = null;
    mgHeld = cannonHeld = false;
    katana?.parent?.remove(katana);
    katana = null; armed = false; gunOut = false; mouseFire = false;
    document.body.classList.remove('aiming');
    if (player) scene.remove(player.person.root);
    player = null;
    hud?.remove();
    hud = null;
    renderPass.camera = orthoCamera;
    if (backdrop) orthoCamera.add(backdrop.group);
    audio?.eg.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.05);
    audio?.ctx.suspend();
    document.body.classList.remove('playing', 'wasteland');
    onStop?.();
  }

  let hintText = '', nearHint = ''; // nearHint: the last one about something you had next to you
  function hint(html) {
    if (!hud || html === hintText) return;
    hintText = html;
    $('.hhint').innerHTML = html;
    $('.hhint').classList.toggle('on', !!html);
  }

  // ---------- vehicles ----------
  function nearestCar() {
    let best = null, bd = 4.2;
    for (const c of city.cars) {
      const d = Math.hypot(c.mesh.position.x - player.pos.x, c.mesh.position.z - player.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function enterCar(c) {
    car = c;
    c.driven = true;
    drive = { heading: c.mesh.rotation.y, vel: new THREE.Vector3(), steer: 0, rpm: 0 };
    c.hp ??= 100;
    const seat = c.mesh.userData.seat;
    if (seat) {
      // on horseback: you sit there yourself (you can be seen) instead of the rider
      c.mesh.userData.driver.visible = false;
      const pr = player.person.root;
      pr.scale.setScalar(0.85);
      pr.position.set(0, -(player.person.seatDrop ?? 0.48) * 0.85, 0); pr.rotation.set(0, 0, 0);
      seat.add(pr);
      player.person.setPose('ride');
      player.person.root.visible = true;
    } else player.person.root.visible = false;
    weapons?.mount(c.mesh);
    camYaw = drive.heading + Math.PI;
    blip(220, 440, 0.15, 'triangle', 0.2);
    audio?.eg.gain.setTargetAtTime(0.12, audio.ctx.currentTime, 0.2);
    hint('');
  }
  function leaveCar() {
    const c = car;
    const side = new THREE.Vector3(Math.cos(drive.heading), 0, -Math.sin(drive.heading));
    player.pos.copy(c.mesh.position).addScaledVector(side, 2.2);
    player.pos.y = groundY(player.pos.x, player.pos.z);
    collide(player.pos, PLAYER_R);
    if (blocked(player.pos.x, player.pos.z)) player.pos.copy(c.mesh.position).setY(groundY(c.mesh.position.x, c.mesh.position.z));
    if (c.mesh.userData.seat) {
      c.mesh.userData.driver.visible = true;
      const pr = player.person.root;
      pr.parent?.remove(pr);
      scene.add(pr);
      pr.scale.setScalar(1);
      pr.rotation.set(0, drive.heading, 0);
      player.person.setPose('stand');
    }
    weapons?.unmount();
    player.person.root.visible = true;
    player.vel.set(0, 0, 0);
    if (!c.wrecked) city.releaseCar(c);
    car = null;
    drive = null;
    audio?.eg.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.15);
    blip(440, 220, 0.15, 'triangle', 0.2);
  }

  // ---------- your character: customize it in the middle of the game ----------
  let custom = null;
  function customize() {
    keys.clear(); mgHeld = cannonHeld = false;
    custom = openCustomizer({
      onSave: (look) => {
        if (!player || car) return;
        const old = player.person.root;
        const person = createPerson('player', 'claude', { look, logo: false });
        person.root.position.copy(old.position);
        person.root.rotation.copy(old.rotation);
        scene.remove(old);
        scene.add(person.root);
        const wasArmed = armed;
        if (armed) { katana.parent?.remove(katana); armed = false; }
        player.person = person;
        if (wasArmed) setArmed(true);
        if (gunOut) person.hold?.('gun');
      },
      onClose: () => { custom = null; keys.clear(); },
    });
  }

  // ---------- katana ----------
  function setArmed(on) {
    if (!player || car) return;
    armed = on;
    const hand = player.person.handR;
    if (on) {
      if (hand) { katana.position.set(0, 0, 0); katana.rotation.set(0, 0, 0); katana.scale.setScalar(1); hand.add(katana); }
      else { katana.position.set(0.34, 0.95, 0.12); katana.rotation.set(-0.5, 0, -0.15); player.person.root.add(katana); }
      blip(1800, 2600, 0.12, 'sine', 0.12); noise(0.18, 0.12, 5000);
    } else katana.parent?.remove(katana);
  }
  // crosshair: camera ray through the pointer against a plane at the height of the weapon
  function updateAim() {
    const aiming = active && !dead && (!!car || gunOut || armed);
    document.body.classList.toggle('aiming', aiming && mouseIn);
    aimOk = false;
    if (!mouseIn || !player) return;
    // the crosshair is what is really under the pointer: a person, a vehicle,
    // a wall or the ground (if it is the sky, a far point in that direction)
    aimRay.setFromCamera(mouseNdc, cam);
    const o = aimRay.ray.origin, d = aimRay.ray.direction;
    const MAXT = 220;
    const hit = hitRay(o, d, MAXT);
    let t = hit ? hit.dist : MAXT;
    // ground: advances along the ray until it is below the terrain, then refines
    if (d.y < -0.01) {
      let prev = 0;
      for (let s = 1.5; s < t; s += 1.5) {
        const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s;
        if (y <= groundY(x, z)) {
          let a = prev, b = s;
          for (let k = 0; k < 6; k++) { const m = (a + b) / 2; if (o.y + d.y * m <= groundY(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
          t = b;
          break;
        }
        prev = s;
      }
    }
    aimAt.copy(o).addScaledVector(d, t);
    aimOk = true;
    // with the gun, the character looks where you aim
    if (aimOk && gunOut && !car) {
      const pr = player.person.root;
      let dy = Math.atan2(aimAt.x - player.pos.x, aimAt.z - player.pos.z) - pr.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      pr.rotation.y += dy * 0.35;
    }
  }

  // ---------- gun ----------
  function setGun(on) {
    if (!player || car) return;
    if (on && armed) setArmed(false);
    gunOut = on;
    player.person.hold?.(on ? 'gun' : null);
    if (on) { blip(900, 500, 0.08, 'square', 0.1); noise(0.05, 0.1, 3000); }
  }
  // Q: nothing → katana → gun → nothing
  function cycleWeapon() {
    if (car) return;
    if (!armed && !gunOut) setArmed(true);
    else if (armed) { setArmed(false); setGun(true); }
    else setGun(false);
  }
  const playerTracer = new THREE.BoxGeometry(0.05, 0.05, 2.2);
  function fireGun() {
    if (!gunOut || car || dead || gunCd > 0) return;
    gunCd = 0.2;
    const flat = aimOk ? aimAt.clone().sub(player.pos).setY(0) : new THREE.Vector3(Math.sin(player.person.root.rotation.y), 0, Math.cos(player.person.root.rotation.y));
    if (flat.lengthSq() < 0.01) return;
    flat.normalize();
    player.person.root.rotation.y = Math.atan2(flat.x, flat.z);
    player.person.shoot?.();
    const from = player.pos.clone().setY(player.pos.y + 1.25).addScaledVector(flat, 0.55);
    // the bullet goes in 3D to the crosshair and ends there (or earlier, if it hits something)
    const dir = aimOk ? aimAt.clone().sub(from) : flat.clone();
    const want = aimOk ? dir.length() : 60;
    dir.normalize();
    const spread = Math.min(0.015, 0.25 / Math.max(want, 1));
    dir.x += (r() - 0.5) * spread * 2; dir.z += (r() - 0.5) * spread * 2; dir.normalize();
    const range = Math.min(want + 0.2, 120);
    const hit = hitRay(from, dir, range);
    const L = hit ? hit.dist : range;
    const m = new THREE.Mesh(playerTracer, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(3), toneMapped: false }));
    m.position.copy(from).addScaledVector(dir, Math.min(L, 1.2));
    m.lookAt(m.position.clone().add(dir));
    scene.add(m);
    fx.push({ shot: m, dir, left: L, life: 0.4, max: 0.4 });
    if (hit) hit.apply(dir.clone());
    impact(from.clone().addScaledVector(dir, L)); // impact right where the bullet ends
    noise(0.08, 0.22, 1800);
    blip(240, 90, 0.08, 'square', 0.12);
    shake = Math.max(shake, 0.06);
    police?.addHeat(3); // shots draw attention
    raiders?.alarm(player.pos, 1.5); // and make the gangs that hear them nervous
  }
  function attack() {
    if (!armed || car || slashCd > 0) return;
    slashCd = 0.38;
    if (aimOk) { const dx = aimAt.x - player.pos.x, dz = aimAt.z - player.pos.z; if (dx * dx + dz * dz > 0.25) player.person.root.rotation.y = Math.atan2(dx, dz); }
    player.person.attack?.();
    const yaw = player.person.root.rotation.y;
    const dir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    slashTrail(scene, player.pos, yaw, fx);
    noise(0.16, 0.22, 3800);
    let n = 0;
    for (const ped of peds) {
      if (ped.state !== 'walk') continue;
      const pp = ped.person.root.position;
      const dx = pp.x - player.pos.x, dz = pp.z - player.pos.z, d = Math.hypot(dx, dz);
      if (d < 2.9 && d > 0.01 && (dx * dir.x + dz * dir.z) / d > 0.35) {
        ped.state = 'cut'; ped.timer = 0;
        ped.parts = cutPerson(scene, ped.person, dir, r);
        sparks(pp);
        addScore(150, pp, say('SLASH!'));
        police?.addHeat(45);
        n++;
      }
    }
    for (const tg of lifeTargets()) {
      const pp = tg.person.root.position;
      const dx = pp.x - player.pos.x, dz = pp.z - player.pos.z, dd = Math.hypot(dx, dz);
      if (dd < 2.9 && dd > 0.01 && (dx * dir.x + dz * dir.z) / dd > 0.35 && city.life.knock(tg, dir.clone().multiplyScalar(6).setY(5))) { sparks(pp); addScore(150, pp, say('SLASH!')); police?.addHeat(45); n++; }
    }
    for (const sa of agents.targets) {
      const pp = sa.person.root.position;
      const dx = pp.x - player.pos.x, dz = pp.z - player.pos.z, dd = Math.hypot(dx, dz);
      if (dd < 2.9 && dd > 0.01 && (dx * dir.x + dz * dir.z) / dd > 0.35 && agentDown(sa, dir.clone().multiplyScalar(6).setY(5))) { sparks(pp); n++; }
    }
    n += police?.slash(player.pos, dir, 2.9, 0.35, (p, dd) => { sparks(p.root.position); return cutPerson(scene, p, dd, r); }) || 0;
    n += raiders?.slash(player.pos, dir, 2.9, 0.35, (p, dd) => { sparks(p.root.position); return cutPerson(scene, p, dd, r); }) || 0;
    if (n) { blip(220, 80, 0.3, 'sawtooth', 0.2); shake = Math.max(shake, 0.25 + n * 0.1); flash('rgba(200, 240, 255, .18)'); }
  }
  // white and blue sparks (not blood)
  // bullet impact: small sparks exactly at the point (shared material)
  const impactMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffe08a).multiplyScalar(3), toneMapped: false });
  function impact(pos) {
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(confettiGeo, impactMat);
      m.scale.setScalar(0.28);
      m.position.copy(pos);
      scene.add(m);
      fx.push({ mesh: m, v: new THREE.Vector3((r() - 0.5) * 6, 1.5 + r() * 4, (r() - 0.5) * 6), life: 0.25 + r() * 0.2, max: 0.45, spin: (r() - 0.5) * 30, shared: true });
    }
  }
  function sparks(pos) {
    for (let i = 0; i < 16; i++) {
      const m = new THREE.Mesh(confettiGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(pick([0xffffff, 0xbfeaff, 0x7dd3fc], r)).multiplyScalar(2), transparent: true, toneMapped: false }));
      m.scale.setScalar(0.5);
      m.position.copy(pos).add(new THREE.Vector3(0, 1.2, 0));
      scene.add(m);
      fx.push({ mesh: m, v: new THREE.Vector3((r() - 0.5) * 10, 3 + r() * 6, (r() - 0.5) * 10), life: 0.5 + r() * 0.3, max: 0.8, spin: (r() - 0.5) * 30 });
    }
  }
  function busted() {
    if (car) leaveCar();
    const lost = Math.round(score * 0.2);
    score -= lost;
    combo = 1;
    $('.pts').textContent = num(score);
    banner(say('<b>BUSTED</b><small>−{n} points</small>', { n: num(lost) }));
    flash('rgba(60, 110, 255, .35)');
    blip(400, 100, 0.8, 'square', 0.2);
    player.vel.set(0, 0, 0);
  }
  function banner(html) {
    bustedUntil = time + 2.6;
    $('.hbanner').innerHTML = html;
    $('.hbanner').classList.add('on');
  }
  function horn() {
    blip(392, 392, 0.35, 'square', 0.14); blip(494, 494, 0.35, 'square', 0.1);
    const p = car ? car.mesh.position : player.pos;
    for (const ped of peds) if (ped.state === 'walk' && ped.person.root.position.distanceTo(p) < 12) ped.flee = 2;
    if (!realm) city.life?.scare(p, 10);
  }

  // ---------- combat: shots, explosions, health ----------
  const _v = new THREE.Vector3();
  const _c = new THREE.Vector3();
  // distance from a ray to a sphere (or null)
  function raySphere(o, d, c, rad, range) {
    _v.copy(c).sub(o);
    const t = _v.dot(d);
    if (t < 0 || t > range) return null;
    const d2 = _v.lengthSq() - t * t;
    return d2 <= rad * rad ? t - Math.sqrt(rad * rad - d2) : null;
  }
  // ray against buildings (tall boxes)
  function rayWalls(o, d, range) {
    let best = range;
    for (const c of colliders) {
      if (c.circle || c.edge) continue;
      if (c.h != null && o.y > c.h) continue;
      let t0 = 0, t1 = best;
      for (const [oa, da, lo, hi] of [[o.x, d.x, c.minX, c.maxX], [o.z, d.z, c.minZ, c.maxZ]]) {
        if (Math.abs(da) < 1e-6) { if (oa < lo || oa > hi) { t0 = Infinity; break; } continue; }
        let a = (lo - oa) / da, b = (hi - oa) / da;
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
        if (t0 > t1) break;
      }
      if (t0 <= t1 && t0 < best) best = t0;
    }
    return best;
  }
  // a real agent has fallen: no points and no police, only the question
  function agentDown(sa, vel) {
    if (!agents.kill(sa, vel)) return false;
    burst(sa.person.root.position, 14);
    flash('rgba(255, 80, 80, .25)');
    return true;
  }
  function launchPed(ped, vel, pts, label) {
    if (ped.state !== 'walk') return;
    ped.state = 'fly'; ped.timer = 0; ped.flee = 0;
    ped.vel.copy(vel);
    ped.spin.set((r() - 0.5) * 14, (r() - 0.5) * 10, (r() - 0.5) * 14);
    if (ped.person.die) ped.person.die(); else ped.person.setPose('stand');
    burst(ped.person.root.position, 14);
    if (pts) addScore(pts, ped.person.root.position, label); // 0 = it was not you (explosion of the gangs)
    police?.addHeat(30);
  }
  function wreckCar(c, vel, silent = false) {
    if (c.wrecked || c === car) return;
    c.wrecked = true; c.stunned = 1e9;
    wrecks.push({ c, v: new THREE.Vector3(vel.x, 11 + r() * 5, vel.z), s: new THREE.Vector3((r() - 0.5) * 7, 0, (r() - 0.5) * 7), t: 0, landed: false });
    if (!silent) addScore(200, c.mesh.position, say('BOOM!'));
    police?.addHeat(40);
  }
  // the first thing a shot finds: pedestrians, agents, patrols, cars or a wall
  function hitRay(o, d, range) {
    let best = rayWalls(o, d, range), hit = null;
    const consider = (t, apply) => { if (t != null && t < best) { best = t; hit = apply; } };
    for (const ped of peds) if (ped.state === 'walk') consider(raySphere(o, d, _c.copy(ped.person.root.position).setY(1), 0.75, best), (dir) => launchPed(ped, dir.clone().multiplyScalar(9).setY(6), 120, say('HIT')));
    for (const sa of agents.targets) consider(raySphere(o, d, _c.copy(sa.person.root.position).setY(1), 0.75, best), (dir) => agentDown(sa, dir.clone().multiplyScalar(9).setY(6)));
    for (const tg of lifeTargets()) consider(raySphere(o, d, _c.copy(tg.person.root.position).setY(0.9), 0.75, best), (dir) => { if (city.life.knock(tg, dir.clone().multiplyScalar(9).setY(6))) { burst(tg.person.root.position, 14); addScore(120, tg.person.root.position, say('HIT')); police?.addHeat(30); } });
    if (police) {
      for (const c of police.cops) if (c.state === 'run') consider(raySphere(o, d, _c.copy(c.person.root.position).setY(1), 0.75, best), (dir) => police.hitCop(c, dir.clone().multiplyScalar(9).setY(6)));
      for (const u of police.units) if (!u.wreck) consider(raySphere(o, d, _c.copy(u.mesh.position).setY(0.9), 1.7, best), (dir) => police.damageUnit(u, 7, dir));
    }
    if (raiders) {
      for (const m of raiders.men) if (m.state === 'run') consider(raySphere(o, d, _c.copy(m.pos).setY(m.pos.y + 1), 0.75, best), (dir) => raiders.hitMan(m, dir));
      for (const u of raiders.cars) if (!u.wreck) consider(raySphere(o, d, _c.copy(u.pos).setY(u.pos.y + 0.9), 1.7, best), (dir) => raiders.damageCar(u, 8, dir, 'player'));
    }
    for (const c of city.cars) if (c !== car && !c.wrecked) consider(raySphere(o, d, _c.copy(c.mesh.position).setY(0.9), 1.7, best), (dir) => {
      c.hp = (c.hp ?? 60) - 7; c.stunned = Math.max(c.stunned || 0, 0.4);
      if (c.hp <= 0) weapons.explode(c.mesh.position.clone(), 5, 0.7);
    });
    if (!hit) return best < range ? { dist: best, apply: () => {} } : null;
    return { dist: best, apply: hit };
  }
  function solidAt(p) {
    if (world && p.y < world.heightAt(p.x, p.z) + 0.2) return true;
    for (const c of colliders) {
      if (c.circle || c.edge) continue;
      if (p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ && (c.h == null || p.y < c.h)) return true;
    }
    return false;
  }
  // the blast wave: everything it catches flies off
  function blast(p, R, power) {
    const push = (pos, k) => new THREE.Vector3(pos.x - p.x, 0, pos.z - p.z).normalize().multiplyScalar(14 * k).setY(10 + 8 * k);
    const npc = !!raiders?.npcBlast; // a gang caused it: they are not your points
    for (const ped of peds) { const d = ped.person.root.position.distanceTo(p); if (d < R) launchPed(ped, push(ped.person.root.position, 1 - d / R), npc ? 0 : 150, say('EXPLOSION')); }
    for (const sa of agents.targets) { const d = sa.person.root.position.distanceTo(p); if (d < R) agentDown(sa, push(sa.person.root.position, 1 - d / R)); }
    for (const tg of lifeTargets()) { const d = tg.person.root.position.distanceTo(p); if (d < R && city.life.knock(tg, push(tg.person.root.position, 1 - d / R))) addScore(150, tg.person.root.position, say('EXPLOSION')); }
    raiders?.blast(p, R, power);
    if (police) {
      for (const c of police.cops) { const d = c.person.root.position.distanceTo(p); if (d < R) police.hitCop(c, push(c.person.root.position, 1 - d / R)); }
      for (const u of police.units) { const d = u.mesh.position.distanceTo(p); if (d < R + 1) police.damageUnit(u, 180 * power * (1 - d / (R + 1)) + 40, push(u.mesh.position, 1).normalize()); }
    }
    for (const c of city.cars) { if (c === car) continue; const d = c.mesh.position.distanceTo(p); if (d < R + 1) wreckCar(c, push(c.mesh.position, 1 - d / (R + 1)).multiplyScalar(0.4), npc); }
    // it reaches you too
    const me = car ? car.mesh.position : player.pos;
    const d = me.distanceTo(p);
    if (d < R) { if (npc && raiders.creditGang >= 0) { lastGang = raiders.creditGang; lastGangAt = time; } if (car) hurtCar(60 * (1 - d / R) * power); else hurt(70 * (1 - d / R) * power); }
  }
  // an agent shoots at you: red tracer; sometimes it misses
  const enemyTracer = new THREE.BoxGeometry(0.05, 0.05, 2);
  function copShoots(from, st) {
    if (dead) return;
    const to = (car ? car.mesh.position : player.pos).clone().setY(1.1);
    const dir = to.clone().sub(from); const L = dir.length(); dir.normalize();
    const hitMe = r() < 0.28 + st * 0.05;
    if (!hitMe) { dir.x += (r() - 0.5) * 0.15; dir.z += (r() - 0.5) * 0.15; dir.normalize(); }
    const m = new THREE.Mesh(enemyTracer, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a5a).multiplyScalar(3), toneMapped: false }));
    m.position.copy(from).addScaledVector(dir, Math.min(L, 2));
    m.lookAt(m.position.clone().add(dir));
    scene.add(m);
    fx.push({ shot: m, dir, left: L, life: 0.5, max: 0.5 });
    noise(0.07, 0.12, 2400);
    if (hitMe) { if (car) hurtCar(5); else hurt(6 + st); }
  }
  function hurt(n) {
    if (dead) return;
    hp = Math.max(0, hp - n);
    lastHurt = time;
    if (hp > 0) player.person.hit?.();
    flash('rgba(255, 40, 40, .28)');
    shake = Math.max(shake, 0.2);
    if (hp <= 0) die();
  }
  function hurtCar(n) {
    if (!car) return;
    car.hp = Math.max(0, (car.hp ?? 100) - n);
    lastHurt = time;
    if (car.hp <= 0) {
      // the vehicle blows up: you are thrown out and it is left as scrap
      const c = car;
      const at = c.mesh.position.clone();
      leaveCar();
      wreckCar(c, new THREE.Vector3(0, 0, 0));
      weapons?.explode(at, 5, 0.6);
      hurt(35);
    }
  }
  // ---------- gangs: they hit you, run you over, drop loot ----------
  function gangHitsPlayer(footDmg, carDmg, g) {
    if (dead) return;
    lastGang = g; lastGangAt = time;
    if (car) hurtCar(carDmg); else hurt(footDmg);
  }
  function takeLoot(kind, pos, label) {
    let txt = '';
    if (kind === 'health') { hp = Math.min(100, hp + 35); txt = say('+35 HEALTH'); }
    else if (kind === 'armour') { if (car) { car.hp = Math.min(100, (car.hp ?? 100) + 45); txt = say('+45 ARMOUR'); } else { hp = Math.min(100, hp + 15); txt = say('+15 HEALTH'); } }
    else { nitro = 1; txt = say('FULL TURBO'); if (!car) hp = Math.min(100, hp + 10); }
    floatText(pos, `${txt}<small>${kind === 'turbo' ? say('LOOT') : `${say('LOOT ·')} ` + label}</small>`, 'loot');
    blip(660, 1320, 0.18, 'triangle', 0.18);
    flash('rgba(80, 255, 160, .16)');
    if (hud) $('.hloot b').textContent = String(raiders.stats.lootTaken);
  }
  // the gangs' cars also run over the scavengers (no points for you)
  const _pv = new THREE.Vector3();
  function gangRunsOverPeds(p, vx, vz, speed) {
    for (const ped of peds) {
      if (ped.state !== 'walk') continue;
      const pp = ped.person.root.position;
      if (Math.abs(pp.x - p.x) < 2 && Math.abs(pp.z - p.z) < 2 && Math.hypot(pp.x - p.x, pp.z - p.z) < 2) launchPed(ped, _pv.set(vx * 0.9, 8 + speed * 0.3, vz * 0.9), 0);
    }
  }

  function die() {
    dead = true;
    if (car) leaveCar();
    const lost = Math.round(score * 0.2);
    score -= lost;
    combo = 1;
    $('.pts').textContent = num(score);
    const byCops = police && police.stars > 0;
    const byGang = raiders && lastGang >= 0 && time - lastGangAt < 4 ? GANGS[lastGang] : null;
    if (byGang) banner(`<b class="ko">${say('WIPED OUT')}</b><small>${say('Hunted down by the gang {gang}', { gang: `<span style="color:${byGang.css}">${byGang.name}</span>` })} · −${say('{n} points', { n: num(lost) })}</small>`);
    else banner(`<b class="ko">${byCops ? say('SHOT DOWN') : 'K.O.'}</b><small>${byCops ? `${say('The police do not arrest: they shoot ·')} ` : ''}−${say('{n} points', { n: num(lost) })}</small>`);
    player.person.die?.();
    police?.clear();
    raiders?.playerDied();
    blip(300, 60, 1.2, 'sawtooth', 0.25);
    setTimeout(() => {
      if (!active) return;
      spawnPoint(player.pos); // the pavement in the centre or, in the Wasteland, the fort
      player.person.root.rotation.set(0, 0, 0);
      player.person.restore?.();
      player.person.setPose('stand');
      hp = 100; dead = false;
    }, 2200);
  }

  // ---------- keyboard and mouse ----------
  addEventListener('keydown', (e) => {
    if (!active || paused || isBlocked()) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    keys.add(e.code);
    if (e.code === 'KeyF') { if (car) leaveCar(); else { const c = nearestCar(); if (c) { if (armed) setArmed(false); if (gunOut) setGun(false); enterCar(c); } } }
    if (e.code === 'KeyQ' && !car) cycleWeapon();
    if (e.code === 'KeyC' && !car && !custom) customize();
    if (e.code === 'KeyE') attack();
    if (e.code === 'KeyL' && !e.repeat) lashAgent();
    if (e.code === 'KeyH' && !e.repeat) horn();
    if (e.code === 'KeyJ') mgHeld = true;
    if (e.code === 'KeyK') cannonHeld = true;
    if (e.code === 'KeyN' && !e.repeat) travel(); // travel to the Wasteland / back to the city
    if (e.code === 'KeyM' && audio) {
      const muted = audio.master.gain.value > 0;
      audio.master.gain.value = muted ? 0 : 0.5;
      localStorage.setItem('rsc-mute', muted ? '1' : '0');
    }
    if (e.code === 'Enter' && !car && talkTo) { e.preventDefault(); keys.clear(); onTalk?.(talkTo.id); return; }
    if (e.code === 'Enter' && !car && boardBy) { e.preventDefault(); keys.clear(); onBoard?.(boardBy.id); return; }
    if (e.code === 'Space' && !car && player.onGround) { player.vel.y = JUMP; player.onGround = false; blip(300, 600, 0.12, 'sine', 0.12); }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'KeyJ') mgHeld = false;
    if (e.code === 'KeyK') cannonHeld = false;
  });
  let mouseMG = false, mouseCannon = false;
  addEventListener('blur', () => { keys.clear(); mouseFire = false; mouseMG = false; mouseCannon = false; });
  let drag = null;
  let down = null;
  // the mouse aims: left click shoots or slashes towards the pointer; right click
  // dragged turns the camera (in a vehicle, right click is the cannon)
  labels.addEventListener('pointerdown', (e) => {
    if (!active || paused || isBlocked() || e.target.closest?.('.aanchor')) return;
    setMouse(e);
    if (e.button === 2) {
      if (car) mouseCannon = true;
      else drag = [e.clientX, e.clientY];
      return;
    }
    if (car) { mouseMG = true; return; }
    if (gunOut) { mouseFire = true; fireGun(); return; }
    if (armed) { attack(); return; }
    drag = [e.clientX, e.clientY]; down = [e.clientX, e.clientY]; // no weapon: dragging turns the camera
  });
  function setMouse(e) {
    mouseNdc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    mouseIn = true;
    if (hud) { const rt = hud.querySelector('.hreticle'); if (rt) rt.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; }
  }
  document.addEventListener('mouseleave', () => { mouseIn = false; });
  labels.addEventListener('contextmenu', (e) => { if (active) e.preventDefault(); });
  addEventListener('pointerup', (e) => {
    drag = null; down = null;
    if (e.button === 2) mouseCannon = false; else { mouseMG = false; mouseFire = false; }
  });
  addEventListener('pointermove', (e) => {
    if (!active) return;
    setMouse(e);
    if (!drag) return;
    camYaw -= (e.clientX - drag[0]) * 0.006;
    camPitch = Math.max(0.08, Math.min(1.25, camPitch + (e.clientY - drag[1]) * 0.004));
    drag = [e.clientX, e.clientY];
    lastDrag = time;
  });
  labels.addEventListener('wheel', (e) => { if (active) { camDist = Math.max(4, Math.min(28, camDist * (e.deltaY > 0 ? 1.1 : 0.9))); e.preventDefault(); } }, { passive: false });

  const k = (...codes) => codes.some((c) => keys.has(c));

  // ---------- loop ----------
  let talkTo = null, boardBy = null; // who you can talk to · the board in front of you
  function update(dt, t) {
    if (!active) return;
    if (paused || isBlocked()) { keys.clear(); mouseFire = mouseMG = mouseCannon = mgHeld = cannonHeld = false; cam.lookAt(player.pos.x, player.pos.y + 1.7, player.pos.z); return; }
    agents.update(dt);
    // when you enter the HQ the roof opens; when you leave it closes
    { const q = hqNow(), want = indoors(); if (q && want !== roofOpen) { roofOpen = want; q.setRoof(want, 0.6); } }
    time += dt;
    slashCd = Math.max(0, slashCd - dt);
    lashCd = Math.max(0, lashCd - dt);
    gunCd = Math.max(0, gunCd - dt);
    updateAim();
    if (mouseFire) fireGun();
    const fwdIn = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
    const sideIn = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    let focus;

    if (car) {
      // --- driving: arcade with drifting ---
      const d = drive;
      const fwd = new THREE.Vector3(Math.sin(d.heading), 0, Math.cos(d.heading));
      let vLong = d.vel.dot(fwd);
      const vLat = d.vel.clone().addScaledVector(fwd, -vLong);
      const hand = k('Space');
      const boost = k('ShiftLeft', 'ShiftRight') && fwdIn > 0 && nitro > 0.02;
      nitro = boost ? Math.max(0, nitro - dt * 0.28) : Math.min(1, nitro + dt * 0.1);
      const MAX = (T.vehicleSpeed ?? 9) * 4.2 * (boost ? 1.45 : 1), REV = 12;
      if (fwdIn > 0) vLong += (vLong < 0 ? 40 : (boost ? 46 : 22) * (1 - Math.max(0, vLong) / MAX)) * dt;
      if (boost && r() < dt * 30) shake = Math.max(shake, 0.06);
      else if (fwdIn < 0) vLong -= (vLong > 0 ? 40 : 14 * (1 + vLong / REV)) * dt;
      else vLong *= Math.exp(-0.9 * dt);
      if (hand) vLong *= Math.exp(-1.6 * dt);
      const grip = hand ? 1.4 : 9;
      vLat.multiplyScalar(Math.exp(-grip * dt));
      d.steer += ((-sideIn) - d.steer) * Math.min(1, dt * 8);
      const speedK = Math.min(1, Math.abs(vLong) / 8);
      d.heading += d.steer * speedK * (hand ? 3.2 : 2.3) * dt * Math.sign(vLong || 1);
      const nf = new THREE.Vector3(Math.sin(d.heading), 0, Math.cos(d.heading));
      d.vel.copy(nf).multiplyScalar(vLong).add(vLat);
      const p = car.mesh.position;
      const px = p.x, pz = p.z;
      p.addScaledVector(d.vel, dt);
      if (blocked(p.x, p.z)) { p.x = px; p.z = pz; d.vel.multiplyScalar(-0.3); shake = Math.max(shake, 0.3); noise(0.2, 0.3, 600); }
      const n = collide(p, 1.5);
      if (n) {
        const into = d.vel.dot(n);
        if (into < 0) {
          d.vel.addScaledVector(n, -into * 1.5);
          d.vel.multiplyScalar(0.7);
          if (-into > 6) { shake = Math.min(1, -into / 25); noise(0.25, Math.min(0.5, -into / 40), 500); }
          if (-into > 10) hurtCar((-into - 10) * 1.6);
        }
      }
      const speed = d.vel.length();
      car.mesh.userData.tick?.(speed * dt, dt);
      if (car.mesh.userData.seat) player.person.update(dt, t); // on horseback you are visible: animate it
      p.y = carY(p.x, p.z) + (T.hover ? Math.sin(t * 3) * 0.1 : 0);
      car.mesh.rotation.set(0, d.heading, 0);
      if (world && !T.hover) {
        // tilts the vehicle with the slope
        const fx = Math.sin(d.heading) * 1.6, fz = Math.cos(d.heading) * 1.6;
        car.mesh.rotation.x = -Math.atan2(world.heightAt(p.x + fx, p.z + fz) - world.heightAt(p.x - fx, p.z - fz), 3.2);
      }
      if (T.hover) car.mesh.rotation.z = -d.steer * speedK * 0.35;
      else car.mesh.rotation.z = -d.steer * speedK * 0.06;
      if (!world || T.hover) car.mesh.rotation.x = -(fwdIn * 0.02);
      // running people over
      for (const ped of peds) {
        if (ped.state !== 'walk') continue;
        const pp = ped.person.root.position;
        if (Math.hypot(pp.x - p.x, pp.z - p.z) < 2.0 && speed > 3.5) {
          ped.state = 'fly';
          ped.timer = 0;
          ped.vel.copy(d.vel).multiplyScalar(0.9).add(new THREE.Vector3((r() - 0.5) * 4, 8 + speed * 0.35, (r() - 0.5) * 4));
          ped.spin.set((r() - 0.5) * 14, (r() - 0.5) * 10, (r() - 0.5) * 14);
          if (ped.person.die) ped.person.die(); else ped.person.setPose('stand');
          hits++;
          burst(pp);
          addScore(100 + Math.round(speed * 4), pp, speed > 25 ? say('FULL THROTTLE!') : '');
          police?.addHeat(35);
          blip(700 + r() * 300, 120, 0.35, 'square', 0.22);
          noise(0.12, 0.25, 2200);
          shake = Math.max(shake, 0.35);
          flash('rgba(255, 210, 80, .22)');
        }
      }
      if (speed > 3.5) for (const sa of agents.targets) {
        const pp = sa.person.root.position;
        if (Math.hypot(pp.x - p.x, pp.z - p.z) < 2.0 && agentDown(sa, d.vel.clone().multiplyScalar(0.9).add(new THREE.Vector3(0, 8 + speed * 0.35, 0)))) { hits++; shake = Math.max(shake, 0.35); blip(700, 120, 0.35, 'square', 0.22); }
      }
      // the people on benches, terraces and stops
      if (speed > 3.5) for (const tg of lifeTargets()) {
        const pp = tg.person.root.position;
        if (Math.hypot(pp.x - p.x, pp.z - p.z) < 2.0 && city.life.knock(tg, d.vel.clone().multiplyScalar(0.9).add(new THREE.Vector3((r() - 0.5) * 4, 8 + speed * 0.35, (r() - 0.5) * 4)))) {
          hits++; burst(pp); addScore(100 + Math.round(speed * 4), pp, ''); police?.addHeat(35);
          blip(700 + r() * 300, 120, 0.35, 'square', 0.22); shake = Math.max(shake, 0.3);
        }
      }
      police?.runOver(p, d.vel, speed);
      raiders?.runOver(p, d.vel, speed);
      // hitting other vehicles
      for (const c of city.cars) {
        if (c === car) continue;
        const cp = c.mesh.position;
        const dx = cp.x - p.x, dz = cp.z - p.z, dd = Math.hypot(dx, dz);
        if (dd < 2.6 && dd > 0.01) {
          const nx = dx / dd, nz = dz / dd;
          const push = 2.6 - dd;
          cp.x += nx * push; cp.z += nz * push;
          c.stunned = 1.4;
          c.mesh.rotation.y += (r() - 0.5) * 1.2;
          const rel = d.vel.x * nx + d.vel.z * nz;
          if (rel > 0) d.vel.addScaledVector(new THREE.Vector3(nx, 0, nz), -rel * 0.8);
          if (rel > 6 && !(c._hitAt > time - 1)) {
            c._hitAt = time;
            addScore(50, cp, say('CRUNCH!'));
            noise(0.3, 0.4, 400);
            shake = Math.max(shake, 0.5);
          }
        }
      }
      // engine sound
      if (audio) {
        const f = 45 + speed * 3.2 + (fwdIn ? 12 : 0);
        audio.eng.frequency.setTargetAtTime(f, audio.ctx.currentTime, 0.05);
        audio.eng2.frequency.setTargetAtTime(f * 0.5, audio.ctx.currentTime, 0.05);
        audio.lp.frequency.setTargetAtTime(300 + speed * 40, audio.ctx.currentTime, 0.05);
      }
      // speed HUD
      const kmh = Math.round(speed * 3.6);
      $('.hspeed').classList.add('on');
      $('.hspeed b').textContent = kmh;
      $('.hspeed > i u').style.width = Math.min(100, (speed / MAX) * 100) + '%';
      $('.hnitro u').style.width = nitro * 100 + '%';
      $('.hnitro').classList.toggle('on', boost);
      // the camera settles behind the car if you are not moving it
      if (time - lastDrag > 1.2) {
        let dy = (d.heading + Math.PI) - camYaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        camYaw += dy * Math.min(1, dt * 3);
      }
      focus = p.clone().add(new THREE.Vector3(0, 1.4, 0));
      cam.fov += ((58 + Math.min(boost ? 34 : 22, speed * (boost ? 0.8 : 0.6))) - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
      hint(speed < 1 ? say('<kbd>F</kbd> get out · <kbd>Space</kbd> handbrake to drift') : '');
    } else {
      // --- walking (relative to the camera) ---
      $('.hspeed')?.classList.remove('on');
      const run = k('ShiftLeft', 'ShiftRight');
      const sp = run ? RUN : WALK;
      const fw = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
      const rt = new THREE.Vector3(-fw.z, 0, fw.x);
      const want = fw.multiplyScalar(fwdIn).addScaledVector(rt, sideIn);
      if (dead) want.set(0, 0, 0);
      else if (want.lengthSq() > 0) want.normalize().multiplyScalar(sp);
      player.vel.x += (want.x - player.vel.x) * Math.min(1, dt * 12);
      player.vel.z += (want.z - player.vel.z) * Math.min(1, dt * 12);
      player.vel.y -= G * dt;
      const ox = player.pos.x, oz = player.pos.z;
      player.pos.addScaledVector(player.vel, dt);
      if (blocked(player.pos.x, player.pos.z)) { player.pos.x = ox; player.pos.z = oz; }
      const gy = groundY(player.pos.x, player.pos.z);
      if (player.pos.y <= gy || (player.onGround && player.pos.y - gy < 0.6)) { player.pos.y = gy; player.vel.y = Math.max(0, player.vel.y); player.onGround = player.vel.y === 0; }
      collide(player.pos, PLAYER_R);
      const pr = player.person.root;
      pr.position.copy(player.pos);
      const moving = Math.hypot(player.vel.x, player.vel.z) > 0.3;
      if (moving && !gunOut) { // with the gun out, you walk without ceasing to aim
        const yaw = Math.atan2(player.vel.x, player.vel.z);
        let dy = yaw - pr.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        pr.rotation.y += dy * Math.min(1, dt * 12);
      }
      if (!dead) player.person.setPose(moving && player.onGround ? (run ? 'run' : 'walk') : 'stand');
      player.person.update(dt, t);
      // shot down: if the character has no death animation, it falls on its back
      if (dead && !player.person.die) pr.rotation.x += (-Math.PI / 2 - pr.rotation.x) * Math.min(1, dt * 7);
      focus = player.pos.clone().add(new THREE.Vector3(0, 1.7, 0));
      cam.fov += (58 - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
      // hints: an agent to talk to or a vehicle nearby
      talkTo = agentNear();
      boardBy = talkTo || !hqNow() ? null : [...hqNow().zones.values()].find((z) => Math.hypot(z.board.at.x - player.pos.x, z.board.at.z - player.pos.z) < 2.4) || null;
      const c = talkTo || boardBy ? null : nearestCar();
      if (talkTo) hint(nearHint = say('<kbd>Enter</kbd> talk to <b>{name}</b> · <kbd>L</kbd> whip', { name: escHtml(talkTo.name) }));
      else if (boardBy) hint(nearHint = say('<kbd>Enter</kbd> see the board of <b>{p}</b>', { p: escHtml(boardBy.project.name) }));
      else if (c) hint(nearHint = say('Press <kbd>F</kbd> to get in'));
      else if (nearHint && hintText === nearHint) hint('');
    }

    // pedestrians
    for (const ped of peds) {
      const pr = ped.person.root;
      if (ped.state === 'walk' && !ped.flee && armed && !car && pr.position.distanceTo(player.pos) < 5.5) ped.flee = 2.5;
      // wasteland: the scavengers flee from the shoot-outs and explosions of the gangs
      if (raiders && ped.state === 'walk' && !ped.flee) { const z = raiders.dangerNear(pr.position, 16); if (z) { ped.flee = 3; ped.fleeFrom = _pv.set(z.x, 0, z.z).clone(); } }
      if (ped.state === 'walk' && ped.flee > 0) {
        // runs away from you (katana or horn)
        ped.flee -= dt;
        const from = ped.fleeFrom || (car ? car.mesh.position : player.pos);
        const d = pr.position.clone().sub(from); d.y = 0;
        if (d.lengthSq() < 1e-4) d.set(1, 0, 0);
        d.normalize();
        pr.position.addScaledVector(d, 6.5 * dt);
        if (realm) pr.position.y = groundY(pr.position.x, pr.position.z);
        collide(pr.position, 0.4);
        pr.rotation.y = Math.atan2(d.x, d.z);
        ped.person.setPose('run');
        ped.person.update(dt, t);
        if (ped.flee <= 0) { ped.flee = 0; ped.fleeFrom = null; ped.person.setPose('walk'); // goes back to its nearest pavement
          let bi = 0, bj = 0, bd = Infinity;
          for (let i = 0; i < LX.length; i++) for (let j = 0; j < LZ.length; j++) { const dd = Math.hypot(LX[i] - pr.position.x, LZ[j] - pr.position.z); if (dd < bd && !offLimits(i, j)) { bd = dd; bi = i; bj = j; } }
          ped.ix = bi; ped.iz = bj; ped.target = nodePos(bi, bj);
        }
      } else if (ped.state === 'walk') {
        const d = ped.target.clone().sub(pr.position);
        d.y = 0;
        const len = d.length();
        const step = ped.person.walkSpeed * dt;
        if (len <= step) { pr.position.x = ped.target.x; pr.position.z = ped.target.z; nextTarget(ped); }
        else {
          pr.position.addScaledVector(d.normalize(), step);
          const yaw = Math.atan2(d.x, d.z);
          let dy = yaw - pr.rotation.y;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          pr.rotation.y += dy * Math.min(1, dt * 8);
        }
        if (realm) pr.position.y = groundY(pr.position.x, pr.position.z); // the Wasteland is not flat
        // if a car comes at full speed, they sometimes run out of the way
        if (car && drive && drive.vel.length() > 12) {
          const cp = car.mesh.position;
          const dd = Math.hypot(cp.x - pr.position.x, cp.z - pr.position.z);
          if (dd < 7 && !ped.scared) { ped.scared = true; ped.person.walkSpeed *= 2.4; setTimeout(() => { ped.scared = false; ped.person.walkSpeed /= 2.4; }, 1500); }
        }
        ped.person.update(dt, t);
      } else if (ped.state === 'fly') {
        ped.timer += dt;
        ped.vel.y -= G * dt;
        pr.position.addScaledVector(ped.vel, dt);
        pr.rotation.x += ped.spin.x * dt; pr.rotation.y += ped.spin.y * dt; pr.rotation.z += ped.spin.z * dt;
        const floor = realm ? groundY(pr.position.x, pr.position.z) : 0.26;
        if (pr.position.y < floor) {
          pr.position.y = floor;
          ped.vel.y = Math.abs(ped.vel.y) * 0.35; ped.vel.x *= 0.6; ped.vel.z *= 0.6;
          ped.spin.multiplyScalar(0.5);
        }
        if (ped.timer > 2.2) { ped.state = 'poof'; ped.timer = 0; burst(pr.position, 10); }
      } else if (ped.state === 'cut') {
        // two halves that fly off and bounce
        ped.timer += dt;
        for (const pt of ped.parts) {
          pt.v.y -= G * dt;
          pt.o.position.addScaledVector(pt.v, dt);
          pt.o.rotation.x += pt.s.x * dt; pt.o.rotation.z += pt.s.z * dt;
          if (pt.o.position.y < 0.3) { pt.o.position.y = 0.3; pt.v.y = Math.abs(pt.v.y) * 0.3; pt.v.x *= 0.5; pt.v.z *= 0.5; pt.s.multiplyScalar(0.4); }
        }
        if (ped.timer > 2.2) {
          burst(ped.parts[0].o.position, 10);
          for (const pt of ped.parts) if (pt.o !== pr) pt.o.parent?.remove(pt.o);
          ped.parts = null;
          ped.person.restore?.();
          pr.visible = false; ped.state = 'wait'; ped.timer = 0;
        }
      } else if (ped.state === 'poof') {
        ped.timer += dt;
        pr.scale.setScalar(Math.max(0.01, 1.25 * (1 - ped.timer / 0.3)));
        if (ped.timer > 0.3) { pr.visible = false; ped.state = 'wait'; ped.timer = 0; }
      } else if (ped.state === 'wait') {
        ped.timer += dt;
        if (ped.timer > 4) spawnPed(ped);
      }
    }

    // effects
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life -= dt;
      if (f.mesh) {
        f.v.y -= G * 0.8 * dt;
        f.mesh.position.addScaledVector(f.v, dt);
        f.mesh.rotation.x += f.spin * dt; f.mesh.rotation.y += f.spin * dt;
        if (f.mesh.position.y < 0.3) { f.mesh.position.y = 0.3; f.v.multiplyScalar(0.3); }
        f.mesh.material.opacity = Math.min(1, f.life * 2);
      }
      if (f.shot) {
        const step = Math.min(f.left, 160 * dt);
        f.shot.position.addScaledVector(f.dir, step); f.left -= step;
        if (f.left <= 0) f.life = 0;
      }
      if (f.trail) {
        f.trail.material.opacity = 0.85 * Math.max(0, f.life / f.max);
        f.trail.scale.setScalar(1 + (1 - f.life / f.max) * 0.35);
      }
      if (f.label) {
        f.label.position.y += dt * 2.2;
        f.label.element.style.opacity = Math.min(1, f.life * 2.5);
      }
      if (f.life <= 0) {
        if (f.mesh) { scene.remove(f.mesh); if (!f.shared) f.mesh.material.dispose(); }
        if (f.trail) { scene.remove(f.trail); f.trail.material.dispose(); }
        if (f.shot) { scene.remove(f.shot); f.shot.material.dispose(); }
        if (f.label) { scene.remove(f.label); f.label.element.remove(); }
        fx.splice(i, 1);
      }
    }

    // the sun (the shadow box) follows you; in the Wasteland, its world is generated around you
    {
      const me = car ? car.mesh.position : player.pos;
      // in the Wasteland, its update also moves the fort (flags, fires) and its sky fixed to the camera
      if (realm) realm.update(me.x, me.z, dt, { zoom: 1, halfHeight: 4500 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) });
      if (sun && sunOff) {
        sun.target.position.set(me.x, 0, me.z);
        sun.position.copy(sun.target.position).add(sunOff);
        sun.target.updateMatrixWorld();
      }
      // with a weapon in your hand, the people standing still in the city run away
      if (!realm && city.life && (armed || gunOut) && !car && (time % 0.5) < dt) city.life.scare(player.pos, 6);
    }

    // vehicle weapons, explosions and scrap
    if (weapons) weapons.update(dt, { mg: !!car && (mgHeld || mouseMG), cannon: !!car && (cannonHeld || mouseCannon), aimYaw: camYaw + Math.PI, aimAt: car && aimOk ? aimAt : null });
    for (let i = wrecks.length - 1; i >= 0; i--) {
      const w = wrecks[i], m = w.c.mesh;
      w.t += dt;
      if (!w.landed) {
        w.v.y -= G * dt;
        m.position.addScaledVector(w.v, dt);
        m.rotation.x += w.s.x * dt; m.rotation.z += w.s.z * dt;
        const wy = world ? carY(m.position.x, m.position.z) : (T.vehicleY ?? 0.3);
        if (m.position.y <= wy && w.v.y < 0) {
          m.position.y = wy; w.landed = true;
          m.rotation.x = 0; m.rotation.z = r() < 0.4 ? Math.PI : 0; // sometimes it ends up upside down
          noise(0.3, 0.35, 300);
        }
      } else if (r() < dt * 6) weapons?.smoke(m.position.clone().setY(1.2), 0.45, 1);
      if (w.t > 12) { m.rotation.set(0, m.rotation.y, 0); w.c.wrecked = false; w.c.hp = 60; w.c.stunned = 0; city.releaseCar(w.c); wrecks.splice(i, 1); }
    }
    // health recovers by itself if nobody is after you
    if (!dead && time - lastHurt > 5 && (!police || police.stars === 0)) hp = Math.min(100, hp + dt * 6);
    if (hud) {
      $('.hhp b').style.width = hp + '%';
      $('.hhp').classList.toggle('low', hp < 30);
      $('.hvhp').classList.toggle('on', !!car);
      if (car) $('.hvhp b').style.width = (car.hp ?? 100) + '%';
      $('.hguns').classList.toggle('on', !!car);
      if (weapons) $('.hcannon u').style.width = weapons.cannonReady * 100 + '%';
    }

    // police and stars
    if (police) {
      const st = police.update(dt, audio);
      const n = police.stars;
      if (n !== shownStars) {
        shownStars = n;
        hud.querySelectorAll('.hstars > i').forEach((el, i) => el.classList.toggle('on', i < n));
        $('.hstars').classList.toggle('any', n > 0);
        if (n > 0) { $('.hstars').classList.remove('pump'); void $('.hstars').offsetWidth; $('.hstars').classList.add('pump'); }
      }
      $('.hstars').classList.toggle('search', st.searching);
      $('.hbust b').style.width = Math.min(100, st.bust * 100) + '%';
      $('.hbust').classList.toggle('on', st.bust > 0.02);
    }
    // wasteland gangs and their danger meter
    if (raiders) {
      raiders.update(dt, { dead });
      if (time - shownGangs > 0.2) {
        shownGangs = time;
        const host = raiders.hostility, st = raiders.stats;
        hud.querySelectorAll('.hgangs p').forEach((el, i) => {
          el.querySelector('s').style.width = host[i] + '%';
          el.classList.toggle('hot', host[i] >= 30);
          el.querySelector('em').textContent = String(st.byPlayer[i]);
        });
      }
    }
    if (bustedUntil && time > bustedUntil) { bustedUntil = 0; $('.hbanner').classList.remove('on'); }

    // combo running out
    const now = performance.now() / 1000;
    const left = Math.max(0, comboUntil - now);
    $('.combo').innerHTML = combo > 1 && left > 0 ? `COMBO x${combo}<i style="width:${(left / 4) * 100}%"></i>` : '';

    // third-person camera
    const dist = car ? camDist * 1.35 : camDist;
    const off = new THREE.Vector3(Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch)).multiplyScalar(dist);
    const want = focus.clone().add(off);
    // so the camera does not get inside the towers: if it hits one, it moves closer
    const probe = want.clone();
    // against a tall block or the walls of the HQ, the camera moves closer to you; against something low
    // (houses, kiosks), it rises a bit above it
    {
      const q = hqNow(), within = indoors();
      const shut = (pt) => {
        if (q && pt.y < q.H + (within ? 4 : 0.5) && q.inside(pt.x, pt.z) !== within) return true;
        return colliders.some((c) => !c.circle && !c.edge && !c.hq && c.h != null && c.h > focus.y + 6 && pt.y < c.h && pt.x > c.minX && pt.x < c.maxX && pt.z > c.minZ && pt.z < c.maxZ);
      };
      if (shut(probe)) {
        let lo = 0, hi = 1;
        for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (shut(_camT.lerpVectors(focus, want, m))) hi = m; else lo = m; }
        probe.lerpVectors(focus, want, Math.max(0.12, lo * 0.92));
      }
      for (const c of colliders) {
        if (c.circle || c.edge || c.hq || c.h == null || c.h > focus.y + 6) continue;
        if (probe.y < c.h && probe.x > c.minX && probe.x < c.maxX && probe.z > c.minZ && probe.z < c.maxZ) probe.y = c.h + 1;
      }
    }
    if (world) probe.y = Math.max(probe.y, world.heightAt(probe.x, probe.z) + 2);
    if (snapCam) { cam.position.copy(probe); snapCam = false; } else cam.position.lerp(probe, Math.min(1, dt * 10));
    if (shake > 0) {
      cam.position.add(new THREE.Vector3((r() - 0.5) * shake, (r() - 0.5) * shake, (r() - 0.5) * shake));
      shake = Math.max(0, shake - dt * 2.5);
    }
    cam.lookAt(focus);
    if (backdrop) backdrop.update(dt, 1, 4500 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));

    drawMinimap();
  }

  // ---------- minimap ----------
  function drawMinimap() {
    const g = miniCtx, S = 220;
    const meP = car ? car.mesh.position : player.pos;
    const outside = !!world; // in the Wasteland the minimap follows you; the city fits whole
    const span = outside ? 360 : Math.max(city.sw, city.sd) + 10;
    const sc = S / span;
    const cx = outside ? meP.x : 0, cz = outside ? meP.z : 0;
    const tx = (x) => S / 2 + (x - cx) * sc, tz = (z) => S / 2 + (z - cz) * sc;
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = 'rgba(8, 12, 26, .85)';
    g.fillRect(0, 0, S, S);
    if (world) {
      g.strokeStyle = 'rgba(200, 215, 240, .35)';
      for (const sg of world.roadsNear(cx, cz, span * 0.75)) {
        g.lineWidth = Math.max(2, (sg.w || 6) * sc);
        g.beginPath(); g.moveTo(tx(sg.ax), tz(sg.az)); g.lineTo(tx(sg.bx), tz(sg.bz)); g.stroke();
      }
    }
    { // the city or, in the Wasteland, the streets of the fort
      g.fillStyle = 'rgba(120, 140, 180, .25)';
      g.fillRect(tx(-city.sw / 2), tz(-city.sd / 2), city.sw * sc, city.sd * sc);
      g.fillStyle = 'rgba(200, 215, 240, .35)';
      for (let a = 0; a <= city.n; a++) g.fillRect(tx(city.roadX(a)) - 2, tz(-city.D / 2 - 3), 4, (city.D + 6) * sc);
      for (let b = 0; b <= city.m; b++) g.fillRect(tx(-city.W / 2 - 3), tz(city.roadZ(b)) - 2, (city.W + 6) * sc, 4);
    }
    const q = hqNow();
    if (q) {
      const rect = (a, col) => { g.fillStyle = col; g.fillRect(tx(a.minX), tz(a.minZ), (a.maxX - a.minX) * sc, (a.maxZ - a.minZ) * sc); };
      rect(q.campus, 'rgba(20, 28, 52, .95)'); rect(q.bounds, 'rgba(56, 225, 255, .3)'); rect(q.courtArea, 'rgba(255, 138, 61, .8)'); rect(q.cafe, 'rgba(255, 210, 122, .55)');
      for (const z of q.zones.values()) { g.fillStyle = '#' + new THREE.Color(z.accent).getHexString(); g.fillRect(tx(z.minX) + 0.6, tz(z.minZ) + 0.6, z.w * sc - 1.2, z.d * sc - 1.2); }
    }
    g.fillStyle = '#9aa4c0';
    for (const c of city.cars) if (c !== car) g.fillRect(tx(c.mesh.position.x) - 1.5, tz(c.mesh.position.z) - 1.5, 3, 3);
    g.fillStyle = '#ffd166';
    for (const p of peds) if (p.state === 'walk') { g.beginPath(); g.arc(tx(p.person.root.position.x), tz(p.person.root.position.z), 1.8, 0, Math.PI * 2); g.fill(); }
    if (police) {
      const blink = Math.sin(time * 12) > 0;
      g.fillStyle = blink ? '#ff3b4a' : '#3b7bff';
      for (const u of police.units) { g.beginPath(); g.arc(tx(u.mesh.position.x), tz(u.mesh.position.z), 3.6, 0, Math.PI * 2); g.fill(); }
      for (const c of police.cops) { g.beginPath(); g.arc(tx(c.person.root.position.x), tz(c.person.root.position.z), 2.2, 0, Math.PI * 2); g.fill(); }
    }
    if (raiders) {
      for (const u of raiders.cars) { g.fillStyle = u.wreck ? '#555' : GANGS[u.g].css; g.fillRect(tx(u.pos.x) - 3, tz(u.pos.z) - 3, 6, 6); }
      for (const m of raiders.men) if (m.state === 'run') { g.fillStyle = GANGS[m.g].css; g.beginPath(); g.arc(tx(m.pos.x), tz(m.pos.z), 2.2, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#4ade80';
      for (const L of raiders.loot) g.fillRect(tx(L.grp.position.x) - 2, tz(L.grp.position.z) - 2, 4, 4);
    }
    // you
    const me = car ? car.mesh.position : player.pos;
    const hd = car ? drive.heading : player.person.root.rotation.y;
    g.translate(tx(me.x), tz(me.z));
    g.rotate(-hd + Math.PI);
    g.fillStyle = '#ff8a3d';
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2.5); g.lineTo(-5, 5); g.closePath(); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(56, 225, 255, .4)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.stroke();
  }

  return {
    camera: cam,
    get active() { return active; },
    get away() { return !!realm; }, // in the Wasteland
    get position() { return player ? (car ? car.mesh.position : player.pos) : null; },
    toggle() { if (active) stop(); else start(); },
    start, stop, update,
    // for tests: get into the vehicle nearest to a point
    debugDrive() { if (!active || car) return false; const c = city.cars[0]; player.pos.copy(c.mesh.position); enterCar(c); return true; },
    get score() { return score; },
    // for tests
    debug: { get car() { return car; }, get drive() { return drive; }, get world() { return world; }, get hp() { return hp; }, get police() { return police; }, get raiders() { return raiders; }, get realm() { return realm; }, travel, get player() { return player; }, get peds() { return peds; }, get agents() { return agents; }, agentDown, hitRay, lashAgent, indoors, get talkTo() { return talkTo; }, get aim() { return { aimOk, mouseIn, gunOut, armed, at: aimAt.toArray().map((v) => +v.toFixed(1)), pos: player?.pos.toArray().map((v) => +v.toFixed(1)) }; }, get cam() { return cam; }, setArmed, attack },
    resize() { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); },
  };
}
