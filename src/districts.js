// Districts around the HQ: houses and shops nearby, medium blocks and skyscrapers further away,
// squares with terraces, markets and a stadium. Everything is drawn by the active style (its towers, roofs,
// houses and parks) or by common parts tinted with the style's palette. Each lot is baked into
// a few meshes (same material = one mesh) and notes down the places for street life:
// benches and chairs to sit on, groups, stalls with a seller and bus stops.
import * as THREE from 'three';
import { T } from './theme.js';
import { mat, neon, pick } from './kit.js';
import { Baker, boxGeo, coneGeo, icoGeo, bakeTree, bakeFlowerBed } from './themes/urban/parts.js';
import { mergeStatic, mergeExceptAnimated, canonMat } from './merge.js';

const FLOOR_H = 2.6;
const HALF = 9.2; // usable half side of the lot (inside the pavement people walk on)

// palette of the common parts, per style
const PALS = {
  urban: {
    pave: 0xeee8dc, paveB: 0xd8d0c2, edge: 0xbab3a6, wood: 0xc9925e, dark: 0x2e333c, metal: 0x5d646e,
    awn: [0xe76f51, 0x2a9d8f, 0xe9c46a, 0x457b9d, 0xf4f1e8, 0xc77d9a], pitch: 0x6fae5c, pitchLine: 0xffffff,
    stand: 0xd8d0c2, seats: [0xd1495b, 0x30638e, 0xedae49, 0xf4f1e8], water: 0x7fc8e8, glow: 0xffe2a8,
    fill: [0xbab3a6, 0x8f969e, 0xc9b79c], floors: 1, crowd: [0xd1495b, 0x30638e, 0xf4f1e8, 0xedae49, 0x2a9d8f, 0x22313f],
  },
  medieval: {
    pave: 0xc6bba6, paveB: 0xa89e8c, edge: 0x7d7366, wood: 0x8a5a34, dark: 0x3a3632, metal: 0x3a3632,
    awn: [0xb3392f, 0x2f5f9e, 0xd9a72c, 0x3f7f4a, 0x7a3f8f, 0xe0d6c0], pitch: 0xb08a5a, pitchLine: 0xe9dcc0,
    stand: 0x8a5a34, seats: [0xb07a46, 0x8a5a34, 0x5a3b24], water: 0x4f8fa8, glow: 0xff9a3c,
    fill: [0xb3392f, 0x2f5f9e, 0x3f7f4a], floors: 0.45, crowd: [0xb3392f, 0x2f5f9e, 0xd9a72c, 0x3f7f4a, 0xe0d6c0, 0x5a3b24],
  },
  space: {
    pave: 0x3a4250, paveB: 0x2b313d, edge: 0x4a5363, wood: 0x9aa3b2, dark: 0x1a1f29, metal: 0x6b7484,
    awn: [0x38e1ff, 0xff8a3d, 0xa78bfa, 0x34d399, 0xf472b6, 0xe3e7ee], pitch: 0x121722, pitchLine: 0x38e1ff,
    stand: 0xe3e7ee, seats: [0x38e1ff, 0xa78bfa, 0xff8a3d, 0x9aa3b2], water: 0x38e1ff, glow: 0x38e1ff,
    fill: [0x5ad1ff, 0x8b5cf6, 0x2dd4bf], floors: 1, crowd: [0xe3e7ee, 0x38e1ff, 0xa78bfa, 0xff8a3d, 0x9aa3b2, 0x2b313d],
  },
  mars: {
    pave: 0xc9a88c, paveB: 0xa65a3a, edge: 0x55585e, wood: 0xd8ccb4, dark: 0x3a3c42, metal: 0x8d8f94,
    awn: [0xe0622a, 0x3fd6c8, 0xffc23d, 0xebe5d8, 0x6fb0ff, 0x86e36b], pitch: 0x86391f, pitchLine: 0xebe5d8,
    stand: 0xebe5d8, seats: [0xe0622a, 0x3a3c42, 0xebe5d8, 0x3fd6c8], water: 0xbfe6ff, glow: 0xffb56b,
    fill: [0xe0622a, 0x6d7077, 0xd8ccb4], floors: 0.85, crowd: [0xebe5d8, 0xe0622a, 0x3fd6c8, 0x3a3c42, 0xffc23d, 0x6fb0ff],
  },
};
export const pal = () => PALS[T.id] || PALS.urban;

