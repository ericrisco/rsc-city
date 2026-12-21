// «Medieval» → la comarca: la villa amurallada queda rodeada por un foso con puentes de madera en
// cada calle; fuera, prados, bosques, granjas con campos, molinos de viento que giran, aldeas con
// capilla, ruinas, castillos en lo alto de las colinas y ríos con puentes de madera.
import * as THREE from 'three';
import { fbm, smooth, lerp, rand, hash2 } from './noise.js';
import { template, rgb, mix, tintOf } from './geo.js';
import { boxGeo, icoGeo, coneGeo, Baker } from '../themes/urban/parts.js';
import { rectDist } from './roads.js';
import { birdFlocks, roofGeo, macroFeatures, townLayout, scatter, inZones, rail, post, skirt } from './common.js';

const M = {
  grass: rgb(0x8fb35a), grassDry: rgb(0xa9b862), grassDark: rgb(0x759a49), meadow: rgb(0x7fa452), forest: rgb(0x5f8a3e),
  dirt: rgb(0xb08a5a), dirtDark: rgb(0x8a6a44), mud: rgb(0x9a7a50), rock: rgb(0x9c9282), rockDark: rgb(0x7d7366), snow: rgb(0xf1ece2),
  crops: [rgb(0xd9b55a), rgb(0xc9a44a), rgb(0x9aa84e), rgb(0xa47c4c), rgb(0xe0c46a), rgb(0x8fa148)],
  road: rgb(0xb5926a), roadHw: rgb(0xa99a84), wood: rgb(0x7a5232), woodDark: rgb(0x4a3020), stone: rgb(0xb9ae9c),
};

