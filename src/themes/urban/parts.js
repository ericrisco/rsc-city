// Piezas compartidas del estilo «Ciudad»: paleta, geometrías en caché, un «horneador»
// que funde muchas piezas en una sola malla con colores por vértice (1 draw call por coche,
// casa o farola) y utilidades de instanciado.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, rng, pick } from '../../kit.js';

export const U = {
  grass: 0xa3cf7f,
  grassDeep: 0x8fc06e,
  lawn: 0xadd585,
  earth: 0xc39467,
  earthDeep: 0x9b7253,
  sand: 0xf0e1bb,
  sandWet: 0xdcc89b,
  sea: 0x4fb0c6,
  shallow: 0x8fdbd6,
  asphalt: 0x575c66,
  asphaltPatch: 0x4f545d,
  line: 0xf4f1e8,
  yellow: 0xf2c14e,
  walk: 0xe6e0d4,
  kerb: 0xc9c1b2,
  plaza: 0xeee8dc,
  stone: 0xbab3a6,
  stoneDark: 0x8f8a82,
  path: 0xe0d5c0,
  hedge: 0x6fae5c,
  trunk: 0x8a6243,
  leaf: [0x79bd66, 0x67ad5b, 0x8fcb70, 0x5a9e55, 0xa3cf6c],
  autumn: [0xe0a458, 0xd97b4f],
  metal: 0x5d646e,
  metalLight: 0xc3c8ce,
  dark: 0x2e333c,
  white: 0xf7f4ee,
  wood: 0xc9925e,
  woodDark: 0x96663f,
  glass: 0x8fbfd3,
  glassCar: 0x2d4250,
  // torres: hormigón cálido, arenisca, ladrillo y pizarra
  concrete: [0xece6da, 0xe0d8c9, 0xd6cdbd, 0xf2ece1],
  masonry: [0xc9805f, 0xb96f53, 0xd7b48c, 0xe3cba3, 0xa9b3bd],
  curtain: [0xdfe3e7, 0xc8ced5, 0x9aa4ae],
  // casas
  houseWalls: [0xf3e7cf, 0xe9d7b5, 0xcfdde0, 0xd9e4c8, 0xf2d6c4, 0xf7f3ea, 0xe2d2e0],
  houseRoofs: [0xc0674a, 0x9f5a45, 0x5b6573, 0x6f4f3f, 0x4f6f78, 0xb5543c],
  doors: [0x2f5d62, 0x8c2f39, 0x2e4057, 0x6b4f3a, 0x3e6b48],
  cars: [0xd1495b, 0xedae49, 0x00798c, 0x30638e, 0xf4f1e8, 0x3d405b, 0xa7b0bd, 0x81b29a, 0xe07a5f, 0x22313f],
  accents: [0xe76f51, 0x2a9d8f, 0xe9c46a, 0x457b9d, 0xf4a261, 0x8ab17d, 0xc77d9a, 0x5c7aa8],
};

// ---------- geometrías en caché ----------
const geos = new Map();
const k3 = (a) => a.map((v) => (typeof v === 'number' ? v.toFixed(3) : v)).join(',');
export function boxGeo(w, h, d) {
  const k = 'b' + k3([w, h, d]);
  if (!geos.has(k)) geos.set(k, new THREE.BoxGeometry(w, h, d));
  return geos.get(k);
}
export function cylGeo(rt, rb, h, seg) {
  const k = 'c' + k3([rt, rb, h, seg]);
  if (!geos.has(k)) geos.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geos.get(k);
}
export function icoGeo(rad, detail = 0) {
  const k = 'i' + k3([rad, detail]);
  if (!geos.has(k)) geos.set(k, new THREE.IcosahedronGeometry(rad, detail));
  return geos.get(k);
}
export function coneGeo(rad, h, seg) {
  const k = 'k' + k3([rad, h, seg]);
  if (!geos.has(k)) geos.set(k, new THREE.ConeGeometry(rad, h, seg));
  return geos.get(k);
}

