// Wasteland gangs (play mode of the "wasteland" style; they do not exist in the other styles).
// Three rival gangs fight each other non-stop: cars that ram and shoot from the truck bed,
// soldiers on foot with a gun or a sword… and they hunt you when you come close, shoot them or kill their people.
// Each gang keeps its own "hostility" towards you (0-100). When someone is shot down, loot may drop
// (health, plating for the vehicle or turbo). The population is kept around the player: they appear
// out of sight and disappear far away. Same style as police.js: everything through callbacks.
import * as THREE from 'three';
import { createPerson } from '../person.js';
import { say } from '../i18n.js';

// the three gangs (names made up for the game)
export const GANGS = [
  { id: 'rust', name: say('Rust'), color: 0xff6a1a, css: '#ff6a1a', models: ['m-punk', 'f-punk'], sword: 0.35, speed: 1.0, glasses: 'sun', style: 0.7 },
  { id: 'bone', name: say('Bone'), color: 0xe9e1c8, css: '#e9e1c8', models: ['m-adventurer', 'f-adventurer'], sword: 0.6, speed: 0.95, glasses: 'none', style: 0.45 },
  { id: 'volt', name: say('Volt'), color: 0x3ab8ff, css: '#3ab8ff', models: ['m-worker', 'f-worker'], sword: 0.2, speed: 1.12, glasses: 'glasses', style: 0.3 },
];

const CARS_WANT = 12, MEN_WANT = 18; // population around the player
const SPAWN_MIN = 58, SPAWN_MAX = 90, DESPAWN_CAR = 150, DESPAWN_MAN = 125;
const SIGHT = 62; // at this distance they see a rival
const HOSTILE = 30; // from this hostility on, a gang goes after you
const G = 24;
const TRACERS = 64, LOOT_MAX = 16;
const LOOT = {
  health: { color: 0x22e07a, label: say('HEALTH') },
  armour: { color: 0xffb020, label: say('ARMOUR') },
  turbo: { color: 0x22d3ee, label: 'TURBO' },
};

// shared geometries
const poleGeo = new THREE.CylinderGeometry(0.035, 0.035, 2.2, 5);
const flagGeo = new THREE.PlaneGeometry(1.25, 0.8);
const tracerGeo = new THREE.BoxGeometry(0.06, 0.06, 2.4);
const crateGeo = new THREE.BoxGeometry(0.75, 0.55, 0.75);
const crossGeo = new THREE.BoxGeometry(0.5, 0.14, 0.14);
const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3029, roughness: 0.8, metalness: 0.3 });

// temporaries (no memory allocation in the per-frame loops)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Vector3();