// ---------- filler building: tower of the style + its roof, no office ----------
function filler(parent, x, z, W, floors, r, facing, life) {
  const g = new THREE.Group();
  const shell = new THREE.Group();
  g.add(shell);
  const style = T.tower({ shell, W, floors, accent: pick(pal().fill, r), r, FLOOR_H, project: null });
  for (const m of style.lit || []) life.litLocal.push(m);
  const lid = new THREE.Group();
  lid.position.y = 0.3 + floors * FLOOR_H;
  g.add(lid);
  T.roof(lid, { W, r, accent: pick(pal().fill, r), metal: { metalness: 0.35, roughness: 0.42 } });
  g.position.set(x, 0, z);
  g.rotation.y = facing;
  parent.add(g);
  return 0.3 + floors * FLOOR_H + 1.2;
}

// ---------- types of lot ----------
// each one gets the lot's group (origin at the centre, ground at y = 0) and returns local obstacles
function towers(g, r, ctx, life, { min, max, big }) {
  const k = pal().floors;
  const fl = () => Math.max(1, Math.round((min + r() * (max - min)) * k));
  const obs = [];
  if (big || r() < 0.3) {
    const W = 11 + r() * 5;
    const h = filler(g, 0, 0, W, Math.max(1, Math.round(fl() * 1.25)), r, r() < 0.5 ? 0 : Math.PI, life);
    obs.push([0, 0, W / 2 + 0.4, W / 2 + 0.4, h]);
    return obs;
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    if (r() < 0.12) { // a gap with trees
      const b = new Baker();
      for (let i = 0; i < 3; i++) bakeTree(b, r, sx * 4.6 + (r() - 0.5) * 4, 0, sz * 4.6 + (r() - 0.5) * 4, 0.8 + r() * 0.3);
      if (T.id === 'space' || T.id === 'mars') for (let i = 0; i < 3; i++) b.box(1.2, 0.5, 1.2, pal().edge, sx * 4.6 + (r() - 0.5) * 4, 0.25, sz * 4.6 + (r() - 0.5) * 4);
      g.add(b.mesh());
      continue;
    }
    const W = 6.4 + r() * 1.6;
    const h = filler(g, sx * 4.6, sz * 4.6, W, fl(), r, sz > 0 ? 0 : Math.PI, life);
    obs.push([sx * 4.6, sz * 4.6, W / 2 + 0.4, W / 2 + 0.4, h]);
  }
  return obs;
}

function houses(g, r, ctx, life) {
  const obs = [];
  for (const [dx, dz] of [[-5, -4.5], [5, -4.5], [-5, 5], [5, 5]]) {
    if (r() < 0.15) continue;
    const h = T.house(r);
    h.group.position.set(dx, 0, dz);
    h.group.rotation.y = dz < 0 ? Math.PI : 0;
    if (h.winMat) life.litLocal.push(h.winMat);
    g.add(h.group);
    obs.push([dx, dz, 2.9, 2.9, 4.5]);
  }
  return obs;
}

