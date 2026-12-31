// Play mode: you go down to the city as a person. You walk, shoot, take any vehicle (also a patrol) and drive it, with
// the police after you. Here is who you are, what your keys do and what each thing does to the rest; every part of the
// game (weapons, police, driving, traffic, camera, screen…) has its own file in src/play/.
import * as THREE from 'three';
import { createPerson } from './person.js';
import { gatherResources, disposeResources } from './gpu.js';
import { openCustomizer, loadPlayerLook } from './customizer.js';
import { rng, neon } from './kit.js';
import { icon } from './icons.js';
import { FLOOR_Y } from './hq/index.js';
import { ranking } from './hq/ranking.js';
import { say, num } from './i18n.js';
import { createPlayAgents } from './play/agents.js';
import { createArsenal } from './play/arsenal.js';
import { ARMS } from './play/ammo.js';
import { bodyDist, dims, overlap, pushOut, rayBody } from './play/bodies.js';
import { createCafe } from './play/cafe.js';
import { createCamera, LOW } from './play/camera.js';
import { rideSpec, stepDrive } from './play/driving.js';
import { createEffects } from './play/effects.js';
import { flyText } from './fly/names.js';
import { createFlying } from './play/flight.js';
import { createHoops } from './play/hoops.js';
import { createHud } from './play/hud.js';
import { makeKatana, slashTrail, cutPerson } from './play/katana.js';
import { drawMinimap } from './play/minimap.js';
import { createPeople } from './play/people.js';
import { createPickups } from './play/pickups.js';
import { createPolice } from './play/police.js';
import { createRaiders, GANGS } from './play/raiders.js';
import { createGiants } from './play/giants.js';
import { char } from './play/scrap.js';
import { createSkate } from './play/skate.js';
import { createSkids } from './play/skids.js';
import { createSolids } from './play/solids.js';
import { createSound } from './play/sound.js';
import { createTraffic } from './play/traffic.js';
import { openWasteland } from './play/wasteland.js';
import { createWeapons } from './play/weapons.js';

const WALK = 4.2, RUN = 8.5, JUMP = 7, G = 24;
const PLAYER_R = 0.45, SIZE = 1.25;
const EYE = 1.62; // from where your shots leave
const NO_KEYS = { mg: false, cannon: false, fire: false };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const escHtml = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// wasteland gangs: only in the "wasteland" style (there is no police there). ?raiders=1 forces them in any style (tests)
const RAIDERS_FLAG = typeof location !== 'undefined' && new URLSearchParams(location.search).get('raiders') === '1';

