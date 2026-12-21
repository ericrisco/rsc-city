// «Ciudad» → el campo de alrededor: la isla queda rodeada por un canal de mar con un puente por cada
// calle; luego colinas con campos de cultivo, bosques, lagos, granjas, gasolineras, pueblos con
// iglesia, aerogeneradores en las lomas y montañas nevadas a lo lejos.
import * as THREE from 'three';
import { fbm, smooth, lerp, rand, hash2 } from './noise.js';
import { template, rgb, mix, tintOf } from './geo.js';
import { boxGeo, cylGeo, icoGeo, coneGeo, Baker } from '../themes/urban/parts.js';
import { rectDist } from './roads.js';
import { birdFlocks, roofGeo, macroFeatures, townLayout, scatter, inZones, rail, post, skirt } from './common.js';

const C = {
  grass: rgb(0x9fcb78), grassDry: rgb(0xb7cf7c), grassDeep: rgb(0x86b862), forest: rgb(0x6d9e52),
  sand: rgb(0xeedfb6), sandWet: rgb(0xd9c596), rock: rgb(0x9a9690), rockDark: rgb(0x7f7b76), snow: rgb(0xf4f6f8),
  crops: [rgb(0xe3c96c), rgb(0xa9cf62), rgb(0xb08158), rgb(0xd7de7a), rgb(0xecd84f), rgb(0x8fc25e)],
  asphalt: rgb(0x5a5f69), asphaltHw: rgb(0x50555e), line: rgb(0xf4f1e8), yellow: rgb(0xf2c14e),
  concrete: rgb(0xc9c4ba), concreteDark: rgb(0x9d988f), rail: rgb(0xd8dbe0),
};