// malla con geometría compartida
export function bx(w, h, d, color, opts, shadow = false) {
  const m = new THREE.Mesh(boxGeo(w, h, d), typeof color === 'object' ? color : mat(color, opts));
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}
export function cy(rt, rb, h, seg, color, opts, shadow = false) {
  const m = new THREE.Mesh(cylGeo(rt, rb, h, seg), typeof color === 'object' ? color : mat(color, opts));
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

// ---------- horneador: muchas piezas → una malla con color por vértice ----------
const bakedMats = new Map();
export function bakedMat(opts = {}) {
  const k = JSON.stringify(opts);
  if (!bakedMats.has(k)) bakedMats.set(k, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, metalness: 0.02, ...opts }));
  return bakedMats.get(k);
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
export class Baker {
  constructor() { this.parts = []; }
  // geo, color, posición, giro (x,y,z) y escala
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz, 'YXZ'); // primero inclina, luego gira (guiñada fuera)
    _q.setFromEuler(_e);
    _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(_m);
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    _c.set(color);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.morphAttributes = {};
    this.parts.push(g);
    return this;
  }
  box(w, h, d, color, x, y, z, rx, ry, rz) { return this.add(boxGeo(w, h, d), color, x, y, z, rx, ry, rz); }
  cyl(rt, rb, h, seg, color, x, y, z, rx, ry, rz) { return this.add(cylGeo(rt, rb, h, seg), color, x, y, z, rx, ry, rz); }
  geometry() {
    const g = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return g;
  }
  mesh(material = bakedMat(), shadow = true) {
    const m = new THREE.Mesh(this.geometry(), material);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }
}

// ---------- instanciado ----------
const _o = new THREE.Object3D();
// items: [x, y, z, ry, sx, sy, sz, rx, rz]
export function inst(geo, material, items, { shadow = false, colors = null } = {}) {
  if (!items.length) return new THREE.Group();
  const im = new THREE.InstancedMesh(geo, material, items.length);
  items.forEach(([x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0], i) => {
    _o.position.set(x, y, z);
    _o.rotation.set(rx, ry, rz);
    _o.scale.set(sx, sy, sz);
    _o.updateMatrix();
    im.setMatrixAt(i, _o.matrix);
    if (colors) im.setColorAt(i, _c.set(colors[i]));
  });
  im.castShadow = shadow;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  return im;
}

// ---------- texturas ----------
function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let paveTex = null;
function paving() {
  if (paveTex) return paveTex;
  paveTex = canvasTex(256, (g, s) => {
    const r = rng(11);
    g.fillStyle = '#d9d4ca';
    g.fillRect(0, 0, s, s);
    const n = 8, q = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = 238 + Math.floor(r() * 14);
      g.fillStyle = `rgb(${v},${v - 2},${v - 7})`;
      g.fillRect(x * q + 1.5, y * q + 1.5, q - 3, q - 3);
    }
  });
  return paveTex;
}
const paveMats = new Map();
// baldosa clara para aceras y plazas (color = tinte)
export function paveMat(color, repeat) {
  const k = color + ':' + repeat;
  if (!paveMats.has(k)) {
    const t = paving().clone();
    t.needsUpdate = true;
    t.repeat.set(repeat, repeat);
    paveMats.set(k, new THREE.MeshStandardMaterial({ color, map: t, roughness: 0.9, metalness: 0 }));
  }
  return paveMats.get(k);
}
let asphaltTex = null;
export function asphaltMat() {
  if (!asphaltTex) {
    const t = canvasTex(256, (g, s) => {
      const r = rng(5);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, s, s);
      for (let i = 0; i < 2600; i++) {
        const v = 215 + Math.floor(r() * 40);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(r() * s, r() * s, 1 + r() * 2, 1 + r() * 2);
      }
    });
    t.repeat.set(1, 1);
    asphaltTex = new THREE.MeshStandardMaterial({ color: U.asphalt, map: t, roughness: 0.95, metalness: 0 });
  }
  return asphaltTex;
}