export function createRaiders({
  scene, T, r, getCity, getWorld, collide, getTarget, getTraffic, sfx, burst, sparks, floatText, addScore,
  explode, smoke, carY, footY, blocked, rayWalls, hitPlayer, onLoot, runOverPeds,
  gates = null, // gates of a walled enclosure ({ x, z, heading } facing out): the Wasteland fort
}) {
  const cars = [], men = [], bodies = [], loot = [];
  const host = GANGS.map(() => 12 + r() * 22); // hostility of each gang towards you
  const near = GANGS.map(() => Infinity); // member of each gang nearest to you
  const stats = { npcKills: 0, playerKills: 0, carsBlown: 0, lootTaken: 0, hitsOnPlayer: 0, spawnedCars: 0, spawnedMen: 0, kills: GANGS.map(() => GANGS.map(() => 0)), byPlayer: GANGS.map(() => 0) };
  const danger = []; // latest places with a shoot-out (civilians flee from there)
  let t = 0, carCd = 0, squadCd = 0, feedCd = 0, shotSnd = 0, grace = 8, uid = 0; // grace: a few seconds without going after you when you arrive
  let credit = 'player'; // who gets credit for what the next explosion does
  let npcBlast = false;

  const gmat = GANGS.map((g) => ({
    flag: new THREE.MeshStandardMaterial({ color: g.color, roughness: 0.7, side: THREE.DoubleSide, emissive: g.color, emissiveIntensity: 0.15 }),
    tracer: new THREE.MeshBasicMaterial({ color: new THREE.Color(g.color).lerp(new THREE.Color(0xffe2a0), 0.35).multiplyScalar(3), toneMapped: false }),
  }));
  const lootMat = Object.fromEntries(Object.entries(LOOT).map(([k, v]) => [k, {
    crate: new THREE.MeshStandardMaterial({ color: 0x4a3b2a, roughness: 0.9 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(v.color).multiplyScalar(2.5), toneMapped: false }),
  }]));

  const vy = (x, z) => (carY ? carY(x, z) : (T.vehicleY ?? 0.3));
  const fy = (x, z) => (footY ? footY(x, z) : 0.26);
  const city = () => getCity();
  function inGrid(x, z) { const c = city(); return Math.abs(x) < c.sw / 2 && Math.abs(z) < c.sd / 2; }

  // ---------- tracers (fixed pool) ----------
  const tracers = [];
  for (let i = 0; i < TRACERS; i++) {
    const m = new THREE.Mesh(tracerGeo, gmat[0].tracer);
    m.visible = false; m.frustumCulled = false;
    scene.add(m);
    tracers.push({ m, dir: new THREE.Vector3(), left: 0, life: 0 });
  }
  let tracerI = 0;
  function tracer(from, dir, len, g) {
    const tr = tracers[tracerI]; tracerI = (tracerI + 1) % TRACERS;
    tr.m.material = gmat[g].tracer;
    tr.m.position.copy(from).addScaledVector(dir, 1.2);
    _q.copy(tr.m.position).add(dir);
    tr.m.lookAt(_q);
    tr.m.visible = true;
    tr.dir.copy(dir); tr.left = Math.max(0, len - 1.2); tr.life = 0.6;
  }

  // ---------- gang people (with a pool per gang and weapon) ----------
  const pool = GANGS.map(() => ({ gun: [], sword: [] }));
  function getPerson(g, weapon) {
    const p = pool[g][weapon].pop();
    if (p) { p.restore?.(); p.root.rotation.set(0, 0, 0); p.root.scale.setScalar(1.2); p.root.visible = true; p.lookTarget = null; return p; }
    const G0 = GANGS[g];
    const person = createPerson(`gang-${G0.id}-${uid++}`, 'claude', {
      look: { model: G0.models[Math.floor(r() * G0.models.length)], tint: G0.css, glasses: r() < 0.6 ? G0.glasses : 'none', bag: r() < 0.25 },
      logo: false,
    });
    person.hold?.(weapon);
    person.root.scale.setScalar(1.2);
    person.walkSpeed = 1.6;
    return person;
  }
  function releasePerson(g, weapon, person) {
    person.root.parent?.remove(person.root);
    person.lookTarget = null;
    if (pool[g][weapon].length < 10) pool[g][weapon].push(person);
  }

  // ---------- spawn points: out of sight, on dry land and, if possible, on a street ----------
  function spawnPoint(center, minR, maxR, out) {
    const c = city(), world = getWorld?.();
    for (let k = 0; k < 18; k++) {
      const a = r() * Math.PI * 2, d = minR + r() * (maxR - minR);
      let x = center.x + Math.cos(a) * d, z = center.z + Math.sin(a) * d;
      if (inGrid(x, z)) {
        // inside the city: on the nearest street
        let bx = 0, bdx = Infinity, bz = 0, bdz = Infinity;
        for (let i = 0; i <= c.n; i++) { const dd = Math.abs(c.roadX(i) - x); if (dd < bdx) { bdx = dd; bx = c.roadX(i); } }
        for (let j = 0; j <= c.m; j++) { const dd = Math.abs(c.roadZ(j) - z); if (dd < bdz) { bdz = dd; bz = c.roadZ(j); } }
        if (bdx < bdz) x = bx; else z = bz;
      } else {
        if (!world) continue; // without an outside world there is nothing out of the city
        if (blocked?.(x, z)) continue;
        const nr = world.nearestRoad?.(x, z);
        if (nr && nr.dist < 22 && !blocked?.(nr.x, nr.z)) { x = nr.x; z = nr.z; }
      }
      if (Math.hypot(x - center.x, z - center.z) < minR * 0.8) continue;
      out.set(x, 0, z);
      collide(out, 1.6, true);
      if (blocked?.(out.x, out.z)) continue;
      return true;
    }
    return false;
  }

  // ---------- gang vehicles: the one of the style + flag, stripe and gunner in the bed ----------
  function makeCar(g) {
    const mesh = T.vehicle(r);
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const box = new THREE.Box3().setFromObject(mesh);
    const top = box.max.y - mesh.position.y;
    const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
    // pole with a flag at the back
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(sx * 0.36, top + 0.9, -sz * 0.42);
    mesh.add(pole);
    const flag = new THREE.Mesh(flagGeo, gmat[g].flag);
    flag.position.set(0, 0.62, -0.63);
    flag.rotation.y = Math.PI / 2;
    pole.add(flag);
    // gunner standing in the bed (if the vehicle does not already carry a rider)
    let gunner = null;
    if (!mesh.userData.seat) {
      gunner = getPerson(g, 'gun');
      gunner.root.scale.setScalar(0.9);
      gunner.root.position.set(0, Math.max(0.3, top - 0.75), -sz * 0.16);
      gunner.setPose('stand');
      mesh.add(gunner.root);
    }
    return {
      kind: 'car', g, mesh, pos: mesh.position, heading: 0, speed: 0, hp: 130, wreck: false, wt: 0, wv: null, ws: null,
      target: null, retarget: r() * 0.5, fireCd: 1 + r(), burstLeft: 0, stuck: 0, reverse: 0, stunned: 0, nav: null, life: 0,
      gunner, flag, style: r() < GANGS[g].style ? 'ram' : 'orbit', orbitSide: r() < 0.5 ? 1 : -1, wander: new THREE.Vector3(), wanderT: 0,
      hitAt: -9, hitMeCd: 0, top, id: uid++,
    };
  }
  function spawnCar(center, g) {
    // if you are inside the enclosure, they sometimes come in through one of its gates
    let viaGate = false;
    if (gates?.length && inGrid(center.x, center.z) && r() < 0.5) {
      const gt = gates[Math.floor(r() * gates.length)];
      if (Math.hypot(gt.x - center.x, gt.z - center.z) > 30) { _a.set(gt.x + Math.sin(gt.heading) * 14, 0, gt.z + Math.cos(gt.heading) * 14); viaGate = !blocked?.(_a.x, _a.z); }
    }
    if (!viaGate && !spawnPoint(center, SPAWN_MIN, SPAWN_MAX, _a)) return false;
    const u = makeCar(g);
    u.pos.set(_a.x, vy(_a.x, _a.z), _a.z);
    u.heading = Math.atan2(center.x - _a.x, center.z - _a.z) + (r() - 0.5) * 0.8;
    u.mesh.rotation.y = u.heading;
    u.wander.copy(center);
    scene.add(u.mesh);
    cars.push(u);
    stats.spawnedCars++;
    return true;
  }
  function removeCar(i) {
    const u = cars[i];
    if (u.gunner && u.gunner.root.parent === u.mesh) releasePerson(u.g, 'gun', u.gunner);
    scene.remove(u.mesh);
    cars.splice(i, 1);
  }

  // ---------- soldiers on foot (in squads) ----------
  function spawnSquad(center, g) {
    if (!spawnPoint(center, SPAWN_MIN * 0.8, SPAWN_MAX * 0.85, _b)) return false;
    const n = 3 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const weapon = r() < GANGS[g].sword ? 'sword' : 'gun';
      const person = getPerson(g, weapon);
      const pr = person.root;
      pr.position.set(_b.x + (r() - 0.5) * 4, 0, _b.z + (r() - 0.5) * 4);
      collide(pr.position, 0.45);
      pr.position.y = fy(pr.position.x, pr.position.z);
      pr.rotation.y = Math.atan2(center.x - pr.position.x, center.z - pr.position.z);
      person.setPose('walk');
      scene.add(pr);
      men.push({
        kind: 'man', g, person, pos: pr.position, vel: new THREE.Vector3(), spin: new THREE.Vector3(), state: 'run',
        hp: weapon === 'sword' ? 55 : 40, weapon, target: null, retarget: r() * 0.6, fireCd: 0.6 + r() * 1.2,
        strafe: r() < 0.5 ? 1 : -1, strafeT: 1 + r() * 2, timer: 0, life: 0, home: new THREE.Vector3(_b.x, 0, _b.z), id: uid++,
      });
      stats.spawnedMen++;
    }
    return true;
  }
  function removeMan(i) {
    const m = men[i];
    if (m.parts) { for (const pt of m.parts) pt.o.parent?.remove(pt.o); m.parts = null; }
    m.person.restore?.();
    releasePerson(m.g, m.weapon, m.person);
    men.splice(i, 1);
  }

  // ---------- loot ----------
  function dropLoot(pos, chance) {
    if (r() > chance || loot.length >= LOOT_MAX) return;
    const x = r();
    const kind = x < 0.5 ? 'health' : x < 0.8 ? 'armour' : 'turbo';
    const grp = new THREE.Group();
    const crate = new THREE.Mesh(crateGeo, lootMat[kind].crate);
    const c1 = new THREE.Mesh(crossGeo, lootMat[kind].glow), c2 = new THREE.Mesh(crossGeo, lootMat[kind].glow);
    c1.position.y = c2.position.y = 0.3; c2.rotation.y = Math.PI / 2;
    const c3 = new THREE.Mesh(crossGeo, lootMat[kind].glow); c3.rotation.z = Math.PI / 2; c3.position.y = 0.3; c3.scale.set(0.6, 1, 1);
    grp.add(crate, c1, c2);
    if (kind === 'health') grp.add(c3);
    grp.position.set(pos.x, fy(pos.x, pos.z) + 0.5, pos.z);
    scene.add(grp);
    loot.push({ grp, kind, t: 0, base: grp.position.y });
  }

  // ---------- deaths and damage ----------
  function gangName(g) { return GANGS[g].name; }
  function feed(victimG, killer, pos) {
    if (!killer || killer === 'player' || killer.g === victimG) return;
    stats.npcKills++;
    stats.kills[killer.g][victimG]++;
    const tp = getTarget().pos;
    if (feedCd <= 0 && Math.hypot(pos.x - tp.x, pos.z - tp.z) < 55) {
      feedCd = 1.6;
      floatText(pos, `<small>${say('{a} takes down {b}', { a: `<b style="color:${GANGS[killer.g].css}">${gangName(killer.g)}</b>`, b: `<b style="color:${GANGS[victimG].css}">${gangName(victimG)}</b>` })}</small>`, 'gangfeed');
    }
  }
  function byPlayer(g, amount, pos, pts, label) {
    host[g] = Math.min(100, host[g] + amount);
    // that gang's rivals like you a little more
    for (let k = 0; k < GANGS.length; k++) if (k !== g) host[k] = Math.max(0, host[k] - amount * 0.15);
    if (pts) addScore(pts, pos, label);
  }
  function noteDanger(p) {
    if (danger.length > 10) danger.shift();
    danger.push({ x: p.x, z: p.z, t });
  }

  function killMan(m, killer, dir, cut) {
    if (m.state !== 'run') return;
    m.timer = 0;
    if (cut) { m.state = 'cut'; m.parts = cut(m.person, dir); }
    else {
      m.state = 'fly';
      m.vel.set(dir.x * 8, 0, dir.z * 8).setY(6 + r() * 4);
      m.spin.set((r() - 0.5) * 12, 0, (r() - 0.5) * 12);
      m.person.die?.();
    }
    noteDanger(m.pos);
    if (killer === 'player') {
      stats.playerKills++; stats.byPlayer[m.g]++;
      byPlayer(m.g, 40, m.pos, 220, gangName(m.g).toUpperCase());
      burst(m.pos, 12);
      dropLoot(m.pos, 0.55);
    } else {
      feed(m.g, killer, m.pos);
      dropLoot(m.pos, 0.15);
    }
  }
  function hurtMan(m, dmg, killer, dir) {
    if (m.state !== 'run') return;
    m.hp -= dmg;
    if (m.hp <= 0) { killMan(m, killer, dir); return; }
    m.person.hit?.();
    // whoever wounded it becomes its target
    if (killer && killer !== 'player' && killer.g !== m.g) m.target = killer;
  }
  // the player shoots a soldier: a sure kill
  function hitMan(m, dir) { killMan(m, 'player', dir); }

  function damageCar(u, dmg, dir, killer = 'player') {
    if (u.wreck) return;
    u.hp -= dmg;
    u.stunned = Math.max(u.stunned, 0.12);
    if (killer === 'player') host[u.g] = Math.min(100, host[u.g] + 1.5);
    else if (killer && killer.g !== u.g && !u.wreck && r() < 0.3) u.target = killer;
    if (u.hp > 0) return;
    // blows up: flies off in flames, the gunner is thrown out
    u.wreck = true; u.wt = 0;
    u.wv = new THREE.Vector3((dir?.x || 0) * 5 + (r() - 0.5) * 3, 10 + r() * 4, (dir?.z || 0) * 5 + (r() - 0.5) * 3);
    u.ws = new THREE.Vector3((r() - 0.5) * 6, 0, (r() - 0.5) * 6);
    u.flag.visible = false;
    if (u.gunner) {
      const gp = u.gunner;
      gp.root.getWorldPosition(_a);
      u.mesh.remove(gp.root);
      gp.root.position.copy(_a); gp.root.scale.setScalar(1.2);
      scene.add(gp.root);
      gp.die?.();
      bodies.push({ person: gp, g: u.g, vel: new THREE.Vector3((r() - 0.5) * 10, 11 + r() * 4, (r() - 0.5) * 10), spin: new THREE.Vector3((r() - 0.5) * 10, 0, (r() - 0.5) * 10), t: 0 });
      u.gunner = null;
    }
    stats.carsBlown++;
    noteDanger(u.pos);
    if (killer === 'player') { stats.byPlayer[u.g]++; byPlayer(u.g, 45, u.pos, 450, say('{gang} RIDE', { gang: gangName(u.g).toUpperCase() })); dropLoot(u.pos, 1); }
    else { feed(u.g, killer, u.pos); dropLoot(u.pos, 0.35); }
    // the explosion: whatever it catches is also credited to whoever caused it
    const prev = credit, prevNpc = npcBlast;
    credit = killer; npcBlast = killer !== 'player';
    explode?.(u.pos.clone(), 5.5, 0.85);
    credit = prev; npcBlast = prevNpc;
  }

  // ---------- a bandit's shot ----------
  function fire(shooter, from, target, g) {
    // target: a rival actor or 'player'
    const tg = getTarget();
    let tx, ty, tz;
    if (target === 'player') { const p = tg.inCar ? tg.carPos : tg.pos; tx = p.x; ty = p.y + 1.1; tz = p.z; }
    else { tx = target.pos.x; ty = target.pos.y + (target.kind === 'car' ? 0.9 : 1.1); tz = target.pos.z; }
    _d.set(tx - from.x, ty - from.y, tz - from.z);
    let L = _d.length();
    if (L < 0.01) return;
    _d.divideScalar(L);
    // inside the city, the towers stop bullets
    const wall = rayWalls ? rayWalls(from, _d, L) : L;
    let hit = wall >= L - 0.5;
    const moving = shooter.kind === 'car' ? 0.12 : 0;
    if (target === 'player') {
      const p = 0.2 + Math.max(0, 0.14 - L * 0.004) - moving + Math.min(0.12, host[g] / 800);
      hit = hit && r() < p;
    } else if (target.kind === 'car') hit = hit && r() < 0.55 - moving;
    else hit = hit && r() < 0.3 - moving * 0.6;
    if (!hit) { _d.x += (r() - 0.5) * 0.14; _d.z += (r() - 0.5) * 0.14; _d.normalize(); }
    tracer(from, _d, Math.min(L + (hit ? 0 : 8), wall), g);
    // sound (limited: otherwise it saturates)
    const dist = Math.hypot(from.x - tg.pos.x, from.z - tg.pos.z);
    if (dist < 50 && shotSnd <= 0) { shotSnd = 0.07; sfx.noise(0.06, 0.13 * (1 - dist / 55), 1700 + r() * 900); }
    if (r() < 0.15) noteDanger(from);
    if (!hit) return;
    if (target === 'player') {
      stats.hitsOnPlayer++;
      hitPlayer(shooter.kind === 'car' ? 5 : 6, 4, g);
    } else if (target.kind === 'car') damageCar(target, shooter.kind === 'car' ? 7 : 5, _d, shooter);
    else hurtMan(target, 20 + r() * 8, shooter, _d);
  }

  // ---------- choosing a target ----------
  function pickTarget(a, tg, dead) {
    let best = null, bc = Infinity;
    const ax = a.pos.x, az = a.pos.z;
    const sword = a.kind === 'man' && a.weapon === 'sword';
    if (!sword) for (const c of cars) {
      if (c.wreck || c.g === a.g) continue;
      const d = Math.hypot(c.pos.x - ax, c.pos.z - az);
      const cost = a.kind === 'car' ? d * 0.8 : d * 1.15;
      if (d < SIGHT && cost < bc) { bc = cost; best = c; }
    }
    for (const m of men) {
      if (m.state !== 'run' || m.g === a.g) continue;
      const d = Math.hypot(m.pos.x - ax, m.pos.z - az);
      const cost = a.kind === 'car' ? d * 1.1 : d;
      if (d < SIGHT && cost < bc) { bc = cost; best = m; }
    }
    if (!dead && grace <= 0 && !(sword && tg.inCar)) {
      const p = tg.inCar ? tg.carPos : tg.pos;
      const d = Math.hypot(p.x - ax, p.z - az);
      const h = host[a.g];
      if (d < SIGHT + 8 && (h >= HOSTILE || d < 9)) {
        const cost = d * (1.4 - h * 0.011); // the more they hate you, the more they prefer you
        if (cost < bc) { bc = cost; best = 'player'; }
      }
    }
    return best;
  }
  function targetPos(a, tg) {
    if (a.target === 'player') return tg.inCar ? tg.carPos : tg.pos;
    return a.target.pos;
  }
  function targetAlive(a, tg, dead) {
    const x = a.target;
    if (!x) return false;
    if (x === 'player') return !dead && grace <= 0;
    return x.kind === 'car' ? !x.wreck && cars.includes(x) : x.state === 'run' && men.includes(x);
  }

  // ---------- grid of streets (like the police) ----------
  function nodeX(a) { return city().roadX(a); }
  function nodeZ(b) { return city().roadZ(b); }
  function nearestNode(x, z, out) {
    const c = city();
    let ba = 0, bb = 0, bd = Infinity;
    for (let a = 0; a <= c.n; a++) for (let b = 0; b <= c.m; b++) {
      const d = Math.hypot(c.roadX(a) - x, c.roadZ(b) - z);
      if (d < bd) { bd = d; ba = a; bb = b; }
    }
    out[0] = ba; out[1] = bb;
    return out;
  }
  const _nn = [0, 0];
  function nearestGate(x, z) {
    let best = gates[0], bd = Infinity;
    for (const gt of gates) { const d = Math.hypot(gt.x - x, gt.z - z); if (d < bd) { bd = d; best = gt; } }
    return best;
  }

  // ---------- loop ----------
  function update(dt, { dead = false } = {}) {
    t += dt;
    feedCd -= dt; shotSnd -= dt; grace = Math.max(0, grace - dt);
    const tg = getTarget(); // { pos, inCar, carPos, vel, speed }
    const me = tg.inCar ? tg.carPos : tg.pos;
    const c = city();
    const world = getWorld?.();

    // population: cars and squads, shared out among gangs
    carCd -= dt; squadCd -= dt;
    const aliveCars = cars.reduce((n, u) => n + (u.wreck ? 0 : 1), 0);
    const aliveMen = men.reduce((n, m) => n + (m.state === 'run' ? 1 : 0), 0);
    const wantCars = world ? CARS_WANT : Math.min(CARS_WANT, 4 + c.n + c.m);
    if (aliveCars < wantCars && carCd <= 0) {
      carCd = cars.length < 4 ? 0.25 : 0.9;
      spawnCar(me, leastGang('car'));
    }
    if (aliveMen < MEN_WANT && squadCd <= 0) {
      squadCd = men.length < 6 ? 0.4 : 1.6;
      spawnSquad(me, leastGang('man'));
    }

    for (let k = 0; k < GANGS.length; k++) near[k] = Infinity;

    // --- vehicles ---
    for (let i = cars.length - 1; i >= 0; i--) {
      const u = cars[i];
      u.life += dt;
      const p = u.pos;
      if (u.wreck) {
        u.wt += dt;
        if (u.wv) {
          u.wv.y -= G * dt;
          p.addScaledVector(u.wv, dt);
          u.mesh.rotation.x += u.ws.x * dt; u.mesh.rotation.z += u.ws.z * dt;
          const gy = vy(p.x, p.z);
          if (p.y < gy && u.wv.y < 0) { p.y = gy; u.wv = null; u.mesh.rotation.x = 0; u.mesh.rotation.z = r() < 0.4 ? Math.PI : 0; sfx.noise(0.3, 0.2, 300); }
        }
        if (smoke && r() < dt * 4) smoke(_a.copy(p).setY(p.y + 1), 0.5, 1);
        if (u.wt > 9) removeCar(i);
        continue;
      }
      const dme = Math.hypot(me.x - p.x, me.z - p.z);
      if (dme > DESPAWN_CAR) { removeCar(i); continue; }
      near[u.g] = Math.min(near[u.g], dme);
      u.flag.rotation.y = Math.PI / 2 + Math.sin(t * 9 + u.id) * 0.25; // the flag waves

      // target
      u.retarget -= dt;
      if (!targetAlive(u, tg, dead)) u.target = null;
      if (u.retarget <= 0) { u.retarget = 0.8 + r() * 0.6; u.target = pickTarget(u, tg, dead) || null; }

      let gx, gz, dist = Infinity, ramming = false;
      if (u.target) {
        const tp = targetPos(u, tg);
        dist = Math.hypot(tp.x - p.x, tp.z - p.z);
        gx = tp.x; gz = tp.z;
        // it gets ahead of where the target is going
        if (u.target === 'player') { if (tg.inCar) { gx += tg.vel.x * 0.4; gz += tg.vel.z * 0.4; } }
        else if (u.target.kind === 'car') { gx += Math.sin(u.target.heading) * u.target.speed * 0.35; gz += Math.cos(u.target.heading) * u.target.speed * 0.35; }
        if (u.style === 'orbit' && dist < 22) {
          // it circles around so that the gunner can shoot
          const ang = Math.atan2(p.x - tp.x, p.z - tp.z) + u.orbitSide * 0.9;
          gx = tp.x + Math.sin(ang) * 11; gz = tp.z + Math.cos(ang) * 11;
        } else ramming = dist < 26;
      } else {
        // no enemy in sight: patrols near the player (that is where the action is), by road if there is one
        u.wanderT -= dt;
        if (u.wanderT <= 0 || Math.hypot(u.wander.x - p.x, u.wander.z - p.z) < 6) {
          u.wanderT = 7 + r() * 5;
          const a = r() * Math.PI * 2, d = 12 + r() * 30;
          u.wander.set(me.x + Math.cos(a) * d, 0, me.z + Math.sin(a) * d);
          if (world && !inGrid(u.wander.x, u.wander.z)) {
            const nr = world.nearestRoad?.(u.wander.x, u.wander.z);
            if (nr && nr.dist < 30) u.wander.set(nr.x, 0, nr.z);
          }
        }
        gx = u.wander.x; gz = u.wander.z;
        dist = Math.hypot(gx - p.x, gz - p.z);
      }
      // walled enclosure: to go in or out, it goes through the nearest gate
      if (gates?.length && dist > 8) {
        const meIn = inGrid(p.x, p.z), goalIn = inGrid(gx, gz);
        if (meIn !== goalIn) {
          const gt = nearestGate(meIn ? gx : p.x, meIn ? gz : p.z);
          const ox = gt.x + Math.sin(gt.heading) * 9, oz = gt.z + Math.cos(gt.heading) * 9; // right outside the gate
          if (meIn) { if (Math.hypot(gt.x - p.x, gt.z - p.z) > 4) { gx = gt.x; gz = gt.z; } else { gx = ox; gz = oz; } }
          else if (Math.hypot(ox - p.x, oz - p.z) > 5) { gx = ox; gz = oz; } else { gx = gt.x; gz = gt.z; }
          dist = Math.max(dist, 25);
        }
      }
      // far away and in the city: from crossing to crossing
      if (dist > 24 && inGrid(p.x, p.z) && inGrid(gx, gz)) {
        if (!u.nav) { nearestNode(p.x, p.z, _nn); u.nav = [_nn[0], _nn[1]]; }
        let nx = nodeX(u.nav[0]), nz = nodeZ(u.nav[1]);
        if (Math.hypot(nx - p.x, nz - p.z) < 3.5) {
          nearestNode(gx, gz, _nn);
          const [a, b] = u.nav;
          const a2 = a + Math.sign(_nn[0] - a), b2 = b + Math.sign(_nn[1] - b);
          const d1 = a2 !== a ? Math.hypot(nodeX(a2) - gx, nodeZ(b) - gz) : Infinity;
          const d2 = b2 !== b ? Math.hypot(nodeX(a) - gx, nodeZ(b2) - gz) : Infinity;
          if (d1 < Infinity || d2 < Infinity) { if (d1 <= d2) u.nav[0] = a2; else u.nav[1] = b2; }
          nx = nodeX(u.nav[0]); nz = nodeZ(u.nav[1]);
        }
        gx = nx; gz = nz;
      } else u.nav = null;

      let desired = Math.atan2(gx - p.x, gz - p.z);
      // outside the city: if there is water or void ahead, it looks for a free side
      if (!inGrid(p.x, p.z) && blocked) {
        const look = 6;
        if (blocked(p.x + Math.sin(desired) * look, p.z + Math.cos(desired) * look)) {
          for (const off of [0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) {
            const h = desired + off * (u.id % 2 ? 1 : -1);
            if (!blocked(p.x + Math.sin(h) * look, p.z + Math.cos(h) * look)) { desired = h; break; }
          }
        }
      }
      let dh = Math.atan2(Math.sin(desired - u.heading), Math.cos(desired - u.heading));
      if (u.reverse > 0) { u.reverse -= dt; dh = -dh; }
      if (u.stunned > 0) { u.stunned -= dt; u.speed *= Math.exp(-3 * dt); }
      u.heading += Math.max(-1, Math.min(1, dh)) * 2.9 * dt * Math.min(1, Math.abs(u.speed) / 4 + 0.3);
      const base = (T.vehicleSpeed ?? 9) * 2.5 * GANGS[u.g].speed;
      const top = base * (ramming ? 1.3 : u.target ? 1.1 : 0.75);
      let want = u.reverse > 0 ? -7 : Math.min(top, 6 + dist * 1.2) * (Math.abs(dh) > 1.2 ? 0.45 : 1);
      if (!u.target && dist < 4) want = 3;
      u.speed += (want - u.speed) * Math.min(1, dt * (want < u.speed ? 3 : 1.7));
      if (u.stunned <= 0) {
        const ox = p.x, oz = p.z;
        p.x += Math.sin(u.heading) * u.speed * dt; p.z += Math.cos(u.heading) * u.speed * dt;
        if (blocked?.(p.x, p.z)) { p.x = ox; p.z = oz; u.speed = -Math.abs(u.speed) * 0.3; u.reverse = 0.9; }
      }
      const n = collide(p, 1.5, true);
      if (n && Math.abs(u.speed) > 2) u.speed *= 0.6;
      if (Math.abs(u.speed) < 1.2 && u.reverse <= 0 && u.stunned <= 0) { u.stuck += dt; if (u.stuck > 1.3) { u.reverse = 1.1; u.stuck = 0; u.heading += (r() - 0.5) * 0.8; } } else u.stuck = 0;
      p.y = vy(p.x, p.z) + (T.hover ? Math.sin(t * 3 + u.id) * 0.1 : 0);
      u.mesh.rotation.set(0, u.heading, T.hover ? -dh * 0.3 : -dh * 0.05);
      if (world && !inGrid(p.x, p.z) && !T.hover) {
        const fx = Math.sin(u.heading) * 1.6, fz = Math.cos(u.heading) * 1.6;
        u.mesh.rotation.x = -Math.atan2(world.heightAt(p.x + fx, p.z + fz) - world.heightAt(p.x - fx, p.z - fz), 3.2);
      }
      u.mesh.userData.tick?.(Math.abs(u.speed) * dt, dt);

      // gunner: bursts at the target
      if (u.target && dist < 34) {
        const tp = targetPos(u, tg);
        if (u.gunner) {
          u.gunner.root.rotation.y = Math.atan2(tp.x - p.x, tp.z - p.z) - u.heading;
          if (dme < 70) u.gunner.update(dt, t);
        }
        u.fireCd -= dt;
        if (u.fireCd <= 0) {
          if (u.burstLeft <= 0) u.burstLeft = 3 + Math.floor(r() * 3);
          u.burstLeft--;
          u.fireCd = u.burstLeft > 0 ? 0.11 : 1.1 + r() * 0.9;
          if (u.gunner) { u.gunner.shoot?.(); u.gunner.root.getWorldPosition(_b); _b.y += 1.35; }
          else _b.set(p.x, p.y + u.top + 0.4, p.z);
          fire(u, _b, u.target, u.g);
        }
      } else if (u.gunner && dme < 70) u.gunner.update(dt, t);

      // running over: rivals on foot fly off (its own gang step aside)
      const spd = Math.abs(u.speed);
      if (spd > 4.5) {
        for (const m of men) {
          if (m.state !== 'run') continue;
          const dx = m.pos.x - p.x, dz = m.pos.z - p.z, dd = Math.hypot(dx, dz);
          if (dd > 2) continue;
          if (m.g !== u.g) {
            _d.set(Math.sin(u.heading) * spd * 0.08, 0, Math.cos(u.heading) * spd * 0.08);
            killMan(m, u, _d);
            m.vel.set(Math.sin(u.heading) * spd * 0.8, 8 + spd * 0.3, Math.cos(u.heading) * spd * 0.8);
          } else if (dd > 0.01) { m.pos.x = p.x + (dx / dd) * 2; m.pos.z = p.z + (dz / dd) * 2; }
        }
        runOverPeds?.(p, Math.sin(u.heading) * u.speed, Math.cos(u.heading) * u.speed, spd);
      }
      // against the player
      u.hitMeCd -= dt;
      if (!dead && grace <= 0) { // after respawning or arriving, a few seconds without being run over
        if (!tg.inCar) {
          const dx = tg.pos.x - p.x, dz = tg.pos.z - p.z, dd = Math.hypot(dx, dz);
          if (dd < 2.3 && dd > 0.01) {
            if (spd > 5 && u.hitMeCd <= 0) { u.hitMeCd = 1.4; stats.hitsOnPlayer++; hitPlayer(6 + spd * 0.6, 0, u.g); sfx.noise(0.25, 0.35, 500); }
            tg.pos.x = p.x + (dx / dd) * 2.3; tg.pos.z = p.z + (dz / dd) * 2.3;
            u.speed *= 0.5;
          }
        } else {
          const cp = tg.carPos;
          const dx = cp.x - p.x, dz = cp.z - p.z, dd = Math.hypot(dx, dz);
          if (dd < 2.9 && dd > 0.01) {
            const nx = dx / dd, nz = dz / dd, push = (2.9 - dd) * 0.5;
            cp.x += nx * push; cp.z += nz * push; p.x -= nx * push; p.z -= nz * push;
            const myV = Math.sin(u.heading) * u.speed * nx + Math.cos(u.heading) * u.speed * nz;
            const hisV = tg.vel.x * nx + tg.vel.z * nz;
            const rel = myV - hisV;
            if (rel > 0) { tg.vel.x += nx * rel * 0.7; tg.vel.z += nz * rel * 0.7; u.speed *= 0.4; }
            if (rel > 6 && u.hitMeCd <= 0) { u.hitMeCd = 1; stats.hitsOnPlayer++; hitPlayer(0, rel * 1.1, u.g); damageCar(u, rel * 0.8, null, null); sfx.noise(0.3, 0.4, 400); }
          }
        }
      }
      // normal traffic: they shove it aside
      const traffic = getTraffic?.();
      if (traffic) for (const tc of traffic) {
        if (tc.driven || tc.wrecked) continue;
        const cp = tc.mesh.position;
        const dx = cp.x - p.x, dz = cp.z - p.z, dd = Math.hypot(dx, dz);
        if (dd < 2.6 && dd > 0.01) { cp.x += (dx / dd) * (2.6 - dd); cp.z += (dz / dd) * (2.6 - dd); tc.stunned = 1.4; u.speed *= 0.8; }
      }
    }
    // crashes between gang vehicles: ramming
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i];
      if (a.wreck) continue;
      for (let j = i + 1; j < cars.length; j++) {
        const b = cars[j];
        if (b.wreck) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, dd = Math.hypot(dx, dz);
        if (dd >= 3 || dd < 0.01) continue;
        const nx = dx / dd, nz = dz / dd, push = (3 - dd) * 0.5;
        a.pos.x -= nx * push; a.pos.z -= nz * push; b.pos.x += nx * push; b.pos.z += nz * push;
        const va = Math.sin(a.heading) * a.speed * nx + Math.cos(a.heading) * a.speed * nz;
        const vb = Math.sin(b.heading) * b.speed * nx + Math.cos(b.heading) * b.speed * nz;
        const rel = va - vb;
        if (rel > 6 && t - a.hitAt > 0.8 && t - b.hitAt > 0.8) {
          a.hitAt = b.hitAt = t;
          // the faster rammer does more damage
          const k = a.g === b.g ? 0.25 : 1;
          const aFaster = Math.abs(va) >= Math.abs(vb);
          _d.set(nx, 0, nz);
          damageCar(b, rel * (aFaster ? 1.9 : 0.9) * k, _d, a);
          _d.set(-nx, 0, -nz);
          damageCar(a, rel * (aFaster ? 0.7 : 1.6) * k, _d, b);
          a.speed *= 0.45; b.speed *= 0.45;
          b.stunned = Math.max(b.stunned, 0.9); b.heading += (r() - 0.5) * 1.6;
          if (Math.hypot(a.pos.x - me.x, a.pos.z - me.z) < 45) sfx.noise(0.3, 0.3, 380);
        }
      }
    }

    // --- soldiers on foot ---
    for (let i = men.length - 1; i >= 0; i--) {
      const m = men[i];
      const pr = m.person.root;
      m.life += dt;
      if (m.state === 'fly') {
        m.timer += dt;
        m.vel.y -= G * dt;
        pr.position.addScaledVector(m.vel, dt);
        pr.rotation.x += m.spin.x * dt; pr.rotation.z += m.spin.z * dt;
        const gy = fy(pr.position.x, pr.position.z);
        if (pr.position.y < gy) { pr.position.y = gy; m.vel.multiplyScalar(0.35); m.vel.y = Math.abs(m.vel.y) * 0.3; m.spin.multiplyScalar(0.5); }
        m.person.update(dt, t);
        if (m.timer > 2.4) pr.scale.setScalar(Math.max(0.01, 1.2 * (1 - (m.timer - 2.4) / 0.3)));
        if (m.timer > 2.7) removeMan(i);
        continue;
      }
      if (m.state === 'cut') {
        m.timer += dt;
        if (m.parts) for (const pt of m.parts) {
          pt.v.y -= G * dt; pt.o.position.addScaledVector(pt.v, dt);
          pt.o.rotation.x += pt.s.x * dt; pt.o.rotation.z += pt.s.z * dt;
          const gy = fy(pt.o.position.x, pt.o.position.z) + 0.05;
          if (pt.o.position.y < gy) { pt.o.position.y = gy; pt.v.multiplyScalar(0.3); pt.s.multiplyScalar(0.4); }
        }
        if (m.timer > 2.2) removeMan(i);
        continue;
      }
      const dme = Math.hypot(me.x - m.pos.x, me.z - m.pos.z);
      if (dme > DESPAWN_MAN) { removeMan(i); continue; }
      near[m.g] = Math.min(near[m.g], dme);

      m.retarget -= dt;
      if (!targetAlive(m, tg, dead)) m.target = null;
      if (m.retarget <= 0) { m.retarget = 0.6 + r() * 0.6; m.target = pickTarget(m, tg, dead) || null; }

      let mx = 0, mz = 0, sp = 0, pose = 'stand', face = null;
      if (m.target) {
        const tp = targetPos(m, tg);
        const dx = tp.x - m.pos.x, dz = tp.z - m.pos.z, d = Math.hypot(dx, dz) || 0.001;
        const ux = dx / d, uz = dz / d;
        face = Math.atan2(dx, dz);
        m.person.lookTarget = tp;
        if (m.weapon === 'sword') {
          // goes for it with the sword
          if (d > 1.5) { mx = ux; mz = uz; sp = 7 * GANGS[m.g].speed; pose = 'run'; }
          m.fireCd -= dt;
          if (d < 2 && m.fireCd <= 0) {
            m.fireCd = 0.85 + r() * 0.4;
            m.person.attack?.();
            sfx.noise(0.12, 0.08, 3600);
            if (m.target === 'player') { stats.hitsOnPlayer++; hitPlayer(10, 0, m.g); }
            else { _d.set(ux, 0, uz); hurtMan(m.target, 34, m, _d); }
          }
        } else {
          // gun: keeps its distance and moves sideways while shooting
          m.strafeT -= dt;
          if (m.strafeT <= 0) { m.strafeT = 1.2 + r() * 2; m.strafe = -m.strafe; }
          if (d > 15) { mx = ux; mz = uz; sp = 6.6 * GANGS[m.g].speed; pose = 'run'; }
          else if (d < 6) { mx = -ux; mz = -uz; sp = 3.2; pose = 'walk'; }
          else { mx = -uz * m.strafe; mz = ux * m.strafe; sp = 2.6; pose = 'walk'; }
          m.fireCd -= dt;
          if (d < 30 && m.fireCd <= 0) {
            m.fireCd = 0.8 + r() * 0.8;
            m.person.shoot?.();
            _b.set(m.pos.x + ux * 0.6, m.pos.y + 1.35, m.pos.z + uz * 0.6);
            fire(m, _b, m.target, m.g);
          }
        }
      } else {
        // no target: walks towards the player's area
        m.person.lookTarget = null;
        const dx = me.x - m.pos.x, dz = me.z - m.pos.z, d = Math.hypot(dx, dz) || 0.001;
        if (d > 18) { mx = dx / d; mz = dz / d; sp = 2.2; pose = 'walk'; face = Math.atan2(dx, dz); }
      }
      if (sp > 0) {
        const ox = m.pos.x, oz = m.pos.z;
        m.pos.x += mx * sp * dt; m.pos.z += mz * sp * dt;
        if (blocked?.(m.pos.x, m.pos.z)) { m.pos.x = ox; m.pos.z = oz; m.strafe = -m.strafe; }
        collide(m.pos, 0.42);
      }
      m.pos.y = fy(m.pos.x, m.pos.z);
      if (face != null) {
        let dy = face - pr.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        pr.rotation.y += dy * Math.min(1, dt * 10);
      }
      m.person.setPose(pose);
      if (dme < 80) m.person.update(dt, t);
    }
    // so they do not pile up
    for (let i = 0; i < men.length; i++) {
      const a = men[i];
      if (a.state !== 'run') continue;
      for (let j = i + 1; j < men.length; j++) {
        const b = men[j];
        if (b.state !== 'run') continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, dd = dx * dx + dz * dz;
        if (dd < 0.81 && dd > 1e-4) { const d = Math.sqrt(dd), k = (0.9 - d) * 0.5 / d; a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k; }
      }
    }

    // gunners thrown out of a car that blows up
    for (let i = bodies.length - 1; i >= 0; i--) {
      const b = bodies[i], pr = b.person.root;
      b.t += dt;
      b.vel.y -= G * dt;
      pr.position.addScaledVector(b.vel, dt);
      pr.rotation.x += b.spin.x * dt; pr.rotation.z += b.spin.z * dt;
      const gy = fy(pr.position.x, pr.position.z);
      if (pr.position.y < gy) { pr.position.y = gy; b.vel.multiplyScalar(0.3); b.vel.y = Math.abs(b.vel.y) * 0.3; b.spin.multiplyScalar(0.5); }
      b.person.update(dt, t);
      if (b.t > 2.6) pr.scale.setScalar(Math.max(0.01, 1.2 * (1 - (b.t - 2.6) / 0.3)));
      if (b.t > 2.9) { b.person.restore?.(); releasePerson(b.g, 'gun', b.person); bodies.splice(i, 1); }
    }

    // tracers
    for (const tr of tracers) {
      if (tr.life <= 0) continue;
      tr.life -= dt;
      const step = Math.min(tr.left, 190 * dt);
      tr.m.position.addScaledVector(tr.dir, step);
      tr.left -= step;
      if (tr.left <= 0 || tr.life <= 0) { tr.life = 0; tr.m.visible = false; }
    }

    // loot: it floats, spins and is picked up by passing over it
    for (let i = loot.length - 1; i >= 0; i--) {
      const L = loot[i];
      L.t += dt;
      L.grp.rotation.y += dt * 2;
      L.grp.position.y = L.base + Math.sin(t * 3 + i) * 0.15;
      L.grp.visible = L.t < 25 || Math.sin(t * 20) > 0;
      const rad = tg.inCar ? 3.2 : 1.8;
      if (!dead && Math.hypot(L.grp.position.x - me.x, L.grp.position.z - me.z) < rad) {
        stats.lootTaken++;
        onLoot?.(L.kind, L.grp.position, LOOT[L.kind].label);
        scene.remove(L.grp); loot.splice(i, 1);
        continue;
      }
      if (L.t > 30) { scene.remove(L.grp); loot.splice(i, 1); }
    }

    // hostility: goes up if you come close to a gang, down if you move away
    for (let k = 0; k < GANGS.length; k++) {
      if (near[k] < 16 && !dead) host[k] = Math.min(100, host[k] + dt * 5);
      else if (near[k] > 55) host[k] = Math.max(8, host[k] - dt * 0.8);
    }
    while (danger.length && t - danger[0].t > 4) danger.shift();
  }

  // the gang with fewest people on the street (to keep them balanced)
  function leastGang(kind) {
    const n = GANGS.map(() => 0);
    if (kind === 'car') for (const u of cars) { if (!u.wreck) n[u.g]++; }
    else for (const m of men) { if (m.state === 'run') n[m.g]++; }
    let best = 0;
    for (let k = 1; k < n.length; k++) if (n[k] < n[best] || (n[k] === n[best] && r() < 0.5)) best = k;
    return best;
  }

  // ---------- the player's blows ----------
  // your vehicle against soldiers (running over) and against their cars (ramming)
  function runOver(p, vel, speed) {
    if (speed > 3.5) for (const m of men) {
      if (m.state !== 'run') continue;
      if (Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < 2) {
        _d.set(vel.x, 0, vel.z).normalize();
        killMan(m, 'player', _d);
        m.vel.set(vel.x * 0.9 + (r() - 0.5) * 4, 8 + speed * 0.35, vel.z * 0.9 + (r() - 0.5) * 4);
      }
    }
    for (const u of cars) {
      if (u.wreck) continue;
      const up = u.pos;
      const dx = up.x - p.x, dz = up.z - p.z, d = Math.hypot(dx, dz);
      if (d < 2.9 && d > 0.01) {
        const nx = dx / d, nz = dz / d;
        up.x += nx * (2.9 - d); up.z += nz * (2.9 - d);
        const rel = vel.x * nx + vel.z * nz;
        if (rel > 0) { vel.x -= nx * rel * 0.75; vel.z -= nz * rel * 0.75; }
        if (rel > 7 && t - u.hitAt > 0.8) {
          u.hitAt = t; u.stunned = 1.4; u.heading += (r() - 0.5) * 1.4;
          _d.set(nx, 0, nz);
          host[u.g] = Math.min(100, host[u.g] + 10);
          if (u.hp - rel * 2.5 > 0) addScore(90, up, say('RAMMED!'));
          damageCar(u, rel * 2.5, _d, 'player');
          sfx.noise(0.3, 0.4, 400);
        }
      }
    }
  }
  // katana slash: a cone in front of you
  function slash(origin, dir, range, cosArc, cut) {
    let n = 0;
    for (const m of men) {
      if (m.state !== 'run') continue;
      const dx = m.pos.x - origin.x, dz = m.pos.z - origin.z, d = Math.hypot(dx, dz);
      if (d < range && d > 0.01 && (dx * dir.x + dz * dir.z) / d > cosArc) {
        killMan(m, 'player', dir, cut);
        n++;
      }
    }
    return n;
  }
  // the wave of an explosion (play.js calls it from blast)
  function blast(p, R, power) {
    const killer = credit;
    for (const m of men) {
      if (m.state !== 'run') continue;
      const d = m.pos.distanceTo(p);
      if (d < R) {
        _d.set(m.pos.x - p.x, 0, m.pos.z - p.z).normalize();
        killMan(m, killer, _d);
        const k = 1 - d / R;
        m.vel.set(_d.x * 14 * k, 10 + 8 * k, _d.z * 14 * k);
      }
    }
    for (const u of cars) {
      if (u.wreck) continue;
      const d = u.pos.distanceTo(p);
      if (d < R + 1 && d > 0.3) {
        _a.set(u.pos.x - p.x, 0, u.pos.z - p.z).normalize();
        damageCar(u, 150 * power * (1 - d / (R + 1)) + 30, _a, killer);
      }
    }
  }
  // a shot of yours nearby: those who hear it get nervous
  function alarm(p, amount) {
    for (const m of men) if (m.state === 'run' && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < 22) host[m.g] = Math.min(100, host[m.g] + amount);
  }
  // is there a shoot-out near this point? (civilians flee); returns the place or null
  function dangerNear(p, R) {
    for (let i = danger.length - 1; i >= 0; i--) { const z = danger[i]; if (Math.hypot(z.x - p.x, z.z - p.z) < R) return z; }
    return null;
  }
  // you have been killed: the gangs calm down a bit and give you a few seconds when you respawn
  function playerDied() {
    for (let k = 0; k < GANGS.length; k++) host[k] = Math.min(host[k], 25);
    grace = 6;
    for (const u of cars) if (u.target === 'player') u.target = null;
    for (const m of men) if (m.target === 'player') m.target = null;
  }

  function dispose() {
    for (const u of cars) scene.remove(u.mesh);
    for (const m of men) { if (m.parts) for (const pt of m.parts) pt.o.parent?.remove(pt.o); scene.remove(m.person.root); }
    for (const b of bodies) scene.remove(b.person.root);
    for (const L of loot) scene.remove(L.grp);
    for (const tr of tracers) scene.remove(tr.m);
    cars.length = 0; men.length = 0; bodies.length = 0; loot.length = 0;
    for (const g of gmat) { g.flag.dispose(); g.tracer.dispose(); }
    for (const k in lootMat) { lootMat[k].crate.dispose(); lootMat[k].glow.dispose(); }
  }

  return {
    update, runOver, slash, blast, alarm, dangerNear, playerDied, dispose, hitMan, damageCar,
    get cars() { return cars; },
    get men() { return men; },
    get loot() { return loot; },
    get hostility() { return host; },
    get npcBlast() { return npcBlast; },
    get creditGang() { return credit && credit !== 'player' ? credit.g : -1; },
    get stats() {
      return {
        ...stats,
        cars: cars.filter((u) => !u.wreck).length, wrecks: cars.filter((u) => u.wreck).length,
        men: men.filter((m) => m.state === 'run').length, loot: loot.length,
        hostility: host.map((h) => Math.round(h)),
        tracersLive: tracers.filter((x) => x.life > 0).length,
        chasingPlayer: cars.filter((u) => u.target === 'player').length + men.filter((m) => m.target === 'player').length,
      };
    },
  };
}