// square: ground, monument of the style, benches around, terrace with tables and trees
function plaza(g, r, ctx, life, lot, animated) {
  const P = pal();
  const b = new Baker();
  b.box(HALF * 2, 0.06, HALF * 2, P.pave, 0, 0.03, 0);
  for (let i = -3; i <= 3; i++) b.box(0.12, 0.065, HALF * 2, P.paveB, i * 2.6, 0.033, 0);
  b.cyl(4.2, 4.2, 0.08, 24, P.paveB, 0, 0.05, 0);
  const obs = [];
  // monument in the centre
  if (T.id === 'urban') {
    b.cyl(3.0, 3.2, 0.6, 20, P.edge, 0, 0.3, 0);
    b.cyl(2.7, 2.7, 0.1, 20, P.water, 0, 0.58, 0);
    b.cyl(0.35, 0.5, 1.6, 8, P.edge, 0, 1.2, 0);
    b.cyl(1.2, 0.9, 0.25, 12, P.edge, 0, 1.95, 0);
    b.cyl(0.18, 0.2, 0.9, 6, P.edge, 0, 2.5, 0);
    const jet = new THREE.Mesh(coneGeo(0.5, 1.4, 8), new THREE.MeshStandardMaterial({ color: 0xcfeefa, transparent: true, opacity: 0.6, roughness: 0.1 }));
    jet.position.y = 3.4; jet.userData.keep = true; g.add(jet);
    animated.push((dt, t) => { jet.scale.y = 1 + Math.sin(t * 4 + lot.x) * 0.15; });
  } else if (T.id === 'medieval') {
    b.cyl(1.6, 1.8, 0.9, 12, P.edge, 0, 0.45, 0); // well
    b.cyl(1.35, 1.35, 0.06, 12, P.water, 0, 0.85, 0);
    for (const s of [-1, 1]) b.box(0.18, 2.4, 0.18, P.wood, s * 1.4, 1.6, 0);
    b.box(3.2, 0.14, 0.2, P.wood, 0, 2.8, 0);
    for (const s of [-1, 1]) b.box(3.4, 0.1, 1.5, 0x5d6168, 0, 3.15, s * 0.55, s * 0.55);
    b.box(1.6, 0.9, 1.6, P.edge, 5.5, 0.45, -5.5); // pedestal with a statue
    b.cyl(0.35, 0.45, 1.5, 6, 0x9c9282, 5.5, 1.65, -5.5);
    b.add(icoGeo(0.38, 0), 0x9c9282, 5.5, 2.65, -5.5);
  } else if (T.id === 'space') {
    b.cyl(2.4, 2.8, 0.5, 16, P.edge, 0, 0.25, 0);
    b.cyl(0.6, 0.9, 1.4, 8, P.metal, 0, 1.2, 0);
    const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(P.glow).multiplyScalar(1.6), wireframe: true, toneMapped: false, transparent: true, opacity: 0.8 }));
    holo.position.y = 3.4; holo.userData.keep = true; g.add(holo);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.05, 4, 40), neon(0xff8a3d, 2));
    ring.rotation.x = Math.PI / 2; ring.position.y = 3.4; ring.userData.keep = true; g.add(ring);
    animated.push((dt) => { holo.rotation.y += dt * 0.6; holo.rotation.x += dt * 0.2; ring.rotation.z += dt * 0.9; });
  } else {
    // Mars: monument to the first landing (small rocket on a pedestal)
    b.cyl(2.2, 2.6, 0.7, 12, P.edge, 0, 0.35, 0);
    b.cyl(0.45, 0.55, 3.4, 10, 0xebe5d8, 0, 2.4, 0);
    b.add(coneGeo(0.45, 1.2, 10), 0xe0622a, 0, 4.7, 0);
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2; b.box(0.08, 1.0, 0.7, 0x3a3c42, Math.cos(a) * 0.55, 1.1, Math.sin(a) * 0.55, 0, -a); }
  }
  obs.push({ circle: true, x: 0, z: 0, r: 3.2, top: 5 });
  // benches facing the centre
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8, R = 6.0;
    const x = Math.cos(a) * R, z = Math.sin(a) * R, ry = Math.atan2(-x, -z);
    bench(b, x, z, ry, P);
    life.seats.push(seatAt(lot, x, z, ry, 0.5));
  }
  // terrace: tables with a parasol and chairs (corner)
  const tx = -6.2, tz = 6.2;
  for (let k = 0; k < 4; k++) {
    const x = tx + (k % 2) * 3.0, z = tz - Math.floor(k / 2) * 3.0;
    b.cyl(0.45, 0.45, 0.06, 10, P.wood, x, 0.76, z);
    b.cyl(0.05, 0.05, 0.74, 5, P.dark, x, 0.38, z);
    b.cyl(0.03, 0.03, 2.2, 4, P.dark, x, 1.5, z);
    b.add(coneGeo(1.2, 0.45, 8), pick(P.awn, r), x, 2.55, z);
    for (const [cx, cz] of [[0, -0.75], [0, 0.75]]) {
      b.box(0.42, 0.06, 0.42, P.metal, x + cx, 0.46, z + cz);
      b.box(0.42, 0.42, 0.05, P.metal, x + cx, 0.7, z + cz + (cz > 0 ? 0.2 : -0.2));
      life.seats.push(seatAt(lot, x + cx, z + cz + (cz > 0 ? 0.04 : -0.04), cz > 0 ? Math.PI : 0, 0.46, true));
    }
  }
  // trees in planters in the other corners
  for (const [x, z] of [[7.6, 7.6], [7.6, -7.6], [-7.6, -7.6]]) { b.box(1.2, 0.08, 1.2, 0x6b4f3a, x, 0.08, z); bakeTree(b, r, x, 0.08, z, 0.9); }
  g.add(b.mesh());
  life.spots.push(spotAt(lot, 3.5, -3.5), spotAt(lot, -3.8, 2.2), spotAt(lot, 5.2, 4.5));
  life.vendors.push(spotAt(lot, 7.2, 1.0, -Math.PI / 2));
  return obs;
}