// ---------- árboles ----------
// tres siluetas: copa redonda, pino y ciprés
export function bakeTree(b, r, x, y, z, s = 1) {
  const kind = r();
  const leaf = r() < 0.08 ? pick(U.autumn, r) : pick(U.leaf, r);
  const rot = r() * Math.PI;
  if (kind < 0.6) {
    const th = (0.9 + r() * 0.4) * s;
    b.cyl(0.13 * s, 0.18 * s, th, 5, U.trunk, x, y + th / 2, z);
    const rad = (0.95 + r() * 0.3) * s;
    b.add(icoGeo(1, 0), leaf, x, y + th + rad * 0.7, z, 0, rot, 0, rad, rad * 0.95, rad);
    if (r() < 0.6) b.add(icoGeo(1, 0), leaf, x + 0.35 * s, y + th + rad * 1.35, z - 0.2 * s, 0.4, rot, 0, rad * 0.62, rad * 0.62, rad * 0.62);
  } else if (kind < 0.85) {
    const th = 0.6 * s;
    b.cyl(0.12 * s, 0.16 * s, th, 5, U.trunk, x, y + th / 2, z);
    const pine = 0x4f8f58;
    b.add(coneGeo(1.05 * s, 1.7 * s, 7), pine, x, y + th + 0.75 * s, z, 0, rot);
    b.add(coneGeo(0.78 * s, 1.4 * s, 7), pine, x, y + th + 1.6 * s, z, 0, rot + 0.3);
  } else {
    const th = 0.5 * s;
    b.cyl(0.1 * s, 0.13 * s, th, 5, U.trunk, x, y + th / 2, z);
    b.add(icoGeo(1, 0), 0x6aa65a, x, y + th + 1.4 * s, z, 0, rot, 0, 0.62 * s, 1.6 * s, 0.62 * s);
  }
}
export function makeTree(r, scale = 1) {
  const b = new Baker();
  bakeTree(b, r, 0, 0, 0, scale * (0.85 + r() * 0.35));
  const m = b.mesh();
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// arbusto redondo
export function bakeBush(b, r, x, y, z, s = 1) {
  b.add(icoGeo(1, 0), pick([U.hedge, 0x7cb867, 0x5e9b52], r), x, y + 0.4 * s, z, 0, r() * 3, 0, 0.6 * s, 0.5 * s, 0.6 * s);
}

// macetero de flores (cajón de madera con flores de colores)
export function bakeFlowerBed(b, r, x, y, z, w = 2, d = 0.9) {
  b.box(w, 0.4, d, U.woodDark, x, y + 0.2, z);
  b.box(w - 0.15, 0.08, d - 0.15, 0x6b4f3a, x, y + 0.42, z);
  const cols = [0xf28482, 0xf6bd60, 0xffffff, 0xcdb4db, 0xe76f51];
  const nx = Math.max(2, Math.round(w / 0.35));
  for (let i = 0; i < nx; i++) for (let j = 0; j < 2; j++) {
    b.add(icoGeo(0.16, 0), r() < 0.35 ? 0x6fae5c : pick(cols, r), x - w / 2 + 0.22 + (i * (w - 0.44)) / (nx - 1), y + 0.55, z + (j - 0.5) * (d * 0.45));
  }
}

// banco de parque mirando a +z
export function bakeBench(b, x, y, z, ry = 0) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  let [px, pz] = P(0, 0);
  b.box(1.8, 0.08, 0.5, U.wood, px, y + 0.48, pz, 0, ry);
  [px, pz] = P(0, -0.26);
  b.box(1.8, 0.4, 0.07, U.wood, px, y + 0.78, pz, -0.15, ry);
  for (const sx of [-0.75, 0.75]) { [px, pz] = P(sx, 0); b.box(0.08, 0.48, 0.5, U.dark, px, y + 0.24, pz, 0, ry); }
}
