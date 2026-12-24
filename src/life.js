// Street life in the city view (and the fixed parts, also on foot in play mode):
// pedestrians on the pavements, people running, walking the dog, sitting on benches and terraces,
// groups chatting, sellers at their stalls, couriers, bikes, a bus that stops at
// its stops, an elevated train, birds or drones and, in the stadium, a match.
//
// Performance: people are animated in steps depending on the zoom (far = 1 of every 3 frames)
// and on the distance in play mode; birds and crowd are instanced; everything has a cap.
import * as THREE from 'three';
import { T } from './theme.js';
import { createPerson, randomLook } from './person.js';
import { rng, pick, mat, neon } from './kit.js';
import { Baker, boxGeo, icoGeo, coneGeo } from './themes/urban/parts.js';
import { makeVehicle } from './themes/urban/vehicles.js';
import { pal } from './districts.js';
import { say } from './i18n.js';

const SCALE = 1.25; // like the pedestrians in play mode
const Y0 = 0.26;
const _v = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const LIFE_LEVELS = { few: { k: 0.3, label: say('Few') }, medium: { k: 0.6, label: say('Medium') }, many: { k: 1, label: say('Many') } };
const LIFE_ALIAS = { low: 'few', mid: 'medium', high: 'many', pocos: 'few', medio: 'medium', muchos: 'many' }; // short names, and those of earlier versions
export function lifeLevel() {
  let v = new URLSearchParams(location.search).get('life') || localStorage.getItem('rsc-life') || 'medium';
  v = LIFE_ALIAS[v] || v;
  return LIFE_LEVELS[v] ? v : 'medium';
}