function bench(b, x, z, ry, P) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  let [px, pz] = L(0, 0);
  b.box(1.8, 0.08, 0.5, P.wood, px, 0.46, pz, 0, ry);
  [px, pz] = L(0, -0.26);
  b.box(1.8, 0.4, 0.07, P.wood, px, 0.76, pz, -0.15, ry);
  for (const sx of [-0.75, 0.75]) { [px, pz] = L(sx, 0); b.box(0.08, 0.46, 0.5, P.dark, px, 0.23, pz, 0, ry); }
}
// place to sit (world): position, facing direction and seat height
function seatAt(lot, x, z, ry, h, terrace = false) {
  return { pos: new THREE.Vector3(lot.x + x, 0.26, lot.z + z), yaw: ry, h, terrace, taken: null };
}
function spotAt(lot, x, z, yaw = 0) {
  return { pos: new THREE.Vector3(lot.x + x, 0.26, lot.z + z), yaw, taken: null };
}

// market: two rows of stalls with awnings, crates and an aisle in between
function market(g, r, ctx, life, lot) {
  const P = pal();
  const b = new Baker();
  b.box(HALF * 2, 0.05, HALF * 2, P.paveB, 0, 0.025, 0);
  b.box(3.0, 0.055, HALF * 2, P.pave, 0, 0.028, 0);
  const obs = [];
  for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
    const x = side * 5.2, z = -6.6 + k * 4.4;
    const col = pick(P.awn, r);
    b.box(3.0, 0.9, 1.4, P.wood, x, 0.45, z); // counter
    for (let i = 0; i < 5; i++) b.add(icoGeo(0.22, 0), pick([0xe63946, 0xf4a261, 0x8ab17d, 0xe9c46a, 0xf1faee, 0x7aa64c], r), x - 1.1 + i * 0.55, 1.0, z + (r() - 0.5) * 0.6);
    for (const sx of [-1.4, 1.4]) for (const sz of [-0.65, 0.65]) b.box(0.08, 2.4, 0.08, P.dark, x + sx, 1.2, z + sz);
    b.box(3.3, 0.08, 1.9, col, x - side * 0.25, 2.45, z, 0, 0, side * 0.22);
    b.box(3.3, 0.35, 0.04, col, x - side * 1.15, 2.2, z);
    b.box(0.7, 0.5, 0.7, 0xa97b55, x + side * 1.2, 0.25, z + 0.9);
    if (T.id === 'space') b.add(boxGeo(3.0, 0.04, 0.04), P.glow, x, 0.92, z - side * 0 - 0.72);
    obs.push([x, z, 1.6, 0.8, 2.6]);
    life.vendors.push({ ...spotAt(lot, x + side * 1.3, z, side > 0 ? -Math.PI / 2 : Math.PI / 2), stall: true });
  }
  bakeFlowerBed(b, r, 0, 0, -HALF + 0.6, 2.6, 0.8);
  g.add(b.mesh());
  life.spots.push(spotAt(lot, 0.4, -3.0), spotAt(lot, -0.3, 2.6), spotAt(lot, 0.2, 6.8));
  return obs;
}

