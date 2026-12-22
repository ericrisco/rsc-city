// Modo juego: bajas a la ciudad como una persona, caminas, te subes a cualquier vehículo
// y conduces. Atropellar peatones da puntos (salen volando, sin sangre) y los combos multiplican.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createPerson } from './person.js';
import { createStreetAgents } from './play/agents.js';
import { gatherResources, disposeResources } from './gpu.js';
import { openCustomizer, loadPlayerLook } from './customizer.js';
import { rng, pick, ease } from './kit.js';
import { icon } from './icons.js';
import { createPolice } from './play/police.js';
import { createRaiders, GANGS } from './play/raiders.js';
import { openParamo } from './play/paramo.js';
import { makeKatana, slashTrail, cutPerson } from './play/katana.js';
import { createWeapons } from './play/weapons.js';

const SHIRTS = [0xe07a5f, 0x3d5a80, 0x81b29a, 0xf2cc8f, 0x9b5de5, 0xf15bb5, 0x00bbf9, 0xfee440, 0x8d99ae, 0xef476f];
const WALK = 4.2, RUN = 8.5, JUMP = 7, G = 24;
const PLAYER_R = 0.45;
// bandas del páramo: solo en el estilo «wasteland» (allí no hay policía). ?raiders=1 las fuerza en cualquier estilo (pruebas)
const RAIDERS_FLAG = typeof location !== 'undefined' && new URLSearchParams(location.search).get('raiders') === '1';

