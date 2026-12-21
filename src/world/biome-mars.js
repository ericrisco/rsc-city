// «Marte» → el desierto rojo alrededor de la colonia: dunas, cráteres con borde, mesetas con
// estratos, campos de rocas, colonias de cúpulas en los cruces, granjas solares, plataformas de
// minería con rueda que gira y pistas de regolito compactado balizadas con luces naranjas.
import * as THREE from 'three';
import { fbm, smooth, lerp, rand, hash2, seedOf } from './noise.js';
import { template, rgb, mix, tintOf } from './geo.js';
import { boxGeo, cylGeo, icoGeo, coneGeo, Baker } from '../themes/urban/parts.js';
import { rectDist } from './roads.js';
import { domeGeo, macroFeatures, townLayout, scatter, inZones } from './common.js';
import { MARS } from '../themes/mars/palette.js';

const P = {
  reg: rgb(MARS.regolith), light: rgb(MARS.regolithLight), pale: rgb(MARS.regolithPale), dark: rgb(MARS.regolithDark),
  crater: rgb(MARS.craterDark), rock: rgb(MARS.rock), rockDark: rgb(MARS.rockDark), strata: MARS.strata.map(rgb),
  track: rgb(MARS.compacted), trackHw: rgb(0x8e4a30), line: rgb(0xe8c9a6),
};

