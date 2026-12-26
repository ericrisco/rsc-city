// "Café & flats" style: a sitcom block in warm afternoon light. Brownstone apartments with stoops and
// fire escapes, a coffee shop with an orange couch, a purple armchair and steam from the cups, yellow cabs,
// cast-iron street lamps and a skyline on the horizon. Inspired by the mood of the series; no logos or characters.
import * as THREE from 'three';
import { mat, neon, neonBox, rng, pick, at } from '../kit.js';
import { boxGeo, cylGeo, icoGeo, inst } from './urban/parts.js';
import { say } from '../i18n.js';

const LOT = 22, ROAD = 6;
const BRICK = [0xa35a3c, 0x8e4a33, 0xb86b4b, 0x9c5a46];
const TRIM = 0xf1e4cc, STONE = 0xcfc4b0, STOOP = 0xbfb5a4, SIDEWALK = 0xd8cbb3;
const ASPHALT = 0x3d4149, GRASS = 0x8fbf6a, WOOD = 0xa0764f, IRON = 0x1d2026;
const WARM = 0xffc27a, COUCH = 0xe0792b, PURPLE = 0x7a4ea0, CAB = 0xf6c343;
const DOORS = [0x2f6f5e, 0x7a3e7e, 0xc8402f, 0x2b4f8c];
const LEAVES = [0x5fb36a, 0x4fa35e, 0x7cc56f, 0x3f9455];
const CARS = [0x3a86ff, 0xef476f, 0x06d6a0, 0xffffff, 0x2b2d42];

// the skyline on the horizon: a strip of dark blue towers with warm windows, drawn once
function skylineTexture() {
  const r = rng(7);
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const g = c.getContext('2d');
  let x = 0;
  while (x < 1024) {
    const w = 24 + Math.floor(r() * 40), h = 30 + Math.floor(r() * 85);
    g.fillStyle = r() < 0.5 ? '#6f7a92' : '#596580';
    g.fillRect(x, 128 - h, w, h);
    for (let wy = 128 - h + 8; wy < 120; wy += 11) for (let wx = x + 5; wx < x + w - 5; wx += 8) {
      if (r() < 0.25) { g.fillStyle = '#ffd98a'; g.fillRect(wx, wy, 3, 4); }
    }
    x += w + 2;
  }
  return new THREE.CanvasTexture(c);
}

// soft clouds: radial blobs, drawn once
let blob = null;
function blobTexture() {
  if (blob) return blob;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.7)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  blob = new THREE.CanvasTexture(c);
  return blob;
}

// the sky: a warm sun, a few soft clouds that drift and the skyline along the horizon
function createFriendsSky() {
  const group = new THREE.Group();
  group.position.z = -4500;
  const r = rng(11);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTexture(), color: 0xffe2a8, transparent: true, depthWrite: false, fog: false }));
  sun.position.set(300, 190, 0);
  sun.scale.set(220, 220, 1);
  group.add(sun);
  const clouds = [];
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: blobTexture(), color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
    s.position.set((r() - 0.5) * 900, 120 + r() * 120, 0);
    s.scale.set(180 + r() * 120, 70 + r() * 30, 1);
    group.add(s);
    clouds.push({ o: s, v: 0.6 + r() * 0.6 });
  }
  const skyline = new THREE.Mesh(new THREE.PlaneGeometry(1120, 140), new THREE.MeshBasicMaterial({ map: skylineTexture(), transparent: true, fog: false, depthWrite: false }));
  skyline.position.set(0, -10, 0);
  group.add(skyline);
  return { group, clouds, bands: [skyline], update() {} };
}

// a street tree: a trunk and a round crown
function streetTree(r, s = 1) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(cylGeo(0.14, 0.2, 2.2, 6), mat(0x6b4a33));
  trunk.position.y = 1.1;
  g.add(trunk);
  const crown = new THREE.Mesh(icoGeo(1.6, 1), mat(pick(LEAVES, r), { flatShading: true }));
  crown.position.y = 3.2;
  crown.castShadow = true;
  g.add(crown);
  g.scale.setScalar(s);
  return g;
}