export function medievalBiome(seed, bounds) {
  const hills = fbm(seed + 1, 4), mount = fbm(seed + 2, 4), river = fbm(seed + 3, 3), forest = fbm(seed + 4, 3), farm = fbm(seed + 5, 3), tint = fbm(seed + 6, 2);
  const WATER = -1.6;

  function riverK(x, z, d) {
    const v = Math.abs(river(x * 0.0021 + 3, z * 0.0021 - 7) - 0.5);
    return (1 - smooth(0.012, 0.03, v)) * smooth(110, 240, d);
  }
  function natural(x, z, d) {
    const amp = smooth(60, 600, d);
    let h = 1.4 + (hills(x * 0.0045, z * 0.0045) - 0.3) * (8 + 18 * amp);
    const m = 1 - Math.abs(mount(x * 0.0016, z * 0.0016) * 2 - 1);
    h += Math.max(0, m - 0.6) ** 1.5 * 300 * smooth(250, 900, d);
    const rk = riverK(x, z, d);
    if (rk > 0) h = lerp(h, WATER - 2.4, rk);
    return h;
  }
  const forestK = (x, z) => forest(x * 0.0065, z * 0.0065);
  const farmK = (x, z) => farm(x * 0.004 + 11, z * 0.004);

  function ground(x, z, h, ny, d) {
    if (h < WATER + 0.3) return M.mud;
    if (h < WATER + 0.9 && d > 14) return M.dirt;
    if (h > 40 + tint(x * 0.02, z * 0.02) * 10) return ny > 0.72 ? M.snow : M.rock;
    if (ny < 0.74) return ny < 0.6 ? M.rockDark : M.rock;
    const f = forestK(x, z);
    if (f > 0.55) return M.forest;
    if (h > 20) return mix(M.grassDark, M.rock, smooth(20, 36, h) * 0.6);
    const fk = farmK(x, z);
    if (fk > 0.54 && f < 0.5 && d > 40) {
      // campos en franjas largas (openfield)
      const a = hash2(Math.floor(x / 260), Math.floor(z / 260), seed) * Math.PI;
      const u = x * Math.cos(a) + z * Math.sin(a), v = -x * Math.sin(a) + z * Math.cos(a);
      const fu = Math.floor(u / 70), fv = Math.floor(v / 14);
      if (u - fu * 70 < 3) return M.grassDark;
      return M.crops[Math.floor(hash2(fu, fv, seed + 9) * M.crops.length)];
    }
    return mix(M.grass, M.grassDry, tint(x * 0.012, z * 0.012) * 0.9);
  }

  // ---------- plantillas ----------
  const LEAF = [0x5f8f3e, 0x6e9e45, 0x557f38, 0x7aa64c];
  const tOak = (v) => template('m-oak-' + v, (b) => {
    b.cyl(0.25, 0.35, 1.8, 5, 0x6b4a2e, 0, 0.9, 0);
    b.add(icoGeo(1, 0), LEAF[v], 0, 2.8, 0, 0, 0, 0, 1.9, 1.4, 1.9);
    b.add(icoGeo(1, 0), LEAF[(v + 1) % 4], -0.7, 3.6, 0.4, 0.3, 0, 0, 1.1, 1, 1.1);
    b.add(icoGeo(1, 0), LEAF[(v + 2) % 4], 0.8, 3.3, -0.3, 0.2, 0, 0, 1, 0.9, 1);
  });
  const tPine = () => template('m-pine', (b) => {
    b.cyl(0.14, 0.22, 1.2, 5, 0x5a3b24, 0, 0.6, 0);
    b.add(coneGeo(1.6, 3, 6), 0x3f6e3a, 0, 2.4, 0);
    b.add(coneGeo(1.1, 2.5, 6), 0x3a6636, 0, 3.9, 0, 0, 0.4, 0);
    b.add(coneGeo(0.6, 1.8, 6), 0x375f33, 0, 5.2, 0);
  });
  const tBush = () => template('m-bush', (b) => { b.add(icoGeo(1, 0), 0x6a9444, 0, 0.45, 0, 0, 0, 0, 1, 0.7, 1); });
  const tRock = () => template('m-rock', (b) => { b.add(icoGeo(1, 0), 0xa89e8c, 0, 0.3, 0, 0.3, 0.5, 0.1, 1.2, 0.8, 1); });
  const tStack = () => template('m-hay', (b) => { b.cyl(1.1, 1.3, 1.2, 7, 0xd1ad66, 0, 0.6, 0); b.add(coneGeo(1.15, 1.5, 7), 0xc9a25a, 0, 1.95, 0); });
  const PLASTER = [0xf0e4c8, 0xe9dcc0, 0xf3ead6, 0xe5d3b0];
  const THATCH = [0xc9a25a, 0xbf9650, 0xd1ad66];
  const tCottage = (v) => template('m-cot-' + v, (b) => {
    const w = 6.5, d = 5, h = 2.8;
    b.box(w + 0.4, 2, d + 0.4, 0x8a8070, 0, -0.9, 0);
    b.box(w, h, d, PLASTER[v % 4], 0, h / 2, 0);
    for (const x of [-w / 2 + 0.1, 0, w / 2 - 0.1]) b.box(0.22, h, 0.12, 0x5a3b24, x, h / 2, d / 2 + 0.02);
    b.box(w, 0.22, 0.12, 0x5a3b24, 0, h - 0.1, d / 2 + 0.02);
    b.add(roofGeo(), THATCH[v % 3], 0, h - 0.1, 0, 0, Math.PI / 2, 0, d + 1.4, 2.8, w + 1);
    b.box(1, 1.8, 0.12, 0x4a2f1c, 1.4, 0.9, d / 2 + 0.05);
    b.box(0.8, 0.7, 0.1, 0x3a3632, -1.5, 1.6, d / 2 + 0.06);
    if (v % 2) b.box(0.7, 1.8, 0.7, 0x9c9282, -2.2, h + 1.4, -0.8);
  });
  const tTimber = (v) => template('m-tim-' + v, (b) => {
    const w = 7, d = 6, h1 = 3, h2 = 2.8;
    b.box(w + 0.4, 2, d + 0.4, 0x8a8070, 0, -0.9, 0);
    b.box(w, h1, d, 0xb9ae9c, 0, h1 / 2, 0);
    b.box(w + 0.6, h2, d + 0.6, PLASTER[(v + 1) % 4], 0, h1 + h2 / 2, 0);
    for (const x of [-w / 2 - 0.2, -1.2, 1.2, w / 2 + 0.2]) b.box(0.22, h2, 0.12, 0x5a3b24, x, h1 + h2 / 2, d / 2 + 0.33);
    b.box(w + 0.6, 0.2, 0.12, 0x5a3b24, 0, h1 + 0.1, d / 2 + 0.33);
    b.add(roofGeo(), [0xa8553a, 0x9a4b33, 0x5d6168][v % 3], 0, h1 + h2, 0, 0, Math.PI / 2, 0, d + 1.4, 3.4, w + 1.2);
    b.box(1.2, 2, 0.12, 0x4a2f1c, 0, 1, d / 2 + 0.05);
  });
  const tChapel = () => template('m-chapel', (b) => {
    b.box(7.4, 2, 12.4, 0x7d7366, 0, -0.9, 0);
    b.box(7, 5, 12, 0xc6bba6, 0, 2.5, -0.5);
    b.add(roofGeo(), 0x5d6168, 0, 5, -0.5, 0, 0, 0, 7.8, 3.6, 12.6);
    b.box(3.4, 11, 3.4, 0xb9ae9c, 0, 5.5, 5.4);
    b.add(coneGeo(2.6, 5, 4), 0x5d6168, 0, 13.5, 5.4, 0, Math.PI / 4, 0);
    b.box(1.6, 2.6, 0.12, 0x4a2f1c, 0, 1.3, 7.15);
  });
  const tWell = () => template('m-well', (b) => {
    b.cyl(1.1, 1.2, 0.9, 8, 0xa89e8c, 0, 0.45, 0);
    for (const x of [-0.9, 0.9]) b.box(0.15, 2, 0.15, 0x5a3b24, x, 1.4, 0);
    b.add(roofGeo(), 0x8a5a34, 0, 2.3, 0, 0, Math.PI / 2, 0, 1.8, 0.9, 2.4);
  });
  const tMill = () => template('m-mill', (b) => {
    b.cyl(2.2, 3.2, 10, 8, 0xe9dcc0, 0, 5, 0);
    b.cyl(3.3, 3.4, 1.5, 8, 0x9c9282, 0, 0, 0);
    b.add(coneGeo(2.6, 3.2, 8), 0x8a5a34, 0, 11.6, 0);
    b.box(1.2, 2, 0.15, 0x4a2f1c, 0, 1, 3.05);
    b.box(0.7, 0.7, 0.1, 0x3a3632, 0, 5.5, 2.75);
  });
  let sailGeo = null;
  const sails = () => {
    if (!sailGeo) {
      const b = new Baker();
      b.cyl(0.35, 0.35, 1.2, 6, 0x5a3b24, 0, 0, 0, Math.PI / 2);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2;
        b.add(boxGeo(0.25, 8, 0.2), 0x5a3b24, Math.sin(a) * 4, Math.cos(a) * 4, 0.2, 0, 0, -a);
        b.add(boxGeo(1.7, 6.6, 0.06), 0xf0e4c8, Math.sin(a) * 4.5 + Math.cos(a) * 0.9, Math.cos(a) * 4.5 - Math.sin(a) * 0.9, 0.25, 0, 0, -a);
      }
      sailGeo = b.geometry();
    }
    return sailGeo;
  };
  const tCastle = () => template('m-castle', (b) => {
    const S = 15, H = 8, st = 0xb9ae9c, dk = 0x9c9282;
    b.box(S * 2 + 4, 4, S * 2 + 4, 0x7d7366, 0, -1.5, 0); // base
    for (const [x, z, w, d] of [[0, -S, S * 2, 2.4], [0, S, S * 2, 2.4], [-S, 0, 2.4, S * 2], [S, 0, 2.4, S * 2]]) {
      b.box(w, H, d, st, x, H / 2, z);
      const n = Math.floor(Math.max(w, d) / 2.2);
      for (let k = 0; k < n; k++) {
        const t = -Math.max(w, d) / 2 + 1 + k * 2.2;
        b.box(1, 1, 1, dk, w > d ? x + t : x, H + 0.5, w > d ? z : z + t);
      }
    }
    b.box(4, 5, 1, 0x4a2f1c, 0, 2.5, S + 1); // puerta
    for (const [x, z] of [[-S, -S], [S, -S], [-S, S], [S, S]]) {
      b.cyl(3, 3.4, H + 5, 10, st, x, (H + 5) / 2, z);
      b.add(coneGeo(3.6, 5, 10), 0x5d6168, x, H + 7.5, z);
    }
    b.box(11, 18, 11, 0xc6bba6, -2, 9, -2); // torre del homenaje
    for (let k = 0; k < 4; k++) for (let q = 0; q < 4; q++) b.box(1.2, 1.2, 1.2, dk, -2 - 5 + k * 3.33 + (q % 2 ? 0 : 0), 18.6, q < 2 ? -7.4 : 3.4);
    for (const [x, z] of [[-6.5, -6.5], [2.5, 2.5]]) b.cyl(1.6, 1.6, 22, 8, st, x, 11, z);
    b.add(coneGeo(2, 4, 8), 0x5d6168, -6.5, 24, -6.5);
    b.add(coneGeo(2, 4, 8), 0x5d6168, 2.5, 24, 2.5);
    b.cyl(0.06, 0.06, 4, 4, 0x3a3632, -6.5, 27, -6.5);
    b.box(2, 1.1, 0.05, 0xb3392f, -5.5, 28.3, -6.5);
  });
  const tRuin = (v) => template('m-ruin-' + v, (b) => {
    const r = rand(900 + v);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2, R = 5;
      const h = 1 + r() * (v ? 5 : 3);
      b.box(4 + r() * 2, h, 1.2, k % 2 ? 0xa89e8c : 0x9c9282, Math.cos(a) * R, h / 2 - 0.5, Math.sin(a) * R, 0, -a + Math.PI / 2, 0);
    }
    for (let k = 0; k < 3; k++) b.cyl(0.6, 0.7, 2 + r() * 4, 8, 0xc6bba6, (r() - 0.5) * 5, 1, (r() - 0.5) * 5);
    for (let k = 0; k < 6; k++) b.add(icoGeo(0.6, 0), 0x9c9282, (r() - 0.5) * 10, 0.1, (r() - 0.5) * 10);
  });
  const tFence = () => template('m-fence', (b) => {
    for (let k = 0; k < 5; k++) b.box(0.15, 1.1, 0.15, 0x6b4a2e, -4 + k * 2, 0.55, 0);
    for (const y of [0.45, 0.9]) b.box(8.2, 0.1, 0.1, 0x8a5a34, 0, y, 0);
  });

  // ---------- rasgos ----------
  const feats = macroFeatures(190, 41, seed, (mi, mj, x, z, r) => {
    const d = rectDist(bounds, x, z);
    if (d < 90) return null;
    const h = natural(x, z, d);
    if (h < WATER + 1.5) return null;
    const roll = r();
    // castillo: en lo alto (busca el punto más alto cerca)
    if (h > 10 && roll < 0.35) {
      let bx = x, bz = z, bh = h;
      for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2, tx = x + Math.cos(a) * 40, tz = z + Math.sin(a) * 40, th = natural(tx, tz, rectDist(bounds, tx, tz)); if (th > bh) { bh = th; bx = tx; bz = tz; } }
      return { type: 'castle', x: bx, z: bz, r: 30, ry: r() * Math.PI * 2 };
    }
    if (farmK(x, z) > 0.5 && roll < 0.65) return { type: 'farm', x, z, r: 22, ry: r() * Math.PI * 2 };
    if (roll < 0.45) return { type: 'mill', x, z, r: 9, ry: 0.8 };
    if (roll < 0.6) return { type: 'ruin', x, z, r: 9, ry: r() * 6, v: Math.floor(r() * 2) };
    return null;
  });
  const townCache = new Map();
  const town = (ctx, n) => {
    if (!townCache.has(n.key)) townCache.set(n.key, n.r < 0.45 ? townLayout(ctx, n, { start: 14, len: 70 + n.r * 110, spacing: 11, setback: 3, rad: 4.2, p: 0.75 }) : []);
    return townCache.get(n.key);
  };

  function* populate(ctx) {
    const { props, r, x0, z0, size } = ctx;
    const zones = feats.near(x0, z0, x0 + size, z0 + size, 10).filter((f) => ctx.gap(f.x, f.z) > f.r * 0.6 + 4);
    const townZones = [];
    for (let i = Math.floor(x0 / 230) - 1; i <= Math.floor((x0 + size) / 230) + 1; i++) for (let j = Math.floor(z0 / 230) - 1; j <= Math.floor((z0 + size) / 230) + 1; j++) {
      const n = ctx.net.node(i, j);
      if (n.ok && n.r < 0.45 && Math.abs(n.x - (x0 + size / 2)) < 300 && Math.abs(n.z - (z0 + size / 2)) < 300) townZones.push({ x: n.x, z: n.z, r: 70 + n.r * 110, n });
    }
    yield;
    for (const tz of townZones) {
      for (const bl of town(ctx, tz.n)) {
        if (!ctx.inChunk(bl.x, bl.z)) continue;
        const y = ctx.H(bl.x, bl.z);
        if (bl.k > 0.95 && ctx.gap(bl.x, bl.z) > 8) { props.stamp(tChapel(), bl.x, y, bl.z, bl.ry + Math.PI); ctx.obst(bl.x, bl.z, 6.5); }
        else if (bl.k < 0.35 && bl.main) { props.stamp(tTimber(Math.floor(bl.k * 30)), bl.x, y, bl.z, bl.ry); ctx.obst(bl.x, bl.z, 4.3); }
        else { props.stamp(tCottage(Math.floor(bl.k * 12)), bl.x, y, bl.z, bl.ry); ctx.obst(bl.x, bl.z, 4); }
      }
      // pozo en la plaza
      const wx = tz.n.x + 8, wz = tz.n.z + 8;
      if (ctx.inChunk(wx, wz) && ctx.gap(wx, wz) > 1.5) { props.stamp(tWell(), wx, ctx.H(wx, wz), wz, 0.3); ctx.obst(wx, wz, 1.3); }
    }
    yield;
    for (const f of zones) {
      if (!ctx.inChunk(f.x, f.z)) continue;
      const fr = rand(f.seed);
      const y = ctx.H(f.x, f.z);
      if (f.type === 'castle') {
        props.stamp(tCastle(), f.x, y - 0.5, f.z, f.ry);
        const cs = Math.cos(f.ry), sn = Math.sin(f.ry);
        for (const [lx, lz, rr] of [[0, 0, 9], [-15, -15, 3.5], [15, -15, 3.5], [-15, 15, 3.5], [15, 15, 3.5], [0, -15, 3], [-15, 0, 3], [15, 0, 3], [-8, 15, 3], [8, 15, 3], [-7, -15, 3], [7, -15, 3], [-15, -7, 3], [-15, 7, 3], [15, -7, 3], [15, 7, 3]]) ctx.obst(f.x + lx * cs + lz * sn, f.z - lx * sn + lz * cs, rr);
      } else if (f.type === 'farm') {
        props.stamp(tCottage(Math.floor(fr() * 12)), f.x, y, f.z, f.ry); ctx.obst(f.x, f.z, 4);
        const bx = f.x + Math.cos(f.ry) * 11, bz = f.z - Math.sin(f.ry) * 11;
        props.stamp(tTimber(Math.floor(fr() * 3)), bx, ctx.H(bx, bz), bz, f.ry + Math.PI / 2); ctx.obst(bx, bz, 4.3);
        for (let k = 0; k < 4; k++) { const a = fr() * 6.28, dd = 12 + fr() * 8, hx = f.x + Math.cos(a) * dd, hz = f.z + Math.sin(a) * dd; if (ctx.gap(hx, hz) > 3) { props.stamp(tStack(), hx, ctx.H(hx, hz), hz, fr() * 3); ctx.obst(hx, hz, 1.2); } }
        for (let k = 0; k < 3; k++) { const a = f.ry + k * 0.9, fx = f.x + Math.cos(a) * 19, fz = f.z + Math.sin(a) * 19; if (ctx.gap(fx, fz) > 5) props.stamp(tFence(), fx, ctx.H(fx, fz), fz, a + Math.PI / 2); }
      } else if (f.type === 'mill') {
        props.stamp(tMill(), f.x, y, f.z, f.ry); ctx.obst(f.x, f.z, 3.2);
        const m = new THREE.Mesh(sails(), ctx.mats.prop);
        m.position.set(f.x + Math.sin(f.ry) * 3.3, y + 9.2, f.z + Math.cos(f.ry) * 3.3);
        m.rotation.set(0, f.ry, fr() * 3);
        m.castShadow = true;
        ctx.spin(m, (dt) => { m.rotation.z -= dt * 0.55; });
      } else if (f.type === 'ruin') {
        props.stamp(tRuin(f.v), f.x, y, f.z, f.ry);
        ctx.obst(f.x, f.z, 6);
      }
    }
    yield;
    const allZones = zones.concat(townZones.map((t) => ({ x: t.x, z: t.z, r: t.r * 0.5 })));
    yield* scatter(ctx, 6, (x, z) => {
      const dc = ctx.d(x, z);
      if (dc < 14) return;
      if (ctx.gap(x, z) < 2.5) return;
      const f = forestK(x, z), fk = farmK(x, z);
      const inForest = f > 0.55;
      let p = inForest ? 0.85 : fk > 0.54 ? 0.012 : 0.06;
      if (dc < 50) p *= 0.4;
      if (r() > p) { if (r() < 0.012) rock(x, z); return; }
      if (inZones(allZones, x, z, 2)) return;
      const y = ctx.H(x, z);
      if (y < WATER + 1) return;
      if (y > 38) { if (r() < 0.25) rock(x, z); return; }
      const s = 0.8 + r() * 0.6;
      if (y > 14 || (inForest && hash2(Math.floor(x / 70), Math.floor(z / 70), seed) < 0.35)) props.stamp(tPine(), x, y, z, r() * 6, s, s, s, tintOf(r, 0.08));
      else if (!inForest && r() < 0.35) { props.stamp(tBush(), x, y, z, r() * 6, s, s, s, tintOf(r)); return; }
      else props.stamp(tOak(Math.floor(r() * 4)), x, y, z, r() * 6, s, s, s, tintOf(r, 0.1));
      ctx.obst(x, z, 0.6 * s);
    });
    function rock(x, z) { const s = 0.6 + r() * 1.4; props.stamp(tRock(), x, ctx.H(x, z) - 0.2, z, r() * 6, s, s * 0.7, s); if (s > 1) ctx.obst(x, z, s * 0.9); }
  }

  const road = {
    color: (k) => (k === 'highway' || k === 'ring' ? M.roadHw : M.road),
    junction: M.roadHw,
    marks(rd, mark) {
      // rodadas de carro (más oscuras) en los caminos de tierra; las calzadas empedradas, con bordillo
      if (rd.kind === 'highway' || rd.kind === 'ring') { mark(-rd.halfW + 0.25, 0.4, rgb(0x8f8574), false); mark(rd.halfW - 0.25, 0.4, rgb(0x8f8574), false); }
      else { mark(-1.1, 0.5, M.dirtDark, false); mark(1.1, 0.5, M.dirtDark, false); }
    },
    bridge({ i, L0, R0, L1, R1, props, water }) {
      const ref = [(L0[0] + R1[0]) / 2, L0[1] - 0.3, (L0[2] + R1[2]) / 2];
      // tablero de madera, vigas y barandilla
      props.quadOut([L0[0], L0[1] + 0.02, L0[2]], [L1[0], L1[1] + 0.02, L1[2]], [R1[0], R1[1] + 0.02, R1[2]], [R0[0], R0[1] + 0.02, R0[2]], M.wood, [ref[0], ref[1] - 3, ref[2]]);
      skirt(props, L0, L1, 0.6, M.woodDark, ref);
      skirt(props, R0, R1, 0.6, M.woodDark, ref);
      props.quadOut([L0[0], L0[1] - 0.6, L0[2]], [L1[0], L1[1] - 0.6, L1[2]], [R1[0], R1[1] - 0.6, R1[2]], [R0[0], R0[1] - 0.6, R0[2]], M.woodDark, [ref[0], ref[1] + 2, ref[2]]);
      rail(props, L0, L1, 0.12, 0.14, M.woodDark, 0.95);
      rail(props, R0, R1, 0.12, 0.14, M.woodDark, 0.95);
      for (const P of [L0, R0]) post(props, P[0], P[2], P[1], P[1] + 1.1, 0.2, M.woodDark);
      if (i % 2 === 0) for (const P of [L0, R0]) post(props, P[0], P[2], water - 3, P[1] - 0.6, 0.45, M.woodDark);
    },
  };

  return {
    id: 'medieval', water: WATER, waterColor: 0x4f8fa8,
    widths: { highway: 4.2, road: 2.8, ring: 4, exit: 3 },
    fade: { color: 0xf2d2a4, near: 250, far: 440 },
    natural, ground, populate, road,
    ambient: ({ group, mats }) => birdFlocks({ group, mats, color: 0x2a2522, seed: seed + 2 }),
    // foso alrededor de la muralla
    nearCity(h, d) { const c = smooth(0.5, 4, d) * (1 - smooth(10, 16, d)); return lerp(h, -4.5, c); },
  };
}