// stadium: pitch, stands on all four sides with a crowd (coloured instances that bounce) and floodlights
function stadium(g, r, ctx, life, lot, animated) {
  const P = pal();
  const b = new Baker();
  const L = 11, Wd = 7.6;
  b.box(HALF * 2, 0.05, HALF * 2, P.paveB, 0, 0.025, 0);
  b.box(L, 0.07, Wd, P.pitch, 0, 0.04, 0);
  const lc = P.pitchLine;
  for (const s of [-1, 1]) { b.box(L, 0.075, 0.08, lc, 0, 0.045, s * Wd / 2); b.box(0.08, 0.075, Wd, lc, s * L / 2, 0.045, 0); }
  b.box(0.08, 0.075, Wd, lc, 0, 0.045, 0);
  b.cyl(1.2, 1.2, 0.072, 20, P.pitch, 0, 0.046, 0);
  for (const s of [-1, 1]) { b.box(0.1, 1.0, 2.2, 0xffffff, s * (L / 2 + 0.1), 0.5, 0); b.box(0.1, 0.1, 2.2, 0xffffff, s * (L / 2 + 0.1), 1.0, 0); }
  // stands: 3 steps on each side
  const crowd = [];
  const tiers = 3;
  const sides = [
    { cx: 0, cz: -1, len: L + 5, off: Wd / 2 + 1.0 }, { cx: 0, cz: 1, len: L + 5, off: Wd / 2 + 1.0 },
    { cx: -1, cz: 0, len: Wd + 2, off: L / 2 + 1.0 }, { cx: 1, cz: 0, len: Wd + 2, off: L / 2 + 1.0 },
  ];
  for (const sd of sides) {
    for (let t = 0; t < tiers; t++) {
      const o = sd.off + t * 0.9, h = 0.55 + t * 0.6;
      if (sd.cz) b.box(sd.len, h, 0.9, P.stand, 0, h / 2, sd.cz * (o + 0.45));
      else b.box(0.9, h, sd.len, P.stand, sd.cx * (o + 0.45), h / 2, 0);
      const n = Math.floor(sd.len / 0.62);
      for (let i = 0; i < n; i++) {
        if (r() < 0.2) continue;
        const a = -sd.len / 2 + 0.31 + i * 0.62;
        const x = sd.cz ? a : sd.cx * (o + 0.5), z = sd.cz ? sd.cz * (o + 0.5) : a;
        crowd.push({ x, y: h + 0.25, z, c: pick(P.crowd, r), ph: r() * 6 });
      }
    }
  }
  // floodlights in the corners
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx * (L / 2 + 3.4), z = sz * (Wd / 2 + 3.4);
    b.cyl(0.12, 0.18, 7.5, 6, P.metal, x, 3.75, z);
    b.box(1.4, 0.8, 0.3, P.dark, x, 7.6, z, 0.5 * sz, 0);
    const lamp = new THREE.Mesh(boxGeo(1.2, 0.6, 0.05), neon(P.glow, 2.2));
    lamp.position.set(x, 7.6, z - sz * 0.17);
    lamp.rotation.x = 0.5 * sz;
    g.add(lamp);
  }
  g.add(b.mesh());
  // crowd: one instanced mesh that bounces (every 3 frames)
  const im = new THREE.InstancedMesh(boxGeo(0.34, 0.5, 0.3), mat(0xffffff), crowd.length);
  const head = new THREE.InstancedMesh(icoGeo(0.16, 0), mat(0xe8b894), crowd.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  const place = (t) => {
    crowd.forEach((p, i) => {
      const jump = Math.max(0, Math.sin(t * 5 + p.ph)) * (Math.sin(t * 0.7 + p.x * 0.1) > 0.3 ? 0.25 : 0.04);
      o.position.set(p.x, p.y + jump, p.z); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      o.position.y += 0.38; o.updateMatrix(); head.setMatrixAt(i, o.matrix);
    });
    im.instanceMatrix.needsUpdate = true; head.instanceMatrix.needsUpdate = true;
  };
  crowd.forEach((p, i) => im.setColorAt(i, c.setHex(p.c)));
  place(0);
  im.computeBoundingSphere(); head.computeBoundingSphere();
  g.add(im, head);
  // two players running after the ball
  const ball = new THREE.Mesh(icoGeo(0.22, 1), mat(0xffffff));
  ball.userData.keep = true;
  g.add(ball);
  let fr = 0;
  animated.push((dt, t) => {
    if (++fr % 3 === 0) place(t);
    ball.position.set(Math.sin(t * 0.8) * L * 0.38, 0.3 + Math.abs(Math.sin(t * 3)) * 0.8, Math.sin(t * 1.3) * Wd * 0.3);
  });
  life.pitch = { x: lot.x, z: lot.z, L: L * 0.8, W: Wd * 0.7, ball };
  return [[0, 0, HALF, HALF, 3]];
}