export function createPlay({ scene, renderPass, labels, backdrop, orthoCamera, getCity, getHQ, T, onStart, onStop, isBlocked = () => false, getAgents = () => [], getCrew = () => null, aboutAgent = () => null, onKillAgent = null, onTalk = null, onBoard = null, onWhipAgent = null, renderer = null, bloom = null, hemi = null, rim = null, sun: sunLight = null }) {
  const cam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 9000);
  scene.add(cam);
  const view = createCamera(cam);
  const r = rng(99);
  const cityT = T; // the style of the city (in the Wasteland, T becomes the Wasteland theme)

  let active = false, paused = false, time = 0;
  let city = null, world = null, realm = null; // realm: the Wasteland, a world apart (N). null → the agents' city
  let player = null; // { person, pos, vel, onGround }
  // yours, if you have scored the most on the court
  const crown = (person) => person.setCrown(ranking.leads('you'));
  ranking.onChange(() => { if (player) crown(player.person); });
  let car = null, drive = null, spec = null; // the vehicle you drive (record of the traffic), how it moves and what it can do
  let hp = 100, armour = 0, dead = false, deadT = 0, lastHurt = -10, safeT = 0;
  let score = 0, combo = 1, comboT = 0, best = Number(localStorage.getItem('rsc-best') || 0);
  let nitro = 1, sirenOn = false, slide = 0;
  // made once per game (they travel with you)…
  let hud = null, sound = null, effects = null, arsenal = null, katana = null;
  let hoops = null, cafe = null, skate = null, fly = null; // you on the court · at a table of the café · on the skatepark · in the air
  // …and once per world
  let solids = null, weapons = null, police = null, raiders = null, giants = null, people = null, traffic = null, pickups = null, skids = null;
  let foreign = false, byItself = false, felled = false, squashedAt = -10; // an explosion of the giants is going on: it is not yours · when they last hit you · felled: they brought your craft down
  const wrecks = [], parked = []; // vehicles that have blown up · the ones you have left somewhere
  let lastGang = -1, lastGangAt = -10, gangsAt = -1; // who hit you last

  // when you kill an agent the game pauses while you decide whether to really remove it
  const agents = createPlayAgents({ getAgents: () => (realm ? [] : getAgents()), onKilled: async (a) => {
    if (!onKillAgent) { a.person.restore?.(); return; }
    paused = true; letGo();
    try { await onKillAgent(a); } catch { a.person.restore?.(); }
    paused = false;
  } });

  const gangsOn = () => !!realm || RAIDERS_FLAG;
  const hqNow = () => (realm ? null : getHQ());
  const riding = () => !!car || !!fly?.on; // in a vehicle, on the ground or in the air
  const me = () => (fly?.on ? fly.pos : car ? car.mesh.position : player.pos);
  const indoors = () => { const q = hqNow(); return !!q && !!player && !riding() && q.inside(player.pos.x, player.pos.z); };
  // the ground: the agents' city is flat; the Wasteland brings its relief, its obstacles and its water
  const groundY = (x, z) => (world ? world.heightAt(x, z) : hqNow()?.inside(x, z) ? FLOOR_Y : hqNow()?.skate.height(x, z) ?? hqNow()?.pad.height(x, z) ?? 0.26);
  const carY = (x, z) => (world ? world.heightAt(x, z) + ((T.vehicleY ?? 0.3) - 0.1) : (T.vehicleY ?? 0.3));
  const blocked = (x, z) => !!world && /^(water|void)$/.test(world.surfaceAt(x, z));
  // the people standing still in the city (benches, terraces, groups, stops): they can be run over too
  const lifeTargets = () => (!realm && city?.life ? city.life.targets.filter((tg) => tg.state === 'ok' && tg.person.root.visible) : []);
  const busy = () => !!(hoops?.on || cafe?.on || skate?.on); // playing ball or sitting: your weapons are put away
  const ranged = () => !busy() && !!arsenal?.ammo.now.mag;
  const sfx = { blip: (...a) => sound.blip(...a), noise: (...a) => sound.noise(...a), shot: (...a) => sound.shot(...a), boom: (...a) => sound.boom(...a), launch: () => sound.launch() };

  // ---------- points and notices ----------
  let hintUntil = 0, nearHint = false, firm = false;
  // still: what is next to you does not take its place until its time is over
  function hint(html, seconds = 0, still = false) { hud?.hint(html); hintUntil = seconds ? time + seconds : 0; nearHint = false; firm = still; }
  let bannerUntil = 0;
  function banner(html, seconds = 2.6) { hud.banner(html); bannerUntil = time + seconds; }
  function addScore(pts, pos, label) {
    if (foreign) return;
    combo = comboT > 0 ? Math.min(8, combo + 1) : 1;
    comboT = 4;
    const gain = pts * combo;
    score += gain;
    if (score > best) { best = score; localStorage.setItem('rsc-best', String(best)); }
    effects.text(pos, `+${gain}${label ? `<small>${label}</small>` : ''}${combo > 1 ? `<i>COMBO x${combo}</i>` : ''}`, combo > 2 ? 'big' : '');
    hud.score(score, best);
  }
  const shake = (v) => { view.shake = Math.max(view.shake, v); };

  // ---------- going in and out ----------
  let sun = null, sunOff = null, sunHome = null, shadowHome = null;
  function start(opts = {}) {
    city = getCity();
    if (!city || active) return;
    active = true;
    onStart?.();
    document.body.classList.add('playing');
    hud = createHud({ best, onRealm: () => travel() });
    if (sound) sound.ctx.resume(); else sound = createSound();
    scene.traverse((o) => { if (!sun && o.isDirectionalLight && o.castShadow) sun = o; });
    if (sun) {
      sunHome = { p: sun.position.clone(), t: sun.target.position.clone() };
      sunOff = sun.position.clone().sub(sun.target.position);
      const sc = sun.shadow.camera;
      shadowHome = { left: sc.left, right: sc.right, top: sc.top, bottom: sc.bottom };
    }
    const person = createPerson('player', 'claude', { look: loadPlayerLook(), logo: false });
    scene.add(person.root); crown(person);
    player = { person, pos: new THREE.Vector3(), vel: new THREE.Vector3(), onGround: true };
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
    renderPass.camera = cam;
    backdrop?.street(cam);
    score = 0; combo = 1; comboT = 0; nitro = 1; time = 0; armour = 0;
    // what was noted with the clock of the last game
    safeT = 0; shotAt = -10; bannerUntil = 0; hintUntil = 0; view.touched = -10;
    for (const c of city.cars) c.hitAt = null;
    effects = createEffects({ scene, r });
    katana = makeKatana();
    arsenal = createArsenal({
      scene, r, sound, hitRay, groundY, onShake: shake,
      explode: (...a) => weapons?.explode(...a), smoke: (...a) => weapons?.smoke(...a), impact: (...a) => effects.impact(...a),
      onHeat: (n) => { police?.addHeat(n); raiders?.alarm(player.pos, 1.5); people?.scare(player.pos, 15); if (!realm) city.life?.scare(player.pos, 14); shotAt = time; },
      onKick: (k) => { view.pitch = Math.max(LOW, view.pitch - k * (view.aim > 0.5 ? 0.6 : 0.15)); },
    });
    hoops = createHoops({ scene, cam, hud, sound, effects, addScore, banner, onShake: shake, getPerson: () => player.person, getCrew });
    skate = createSkate({ scene, cam, hud, sound, effects, onShake: shake, getPerson: () => player.person, getHQ: hqNow });
    fly = createFlying({ scene, hud, sound, effects, size: SIZE, onShake: shake, hint, getPerson: () => player.person });
    cafe = createCafe({ hud, sound, view, getPerson: () => player.person, getCrew, about: aboutAgent, onDrink: () => { if (hp >= 99.5) return; hp = Math.min(100, hp + 20); effects.text(player.pos.clone().setY(player.pos.y + 2), `+20<small>${goodsName.health}</small>`, 'loot'); } });
    setupSession();
    raise('pistol');
    hint(gangsOn() ? say('Three gangs are killing each other and, if you come close or shoot them, they will come for you. Pick up the loot they drop.') : say('Go into the HQ through the door ahead: <kbd>Enter</kbd> talks to your agents, and with <kbd>F</kbd> you sit with them or join their game. Or take any vehicle.'), 8);
    if (opts.at === 'pad' && getHQ().pad) { // you were looking at it: you appear next to it
      const q = getHQ().pad;
      player.pos.set(q.x + 1.6, 0, q.z + 3); player.pos.y = groundY(player.pos.x, player.pos.z); player.person.root.position.copy(player.pos); hint('');
    }
    if (opts.world === 'wasteland') travel(); // for the interface button that plays in the Wasteland
  }

  // ---------- a "session" = the world you play in: the agents' city or the Wasteland ----------
  function setupSession() {
    world = realm ? realm.world : null;
    // shadows: in the city, a small box that follows you (sharp); in the Wasteland, the usual one
    if (sun && shadowHome) {
      const sc = sun.shadow.camera, sp = 75;
      Object.assign(sc, realm ? shadowHome : { left: -sp, right: sp, top: sp, bottom: -sp });
      sc.updateProjectionMatrix();
    }
    solids = createSolids({ city, world, hq: hqNow(), realm });
    // vehicle weapons (and their fixed pool of explosion lights): one per session, taken down when travelling
    weapons = createWeapons({ scene, r, sfx, onShake: shake, hitRay, solidAt: solids.solidAt, blast, groundY });
    skids = createSkids(scene);
    spawnPoint(player.pos);
    player.vel.set(0, 0, 0);
    world?.warm(player.pos.x, player.pos.z);
    // the camera starts behind you, looking at the HQ door (or at the centre of the fort)
    Object.assign(view, { yaw: realm ? Math.atan2(player.pos.x - realm.center.x, player.pos.z - realm.center.z) : 0, pitch: 0.36, dist: 8.5, aim: 0, snap: true });
    const root = player.person.root;
    root.scale.setScalar(SIZE); root.position.copy(player.pos); root.rotation.set(0, view.yaw + Math.PI, 0);
    const count = Math.round(Math.min(70, 26 + city.n * 4) * (gangsOn() ? 0.35 : 1)); // few civilians are left in the Wasteland
    people = createPeople({ scene, r, city, count, groundY, collide: solids.collide, burst: effects.burst, getYou: () => (player ? me() : null), hidden: (p) => !onScreen(p) });
    const share = { scene, T, r, getCity: () => city, collide: solids.collide, burst: effects.burst, addScore, floatText: effects.text, explode: bang, smoke: (...a) => weapons?.smoke(...a), carY };
    const target = () => ({ pos: me(), carPos: riding() ? me() : undefined, inCar: riding(), mesh: car?.mesh, vel: fly.on ? fly.vel : drive?.vel || player.vel, speed: fly.on ? fly.vel.length() : drive ? drive.vel.length() : 0 });
    police = gangsOn() ? null : createPolice({ ...share, sound, getTarget: target, rayClear: solids.rayClear, roofAt: solids.roofAt, groundY, fire: enemyFire, onDrop: (p, kind) => pickups?.drop(p, kind) });
    // gangs: in the Wasteland (or with ?raiders=1); there is no police there
    raiders = gangsOn() ? createRaiders({
      ...share, sfx, getWorld: () => world, getTarget: target, getTraffic: () => city.cars, sparks: effects.sparks, footY: groundY, blocked, rayWalls: solids.rayWalls,
      hitPlayer: gangHitsPlayer, onLoot: takeLoot, runOverPeds: gangRunsOverPeds, gates: realm?.gates, // the gates of the fort
    }) : null;
    // the two giants: they come when the police cannot do any more
    giants = police ? createGiants({
      scene, r, hud, sound, effects, hint, banner, shake, groundY, boom: foreignBlast, crush, reward: addScore, getYou: me, getCity: () => city, getHQ: hqNow, getBoxes: () => solids.list,
      smoke: (...a) => weapons?.smoke(...a),
    }) : null;
    pickups = createPickups({ scene, r, spots: goodsAt(), groundY, onTake: takeGoods });
    if (city.lookAhead) {
      traffic = createTraffic({ getCity: () => city, getPeople: () => crowd, getUnits: () => police?.units || [], getYou: () => (dead ? null : { pos: player.pos, inCar: riding() }), getSiren: () => (sirenOn && car ? car.mesh.position : null), horn: (p) => { sound.blip(420, 420, 0.3, 'square', 0.16, p); sound.blip(520, 520, 0.3, 'square', 0.12, p); } });
      city.lookAhead(traffic.ahead);
    }
    fly.setup(hqNow()?.pad || null, { hq: hqNow(), city, solids, groundY });
    lastGang = -1; gangsAt = -1; hp = 100; dead = false; lastHurt = -10;
    { const c = hqNow()?.court; if (c) c.listener = (what, d) => hoops?.heard(c, what, d); }
    hud.el.classList.toggle('gangs', gangsOn());
    hud.el.classList.toggle('wasteland', !!realm);
    document.body.classList.toggle('wasteland', !!realm); // hides the city labels (main.js shows them again every frame)
    hud.$('.hrealm').innerHTML = realm ? `${icon('city', { size: 16 })} ${say('Back to the city')} <kbd>N</kbd>` : `${icon('compass', { size: 16 })} ${say('Go to the Wasteland')} <kbd>N</kbd>`;
  }
  // where you appear: in the city, in front of the HQ door; in the Wasteland, next to a parked vehicle of the fort
  const spawnPoint = (out) => (realm ? realm.spawn(out) : out.copy(getHQ().spawn));
  // weapons, health and vests: some in front of where you appear, the rest spread over the pavements
  function goodsAt() {
    const at = spawnPoint(new THREE.Vector3()), out = [];
    if (!realm) for (const [x, z] of [[-6, 1], [-8.5, 1], [6, 1], [8.5, 1]]) out.push([at.x + x, at.z + z]);
    const free = [];
    people.LX.forEach((x, i) => people.LZ.forEach((z, j) => { if (!people.offLimits(i, j) && !blocked(x, z) && !solids.solidAt({ x, y: 1, z }) && Math.hypot(x - at.x, z - at.z) > 18) free.push([x, z]); }));
    const want = Math.min(16, 6 + city.n * 2);
    while (out.length < want && free.length) out.push(free.splice(Math.floor(r() * free.length), 1)[0]);
    return out;
  }
  // takes down what depends on the world (you, your weapons and the score stay)
  function teardownSession() {
    getUp();
    { const c = getHQ()?.court; if (c) { c.listener = null; c.paused = false; } }
    if (car) leaveCar();
    if (fly.on) getOff();
    fly.teardown();
    letGo();
    sound?.quiet();
    city.lookAhead?.(null); traffic = null;
    for (const w of wrecks) rebuild(w.c);
    wrecks.length = 0;
    for (const c of parked) { c.mine = false; city.releaseCar(c); }
    parked.length = 0;
    police?.dispose(); police = null;
    raiders?.dispose(); raiders = null;
    giants?.dispose(); giants = null;
    pickups?.dispose(); pickups = null;
    people?.dispose(); people = null;
    skids?.dispose(); skids = null;
    arsenal?.clear(); // rockets in the air do not travel with you
    weapons?.dispose(); weapons = null; // tracers, smoke and explosion lights
    agents.clear(); effects?.clear();
    world = null;
    if (sun && sunHome) { sun.position.copy(sunHome.p); sun.target.position.copy(sunHome.t); sun.target.updateMatrixWorld(); }
    if (sun && shadowHome) { Object.assign(sun.shadow.camera, shadowHome); sun.shadow.camera.updateProjectionMatrix(); }
  }

  // ---------- travelling between the city and the Wasteland (a world apart) ----------
  let traveling = false, hiddenCity = null;
  const fadeTo = (on) => new Promise((res) => {
    const f = hud?.$('.hfade');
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
    return () => { for (const o of objs) o.visible = true; for (const x of tags) x.visible = true; };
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
    letGo();
    try {
      await fadeTo(true);
      if (!active || dead) return; // you left, or they killed you meanwhile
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
      hint(realm ? say('<b>The Wasteland</b>: three gangs are killing each other and, if you come close or shoot them, they will come for you. There is a vehicle next to you (<kbd>F</kbd>).') : '', 7);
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

  function stop() {
    if (!active) return;
    teardownSession();
    active = false; roofOpen = false; talkTo = null; boardBy = null; paused = false;
    if (realm) leaveWasteland();
    sun = null; sunHome = null; shadowHome = null;
    hoops.dispose(); hoops = null; cafe = null; skate.dispose(); skate = null; fly = null;
    arsenal.dispose(); arsenal = null;
    effects.dispose(); effects = null;
    katana = null;
    document.body.classList.remove('aiming', 'playing', 'wasteland');
    scene.remove(player.person.root);
    player = null;
    hud.remove(); hud = null;
    renderPass.camera = orthoCamera;
    backdrop?.above(orthoCamera);
    sound.ctx.suspend();
    onStop?.();
  }

  // ---------- with the agents ----------
  // whip crack: the agent you point at with the mouse or, failing that, the nearest one in front of you
  let lashCd = 0, talkTo = null, boardBy = null; // who you can talk to · the board in front of you
  function lashAgent() {
    if (riding() || dead || lashCd > 0 || realm) return;
    let hit = null, bd = Infinity;
    for (const a of agents.targets) {
      if (a.readOnly) continue;
      const p = a.person.root.getWorldPosition(new THREE.Vector3()), d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z);
      if (d > 3.6) continue;
      const k = aimOk ? Math.hypot(p.x - aimAt.x, p.z - aimAt.z) + d * 0.25 : d;
      if (k < bd) { bd = k; hit = { a, p }; }
    }
    if (!hit) { hint(say('Get close to an agent to whip it'), 2); return; }
    lashCd = 0.6;
    player.person.root.rotation.y = Math.atan2(hit.p.x - player.pos.x, hit.p.z - player.pos.z);
    player.person.attack?.();
    const hand = new THREE.Vector3();
    if (player.person.handR) player.person.handR.getWorldPosition(hand); else hand.copy(player.pos).setY(player.pos.y + 1.4);
    onWhipAgent?.(hit.a.id, hand);
  }
  // the agent in front of you (to talk to it)
  function agentNear() {
    if (realm) return null;
    let a = null, bd = 2.6;
    for (const x of agents.targets) { const p = x.person.root.position, d = Math.hypot(p.x - player.pos.x, p.z - player.pos.z); if (d < bd) { bd = d; a = x; } }
    return a;
  }

  // ---------- with them: a match on the court, a coffee at their table ----------
  let place = null; // what you can join from here: { court } or { seat, names }
  function findPlace() {
    const q = hqNow();
    if (q && fly.near(player.pos)) return { fly: fly.craft.kind };
    if (!q || !getCrew()) return null;
    const { x, z } = player.pos, a = q.courtArea, s = q.skate;
    if (x > s.minX - 1.5 && x < s.maxX + 2 && z > s.minZ - 1.5 && z < s.maxZ + 1.5) return { skate: s };
    if (x > a.minX - 0.6 && x < a.maxX + 0.6 && z > a.minZ - 0.6 && z < a.maxZ + 0.6) return { court: q.court, n: q.court.count };
    const seat = cafe.seatNear(player.pos, q.seats);
    return seat ? { seat, names: cafe.company(seat).map((id) => getAgents().find((g) => g.id === id)?.name).filter(Boolean) } : null;
  }
  function joinIn(p) {
    if (p.fly) { takeOff(); return; }
    if ((p.court || p.skate) && police?.stars > 0) { hint(say('Not with the police after you: lose them first'), 3, true); return; }
    letGo(); player.vel.set(0, 0, 0); player.onGround = true;
    player.person.moveYaw = null; player.person.aiming = false; player.person.setAir?.(false);
    grab(false);
    if (p.skate ? skate.enter(p.skate, player.pos) : p.court ? hoops.enter(p.court) : cafe.sit(p.seat)) { hint(''); talkTo = boardBy = null; } else { grab(); hint(p.court ? say('The court is full: try again in a moment') : say('Somebody has just sat there'), 3, true); }
  }
  // you leave the court or stand up; the rest goes on without you
  function getUp() {
    if (!busy()) return false;
    const pr = player.person.root;
    if (hoops.on) { hoops.leave(); view.yaw = Math.PI / 2; view.pitch = 0.5; }
    if (skate.on) { skate.leave(); view.yaw = pr.rotation.y + Math.PI; view.pitch = 0.36; }
    if (cafe.on) {
      const s = cafe.seat;
      cafe.stand();
      // a step back from the table
      pr.position.set(s.pos.x - Math.sin(s.yaw) * 0.55, s.pos.y, s.pos.z - Math.cos(s.yaw) * 0.55);
    }
    Object.assign(view, { dist: 8.5 });
    letGo();
    player.pos.copy(pr.position); solids?.collide(player.pos, PLAYER_R); player.pos.y = groundY(player.pos.x, player.pos.z);
    player.vel.set(0, 0, 0); player.onGround = true;
    player.person.setPose('stand');
    if (!dead) grab();
    return true;
  }
  // what the keys do while you play or sit
  function busyKey(e) {
    if (e.code === 'KeyF') { getUp(); return; }
    if (skate.on) { skate.key(e.code); return; }
    if (hoops.on) { hoops.key(e.code); return; }
    if (e.code === 'KeyE') cafe.drink();
    if (e.code === 'KeyR') cafe.toast();
    if (e.code === 'KeyB' && cafe.mates.length) { const n = cafe.challenge(); if (!n) { hint(say('Nobody at the table can play now: they have work'), 4); return; } getUp(); hint(n > 1 ? say('{n} of them are on their way to the court. Go there and press <kbd>F</kbd>', { n }) : say('It is on its way to the court. Go there and press <kbd>F</kbd>'), 6, true); }
    if (e.code === 'Enter') { const m = cafe.partner(); if (m) { e.preventDefault(); letGo(); onTalk?.(m.id); } }
  }

  // ---------- your character: customize it in the middle of the game ----------
  let custom = null;
  function customize() {
    letGo();
    custom = openCustomizer({
      onSave: (look) => {
        if (!player || riding()) return;
        const old = player.person.root, person = createPerson('player', 'claude', { look, logo: false });
        person.root.position.copy(old.position); person.root.rotation.copy(old.rotation); person.root.scale.copy(old.scale);
        katana.parent?.remove(katana); arsenal.drop();
        scene.remove(old); scene.add(person.root); crown(person);
        player.person = person;
        grab();
      },
      onClose: () => { custom = null; letGo(); },
    });
  }

  // ---------- what you carry ----------
  // puts the chosen weapon in your hands (or takes everything away while you drive)
  function grab(hands = true) {
    katana.parent?.remove(katana);
    if (!hands) { arsenal.drop(); return; }
    arsenal.hold(player.person);
    if (arsenal.ammo.now.id !== 'katana') return;
    const hand = player.person.handR;
    if (hand) { katana.position.set(0, 0, 0); katana.rotation.set(0, 0, 0); katana.scale.setScalar(1); hand.add(katana); } else { katana.position.set(0.34, 0.95, 0.12); katana.rotation.set(-0.5, 0, -0.15); player.person.root.add(katana); }
  }
  function raise(id) { if (riding() || dead) return; if (id === 'next') arsenal.next(1); else if (!arsenal.select(id)) return; grab(); if (arsenal.ammo.now.id === 'katana') sound.blip(1800, 2600, 0.12, 'sine', 0.1); }
  const goodsName = { ak: say('AK-47 AMMO'), rocket: say('ROCKETS'), health: say('HEALTH'), armour: say('ARMOUR') };
  function takeGoods(kind, pos) {
    if (dead) return false;
    let n = 0;
    if (kind === 'ak') n = arsenal.ammo.add('ak', 60);
    if (kind === 'rocket') n = arsenal.ammo.add('bazooka', 3);
    if (kind === 'health' && hp < 99.5) { n = Math.min(50, Math.ceil(100 - hp)); hp = Math.min(100, hp + 50); }
    if (kind === 'armour' && armour < 99.5) { n = Math.ceil(100 - armour); armour = 100; }
    if (!n) return false; // you are full: it stays there
    effects.text(pos, `+${n}<small>${goodsName[kind]}</small>`, 'loot');
    sound.pickup();
    return true;
  }

  // ---------- blows: fists and katana ----------
  let blowCd = 0;
  const front = (p, dir, range, arc) => { const dx = p.x - player.pos.x, dz = p.z - player.pos.z, d = Math.hypot(dx, dz); return d < range && d > 0.01 && (dx * dir.x + dz * dir.z) / d > arc && Math.abs(p.y - player.pos.y) < 2; };
  function attack() {
    if (riding() || dead || blowCd > 0) return;
    const blade = arsenal.ammo.now.id === 'katana';
    const pr = player.person.root;
    if (aimOk) { const dx = aimAt.x - player.pos.x, dz = aimAt.z - player.pos.z; if (dx * dx + dz * dz > 0.25) pr.rotation.y = Math.atan2(dx, dz); }
    const dir = new THREE.Vector3(Math.sin(pr.rotation.y), 0, Math.cos(pr.rotation.y));
    if (blade) slash(dir); else punch(dir);
  }
  function punch(dir) {
    if (player.person.punch?.() === false) return;
    blowCd = 0.36;
    sound.whoosh();
    let n = 0;
    const push = () => dir.clone().multiplyScalar(5).setY(3);
    for (const p of people.list) if (p.state === 'walk' && front(p.person.root.position, dir, 2, 0.4)) { hurtPed(p, 34, push(), say('KNOCKOUT')); n++; }
    for (const tg of lifeTargets()) if (front(tg.person.root.position, dir, 2, 0.4) && city.life.knock(tg, push())) { addScore(60, tg.person.root.position, say('KNOCKOUT')); police?.addHeat(15); n++; }
    for (const a of agents.targets) if (front(a.person.root.position, dir, 2, 0.4)) { a.person.hit?.(); n++; } // your fists do not kill an agent
    for (const c of police?.cops || []) if (c.state === 'run' && front(c.pos, dir, 2.2, 0.4)) { police.hurtCop(c, 40, push()); n++; }
    for (const m of raiders?.men || []) if (m.state === 'run' && front(m.pos, dir, 2.2, 0.4)) { raiders.hitMan(m, dir); n++; }
    if (n) { sound.thud(0.55); shake(0.12); hud.hit(false); }
  }
  function slash(dir) {
    blowCd = 0.38;
    player.person.attack?.();
    slashTrail(scene, player.pos, player.person.root.rotation.y, effects.list);
    sound.whoosh();
    let n = 0;
    const away = () => dir.clone().multiplyScalar(6).setY(5);
    const cut = (person, d) => { effects.sparks(person.root.position); return cutPerson(scene, person, d, r); };
    for (const p of people.list) if (p.state === 'walk' && front(p.person.root.position, dir, 2.9, 0.35)) { people.cut(p, cut(p.person, dir)); addScore(150, p.person.root.position, say('SLASH!')); police?.addHeat(45); n++; }
    for (const tg of lifeTargets()) if (front(tg.person.root.position, dir, 2.9, 0.35) && city.life.knock(tg, away())) { effects.sparks(tg.person.root.position); addScore(150, tg.person.root.position, say('SLASH!')); police?.addHeat(45); n++; }
    for (const a of agents.targets) if (front(a.person.root.position, dir, 2.9, 0.35) && agentDown(a)) { effects.sparks(a.person.root.position); n++; }
    n += police?.slash(player.pos, dir, 2.9, 0.35, cut) || 0;
    n += raiders?.slash(player.pos, dir, 2.9, 0.35, cut) || 0;
    if (n) { sound.blip(220, 80, 0.3, 'sawtooth', 0.2); shake(0.25 + n * 0.1); hud.flash('rgba(200, 240, 255, .18)'); people.scare(player.pos, 12); }
  }

  // ---------- what a shot, a blow or a vehicle does to the others ----------
  // a real agent has fallen: no points and no police, only the question
  function agentDown(a) {
    if (foreign || !agents.kill(a)) return false; // the giants never kill an agent of yours, whatever the way
    effects.burst(a.person.root.position, 14);
    hud.flash('rgba(255, 80, 80, .25)');
    return true;
  }
  function launchPed(p, vel, pts, label, heat = 30) {
    if (!people.launch(p, vel)) return false;
    p.hp = null;
    effects.burst(p.person.root.position, 12);
    if (pts) { addScore(pts, p.person.root.position, label); police?.addHeat(heat); } // 0 = it was not you (explosion of the gangs)
    return true;
  }
  function hurtPed(p, dmg, vel, label) {
    p.hp = (p.hp ?? 60) - dmg;
    if (p.hp <= 0) return launchPed(p, vel, 120, label);
    p.person.hit?.(); p.flee = 4; p.from = { x: player.pos.x, z: player.pos.z };
    police?.addHeat(6);
    return false;
  }
  function hurtTraffic(c, dmg) {
    if (c.wrecked) return false;
    c.hp = (c.hp ?? 110) - dmg;
    c.panic = 6;
    if (c.crew > 0) police?.addHeat(12);
    if (c.hp > 0) return false;
    bang(c.mesh.position.clone().setY(c.mesh.position.y + 0.6), 5, 0.7);
    return true;
  }
  function wreckCar(c, vel, mine = true) {
    if (c.wrecked || c === car) return;
    c.wrecked = true; c.stunned = 1e9;
    char(c.mesh);
    c.mesh.userData.police?.lights(false, 0);
    const i = parked.indexOf(c); if (i >= 0) parked.splice(i, 1);
    wrecks.push({ c, v: new THREE.Vector3(vel.x, 8 + r() * 4, vel.z), s: new THREE.Vector3((r() - 0.5) * 6, 0, (r() - 0.5) * 6), t: 0, landed: false });
    if (mine) { addScore(200, c.mesh.position, say('BOOM!')); police?.addHeat(40); }
  }
  // a wreck becomes a vehicle again, somewhere else
  function rebuild(c) {
    char(c.mesh, false);
    c.wrecked = false; c.stunned = 0; c.hp = null; c.mine = false;
    c.mesh.rotation.set(0, c.mesh.rotation.y, 0);
    if (c.police && police) { city.removeCar(c); police.store(c.mesh); } else if (city.placeCar) city.placeCar(c, player ? me() : null, 60); else { c.mesh.position.y = carY(c.mesh.position.x, c.mesh.position.z); city.releaseCar(c); }
  }

  // ---------- rays: what is under the crosshair and what a bullet finds ----------
  const _c = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3();
  function raySphere(o, d, x, y, z, rad, range) {
    _v.set(x - o.x, y - o.y, z - o.z);
    const t = _v.dot(d), d2 = _v.lengthSq() - t * t;
    if (d2 > rad * rad) return null;
    const k = t - Math.sqrt(rad * rad - d2);
    return k > 0 && k < range ? k : null;
  }
  // a person: legs, chest and head
  const ray3 = { t: 0, head: false };
  function rayPerson(o, d, p, range) {
    const ax = p.x - o.x, az = p.z - o.z, along = ax * d.x + az * d.z;
    if (along < -1 || (ax * d.z - az * d.x) ** 2 > 0.6 * (d.x * d.x + d.z * d.z) + 0.4 || ax * ax + az * az > (range + 1.5) ** 2) return null;
    let t = null, head = false;
    for (const [y, rad, top] of [[0.45, 0.42], [1.0, 0.45], [1.45, 0.42], [2.0, 0.3, true]]) { const k = raySphere(o, d, p.x, p.y + y, p.z, rad, t ?? range); if (k != null) { t = k; head = !!top; } }
    if (t == null) return null;
    ray3.t = t; ray3.head = head;
    return ray3;
  }
  function hitRay(o, d, range) {
    let best = solids.rayWalls(o, d, range), hit = best < range ? { kind: 'wall' } : null;
    const body = (p, foe, apply) => { const h = rayPerson(o, d, p, best); if (h) { const head = h.head; best = h.t; hit = { kind: 'flesh', foe, apply: (dir, dmg = 40) => { hud.hit(!!apply(dir, dmg * (head ? 3 : 1), head)); } }; } };
    const metal = (mesh, foe, apply) => { const t = rayBody(o, d, mesh, best); if (t != null) { best = t; hit = { kind: 'metal', foe, apply: (dir, dmg = 40) => { hud.hit(!!apply(dir, dmg)); } }; } };
    const fall = (dir) => dir.clone().multiplyScalar(5).setY(3.5);
    for (const p of people.list) if (p.state === 'walk') body(p.person.root.position, false, (dir, dmg, head) => hurtPed(p, dmg, fall(dir), head ? say('HEADSHOT') : say('HIT')));
    for (const a of agents.targets) if (!a.person.dead) body(a.person.root.position, false, () => agentDown(a));
    for (const tg of lifeTargets()) body(tg.person.root.position, false, (dir) => { if (!city.life.knock(tg, fall(dir))) return false; addScore(120, tg.person.root.position, say('HIT')); police?.addHeat(30); return true; });
    if (police) {
      for (const c of police.cops) if (c.state === 'run') body(c.pos, true, (dir, dmg, head) => police.hurtCop(c, dmg, fall(dir), { head }));
      for (const u of police.units) if (u.mode !== 'wreck') metal(u.mesh, true, (dir, dmg) => police.damageUnit(u, dmg * 0.5, dir));
      const h = police.heli;
      if (h) { const t = raySphere(o, d, h.pos.x, h.pos.y, h.pos.z, 2.2, best); if (t != null) { best = t; hit = { kind: 'metal', foe: true, apply: (dir, dmg = 40) => { h.hurt(dmg * 0.35); hud.hit(false); } }; } }
    }
    if (raiders) {
      for (const m of raiders.men) if (m.state === 'run') body(m.pos, true, (dir) => { raiders.hitMan(m, dir); return true; });
      for (const u of raiders.cars) if (!u.wreck) metal(u.mesh, true, (dir, dmg) => raiders.damageCar(u, dmg * 0.5, dir, 'player'));
    }
    for (const c of city.cars) if (c !== car) metal(c.mesh, false, (dir, dmg) => hurtTraffic(c, dmg * 0.5));
    { const g = giants?.ray((p, rad) => raySphere(o, d, p.x, p.y, p.z, rad, best)); if (g) { best = g.d; hit = { kind: 'metal', foe: true, apply: (dir, dmg = 40) => { giants.shot(g.id, dmg); hud.hit(false); } }; } }
    if (hit) hit.dist = best;
    return hit;
  }
  const onScreen = (p) => { _x.copy(p).setY(p.y + 1).project(cam); return _x.z < 1 && Math.abs(_x.x) < 1.05 && Math.abs(_x.y) < 1.05; };

  // the wave of an explosion: everything it reaches flies off; what is behind a wall does not
  // something that blows up by itself: only what you fire counts against the giants
  function bang(...a) { const was = byItself; byItself = true; try { weapons?.explode(...a); } finally { byItself = was; } }
  // what the giants cause, and whatever it sets off: no points, no stars, and never an agent of yours
  function foreignly(fn) { const was = foreign; foreign = true; try { return police ? police.quietly(fn) : fn(); } finally { foreign = was; } }
  function foreignBlast(p, R, power) { foreignly(() => weapons?.explode(p, R, power)); }
  // a foot, or a body, of tens of tonnes
  function crush(p, R, dmg) {
    foreignly(() => {
      for (const c of [...city.cars]) if (c !== car && !c.wrecked && Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z) < R * 0.6) wreckCar(c, new THREE.Vector3(), false);
      const q = me(), d = Math.hypot(q.x - p.x, q.z - p.z);
      if (dead || time < safeT || d > R || q.y - p.y > 9 || indoors()) return;
      squashedAt = time;
      if (fly.on) hurtFlying(dmg, p); else if (car) hurtCar(dmg * 1.3, p); else { hurt(dmg, p); if (!dead) { _v.set(q.x - p.x, 0, q.z - p.z).normalize().multiplyScalar(11); player.vel.x += _v.x; player.vel.z += _v.z; player.vel.y = 7; player.onGround = false; } }
    });
  }
  function blast(p, R, power) { wave(p, R, power); if (!foreign && !byItself) giants?.blast(p, R, power); }
  function wave(p, R, power) {
    const at = _w.copy(p).setY(Math.max(p.y, groundY(p.x, p.z) + 0.7)).clone();
    const reach = (q) => { const d = q.distanceTo(p); return d < R && solids.rayClear(at, _c.set(q.x, q.y + 1.1, q.z)) ? 1 - d / R : 0; };
    const push = (q, k) => new THREE.Vector3(q.x - p.x, 0, q.z - p.z).normalize().multiplyScalar(5 + 11 * k).setY(6 + 9 * k);
    const npc = foreign || !!raiders?.npcBlast; // the giants or a gang caused it: they are not your points
    let kills = 0;
    for (const x of people.list) if (x.state === 'walk') { const q = x.person.root.position, k = reach(q); if (k && launchPed(x, push(q, k), npc ? 0 : 150, say('EXPLOSION'))) kills++; }
    for (const a of agents.targets) if (!a.person.dead && reach(a.person.root.position)) agentDown(a);
    for (const tg of lifeTargets()) { const q = tg.person.root.position, k = reach(q); if (k && city.life.knock(tg, push(q, k)) && !npc) { addScore(150, q, say('EXPLOSION')); police?.addHeat(30); kills++; } }
    raiders?.blast(p, R, power);
    if (police) {
      for (const c of police.cops) if (c.state === 'run') { const k = reach(c.pos); if (k && police.hurtCop(c, 90 + 160 * k, push(c.pos, k))) kills++; }
      for (const u of police.units) { const d = u.mesh.position.distanceTo(p); if (d < R + 1.5) police.damageUnit(u, 260 * power * (1 - d / (R + 1.5)) + 40, push(u.mesh.position, 1).normalize()); }
      if (police.heli && police.heli.pos.distanceTo(p) < R + 2) police.heli.hurt(300 * power);
    }
    for (const c of [...city.cars]) {
      if (c === car || c.wrecked) continue;
      const q = c.mesh.position, d = q.distanceTo(p);
      if (d >= R + 1.5) continue;
      const k = 1 - d / (R + 1.5);
      c.hp = (c.hp ?? 110) - (200 * k + 40) * power;
      if (c.hp <= 0) wreckCar(c, push(q, k).multiplyScalar(0.4), !npc); else { c.stunned = 1.2; c.panic = 6; }
    }
    if (kills > 1 && !npc) hud.hit(true);
    people.scare(p, 34, 4); if (!realm) city.life?.scare(p, 26);
    // it reaches you too
    if (time < safeT) return;
    const k = riding() ? Math.max(0, 1 - me().distanceTo(p) / R) : reach(me());
    if (!k) return;
    if (foreign) squashedAt = time;
    if (npc && raiders?.creditGang >= 0) { lastGang = raiders.creditGang; lastGangAt = time; }
    if (fly.on) hurtFlying(75 * k * power, p); else if (car) hurtCar(75 * k * power, p); else { hurt(85 * k * power, p); if (!dead) { _v.set(me().x - p.x, 0, me().z - p.z).normalize().multiplyScalar(9 * k); player.vel.x += _v.x; player.vel.z += _v.z; player.vel.y = 6 * k; player.onGround = false; } }
  }

  // ---------- they shoot you ----------
  // a bullet of theirs: it goes where they aim, more or less; walls and vehicles stop it
  const red = neon(0xff6a5a, 3);
  function enemyFire(from, { dmg, spread, kind }) {
    if (dead) return;
    const p = me(), o = from.clone(), d = new THREE.Vector3(p.x - o.x, p.y + (fly.on ? 1.6 : car ? 0.8 : 1.1) - o.y, p.z - o.z);
    const L = d.length();
    d.divideScalar(L);
    const miss = spread * (fly.on ? 1 + fly.vel.length() / 30 : drive ? 1 + drive.vel.length() / 45 : 1 + Math.hypot(player.vel.x, player.vel.z) / 14);
    d.x += (r() - 0.5) * miss * 2; d.y += (r() - 0.5) * miss; d.z += (r() - 0.5) * miss * 2; d.normalize();
    const range = L + 14;
    let end = solids.rayWalls(o, d, range), kindHit = end < range ? 'wall' : null;
    for (const c of city.cars) if (c !== car) { const t = rayBody(o, d, c.mesh, end); if (t != null && t > 1.5) { end = t; kindHit = 'metal'; } }
    const mine = fly.on ? raySphere(o, d, p.x, p.y + 1.6, p.z, 1.7, end) : car ? rayBody(o, d, car.mesh, end) : rayPerson(o, d, p, end)?.t ?? null;
    sound.shot('cop', o);
    if (mine != null) { end = mine; kindHit = riding() ? 'metal' : 'flesh'; }
    arsenal.tracer(o, d, end, red);
    if (kindHit) effects.impact(o.clone().addScaledVector(d, end), kindHit);
    if (mine == null) { if (end > L - 1) sound.whizz(); return; }
    if (fly.on) hurtFlying(dmg * 0.5, from); else if (car) hurtCar(dmg, from); else hurt(dmg, from);
  }
  // the side it comes from, seen from the camera
  const sideOf = (from) => (from ? -wrap(Math.atan2(from.x - me().x, from.z - me().z) - (view.yaw + Math.PI)) : null);
  function hurt(n, from = null) {
    if (dead || !active) return;
    getUp(); // the match and the coffee are over
    const vest = Math.min(armour, n * 0.7);
    armour -= vest;
    hp = Math.max(0, hp - (n - vest));
    lastHurt = time;
    if (n > 12 && hp > 0) player.person.hit?.();
    hud.hurt(sideOf(from), n);
    shake(Math.min(0.5, 0.08 + n * 0.012));
    sound.thud(0.3);
    if (hp <= 0) die();
  }
  function hurtCar(n, from = null) {
    if (!car) return;
    car.hp = Math.max(0, car.hp - n);
    lastHurt = time;
    if (from) hud.hurt(sideOf(from), n);
    if (car.hp > 0) return;
    // the vehicle blows up: you are thrown out and it is left as scrap
    const c = car, at = c.mesh.position.clone();
    leaveCar();
    safeT = time + 0.4; // the wave of your own vehicle is already in the blow below
    wreckCar(c, new THREE.Vector3(0, 0, 0), false);
    bang(at.setY(at.y + 0.6), 5, 0.8);
    player.vel.y = 6; player.onGround = false;
    hurt(45, at);
  }
  function die() {
    if (dead) return;
    dead = true; deadT = 0;
    if (car) leaveCar();
    if (fly.on) getOff();
    letGo();
    const lost = Math.round(score * 0.2);
    score -= lost; combo = 1; comboT = 0;
    hud.score(score, best); hud.dead(true);
    const flat = time - squashedAt < 1.5, byCops = !flat && police?.stars > 0, gang = raiders && lastGang >= 0 && time - lastGangAt < 4 ? GANGS[lastGang] : null;
    if (gang) banner(`<b class="ko">${say('WIPED OUT')}</b><small>${say('Hunted down by the gang {gang}', { gang: `<span style="color:${gang.css}">${gang.name}</span>` })} · −${say('{n} points', { n: num(lost) })}</small>`, 3);
    else banner(`<b class="ko">${flat ? say('SQUASHED') : byCops ? say('SHOT DOWN') : 'K.O.'}</b><small>${byCops ? `${say('The police do not arrest: they shoot ·')} ` : ''}−${say('{n} points', { n: num(lost) })}</small>`, 3);
    player.person.die?.();
    grab(false);
    raiders?.playerDied();
    sound.blip(300, 60, 1.2, 'sawtooth', 0.25);
  }
  function respawn() {
    police?.clear();
    spawnPoint(player.pos); player.vel.set(0, 0, 0); player.onGround = true;
    player.person.restore?.(); player.person.setPose('stand');
    player.person.root.rotation.set(0, view.yaw + Math.PI, 0);
    hp = 100; armour = 0; dead = false; safeT = time + 2;
    arsenal.refill(); grab();
    hud.dead(false); view.snap = true; view.pitch = 0.36;
  }

  // ---------- gangs: they hit you, run you over, drop loot ----------
  function gangHitsPlayer(footDmg, carDmg, g) {
    if (dead) return;
    lastGang = g; lastGangAt = time;
    let from = null, bd = Infinity;
    for (const m of [...raiders.men, ...raiders.cars]) if (m.g === g && !m.wreck) { const d = m.pos.distanceTo(me()); if (d < bd) { bd = d; from = m.pos; } }
    if (fly.on) hurtFlying(carDmg, from); else if (car) hurtCar(carDmg, from); else hurt(footDmg, from);
  }
  function takeLoot(kind, pos, label) {
    let txt;
    if (kind === 'health') { hp = Math.min(100, hp + 35); txt = say('+35 HEALTH'); } else if (kind === 'armour') { if (car) car.hp = Math.min(car.maxHp, car.hp + 45); else armour = Math.min(100, armour + 45); txt = say('+45 ARMOUR'); } else { nitro = 1; txt = say('FULL TURBO'); }
    arsenal.ammo.add('ak', 40); arsenal.ammo.add('bazooka', 1);
    effects.text(pos, `${txt}<small>${say('and ammunition')}${kind === 'turbo' ? '' : ' · ' + label}</small>`, 'loot');
    sound.pickup();
    hud.$('.hloot b').textContent = String(raiders.stats.lootTaken);
  }
  // the gangs' cars also run over the scavengers (no points for you)
  function gangRunsOverPeds(p, vx, vz, speed) {
    for (const x of people.list) { const q = x.person.root.position; if (x.state === 'walk' && Math.hypot(q.x - p.x, q.z - p.z) < 2) launchPed(x, new THREE.Vector3(vx * 0.9, 8 + speed * 0.3, vz * 0.9), 0); }
  }

  // ---------- vehicles ----------
  const REACH = 1.9; // metres from the bodywork
  // the nearest one you can take: from the traffic, one of yours, or a patrol that is after you
  function nearestCar() {
    let hit = null, bd = REACH;
    const p = player.pos;
    for (const c of city.cars) if (!c.wrecked && Math.abs(c.mesh.position.x - p.x) < 7 && Math.abs(c.mesh.position.z - p.z) < 7) { const d = bodyDist(c.mesh, p.x, p.z); if (d < bd) { bd = d; hit = { car: c, police: !!c.police }; } }
    for (const u of police?.units || []) if (u.mode !== 'wreck' && Math.abs(u.speed) < 8) { const d = bodyDist(u.mesh, p.x, p.z); if (d < bd) { bd = d; hit = { unit: u, police: true }; } }
    return hit;
  }
  function takeCar(hit) {
    let c = hit.car;
    if (hit.unit) {
      police.addHeat(60);
      c = police.take(hit.unit);
      addScore(500, c.mesh.position, say('PATROL STOLEN'));
    } else if (c.police && c.crew > 0) {
      police.addHeat(60);
      police.throwOut(c.mesh, c.crew);
      c.crew = 0;
      addScore(500, c.mesh.position, say('PATROL STOLEN'));
    } else if (!c.mine && !c.parked && !c.police) {
      const m = c.mesh, s = Math.sin(m.rotation.y), k = Math.cos(m.rotation.y), w = dims(m).hw + 0.7;
      people.eject({ x: m.position.x + k * w, z: m.position.z - s * w }, m.rotation.y);
      police?.addHeat(16);
      addScore(50, m.position, say('STOLEN'));
    }
    enterCar(c);
  }
  function enterCar(c) {
    const i = parked.indexOf(c); if (i >= 0) parked.splice(i, 1);
    car = c;
    c.driven = true; c.mine = true; c.stunned = 0; c.shove = null;
    spec = rideSpec(T.vehicleSpeed ?? 9, c.mesh.userData.kind);
    c.maxHp ??= spec.hp; c.hp ??= c.maxHp;
    drive = { heading: c.mesh.rotation.y, vel: new THREE.Vector3(), steer: 0, long: 0, slip: 0 };
    dims(c.mesh); // measured before the turret goes on
    grab(false);
    const pr = player.person.root, seat = c.mesh.userData.seat;
    player.person.setAir?.(false);
    if (seat) { // on horseback: you sit there yourself (you can be seen) instead of the rider
      c.mesh.userData.driver.visible = false;
      pr.scale.setScalar(0.85);
      pr.position.set(0, -(player.person.seatDrop ?? 0.48) * 0.85, 0); pr.rotation.set(0, 0, 0);
      seat.add(pr);
      player.person.setPose('ride');
    } else pr.visible = false;
    weapons.mount(c.mesh);
    held.fire = false;
    unlock();
    sound.thud(0.35); sound.blip(90, 180, 0.35, 'sawtooth', 0.12);
    hint(c.police ? say('<kbd>H</kbd> siren: the traffic gets out of your way') : say('<kbd>F</kbd> get out · <kbd>Space</kbd> handbrake to drift'), 5);
  }
  function leaveCar() {
    const c = car, m = c.mesh, w = dims(m).hw + 0.75, s = Math.sin(drive.heading), k = Math.cos(drive.heading);
    // through the driver's door; if a wall is in the way, through the other one
    let out = null;
    for (const side of [1, -1]) { const q = new THREE.Vector3(m.position.x + k * w * side, 0, m.position.z - s * w * side), was = q.clone(); solids.collide(q, PLAYER_R); if (q.distanceTo(was) < 0.5 && !blocked(q.x, q.z) && (world || groundY(q.x, q.z) - groundY(m.position.x, m.position.z) < 0.7)) { out = q; break; } out ??= q; }
    if (blocked(out.x, out.z)) out.copy(m.position);
    player.pos.copy(out).setY(groundY(out.x, out.z));
    const pr = player.person.root;
    if (m.userData.seat) { m.userData.driver.visible = true; pr.parent?.remove(pr); scene.add(pr); player.person.setPose('stand'); }
    pr.visible = true; pr.scale.setScalar(SIZE); pr.position.copy(player.pos); pr.rotation.set(0, drive.heading, 0);
    weapons?.unmount();
    // leaving at speed: you roll with it
    player.vel.set(drive.vel.x * 0.5, 0, drive.vel.z * 0.5);
    m.rotation.set(0, drive.heading, 0); m.position.y = carY(m.position.x, m.position.z);
    m.userData.police?.lights(false, 0);
    c.shove = { x: drive.vel.x * 0.6, z: drive.vel.z * 0.6 };
    // it stays where you leave it; only the oldest ones go back to the traffic
    if (!c.wrecked) { parked.push(c); if (parked.length > 4) giveBack(parked.shift()); }
    car = null; drive = null; sirenOn = false; slide = 0;
    held.mg = held.cannon = false;
    sound.engine(0, 0, 1, false); sound.skid(0); sound.thud(0.3);
    hud.speed(null);
    if (!dead) grab();
  }
  function giveBack(c) {
    c.mine = false; c.stunned = 0;
    if (c.police && police) { city.removeCar(c); police.store(c.mesh); } else city.releaseCar(c);
  }

  // ---------- in the air ----------
  function takeOff() {
    letGo(); player.vel.set(0, 0, 0); player.onGround = true;
    player.person.moveYaw = null; player.person.aiming = false;
    grab(false); talkTo = boardBy = place = null;
    fly.enter(weapons); hint(''); felled = false;
    Object.assign(view, { yaw: fly.flight.yaw + Math.PI, pitch: 0.24, touched: -10 });
  }
  // off it, on your feet: next to it, on the side where there is room
  function getOff() {
    const at = fly.leave(weapons), yaw = fly.flight.yaw, s = Math.sin(yaw), k = Math.cos(yaw);
    if (!at) return;
    let out = null;
    for (const [side, along] of [[2.3, 0.3], [-2.3, 0.3], [0, 3.6], [0, -3.6]]) { const q = new THREE.Vector3(at.x + k * side + s * along, 0, at.z - s * side + k * along), was = q.clone(); solids.collide(q, PLAYER_R); if (q.distanceTo(was) < 0.5) { out = q; break; } out ??= q; }
    solids.collide(out, PLAYER_R);
    player.pos.copy(out).setY(groundY(out.x, out.z)); player.vel.set(0, 0, 0); player.onGround = true;
    player.person.root.position.copy(player.pos);
    held.mg = held.cannon = false;
    if (!dead) grab();
  }
  function hurtFlying(n, from = null) {
    if (!fly.on || fly.falling) return;
    lastHurt = time;
    if (from) hud.hurt(sideOf(from), n);
    if (!fly.hurt(n)) return;
    letGo(); shake(0.8); felled = foreign;
    bang(fly.pos.clone().setY(fly.pos.y + 1.6), 4, 0.5);
    banner(`<b class="ko">${say('GOING DOWN')}</b>`, 2.2);
  }
  // it has hit the ground
  function crashDown() {
    const at = fly.pos.clone();
    getOff(); fly.wreck();
    const boom = () => bang(at.setY(at.y + 0.8), 9, 1.2);
    if (felled) { squashedAt = time; foreignly(boom); } else boom(); // it lands a while after the blow, and it is still theirs
    felled = false;
    if (!dead) hurt(400, at);
  }
  const _ram = { vel: new THREE.Vector3() };
  function flying(dt, t, fwdIn, sideIn) {
    const f = fly.flight;
    const now = fly.update(dt, t, { fwd: fwdIn, turn: sideIn, side: (k('KeyE') ? 1 : 0) - (k('KeyQ') ? 1 : 0), up: (k('Space') ? 1 : 0) - (k('KeyC') ? 1 : 0), turbo: k('ShiftLeft', 'ShiftRight') },
      { trigger: held.mg && aimOk, at: aimAt, smoke: (...a) => weapons.smoke(...a), hitRay });
    player.pos.copy(fly.pos);
    if (now.down) { crashDown(); return; }
    if (now.out) { getOff(); return; }
    if (now.crash && crashCd <= 0) { crashCd = 0.3; sound.crash(Math.min(0.8, now.crash / 26)); shake(Math.min(0.9, now.crash / 26)); effects.impact(_c.copy(fly.pos).setY(fly.pos.y + 1.5), 'metal'); hurtFlying((now.crash - 6) * 3.2); }
    // near the ground it takes with it whoever is in front
    if (!f.landed && f.height < 1.7 && !f.onRoof) {
      const sweep = () => { _ram.vel.copy(fly.vel); runOver(fly.craft.g, _ram, f.speed); if (police && f.speed > 3) police.runOver(fly.craft.g, _ram.vel, f.speed); };
      if (felled && fly.falling) foreignly(sweep); else sweep(); // you are not flying it any more: they brought it down
      if (!fly.on) return;
      for (const c of city.cars) { const h = !c.wrecked && Math.abs(c.mesh.position.x - fly.pos.x) < 7 && overlap(fly.craft.g, c.mesh); if (h) { c.stunned = Math.max(c.stunned || 0, 1.2); c.shove = { x: h.x * 5, z: h.z * 5 }; } }
    }
    // the camera settles behind, further when you go fast
    if (time - view.touched > 1.1) { view.yaw += wrap(f.yaw + Math.PI - view.yaw) * Math.min(1, dt * 3); view.pitch += (0.24 - Math.max(-0.2, Math.min(0.3, fly.vel.y * 0.012)) - view.pitch) * Math.min(1, dt * 1.4); }
  }

  // your vehicle against the walls: two circles, front and back, so that it slides along them and turns
  const _q = new THREE.Vector3();
  function wallHit(p, d, D) {
    const o = Math.max(0.01, D.hl - D.hw);
    let worst = 0;
    for (const k of [1, -1]) {
      const s = Math.sin(d.heading) * o * k, c = Math.cos(d.heading) * o * k;
      _q.set(p.x + s, p.y, p.z + c);
      const bx = _q.x, bz = _q.z, n = solids.collide(_q, D.hw, true);
      if (!n) continue;
      const mx = _q.x - bx, mz = _q.z - bz;
      p.x += mx; p.z += mz;
      if (o > 0.3) d.heading += Math.max(-0.12, Math.min(0.12, ((c * mx - s * mz) / (o * o)) * 0.55));
      const into = d.vel.x * n.x + d.vel.z * n.z;
      if (into < 0) { d.vel.addScaledVector(n, -into * 1.2); d.vel.multiplyScalar(1 - Math.min(0.4, -into * 0.022)); worst = Math.max(worst, -into); }
    }
    return worst;
  }
  let crashCd = 0;
  function crash(v, at) {
    if (v < 5 || crashCd > 0) return;
    crashCd = 0.25;
    sound.crash(Math.min(0.8, v / 26)); shake(Math.min(0.9, v / 26));
    effects.impact(_c.copy(at).setY(at.y + 0.7), 'metal'); effects.impact(_c, 'metal');
    if (v > 10) hurtCar((v - 10) * 2);
  }
  // running people over: anyone the bodywork touches
  function runOver(m, d, speed) {
    if (speed < 3.5) return;
    const touch = (q, rad = 0.35) => Math.abs(q.x - m.position.x) < 4 && Math.abs(q.z - m.position.z) < 4 && bodyDist(m, q.x, q.z) < rad;
    const fly = () => new THREE.Vector3(d.vel.x * 0.85 + (r() - 0.5) * 4, 5 + speed * 0.32, d.vel.z * 0.85 + (r() - 0.5) * 4);
    let n = 0;
    for (const x of people.list) if (x.state === 'walk' && touch(x.person.root.position) && launchPed(x, fly(), 100 + Math.round(speed * 4), speed > 25 ? say('FULL THROTTLE!') : '', 35)) n++;
    for (const a of agents.targets) if (!a.person.dead && touch(a.person.root.position) && agentDown(a)) n++;
    for (const tg of lifeTargets()) if (touch(tg.person.root.position) && city.life.knock(tg, fly())) { addScore(100 + Math.round(speed * 4), tg.person.root.position, ''); police?.addHeat(35); n++; }
    if (n) { sound.thud(0.8); sound.blip(700 + r() * 300, 120, 0.3, 'square', 0.12); shake(0.35); d.vel.multiplyScalar(0.97); }
  }
  function driving(dt, t, gas, steer) {
    const d = drive, m = car.mesh, p = m.position, D = dims(m), rider = !!m.userData.seat;
    const hand = k('Space'), boost = k('ShiftLeft', 'ShiftRight') && gas > 0 && nitro > 0.02;
    nitro = boost ? Math.max(0, nitro - dt * 0.26) : Math.min(1, nitro + dt * 0.09);
    let speed = stepDrive(d, { gas, steer: -steer, hand, boost }, spec, dt);
    const ox = p.x, oz = p.z;
    p.x += d.vel.x * dt; p.z += d.vel.z * dt;
    if (blocked(p.x, p.z)) { p.x = ox; p.z = oz; d.vel.multiplyScalar(-0.3); crash(8, p); }
    m.rotation.y = d.heading;
    crash(wallHit(p, d, D), p);
    if (!car) return; // it has blown up
    runOver(m, d, speed);
    if (police) { const v = police.runOver(m, d.vel, speed); if (v) crash(v, p); if (!car) return; }
    raiders?.runOver(p, d.vel, speed);
    if (!car) return; // the blast of theirs took yours with it
    // against other vehicles: both get their share
    for (const c of city.cars) {
      if (c === car) continue;
      const h = overlap(m, c.mesh);
      if (!h) continue;
      p.x -= h.x * h.depth * 0.35; p.z -= h.z * h.depth * 0.35;
      c.mesh.position.x += h.x * h.depth * 0.65; c.mesh.position.z += h.z * h.depth * 0.65;
      const rel = d.vel.x * h.x + d.vel.z * h.z + (c.driven || c.stunned > 0 ? 0 : 0.5 * (c.v || 0));
      if (!c.wrecked) c.stunned = Math.max(c.stunned || 0, 1.6);
      if (rel <= 0.5) continue;
      d.vel.x -= h.x * rel * 0.6; d.vel.z -= h.z * rel * 0.6;
      c.shove = { x: (c.shove?.x || 0) * 0.4 + h.x * rel * 0.7, z: (c.shove?.z || 0) * 0.4 + h.z * rel * 0.7 };
      if (rel < 6 || c.hitAt > time - 0.6) continue;
      c.hitAt = time; c.spin = (r() - 0.5) * rel * 0.18;
      if (!c.wrecked) { addScore(50, c.mesh.position, say('CRUNCH!')); police?.addHeat(c.police && c.crew ? 30 : 5); hurtTraffic(c, rel * 2.2); }
      crash(rel, p);
      if (!car) return;
    }
    speed = d.vel.length();
    // on the ground, leaning
    const lean = d.steer * Math.min(1, Math.abs(d.long) / 10);
    p.y = carY(p.x, p.z) + (T.hover ? Math.sin(t * 3) * 0.1 : 0);
    m.rotation.set(T.hover ? -gas * 0.04 : -gas * 0.018 * Math.min(1, 14 / (speed + 1)), d.heading, T.hover ? -lean * 0.35 : lean * 0.055);
    if (world && !T.hover) { const x = Math.sin(d.heading) * 1.6, z = Math.cos(d.heading) * 1.6; m.rotation.x = -Math.atan2(world.heightAt(p.x + x, p.z + z) - world.heightAt(p.x - x, p.z - z), 3.2); }
    m.userData.tick?.(speed * dt * Math.sign(d.long || 1), dt);
    if (rider) player.person.update(dt, t); // on horseback you are visible
    // tyres
    const sideways = Math.abs(d.slip), skid = !T.hover && !rider && (sideways > 3.4 || (hand && speed > 7) || (gas < 0 && d.long > 9));
    const s = Math.sin(d.heading), c = Math.cos(d.heading);
    for (const w of [0, 1]) { const x = (w ? 1 : -1) * D.hw * 0.75, z = -D.hl * 0.6; skids.mark(w, p.x + c * x + s * z, groundY(p.x, p.z) - (world ? 0 : 0.2), p.z - s * x + c * z, skid); }
    sound.skid(skid ? Math.min(1, 0.3 + sideways / 10) : 0);
    if (skid && r() < dt * 14) weapons.smoke(_c.set(p.x - s * D.hl, p.y + 0.2, p.z - c * D.hl), 0.13, 1, 0xe6e8ec, 0.3);
    // a long drift is worth points when it ends
    if (skid && sideways > 4 && speed > 9) slide += dt; else if (slide > 0) { if (slide > 0.8) addScore(Math.round(slide * 60), p, say('DRIFT')); slide = 0; }
    if (car.hp / car.maxHp < 0.35 && r() < dt * 12) weapons.smoke(_c.set(p.x + s * D.hl * 0.7, p.y + D.h * 0.55, p.z + c * D.hl * 0.7), 0.35, 1);
    if (boost && r() < dt * 30) shake(0.05);
    car.mesh.userData.police?.lights(sirenOn, t);
    if (rider) sound.engine(0, 0, 1, false); else sound.engine(speed, Math.abs(gas) * (boost ? 1.6 : 1), spec.top, true);
    hud.speed(Math.round(speed * 3.6), speed / (spec.top * 1.35), nitro, boost);
    // the camera settles behind, and turns a little towards the pointer
    if (time - view.touched > 1.1) {
      const x = mouseIn ? mouse.x : 0, peek = Math.sign(x) * Math.max(0, Math.abs(x) - 0.55) * 1.7;
      const back = d.long < -3 && gas < 0 ? 0 : Math.PI;
      view.yaw += wrap(d.heading + back - peek - view.yaw) * Math.min(1, dt * 3.4);
      view.pitch += (0.3 - view.pitch) * Math.min(1, dt * 1.2);
    }
  }
  // what is left of the crashes: shoved vehicles that slide, wrecks that burn and the ones you parked
  function scrap(dt) {
    for (const c of city.cars) {
      if (!c.shove || c === car) continue;
      const p = c.mesh.position, v = c.shove;
      p.x += v.x * dt; p.z += v.z * dt;
      if (c.spin) c.mesh.rotation.y += c.spin * dt * 6;
      if (solids.collide(p, dims(c.mesh).hw, true)) { v.x *= 0.5; v.z *= 0.5; }
      const f = Math.exp(-3.2 * dt); v.x *= f; v.z *= f; c.spin = (c.spin || 0) * f;
      if (Math.hypot(v.x, v.z) < 0.2) { c.shove = null; c.spin = 0; }
    }
    for (let i = wrecks.length - 1; i >= 0; i--) {
      const w = wrecks[i], m = w.c.mesh, p = m.position;
      w.t += dt;
      if (!w.landed) {
        w.v.y -= G * dt; p.addScaledVector(w.v, dt);
        m.rotation.x += w.s.x * dt; m.rotation.z += w.s.z * dt;
        solids.collide(p, 1, true);
        const y = carY(p.x, p.z);
        if (p.y <= y && w.v.y < 0) { w.landed = true; m.rotation.x = 0; m.rotation.z = r() < 0.35 && !T.hover ? Math.PI : 0; p.y = y + (m.rotation.z ? dims(m).h : 0); sound.crash(0.45, p); }
      } else if (w.t < 14 && r() < dt * 6) weapons.smoke(_c.copy(p).setY(p.y + 1), 0.45, 1);
      if (w.t > 14 && (w.t > 60 || (!onScreen(p) && p.distanceTo(me()) > 25))) { wrecks.splice(i, 1); rebuild(w.c); }
    }
    for (let i = parked.length - 1; i >= 0; i--) if (parked[i].mesh.position.distanceTo(me()) > 90) giveBack(parked.splice(i, 1)[0]);
  }

  // ---------- on foot ----------
  let shotAt = -10;
  function walking(dt, t, fwdIn, sideIn) {
    const pl = player, pr = pl.person.root, gun = ranged();
    const aims = view.aim > 0.5 || aimHeld;
    const run = k('ShiftLeft', 'ShiftRight') && !aims;
    const sp = aims ? 3.2 : run ? RUN : WALK, s = Math.sin(view.yaw), c = Math.cos(view.yaw);
    _v.set(-s * fwdIn + c * sideIn, 0, -c * fwdIn - s * sideIn);
    if (dead) _v.set(0, 0, 0); else if (_v.lengthSq() > 0) _v.normalize().multiplyScalar(sp);
    const hold = Math.min(1, dt * (pl.onGround ? 12 : 3));
    pl.vel.x += (_v.x - pl.vel.x) * hold; pl.vel.z += (_v.z - pl.vel.z) * hold;
    pl.vel.y -= G * dt;
    const ox = pl.pos.x, oz = pl.pos.z, falling = pl.vel.y;
    pl.pos.addScaledVector(pl.vel, dt);
    if (blocked(pl.pos.x, pl.pos.z)) { pl.pos.x = ox; pl.pos.z = oz; }
    solids.collide(pl.pos, PLAYER_R);
    let gy = groundY(pl.pos.x, pl.pos.z);
    if (!world && gy - pl.pos.y > 0.7) { pl.pos.x = ox; pl.pos.z = oz; gy = groundY(ox, oz); } // the side of a ramp: you do not climb it
    if (pl.pos.y <= gy || (pl.onGround && pl.pos.y - gy < 0.6)) {
      if (!pl.onGround && falling < -8) { sound.thud(0.3); shake(0.1); }
      pl.pos.y = gy; pl.vel.y = Math.max(0, pl.vel.y); pl.onGround = pl.vel.y === 0;
    }
    // vehicles are solid, and the ones that move hurt
    const bump = (m, v, name) => {
      if (Math.abs(m.position.x - pl.pos.x) > 5 || Math.abs(m.position.z - pl.pos.z) > 5 || pl.pos.y - gy > dims(m).h) return;
      const h = pushOut(pl.pos, PLAYER_R, m);
      if (!h || Math.abs(v) < 4.5 || dead || time < safeT) return;
      const into = (Math.sin(m.rotation.y) * h.x + Math.cos(m.rotation.y) * h.z) * v;
      if (into < 3) return;
      safeT = time + 0.8;
      pl.vel.set(h.x * into, 4 + into * 0.25, h.z * into); pl.onGround = false;
      sound.thud(0.7); hurt((into - 2) * 3.2, m.position);
      name.stunned = Math.max(name.stunned || 0, 0.6);
    };
    for (const x of city.cars) bump(x.mesh, x.driven || x.wrecked || x.stunned > 0 ? 0 : x.v ?? 0, x);
    for (const u of police?.units || []) if (u.mode !== 'wreck') bump(u.mesh, u.speed, u);
    pr.position.copy(pl.pos);
    const v = Math.hypot(pl.vel.x, pl.vel.z), moving = v > 0.3, go = moving ? Math.atan2(pl.vel.x, pl.vel.z) : pr.rotation.y;
    // with a gun you look where you aim, and step sideways or backwards; running without shooting, you look where you go
    const facing = gun && !dead && aimOk && (aims || held.fire || time - shotAt < 0.8 || !run || !moving);
    if (facing) pr.rotation.y += wrap(Math.atan2(aimAt.x - pl.pos.x, aimAt.z - pl.pos.z) - pr.rotation.y) * Math.min(1, dt * 22);
    else if (moving && !dead) pr.rotation.y += wrap(go - pr.rotation.y) * Math.min(1, dt * 12);
    pl.person.moveYaw = facing && moving ? go : null;
    pl.person.aiming = facing;
    pl.person.aimPitch = facing ? Math.atan2(aimAt.y - pl.pos.y - EYE, Math.max(0.6, Math.hypot(aimAt.x - pl.pos.x, aimAt.z - pl.pos.z))) : 0;
    if (!dead) pl.person.setPose(moving ? (v > WALK + 0.8 ? 'run' : 'walk') : 'stand');
    pl.person.setAir?.(!pl.onGround && !dead);
    pl.person.update(dt, t);
    // walking to one side, the camera comes round by itself
    if (!gun && moving && time - view.touched > 1) view.yaw = wrap(view.yaw - sideIn * dt * 0.9);
    nearby();
  }
  // on the court the match moves you (hq/court.js); at the table you stay where you are
  function withThem(dt, t, fwdIn, sideIn) {
    if (skate.on) skate.update(dt, t); else if (hoops.on) { hoops.update(dt, { fwd: fwdIn, side: sideIn, sprint: k('ShiftLeft', 'ShiftRight') }); player.person.update(dt, t); } else cafe.update(dt, t, (id) => escHtml(getAgents().find((a) => a.id === id)?.name || ''));
    if (busy()) player.pos.copy(player.person.root.position);
  }
  // an agent to talk to, a board, a seat, the court or a vehicle within reach
  function nearby() {
    talkTo = dead ? null : agentNear();
    place = dead ? null : findPlace();
    boardBy = talkTo || !hqNow() || dead ? null : [...hqNow().zones.values()].find((z) => Math.hypot(z.board.at.x - player.pos.x, z.board.at.z - player.pos.z) < 2.4) || null;
    const c = talkTo || boardBy || dead || place ? null : nearestCar();
    let html = '';
    if (talkTo) html = say('<kbd>Enter</kbd> talk to <b>{name}</b> · <kbd>L</kbd> whip', { name: escHtml(talkTo.name) });
    else if (boardBy) html = say('<kbd>Enter</kbd> see the board of <b>{p}</b>', { p: escHtml(boardBy.project.name) });
    else if (c) html = c.police && (c.unit || c.car.crew > 0) ? say('<kbd>F</kbd> steal the patrol') : c.car?.mine || c.car?.parked ? say('<kbd>F</kbd> get in') : say('<kbd>F</kbd> steal this vehicle');
    if (place) {
      const list = place.names || [], who = list.length > 1 ? `${list.slice(0, -1).join(', ')} ${say('and')} ${list.at(-1)}` : list[0];
      const text = place.fly ? flyText(place.fly) : place.skate ? say('<kbd>F</kbd> skate') : place.court ? (place.n ? say('<kbd>F</kbd> join the game') : say('<kbd>F</kbd> play basketball')) : who ? say('<kbd>F</kbd> sit with <b>{names}</b>', { names: escHtml(who) }) : say('<kbd>F</kbd> sit down');
      html = html ? `${html} · ${text}` : text;
    }
    // what is next to you goes before any other notice
    if (firm && hintUntil) return;
    if (html || nearHint) { hud.hint(html); hintUntil = 0; nearHint = !!html; }
  }

  // ---------- the crosshair ----------
  const mouse = new THREE.Vector2(), centre = new THREE.Vector2(0, 0), aimAt = new THREE.Vector3(), caster = new THREE.Raycaster();
  let mouseIn = false, aimOk = false, aimFoe = false, aimHeld = false;
  function updateAim() {
    const armed = !dead && !busy() && !fly.falling && (riding() || arsenal.ammo.now.id !== 'hands');
    document.body.classList.toggle('aiming', armed && (mouseIn || aimHeld));
    aimOk = false; aimFoe = false;
    if (!mouseIn && !aimHeld) return;
    // what is really under the pointer: a person, a vehicle, a wall or the ground (if it is the sky, a far point that way)
    caster.setFromCamera(aimHeld ? centre : mouse, cam);
    const o = caster.ray.origin, d = caster.ray.direction, far = 220;
    // over the shoulder, what is between the camera and you does not count
    if (view.aim > 0.3) o.addScaledVector(d, Math.max(0, _w.copy(player.pos).setY(player.pos.y + 1.5).sub(o).dot(d)));
    const hit = hitRay(o, d, far);
    let t = hit ? hit.dist : far;
    aimFoe = !!hit && hit.kind !== 'wall' && (hit.foe || hit.kind === 'flesh');
    // ground: it goes along the ray until it is below, and then refines
    if (d.y < -0.01) {
      let a = 0;
      for (let s = 1.5; s < t + 1.5; s += 1.5) {
        if (o.y + d.y * s > groundY(o.x + d.x * s, o.z + d.z * s)) { a = s; continue; }
        let b = s;
        for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (o.y + d.y * m <= groundY(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; }
        if (b < t) { t = b; aimFoe = false; }
        break;
      }
    }
    aimAt.copy(o).addScaledVector(d, t);
    aimOk = true;
  }
  // near the edge of the window, the pointer pulls the camera
  function edgeLook(dt) {
    if (riding() || aimHeld || drag || !mouseIn || !ranged() || dead || busy()) return;
    const pull = (v, from) => Math.sign(v) * Math.max(0, (Math.abs(v) - from) / (1 - from)) ** 1.5;
    const x = pull(mouse.x, 0.72), y = pull(mouse.y, 0.8);
    if (x || y) view.turn(x * dt * 2.6, -y * dt * 1.5, time);
  }

  // ---------- keyboard and mouse ----------
  const keys = new Set();
  const k = (...codes) => codes.some((c) => keys.has(c));
  const held = { ...NO_KEYS };
  let drag = null;
  // lets go of everything (a window opens, you die, you change window…)
  function letGo() { keys.clear(); hoops?.up(); skate?.up(); Object.assign(held, NO_KEYS); drag = null; aimHeld = false; unlock(); }
  const unlock = () => { if (document.pointerLockElement === labels) document.exitPointerLock?.(); };
  const playing = () => active && !paused && !isBlocked() && !custom;

  addEventListener('keydown', (e) => {
    if (!playing() || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return;
    keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyJ') held.mg = true;
    if (e.code === 'KeyK') held.cannon = true;
    if (e.repeat) return;
    if (e.code === 'Tab') hud.keys();
    if (e.code === 'KeyM') sound.mute();
    if (e.code === 'KeyN') travel(); // to the Wasteland / back to the city
    if (dead) return;
    if (busy()) { busyKey(e); return; }
    if (e.code === 'KeyF') { if (fly.on) { if (fly.canLeave()) getOff(); else fly.land(); } else if (car) leaveCar(); else { const p = findPlace(), c = p ? null : nearestCar(); if (p) joinIn(p); else if (c) takeCar(c); } }
    if (e.code === 'KeyH') { if (car?.police) sirenOn = !sirenOn; else if (car) horn(); else if (fly.on) { if (fly.craft.mouth) { fly.roar(); people.scare(me(), 26, 3); city.life?.scare(me(), 20); } else horn(); } }
    if (riding()) return;
    const n = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
    if (n) raise(ARMS[n[1] - 1].id);
    if (e.code === 'KeyQ') raise('next');
    if (e.code === 'KeyR') arsenal.reload();
    if (e.code === 'KeyE') attack();
    if (e.code === 'KeyL') lashAgent();
    if (e.code === 'KeyC') customize();
    if (e.code === 'Enter' && (talkTo || boardBy)) { e.preventDefault(); letGo(); if (talkTo) onTalk?.(talkTo.id); else onBoard?.(boardBy.id); return; }
    if (e.code === 'Space' && player.onGround) { player.vel.y = JUMP; player.onGround = false; sound.blip(300, 600, 0.12, 'sine', 0.08); }
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); skate?.up(e.code); if (e.code === 'Space') hoops?.up(); if (e.code === 'KeyJ') held.mg = false; if (e.code === 'KeyK') held.cannon = false; });
  addEventListener('blur', () => { if (active) letGo(); });
  function horn() {
    sound.horn();
    people.scare(me(), 12, 1.5);
    if (!realm) city.life?.scare(me(), 10);
  }
  // left button: shoots or hits towards the pointer. Right button: aims over your shoulder (in a vehicle, the cannon).
  // Mouse events, not pointer ones: those say nothing of a second button while the first one is held
  labels.addEventListener('mousedown', (e) => {
    if (!playing() || dead || e.target.closest?.('.aanchor')) return;
    if (!aimHeld) setMouse(e);
    if (skate.on) return;
    if (hoops.on) { if (e.button === 0) hoops.act(); else if (e.button === 2) hoops.key('KeyE'); return; }
    if (cafe.on) { drag = [e.clientX, e.clientY]; return; }
    if (e.button === 2) {
      if (riding()) held.cannon = true;
      else if (ranged()) { aimHeld = true; try { labels.requestPointerLock?.()?.catch?.(() => {}); } catch { /* without the lock, dragging also works */ } } else drag = [e.clientX, e.clientY];
      return;
    }
    if (e.button !== 0) return;
    if (riding()) held.mg = true;
    else if (ranged()) held.fire = true;
    else { attack(); drag = [e.clientX, e.clientY]; } // with your hands or the katana, dragging also turns the camera
  });
  // the lock takes a moment: if you had already let go of the button, the pointer comes back at once
  document.addEventListener('pointerlockchange', () => { if (!aimHeld) unlock(); });
  function setMouse(e) { mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); mouseIn = true; }
  document.addEventListener('mouseleave', () => { mouseIn = false; });
  labels.addEventListener('contextmenu', (e) => { if (active) e.preventDefault(); });
  addEventListener('mouseup', (e) => {
    if (!active) return;
    if (e.button === 0) hoops.up();
    if (e.button === 2) { held.cannon = false; if (aimHeld) { aimHeld = false; unlock(); } } else { held.mg = false; held.fire = false; }
    drag = null;
  });
  addEventListener('mousemove', (e) => {
    if (!active) return;
    if (aimHeld) { view.turn(e.movementX * 0.0026, e.movementY * 0.0022, time); return; }
    setMouse(e);
    if (!drag) return;
    view.turn((e.clientX - drag[0]) * 0.006, (e.clientY - drag[1]) * 0.004, time);
    drag = [e.clientX, e.clientY];
  });
  labels.addEventListener('wheel', (e) => { if (active) { if (hoops.on) hoops.zoom(e.deltaY > 0 ? 1.1 : 0.9); else view.zoom(e.deltaY > 0 ? 1.1 : 0.9); e.preventDefault(); } }, { passive: false });

  // ---------- loop ----------
  let roofOpen = false, crowd = [];
  const _eye = new THREE.Vector3(), _at = new THREE.Vector3();
  function update(real, t) {
    if (!active) return;
    { const c = hqNow()?.court; if (c) c.paused = paused || isBlocked(); }
    if (paused || isBlocked()) { if (keys.size || held.fire || held.mg || held.cannon || aimHeld) letGo(); document.body.classList.remove('aiming'); sound.engine(0, 0, 1, false); sound.skid(0); sound.crowd(0); skate.quiet(); fly.quiet(); return; }
    agents.update(real);
    if (paused) return;
    let dt = real;
    if (dead) { // you fall in slow motion and, after a moment, you are back
      const was = deadT;
      deadT += real;
      dt = real * (deadT < 1.6 ? 0.4 : 0.8);
      if (was <= 2.4 && deadT > 2.4) fadeTo(true);
      if (deadT > 2.9) { respawn(); fadeTo(false); }
    }
    time += dt;
    // when you enter the HQ the roof opens; when you leave it closes
    { const q = hqNow(), want = indoors(); if (q && want !== roofOpen) { roofOpen = want; q.setRoof(want, 0.6); } }
    blowCd = Math.max(0, blowCd - dt); lashCd = Math.max(0, lashCd - dt); crashCd = Math.max(0, crashCd - dt);
    if (comboT > 0 && (comboT -= dt) <= 0) combo = 1;
    sound.listen(me());
    // everybody the drivers have to brake for
    crowd = people.list.filter((p) => p.state === 'walk').map((p) => p.person.root.position);
    for (const c of police?.cops || []) if (c.state === 'run') crowd.push(c.pos);
    if (fly.on && fly.flight.height < 3) crowd.push(fly.pos);
    fly.tick(dt, me(), onScreen);
    edgeLook(dt);
    updateAim();

    const fwdIn = dead ? 0 : (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
    const sideIn = dead ? 0 : (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    if (fly.on) flying(dt, t, fwdIn, sideIn); else if (car) driving(dt, t, fwdIn, sideIn); else if (busy()) withThem(dt, t, fwdIn, sideIn); else walking(dt, t, fwdIn, sideIn);
    scrap(dt);

    // your shots: from your chest to the crosshair
    _eye.copy(player.pos).setY(player.pos.y + EYE);
    const yaw = player.person.root.rotation.y;
    if (aimOk) _at.copy(aimAt); else _at.copy(_eye).add(_v.set(Math.sin(yaw) * 60, 0, Math.cos(yaw) * 60));
    const speed = Math.hypot(player.vel.x, player.vel.z);
    const steady = (view.aim > 0.5 ? 0.35 : 1) * (player.onGround ? 1 : 2.2) * (1 + speed / 9);
    arsenal.update(dt, { trigger: held.fire && !riding() && !dead && !busy(), eye: _eye, at: _at, steady });
    const armed = riding() && !fly.falling;
    weapons.update(dt, { mg: armed && held.mg && !(fly.on && fly.craft.mouth), cannon: armed && held.cannon, aimYaw: view.yaw + Math.PI, aimAt: armed && aimOk ? aimAt : null });

    // everyone else
    const fast = drive && drive.vel.length() > 11 ? drive : null, scary = !riding() && !busy() && (arsenal.ammo.now.id !== 'hands');
    people.update(dt, t, { danger: (p) => {
      if (fast) { const dx = p.x - me().x, dz = p.z - me().z, d = Math.hypot(dx, dz); if (d < 11 && (dx * fast.vel.x + dz * fast.vel.z) > 0) return me(); }
      if (scary && !dead && Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 5) return player.pos;
      return raiders?.dangerNear(p, 16) || null;
    } });
    if (!realm && scary && (time % 0.5) < dt) city.life?.scare(player.pos, 6);
    pickups.update(dt, me(), fly.on ? (fly.flight.height < 2.5 ? 2.4 : 0) : car ? 2.4 : 1.3);
    const hunt = police?.update(dt, { mySiren: sirenOn });
    if (!active) return;
    giants?.update(dt, t, police?.stars || 0);
    if (raiders) {
      raiders.update(dt, { dead });
      if (time - gangsAt > 0.2) {
        gangsAt = time;
        const host = raiders.hostility, st = raiders.stats;
        hud.el.querySelectorAll('.hgangs p').forEach((el, i) => { el.querySelector('s').style.width = host[i] + '%'; el.classList.toggle('hot', host[i] >= 30); el.querySelector('em').textContent = String(st.byPlayer[i]); });
      }
    }
    // life comes back by itself, up to half, if nobody is after you
    if (!dead && hp < 100 && time - lastHurt > 6 && !(police?.stars > 0)) hp = Math.min(100, hp + dt * 6);
    effects.update(dt);

    // the sun (the shadow box) follows you; in the Wasteland, its world is generated around you
    const p = me(), wide = 4500 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    if (realm) realm.update(p.x, p.z, dt, { zoom: 1, halfHeight: wide });
    if (sun && sunOff) { sun.target.position.set(p.x, 0, p.z); sun.position.copy(sun.target.position).add(sunOff); sun.target.updateMatrixWorld(); }

    const v = fly.on ? fly.vel.length() : drive ? drive.vel.length() : 0;
    _at.copy(p).setY(p.y + (fly.on ? 2.4 : car ? 1.4 : 1.75));
    if (cafe.on) { _at.copy(cafe.table); }
    if (!hoops.on && !skate.on) view.update(real, { at: _at, aiming: aimHeld && !riding() && !dead, fov: 58 + (riding() ? Math.min(26, v * 0.5) : 0), far: fly.on ? 1.75 + Math.min(0.4, v * 0.008) : car ? 1.3 : 1, indoors: indoors(), hq: hqNow(), solids, floorAt: (x, z) => (world ? world.heightAt(x, z) + 1 : groundY(x, z)), r });
    if (backdrop) backdrop.update(dt, 1, wide);
    screen(dt, hunt, v, steady);
  }

  // ---------- what the screen says ----------
  let foldAt = 25;
  function screen(dt, hunt, speed, steady) {
    const a = arsenal.ammo, x = aimHeld ? innerWidth / 2 : ((mouse.x + 1) / 2) * innerWidth, y = aimHeld ? innerHeight / 2 : ((1 - mouse.y) / 2) * innerHeight;
    hud.life(hp / 100, armour / 100, fly.on ? fly.life : car ? car.hp / car.maxHp : null);
    hud.weapon(a.now, a.stock, a.loading);
    hud.guns(weapons.cannonReady, !!car?.police);
    hud.aim(x, y, riding() ? 8 : 5 + (a.spread * steady * innerHeight) / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
    hud.onTarget(aimFoe);
    hud.combo(combo, comboT / 4);
    if (police) hud.stars(police.stars, hunt?.searching);
    if (bannerUntil && time > bannerUntil) { bannerUntil = 0; hud.banner(''); }
    if (hintUntil && time > hintUntil) hint('');
    if (foldAt && time > foldAt) { foldAt = 0; hud.foldKeys(); } // they are there the first times; then, with Tab
    hud.tick(dt);
    drawMinimap(hud.mini, { me: me(), yaw: fly.on ? fly.flight.yaw : car ? drive.heading : player.person.root.rotation.y, turn: view.yaw, city, hq: hqNow(), world, solids: solids.list, cars: city.cars, mine: car, peds: people.list, police, raiders, pickups, pad: fly.port && !fly.on && !fly.gone ? fly.pos : null, giants: giants?.dots, area: hunt?.area, time, fast: speed });
  }

  return {
    camera: cam,
    get active() { return active; },
    get away() { return !!realm; }, // in the Wasteland
    get position() { return player ? me() : null; },
    get score() { return score; },
    toggle(opts) { if (active) stop(); else start(opts); },
    getUp() { return active && getUp(); }, // Esc: first you leave the table or the court
    start, stop, update,
    resize() { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); },
    // for tests: get into the first vehicle there is
    debugDrive() { if (!active || car) return false; const c = city.cars.find((x) => !x.police && !x.wrecked); player.pos.copy(c.mesh.position); enterCar(c); return true; },
    debug: {
      get car() { return car; }, get drive() { return drive; }, get spec() { return spec; }, get world() { return world; }, get realm() { return realm; }, get player() { return player; }, get peds() { return people?.list; },
      get hp() { return hp; }, set hp(v) { hp = v; }, get armour() { return armour; }, set armour(v) { armour = v; }, get dead() { return dead; },
      get police() { return police; }, get raiders() { return raiders; }, get giants() { return giants; }, get arsenal() { return arsenal; }, get weapons() { return weapons; }, get pickups() { return pickups; }, get solids() { return solids; }, get wrecks() { return wrecks; }, get parked() { return parked; },
      get hoops() { return hoops; }, get cafe() { return cafe; }, get skate() { return skate; }, get fly() { return fly; }, takeOff, getOff, hurtFlying, held, get place() { return place; }, joinIn, getUp,
      get agents() { return agents; }, get talkTo() { return talkTo; }, get aim() { return { ok: aimOk, foe: aimFoe, held: aimHeld, at: aimAt.toArray() }; }, get siren() { return sirenOn; },
      view, cam, travel, raise, attack, hitRay, lashAgent, indoors, takeCar, nearestCar, leaveCar, hurt, hurtCar, blast,
    },
  };
}