export function urbanBiome(seed, bounds) {
  const hills = fbm(seed + 1, 4), mount = fbm(seed + 2, 4), lakes = fbm(seed + 3, 3), forest = fbm(seed + 4, 3), farm = fbm(seed + 5, 3), dry = fbm(seed + 6, 2);
  const WATER = -2.85; // el mismo nivel que el mar del estilo

  function natural(x, z, d) {
    const amp = smooth(60, 650, d);
    let h = 1.6 + (hills(x * 0.0042, z * 0.0042) - 0.3) * (7 + 11 * amp);
    const m = 1 - Math.abs(mount(x * 0.0017, z * 0.0017) * 2 - 1);
    h += Math.max(0, m - 0.62) ** 1.6 * 420 * smooth(250, 900, d);
    const lk = lakes(x * 0.0032 + 7, z * 0.0032 - 3);
    if (lk < 0.36) h = lerp(h, WATER - 3, smooth(0.36, 0.3, lk) * smooth(160, 320, d));
    return h;
  }
  const forestK = (x, z) => forest(x * 0.006, z * 0.006);
  const farmK = (x, z) => farm(x * 0.0035 + 11, z * 0.0035);

  function ground(x, z, h, ny, d) {
    if (h < WATER + 0.35) return C.sandWet;
    if (h < WATER + 1.3 && d > 8) return C.sand;
    if (h > 46 + hills(x * 0.02, z * 0.02) * 10) return ny > 0.7 ? C.snow : C.rock;
    if (ny < 0.72) return ny < 0.6 ? C.rockDark : C.rock;
    const f = forestK(x, z);
    if (f > 0.56) return C.forest;
    if (h > 22) return mix(C.grassDeep, C.rock, smooth(22, 40, h) * 0.6);
    const fk = farmK(x, z);
    if (fk > 0.52 && f < 0.5 && d > 50) {
      // mosaico de parcelas (rejilla girada por zonas)
      const a = hash2(Math.floor(x / 300), Math.floor(z / 300), seed) * Math.PI;
      const u = x * Math.cos(a) + z * Math.sin(a), v = -x * Math.sin(a) + z * Math.cos(a);
      const fu = Math.floor(u / 44), fv = Math.floor(v / 30);
      // lindes: una franja de hierba entre parcelas
      if (u - fu * 44 < 3 || v - fv * 30 < 3) return C.grassDeep;
      return C.crops[Math.floor(hash2(fu, fv, seed + 9) * C.crops.length)];
    }
    return mix(C.grass, C.grassDry, dry(x * 0.01, z * 0.01) * 0.8);
  }

  // ---------- plantillas ----------
  const LEAF = [0x79bd66, 0x67ad5b, 0x8fcb70, 0x5a9e55];
  const tRound = (v) => template('u-tree-' + v, (b) => {
    b.cyl(0.18, 0.26, 1.6, 5, 0x8a6243, 0, 0.8, 0);
    b.add(icoGeo(1, 0), LEAF[v], 0, 2.5, 0, 0, 0, 0, 1.5, 1.35, 1.5);
    b.add(icoGeo(1, 0), LEAF[(v + 1) % 4], 0.5, 3.4, -0.3, 0.4, 0, 0, 0.9, 0.9, 0.9);
  });
  const tPine = () => template('u-pine', (b) => {
    b.cyl(0.14, 0.2, 1, 5, 0x7a5236, 0, 0.5, 0);
    b.add(coneGeo(1.5, 2.6, 7), 0x4f8f58, 0, 2.1, 0);
    b.add(coneGeo(1.1, 2.2, 7), 0x4a8653, 0, 3.4, 0, 0, 0.3, 0);
    b.add(coneGeo(0.7, 1.6, 7), 0x467f4e, 0, 4.5, 0);
  });
  const tBush = () => template('u-bush', (b) => { b.add(icoGeo(1, 0), 0x6fae5c, 0, 0.45, 0, 0, 0, 0, 0.9, 0.65, 0.9); });
  const tRock = () => template('u-rock', (b) => { b.add(icoGeo(1, 0), 0x9a958c, 0, 0.3, 0, 0.3, 0.5, 0.1, 1.2, 0.8, 1); });
  const tBale = () => template('u-bale', (b) => { b.cyl(0.6, 0.6, 1.1, 8, 0xe2c477, 0, 0.6, 0, 0, 0, Math.PI / 2); });
  const WALLS = [0xf3e7cf, 0xe9d7b5, 0xcfdde0, 0xd9e4c8, 0xf2d6c4, 0xf7f3ea];
  const ROOFS = [0xc0674a, 0x9f5a45, 0x5b6573, 0x6f4f3f, 0x4f6f78, 0xb5543c];
  const tHouse = (v) => template('u-house-' + v, (b) => {
    const w = 6, d = 5, h = 3.1;
    b.box(w + 0.3, 2, d + 0.3, 0xa39b8e, 0, -0.9, 0); // zócalo (tapa la pendiente)
    b.box(w, h, d, WALLS[v], 0, h / 2, 0);
    b.add(roofGeo(), ROOFS[v], 0, h, 0, 0, Math.PI / 2, 0, d + 0.8, 2.2, w + 0.6);
    const DOOR = [0x2f5d62, 0x8c2f39, 0x355070, 0x6b4f3a, 0x2a6f4e, 0x4a4e69][v];
    const TRIM = 0xfbf8f1, GLASS = 0x3d5566;
    // puerta con marco, escalón y tejadillo
    b.box(1.3, 2.15, 0.08, TRIM, 0.8, 1.05, d / 2 + 0.01);
    b.box(1, 1.9, 0.1, DOOR, 0.8, 0.95, d / 2 + 0.03);
    b.box(0.08, 0.08, 0.06, 0xd9b44a, 1.12, 0.95, d / 2 + 0.1);
    b.box(1.6, 0.18, 0.7, 0xb9b1a4, 0.8, 0.09, d / 2 + 0.35);
    b.box(1.7, 0.12, 0.9, ROOFS[v], 0.8, 2.25, d / 2 + 0.42, -0.18);
    // ventanas con marco blanco y alféizar (delante, a los lados y detrás)
    const win = (x, y, z, ry) => {
      const c = Math.cos(ry), sn = Math.sin(ry);
      const at = (dx, dz) => [x + dx * c + dz * sn, z - dx * sn + dz * c];
      const [fx, fz] = at(0, 0.01), [gx, gz] = at(0, 0.04), [sx2, sz2] = at(0, 0.1);
      b.box(1.3, 1.1, 0.06, TRIM, fx, y, fz, 0, ry);
      b.box(1.05, 0.85, 0.06, GLASS, gx, y, gz, 0, ry);
      b.box(0.06, 0.85, 0.07, TRIM, gx, y, gz, 0, ry);
      b.box(1.45, 0.08, 0.22, TRIM, sx2, y - 0.58, sz2, 0, ry);
    };
    win(-1.5, 1.75, d / 2, 0);
    win(2.25, 1.75, d / 2, 0);
    win(-1.2, 1.75, -d / 2, Math.PI);
    win(1.4, 1.75, -d / 2, Math.PI);
    for (const sz of [-1, 1]) { win(w / 2, 1.75, sz * 1.1, Math.PI / 2); win(-w / 2, 1.75, sz * 1.1, -Math.PI / 2); }
    // chimenea con remate
    b.box(0.6, 1.4, 0.6, 0x8c7f73, -1.6, h + 1.4, -0.6);
    b.box(0.75, 0.15, 0.75, 0x6f655c, -1.6, h + 2.15, -0.6);
  });
  const tBlock = (v) => template('u-block-' + v, (b) => {
    const fl = 3 + v, w = 10, d = 8, h = fl * 3;
    b.box(w + 0.3, 2, d + 0.3, 0x9d988f, 0, -0.9, 0);
    b.box(w, h, d, [0xece6da, 0xd7b48c, 0xc9805f][v % 3], 0, h / 2, 0);
    for (let f = 0; f < fl; f++) {
      b.box(w + 0.05, 0.9, d - 1.2, 0x4a5a68, 0, f * 3 + 1.7, 0);
      b.box(w - 1.2, 0.9, d + 0.05, 0x4a5a68, 0, f * 3 + 1.7, 0);
    }
    b.box(w + 0.4, 0.4, d + 0.4, 0x8f8a82, 0, h + 0.2, 0);
    b.box(2, 2.2, 0.15, 0x2e4057, 0, 1.1, d / 2 + 0.05);
  });
  const tChurch = () => template('u-church', (b) => {
    b.box(8.5, 2, 15, 0xa39b8e, 0, -0.9, 0);
    b.box(8, 6, 14, 0xefe7d6, 0, 3, -1);
    b.add(roofGeo(), 0x9f5a45, 0, 6, -1, 0, 0, 0, 9, 4, 14.4);
    b.box(4, 13, 4, 0xe5dcc8, 0, 6.5, 6.5);
    b.add(coneGeo(3, 6, 4), 0x5b6573, 0, 16, 6.5, 0, Math.PI / 4, 0);
    b.box(1.6, 3, 0.1, 0x6b4f3a, 0, 1.5, 8.55);
    b.box(1.2, 1.2, 0.1, 0xf2c14e, 0, 10.5, 8.55);
  });
  const tBarn = () => template('u-barn', (b) => {
    b.box(9.3, 2, 14.3, 0x8f7a68, 0, -0.9, 0);
    b.box(9, 5, 14, 0xb5463a, 0, 2.5, 0);
    b.add(roofGeo(), 0x5b6573, 0, 5, 0, 0, 0, 0, 10, 3.6, 14.8);
    b.box(4, 4, 0.1, 0xf4f1e8, 0, 2, 7.03);
    b.box(3.6, 3.6, 0.12, 0x8c2f39, 0, 2, 7.05);
  });
  const tSilo = () => template('u-silo', (b) => {
    b.cyl(2, 2, 12, 10, 0xd6dbe0, 0, 5.5, 0);
    b.add(domeGeoFix(), 0xa9b3bd, 0, 11.5, 0, 0, 0, 0, 2.05, 1.6, 2.05);
    for (const y of [2, 5, 8]) b.cyl(2.05, 2.05, 0.2, 10, 0x9aa4ae, 0, y, 0);
  });
  const tPetrol = () => template('u-petrol', (b) => {
    b.box(22, 0.2, 16, 0xc9c4ba, 0, 0.05, 0); // explanada
    for (const [x, z] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) b.cyl(0.25, 0.25, 4.8, 6, 0xf4f1e8, x, 2.4, z);
    b.box(11, 0.7, 9, 0xf4f1e8, 0, 5.1, 0);
    b.box(11.1, 0.35, 9.1, 0xe63946, 0, 5.0, 0);
    for (const x of [-2.2, 2.2]) { b.box(0.8, 1.5, 1.6, 0xe9ecef, x, 0.85, 0); b.box(0.82, 0.3, 1.62, 0xe63946, x, 1.4, 0); }
    b.box(8, 3.6, 5, 0xf2ece1, 0, 1.8, -7.5); // tienda
    b.box(8.2, 0.6, 5.2, 0xe63946, 0, 3.6, -7.5);
    b.box(7, 1.8, 0.08, 0x4a6a80, 0, 1.6, -4.96);
    b.cyl(0.18, 0.18, 7, 6, 0x8d99ae, 9, 3.5, 6);
    b.box(2.6, 2.2, 0.4, 0xe63946, 9, 7.4, 6);
    b.box(2.2, 1.4, 0.42, 0xf4f1e8, 9, 7.3, 6);
  });
  const tTower = () => template('u-turbine', (b) => {
    b.cyl(0.55, 1.05, 34, 8, 0xf2f4f6, 0, 17, 0);
    b.box(1.6, 1.6, 4, 0xf2f4f6, 0, 34.6, -0.6);
    b.cyl(1.6, 1.8, 1, 8, 0xd7dbe0, 0, 0.3, 0);
  });
  let rotorGeo = null;
  const rotor = () => {
    if (!rotorGeo) {
      const b = new Baker();
      b.add(coneGeo(0.6, 1.4, 8), 0xf2f4f6, 0, 0, 0.5, Math.PI / 2);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2;
        b.add(boxGeo(0.9, 15, 0.25), 0xf7f8fa, Math.sin(a) * 7.8, Math.cos(a) * 7.8, 0, 0, 0, -a);
      }
      rotorGeo = b.geometry();
    }
    return rotorGeo;
  };

  // ---------- rasgos por macro-celda ----------
  const feats = macroFeatures(170, 31, seed, (mi, mj, x, z, r) => {
    const d = rectDist(bounds, x, z);
    if (d < 90) return null;
    const h = natural(x, z, d);
    if (h < WATER + 1.5) return null;
    const roll = r();
    if (h > 9 && h < 40 && roll < 0.55) return { type: 'wind', x, z, r: 46, n: 3 + Math.floor(r() * 3), ry: 0.7 + r() * 0.3 };
    if (farmK(x, z) > 0.5 && roll < 0.6) return { type: 'farm', x, z, r: 24, ry: r() * Math.PI * 2 };
    return null;
  });
  const townCache = new Map();
  const town = (ctx, n) => {
    if (!townCache.has(n.key)) townCache.set(n.key, n.r < 0.42 ? townLayout(ctx, n, { start: 16, len: 90 + n.r * 140, spacing: 12, setback: 3.5, rad: 4.2, p: 0.8 }) : []);
    return townCache.get(n.key);
  };

  function* populate(ctx) {
    const { props, r, x0, z0, size } = ctx;
    const zones = feats.near(x0, z0, x0 + size, z0 + size, 10).filter((f) => ctx.gap(f.x, f.z) > f.r * 0.5 + 6);
    // pueblos (nodos cercanos con casas) bloquean bosque
    const townZones = [];
    for (let i = Math.floor(x0 / 230) - 1; i <= Math.floor((x0 + size) / 230) + 1; i++) for (let j = Math.floor(z0 / 230) - 1; j <= Math.floor((z0 + size) / 230) + 1; j++) {
      const n = ctx.net.node(i, j);
      if (n.ok && n.r < 0.42 && Math.abs(n.x - (x0 + size / 2)) < 300 && Math.abs(n.z - (z0 + size / 2)) < 300) townZones.push({ x: n.x, z: n.z, r: 80 + n.r * 140, n });
    }
    yield;
    // --- pueblos ---
    for (const tz of townZones) {
      const blds = town(ctx, tz.n);
      for (const bl of blds) {
        if (!ctx.inChunk(bl.x, bl.z)) continue;
        const y = ctx.H(bl.x, bl.z);
        const dc = Math.hypot(bl.x - tz.n.x, bl.z - tz.n.z);
        if (dc < 40 && bl.k < 0.3 && tz.n.r < 0.2 && ctx.gap(bl.x, bl.z) > 8.5) { props.stamp(tBlock(Math.floor(bl.k * 10) % 3), bl.x, y, bl.z, bl.ry); ctx.obst(bl.x, bl.z, 6.2); }
        else if (bl.k > 0.965 && ctx.gap(bl.x, bl.z) > 9) { props.stamp(tChurch(), bl.x, y, bl.z, bl.ry + Math.PI); ctx.obst(bl.x, bl.z, 7.5); }
        else {
          props.stamp(tHouse(Math.floor(bl.k * 6)), bl.x, y, bl.z, bl.ry);
          ctx.obst(bl.x, bl.z, 3.9);
          // jardín: un árbol detrás
          if (bl.k * 7 % 1 < 0.6) { const bx = bl.x - Math.sin(bl.ry) * 6, bz = bl.z - Math.cos(bl.ry) * 6; if (ctx.gap(bx, bz) > 3) { props.stamp(tRound(Math.floor(bl.k * 40) % 4), bx, ctx.H(bx, bz), bz, bl.k * 9, 0.9); ctx.obst(bx, bz, 0.7); } }
        }
      }
    }
    yield;
    // --- granjas y parques eólicos ---
    for (const f of zones) {
      const fr = rand(f.seed);
      if (f.type === 'farm' && ctx.inChunk(f.x, f.z)) {
        const y = ctx.H(f.x, f.z);
        props.stamp(tBarn(), f.x, y, f.z, f.ry); ctx.obst(f.x, f.z, 7.5);
        const hx = f.x + Math.cos(f.ry) * 14, hz = f.z - Math.sin(f.ry) * 14;
        props.stamp(tHouse(Math.floor(fr() * 6)), hx, ctx.H(hx, hz), hz, f.ry); ctx.obst(hx, hz, 3.9);
        for (let k = 0; k < 2; k++) { const sx = f.x - Math.cos(f.ry) * (9 + k * 4.6), sz = f.z + Math.sin(f.ry) * (9 + k * 4.6) + 4; props.stamp(tSilo(), sx, ctx.H(sx, sz), sz, 0); ctx.obst(sx, sz, 2.2); }
        for (let k = 0; k < 7; k++) { const a = fr() * 6.28, dd = 18 + fr() * 14, bx = f.x + Math.cos(a) * dd, bz = f.z + Math.sin(a) * dd; if (ctx.gap(bx, bz) > 3) props.stamp(tBale(), bx, ctx.H(bx, bz), bz, fr() * 3); }
      }
      if (f.type === 'wind') {
        for (let k = 0; k < f.n; k++) {
          const tx = f.x + (k - (f.n - 1) / 2) * 30 * Math.cos(f.ry + 1.4) + Math.sin(k * 2.1) * 6, tz = f.z + (k - (f.n - 1) / 2) * 30 * Math.sin(f.ry + 1.4);
          if (!ctx.inChunk(tx, tz) || ctx.gap(tx, tz) < 6 || ctx.wet(tx, tz)) continue;
          const y = ctx.H(tx, tz);
          props.stamp(tTower(), tx, y, tz, f.ry);
          ctx.obst(tx, tz, 1.4);
          const m = new THREE.Mesh(rotor(), ctx.mats.prop);
          m.position.set(tx + Math.sin(f.ry) * 1.9, y + 34.6, tz + Math.cos(f.ry) * 1.9);
          m.rotation.set(0, f.ry, k);
          m.castShadow = true;
          const sp = 0.9 + (k % 3) * 0.15;
          ctx.spin(m, (dt) => { m.rotation.z -= dt * sp; });
        }
      }
    }
    // --- gasolineras junto a las carreteras ---
    for (const road of ctx.roads) {
      if (!road.a || !road.b || road.kind === 'ring') continue;
      if (hash2(road.a.i * 7 + road.b.i, road.a.j * 7 + road.b.j, seed + 41) > 0.28) continue;
      const idx = Math.floor(road.n * 0.5);
      const tx = road.xs[idx + 1] - road.xs[idx - 1], tz = road.zs[idx + 1] - road.zs[idx - 1], l = Math.hypot(tx, tz) || 1;
      const off = road.halfW + 9;
      const x = road.xs[idx] + (tz / l) * off, z = road.zs[idx] - (tx / l) * off;
      if (!ctx.inChunk(x, z) || ctx.wet(x, z) || road.br[idx]) continue;
      const ry = Math.atan2(-tz / l, tx / l);
      props.stamp(tPetrol(), x, road.hs[idx] + 0.08, z, ry);
      ctx.obst(x, z, 4.6);
      ctx.obst(x - Math.sin(ry) * 7.5, z - Math.cos(ry) * 7.5, 4.2);
    }
    yield;
    // --- árboles, arbustos y rocas ---
    const allZones = zones.concat(townZones.map((t) => ({ x: t.x, z: t.z, r: t.r * 0.45 })));
    yield* scatter(ctx, 6.5, (x, z) => {
      const dc = ctx.d(x, z);
      if (dc < 4) return;
      const g = ctx.gap(x, z);
      if (g < 2.5) return;
      const f = forestK(x, z);
      const fk = farmK(x, z);
      const inForest = f > 0.56;
      const roll = r();
      let p = inForest ? 0.8 : fk > 0.52 ? 0.015 : 0.07;
      if (dc < 40) p *= 0.4;
      if (roll > p) { if (roll > 0.985 && !inForest) placeRock(x, z); return; }
      if (inZones(allZones, x, z, 2)) return;
      const y = ctx.H(x, z);
      if (y < WATER + 1.4) return;
      if (y > 44) { if (r() < 0.3) placeRock(x, z); return; }
      const s = 0.8 + r() * 0.6;
      const pine = y > 16 || (inForest && hash2(Math.floor(x / 60), Math.floor(z / 60), seed) < 0.4);
      if (pine) props.stamp(tPine(), x, y, z, r() * 6, s * 1.1, s * 1.1, s * 1.1, tintOf(r, 0.08));
      else if (!inForest && r() < 0.3) { props.stamp(tBush(), x, y, z, r() * 6, s, s, s, tintOf(r)); return; }
      else props.stamp(tRound(Math.floor(r() * 4)), x, y, z, r() * 6, s, s, s, tintOf(r, 0.1));
      ctx.obst(x, z, 0.55 * s);
    });
    function placeRock(x, z) {
      if (ctx.gap(x, z) < 3) return;
      const s = 0.6 + r() * 1.6, y = ctx.H(x, z);
      props.stamp(tRock(), x, y - 0.2, z, r() * 6, s, s * (0.6 + r() * 0.5), s);
      if (s > 1) ctx.obst(x, z, s * 0.9);
    }
  }

  // ---------- carreteras ----------
  const road = {
    color: (k) => (k === 'highway' || k === 'ring' ? C.asphaltHw : C.asphalt),
    junction: C.asphaltHw,
    marks(rd, mark, i) {
      const w = rd.halfW;
      if (rd.kind === 'highway' || rd.kind === 'ring') {
        mark(-0.12, 0.14, C.yellow, false); mark(0.12, 0.14, C.yellow, false);
        mark(-w / 2, 0.16, C.line, true); mark(w / 2, 0.16, C.line, true);
        mark(-w + 0.45, 0.16, C.line, false); mark(w - 0.45, 0.16, C.line, false);
      } else {
        mark(0, 0.14, C.line, true);
        mark(-w + 0.35, 0.12, C.line, false); mark(w - 0.35, 0.12, C.line, false);
      }
    },
    bridge({ road: rd, i, j, L0, R0, L1, R1, props, water }) {
      const ref = [(L0[0] + R1[0]) / 2, L0[1] - 0.4, (L0[2] + R1[2]) / 2];
      skirt(props, L0, L1, 0.9, C.concreteDark, ref);
      skirt(props, R0, R1, 0.9, C.concreteDark, ref);
      // panza
      props.quadOut([L0[0], L0[1] - 0.9, L0[2]], [L1[0], L1[1] - 0.9, L1[2]], [R1[0], R1[1] - 0.9, R1[2]], [R0[0], R0[1] - 0.9, R0[2]], C.concreteDark, [ref[0], ref[1] + 2, ref[2]]);
      rail(props, L0, L1, 0.75, 0.35, C.concrete);
      rail(props, R0, R1, 0.75, 0.35, C.concrete);
      if (i % 3 === 0) {
        const cx = (L0[0] + R0[0]) / 2, cz = (L0[2] + R0[2]) / 2;
        post(props, cx, cz, water - 4, L0[1] - 0.9, 1.6, C.concreteDark);
      }
    },
  };

  return {
    id: 'urban', water: WATER, waterColor: 0x4fb0c6,
    widths: { highway: 5.6, road: 3.6, ring: 5, exit: 3 },
    fade: { color: 0xbcd9ee, near: 260, far: 445 },
    natural, ground, populate, road,
    ambient: ({ group, mats }) => birdFlocks({ group, mats, color: 0x3a3d44, seed: seed + 1 }),
    // canal de mar alrededor de la isla: la ciudad sigue siendo una isla, unida por puentes
    nearCity(h, d) { const c = smooth(0.5, 6, d) * (1 - smooth(19, 28, d)); return lerp(h, -6.5, c); },
  };
}

let _dome = null;
function domeGeoFix() { return (_dome ||= new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)); }
export { cylGeo };