export function createLife(city, ctx, data) {
  const r = rng(4321 + city.n * 7);
  const group = new THREE.Group();
  group.name = 'life';
  city.group.add(group);
  const P = pal();
  const theme = T.id;
  let frame = 0, playing = false;
  let zoomK = 1; // 1 = every frame; 2-3 = in steps
  const camPos = new THREE.Vector3();
  const all = []; // all the people in the street { person, kind, ... }

  function person(seed, extra = {}) {
    const p = createPerson('life-' + seed, 'claude', { look: randomLook(seed * 7919 + 13, theme), logo: false, ...extra });
    p.root.scale.setScalar(SCALE);
    p.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    group.add(p.root);
    return p;
  }
  // animate in steps: returns true if this person gets this frame
  function tick(a, dt, t) {
    a.acc = (a.acc || 0) + dt;
    let k = zoomK;
    if (playing) {
      const d = a.person.root.position.distanceTo(camPos);
      k = d < 45 ? 1 : d < 100 ? 3 : 6;
    }
    if ((frame + a.slot) % k !== 0) return;
    a.person.update(a.acc, t);
    a.acc = 0;
  }

  // ---------- pavements: the same grid the play mode pedestrians use ----------
  const LX = [], LZ = [];
  for (let k = 0; k <= city.n; k++) LX.push(city.roadX(k) - city.SIDE, city.roadX(k) + city.SIDE);
  for (let k = 0; k <= city.m; k++) LZ.push(city.roadZ(k) - city.SIDE, city.roadZ(k) + city.SIDE);
  const node = (ix, iz, out = new THREE.Vector3()) => out.set(LX[ix], Y0, LZ[iz]);
  const offLimits = (ix, iz) => city.inCampus(LX[ix], LZ[iz]);
  function nextNode(a) {
    const opts = [];
    if (a.ix > 0) opts.push([a.ix - 1, a.iz]);
    if (a.ix < LX.length - 1) opts.push([a.ix + 1, a.iz]);
    if (a.iz > 0) opts.push([a.ix, a.iz - 1]);
    if (a.iz < LZ.length - 1) opts.push([a.ix, a.iz + 1]);
    // nobody crosses the HQ campus: they go round it
    for (let i = opts.length - 1; i >= 0; i--) if (offLimits(opts[i][0], opts[i][1])) opts.splice(i, 1);
    // it almost always goes straight on
    const straight = opts.find(([x, z]) => x - a.ix === a.dx && z - a.iz === a.dz && (a.dx || a.dz));
    const [ix, iz] = straight && r() < 0.7 ? straight : pick(opts, r);
    a.dx = ix - a.ix; a.dz = iz - a.iz;
    a.ix = ix; a.iz = iz;
    node(ix, iz, a.target);
  }
  function nearestNode(p) {
    let bi = 0, bj = 0, bd = Infinity;
    for (let i = 0; i < LX.length; i++) for (let j = 0; j < LZ.length; j++) { const d = Math.abs(LX[i] - p.x) + Math.abs(LZ[j] - p.z); if (d < bd && !offLimits(i, j)) { bd = d; bi = i; bj = j; } }
    return [bi, bj];
  }
  // halfway between two nodes (so they do not all appear on the corners)
  function placeOnWalk(a) {
    do { a.ix = Math.floor(r() * LX.length); a.iz = Math.floor(r() * LZ.length); } while (offLimits(a.ix, a.iz));
    a.dx = 0; a.dz = 0;
    node(a.ix, a.iz, a.person.root.position);
    nextNode(a);
    a.person.root.position.lerp(a.target, r() * 0.9);
  }
  function stepTo(root, target, speed, dt) {
    const dx = target.x - root.position.x, dz = target.z - root.position.z;
    const d = Math.hypot(dx, dz);
    const s = speed * dt;
    if (d <= s) { root.position.x = target.x; root.position.z = target.z; return true; }
    root.position.x += (dx / d) * s; root.position.z += (dz / d) * s;
    root.rotation.y += wrap(Math.atan2(dx, dz) - root.rotation.y) * Math.min(1, dt * 9);
    return false;
  }

  const cells = city.n * city.m;
  // how many neighbours: "Neighbours" button (few · medium · many), kept in localStorage; ?life= forces it
  const q = LIFE_LEVELS[lifeLevel()]?.k ?? 0.6;
  const cap = (x) => Math.max(0, Math.round(x * q));

  // ---------- pedestrians, runners and dog walkers ----------
  const walkers = [];
  const nWalk = cap(Math.min(80, 20 + cells * 0.5));
  const nJog = cap(Math.min(7, 2 + cells * 0.04));
  const nDog = theme === 'space' ? 0 : cap(Math.min(6, 2 + cells * 0.035));
  let seed = 1;
  for (let i = 0; i < nWalk + nJog + nDog; i++) {
    const kind = i < nWalk ? 'walk' : i < nWalk + nJog ? 'jog' : 'dog';
    const p = person(seed++);
    const a = { person: p, kind, target: new THREE.Vector3(), slot: i % 6, speed: kind === 'jog' ? 3.3 + r() * 0.8 : 1.2 + r() * 0.5 };
    p.setPose(kind === 'jog' ? 'run' : 'walk');
    if (kind === 'dog') a.dog = makeDog(r);
    placeOnWalk(a);
    walkers.push(a);
    all.push(a);
  }

  // low poly dog: body, head, ears, tail and four moving legs
  function makeDog(rr) {
    const col = pick([0x8a5a34, 0xd9b48a, 0x2b2522, 0xf2ead8, 0xb07a46, 0x6b6b6b], rr);
    const m = mat(col), dark = mat(0x2b2522);
    const g = new THREE.Group();
    const body = new THREE.Mesh(boxGeo(0.32, 0.3, 0.72), m); body.position.y = 0.48; g.add(body);
    const head = new THREE.Mesh(boxGeo(0.28, 0.27, 0.3), m); head.position.set(0, 0.7, 0.46); g.add(head);
    const snout = new THREE.Mesh(boxGeo(0.16, 0.13, 0.16), m); snout.position.set(0, 0.64, 0.66); g.add(snout);
    const nose = new THREE.Mesh(boxGeo(0.07, 0.06, 0.04), dark); nose.position.set(0, 0.67, 0.75); g.add(nose);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(boxGeo(0.07, 0.13, 0.08), dark); e.position.set(s * 0.1, 0.88, 0.42); e.rotation.z = s * 0.3; g.add(e); }
    const tail = new THREE.Mesh(boxGeo(0.06, 0.06, 0.32), m); tail.position.set(0, 0.62, -0.46); tail.rotation.x = 0.7; g.add(tail);
    const legs = [];
    for (const [x, z] of [[-0.11, 0.26], [0.11, 0.26], [-0.11, -0.26], [0.11, -0.26]]) {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.36, z);
      const l = new THREE.Mesh(boxGeo(0.09, 0.36, 0.09), m); l.position.y = -0.18; pivot.add(l);
      g.add(pivot); legs.push(pivot);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.scale.setScalar(1.15);
    group.add(g);
    const leash = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xc0392b }));
    leash.frustumCulled = false;
    group.add(leash);
    return { g, legs, tail, leash, phase: rr() * 10, pos: new THREE.Vector3() };
  }
  function updateDog(a, dt, t) {
    const d = a.dog, root = a.person.root;
    // it goes a bit ahead and to one side of its owner, sniffing around
    const yaw = root.rotation.y;
    const want = _v.set(Math.sin(yaw) * 1.2 + Math.cos(yaw) * 0.6, 0, Math.cos(yaw) * 1.2 - Math.sin(yaw) * 0.6).add(root.position);
    // just placed, or its owner reappeared far away: the dog goes along (no mile-long leads)
    if (!d.placed || d.g.position.distanceToSquared(want) > 36) { d.g.position.copy(want); d.placed = true; }
    const dx = want.x - d.g.position.x, dz = want.z - d.g.position.z, dist = Math.hypot(dx, dz);
    const sp = Math.min(6, dist * 3);
    if (dist > 0.05) { d.g.position.x += (dx / dist) * sp * dt; d.g.position.z += (dz / dist) * sp * dt; d.g.rotation.y += wrap(Math.atan2(dx, dz) - d.g.rotation.y) * Math.min(1, dt * 6); }
    d.g.position.y = Y0;
    d.phase += dt * (4 + sp * 3);
    const sw = Math.sin(d.phase) * Math.min(0.7, 0.15 + sp * 0.25);
    d.legs[0].rotation.x = sw; d.legs[3].rotation.x = sw; d.legs[1].rotation.x = -sw; d.legs[2].rotation.x = -sw;
    d.tail.rotation.y = Math.sin(t * 12 + d.phase) * 0.6;
    // lead: from the hand to the collar
    const pos = d.leash.geometry.attributes.position;
    pos.setXYZ(0, root.position.x + Math.cos(yaw) * 0.35, Y0 + 1.15, root.position.z - Math.sin(yaw) * 0.35);
    pos.setXYZ(1, d.g.position.x + Math.sin(d.g.rotation.y) * 0.45, Y0 + 0.75, d.g.position.z + Math.cos(d.g.rotation.y) * 0.45);
    pos.needsUpdate = true;
  }

  // ---------- sitting on benches and terraces ----------
  const sitters = [];
  const seats = data.seats;
  const nSit = cap(Math.min(30, Math.round(seats.length * 0.6)));
  for (let i = 0; i < nSit; i++) {
    const free = seats.filter((s) => !s.taken);
    if (!free.length) break;
    const s = pick(free, r);
    const p = person(seed++);
    const a = { person: p, kind: 'sit', seat: s, slot: i % 6, timer: 15 + r() * 50, state: 'sit', target: new THREE.Vector3() };
    sitDown(a, s);
    sitters.push(a); all.push(a);
  }
  function sitDown(a, s) {
    s.taken = a;
    a.seat = s;
    a.state = 'sit';
    a.person.root.position.copy(s.pos);
    a.person.root.rotation.y = s.yaw;
    a.person.setPose('sit', 'idle');
  }

  // ---------- groups chatting ----------
  const groups = [];
  for (const sp of data.spots) {
    if (groups.length >= cap(9)) break;
    if (r() < 0.25) continue;
    const n = 2 + Math.floor(r() * 2);
    const members = [];
    const c = sp.pos;
    for (let k = 0; k < n; k++) {
      const p = person(seed++);
      const ang = (k / n) * Math.PI * 2 + r() * 0.4;
      p.root.position.set(c.x + Math.cos(ang) * 0.75, Y0, c.z + Math.sin(ang) * 0.75);
      p.root.rotation.y = Math.atan2(c.x - p.root.position.x, c.z - p.root.position.z);
      p.setPose('stand');
      const a = { person: p, kind: 'chat', slot: (groups.length + k) % 6, home: p.root.position.clone(), yaw: p.root.rotation.y, talk: r() * 4 };
      members.push(a); all.push(a);
    }
    groups.push({ center: c.clone().setY(Y0 + 1.6), members });
  }

  // ---------- sellers (with a cart in the squares) and customers ----------
  const vendors = [];
  for (const v of data.vendors) {
    if (vendors.length >= cap(12)) break;
    if (r() < 0.3) continue;
    const p = person(seed++);
    p.root.position.copy(v.pos);
    p.root.rotation.y = v.yaw;
    p.setPose('stand');
    const a = { person: p, kind: 'vendor', slot: vendors.length % 6, home: v.pos.clone(), yaw: v.yaw, call: 3 + r() * 8 };
    vendors.push(a); all.push(a);
    // in the squares (not in the market) the stall is a cart
    if (!v.stall) group.add(cart(v.pos, v.yaw));
    // sometimes a customer in front
    if (r() < 0.6) {
      const c = person(seed++);
      const f = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw));
      c.root.position.copy(v.pos).addScaledVector(f, 1.5);
      c.root.rotation.y = v.yaw + Math.PI;
      c.setPose('stand');
      const ca = { person: c, kind: 'chat', slot: (vendors.length + 3) % 6, home: c.root.position.clone(), yaw: c.root.rotation.y, talk: r() * 4 };
      all.push(ca);
    }
  }
  function cart(pos, yaw) {
    const b = new Baker();
    const col = pick(P.awn, r);
    if (theme === 'medieval') {
      b.box(1.6, 0.6, 0.9, P.wood, 0, 0.75, 0); b.cyl(0.35, 0.35, 0.08, 10, P.dark, -0.55, 0.35, 0.5, Math.PI / 2); b.cyl(0.35, 0.35, 0.08, 10, P.dark, -0.55, 0.35, -0.5, Math.PI / 2);
      for (let i = 0; i < 6; i++) b.add(icoGeo(0.16, 0), pick([0xe63946, 0xf4a261, 0x8ab17d, 0xe9c46a], r), -0.6 + i * 0.24, 1.15, (r() - 0.5) * 0.5);
      b.box(0.06, 1.6, 0.06, P.wood, 0.7, 1.5, 0); b.box(1.8, 0.06, 1.2, col, 0, 2.3, 0, 0, 0, 0.1);
    } else if (theme === 'space') {
      b.box(1.4, 0.9, 0.8, 0xe3e7ee, 0, 0.75, 0); b.box(1.45, 0.06, 0.85, P.dark, 0, 1.23, 0);
      b.cyl(0.35, 0.25, 0.2, 10, P.dark, 0, 0.18, 0);
    } else {
      b.box(1.5, 0.95, 0.85, col, 0, 0.8, 0); b.box(1.55, 0.06, 0.9, 0xf4f1e8, 0, 1.3, 0);
      for (const s of [-1, 1]) b.cyl(0.25, 0.25, 0.08, 10, P.dark, 0.5 * s, 0.25, 0.46, Math.PI / 2);
      b.cyl(0.03, 0.03, 1.4, 4, P.dark, 0.55, 2.0, 0); b.add(coneGeo(1.1, 0.5, 8), pick(P.awn, r), 0.55, 2.8, 0);
    }
    const m = b.mesh();
    m.position.copy(pos).add(new THREE.Vector3(Math.sin(yaw) * 0.9, 0, Math.cos(yaw) * 0.9));
    m.position.y = Y0;
    m.rotation.y = yaw + Math.PI / 2;
    if (theme === 'space') { const glow = new THREE.Mesh(boxGeo(1.42, 0.05, 0.05), neon(0x38e1ff, 2)); glow.position.set(0, 1.0, 0.42); m.add(glow); }
    return m;
  }

  // ---------- bikes (or hover scooters in space) along the street lanes ----------
  const bikes = [];
  const LANE_B = 2.4; // along the right edge of the lane
  const nBike = theme === 'medieval' ? 0 : cap(Math.min(6, 2 + cells * 0.04));
  for (let i = 0; i < nBike; i++) {
    const p = person(seed++);
    p.setPose(theme === 'space' ? 'stand' : 'ride');
    const v = theme === 'space' ? hoverboard() : bicycle();
    const a = { person: p, kind: 'bike', slot: i % 6, v, from: startNode(), pts: [], speed: 4.2 + r() * 1.5, phase: 0 };
    planBike(a, true);
    bikes.push(a); all.push(a);
  }
  function bicycle() {
    const g = new THREE.Group();
    const dark = mat(0x2e333c), frame = mat(pick([0xd1495b, 0x30638e, 0x2a9d8f, 0xedae49], r));
    const wheels = [];
    for (const z of [-0.52, 0.52]) {
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.045, 5, 14), dark);
      w.rotation.y = Math.PI / 2; w.position.set(0, 0.36, z); g.add(w); wheels.push(w);
    }
    const bar = (len, x, y, z, rx) => { const m = new THREE.Mesh(boxGeo(0.05, 0.05, len), frame); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); };
    bar(0.9, 0, 0.62, 0.02, 0.15); bar(0.55, 0, 0.5, -0.25, -0.9); bar(0.5, 0, 0.55, 0.35, 0.95);
    const seat = new THREE.Mesh(boxGeo(0.14, 0.05, 0.24), dark); seat.position.set(0, 0.82, -0.28); g.add(seat);
    const hb = new THREE.Mesh(boxGeo(0.5, 0.04, 0.04), dark); hb.position.set(0, 0.98, 0.42); g.add(hb);
    group.add(g);
    return { g, wheels, seatH: 0.6 };
  }
  function hoverboard() {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(boxGeo(0.5, 0.08, 1.1), mat(0xe3e7ee, { metalness: 0.4 })); deck.position.y = 0.45; g.add(deck);
    const glow = new THREE.Mesh(boxGeo(0.4, 0.03, 0.9), neon(pick([0x38e1ff, 0xff8a3d, 0xa78bfa], r), 2.4)); glow.position.y = 0.39; g.add(glow);
    group.add(g);
    return { g, wheels: [], seatH: 0.5 };
  }
  function startNode() {
    let a, b;
    do { a = Math.floor(r() * (city.n + 1)); b = Math.floor(r() * (city.m + 1)); } while (city.skipNode(a, b));
    return [a, b];
  }
  function planBike(a, first) {
    const N = city.n, M = city.m;
    const [ax, az] = a.from;
    const opts = [];
    if (ax > 0) opts.push([ax - 1, az]); if (ax < N) opts.push([ax + 1, az]);
    if (az > 0) opts.push([ax, az - 1]); if (az < M) opts.push([ax, az + 1]);
    const back = a.prev;
    for (let i = opts.length - 1; i >= 0; i--) if (city.skipNode(...opts[i])) opts.splice(i, 1);
    const cand = opts.filter(([x, z]) => !(back && x === back[0] && z === back[1]));
    const nx = pick(cand.length ? cand : opts, r);
    const A = new THREE.Vector3(city.roadX(ax), 0, city.roadZ(az)), B = new THREE.Vector3(city.roadX(nx[0]), 0, city.roadZ(nx[1]));
    const dir = B.clone().sub(A).normalize(), right = new THREE.Vector3(-dir.z, 0, dir.x);
    const s = A.clone().addScaledVector(dir, 3).addScaledVector(right, LANE_B), e = B.clone().addScaledVector(dir, -3).addScaledVector(right, LANE_B);
    if (first) a.v.g.position.copy(s);
    a.pts = [s, e];
    a.prev = a.from; a.from = nx;
  }

  // ---------- bus (or stagecoach) going round the campus and stopping at its stops ----------
  let bus = null;
  const stops = [];
  {
    const c = city.core;
    const LANE = 1.4;
    const corners = [[c.minX, c.minZ], [c.maxX, c.minZ], [c.maxX, c.maxZ], [c.minX, c.maxZ]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    // on the right: shift each side towards its right
    const path = [];
    for (let i = 0; i < 4; i++) {
      const a0 = corners[(i + 3) % 4], a1 = corners[i], a2 = corners[(i + 1) % 4];
      const d0 = a1.clone().sub(a0).normalize(), d1 = a2.clone().sub(a1).normalize();
      const r0 = new THREE.Vector3(-d0.z, 0, d0.x), r1 = new THREE.Vector3(-d1.z, 0, d1.x);
      path.push(a1.clone().addScaledVector(r0.add(r1), LANE));
    }
    const segs = path.map((p, i) => ({ a: p, b: path[(i + 1) % 4] }));
    let total = 0;
    for (const s of segs) { s.len = s.a.distanceTo(s.b); s.s0 = total; total += s.len; }
    // stops halfway along each side, with a shelter on the right-hand pavement
    for (const s of segs) {
      const dir = s.b.clone().sub(s.a).normalize(), right = new THREE.Vector3(-dir.z, 0, dir.x);
      const at = s.s0 + s.len * 0.5 + 4;
      const p = s.a.clone().addScaledVector(dir, s.len * 0.5 + 4);
      const shelterPos = p.clone().addScaledVector(right, 3.4 - LANE + 1.1);
      group.add(shelter(shelterPos, Math.atan2(-right.x, -right.z)));
      const waiting = [];
      const nw = Math.floor(r() * 3) + (q > 0.6 ? 1 : 0);
      for (let k = 0; k < nw; k++) {
        const pp = person(seed++);
        pp.root.position.copy(shelterPos).addScaledVector(dir, (k - 1) * 0.9).addScaledVector(right, 0.4);
        pp.root.rotation.y = Math.atan2(-right.x, -right.z);
        pp.setPose('stand');
        const a = { person: pp, kind: 'wait', slot: k % 6, home: pp.root.position.clone(), yaw: pp.root.rotation.y };
        waiting.push(a); all.push(a);
      }
      stops.push({ at, pos: shelterPos, dir, right, waiting });
    }
    const mesh = makeBus();
    group.add(mesh);
    bus = { mesh, s: 0, total, segs, speed: 0, wait: 0, nextStop: 0 };
  }
  function shelter(pos, yaw) {
    const b = new Baker();
    if (theme === 'medieval') {
      b.box(0.15, 2.4, 0.15, P.wood, -1.2, 1.2, -0.4); b.box(0.15, 2.4, 0.15, P.wood, 1.2, 1.2, -0.4);
      b.box(2.8, 0.1, 1.4, 0x5d6168, 0, 2.45, 0, 0.15); b.box(2.2, 0.08, 0.4, P.wood, 0, 0.45, -0.3);
      b.box(0.08, 1.2, 0.6, P.wood, 1.25, 1.8, 0.4); b.box(0.5, 0.35, 0.05, 0xe9dcc0, 1.25, 2.2, 0.72);
    } else {
      const frame = theme === 'space' ? 0xe3e7ee : theme === 'mars' ? 0xebe5d8 : 0x2e333c;
      for (const x of [-1.3, 1.3]) b.box(0.08, 2.4, 0.08, frame, x, 1.2, -0.5);
      b.box(2.9, 0.08, 1.3, frame, 0, 2.45, 0);
      b.box(2.7, 1.9, 0.04, theme === 'mars' ? 0xffd0a0 : 0xbfe3f0, 0, 1.3, -0.55);
      b.box(2.2, 0.06, 0.42, P.metal, 0, 0.46, -0.3);
      b.box(0.08, 2.8, 0.08, frame, 1.55, 1.4, 0.45); b.box(0.6, 0.6, 0.06, theme === 'space' ? 0x38e1ff : 0x30638e, 1.55, 2.6, 0.45);
    }
    const m = b.mesh();
    m.position.copy(pos); m.position.y = Y0;
    m.rotation.y = yaw;
    return m;
  }
  function makeBus() {
    if (theme === 'urban') { const v = makeVehicle(r, 'bus'); return v; }
    const g = new THREE.Group();
    const b = new Baker();
    if (theme === 'medieval') {
      // stagecoach pulled by a horse
      const horse = T.vehicle(r);
      horse.position.z = 2.4;
      g.add(horse);
      g.userData.horse = horse;
      b.box(1.7, 1.5, 2.6, 0x5a3b24, 0, 1.45, -0.6); b.box(1.85, 0.12, 2.8, 0x3a2617, 0, 2.25, -0.6);
      for (const s of [-1, 1]) for (const z of [-1.5, 0.4]) b.cyl(0.55, 0.55, 0.1, 12, 0x3a2617, s * 0.92, 0.55, z, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) b.box(0.05, 0.6, 1.2, 0xd9b46a, s * 0.86, 1.7, -0.6);
    } else {
      const body = theme === 'space' ? 0xe3e7ee : 0xebe5d8, band = theme === 'space' ? 0x2b313d : 0xe0622a;
      b.box(2.0, 2.0, 7.2, body, 0, 1.4, 0); b.box(2.04, 0.6, 7.0, 0x1a1f29, 0, 1.75, 0);
      b.box(2.06, 0.18, 7.24, band, 0, 0.9, 0); b.box(1.6, 0.1, 6.4, band, 0, 2.45, 0);
      if (theme === 'mars') for (const s of [-1, 1]) for (const z of [-2.4, 0, 2.4]) b.cyl(0.45, 0.45, 0.35, 10, 0x3a3c42, s * 1.0, 0.45, z, 0, 0, Math.PI / 2);
    }
    g.add(b.mesh());
    if (theme === 'space') {
      const glow = new THREE.Mesh(boxGeo(2.1, 0.06, 7.3), neon(0x38e1ff, 2.2)); glow.position.y = 0.38; g.add(glow);
    }
    return g;
  }
  const busPos = (s, out) => {
    s = ((s % bus.total) + bus.total) % bus.total;
    for (const sg of bus.segs) if (s <= sg.s0 + sg.len) return out.copy(sg.a).lerp(sg.b, (s - sg.s0) / sg.len);
    return out.copy(bus.segs[0].a);
  };
  bus.mover = { x: 0, z: 0, hx: 1.3, hz: 1.3 };

  // ---------- elevated train (not in medieval): viaduct one block behind the campus ----------
  let train = null, viaduct = null;
  if (theme !== 'medieval') {
    const z = city.roadZ(city.E - 1), x0 = city.roadX(0) - 4, x1 = city.roadX(city.n) + 4, H = 7.2;
    const b = new Baker();
    const beam = theme === 'space' ? 0xe3e7ee : theme === 'mars' ? 0x55585e : 0xb7b1a6;
    b.box(x1 - x0, 0.7, 2.6, beam, (x0 + x1) / 2, H, z);
    for (const s of [-1, 1]) b.box(x1 - x0, 0.5, 0.12, beam, (x0 + x1) / 2, H + 0.5, z + s * 1.25);
    const pillars = [];
    for (let i = 0; i < city.n; i++) {
      const x = city.lotX(i);
      b.box(0.55, H, 0.55, beam, x, H / 2, z);
      b.box(2.4, 0.5, 1.0, beam, x, H - 0.55, z);
      pillars.push({ circle: true, x, z, r: 0.5, top: H });
    }
    viaduct = { minX: x0, maxX: x1, minZ: z - 1.3, maxZ: z + 1.3, base: H - 0.8, h: H + 0.75 }; // only for whoever flies: the street goes on below
    // two stations with platform and canopy
    const stations = [city.roadX(Math.floor(city.n * 0.3)) + 14, city.roadX(Math.ceil(city.n * 0.7)) - 14];
    for (const sx of stations) {
      b.box(9, 0.3, 1.6, beam, sx, H + 0.2, z - 2.1);
      b.box(9, 0.08, 2.2, theme === 'space' ? 0x2b313d : 0x8f969e, sx, H + 3.0, z - 1.6);
      for (const k of [-4, 0, 4]) b.box(0.12, 2.8, 0.12, P.dark, sx + k, H + 1.6, z - 2.7);
    }
    const via = b.mesh();
    group.add(via);
    if (theme === 'space') { const g = new THREE.Mesh(boxGeo(x1 - x0, 0.06, 0.2), neon(0x38e1ff, 1.8)); g.position.set((x0 + x1) / 2, H - 0.38, z); group.add(g); }
    ctx.obstacles.push(...pillars);
    const cars = [];
    const tb = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const cb = new Baker();
      const body = theme === 'space' ? 0xf2f4f8 : theme === 'mars' ? 0xebe5d8 : 0xf4f1e8;
      const band = theme === 'space' ? 0x2b313d : theme === 'mars' ? 0xe0622a : 0x30638e;
      cb.box(5.6, 2.2, 2.2, body, 0, 1.1, 0);
      cb.box(5.0, 0.7, 2.24, 0x1a1f29, 0, 1.45, 0);
      cb.box(5.62, 0.22, 2.25, band, 0, 0.55, 0);
      if (k !== 1) cb.box(0.6, 1.6, 2.0, band, k === 0 ? -2.9 : 2.9, 1.0, 0);
      const m = cb.mesh();
      m.position.x = (k - 1) * 5.9;
      tb.add(m);
      cars.push(m);
    }
    if (theme === 'space') { const g = new THREE.Mesh(boxGeo(17.6, 0.06, 2.0), neon(0x38e1ff, 2.4)); g.position.y = 0.05; tb.add(g); }
    tb.position.set(x0 + 12, H + 0.35, z);
    group.add(tb);
    train = { g: tb, x0: x0 + 10, x1: x1 - 10, dir: 1, speed: 0, wait: 0, stations, z };
  }

  // ---------- birds (or drones in space and on Mars) in flocks ----------
  const flocks = [];
  {
    const drone = theme === 'space' || theme === 'mars';
    const nF = cap(drone ? 3 : 4), per = drone ? 3 : 9;
    const geo = drone ? boxGeo(0.7, 0.18, 0.7) : boxGeo(0.9, 0.05, 0.28);
    const im = new THREE.InstancedMesh(geo, mat(drone ? 0x3a3c42 : 0x2a2522), Math.max(1, nF * per * (drone ? 1 : 2)));
    const lightIm = drone ? new THREE.InstancedMesh(boxGeo(0.2, 0.08, 0.2), neon(theme === 'space' ? 0x38e1ff : 0xff7424, 3), Math.max(1, nF * per)) : null;
    im.frustumCulled = false;
    group.add(im);
    if (lightIm) { lightIm.frustumCulled = false; group.add(lightIm); }
    for (let f = 0; f < nF; f++) {
      const cx = (r() - 0.5) * city.W * 0.7, cz = (r() - 0.5) * city.D * 0.7;
      flocks.push({ cx, cz, R: 18 + r() * 30, alt: (drone ? 14 : 22) + r() * 18, sp: (0.12 + r() * 0.1) * (r() < 0.5 ? 1 : -1), a: r() * 6, per, drift: r() * 6 });
    }
    flocks.im = im; flocks.lights = lightIm; flocks.drone = drone;
  }
  const _o = new THREE.Object3D();
  function updateFlocks(dt, t) {
    let k = 0, kl = 0;
    for (const f of flocks) {
      f.a += f.sp * dt;
      const cx = f.cx + Math.sin(t * 0.03 + f.drift) * 30, cz = f.cz + Math.cos(t * 0.025 + f.drift) * 30;
      const yaw = -f.a + (f.sp > 0 ? 0 : Math.PI);
      for (let i = 0; i < f.per; i++) {
        const lag = i * 0.045 * Math.sign(f.sp);
        const a = f.a - lag;
        const off = (i % 3 - 1) * 1.4;
        const x = cx + Math.cos(a) * (f.R + off), z = cz + Math.sin(a) * (f.R + off), y = f.alt + Math.sin(t * 2 + i) * 0.5 + (i % 2) * 0.6;
        if (flocks.drone) {
          _o.position.set(x, y, z); _o.rotation.set(0, t * 3 + i, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); flocks.im.setMatrixAt(k++, _o.matrix);
          _o.position.y -= 0.12; _o.updateMatrix(); flocks.lights.setMatrixAt(kl++, _o.matrix);
        } else {
          const flap = Math.sin(t * 10 + i * 1.3) * 0.6;
          for (const s of [-1, 1]) {
            _o.position.set(x + Math.cos(yaw) * s * 0.4, y, z - Math.sin(yaw) * s * 0.4);
            _o.rotation.set(0, yaw, s * flap, 'YXZ'); _o.scale.set(1, 1, 1); _o.updateMatrix();
            flocks.im.setMatrixAt(k++, _o.matrix);
          }
        }
      }
    }
    flocks.im.count = k; flocks.im.instanceMatrix.needsUpdate = true;
    if (flocks.lights) { flocks.lights.count = kl; flocks.lights.instanceMatrix.needsUpdate = true; }
  }

  // ---------- players in the stadium ----------
  const players = [];
  if (data.pitch) {
    const pt = data.pitch;
    for (let i = 0; i < 4; i++) {
      const p = person(seed++);
      p.setPose('run');
      p.root.position.set(pt.x + (r() - 0.5) * pt.L, Y0 + 0.05, pt.z + (r() - 0.5) * pt.W);
      const a = { person: p, kind: 'player', slot: i % 6, side: i % 2 ? 1 : -1, target: new THREE.Vector3() };
      players.push(a); all.push(a);
    }
  }

  // ---------- couriers: a vehicle stops, someone takes a parcel to the door and comes back ----------
  let deliveryCd = 6, delivery = null;
  function updateDelivery(dt) {
    if (playing) return;
    if (!delivery) {
      deliveryCd -= dt;
      if (deliveryCd > 0) return;
      deliveryCd = 14 + r() * 16;
      const car = pick(city.cars.filter((c) => !c.driven && !c.stunned && !c.wrecked && (c.mesh.userData.kind === 'van' || theme !== 'urban')), r);
      if (!car) return;
      const p = car.mesh.position;
      const right = new THREE.Vector3(Math.cos(car.mesh.rotation.y), 0, -Math.sin(car.mesh.rotation.y));
      const curb = p.clone().addScaledVector(right, -1.8).setY(Y0);
      const door = p.clone().addScaledVector(right, -5.8).setY(Y0);
      const courier = deliveryGuy || (deliveryGuy = person(9999));
      courier.root.visible = true;
      courier.root.position.copy(curb);
      courier.hold?.(null);
      courier.setPose('walk');
      car.stunned = 999;
      delivery = { car, courier, pts: [door, curb], t: 0, pause: 0 };
      return;
    }
    const d = delivery;
    const root = d.courier.root;
    if (d.pause > 0) { d.pause -= dt; d.courier.setPose('stand'); if (d.pause <= 0) d.courier.setPose('walk'); }
    else if (d.pts.length) {
      if (stepTo(root, d.pts[0], 1.7, dt)) { d.pts.shift(); if (d.pts.length === 1) d.pause = 1.6; }
    } else {
      root.visible = false;
      d.car.stunned = 0;
      delivery = null;
    }
    d.courier.update(dt, performance.now() / 1000);
  }
  let deliveryGuy = null;

  // ---------- in play mode: those you can run over or scare ----------
  // (play mode hides the ones who walk: it already has pedestrians to bump into)
  const targets = [...sitters, ...groups.flatMap((g) => g.members), ...vendors, ...stops.flatMap((s) => s.waiting), ...all.filter((a) => a.kind === 'chat' && !groups.some((g) => g.members.includes(a)))];
  for (const tg of targets) { tg.state ||= 'ok'; tg.vel = new THREE.Vector3(); tg.spin = new THREE.Vector3(); }
  function knock(tg, vel) {
    if (tg.state === 'fly' || tg.state === 'gone') return false;
    if (tg.seat) { tg.seat.taken = null; }
    tg.state = 'fly'; tg.timer = 0;
    tg.vel.copy(vel);
    tg.spin.set((r() - 0.5) * 14, (r() - 0.5) * 10, (r() - 0.5) * 14);
    tg.person.die?.();
    return true;
  }
  function scare(pos, radius = 7) {
    for (const tg of targets) {
      if (tg.state !== 'ok') continue;
      const p = tg.person.root.position;
      if (Math.hypot(p.x - pos.x, p.z - pos.z) > radius) continue;
      if (tg.seat) tg.seat.taken = null;
      tg.state = 'flee'; tg.timer = 0;
      tg.fleeDir = _v.set(p.x - pos.x, 0, p.z - pos.z).normalize().clone();
      tg.person.setPose('run');
    }
  }
  function restoreTarget(tg) {
    tg.state = 'ok';
    const p = tg.person;
    p.restore?.();
    p.root.rotation.set(0, 0, 0);
    p.root.scale.setScalar(SCALE);
    p.root.visible = true;
    if (tg.kind === 'sit') {
      const s = tg.seat && !tg.seat.taken ? tg.seat : seats.find((x) => !x.taken);
      if (s) sitDown(tg, s); else p.root.visible = false;
    } else {
      p.root.position.copy(tg.home);
      p.root.rotation.y = tg.yaw;
      p.setPose('stand');
    }
  }
  function updateTargets(dt, t) {
    for (const tg of targets) {
      if (tg.state === 'ok') continue;
      const root = tg.person.root;
      tg.timer += dt;
      if (tg.state === 'flee') {
        root.position.addScaledVector(tg.fleeDir, 6 * dt);
        root.rotation.y = Math.atan2(tg.fleeDir.x, tg.fleeDir.z);
        tg.person.update(dt, t);
        if (tg.timer > 3) { root.visible = false; tg.state = 'gone'; tg.timer = 0; }
      } else if (tg.state === 'fly') {
        tg.vel.y -= 24 * dt;
        root.position.addScaledVector(tg.vel, dt);
        root.rotation.x += tg.spin.x * dt; root.rotation.z += tg.spin.z * dt;
        if (root.position.y < Y0) { root.position.y = Y0; tg.vel.multiplyScalar(0.4); tg.vel.y = Math.abs(tg.vel.y) * 0.4; tg.spin.multiplyScalar(0.5); }
        tg.person.update(dt, t);
        if (tg.timer > 2.2) { root.visible = false; tg.state = 'gone'; tg.timer = 0; }
      } else if (tg.state === 'gone' && tg.timer > 18) restoreTarget(tg);
    }
  }

  // ---------- loop ----------
  const _p = new THREE.Vector3();
  function update(dt, t, view = {}) {
    if (!city.group.visible || dt <= 0) return;
    frame++;
    playing = !!view.playing;
    zoomK = playing ? 1 : view.zoom < 0.7 ? 3 : view.zoom < 1.5 ? 2 : 1;
    if (view.cam) camPos.copy(view.cam);

    // pedestrians
    if (!playing) for (const a of walkers) {
      const root = a.person.root;
      if (stepTo(root, a.target, a.speed, dt)) nextNode(a);
      if (a.dog) updateDog(a, dt, t);
      tick(a, dt, t);
    }
    // sitting: now and then they get up and leave; someone else takes the seat
    for (const a of sitters) {
      if (a.state === 'sit') {
        if (!playing && (a.timer -= dt) <= 0) {
          a.seat.taken = null;
          a.state = 'leave';
          const [ix, iz] = nearestNode(a.person.root.position);
          a.ix = ix; a.iz = iz; node(ix, iz, a.target);
          a.person.setPose('walk');
        }
      } else if (a.state === 'leave') {
        if (stepTo(a.person.root, a.target, 1.4, dt)) {
          // walks away for a while and then looks for another free bench
          a.state = 'stroll'; a.left = 3 + Math.floor(r() * 4); a.dx = a.dz = 0; nextNode(a);
        }
      } else if (a.state === 'stroll') {
        if (stepTo(a.person.root, a.target, 1.4, dt)) {
          if (--a.left <= 0) {
            const here = a.person.root.position;
            const free = seats.filter((s) => !s.taken && s.pos.distanceTo(here) < 60);
            if (free.length) { a.goal = pick(free, r); a.goal.taken = a; a.state = 'toSeat'; a.target.copy(a.goal.pos); }
            else { a.left = 3; nextNode(a); }
          } else nextNode(a);
        }
      } else if (a.state === 'toSeat') {
        if (stepTo(a.person.root, a.target, 1.4, dt)) { sitDown(a, a.goal); a.timer = 25 + r() * 60; }
      }
      if (['sit', 'leave', 'stroll', 'toSeat'].includes(a.state)) tick(a, dt, t);
    }
    // groups: they look at each other, gesture, and some laugh
    for (const g of groups) for (const a of g.members) {
      if (a.state && a.state !== 'ok') continue;
      a.person.lookTarget = g.center;
      if ((a.talk -= dt) <= 0) { a.talk = 4 + r() * 7; if (r() < 0.4) a.person.playOnce?.('dance', { upper: true }); }
      tick(a, dt, t);
    }
    for (const a of all) if (a.kind === 'chat' && !(a.state && a.state !== 'ok') && !groups.some((g) => g.members.includes(a))) tick(a, dt, t);
    // sellers: now and then they call out to people
    for (const a of vendors) {
      if (a.state && a.state !== 'ok') continue;
      if ((a.call -= dt) <= 0) { a.call = 6 + r() * 9; a.person.playOnce?.('dance', { upper: true }); }
      tick(a, dt, t);
    }
    // bikes
    if (!playing) for (const a of bikes) {
      const g = a.v.g;
      const tgt = a.pts[0];
      if (!tgt) planBike(a);
      else {
        const dx = tgt.x - g.position.x, dz = tgt.z - g.position.z, d = Math.hypot(dx, dz), s = a.speed * dt;
        if (d <= s) { g.position.x = tgt.x; g.position.z = tgt.z; a.pts.shift(); if (!a.pts.length) planBike(a); }
        else { g.position.x += (dx / d) * s; g.position.z += (dz / d) * s; g.rotation.y += wrap(Math.atan2(dx, dz) - g.rotation.y) * Math.min(1, dt * 7); }
      }
      g.position.y = Y0 + (theme === 'space' ? 0.15 + Math.sin(t * 3 + a.speed) * 0.06 : 0);
      for (const w of a.v.wheels) w.rotation.x += dt * a.speed * 3;
      a.person.root.position.set(g.position.x, g.position.y + (theme === 'space' ? 0.5 : 0.18), g.position.z);
      a.person.root.rotation.y = g.rotation.y;
      tick(a, dt, t);
    }
    // bus
    if (bus) {
      const st = stops[bus.nextStop];
      let ahead = st.at - (bus.s % bus.total);
      if (ahead < -1) ahead += bus.total;
      if (bus.wait > 0) {
        bus.wait -= dt;
        bus.speed = 0;
        if (bus.wait <= 0) bus.nextStop = (bus.nextStop + 1) % stops.length;
        // when it stops: those waiting get on and others get off
        if (!bus.swapped && bus.wait < 2.2) {
          bus.swapped = true;
          for (const w of st.waiting) if (w.state === 'ok' || !w.state) { w.person.root.visible = r() < 0.5; }
        }
      } else {
        const target = ahead < 14 ? Math.max(0.8, ahead * 0.5) : 7;
        bus.speed += (target - bus.speed) * Math.min(1, dt * 1.5);
        bus.s += bus.speed * dt;
        if (ahead < 0.4) { bus.wait = 4.5; bus.swapped = false; }
      }
      const m = bus.mesh;
      busPos(bus.s, _p);
      busPos(bus.s + 3, _v);
      m.position.set(_p.x, T.vehicleY ?? 0.08, _p.z);
      const yaw = Math.atan2(_v.x - _p.x, _v.z - _p.z);
      m.rotation.y += wrap(yaw - m.rotation.y) * Math.min(1, dt * 5);
      m.userData.tick?.(bus.speed * dt, dt);
      m.userData.horse?.userData.tick?.(bus.speed * dt, dt);
      if (theme === 'space') m.position.y = 1.4 + Math.sin(t * 2) * 0.1;
      bus.mover.x = m.position.x; bus.mover.z = m.position.z;
      const ax = Math.abs(Math.sin(m.rotation.y)) > 0.7;
      bus.mover.hx = ax ? 3.6 : 1.2; bus.mover.hz = ax ? 1.2 : 3.6;
      // those waiting reappear after a while
      if (!playing) for (const s of stops) for (const w of s.waiting) if (!w.person.root.visible && (!w.state || w.state === 'ok') && r() < dt * 0.05) w.person.root.visible = true;
    }
    for (const s of stops) for (const w of s.waiting) if (w.person.root.visible && (!w.state || w.state === 'ok')) tick(w, dt, t);
    // train: goes back and forth, stopping at the stations
    if (train) {
      const tr = train;
      if (tr.wait > 0) { tr.wait -= dt; }
      else {
        const x = tr.g.position.x;
        const next = tr.stations.filter((sx) => (sx - x) * tr.dir > 0.5).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0];
        const end = tr.dir > 0 ? tr.x1 : tr.x0;
        const goal = next ?? end;
        const left = Math.abs(goal - x);
        const want = left < 25 ? Math.max(0.6, left * 0.5) : 14;
        tr.speed += (want - tr.speed) * Math.min(1, dt * 1.2);
        tr.g.position.x += tr.dir * Math.min(left, tr.speed * dt);
        if (left < 0.3) { tr.wait = next != null ? 5 : 3; tr.speed = 0; if (next == null) tr.dir *= -1; }
      }
    }
    if (players.length) {
      const pt = data.pitch, bp = pt.ball.position;
      for (const a of players) {
        const root = a.person.root;
        a.target.set(pt.x + bp.x + a.side * 1.6, Y0 + 0.05, pt.z + bp.z + (a.slot % 3 - 1) * 1.4);
        const close = stepTo(root, a.target, 3.0, dt);
        a.person.setPose(close ? 'stand' : 'run');
        tick(a, dt, t);
      }
    }
    updateFlocks(dt, t);
    updateDelivery(dt);
    updateTargets(dt, t);
  }

  // play mode: those walking on the pavements and the bikes hide (it has its own pedestrians);
  // people standing still, the bus, the train and the birds stay. On foot, with a shadow.
  function setPlay(on) {
    playing = on;
    for (const a of [...walkers, ...bikes]) { a.person.root.visible = !on; if (a.dog) { a.dog.g.visible = !on; a.dog.leash.visible = !on; } if (a.v) a.v.g.visible = !on; }
    for (const a of all) a.person.root.traverse((o) => { if (o.isMesh) o.castShadow = on; });
    if (on && delivery) { delivery.courier.root.visible = false; delivery.car.stunned = 0; delivery = null; }
    if (!on) for (const tg of targets) if (tg.state !== 'ok') restoreTarget(tg);
  }

  return {
    group, update, setPlay, targets, knock, scare,
    viaduct,
    get movers() { return bus ? [bus.mover] : []; },
    get count() { return all.length; },
  };
}