export function createPlay({ scene, renderPass, labels, backdrop, orthoCamera, getCity, getBuildings, getParks, T, onStart, onStop, onEnterBuilding, getAgents = () => [], onKillAgent = null, getOfficeAgents = () => [], onWhipAgent = null, renderer = null, bloom = null, hemi = null, rim = null, sun: sunLight = null }) {
  const cam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 9000);
  scene.add(cam);
  const r = rng(99);
  // los agentes bajan a la calle; al matar a uno se pausa el juego mientras decides
  let paused = false;
  const streetAgents = createStreetAgents({ scene, r, getAgents, getBuildings: () => buildingsNow(), onKilled: async (s) => {
    if (!onKillAgent) { streetAgents.resolve(s, false); return; }
    paused = true; keys.clear();
    let gone = false;
    try { gone = await onKillAgent(s.agent); } catch { gone = false; }
    paused = false;
    if (active) streetAgents.resolve(s, gone);
  } });
  const keys = new Set();
  let active = false;
  let city = null;
  let player = null; // { person, pos, vel, yaw, onGround }
  let car = null; // coche que conduces (registro del tráfico)
  let drive = null; // { heading, vel, steer }
  let peds = [];
  let colliders = [];
  let camYaw = 0, camPitch = 0.42, camDist = 10, lastDrag = -10;
  let score = 0, combo = 1, comboUntil = 0, best = Number(localStorage.getItem('rsc-best') || 0), hits = 0;
  let shake = 0, time = 0;
  let hud = null, mini = null, miniCtx = null;
  const fx = []; // partículas y textos que suben
  let audio = null;
  let police = null;
  // el Páramo: un mundo aparte al que se viaja desde el modo juego (N). realm = null → la ciudad de los agentes
  const cityT = T; // el estilo de la ciudad (en el Páramo, T pasa a ser el tema del Páramo)
  let realm = null;
  const gangsOn = () => !!realm || RAIDERS_FLAG;
  const NO_LOTS = new Map();
  const buildingsNow = () => (realm ? NO_LOTS : getBuildings());
  const parksNow = () => (realm ? NO_LOTS : getParks());
  let raiders = null, lastGang = -1, lastGangAt = -10, shownGangs = -1; // quién te ha dado el último golpe
  let katana = null, armed = false, slashCd = 0; // katana en la mano
  let gunOut = false, gunCd = 0, mouseFire = false; // pistola a pie
  // punto de mira: el puntero del ratón proyectado sobre el suelo
  const mouseNdc = new THREE.Vector2(0, 0), aimAt = new THREE.Vector3(), aimRay = new THREE.Raycaster();
  let mouseIn = false, aimOk = false;
  let nitro = 1; // depósito de turbo (0-1)
  let shownStars = -1, bustedUntil = 0;
  let weapons = null, mgHeld = false, cannonHeld = false;
  let hp = 100, lastHurt = -10, dead = false;
  const wrecks = []; // coches del tráfico que han volado por los aires
  // el terreno: la ciudad de los agentes es llana y tiene borde (no hay nada fuera); el Páramo trae
  // su propio mundo (relieve, obstáculos, agua). world = el del Páramo o null
  let world = null, sun = null, sunOff = null, sunHome = null, shadowHome = null;
  // altura del suelo para ti (en la ciudad, la acera) y para un vehículo
  let office = null; // dentro de una empresa con tu muñeco (ver enterOffice)
  const groundY = (x, z) => (office ? office.floorY : world ? world.heightAt(x, z) : 0.26);
  const carY = (x, z) => (world ? world.heightAt(x, z) + ((T.vehicleY ?? 0.3) - 0.1) : (T.vehicleY ?? 0.3));
  // en el Páramo: ¿se puede pisar? (agua y vacío no)
  const blocked = (x, z) => !!world && /^(water|void)$/.test(world.surfaceAt(x, z));
  // la gente quieta de la ciudad (bancos, terrazas, corrillos, paradas): también se puede atropellar
  const lifeTargets = () => (!realm && city?.life ? city.life.targets.filter((tg) => tg.state === 'ok' && tg.person.root.visible) : []);

  // ---------- HUD ----------
  function buildHud() {
    hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="hscore"><small>PUNTOS</small><b class="pts">0</b><span class="combo"></span><em class="best">Récord ${best.toLocaleString('es-ES')}</em></div>
      <div class="hstars">${[0, 1, 2, 3, 4].map(() => `<i>${icon('star', { size: 22, stroke: 2.2 })}</i>`).join('')}<u class="hbust"><b></b></u></div>
      <!-- páramo (o ?raiders=1, clase .gangs del HUD): en vez de estrellas, el peligro de cada banda y el botín -->
      <div class="hgangs"><small>${icon('warn', { size: 12 })} Peligro · tus bajas</small>${GANGS.map((g) => `<p style="--c:${g.css}"><i></i><b>${g.name}</b><u><s></s></u><em>0</em></p>`).join('')}<span class="hloot">${icon('tool', { size: 13 })} Botín <b>0</b></span></div>
      <button class="hrealm"></button>
      <div class="hlife"><span class="hhp"><b></b></span><span class="hvhp"><b></b></span></div>
      <div class="hguns"><span>${icon('zap', { size: 13 })} Ametralladora <kbd>J</kbd> / clic</span><span class="hcannon">${icon('rocket', { size: 13 })} Cañón <kbd>K</kbd> / clic derecho<i><u></u></i></span><span class="hgunhint">${icon('compass', { size: 13 })} Apunta con el ratón</span></div>
      <div class="hbanner"></div>
      <div class="hhint"></div>
      <div class="hspeed"><b>0</b><small>km/h</small><i><u></u></i><em class="hnitro">${icon('zap', { size: 12 })}<i><u></u></i></em></div>
      <div class="hkeys">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> moverse</span>
        <span><kbd>⇧</kbd> correr</span><span><kbd>Espacio</kbd> saltar · freno de mano</span>
        <span><kbd>F</kbd> subir / bajar</span><span><kbd>Q</kbd> katana / pistola / nada</span><span><kbd>Clic</kbd> cortar o disparar hacia el puntero</span>
        <span><kbd>⇧</kbd> en coche: turbo · <kbd>H</kbd> claxon</span><span><kbd>J</kbd> ametralladora · <kbd>K</kbd> cañón</span><span><kbd>C</kbd> personalizar tu muñeco</span><span><kbd>Enter</kbd> en una puerta: subir a la empresa · dentro, clic o <kbd>E</kbd>: latigazo</span><span><kbd>Ratón</kbd> apuntar · arrastrar con clic derecho: girar cámara</span><span><kbd>M</kbd> sonido</span><span><kbd>N</kbd> Páramo / ciudad</span><span><kbd>Esc</kbd> salir</span>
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

  // ---------- sonido (sintetizado, sin ficheros) ----------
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

  // ---------- mundo: obstáculos y aceras ----------
  function buildColliders() {
    colliders = [];
    // el borde de la ciudad (muralla, malecón, campo de fuerza, valla): de aquí no se pasa
    const W2 = city.sw / 2 - 1.1, D2 = city.sd / 2 - 1.1;
    const walls = 50;
    if (!world) colliders.push({ minX: -W2 - walls, maxX: -W2, minZ: -D2 - walls, maxZ: D2 + walls, edge: true });
    if (!world) colliders.push({ minX: W2, maxX: W2 + walls, minZ: -D2 - walls, maxZ: D2 + walls, edge: true });
    if (!world) colliders.push({ minX: -W2, maxX: W2, minZ: -D2 - walls, maxZ: -D2, edge: true });
    if (!world) colliders.push({ minX: -W2, maxX: W2, minZ: D2, maxZ: D2 + walls, edge: true });
    for (const [, e] of buildingsNow()) {
      const h = e.b.W / 2 + 0.35;
      colliders.push({ minX: e.lot.x - h, maxX: e.lot.x + h, minZ: e.lot.z - h, maxZ: e.lot.z + h, building: e });
    }
    for (const h of city.houses) {
      const p = h.group.position;
      colliders.push({ minX: p.x - 2.9, maxX: p.x + 2.9, minZ: p.z - 2.9, maxZ: p.z + 2.9 });
    }
    for (const [, g] of parksNow()) {
      if (!g) continue;
      const p = g.position;
      colliders.push({ circle: true, x: p.x, z: p.z, r: 7.4 });
    }
    // edificios, gradas, puestos y pilares de los barrios (h = altura, para disparos y cámara)
    if (!realm) for (const o of city.obstacles || []) colliders.push({ ...o });
  }

  // empuja un círculo fuera de los obstáculos; devuelve la normal del choque (o null)
  function collide(pos, rad) {
    let hitN = null;
    // el autobús de la ciudad: una caja que se mueve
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
          // dentro del todo: salir por el lado más cercano
          const opts = [[c.minX - rad - pos.x, 0], [c.maxX + rad - pos.x, 0], [0, c.minZ - rad - pos.z], [0, c.maxZ + rad - pos.z]];
          opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
          pos.x += opts[0][0]; pos.z += opts[0][1];
          hitN = new THREE.Vector3(Math.sign(opts[0][0]), 0, Math.sign(opts[0][1]));
        }
      }
    }
    return hitN;
  }

  // las aceras: líneas a ±SIDE de cada calle; los peatones van de cruce en cruce
  let LX = [], LZ = [];
  function sidewalks() {
    LX = []; LZ = [];
    for (let k = 0; k <= city.n; k++) LX.push(city.roadX(k) - city.SIDE, city.roadX(k) + city.SIDE);
    for (let k = 0; k <= city.m; k++) LZ.push(city.roadZ(k) - city.SIDE, city.roadZ(k) + city.SIDE);
  }
  const nodePos = (ix, iz) => new THREE.Vector3(LX[ix], realm ? groundY(LX[ix], LZ[iz]) : 0.26, LZ[iz]);

  function spawnPed(ped) {
    const ix = Math.floor(r() * LX.length), iz = Math.floor(r() * LZ.length);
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
    const [ix, iz] = pick(opts, r);
    ped.ix = ix; ped.iz = iz;
    ped.target = nodePos(ix, iz);
  }

  function makePeds() {
    let count = Math.min(70, 26 + city.n * 4);
    if (gangsOn()) count = Math.round(count * 0.35); // en el páramo quedan pocos civiles (chatarreros)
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

  // ---------- efectos ----------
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
    b.textContent = score.toLocaleString('es-ES');
    b.classList.remove('pump'); void b.offsetWidth; b.classList.add('pump');
    $('.best').textContent = `Récord ${best.toLocaleString('es-ES')}`;
  }

  // ---------- entrar y salir ----------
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
    const person = createPerson('jugador', 'claude', { look: loadPlayerLook(), logo: false });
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
    hint(gangsOn() ? 'Tres bandas se matan entre ellas y, si te acercas o les disparas, irán a por ti. Recoge el botín que sueltan.' : `Camina hasta un vehículo y pulsa <kbd>F</kbd>. <kbd>Q</kbd> saca la katana. <kbd>N</kbd> viaja al Páramo.`);
    setTimeout(() => hint(''), 6000);
    if (opts.world === 'wasteland') travel(); // para el botón «Jugar en el Páramo» de la interfaz
  }

  // ---------- una «sesión» = el mundo donde juegas: la ciudad de los agentes o el Páramo ----------
  // Monta todo lo que depende del mundo: terreno, colisiones, peatones, tu sitio de salida, policía o bandas
  function setupSession() {
    // Páramo: todo es terreno de su mundo. Ciudad: llana y cerrada por su borde
    world = realm ? realm.world : null;
    // sombras: en la ciudad, una caja pequeña que te sigue (nítidas); en el Páramo, la de siempre
    if (sun && shadowHome) {
      const sc = sun.shadow.camera, sp = 75;
      Object.assign(sc, realm ? shadowHome : { left: -sp, right: sp, top: sp, bottom: -sp });
      sc.updateProjectionMatrix();
    }
    // armas del vehículo (y su reserva fija de luces de explosión): una por sesión, se desmonta al viajar
    weapons = createWeapons({ scene, r, sfx: { blip, noise }, onShake: (v) => { shake = Math.max(shake, v); }, hitRay, solidAt, blast });
    buildColliders();
    sidewalks();
    makePeds();
    if (!realm) streetAgents.spawn();
    spawnPoint(player.pos);
    player.vel.set(0, 0, 0);
    player.person.root.position.copy(player.pos);
    world?.warm(player.pos.x, player.pos.z);
    camYaw = realm ? Math.atan2(player.pos.x - realm.center.x, player.pos.z - realm.center.z) : Math.PI; // la cámara empieza detrás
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
    // bandas: en el Páramo (o con ?raiders=1); allí no hay policía
    raiders = gangsOn() ? createRaiders({
      scene, T, r, getCity: () => city, getWorld: () => world, collide,
      getTarget: () => ({ pos: player.pos, inCar: !!car, carPos: car?.mesh.position, vel: drive?.vel || player.vel, speed: drive ? drive.vel.length() : 0 }),
      getTraffic: () => city.cars, sfx: { blip, noise }, burst, sparks, floatText, addScore,
      explode: (...a) => weapons?.explode(...a), smoke: (...a) => weapons?.smoke(...a),
      carY: (x, z) => (world ? carY(x, z) : (T.vehicleY ?? 0.3)), footY: (x, z) => (world ? groundY(x, z) : 0.26),
      blocked: (x, z) => (world ? blocked(x, z) : false), rayWalls,
      hitPlayer: gangHitsPlayer, onLoot: takeLoot, runOverPeds: gangRunsOverPeds,
      gates: realm?.gates, // las puertas del fortín
    }) : null;
    lastGang = -1; shownGangs = -1;
    hp = 100; dead = false; lastHurt = -10;
    hud?.classList.toggle('gangs', gangsOn());
    hud?.classList.toggle('paramo', !!realm);
    document.body.classList.toggle('paramo', !!realm); // oculta las etiquetas de la ciudad (main.js las reenseña cada fotograma)
    if (hud) $('.hrealm').innerHTML = realm ? `${icon('city', { size: 14 })} Volver a la ciudad <kbd>N</kbd>` : `${icon('compass', { size: 14 })} Ir al Páramo <kbd>N</kbd>`;
  }
  // dónde apareces: en la ciudad, la acera más cercana al centro; en el Páramo, el fuerte (junto a un vehículo)
  function spawnPoint(out) {
    if (realm) return realm.spawn(out); // al lado de un coche aparcado del fortín
    let bx = 0, bz = 0, bd = Infinity;
    for (let i = 0; i < LX.length; i++) for (let j = 0; j < LZ.length; j++) { const d = Math.hypot(LX[i], LZ[j] - 6); if (d < bd) { bd = d; bx = i; bz = j; } }
    return out.copy(nodePos(bx, bz));
  }
  // desmonta lo que depende del mundo (tú, la cámara, las armas y la puntuación se quedan)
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
    streetAgents.clear();
    for (const f of fx) {
      if (f.mesh) scene.remove(f.mesh); if (f.shot) scene.remove(f.shot); if (f.trail) scene.remove(f.trail);
      if (f.label) { scene.remove(f.label); f.label.element.remove(); }
    }
    fx.length = 0;
    weapons?.dispose(); weapons = null; // trazadoras, humo y luces de explosión
  }

  // ---------- viajar entre la ciudad y el Páramo (un mundo aparte) ----------
  let traveling = false, hiddenCity = null;
  const fadeTo = (on) => new Promise((res) => {
    const f = hud?.querySelector('.hfade');
    if (!f) return res();
    f.classList.toggle('on', on);
    setTimeout(res, on ? 420 : 50);
  });
  // esconde la ciudad entera (torres, casas, tráfico, gente y sus etiquetas) y lo devuelve todo luego
  function hideCity(only) {
    const objs = [], tags = [];
    for (const o of scene.children) {
      if (!only.has(o)) continue; // lo que ha añadido el Páramo no se toca
      if (o === cam || o === player?.person.root || o.isLight || !o.visible) continue;
      o.visible = false; objs.push(o);
      o.traverse((x) => { if (x.isCSS2DObject && x.visible) { x.visible = false; tags.push(x); } });
    }
    const bd = backdrop?.group; // el cielo del estilo de la ciudad
    if (bd?.visible) bd.visible = false;
    return () => { for (const o of objs) o.visible = true; for (const x of tags) x.visible = true; if (bd) bd.visible = true; };
  }
  // luces, bloom y renderer sobre los que el Páramo pone su aspecto (si main.js no los pasa, se buscan las luces en la escena)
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
      // al volver del Páramo: apunta todo lo que hay ahora (su mundo, bandas, coches…) para soltarlo luego
      const leaving = realm ? gatherResources(scene) : null;
      teardownSession();
      if (!realm) {
        const before = new Set(scene.children); // la ciudad, tal como está ahora
        const P = openParamo({ scene, seed: 1234 });
        hiddenCity = hideCity(before); // ciudad, tráfico, gente, etiquetas y el cielo del estilo
        P.applyLook(lookTargets()); // luces, exposición, bloom, niebla, fondo y su cielo
        realm = P;
        T = P.T;
        city = paramoCity(P);
      } else leaveParamo();
      setupSession();
      // lo que era solo del Páramo (lo que ya no está en la escena) sale de la tarjeta gráfica
      if (leaving) disposeResources(leaving, gatherResources(scene));
      hint(realm ? '<b>El Páramo</b>: tres bandas se matan entre ellas y, si te acercas o les disparas, irán a por ti. Tienes un vehículo al lado (<kbd>F</kbd>).' : '');
      setTimeout(() => hint(''), 6000);
    } catch (err) {
      console.error('No se ha podido viajar', err);
    } finally {
      await fadeTo(false);
      traveling = false;
    }
  }
  function leaveParamo() {
    realm.restoreLook();
    realm.dispose();
    hiddenCity?.(); hiddenCity = null;
    realm = null;
    T = cityT;
    city = getCity();
  }
  // el fortín del Páramo visto como «ciudad» por el resto del modo juego: su rejilla de calles
  // (aceras para los chatarreros, navegación de las bandas, minimapa) y sus coches aparcados para robar
  function paramoCity(P) {
    const h = P.hub;
    return {
      paramo: true, group: h.group, n: h.n, m: h.m, roadX: h.roadX, roadZ: h.roadZ, sw: h.sw, sd: h.sd, W: h.W, D: h.D,
      SIDE: 4, houses: [], cars: P.parked,
      releaseCar(c) { c.driven = false; },
    };
  }

  // ---------- dentro de una empresa, con tu muñeco ----------
  // Enter en la puerta: subes en ascensor a la planta de oficina (arriba de la torre), la tapa se abre
  // y caminas entre las mesas. Clic o E cerca de un agente: latigazo. Enter en el ascensor: a la calle.
  // (office se declara arriba, junto a groundY) { e, floorY, cx, cz, half, elev, desks: [{x, z, hx, hz}], cam: [dist, pitch], street }
  async function enterOffice(e) {
    if (office || traveling || car || dead) return;
    traveling = true;
    keys.clear(); mouseFire = false;
    try {
      await fadeTo(true);
      if (armed) setArmed(false);
      if (gunOut) setGun(false);
      police?.clear();
      const b = e.b;
      b.group.updateMatrixWorld(true);
      const floorY = b.group.position.y + b.officeY + 0.12;
      const half = b.W / 2 - 0.45;
      const elev = b.toWorld(b.elevatorPoint).setY(floorY);
      const desks = b.desks.map((d) => { const c = d.center ? b.toWorld(d.center) : b.toWorld(d.seat); return { x: c.x, z: c.z, hx: 0.75 + 0.28, hz: 0.4 + 0.28 }; });
      // cartel sobre el ascensor: aparece al acercarte
      const tipEl = document.createElement('div');
      tipEl.className = 'lifttip';
      tipEl.innerHTML = `${icon('down', { size: 14 })}<span>Ascensor</span><kbd>Enter</kbd><small>bajar a la calle</small>`;
      const tip = new CSS2DObject(tipEl);
      tip.position.set(elev.x, floorY + 2.9, elev.z + 0.2);
      scene.add(tip);
      office = { e, floorY, cx: e.lot.x, cz: e.lot.z, half, elev, desks, tip, cam: [camDist, camPitch], street: player.pos.clone() };
      player.pos.set(elev.x, floorY, elev.z + 1.6);
      player.vel.set(0, 0, 0);
      player.person.root.position.copy(player.pos);
      player.person.root.rotation.set(0, 0, 0);
      // cámara delante (+z) mirando al fondo: la tapa se abre hacia atrás y no tapa nada
      camDist = 7; camPitch = 0.95; camYaw = 0; snapCam = true;
      document.body.classList.add('inoffice');
      b.open(0);
      streetAgents.hideProject(b.project.id, true);
      hint(`<b>${b.project.name}</b>: clic o <kbd>E</kbd> cerca de un agente para darle un latigazo · <kbd>Enter</kbd> en el ascensor para bajar`);
      setTimeout(() => { if (office) hint(''); }, 7000);
    } finally {
      await fadeTo(false);
      traveling = false;
    }
  }
  async function exitOffice(instant = false) {
    if (!office) return;
    if (!instant) { traveling = true; await fadeTo(true); }
    const o = office;
    office = null;
    scene.remove(o.tip); o.tip.element.remove();
    o.e.b.close();
    streetAgents.hideProject(o.e.b.project.id, false);
    [camDist, camPitch] = o.cam; snapCam = true;
    document.body.classList.remove('inoffice');
    if (player) {
      player.pos.set(o.e.lot.x, 0.26, o.e.lot.z + o.e.b.W / 2 + 1.6);
      player.vel.set(0, 0, 0);
      player.person.root.position.copy(player.pos);
    }
    if (!instant) { await fadeTo(false); traveling = false; }
  }
  // las mesas y las paredes de la planta: cajas de las que te empujan
  function officeCollide(pos) {
    const o = office, R = PLAYER_R;
    pos.x = Math.max(o.cx - o.half + R, Math.min(o.cx + o.half - R, pos.x));
    pos.z = Math.max(o.cz - o.half + R, Math.min(o.cz + o.half - R, pos.z));
    for (const d of o.desks) {
      const dx = pos.x - d.x, dz = pos.z - d.z;
      if (Math.abs(dx) < d.hx && Math.abs(dz) < d.hz) {
        const px = d.hx - Math.abs(dx), pz = d.hz - Math.abs(dz);
        if (px < pz) pos.x = d.x + Math.sign(dx || 1) * d.hx; else pos.z = d.z + Math.sign(dz || 1) * d.hz;
      }
    }
  }
  // latigazo: el agente que señalas con el ratón o, si no, el más cercano delante de ti
  let lashCd = 0, snapCam = false;
  const _camT = new THREE.Vector3();
  function officeLash() {
    if (!office || dead || lashCd > 0) return;
    const list = getOfficeAgents(office.e.b.project.id) || [];
    let best = null, bd = Infinity;
    for (const a of list) {
      const p = a.person.root.getWorldPosition(new THREE.Vector3());
      const d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (d > 3.6) continue;
      const score = aimOk ? Math.hypot(p.x - aimAt.x, p.z - aimAt.z) + d * 0.25 : d;
      if (score < bd) { bd = score; best = { a, p }; }
    }
    if (!best) { hint('Acércate a un agente para darle un latigazo'); setTimeout(() => { if (office) hint(''); }, 2000); return; }
    lashCd = 0.6;
    const pr = player.person.root;
    pr.rotation.y = Math.atan2(best.p.x - player.pos.x, best.p.z - player.pos.z);
    player.person.attack?.();
    const hand = new THREE.Vector3();
    if (player.person.handR) player.person.handR.getWorldPosition(hand); else hand.copy(player.pos).setY(player.pos.y + 1.4);
    onWhipAgent?.(best.a.id, hand);
  }

  function stop() {
    if (!active) return;
    if (office) exitOffice(true);
    if (car) leaveCar();
    active = false;
    teardownSession();
    if (realm) leaveParamo();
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
    document.body.classList.remove('playing', 'paramo');
    onStop?.();
  }

  let hintText = '';
  function hint(html) {
    if (!hud || html === hintText) return;
    hintText = html;
    $('.hhint').innerHTML = html;
    $('.hhint').classList.toggle('on', !!html);
  }

  // ---------- vehículos ----------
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
      // a caballo: te sientas tú (se ve) en lugar del jinete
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

  // ---------- tu muñeco: personalizarlo en mitad de la partida ----------
  let custom = null;
  function customize() {
    keys.clear(); mgHeld = cannonHeld = false;
    custom = openCustomizer({
      onSave: (look) => {
        if (!player || car) return;
        const old = player.person.root;
        const person = createPerson('jugador', 'claude', { look, logo: false });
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
  // punto de mira: rayo de la cámara por el puntero contra un plano a la altura del arma
  function updateAim() {
    const aiming = active && !dead && (!!car || gunOut || armed);
    document.body.classList.toggle('aiming', aiming && mouseIn);
    aimOk = false;
    if (!mouseIn || !player) return;
    // el punto de mira es lo que hay de verdad bajo el puntero: una persona, un vehículo,
    // una pared o el suelo (si es el cielo, un punto lejano en esa dirección)
    aimRay.setFromCamera(mouseNdc, cam);
    const o = aimRay.ray.origin, d = aimRay.ray.direction;
    if (office) {
      if (d.y >= -0.01) return;
      const tt = (office.floorY - o.y) / d.y;
      aimAt.copy(o).addScaledVector(d, tt); aimOk = true;
      return;
    }
    const MAXT = 220;
    const hit = hitRay(o, d, MAXT);
    let t = hit ? hit.dist : MAXT;
    // suelo: avanza por el rayo hasta quedar por debajo del terreno y afina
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
    // con la pistola, el muñeco mira hacia donde apuntas
    if (aimOk && gunOut && !car) {
      const pr = player.person.root;
      let dy = Math.atan2(aimAt.x - player.pos.x, aimAt.z - player.pos.z) - pr.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      pr.rotation.y += dy * 0.35;
    }
  }

  // ---------- pistola ----------
  function setGun(on) {
    if (!player || car) return;
    if (on && armed) setArmed(false);
    gunOut = on;
    player.person.hold?.(on ? 'gun' : null);
    if (on) { blip(900, 500, 0.08, 'square', 0.1); noise(0.05, 0.1, 3000); }
  }
  // Q: nada → katana → pistola → nada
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
    // la bala va en 3D hasta el punto de mira y acaba allí (o antes, si toca algo)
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
    impact(from.clone().addScaledVector(dir, L)); // impacto justo donde acaba la bala
    noise(0.08, 0.22, 1800);
    blip(240, 90, 0.08, 'square', 0.12);
    shake = Math.max(shake, 0.06);
    police?.addHeat(3); // los disparos llaman la atención
    raiders?.alarm(player.pos, 1.5); // y ponen nerviosas a las bandas que los oyen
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
        addScore(150, pp, '¡CORTE!');
        police?.addHeat(45);
        n++;
      }
    }
    for (const tg of lifeTargets()) {
      const pp = tg.person.root.position;
      const dx = pp.x - player.pos.x, dz = pp.z - player.pos.z, dd = Math.hypot(dx, dz);
      if (dd < 2.9 && dd > 0.01 && (dx * dir.x + dz * dir.z) / dd > 0.35 && city.life.knock(tg, dir.clone().multiplyScalar(6).setY(5))) { sparks(pp); addScore(150, pp, '¡CORTE!'); police?.addHeat(45); n++; }
    }
    for (const sa of streetAgents.targets) {
      const pp = sa.person.root.position;
      const dx = pp.x - player.pos.x, dz = pp.z - player.pos.z, dd = Math.hypot(dx, dz);
      if (dd < 2.9 && dd > 0.01 && (dx * dir.x + dz * dir.z) / dd > 0.35 && agentDown(sa, dir.clone().multiplyScalar(6).setY(5))) { sparks(pp); n++; }
    }
    n += police?.slash(player.pos, dir, 2.9, 0.35, (p, dd) => { sparks(p.root.position); return cutPerson(scene, p, dd, r); }) || 0;
    n += raiders?.slash(player.pos, dir, 2.9, 0.35, (p, dd) => { sparks(p.root.position); return cutPerson(scene, p, dd, r); }) || 0;
    if (n) { blip(220, 80, 0.3, 'sawtooth', 0.2); shake = Math.max(shake, 0.25 + n * 0.1); flash('rgba(200, 240, 255, .18)'); }
  }
  // chispas blancas y azules (no sangre)
  // impacto de bala: chispas pequeñas exactamente en el punto (material compartido)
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
    $('.pts').textContent = score.toLocaleString('es-ES');
    banner(`<b>DETENIDO</b><small>−${lost.toLocaleString('es-ES')} puntos</small>`);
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

  // ---------- combate: disparos, explosiones, vida ----------
  const _v = new THREE.Vector3();
  const _c = new THREE.Vector3();
  // distancia de un rayo a una esfera (o null)
  function raySphere(o, d, c, rad, range) {
    _v.copy(c).sub(o);
    const t = _v.dot(d);
    if (t < 0 || t > range) return null;
    const d2 = _v.lengthSq() - t * t;
    return d2 <= rad * rad ? t - Math.sqrt(rad * rad - d2) : null;
  }
  // rayo contra edificios (cajas altas)
  function rayWalls(o, d, range) {
    let best = range;
    for (const c of colliders) {
      if (c.circle || c.edge) continue;
      if (c.building && o.y > c.building.b.height) continue;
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
  // ha caído un agente de verdad: sin puntos ni policía, solo la pregunta
  function agentDown(sa, vel) {
    if (!streetAgents.kill(sa, vel)) return false;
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
    if (pts) addScore(pts, ped.person.root.position, label); // 0 = no lo has hecho tú (explosión de las bandas)
    police?.addHeat(30);
  }
  function wreckCar(c, vel, silent = false) {
    if (c.wrecked || c === car) return;
    c.wrecked = true; c.stunned = 1e9;
    wrecks.push({ c, v: new THREE.Vector3(vel.x, 11 + r() * 5, vel.z), s: new THREE.Vector3((r() - 0.5) * 7, 0, (r() - 0.5) * 7), t: 0, landed: false });
    if (!silent) addScore(200, c.mesh.position, '¡BOOM!');
    police?.addHeat(40);
  }
  // lo primero que encuentra un disparo: peatones, agentes, patrullas, coches o una pared
  function hitRay(o, d, range) {
    let best = rayWalls(o, d, range), hit = null;
    const consider = (t, apply) => { if (t != null && t < best) { best = t; hit = apply; } };
    for (const ped of peds) if (ped.state === 'walk') consider(raySphere(o, d, _c.copy(ped.person.root.position).setY(1), 0.75, best), (dir) => launchPed(ped, dir.clone().multiplyScalar(9).setY(6), 120, 'DIANA'));
    for (const sa of streetAgents.targets) consider(raySphere(o, d, _c.copy(sa.person.root.position).setY(1), 0.75, best), (dir) => agentDown(sa, dir.clone().multiplyScalar(9).setY(6)));
    for (const tg of lifeTargets()) consider(raySphere(o, d, _c.copy(tg.person.root.position).setY(0.9), 0.75, best), (dir) => { if (city.life.knock(tg, dir.clone().multiplyScalar(9).setY(6))) { burst(tg.person.root.position, 14); addScore(120, tg.person.root.position, 'DIANA'); police?.addHeat(30); } });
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
      if (p.x > c.minX && p.x < c.maxX && p.z > c.minZ && p.z < c.maxZ && (!c.building || p.y < c.building.b.height) && (c.h == null || p.y < c.h)) return true;
    }
    return false;
  }
  // la onda expansiva: todo lo que pilla sale volando
  function blast(p, R, power) {
    const push = (pos, k) => new THREE.Vector3(pos.x - p.x, 0, pos.z - p.z).normalize().multiplyScalar(14 * k).setY(10 + 8 * k);
    const npc = !!raiders?.npcBlast; // la ha provocado una banda: no son puntos tuyos
    for (const ped of peds) { const d = ped.person.root.position.distanceTo(p); if (d < R) launchPed(ped, push(ped.person.root.position, 1 - d / R), npc ? 0 : 150, 'EXPLOSIÓN'); }
    for (const sa of streetAgents.targets) { const d = sa.person.root.position.distanceTo(p); if (d < R) agentDown(sa, push(sa.person.root.position, 1 - d / R)); }
    for (const tg of lifeTargets()) { const d = tg.person.root.position.distanceTo(p); if (d < R && city.life.knock(tg, push(tg.person.root.position, 1 - d / R))) addScore(150, tg.person.root.position, 'EXPLOSIÓN'); }
    raiders?.blast(p, R, power);
    if (police) {
      for (const c of police.cops) { const d = c.person.root.position.distanceTo(p); if (d < R) police.hitCop(c, push(c.person.root.position, 1 - d / R)); }
      for (const u of police.units) { const d = u.mesh.position.distanceTo(p); if (d < R + 1) police.damageUnit(u, 180 * power * (1 - d / (R + 1)) + 40, push(u.mesh.position, 1).normalize()); }
    }
    for (const c of city.cars) { if (c === car) continue; const d = c.mesh.position.distanceTo(p); if (d < R + 1) wreckCar(c, push(c.mesh.position, 1 - d / (R + 1)).multiplyScalar(0.4), npc); }
    // a ti también te alcanza
    const me = car ? car.mesh.position : player.pos;
    const d = me.distanceTo(p);
    if (d < R) { if (npc && raiders.creditGang >= 0) { lastGang = raiders.creditGang; lastGangAt = time; } if (car) hurtCar(60 * (1 - d / R) * power); else hurt(70 * (1 - d / R) * power); }
  }
  // un agente te dispara: trazadora roja; a veces falla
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
      // el vehículo revienta: sales despedido y queda hecho chatarra
      const c = car;
      const at = c.mesh.position.clone();
      leaveCar();
      wreckCar(c, new THREE.Vector3(0, 0, 0));
      weapons?.explode(at, 5, 0.6);
      hurt(35);
    }
  }
  // ---------- bandas: te dan, te pisan, sueltan botín ----------
  function gangHitsPlayer(footDmg, carDmg, g) {
    if (dead) return;
    lastGang = g; lastGangAt = time;
    if (car) hurtCar(carDmg); else hurt(footDmg);
  }
  function takeLoot(kind, pos, label) {
    let txt = '';
    if (kind === 'vida') { hp = Math.min(100, hp + 35); txt = '+35 VIDA'; }
    else if (kind === 'chapa') { if (car) { car.hp = Math.min(100, (car.hp ?? 100) + 45); txt = '+45 CHAPA'; } else { hp = Math.min(100, hp + 15); txt = '+15 VIDA'; } }
    else { nitro = 1; txt = 'TURBO LLENO'; if (!car) hp = Math.min(100, hp + 10); }
    floatText(pos, `${txt}<small>${label === 'TURBO' ? 'BOTÍN' : 'BOTÍN · ' + label}</small>`, 'loot');
    blip(660, 1320, 0.18, 'triangle', 0.18);
    flash('rgba(80, 255, 160, .16)');
    if (hud) $('.hloot b').textContent = String(raiders.stats.lootTaken);
  }
  // los coches de las bandas también se llevan por delante a los chatarreros (sin puntos para ti)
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
    $('.pts').textContent = score.toLocaleString('es-ES');
    const byCops = police && police.stars > 0;
    const byGang = raiders && lastGang >= 0 && time - lastGangAt < 4 ? GANGS[lastGang] : null;
    if (byGang) banner(`<b class="ko">LIQUIDADO</b><small>Te ha cazado la banda <span style="color:${byGang.css}">${byGang.name}</span> · −${lost.toLocaleString('es-ES')} puntos</small>`);
    else banner(`<b class="ko">${byCops ? 'ABATIDO' : 'K.O.'}</b><small>${byCops ? 'La policía no detiene: dispara · ' : ''}−${lost.toLocaleString('es-ES')} puntos</small>`);
    player.person.die?.();
    police?.clear();
    raiders?.playerDied();
    blip(300, 60, 1.2, 'sawtooth', 0.25);
    setTimeout(() => {
      if (!active) return;
      spawnPoint(player.pos); // la acera del centro o, en el Páramo, el fuerte
      player.person.root.rotation.set(0, 0, 0);
      player.person.restore?.();
      player.person.setPose('stand');
      hp = 100; dead = false;
    }, 2200);
  }

  // ---------- teclado y ratón ----------
  addEventListener('keydown', (e) => {
    if (!active || paused) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    keys.add(e.code);
    if (office) { if (e.code === 'KeyE') officeLash(); if (['KeyF', 'KeyN', 'KeyQ', 'KeyJ', 'KeyK', 'KeyC', 'KeyE', 'KeyH', 'Space'].includes(e.code)) { if (e.code === 'Space') e.preventDefault(); return; } }
    if (e.code === 'KeyF') { if (car) leaveCar(); else { const c = nearestCar(); if (c) { if (armed) setArmed(false); if (gunOut) setGun(false); enterCar(c); } } }
    if (e.code === 'KeyQ' && !car) cycleWeapon();
    if (e.code === 'KeyC' && !car && !custom) customize();
    if (e.code === 'KeyE') attack();
    if (e.code === 'KeyH' && !e.repeat) horn();
    if (e.code === 'KeyJ') mgHeld = true;
    if (e.code === 'KeyK') cannonHeld = true;
    if (e.code === 'KeyN' && !e.repeat) travel(); // viajar al Páramo / volver a la ciudad
    if (e.code === 'KeyM' && audio) {
      const muted = audio.master.gain.value > 0;
      audio.master.gain.value = muted ? 0 : 0.5;
      localStorage.setItem('rsc-mute', muted ? '1' : '0');
    }
    if (e.code === 'Enter' && office) { if (Math.hypot(player.pos.x - office.elev.x, player.pos.z - office.elev.z) < 2) exitOffice(); return; }
    if (e.code === 'Enter' && !car && doorNear) { enterOffice(doorNear); return; }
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
  // el ratón apunta: clic izquierdo dispara o corta hacia el puntero; clic derecho
  // arrastrado gira la cámara (en un vehículo, el clic derecho es el cañón)
  labels.addEventListener('pointerdown', (e) => {
    if (!active || paused) return;
    setMouse(e);
    if (e.button === 2) {
      if (car) mouseCannon = true;
      else drag = [e.clientX, e.clientY];
      return;
    }
    if (office) { officeLash(); return; }
    if (car) { mouseMG = true; return; }
    if (gunOut) { mouseFire = true; fireGun(); return; }
    if (armed) { attack(); return; }
    drag = [e.clientX, e.clientY]; down = [e.clientX, e.clientY]; // sin arma: arrastrar gira la cámara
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

  // ---------- bucle ----------
  let doorNear = null;
  function update(dt, t) {
    if (!active) return;
    if (paused) { streetAgents.update(0, t); return; }
    streetAgents.update(dt, t);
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
      // --- conducir: arcade con derrape ---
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
      if (car.mesh.userData.seat) player.person.update(dt, t); // a caballo se te ve: anímalo
      p.y = carY(p.x, p.z) + (T.hover ? Math.sin(t * 3) * 0.1 : 0);
      car.mesh.rotation.set(0, d.heading, 0);
      if (world && !T.hover) {
        // inclina el vehículo con la cuesta
        const fx = Math.sin(d.heading) * 1.6, fz = Math.cos(d.heading) * 1.6;
        car.mesh.rotation.x = -Math.atan2(world.heightAt(p.x + fx, p.z + fz) - world.heightAt(p.x - fx, p.z - fz), 3.2);
      }
      if (T.hover) car.mesh.rotation.z = -d.steer * speedK * 0.35;
      else car.mesh.rotation.z = -d.steer * speedK * 0.06;
      if (!world || T.hover) car.mesh.rotation.x = -(fwdIn * 0.02);
      // atropellos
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
          addScore(100 + Math.round(speed * 4), pp, speed > 25 ? '¡A TODO GAS!' : '');
          police?.addHeat(35);
          blip(700 + r() * 300, 120, 0.35, 'square', 0.22);
          noise(0.12, 0.25, 2200);
          shake = Math.max(shake, 0.35);
          flash('rgba(255, 210, 80, .22)');
        }
      }
      if (speed > 3.5) for (const sa of streetAgents.targets) {
        const pp = sa.person.root.position;
        if (Math.hypot(pp.x - p.x, pp.z - p.z) < 2.0 && agentDown(sa, d.vel.clone().multiplyScalar(0.9).add(new THREE.Vector3(0, 8 + speed * 0.35, 0)))) { hits++; shake = Math.max(shake, 0.35); blip(700, 120, 0.35, 'square', 0.22); }
      }
      // la gente de los bancos, terrazas y paradas
      if (speed > 3.5) for (const tg of lifeTargets()) {
        const pp = tg.person.root.position;
        if (Math.hypot(pp.x - p.x, pp.z - p.z) < 2.0 && city.life.knock(tg, d.vel.clone().multiplyScalar(0.9).add(new THREE.Vector3((r() - 0.5) * 4, 8 + speed * 0.35, (r() - 0.5) * 4)))) {
          hits++; burst(pp); addScore(100 + Math.round(speed * 4), pp, ''); police?.addHeat(35);
          blip(700 + r() * 300, 120, 0.35, 'square', 0.22); shake = Math.max(shake, 0.3);
        }
      }
      police?.runOver(p, d.vel, speed);
      raiders?.runOver(p, d.vel, speed);
      // golpes a otros vehículos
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
            addScore(50, cp, '¡CHAPA!');
            noise(0.3, 0.4, 400);
            shake = Math.max(shake, 0.5);
          }
        }
      }
      // sonido del motor
      if (audio) {
        const f = 45 + speed * 3.2 + (fwdIn ? 12 : 0);
        audio.eng.frequency.setTargetAtTime(f, audio.ctx.currentTime, 0.05);
        audio.eng2.frequency.setTargetAtTime(f * 0.5, audio.ctx.currentTime, 0.05);
        audio.lp.frequency.setTargetAtTime(300 + speed * 40, audio.ctx.currentTime, 0.05);
      }
      // HUD de velocidad
      const kmh = Math.round(speed * 3.6);
      $('.hspeed').classList.add('on');
      $('.hspeed b').textContent = kmh;
      $('.hspeed > i u').style.width = Math.min(100, (speed / MAX) * 100) + '%';
      $('.hnitro u').style.width = nitro * 100 + '%';
      $('.hnitro').classList.toggle('on', boost);
      // la cámara se pone detrás del coche si no la estás moviendo
      if (time - lastDrag > 1.2) {
        let dy = (d.heading + Math.PI) - camYaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        camYaw += dy * Math.min(1, dt * 3);
      }
      focus = p.clone().add(new THREE.Vector3(0, 1.4, 0));
      cam.fov += ((58 + Math.min(boost ? 34 : 22, speed * (boost ? 0.8 : 0.6))) - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
      hint(speed < 1 ? '<kbd>F</kbd> bajar del vehículo · <kbd>Espacio</kbd> freno de mano para derrapar' : '');
    } else {
      // --- caminar (relativo a la cámara) ---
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
      if (!office && blocked(player.pos.x, player.pos.z)) { player.pos.x = ox; player.pos.z = oz; }
      const gy = groundY(player.pos.x, player.pos.z);
      if (player.pos.y <= gy || (player.onGround && player.pos.y - gy < 0.6)) { player.pos.y = gy; player.vel.y = Math.max(0, player.vel.y); player.onGround = player.vel.y === 0; }
      if (office) officeCollide(player.pos); else collide(player.pos, PLAYER_R);
      const pr = player.person.root;
      pr.position.copy(player.pos);
      const moving = Math.hypot(player.vel.x, player.vel.z) > 0.3;
      if (moving && !gunOut) { // con la pistola fuera, caminas sin dejar de apuntar
        const yaw = Math.atan2(player.vel.x, player.vel.z);
        let dy = yaw - pr.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        pr.rotation.y += dy * Math.min(1, dt * 12);
      }
      if (!dead) player.person.setPose(moving && player.onGround ? (run ? 'run' : 'walk') : 'stand');
      player.person.update(dt, t);
      // abatido: si el muñeco no trae animación de muerte, cae de espaldas
      if (dead && !player.person.die) pr.rotation.x += (-Math.PI / 2 - pr.rotation.x) * Math.min(1, dt * 7);
      focus = player.pos.clone().add(new THREE.Vector3(0, 1.7, 0));
      cam.fov += (58 - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
      // pistas: coche cerca o puerta de una torre
      const c = office ? null : nearestCar();
      doorNear = null;
      if (office) {
        const nearLift = Math.hypot(player.pos.x - office.elev.x, player.pos.z - office.elev.z) < 2;
        office.tip.element.classList.toggle('on', Math.hypot(player.pos.x - office.elev.x, player.pos.z - office.elev.z) < 3.4);
        office.tip.element.classList.toggle('ready', nearLift);
        if (nearLift) hint('Pulsa <kbd>Enter</kbd> para bajar a la calle');
        else if (hintText.includes('bajar a la calle')) hint('');
      } else for (const [, e] of buildingsNow()) {
        const door = new THREE.Vector3(e.lot.x, 0, e.lot.z + e.b.W / 2 + 0.9);
        if (Math.hypot(door.x - player.pos.x, door.z - player.pos.z) < 2.6) doorNear = e;
      }
      if (c) hint('Pulsa <kbd>F</kbd> para subirte');
      else if (!office && doorNear) hint(`Pulsa <kbd>Enter</kbd> para entrar en <b>${doorNear.b.project.name}</b>`);
      else if (hintText.includes('kbd>F</kbd> para subirte') || hintText.includes('Enter')) hint('');
    }

    // peatones
    for (const ped of peds) {
      const pr = ped.person.root;
      if (ped.state === 'walk' && !ped.flee && armed && !car && pr.position.distanceTo(player.pos) < 5.5) ped.flee = 2.5;
      // páramo: los chatarreros huyen de los tiroteos y explosiones de las bandas
      if (raiders && ped.state === 'walk' && !ped.flee) { const z = raiders.dangerNear(pr.position, 16); if (z) { ped.flee = 3; ped.fleeFrom = _pv.set(z.x, 0, z.z).clone(); } }
      if (ped.state === 'walk' && ped.flee > 0) {
        // huye corriendo de ti (katana o claxon)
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
        if (ped.flee <= 0) { ped.flee = 0; ped.fleeFrom = null; ped.person.setPose('walk'); // vuelve a su acera más cercana
          let bi = 0, bj = 0, bd = Infinity;
          for (let i = 0; i < LX.length; i++) for (let j = 0; j < LZ.length; j++) { const dd = Math.hypot(LX[i] - pr.position.x, LZ[j] - pr.position.z); if (dd < bd) { bd = dd; bi = i; bj = j; } }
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
        if (realm) pr.position.y = groundY(pr.position.x, pr.position.z); // el Páramo no es llano
        // si viene un coche a toda velocidad, a veces se apartan corriendo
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
        // dos mitades que salen volando y rebotan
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

    // efectos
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

    // el sol (la caja de sombras) te sigue; en el Páramo, su mundo se genera alrededor de ti
    {
      const me = car ? car.mesh.position : player.pos;
      // en el Páramo, su update mueve también el fortín (banderas, fuegos) y su cielo pegado a la cámara
      if (realm) realm.update(me.x, me.z, dt, { zoom: 1, halfHeight: 4500 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) });
      if (sun && sunOff) {
        sun.target.position.set(me.x, 0, me.z);
        sun.position.copy(sun.target.position).add(sunOff);
        sun.target.updateMatrixWorld();
      }
      // con un arma en la mano, la gente quieta de la ciudad sale corriendo
      if (!realm && city.life && (armed || gunOut) && !car && (time % 0.5) < dt) city.life.scare(player.pos, 6);
    }

    // armas del vehículo, explosiones y chatarra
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
          m.rotation.x = 0; m.rotation.z = r() < 0.4 ? Math.PI : 0; // a veces queda boca abajo
          noise(0.3, 0.35, 300);
        }
      } else if (r() < dt * 6) weapons?.smoke(m.position.clone().setY(1.2), 0.45, 1);
      if (w.t > 12) { m.rotation.set(0, m.rotation.y, 0); w.c.wrecked = false; w.c.hp = 60; w.c.stunned = 0; city.releaseCar(w.c); wrecks.splice(i, 1); }
    }
    // la vida se recupera sola si nadie te busca
    if (!dead && time - lastHurt > 5 && (!police || police.stars === 0)) hp = Math.min(100, hp + dt * 6);
    if (hud) {
      $('.hhp b').style.width = hp + '%';
      $('.hhp').classList.toggle('low', hp < 30);
      $('.hvhp').classList.toggle('on', !!car);
      if (car) $('.hvhp b').style.width = (car.hp ?? 100) + '%';
      $('.hguns').classList.toggle('on', !!car);
      if (weapons) $('.hcannon u').style.width = weapons.cannonReady * 100 + '%';
    }

    // policía y estrellas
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
    // bandas del páramo y su marcador de peligro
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

    // combo que se acaba
    const now = performance.now() / 1000;
    const left = Math.max(0, comboUntil - now);
    $('.combo').innerHTML = combo > 1 && left > 0 ? `COMBO x${combo}<i style="width:${(left / 4) * 100}%"></i>` : '';

    // cámara en tercera persona
    const dist = car ? camDist * 1.35 : camDist;
    const off = new THREE.Vector3(Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch)).multiplyScalar(dist);
    const want = focus.clone().add(off);
    // que la cámara no se meta dentro de las torres: si choca, se acerca
    const probe = want.clone();
    // contra una torre alta, la cámara se acerca a ti (antes saltaba a la azotea: con 100 plantas, a 270 m);
    // contra algo bajo (casas, quioscos), se levanta un poco por encima
    if (!office) {
      const tallAt = (pt) => colliders.some((c) => {
        if (c.circle || c.edge) return false;
        const top = c.building ? c.building.b.height : c.h;
        return top != null && top > focus.y + 6 && pt.y < top && pt.x > c.minX && pt.x < c.maxX && pt.z > c.minZ && pt.z < c.maxZ;
      });
      if (tallAt(probe)) {
        let lo = 0, hi = 1;
        for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (tallAt(_camT.lerpVectors(focus, want, m))) hi = m; else lo = m; }
        probe.lerpVectors(focus, want, Math.max(0.12, lo * 0.92));
      }
      for (const c of colliders) {
        if (c.circle || c.edge) continue;
        const top = c.building ? c.building.b.height : c.h;
        if (top == null || top > focus.y + 6) continue;
        if (probe.y < top && probe.x > c.minX && probe.x < c.maxX && probe.z > c.minZ && probe.z < c.maxZ) probe.y = top + 1;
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

  // ---------- minimapa ----------
  function drawMinimap() {
    const g = miniCtx, S = 220;
    const meP = car ? car.mesh.position : player.pos;
    const outside = !!world; // en el Páramo el minimapa te sigue; la ciudad cabe entera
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
    { // la ciudad o, en el Páramo, las calles del fortín
      g.fillStyle = 'rgba(120, 140, 180, .25)';
      g.fillRect(tx(-city.sw / 2), tz(-city.sd / 2), city.sw * sc, city.sd * sc);
      g.fillStyle = 'rgba(200, 215, 240, .35)';
      for (let a = 0; a <= city.n; a++) g.fillRect(tx(city.roadX(a)) - 2, tz(-city.D / 2 - 3), 4, (city.D + 6) * sc);
      for (let b = 0; b <= city.m; b++) g.fillRect(tx(-city.W / 2 - 3), tz(city.roadZ(b)) - 2, (city.W + 6) * sc, 4);
    }
    for (const [, e] of buildingsNow()) {
      const h = e.b.W / 2;
      g.fillStyle = 'rgba(56, 225, 255, .75)';
      g.fillRect(tx(e.lot.x - h), tz(e.lot.z - h), e.b.W * sc, e.b.W * sc);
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
    // tú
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
    toggle() { if (active) stop(); else start(); },
    start, stop, update,
    // para pruebas: subirse al vehículo más cercano a un punto
    debugDrive() { if (!active || car) return false; const c = city.cars[0]; player.pos.copy(c.mesh.position); enterCar(c); return true; },
    get score() { return score; },
    // para pruebas
    debug: { get car() { return car; }, get drive() { return drive; }, get world() { return world; }, get hp() { return hp; }, get police() { return police; }, get raiders() { return raiders; }, get realm() { return realm; }, travel, get player() { return player; }, get peds() { return peds; }, get agents() { return streetAgents; }, agentDown, hitRay, get office() { return office; }, enterOffice, exitOffice, officeLash, get aim() { return { aimOk, mouseIn, gunOut, armed, at: aimAt.toArray().map((v) => +v.toFixed(1)), pos: player?.pos.toArray().map((v) => +v.toFixed(1)) }; }, get cam() { return cam; }, setArmed, attack },
    resize() { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); },
  };
}
