// The police of play mode. They only know where they last saw you: patrols come down the streets, their officers get out,
// keep their distance, look for a clear shot and shoot to kill. If you drive off, they run back to their patrol; if you
// steal it, they stay on foot. How much they want you is in wanted.js.
import * as THREE from 'three';
import { createPerson } from '../person.js';
import { say } from '../i18n.js';
import { createWanted } from './wanted.js';
import { makeSquad } from './squadcar.js';
import { makeAK } from './guns.js';
import { createHeli } from './heli.js';
import { overlap, pushOut } from './bodies.js';
import { char } from './scrap.js';

const UNITS = [0, 1, 2, 3, 4, 6]; // patrols after you, depending on the stars
const BEAT = 3; // patrols that drive around with the traffic when nothing happens
const SIGHT = 55, G = 24;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createPolice({ scene, T, r, getCity, collide, getTarget, rayClear, roofAt, fire, sound, burst, addScore, floatText, explode, smoke, groundY, carY, onDrop }) {
  const wanted = createWanted();
  const units = [], cops = [];
  const known = new THREE.Vector3(); // where they last saw you
  let knownSet = false, heli = null, heliCd = 0, siren = null, t = 0, spawnCd = 0, beatCd = 0;
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const topSpeed = (T.vehicleSpeed ?? 9) * 4.2;

  // patrols and officers are used again: making new ones all the time would fill the memory
  const garage = [], bench = { rifle: [], gun: [] };
  function squad() {
    const m = garage.pop() || makeSquad(T, r);
    char(m, false); m.rotation.set(0, 0, 0); m.visible = true;
    return m;
  }
  function store(mesh) { mesh.parent?.remove(mesh); if (garage.length < 8 && !garage.includes(mesh)) garage.push(mesh); }

  // the light of the nearest patrols on the ground: two lamps that are always there (a new one would stop the game for a moment)
  const glows = [0, 1].map(() => { const l = new THREE.PointLight(0xff2a3a, 0, 10, 2); scene.add(l); return l; });

  const flatSeen = (from, to) => Math.hypot(from.x - to.x, from.z - to.z) < SIGHT && rayClear(_a.set(from.x, from.y + 1.5, from.z), _b.set(to.x, to.y + 1.2, to.z));

  let silent = false; // somebody else's explosions are neither your points nor your crime
  function quietly(fn) { const was = silent; silent = true; try { return fn(); } finally { silent = was; } } // one can happen inside another
  function addHeat(n) {
    if (silent) return;
    const was = wanted.stars;
    if (wanted.add(n)) sound.blip(520, 1040, 0.25, 'square', 0.18);
    if (!was && wanted.stars) { const tg = getTarget(); known.copy(tg.pos); knownSet = true; }
  }
  function clear() { wanted.clear(); knownSet = false; for (const u of units) u.mode = u.mode === 'wreck' ? 'wreck' : 'leaving'; for (const c of cops) c.mode = 'leave'; }

  // ---------- patrols ----------
  function toUnit(mesh, hp = 200) {
    scene.add(mesh);
    const u = { mesh, heading: mesh.rotation.y, speed: 0, hp, maxHp: 200, crew: 2, mode: 'chase', stuck: 0, reverse: 0, stunned: 0, life: 0, fireCd: 1.5, nav: null, wait: 0 };
    units.push(u);
    return u;
  }
  const node = (a, b) => { const c = getCity(); return _c.set(c.roadX(a), 0, c.roadZ(b)).clone(); };
  function nearestNode(p) {
    const c = getCity();
    let best = [0, 0], bd = Infinity;
    for (let a = 0; a <= c.n; a++) for (let b = 0; b <= c.m; b++) {
      if (c.skipNode?.(a, b)) continue;
      const d = Math.hypot(c.roadX(a) - p.x, c.roadZ(b) - p.z);
      if (d < bd) { bd = d; best = [a, b]; }
    }
    return best;
  }
  // reinforcements: at a crossing near you, out of your sight
  function spawnUnit(at) {
    const c = getCity(), opts = [];
    for (let a = 0; a <= c.n; a++) for (let b = 0; b <= c.m; b++) {
      if (c.skipNode?.(a, b)) continue;
      const p = node(a, b), d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d > 40 && d < 130) opts.push([d + (flatSeen(p, at) ? 90 : 0) + r() * 25, p]);
    }
    if (!opts.length) return;
    opts.sort((x, y) => x[0] - y[0]);
    const p = opts[0][1], u = toUnit(squad());
    u.mesh.position.set(p.x, carY(p.x, p.z), p.z);
    u.mesh.rotation.y = u.heading = Math.round(Math.atan2(at.x - p.x, at.z - p.z) / (Math.PI / 2)) * (Math.PI / 2);
  }
  // an ordinary round, with the traffic
  function addBeat() {
    const c = getCity(), car = c.addCar(squad(), { police: true, crew: 2, hp: 200, maxHp: 200 });
    c.placeCar(car, getTarget().pos, 50);
  }
  // you take it: from now on it is one more vehicle of the city, and its crew ends up in the street
  function take(u) {
    const i = units.indexOf(u);
    if (i >= 0) units.splice(i, 1);
    scene.remove(u.mesh);
    throwOut(u.mesh, u.crew);
    for (const c of cops) if (c.unit === u) c.unit = null;
    return getCity().addCar(u.mesh, { police: true, crew: 0, hp: u.hp, maxHp: u.maxHp, driven: true });
  }
  function throwOut(mesh, n) {
    const s = Math.sin(mesh.rotation.y), c = Math.cos(mesh.rotation.y);
    for (let k = 0; k < n; k++) {
      const side = k ? 1 : -1, cop = makeCop(_a.set(mesh.position.x - c * side * 2.1, 0, mesh.position.z + s * side * 2.1), mesh.rotation.y, null);
      cop.stagger = 1.3; cop.person.hit?.();
    }
  }

  // ---------- officers ----------
  function makeCop(at, yaw, unit) {
    const rifle = wanted.stars >= 3;
    let person = bench[rifle ? 'rifle' : 'gun'].pop();
    if (person) { person.restore(); person.root.rotation.set(0, 0, 0); person.moveYaw = null; } else {
      person = createPerson('officer-' + Math.floor(r() * 1e6), 'claude', { shirt: 0x1e3a8a, logo: false, cap: 0x0f172a });
      if (rifle) person.carry(makeAK({ dark: true })); else person.hold?.('gun');
    }
    person.root.scale.setScalar(1.25);
    person.root.position.set(at.x, groundY(at.x, at.z), at.z);
    person.root.rotation.y = yaw;
    collide(person.root.position, 0.4);
    scene.add(person.root);
    const c = { person, pos: person.root.position, vel: new THREE.Vector3(), spin: new THREE.Vector3(), state: 'run', mode: 'hunt', hp: rifle ? 140 : 100, rifle, unit, timer: 0, stagger: 0, fireCd: 0.7 + r() * 0.5, shots: 0, side: r() < 0.5 ? -1 : 1, sideT: 1 + r(), stuck: 0, dodge: 0, far: 0 };
    cops.push(c);
    return c;
  }
  function removeCop(c) {
    for (const pt of c.parts || []) if (pt.o !== c.person.root) pt.o.parent?.remove(pt.o);
    scene.remove(c.person.root);
    const list = bench[c.rifle ? 'rifle' : 'gun'];
    if (list.length < 8) list.push(c.person);
  }

  // ---------- siren ----------
  function sirenSound(level, fast) {
    if (!siren) {
      if (level <= 0.001) return;
      const { ctx, master } = sound, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 1700; g.gain.value = 0;
      o.connect(f); f.connect(g); g.connect(master); o.start();
      siren = { o, g, ctx };
    }
    siren.g.gain.setTargetAtTime(level, siren.ctx.currentTime, 0.12);
    siren.o.frequency.setTargetAtTime(fast ? 760 + 260 * Math.sign(Math.sin(t * 7)) : 720 + 240 * Math.sin(t * 2.6), siren.ctx.currentTime, 0.02);
  }

  // ---------- loop ----------
  function update(dt, { mySiren = false } = {}) {
    t += dt;
    const target = getTarget(); // { pos, inCar, vel, speed }
    const you = target.pos, city = getCity(), stars = wanted.stars;
    let seen = false, nearest = Infinity;

    // the rounds: there are always a few, and the one that sees a crime comes for you
    beatCd -= dt;
    const beat = city.cars.filter((c) => c.police && !c.driven && !c.wrecked && c.crew > 0);
    if (!stars && beat.length < BEAT && beatCd <= 0) { beatCd = 4; addBeat(); }
    if (stars) for (const c of beat) if (units.filter((u) => u.mode !== 'leaving' && u.mode !== 'wreck').length < UNITS[stars] + 1 && flatSeen(c.mesh.position, you)) { city.removeCar(c); toUnit(c.mesh, c.hp ?? 200).heading = c.mesh.rotation.y; }

    spawnCd -= dt;
    const after = units.filter((u) => u.mode === 'chase' || u.mode === 'parked').length;
    if (stars && after < UNITS[stars] && spawnCd <= 0) { spawnCd = 1.1; spawnUnit(known); }

    // helicopter
    heliCd -= dt;
    if (stars >= 4 && !heli && heliCd <= 0 && T.id !== 'medieval') heli = createHeli({ scene, r, from: you, sound, fire, smoke, explode, roofAt, groundY, sees: (a, b) => rayClear(_a.copy(a), _b.set(b.x, b.y + 1.2, b.z)), onDown: (p) => { addScore(1000, p, say('HELICOPTER')); addHeat(80); } });
    if (heli) { if (heli.update(dt, target, { leaving: stars < 4, stars })) seen = true; if (heli.gone) { heli = null; heliCd = 22; } }

    let lamp = 0;
    for (let i = units.length - 1; i >= 0; i--) {
      const u = units[i], p = u.mesh.position;
      u.life += dt;
      if (u.mode === 'wreck') { if (wreck(u, dt)) { store(u.mesh); units.splice(i, 1); } continue; }
      const tint = u.mesh.userData.police.lights(u.mode !== 'leaving' || u.life < 1, t + i);
      const dist = Math.hypot(you.x - p.x, you.z - p.z);
      if (lamp < 2 && dist < 45 && tint) { const l = glows[lamp++]; l.color.setHex(tint); l.intensity = 9; l.position.set(p.x, p.y + 2.4, p.z); }
      if (u.mode === 'leaving') { if (leave(u, dt, dist)) units.splice(i, 1); continue; }
      const sees = u.crew > 0 && flatSeen(p, you);
      if (u.crew > 0) nearest = Math.min(nearest, dist);
      if (sees) seen = true;
      if (u.mode === 'parked') { parked(u, target, dist, dt); settle(u, dt, i); continue; }
      chase(u, target, dist, sees, dt, i);
      // the one who does not drive shoots from the window
      if (stars >= 2 && sees && dist < 34 && (u.fireCd -= dt) <= 0) { u.fireCd = 0.7 + r() * 0.7; fire(_c.set(p.x, p.y + 1.35, p.z), { dmg: 6, spread: 0.075, kind: 'cop' }); }
    }
    while (lamp < 2) glows[lamp++].intensity = 0;

    for (let i = cops.length - 1; i >= 0; i--) {
      const c = cops[i];
      if (c.state !== 'run') { if (tumble(c, dt)) { removeCop(c); cops.splice(i, 1); } continue; }
      const d = Math.hypot(you.x - c.pos.x, you.z - c.pos.z);
      const sees = c.mode !== 'leave' && flatSeen(c.pos, you);
      if (sees) { seen = true; nearest = Math.min(nearest, d); }
      if (walk(c, target, d, sees, dt)) { removeCop(c); cops.splice(i, 1); }
    }

    if (seen) { known.copy(you); knownSet = true; }
    if (wanted.step(dt, seen)) {
      sound.blip(700, 350, 0.25, 'triangle', 0.15);
      if (!wanted.stars) clear();
      else { const extra = units.filter((u) => u.mode === 'chase'); if (extra.length > UNITS[wanted.stars]) extra[extra.length - 1].mode = 'leaving'; }
    }
    sirenSound(Math.max(mySiren ? 0.05 : 0, stars && nearest < 90 ? 0.08 * (1 - nearest / 90) : 0), stars >= 3);
    const searching = stars > 0 && !seen && wanted.unseen > 1.2;
    return { searching, area: searching ? { x: known.x, z: known.z, r: 14 + wanted.unseen * 3 } : null };
  }

  // drives to where it thinks you are, by the streets when it does not see you
  function chase(u, target, dist, sees, dt, i) {
    const p = u.mesh.position, stars = wanted.stars, to = sees ? target.pos : known, far = Math.hypot(to.x - p.x, to.z - p.z);
    let goal = to;
    if (!sees && far > 9 || far > 32) {
      if (!u.nav) u.nav = nearestNode(p);
      let n = node(...u.nav);
      if (Math.hypot(n.x - p.x, n.z - p.z) < 4.5) {
        const end = nearestNode(to), [a, b] = u.nav;
        const opts = [[a + Math.sign(end[0] - a), b], [a, b + Math.sign(end[1] - b)]].filter(([x, y]) => (x !== a || y !== b) && !getCity().skipNode?.(x, y));
        if (opts.length) { opts.sort((x, y) => node(...x).distanceTo(to) - node(...y).distanceTo(to)); u.nav = opts[0]; n = node(...u.nav); } else n = to; // the last stretch
      }
      goal = n;
    } else { u.nav = null; if (target.inCar && sees) goal = _c.copy(to).addScaledVector(target.vel, Math.min(0.7, far / 40)); }
    // you are on foot, or stopped: they brake and get out
    const stop = sees && dist < 17 && (!target.inCar || target.speed < 2) || !sees && !target.inCar && far < 9;
    let dh = wrap(Math.atan2(goal.x - p.x, goal.z - p.z) - u.heading);
    if (u.reverse > 0) { u.reverse -= dt; dh = -dh; }
    u.stunned = Math.max(0, u.stunned - dt);
    const top = topSpeed * (0.82 + stars * 0.07);
    const want = u.stunned > 0 ? 0 : u.reverse > 0 ? -7 : stop ? 0 : Math.min(top, 9 + Math.hypot(goal.x - p.x, goal.z - p.z) * (goal === to ? 1.4 : 0.85)) * (Math.abs(dh) > 1 ? 0.35 : 1 - Math.abs(dh) * 0.4);
    u.speed += (want - u.speed) * Math.min(1, dt * (Math.abs(want) < Math.abs(u.speed) ? 3.4 : 1.5));
    u.heading += Math.max(-1, Math.min(1, dh * 1.6)) * 2.9 * dt * Math.min(1, Math.abs(u.speed) / 5 + 0.1) * Math.sign(u.speed || 1);
    p.x += Math.sin(u.heading) * u.speed * dt; p.z += Math.cos(u.heading) * u.speed * dt;
    const n = collide(p, 1.15, true);
    if (n && Math.abs(u.speed) > 2) u.speed *= 0.7;
    if (!stop && u.stunned <= 0 && Math.abs(u.speed) < 1.6 && u.reverse <= 0) { if ((u.stuck += dt) > 1) { u.reverse = 1; u.stuck = 0; } } else u.stuck = 0;
    if (stop && Math.abs(u.speed) < 2.5) {
      const s = Math.sin(u.heading), c = Math.cos(u.heading);
      for (let k = 0; k < u.crew; k++) makeCop(_a.set(p.x + c * (k ? -1.9 : 1.9), 0, p.z - s * (k ? -1.9 : 1.9)), u.heading, u);
      u.crew = 0; u.mode = 'parked'; u.wait = 0;
      sound.thud(0.25, p);
    }
    settle(u, dt, i, -dh);
  }
  // on the ground, turned, and without going through anything
  function settle(u, dt, i, lean = 0) {
    const p = u.mesh.position;
    if (u.mode === 'parked') { u.speed *= Math.exp(-6 * dt); p.x += Math.sin(u.heading) * u.speed * dt; p.z += Math.cos(u.heading) * u.speed * dt; }
    for (const o of units) {
      if (o === u || o.mode === 'wreck') continue;
      const h = overlap(u.mesh, o.mesh);
      if (h) { p.x -= h.x * h.depth * 0.5; p.z -= h.z * h.depth * 0.5; u.speed *= 0.9; }
    }
    for (const c of getCity().cars) {
      if (c.driven || c.wrecked) continue;
      const h = overlap(u.mesh, c.mesh);
      if (h) { c.mesh.position.x += h.x * h.depth; c.mesh.position.z += h.z * h.depth; c.stunned = Math.max(c.stunned || 0, 1); if (Math.abs(u.speed) > 9) sound.crash(0.3, p); u.speed *= 0.85; }
    }
    p.y = carY(p.x, p.z) + (T.hover ? Math.sin(t * 3 + i) * 0.1 : 0);
    u.mesh.rotation.set(0, u.heading, T.hover ? lean * 0.3 : lean * Math.min(1, Math.abs(u.speed) / 20) * 0.06);
    u.mesh.userData.tick?.(Math.abs(u.speed) * dt, dt);
  }
  // empty by the kerb: whoever got out of it comes back if you drive away
  function parked(u, target, dist, dt) {
    const mine = cops.filter((c) => c.unit === u && c.state === 'run');
    const away = target.inCar && target.speed > 5 || dist > 38;
    for (const c of mine) c.mode = away ? 'back' : c.mode === 'back' ? 'hunt' : c.mode;
    if (u.crew > 0 && (!mine.length || (u.wait += dt) > 2.5)) { u.mode = 'chase'; u.nav = null; u.wait = 0; for (const c of mine) c.unit = null; }
    if (!mine.length && !u.crew && dist > 60) u.mode = 'leaving'; // nobody is left to drive it
  }
  function leave(u, dt, dist) {
    if (!u.crew && !cops.some((c) => c.unit === u)) u.crew = dist > 45 ? 1 : 0; // someone comes for it when you are not looking
    if (!u.crew) { settle(u, dt, 0); if (dist > 45) { store(u.mesh); return true; } return false; }
    scene.remove(u.mesh);
    const c = getCity();
    if (c.cars.filter((x) => x.police).length < BEAT + 1) { c.releaseCar(c.addCar(u.mesh, { police: true, crew: 2, hp: u.hp, maxHp: 200 })); return true; }
    if (dist < 60) { scene.add(u.mesh); u.speed = Math.min(12, u.speed + 8 * dt); const p = u.mesh.position, ox = p.x, oz = p.z; p.x += Math.sin(u.heading) * u.speed * dt; p.z += Math.cos(u.heading) * u.speed * dt; if (collide(p, 1.15, true)) { p.x = ox; p.z = oz; u.heading += dt * 2; } settle(u, dt, 0); if (u.life > 40) store(u.mesh); return u.life > 40; }
    store(u.mesh);
    return true;
  }
  function wreck(u, dt) {
    const p = u.mesh.position;
    u.wt += dt;
    if (u.wv) {
      u.wv.y -= G * dt; p.addScaledVector(u.wv, dt);
      u.mesh.rotation.x += u.ws.x * dt; u.mesh.rotation.z += u.ws.z * dt;
      if (p.y < carY(p.x, p.z) && u.wv.y < 0) { p.y = carY(p.x, p.z); u.wv = null; u.mesh.rotation.x = 0; u.mesh.rotation.z = r() < 0.4 ? Math.PI : 0; if (u.mesh.rotation.z) p.y += 1.4; sound.crash(0.5, p); }
    }
    if (r() < dt * 7) smoke(_a.copy(p).setY(p.y + 1), 0.5, 1);
    return u.wt > 12;
  }

  // an officer: gets a clear shot at a sensible distance. Returns true when he is no longer needed
  function walk(c, target, d, sees, dt) {
    const { person, pos } = c, pr = person.root, stars = wanted.stars;
    c.stagger = Math.max(0, c.stagger - dt);
    c.far = sees ? 0 : c.far + dt;
    if (c.mode === 'leave' || (!stars && c.mode !== 'back')) {
      // it is over: he puts the gun away, walks off and is gone once you are far or not looking
      c.timer += dt;
      if (c.timer > 7 || d > 45) return true;
    }
    if (d > 85 || (c.far > 14 && d > 40)) return true;
    // there is no patrol to go back to: it left without him, or it is burning
    if (c.mode === 'back' && (!c.unit || c.unit.mode === 'wreck' || !units.includes(c.unit))) { c.unit = null; c.mode = 'hunt'; }
    let gx = 0, gz = 0, run = true, face = null;
    if (c.stagger > 0) run = false;
    else if (c.mode === 'back' && c.unit) {
      const u = c.unit.mesh.position;
      gx = u.x - pos.x; gz = u.z - pos.z;
      if (Math.hypot(gx, gz) < 2.9) { c.unit.crew++; return true; }
    } else if (c.mode === 'leave' || !stars) { gx = pos.x - target.pos.x; gz = pos.z - target.pos.z; run = false; } else {
      const to = sees ? target.pos : known, D = c.rifle ? 14 : 9;
      gx = to.x - pos.x; gz = to.z - pos.z;
      if (sees) {
        face = Math.atan2(gx, gz);
        c.sideT -= dt;
        if (c.sideT <= 0) { c.sideT = 0.8 + r() * 1.8; c.side = r() < 0.3 ? 0 : c.side ? -c.side : r() < 0.5 ? -1 : 1; }
        if (d < D - 3) { gx = -gx; gz = -gz; } else if (d < D + 4) { const x = gx; gx = gz * c.side; gz = -x * c.side; run = false; }
      } else if (Math.hypot(gx, gz) < 3) { const a = t * 0.3 + c.timer; gx = Math.sin(a); gz = Math.cos(a); run = false; }
    }
    // a wall in the way: a few steps to one side
    if (c.dodge > 0) { c.dodge -= dt; const x = gx; gx = gz * c.side || gz; gz = -x * (c.side || 1); }
    const L = Math.hypot(gx, gz), v = c.stagger > 0 || L < 0.01 ? 0 : (run ? 6.4 + stars * 0.3 : 2.6);
    const ox = pos.x, oz = pos.z;
    if (v) { pos.x += (gx / L) * v * dt; pos.z += (gz / L) * v * dt; }
    for (const o of cops) if (o !== c && o.state === 'run') { const x = pos.x - o.pos.x, z = pos.z - o.pos.z, k = Math.hypot(x, z); if (k < 1.5 && k > 0.01) { pos.x += (x / k) * (1.5 - k) * 0.5; pos.z += (z / k) * (1.5 - k) * 0.5; } }
    if (!target.inCar) { const x = pos.x - target.pos.x, z = pos.z - target.pos.z, k = Math.hypot(x, z); if (k < 1.6 && k > 0.01) { pos.x += (x / k) * (1.6 - k); pos.z += (z / k) * (1.6 - k); } } else if (target.mesh) pushOut(pos, 0.4, target.mesh);
    for (const u of units) if (u.mode !== 'wreck') pushOut(pos, 0.4, u.mesh);
    collide(pos, 0.4);
    pos.y = groundY(pos.x, pos.z);
    if (v > 3 && Math.hypot(pos.x - ox, pos.z - oz) < v * dt * 0.35) { if ((c.stuck += dt) > 0.35) { c.dodge = 0.9; c.side = r() < 0.5 ? -1 : 1; c.stuck = 0; } } else c.stuck = 0;

    const go = v ? Math.atan2(gx, gz) : pr.rotation.y;
    pr.rotation.y += wrap((face ?? go) - pr.rotation.y) * Math.min(1, dt * 10);
    person.moveYaw = face != null && v ? go : null;
    person.aiming = face != null; person.aimPitch = 0;
    person.lookTarget = face != null ? target.pos : null;
    person.setPose(v ? (run ? 'run' : 'walk') : 'stand');
    person.update(dt, t);
    // he needs a moment to aim; with a rifle he shoots in bursts of three
    if (!sees || c.stagger > 0 || c.mode === 'back' || !stars || d > (c.rifle ? 42 : 28)) c.fireCd = Math.max(c.fireCd, 0.55);
    else if ((c.fireCd -= dt) <= 0) {
      if (c.shots <= 0) c.shots = c.rifle ? 3 : 1;
      c.shots--;
      c.fireCd = c.shots > 0 ? 0.11 : (c.rifle ? 1.5 : 1.05) - stars * 0.06 + r() * 0.6;
      if (c.rifle) person.recoil(0.6); else person.shoot?.();
      fire(_c.set(pos.x, pos.y + 1.6, pos.z), { dmg: c.rifle ? 6 : 8, spread: Math.max(0.03, 0.075 - stars * 0.007), kind: 'cop' });
    }
    return false;
  }
  function tumble(c, dt) {
    c.timer += dt;
    const pr = c.person.root;
    if (c.parts) {
      for (const pt of c.parts) {
        pt.v.y -= G * dt; pt.o.position.addScaledVector(pt.v, dt);
        pt.o.rotation.x += pt.s.x * dt; pt.o.rotation.z += pt.s.z * dt;
        if (pt.o.position.y < 0.3) { pt.o.position.y = 0.3; pt.v.multiplyScalar(0.3); pt.s.multiplyScalar(0.4); }
      }
      return c.timer > 2.2;
    }
    c.vel.y -= G * dt; pr.position.addScaledVector(c.vel, dt);
    const y = groundY(pr.position.x, pr.position.z);
    if (pr.position.y < y) { pr.position.y = y; c.vel.multiplyScalar(0.3); c.vel.y = 0; c.spin.set(0, 0, 0); pr.rotation.x = pr.rotation.z = 0; }
    pr.rotation.x += c.spin.x * dt; pr.rotation.z += c.spin.z * dt;
    c.person.update(dt, t);
    return c.timer > 5;
  }

  // ---------- what you do to them ----------
  function hurtCop(c, dmg, vel, { head = false } = {}) {
    if (c.state !== 'run') return false;
    c.hp -= dmg;
    addHeat(12);
    if (c.hp > 0) { c.stagger = 0.35; c.person.hit?.(); return false; }
    c.state = 'fly'; c.timer = 0;
    c.vel.copy(vel); c.spin.set(vel.y > 7 ? (r() - 0.5) * 12 : 0, 0, vel.y > 7 ? (r() - 0.5) * 12 : 0);
    c.person.die?.();
    burst(c.pos, 10);
    addScore(head ? 400 : 250, c.pos, head ? say('HEADSHOT') : say('OFFICER'));
    addHeat(60);
    if (r() < 0.6) onDrop(c.pos, c.rifle ? 'ak' : r() < 0.3 ? 'armour' : 'ak');
    return true;
  }
  function damageUnit(u, dmg, dir) {
    if (u.mode === 'wreck') return false;
    u.hp -= dmg; addHeat(4);
    if (u.hp > 0) return false;
    u.mode = 'wreck'; u.wt = 0;
    u.mesh.userData.police.lights(false, 0); char(u.mesh);
    u.wv = new THREE.Vector3((dir?.x || 0) * 5 + (r() - 0.5) * 3, 9 + r() * 4, (dir?.z || 0) * 5 + (r() - 0.5) * 3);
    u.ws = new THREE.Vector3((r() - 0.5) * 6, 0, (r() - 0.5) * 6);
    addScore(400, u.mesh.position, say('PATROL DESTROYED'));
    addHeat(110);
    explode(u.mesh.position.clone(), 5, 0.8);
    return true;
  }
  // your vehicle against theirs and against whoever is on foot. `vel` is yours, and it changes with the crash
  function runOver(mesh, vel, speed) {
    if (speed > 3.5) for (const c of cops) {
      if (c.state === 'run' && pushOut(_a.copy(c.pos), 0.35, mesh)) { sound.thud(0.5, c.pos); hurtCop(c, speed * 14, _b.copy(vel).multiplyScalar(0.8).setY(5 + speed * 0.3).clone()); }
    }
    let crash = 0;
    for (const u of units) {
      if (u.mode === 'wreck') continue;
      const h = overlap(mesh, u.mesh);
      if (!h) continue;
      u.mesh.position.x += h.x * h.depth * 0.6; u.mesh.position.z += h.z * h.depth * 0.6;
      mesh.position.x -= h.x * h.depth * 0.4; mesh.position.z -= h.z * h.depth * 0.4;
      const rel = (vel.x - Math.sin(u.heading) * u.speed) * h.x + (vel.z - Math.cos(u.heading) * u.speed) * h.z;
      if (rel <= 0) continue;
      vel.x -= h.x * rel * 0.55; vel.z -= h.z * rel * 0.55;
      u.speed *= 0.4;
      if (rel > 5 && !(u.hitAt > t - 0.6)) {
        u.hitAt = t; u.stunned = Math.min(1.6, rel * 0.08); u.heading += (r() - 0.5) * 0.7;
        crash = Math.max(crash, rel);
        sound.crash(Math.min(0.7, rel / 28), u.mesh.position);
        if (rel > 9) addScore(80, u.mesh.position, say('PATROL'));
        damageUnit(u, rel * 3, _b.copy(vel).normalize().clone());
      }
    }
    return crash;
  }
  function slash(origin, dir, range, arc, cut) {
    let n = 0;
    for (const c of cops) {
      if (c.state !== 'run') continue;
      const dx = c.pos.x - origin.x, dz = c.pos.z - origin.z, d = Math.hypot(dx, dz);
      if (d > range || d < 0.01 || (dx * dir.x + dz * dir.z) / d < arc) continue;
      c.state = 'cut'; c.timer = 0; c.parts = cut(c.person, dir);
      addScore(300, c.pos, say('OFFICER')); addHeat(90); n++;
    }
    return n;
  }

  function dispose() {
    for (const u of units) scene.remove(u.mesh);
    for (const c of cops) removeCop(c);
    units.length = 0; cops.length = 0;
    heli?.dispose(); heli = null;
    const city = getCity();
    for (const c of city.cars.filter((x) => x.police)) city.removeCar(c);
    for (const l of glows) scene.remove(l);
    if (siren) { siren.o.stop(); siren.o.disconnect(); siren.g.disconnect(); siren = null; }
    wanted.clear();
  }

  for (let i = 0; i < BEAT; i++) addBeat();
  return {
    addHeat, quietly, update, runOver, slash, dispose, clear, damageUnit, hurtCop, take, throwOut, store,
    get stars() { return wanted.stars; }, get units() { return units; }, get cops() { return cops; },
    get heli() { return heli && !heli.gone && !heli.falling ? heli : null; },
    get known() { return knownSet ? known : null; },
  };
}