// park of the style (or whichever comes up) with groups of people
function park(g, r, ctx, life, lot, idx, animated) {
  const n0 = animated.length;
  const fac = T.facility({ ...lot, x: 0, z: 0 }, r, idx, animated);
  fac.position.set(0, 0, 0);
  g.add(fac);
  const top = new THREE.Box3().setFromObject(fac).max.y; // for whoever flies
  // what moves (fountains, antennas, swings…) stays apart; the rest is merged
  mergeExceptAnimated(fac, animated.slice(n0));
  fac.traverse((o) => { o.userData.keep = true; });
  life.spots.push(spotAt(lot, 6.5, 6.5), spotAt(lot, -6.5, -6.0));
  return [{ circle: true, x: 0, z: 0, r: 7.0, top }];
}

// ---------- laying out the districts ----------
// ring = distance (in lots) to the campus: 1 = low, 2 = medium, 3 = high
export function buildDistrict(ctx, lot, ring, idx, life) {
  const { r, animated } = ctx;
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const cap = Math.max(2, Math.min(18, Math.round((ctx.maxFloors || 6) * 0.55)));
  let obs = [];
  const kind = lot.kind;
  const lr = r;
  life.litLocal = [];
  if (kind === 'lowrise') obs = towers(g, lr, ctx, life, { min: 1, max: 2 });
  else if (kind === 'downtown') obs = towers(g, lr, ctx, life, { min: Math.max(2, cap * 0.4), max: cap });
  else if (kind === 'midrise') obs = towers(g, lr, ctx, life, { min: 1, max: Math.max(2, Math.min(6, cap * 0.45)) });
  else if (kind === 'houses') obs = houses(g, lr, ctx, life);
  else if (kind === 'plaza') obs = plaza(g, lr, ctx, life, lot, animated);
  else if (kind === 'market') obs = market(g, lr, ctx, life, lot);
  else if (kind === 'stadium') obs = stadium(g, lr, ctx, life, lot, animated);
  else obs = park(g, lr, ctx, life, lot, idx, animated);
  // few meshes per lot: fixed parts with the same material go together
  mergeStatic(g, { canonical: true });
  for (const m of life.litLocal) life.lit.add(canonMat(m)); // windows that light up at night
  ctx.group.add(g);
  // obstacles in world coordinates (for play mode)
  for (const o of obs) {
    if (o.circle) ctx.obstacles.push({ circle: true, x: lot.x + o.x, z: lot.z + o.z, r: o.r, top: o.top });
    else {
      const [x, z, hx, hz, h] = o;
      ctx.obstacles.push({ minX: lot.x + x - hx, maxX: lot.x + x + hx, minZ: lot.z + z - hz, maxZ: lot.z + z + hz, h });
    }
  }
  return g;
}

// what goes in each outer lot: a bit of everything, taller the further from the campus
export function planDistricts(lots, r) {
  const byRing = new Map();
  for (const l of lots) { if (!byRing.has(l.ring)) byRing.set(l.ring, []); byRing.get(l.ring).push(l); }
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  for (const [ring, list] of byRing) {
    shuffle(list);
    list.forEach((l, i) => {
      if (ring === 1) l.kind = i === 0 ? 'plaza' : i === 1 ? 'market' : ['park', 'houses', 'lowrise', 'houses', 'plaza'][i % 5];
      else if (ring === 2) l.kind = i === 0 ? 'stadium' : i === 1 ? 'market' : i % 7 === 2 ? 'plaza' : i % 3 === 0 ? 'park' : 'midrise';
      else l.kind = i % 6 === 1 ? 'park' : i % 6 === 4 ? 'plaza' : 'downtown';
    });
  }
}

export { canonMat };