export default {
  id: 'friends',
  name: say('Café & flats'),
  icon: 'hands',
  css: 'linear-gradient(180deg, #f9b27c 0%, #ffd9a8 50%, #fff0da 100%)',
  lights: { hemi: [0xfff1dc, 0x8a6a4a, 1.25], rim: [0xffb27a, 0.45], sun: [0xffe2b8, 2.8], exposure: 1.0 },
  bloom: [0.3, 0.4, 1.0], // the warm windows and the lamps glow, the sunlit walls do not
  fog: null,
  backdrop: createFriendsSky,
  vehicleY: 0.08,
  hover: false,
  vehicleSpeed: 8,
  accents: [0x2f6f5e, 0x7a3e7e, 0xc8402f, 0x2b4f8c, 0xe0792b, 0xf6c343, 0x9b5de5, 0x3d8b7a],

  ground(ctx) {
    const { group, sw, sd } = ctx;
    // the island: sidewalk on top, stone on the sides
    const top = new THREE.Mesh(boxGeo(sw, 1.2, sd), [mat(STONE), mat(STONE), mat(SIDEWALK), mat(STONE), mat(STONE), mat(STONE)]);
    top.position.y = -0.6;
    top.receiveShadow = true;
    group.add(top);
    // the streets end in a warm haze, there is no sea here
    const haze = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), mat(0xd8b9a0));
    haze.rotation.x = -Math.PI / 2;
    haze.position.y = -3;
    group.add(haze);
  },

  // edge of the city: black iron railings all round, with a lamp on every corner. No way out.
  boundary(ctx) {
    const { group, sw, sd, r } = ctx;
    const posts = [], rails = [];
    const hx = sw / 2 - 0.35, hz = sd / 2 - 0.35;
    for (let x = -hx; x <= hx + 0.01; x += 2.2) posts.push([x, 0.75, hz], [x, 0.75, -hz]);
    for (let z = -hz + 2.2; z <= hz - 2.2; z += 2.2) posts.push([hx, 0.75, z], [-hx, 0.75, z]);
    for (const y of [1.28, 0.85]) {
      rails.push([0, y, hz, 0, sw - 0.7, 1, 1], [0, y, -hz, 0, sw - 0.7, 1, 1]);
      rails.push([hx, y, 0, Math.PI / 2, sd - 0.7, 1, 1], [-hx, y, 0, Math.PI / 2, sd - 0.7, 1, 1]);
    }
    group.add(inst(boxGeo(0.1, 1.0, 0.1), mat(IRON), posts));
    group.add(inst(boxGeo(1, 0.07, 0.07), mat(IRON, { metalness: 0.5, roughness: 0.4 }), rails));
    // a few cabs waiting on the far side of the railings
    for (let i = 0; i < 3; i++) {
      const cab = friendsVehicle(r);
      cab.position.set((r() - 0.5) * sw * 0.6, 0.08, sd / 2 + 6 + r() * 4);
      cab.rotation.y = Math.PI;
      group.add(cab);
    }
  },

  roads(ctx) {
    const { group, n, m, W, D, roadX, roadZ, lotX, lotZ } = ctx;
    const am = mat(ASPHALT, { roughness: 0.9 });
    for (let k = 0; k <= n; k++) group.add(at(new THREE.Mesh(boxGeo(ROAD, 0.1, D + ROAD), am), roadX(k), 0.05, 0));
    for (let k = 0; k <= m; k++) group.add(at(new THREE.Mesh(boxGeo(W + ROAD, 0.1, ROAD), am), 0, 0.051, roadZ(k)));
    // double yellow lines down every avenue and street, white zebra crossings
    const yellow = [], zebra = [];
    for (let k = 0; k <= n; k++) for (let j = 0; j < m; j++) for (const s of [-0.16, 0.16]) yellow.push([roadX(k) + s, 0.112, lotZ(j), 0, 1, 1, LOT - 5]);
    for (let k = 0; k <= m; k++) for (let i = 0; i < n; i++) for (const s of [-0.16, 0.16]) yellow.push([lotX(i), 0.112, roadZ(k) + s, Math.PI / 2, 1, 1, LOT - 5]);
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a), z = roadZ(b);
      for (const [dx, dz, vert] of [[0, -ROAD / 2 - 1.3, true], [0, ROAD / 2 + 1.3, true], [-ROAD / 2 - 1.3, 0, false], [ROAD / 2 + 1.3, 0, false]]) {
        if (Math.abs(x + dx) > W / 2 + ROAD / 2 - 1 || Math.abs(z + dz) > D / 2 + ROAD / 2 - 1) continue;
        for (let s = -2; s <= 2; s++) zebra.push(vert ? [x + s * 1.05, 0.113, z + dz, 0] : [x + dx, 0.113, z + s * 1.05, Math.PI / 2]);
      }
    }
    group.add(inst(boxGeo(0.07, 0.02, 1), mat(0xf2c230, { roughness: 0.6 }), yellow));
    group.add(inst(boxGeo(0.6, 0.02, 2.2), mat(0xf4f1e8), zebra));
  },

  // a row lot: sidewalk and a stoop strip; a plaza lot: a square of grass with a street tree
  lot(ctx, x, z, residential) {
    const g = ctx.group, r = ctx.r;
    const walk = new THREE.Mesh(boxGeo(LOT - 0.3, 0.26, LOT - 0.3), mat(SIDEWALK, { roughness: 0.9 }));
    walk.position.set(x, 0.13, z);
    walk.receiveShadow = true;
    g.add(walk);
    const inner = new THREE.Mesh(boxGeo(LOT - 3.4, 0.265, LOT - 3.4), mat(residential ? 0xc2ad8f : GRASS));
    inner.position.set(x, 0.1325, z);
    inner.receiveShadow = true;
    g.add(inner);
    for (const [tx, tz] of [[-LOT / 2 + 3.2, -LOT / 2 + 3.2], [LOT / 2 - 3.2, LOT / 2 - 3.2]]) {
      if (r() < 0.5) continue;
      const t = streetTree(r, 0.8);
      t.position.set(x + tx, 0.27, z + tz);
      g.add(t);
    }
  },

  // cast-iron lamps on every corner with a warm lantern. The crossings the campus swallowed have none.
  lamps(ctx) {
    const { group, n, m, W, D, roadX, roadZ } = ctx;
    const posts = [], lanterns = [];
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a) + ROAD / 2 + 0.55, z = roadZ(b) + ROAD / 2 + 0.55;
      if (x > W / 2 || z > D / 2 || ctx.skipNode?.(a, b)) continue;
      posts.push([x, 0.26 + 2.0, z]);
      lanterns.push([x, 0.26 + 4.1, z]);
    }
    group.add(inst(cylGeo(0.08, 0.12, 4.0, 6), mat(IRON), posts));
    group.add(inst(boxGeo(0.45, 0.5, 0.45), neon(WARM, 1.5), lanterns));
    return [];
  },

  // a brownstone: brick front, a stoop of three steps, a coloured door, cream trim and warm windows
  house(r) {
    const g = new THREE.Group();
    const w = 4.6, d = 4.2, h = 3.2;
    const brick = pick(BRICK, r), door = pick(DOORS, r);
    const body = new THREE.Mesh(boxGeo(w, h, d), mat(brick));
    body.position.y = 0.3 + h / 2;
    body.castShadow = body.receiveShadow = true;
    g.add(body);
    const cornice = new THREE.Mesh(boxGeo(w + 0.3, 0.3, d + 0.3), mat(TRIM));
    cornice.position.y = 0.3 + h + 0.15;
    g.add(cornice);
    // the stoop: three steps up to the door
    for (let i = 0; i < 3; i++) {
      const sh = 0.25 * (i + 1);
      const step = new THREE.Mesh(boxGeo(2.4, sh, 0.4), mat(STOOP));
      step.position.set(0, 0.3 + sh / 2, d / 2 + 0.2 + i * 0.4);
      g.add(step);
    }
    const doorMesh = new THREE.Mesh(boxGeo(1.0, 1.9, 0.12), mat(door));
    doorMesh.position.set(0, 0.3 + 0.75 + 0.95, d / 2 + 0.04);
    g.add(doorMesh);
    // a fire escape on the front of the upper floor
    const rail = new THREE.Mesh(boxGeo(2.6, 0.08, 0.9), mat(IRON));
    rail.position.set(0, 0.3 + 2.2, d / 2 + 0.45);
    g.add(rail);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x6b4a3a, roughness: 0.2, metalness: 0.2, emissive: WARM, emissiveIntensity: 0 });
    const frames = [];
    for (const yy of [0.3 + 1.5, 0.3 + 2.4]) for (const x of [-1.5, 1.5]) {
      frames.push([x, yy, d / 2 + 0.02, 0, 0.95, 0.9, 0.05]);
      frames.push([x, yy, -d / 2 - 0.02, Math.PI, 0.95, 0.9, 0.05]);
    }
    const panes = inst(boxGeo(1, 1, 1), winMat, frames);
    g.add(panes);
    // a flower box under each upper window
    for (const x of [-1.5, 1.5]) {
      const box = new THREE.Mesh(boxGeo(1.1, 0.25, 0.4), mat(IRON));
      box.position.set(x, 0.3 + 1.95, d / 2 + 0.2);
      g.add(box);
    }
    return { group: g, winMat, residents: new Set() };
  },

  // a yellow cab 6 times out of 10, a sedan otherwise. Faces +z.
  vehicle: (r) => friendsVehicle(r),

  // the café: a brick corner with a warm front window, a striped awning, a couch, an armchair and a
  // coffee table. The steam of the cups rises over the table.
  facility(lot, r, idx, animated) {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(boxGeo(14, 0.3, 12), mat(WOOD));
    deck.position.y = 0.15;
    deck.receiveShadow = true;
    g.add(deck);
    const backWall = new THREE.Mesh(boxGeo(12, 4.2, 0.5), mat(BRICK[0]));
    backWall.position.set(0, 2.4, -5.5);
    g.add(backWall);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(boxGeo(0.5, 4.2, 11), mat(BRICK[0]));
      side.position.set(s * 5.75, 2.4, 0);
      g.add(side);
    }
    const glass = new THREE.MeshStandardMaterial({ color: 0xffe2b0, roughness: 0.1, metalness: 0.2, emissive: WARM, emissiveIntensity: 0.9, transparent: true, opacity: 0.85 });
    const front = new THREE.Mesh(boxGeo(10.5, 2.6, 0.1), glass);
    front.position.set(0, 1.9, 5.8);
    g.add(front);
    // striped awning in front
    const stripes = [], other = [];
    for (let i = 0; i < 12; i++) (i % 2 ? other : stripes).push([-5.5 + i * 1.0 + 0.5, 4.2, 6.3, -0.35, 1, 1, 1]);
    g.add(inst(boxGeo(1.0, 0.12, 1.4), mat(0x2f6f5e), stripes));
    g.add(inst(boxGeo(1.0, 0.12, 1.4), mat(TRIM), other));
    // the couch (orange), an armchair (purple) and the coffee table with the cups
    const couch = new THREE.Group();
    couch.add(at(new THREE.Mesh(boxGeo(4.2, 0.9, 1.3), mat(COUCH)), 0, 0.75, 0));
    couch.add(at(new THREE.Mesh(boxGeo(4.2, 1.1, 0.35), mat(COUCH)), 0, 1.45, -0.5));
    for (const s of [-1, 1]) couch.add(at(new THREE.Mesh(boxGeo(0.35, 1.0, 1.3), mat(COUCH)), s * 2.1, 0.95, 0));
    couch.position.set(-2.2, 0.3, -3.2);
    g.add(couch);
    const chair = new THREE.Group();
    chair.add(at(new THREE.Mesh(boxGeo(1.6, 0.8, 1.5), mat(PURPLE)), 0, 0.7, 0));
    chair.add(at(new THREE.Mesh(boxGeo(1.6, 1.2, 0.35), mat(PURPLE)), 0, 1.3, -0.6));
    chair.position.set(3.6, 0.3, -2.8);
    chair.rotation.y = -Math.PI / 4;
    g.add(chair);
    const table = new THREE.Mesh(cylGeo(0.9, 0.9, 0.12, 20), mat(0x6b4a33));
    table.position.set(0.4, 1.1, -2.2);
    g.add(table);
    const leg = new THREE.Mesh(cylGeo(0.1, 0.1, 1.0, 6), mat(IRON));
    leg.position.set(0.4, 0.6, -2.2);
    g.add(leg);
    const cups = [[0.5, 1.25, -2.0], [0.9, 1.25, -2.5], [0.2, 1.25, -2.6]];
    g.add(inst(cylGeo(0.14, 0.12, 0.22, 10), mat(0xfff8ee), cups));
    // steam over the cups
    const steamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false });
    const puffs = cups.map(([x, , z], i) => {
      const p = new THREE.Mesh(icoGeo(0.18, 0), steamMat);
      p.position.set(x, 1.4, z);
      g.add(p);
      return { p, ph: i * 2.1, x, z };
    });
    // a neon sign on the roof of the café
    g.add(at(neonBox(4.2, 0.5, 0.1, WARM, 1.6), 0, 4.9, 5.9));
    animated.push((dt, t) => {
      for (const { p, ph, x, z } of puffs) {
        const k = (t * 0.25 + ph) % 1;
        p.position.set(x + Math.sin(t + ph) * 0.1, 1.4 + k * 1.6, z);
        p.scale.setScalar(0.6 + k * 0.8);
        steamMat.opacity = 0.3 * (1 - k);
      }
    });
    return g;
  },

  tree: (r, s) => streetTree(r, s),

  // brownstone blocks with fire escapes, warm windows and a shop front in the project's colour
  tower({ shell, W, floors, accent, r, FLOOR_H }) {
    const brick = pick(BRICK, r);
    const facade = mat(brick);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x5c4236, roughness: 0.2, metalness: 0.2, emissive: WARM, emissiveIntensity: 0.12 });
    const H = floors * FLOOR_H;
    if (floors > 0) shell.add(at(new THREE.Mesh(boxGeo(W, H, W), facade), 0, 0.3 + H / 2, 0));
    const e = W / 2 + 0.03, panes = [], landings = [], rails = [];
    for (let f = 1; f < floors; f++) {
      const y = 0.3 + f * FLOOR_H;
      for (const x of [-W / 4, W / 4]) panes.push([x, y + FLOOR_H * 0.5, e, 0, 0.9, FLOOR_H * 0.5, 0.06], [x, y + FLOOR_H * 0.5, -e, Math.PI, 0.9, FLOOR_H * 0.5, 0.06]);
      if (f % 2 === 1 && f > 0) {
        landings.push([0, y, W / 2 + 0.45, 0, W * 0.7, 0.08, 0.9]);
        rails.push([0, y + 0.5, W / 2 + 0.9, 0, W * 0.7, 0.8, 0.05]);
      }
    }
    if (panes.length) shell.add(inst(boxGeo(1, 1, 1), winMat, panes));
    if (landings.length) shell.add(inst(boxGeo(1, 1, 1), mat(IRON), [...landings, ...rails]));
    if (floors > 0) {
      // ground floor: a shop window in the project's colour as an awning
      const shop = new THREE.Mesh(boxGeo(W - 1.2, FLOOR_H * 0.6, 0.08), new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.1, metalness: 0.3, emissive: WARM, emissiveIntensity: 0.9 }));
      shop.position.set(0, 0.3 + FLOOR_H * 0.4, W / 2 + 0.05);
      shell.add(shop);
      const awning = new THREE.Mesh(boxGeo(W - 0.6, 0.18, 1.3), mat(accent));
      awning.position.set(0, 0.3 + FLOOR_H * 0.75, W / 2 + 0.6);
      awning.rotation.x = -0.15;
      shell.add(awning);
    }
    const trim = new THREE.Mesh(boxGeo(W + 0.3, 0.3, W + 0.3), mat(TRIM));
    trim.position.y = 0.3 + H + 0.15;
    shell.add(trim);
    return { facade, lit: [winMat] };
  },

  glass: { color: 0xffe0b0, opacity: 0.3, emissive: 0x6a4a20 },

  // a stretch of the HQ facade: a cream base, a warm glass front and a cream top, with dark mullions
  officeWall(len, { OFFICE_H, WALL_T, glassMat }) {
    const g = new THREE.Group();
    const base = new THREE.Mesh(boxGeo(len, 0.9, WALL_T), mat(TRIM));
    base.position.y = 0.45;
    g.add(base);
    const glass = new THREE.Mesh(boxGeo(len - 0.2, OFFICE_H - 1.35, 0.06), glassMat);
    glass.position.y = 0.9 + (OFFICE_H - 1.35) / 2;
    g.add(glass);
    const top = new THREE.Mesh(boxGeo(len, 0.45, WALL_T), mat(TRIM));
    top.position.y = OFFICE_H - 0.22;
    g.add(top);
    const nMul = Math.max(2, Math.floor(len / 1.8));
    const mullions = [];
    for (let i = 1; i < nMul; i++) mullions.push([-len / 2 + (len / nMul) * i, 0.9 + (OFFICE_H - 1.35) / 2, 0]);
    g.add(inst(boxGeo(0.1, OFFICE_H - 1.35, 0.14), mat(IRON), mullions));
    return g;
  },

  // the roof: tar, a parapet, a wooden water tank on legs, a chimney and a TV aerial
  roof(lid, { W, r }) {
    const tar = new THREE.Mesh(boxGeo(W + 0.3, 0.36, W + 0.3), mat(0x5a5550));
    tar.position.y = 0.18;
    tar.receiveShadow = true;
    lid.add(tar);
    const rim = 0.45, col = TRIM;
    for (const [x, z, w, d] of [[0, W / 2 + 0.05, W + 0.3, 0.2], [0, -W / 2 - 0.05, W + 0.3, 0.2], [W / 2 + 0.05, 0, 0.2, W + 0.3], [-W / 2 - 0.05, 0, 0.2, W + 0.3]]) {
      const p = new THREE.Mesh(boxGeo(w, rim, d), mat(col));
      p.position.set(x, 0.36 + rim / 2, z);
      lid.add(p);
    }
    const chimney = new THREE.Mesh(boxGeo(0.7, 1.4, 0.7), mat(BRICK[1]));
    chimney.position.set(-W / 3, 1.06, W / 3);
    lid.add(chimney);
    const aerial = new THREE.Mesh(cylGeo(0.04, 0.04, 2.4, 5), mat(IRON));
    aerial.position.set(W / 3, 1.56, -W / 3);
    lid.add(aerial);
    if (r() < 0.6) {
      const x = W / 4, z = -W / 4;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const leg = new THREE.Mesh(boxGeo(0.12, 1.4, 0.12), mat(IRON));
        leg.position.set(x + sx * 0.8, 1.06, z + sz * 0.8);
        lid.add(leg);
      }
      const tank = new THREE.Mesh(cylGeo(1.15, 1.15, 1.8, 12), mat(WOOD));
      tank.position.set(x, 2.6, z);
      lid.add(tank);
      const cap = new THREE.Mesh(cylGeo(0, 1.3, 0.8, 12), mat(0x3a2a22));
      cap.position.set(x, 3.8, z);
      lid.add(cap);
    }
    return new THREE.Vector3(-W / 2 + 0.9, 1.25, W / 2 - 0.9);
  },
};

// a cab (6 out of 10) or a sedan, facing +z, with its origin on the ground
function friendsVehicle(r) {
  const g = new THREE.Group();
  const cab = r() < 0.6;
  const paint = cab ? CAB : pick(CARS, r);
  const body = new THREE.Mesh(boxGeo(1.6, 0.7, 3.4), mat(paint));
  body.position.y = 0.6;
  body.castShadow = true;
  g.add(body);
  const cabin = new THREE.Mesh(boxGeo(1.4, 0.55, 1.9), mat(0x2a3446, { roughness: 0.2, metalness: 0.4 }));
  cabin.position.set(0, 1.2, -0.2);
  g.add(cabin);
  if (cab) {
    const sign = neonBox(0.6, 0.2, 0.3, 0xffffff, 1.2);
    sign.position.set(0, 1.6, -0.2);
    g.add(sign);
  }
  for (const z of [1.1, -1.1]) for (const x of [-0.85, 0.85]) {
    const wheel = new THREE.Mesh(cylGeo(0.36, 0.36, 0.3, 10), mat(0x18191d));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x, 0.36, z);
    g.add(wheel);
  }
  return g;
}