export function marsBiome(seed, bounds) {
  const hills = fbm(seed + 1, 4), warp = fbm(seed + 2, 3), rocks = fbm(seed + 3, 3), tint = fbm(seed + 4, 2), dunes = fbm(seed + 5, 2);
  const CR = 210; // macro-celda de cráteres y mesetas
  const craterAt = (mi, mj) => {
    const r = rand(seedOf(mi, mj, seed, 51));
    if (r() > 0.5) return null;
    const x = (mi + 0.25 + r() * 0.5) * CR, z = (mj + 0.25 + r() * 0.5) * CR;
    const R = 16 + r() * r() * 70;
    if (rectDist(bounds, x, z) < R * 1.6 + 60) return null;
    return { x, z, R, D: R * (0.18 + r() * 0.1) };
  };
  const mesaAt = (mi, mj) => {
    const r = rand(seedOf(mi, mj, seed, 52));
    if (r() > 0.28) return null;
    const x = (mi + 0.3 + r() * 0.4) * CR, z = (mj + 0.3 + r() * 0.4) * CR;
    const R = 30 + r() * 45;
    if (rectDist(bounds, x, z) < R + 120) return null;
    return { x, z, R, H: 14 + r() * 26, rot: r() * 6, e: 0.6 + r() * 0.5 };
  };
  const cCache = new Map(), mCache = new Map();
  const cached = (map, f, i, j) => { const k = i + ',' + j; if (!map.has(k)) map.set(k, f(i, j)); return map.get(k); };

  function features(x, z) {
    let add = 0, crater = 0, mesa = 0;
    const ci = Math.floor(x / CR), cj = Math.floor(z / CR);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const c = cached(cCache, craterAt, i, j);
      if (c) {
        const d = Math.hypot(x - c.x, z - c.z) / c.R;
        if (d < 1.8) {
          const bowl = d < 1 ? -c.D * (1 - d * d) : 0;
          const rim = c.D * 0.45 * Math.exp(-(((d - 1) / 0.22) ** 2));
          add += bowl + rim;
          if (d < 0.95) crater = Math.max(crater, 1 - d);
        }
      }
      const m = cached(mCache, mesaAt, i, j);
      if (m) {
        const dx = x - m.x, dz = z - m.z;
        const u = dx * Math.cos(m.rot) + dz * Math.sin(m.rot), v = (-dx * Math.sin(m.rot) + dz * Math.cos(m.rot)) / m.e;
        const a = Math.atan2(v, u);
        const rr = Math.hypot(u, v) / (m.R * (1 + 0.15 * Math.sin(a * 3 + m.rot) + 0.08 * Math.sin(a * 7)));
        if (rr < 1.25) {
          const k = smooth(1.12, 0.9, rr);
          // acantilado escalonado
          const hh = m.H * k;
          const terr = Math.floor(hh / 4) * 4 + smooth(0.6, 1, (hh / 4) % 1) * 4;
          const val = lerp(hh, terr, 0.6 * (1 - smooth(0.95, 1, k)));
          if (val > mesa) mesa = val;
        }
      }
    }
    return { add, crater, mesa };
  }

  function natural(x, z, d) {
    const amp = smooth(50, 600, d);
    let h = (hills(x * 0.004, z * 0.004) - 0.4) * (3 + 12 * amp);
    // dunas: crestas alargadas deformadas por ruido
    const w = warp(x * 0.004, z * 0.004) * 9;
    const dn = dunes(x * 0.002 + 4, z * 0.002);
    const duneK = smooth(0.45, 0.65, dn) * smooth(80, 200, d);
    if (duneK > 0) h += Math.pow(0.5 + 0.5 * Math.sin(x * 0.045 + z * 0.02 + w), 2.2) * 3.2 * duneK;
    const f = features(x, z);
    h += f.add + f.mesa;
    return h;
  }

  function ground(x, z, h, ny, d) {
    const f = features(x, z);
    if (f.mesa > 2 && ny < 0.8) return P.strata[Math.floor((h + 100) / 2.2) % P.strata.length];
    if (ny < 0.7) return ny < 0.55 ? P.rockDark : P.rock;
    if (f.crater > 0) return mix(P.dark, P.crater, Math.min(1, f.crater * 1.5));
    const dn = dunes(x * 0.002 + 4, z * 0.002);
    if (dn > 0.5 && d > 80) return mix(P.light, P.pale, smooth(0.5, 0.7, dn) * 0.7);
    if (f.mesa > 2) return P.light;
    const t = tint(x * 0.006, z * 0.006);
    return t < 0.45 ? mix(P.dark, P.reg, t / 0.45) : mix(P.reg, P.light, (t - 0.45) / 0.55);
  }

  // ---------- plantillas ----------
  const tRock = (v) => template('r-rock-' + v, (b) => {
    const r = rand(70 + v);
    b.add(icoGeo(1, 0), [MARS.rock, MARS.rockDark, 0x7a3a22][v], 0, 0.25, 0, r(), r() * 3, r(), 1.2, 0.7 + r() * 0.4, 1);
    if (v === 2) b.add(icoGeo(0.6, 0), MARS.rock, 0.9, 0.1, 0.4, r(), r(), r());
  });
  const tDome = (v) => template('r-dome-' + v, (b) => {
    const R = 4.5 + v * 1.6;
    b.cyl(R + 0.4, R + 0.6, 1.6, 16, MARS.habBeige, 0, -0.2, 0);
    b.add(domeGeo(16), MARS.hab, 0, 0.6, 0, 0, 0, 0, R, R * 0.85, R);
    b.cyl(R * 0.99, R * 0.99, 0.5, 16, MARS.habOrange, 0, 1.6, 0);
    b.add(domeGeo(10), 0x1a1412, 0, 0.62, 0, 0, 0, 0, R * 0.55, R * 0.86 * 0.98, R * 0.55);
    b.box(2.4, 2.4, 3.4, MARS.habMid, 0, 1.2, R + 1);
    b.box(1.4, 1.8, 0.1, MARS.habDark, 0, 1.0, R + 2.72);
  });
  const tHab = () => template('r-hab', (b) => {
    b.cyl(1.8, 1.8, 9, 12, MARS.hab, 0, 1.9, 0, Math.PI / 2, 0, 0);
    b.cyl(1.85, 1.85, 0.6, 12, MARS.habOrange, 0, 1.9, 2.5, Math.PI / 2, 0, 0);
    b.cyl(1.85, 1.85, 0.6, 12, MARS.habOrange, 0, 1.9, -2.5, Math.PI / 2, 0, 0);
    for (const z of [-3.6, 3.6]) for (const x of [-1.2, 1.2]) b.box(0.3, 1.2, 0.3, MARS.metalDark, x, 0.3, z);
    b.box(3.6, 0.15, 0.8, MARS.glassDark, 0, 2.3, 0);
  });
  const tSolar = () => template('r-solar', (b) => {
    for (let k = 0; k < 4; k++) {
      b.box(0.2, 1.4, 0.2, MARS.metalDark, -6 + k * 4, 0.7, 0);
      b.box(3.8, 0.12, 2.4, MARS.solar, -6 + k * 4, 1.5, 0, -0.45, 0, 0);
      b.box(3.9, 0.06, 0.1, MARS.metal, -6 + k * 4, 1.55, 0.55, -0.45, 0, 0);
    }
  });
  const tAntenna = () => template('r-ant', (b) => {
    b.cyl(0.25, 0.4, 9, 6, MARS.metal, 0, 4.5, 0);
    b.add(coneGeo(2.6, 1.2, 12), MARS.hab, 0, 8.6, 0.6, -1.1, 0, 0);
    b.box(2.4, 1, 2.4, MARS.habDark, 0, 0.5, 0);
  });
  const tRig = () => template('r-rig', (b) => {
    // castillete de celosía, tolva y cinta
    const H = 18;
    for (const [x, z] of [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]]) b.add(boxGeo(0.4, H, 0.4), MARS.habOrange, x * 0.8, H / 2, z * 0.8, z * 0.02, 0, -x * 0.02);
    for (let y = 2; y < H; y += 3.2) { b.box(4.4, 0.25, 0.25, MARS.metalDark, 0, y, -2); b.box(4.4, 0.25, 0.25, MARS.metalDark, 0, y, 2); b.box(0.25, 0.25, 4.4, MARS.metalDark, -2, y, 0); b.box(0.25, 0.25, 4.4, MARS.metalDark, 2, y, 0); }
    b.box(5, 2, 5, MARS.habDark, 0, H + 1, 0);
    b.cyl(0.6, 0.6, H + 4, 8, MARS.metal, 0, (H + 4) / 2 - 2, 0);
    b.box(7, 4, 6, MARS.hab, 9, 2, 0);
    b.box(7.2, 0.6, 6.2, MARS.habOrange, 9, 3.6, 0);
    b.add(coneGeo(3, 4, 4), MARS.metalDark, -9, 5, 0, Math.PI, Math.PI / 4, 0);
    for (const [x, z] of [[-11, -2], [-7, -2], [-11, 2], [-7, 2]]) b.box(0.3, 7, 0.3, MARS.metalDark, x, 3.5, z);
    b.add(boxGeo(1.4, 0.4, 14), MARS.metalDark, -2, 6.5, 0, 0, Math.PI / 2, -0.35);
    b.add(coneGeo(4, 2.5, 7), 0xc9713f, -9, 1.2, 0); // pila de mineral
  });
  let wheelGeo = null;
  const wheel = () => {
    if (!wheelGeo) {
      const b = new Baker();
      b.cyl(3.2, 3.2, 0.5, 14, MARS.metalDark, 0, 0, 0, Math.PI / 2);
      b.cyl(2.6, 2.6, 0.55, 14, 0x3a3c42, 0, 0, 0, Math.PI / 2);
      for (let k = 0; k < 4; k++) b.add(boxGeo(0.3, 6.2, 0.3), MARS.habOrange, 0, 0, 0.3, 0, 0, (k / 4) * Math.PI);
      wheelGeo = b.geometry();
    }
    return wheelGeo;
  };
  const tPost = () => template('r-post', (b) => { b.box(0.22, 1.3, 0.22, MARS.habDark, 0, 0.65, 0); });
  const tPostGlow = () => template('r-post-g', (b) => { b.box(0.3, 0.25, 0.3, 0xffffff, 0, 1.4, 0); });
  const BEACON = rgb(MARS.beacon).map((v) => v * 2.6);
  const WARM = rgb(MARS.warm).map((v) => v * 2.2);

  const feats = macroFeatures(180, 61, seed, (mi, mj, x, z, r) => {
    const d = rectDist(bounds, x, z);
    if (d < 100) return null;
    const roll = r();
    if (roll < 0.28) return { type: 'rig', x, z, r: 16, ry: r() * 6 };
    if (roll < 0.5) return { type: 'solar', x, z, r: 26, ry: r() * 6, n: 3 + Math.floor(r() * 4) };
    return null;
  });
  const colonies = new Map();
  const colony = (ctx, n) => {
    if (!colonies.has(n.key)) colonies.set(n.key, n.r < 0.45 ? townLayout(ctx, n, { start: 20, len: 60 + n.r * 90, spacing: 18, setback: 7, rad: 8, p: 0.6 }) : []);
    return colonies.get(n.key);
  };

  function* populate(ctx) {
    const { props, glow, r, x0, z0, size } = ctx;
    const zones = feats.near(x0, z0, x0 + size, z0 + size, 10).filter((f) => ctx.gap(f.x, f.z) > f.r * 0.6 + 5 && features(f.x, f.z).mesa < 1 && features(f.x, f.z).crater === 0);
    const townZones = [];
    for (let i = Math.floor(x0 / 230) - 1; i <= Math.floor((x0 + size) / 230) + 1; i++) for (let j = Math.floor(z0 / 230) - 1; j <= Math.floor((z0 + size) / 230) + 1; j++) {
      const n = ctx.net.node(i, j);
      if (n.ok && n.r < 0.45 && Math.abs(n.x - (x0 + size / 2)) < 300 && Math.abs(n.z - (z0 + size / 2)) < 300) townZones.push({ x: n.x, z: n.z, r: 60 + n.r * 90, n });
    }
    yield;
    for (const tz of townZones) {
      for (const bl of colony(ctx, tz.n)) {
        if (!ctx.inChunk(bl.x, bl.z)) continue;
        const y = ctx.H(bl.x, bl.z);
        if (bl.k < 0.45) { const v = Math.floor(bl.k * 6.6) % 3; props.stamp(tDome(v), bl.x, y, bl.z, bl.ry); ctx.obst(bl.x, bl.z, 5 + v * 1.6); }
        else if (bl.k < 0.8) { props.stamp(tHab(), bl.x, y, bl.z, bl.ry + Math.PI / 2); ctx.obst(bl.x + Math.sin(bl.ry + Math.PI / 2) * 2.5, bl.z + Math.cos(bl.ry + Math.PI / 2) * 2.5, 2.2); ctx.obst(bl.x - Math.sin(bl.ry + Math.PI / 2) * 2.5, bl.z - Math.cos(bl.ry + Math.PI / 2) * 2.5, 2.2); }
        else { props.stamp(tAntenna(), bl.x, y, bl.z, bl.ry); glow.stamp(tPostGlow(), bl.x, y + 8.3, bl.z, 0, 1.2, 1.2, 1.2, rgb(MARS.red).map((v) => v * 3)); ctx.obst(bl.x, bl.z, 1.6); }
      }
    }
    yield;
    for (const f of zones) {
      if (!ctx.inChunk(f.x, f.z)) continue;
      const y = ctx.H(f.x, f.z);
      if (f.type === 'rig') {
        props.stamp(tRig(), f.x, y, f.z, f.ry);
        ctx.obst(f.x, f.z, 3.6);
        const cs = Math.cos(f.ry), sn = Math.sin(f.ry);
        ctx.obst(f.x + 9 * cs, f.z - 9 * sn, 4.2); ctx.obst(f.x - 9 * cs, f.z + 9 * sn, 3.8);
        glow.stamp(tPostGlow(), f.x, y + 20.3, f.z, 0, 2, 2, 2, BEACON);
        const w = new THREE.Mesh(wheel(), ctx.mats.prop);
        w.position.set(f.x + sn * 2.8 + 0, y + 14, f.z + cs * 2.8);
        w.rotation.set(0, f.ry + Math.PI / 2, 0);
        w.castShadow = true;
        ctx.spin(w, (dt) => { w.rotation.z += dt * 0.8; });
      } else if (f.type === 'solar') {
        for (let a = 0; a < f.n; a++) for (let c = -1; c <= 1; c++) {
          const lx = c * 17, lz = (a - (f.n - 1) / 2) * 5;
          const x = f.x + lx * Math.cos(f.ry) + lz * Math.sin(f.ry), z = f.z - lx * Math.sin(f.ry) + lz * Math.cos(f.ry);
          if (ctx.gap(x, z) < 4) continue;
          props.stamp(tSolar(), x, ctx.H(x, z), z, f.ry);
        }
        ctx.obst(f.x, f.z, Math.min(f.r, 12));
      }
    }
    // balizas a los lados de las pistas
    for (const road of ctx.roads) {
      for (let i = 2; i < road.n - 2; i += 6) {
        if (!ctx.inChunk(road.xs[i], road.zs[i])) continue;
        const tx = road.xs[i + 1] - road.xs[i - 1], tz = road.zs[i + 1] - road.zs[i - 1], l = Math.hypot(tx, tz) || 1;
        for (const s of [-1, 1]) {
          const x = road.xs[i] + (tz / l) * (road.halfW + 0.8) * s, z = road.zs[i] - (tx / l) * (road.halfW + 0.8) * s;
          const y = road.hs[i] + 0.05;
          props.stamp(tPost(), x, y, z, 0);
          glow.stamp(tPostGlow(), x, y, z, 0, 1, 1, 1, road.kind === 'road' ? WARM : BEACON);
        }
      }
    }
    yield;
    const allZones = zones.concat(townZones.map((t) => ({ x: t.x, z: t.z, r: t.r * 0.5 })));
    yield* scatter(ctx, 7, (x, z) => {
      if (ctx.d(x, z) < 10 || ctx.gap(x, z) < 2) return;
      const rk = rocks(x * 0.008, z * 0.008);
      const p = rk > 0.58 ? 0.55 : 0.04;
      if (r() > p) return;
      if (inZones(allZones, x, z, 2)) return;
      const big = rk > 0.62 && r() < 0.25;
      const s = big ? 2 + r() * 2.5 : 0.4 + r() * 1.1;
      props.stamp(tRock(Math.floor(r() * 3)), x, ctx.H(x, z) - 0.15 * s, z, r() * 6, s, s * (0.6 + r() * 0.6), s * (0.8 + r() * 0.4), tintOf(r, 0.08));
      if (s > 0.9) ctx.obst(x, z, s * 0.95);
    });
  }

  const road = {
    color: (k) => (k === 'highway' || k === 'ring' ? P.trackHw : P.track),
    junction: P.trackHw,
    marks(rd, mark) {
      if (rd.kind === 'highway' || rd.kind === 'ring') mark(0, 0.2, P.line, true);
      else { mark(-1.2, 0.6, P.dark, false); mark(1.2, 0.6, P.dark, false); }
    },
  };

  return {
    id: 'mars', water: null, coverCity: true,
    widths: { highway: 5, road: 3.4, ring: 4.6, exit: 3 },
    fade: { color: 0xe5ac80, near: 240, far: 440 },
    natural, ground, populate, road,
  };
}
