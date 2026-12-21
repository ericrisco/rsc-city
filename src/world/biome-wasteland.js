// «Páramo» → el desierto sin fin alrededor del fortín de chatarra: dunas en media luna, mesetas
// rojas con estratos, salinas blancas, cauces secos, campamentos de contenedores con valla y
// hogueras en los cruces, cementerios de coches, campos de petróleo con balancines que cabecean,
// bombas de viento, calaveras de res, cactus y árboles secos. Carreteras de asfalto viejo con la
// línea amarilla comida por la arena. Buitres en círculo, polvo y una tormenta en el horizonte.
import * as THREE from 'three';
import { fbm, smooth, lerp, rand, hash2, seedOf } from './noise.js';
import { template, rgb, mix, tintOf } from './geo.js';
import { boxGeo, cylGeo, icoGeo, coneGeo, Baker } from '../themes/urban/parts.js';
import { rectDist } from './roads.js';
import { birdFlocks, macroFeatures, townLayout, scatter, inZones } from './common.js';
import { WL } from '../themes/wasteland/palette.js';
import {
  bakeDrum, bakeTyreStack, bakeWreck, bakeScrapPile, bakeSkull, bakeRibs, bakeWindPump, windRotorGeo, WINDPUMP_HUB,
  bakeDeadTree, bakeCactus, bakeScrub, bakeWatchtower, bakeContainer, xf, torusGeo,
} from '../themes/wasteland/props.js';
import { dustMotes, sandStorm, dustDevil } from '../themes/wasteland/ambient.js';

const P = {
  sand: rgb(WL.sand), light: rgb(WL.sandLight), pale: rgb(WL.sandPale), dark: rgb(WL.sandDark), packed: rgb(WL.packed),
  salt: rgb(WL.salt), saltDark: rgb(WL.saltDark), bed: rgb(WL.bed), pebble: rgb(WL.pebble),
  rock: rgb(WL.rock), rockDark: rgb(WL.rockDark), rockPale: rgb(WL.rockPale), strata: WL.strata.map(rgb),
  asphalt: rgb(0x5a534b), asphaltHw: rgb(0x524b44), line: rgb(0xc9a255), drift: rgb(0xc9a070), dirt: rgb(0x9a7550),
  rust: rgb(0xc07a48), scrubSoil: rgb(0xa07a50),
};

export function wastelandBiome(seed, bounds) {
  const hills = fbm(seed + 1, 4), warp = fbm(seed + 2, 3), dunesN = fbm(seed + 5, 2), tint = fbm(seed + 4, 2);
  const saltN = fbm(seed + 6, 3), riverN = fbm(seed + 7, 3), scrubN = fbm(seed + 8, 2);
  const CR = 220; // macro-celda de mesetas
  const mesaAt = (mi, mj) => {
    const r = rand(seedOf(mi, mj, seed, 52));
    if (r() > 0.32) return null;
    const x = (mi + 0.3 + r() * 0.4) * CR, z = (mj + 0.3 + r() * 0.4) * CR;
    const R = 26 + r() * 50;
    if (rectDist(bounds, x, z) < R + 110) return null;
    return { x, z, R, H: 12 + r() * 30, rot: r() * 6, e: 0.55 + r() * 0.5, butte: r() < 0.35 };
  };
  const mCache = new Map();
  const mesaOf = (i, j) => { const k = i + ',' + j; if (!mCache.has(k)) mCache.set(k, mesaAt(i, j)); return mCache.get(k); };
  function mesaH(x, z) {
    let best = 0;
    const ci = Math.floor(x / CR), cj = Math.floor(z / CR);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const m = mesaOf(i, j);
      if (!m) continue;
      const dx = x - m.x, dz = z - m.z;
      const u = dx * Math.cos(m.rot) + dz * Math.sin(m.rot), v = (-dx * Math.sin(m.rot) + dz * Math.cos(m.rot)) / m.e;
      const a = Math.atan2(v, u);
      const R = m.butte ? m.R * 0.45 : m.R;
      const rr = Math.hypot(u, v) / (R * (1 + 0.15 * Math.sin(a * 3 + m.rot) + 0.08 * Math.sin(a * 7)));
      if (rr > 1.35) continue;
      const k = smooth(1.12, 0.92, rr);
      const H = m.butte ? m.H * 1.5 : m.H;
      const hh = H * k + smooth(1.35, 1.0, rr) * 2.2; // talud de derrubios al pie
      const terr = Math.floor(hh / 3.2) * 3.2 + smooth(0.6, 1, (hh / 3.2) % 1) * 3.2;
      const val = lerp(hh, terr, 0.65 * (1 - smooth(0.95, 1, k)));
      if (val > best) best = val;
    }
    return best;
  }
  // salinas: zonas planas y bajas; cauces secos: surcos donde el ruido cruza 0,5
  const saltK = (x, z, d) => smooth(0.64, 0.7, saltN(x * 0.0022 + 9, z * 0.0022)) * smooth(140, 260, d);
  const bedK = (x, z, d) => { const v = Math.abs(riverN(x * 0.0026, z * 0.0026) - 0.5); return smooth(0.022, 0.006, v) * smooth(90, 180, d); };

  function natural(x, z, d) {
    const amp = smooth(40, 500, d);
    let h = (hills(x * 0.0035, z * 0.0035) - 0.42) * (2 + 9 * amp);
    // dunas en media luna: suben despacio y caen de golpe, deformadas por el ruido
    const w = warp(x * 0.004, z * 0.004) * 8;
    const ph = (x * 0.62 + z * 0.42) * 0.028 + w;
    const saw = ph - Math.floor(ph);
    const duneK = smooth(0.42, 0.62, dunesN(x * 0.0018 + 4, z * 0.0018)) * smooth(60, 160, d);
    if (duneK > 0) h += Math.pow(saw < 0.8 ? saw / 0.8 : (1 - saw) / 0.2, 1.7) * 5.5 * duneK;
    const s = saltK(x, z, d);
    if (s > 0) h = lerp(h, -1.2, s);
    const bk = bedK(x, z, d);
    if (bk > 0) h -= bk * 3;
    h = Math.max(h, h * 0.25 + mesaH(x, z));
    return h;
  }

  function ground(x, z, h, ny, d) {
    const m = mesaH(x, z);
    if (m > 2.5 && ny < 0.85) return P.strata[Math.abs(Math.floor((h + 100) / 3.2)) % P.strata.length];
    if (m > 2.5) return mix(P.rockPale, P.light, 0.4);
    if (ny < 0.72) return ny < 0.58 ? P.rockDark : P.rock;
    const s = saltK(x, z, d);
    if (s > 0.5) return hash2(Math.floor(x / 5), Math.floor(z / 5), seed) < 0.5 ? P.salt : mix(P.salt, P.saltDark, 0.6);
    const bk = bedK(x, z, d);
    if (bk > 0.3) return hash2(Math.floor(x / 3), Math.floor(z / 3), seed + 1) < 0.4 ? P.pebble : P.bed;
    if (d < 30) return mix(P.packed, P.dark, tint(x * 0.03, z * 0.03) * 0.4);
    const dn = dunesN(x * 0.0018 + 4, z * 0.0018);
    if (dn > 0.5 && d > 70) return mix(P.light, P.pale, smooth(0.5, 0.7, dn) * 0.8);
    const t = tint(x * 0.006, z * 0.006);
    let c = t < 0.45 ? mix(P.dark, P.sand, t / 0.45) : mix(P.sand, P.light, (t - 0.45) / 0.55);
    // manchas de arena rojiza y de tierra oscura con matojos (rompen el ocre uniforme)
    const rs = tint(x * 0.0021 + 20, z * 0.0021);
    if (rs > 0.55) c = mix(c, P.rust, smooth(0.55, 0.75, rs) * 0.55);
    const sc = scrubN(x * 0.01, z * 0.01);
    if (sc > 0.55) c = mix(c, P.scrubSoil, smooth(0.55, 0.75, sc) * 0.6);
    // ladera de sotavento de las dunas, un poco más oscura
    if (ny < 0.97 && dn > 0.45) c = mix(c, P.dark, 0.35);
    if (s > 0) c = mix(c, P.saltDark, s);
    return c;
  }

  // ---------- plantillas ----------
  const tRock = (v) => template('w-rock-' + v, (b) => {
    const r = rand(80 + v);
    b.add(icoGeo(1, 0), [WL.rock, WL.rockDark, WL.rockPale][v], 0, 0.25, 0, r(), r() * 3, r(), 1.2, 0.7 + r() * 0.4, 1);
    if (v === 2) b.add(icoGeo(0.6, 0), WL.rock, 0.9, 0.1, 0.4, r(), r(), r());
  });
  const tWreck = (v) => template('w-wreck-' + v, (b) => bakeWreck(b, rand(300 + v), 0, 0, 0, 0, 1));
  const tScrap = (v) => template('w-scrap-' + v, (b) => bakeScrapPile(b, rand(330 + v), 0, 0, 0, 1));
  const tCactus = (v) => template('w-cactus-' + v, (b) => bakeCactus(b, rand(360 + v), 0, 0, 0, 1));
  const tTree = (v) => template('w-dtree-' + v, (b) => bakeDeadTree(b, rand(390 + v), 0, 0, 0, 1));
  const tScrub = (v) => template('w-scrub-' + v, (b) => { const r = rand(420 + v); bakeScrub(b, r, 0, 0, 0, 1.4); bakeScrub(b, r, 0.6, 0, 0.3, 1); });
  const tSkull = () => template('w-skull', (b) => { bakeSkull(b, 0, 0, 0, 0, 1.3); bakeRibs(b, 1.8, 0, 0.5, 0.6, 1.1); });
  const tTyres = (v) => template('w-tyres-' + v, (b) => bakeTyreStack(b, 0, 0, 0, 2 + v, 1.1, rand(450 + v)));
  const tDrums = () => template('w-drums', (b) => { bakeDrum(b, 0, 0, 0, WL.rust); bakeDrum(b, 0.7, 0, 0.2, 0x3f6a6e); bakeDrum(b, 0.3, 0, 0.75, WL.orange, 1, true, 0.6); });
  const tBarrel = () => template('w-barrel', (b) => { bakeDrum(b, 0, 0, 0, WL.rustDark); b.cyl(0.26, 0.26, 0.04, 8, 0x2a1a10, 0, 0.9, 0); });
  const tFlame = () => template('w-flame', (b) => { b.add(coneGeo(0.3, 0.9, 6), 0xffffff, 0, 0.45, 0); });
  const tBulb = () => template('w-bulb', (b) => { b.add(icoGeo(0.14, 0), 0xffffff, 0, 0, 0); });
  const FIRE = rgb(WL.fire).map((v) => v * 2.6), BULB = rgb(WL.bulb).map((v) => v * 2.4);
  const tContainer = (v) => template('w-cont-' + v, (b) => bakeContainer(b, 0, 0, 0, 0, WL.containers[v % WL.containers.length]));
  const tStack = (v) => template('w-stack-' + v, (b) => {
    bakeContainer(b, 0, 0, 0, 0, WL.containers[v % 8]);
    bakeContainer(b, 0.3, 2.6, 0.4, 0.15, WL.containers[(v + 3) % 8]);
    if (v % 2) bakeContainer(b, -2.6, 0, 0, 0, WL.containers[(v + 5) % 8]);
  });
  // chabola de chapa con tejado a un agua y porche
  const tShack = (v) => template('w-shack-' + v, (b) => {
    const r = rand(500 + v);
    const cols = [WL.rust, WL.galv, WL.iron, WL.rustLight];
    b.box(5.6, 2, 4.6, WL.plankDark, 0, -0.9, 0);
    b.box(5, 2.6, 4, cols[v % 4], 0, 1.3, 0);
    for (let i = 0; i < 4; i++) b.box(1 + r(), 1.4, 0.06, cols[(v + i + 1) % 4], -2 + i * 1.3, 1.1 + r() * 0.6, 2.03, 0, 0, (r() - 0.5) * 0.2);
    b.box(5.8, 0.1, 6.2, WL.rust, 0, 2.95, 0.9, 0.1);
    for (const s of [-1, 1]) b.box(0.12, 2.6, 0.12, WL.plankDark, s * 2.6, 1.3, 3.8);
    b.box(1.0, 1.9, 0.08, WL.ironDark, 0.8, 0.95, 2.05);
    b.box(1.2, 0.6, 0.06, 0x2a2420, -1.3, 1.6, 2.04);
    bakeTyreStack(b, 3.2, 0, -1, 3, 0.9, r);
    b.cyl(0.02, 0.02, 2, 4, WL.ironDark, -2.2, 3.9, -1.6);
    b.box(0.02, 0.4, 0.6, WL.rags[v % WL.rags.length], -2.2, 4.6, -1.3);
  });
  const tTower = () => template('w-watch', (b) => bakeWatchtower(b, rand(600), 0, 0, 0, 0, 1, 6));
  const tTank = (v) => template('w-tank-' + v, (b) => {
    const R = 3 + v, H = 4 + v;
    b.cyl(R, R, H, 16, [WL.galv, WL.ironLight, 0xb8862e][v % 3], 0, H / 2, 0);
    for (const k of [0.33, 0.66]) b.cyl(R + 0.03, R + 0.03, 0.15, 16, WL.rust, 0, H * k, 0);
    b.add(coneGeo(R + 0.1, 0.6, 16), WL.iron, 0, H + 0.3, 0);
    for (let i = 0; i < 7; i++) b.box(0.05, H * 0.7, 0.25, WL.rust, Math.cos(i * 0.9) * R, H * 0.55, Math.sin(i * 0.9) * R, 0, -i * 0.9);
  });
  // torre de perforación de celosía
  const tDerrick = () => template('w-derrick', (b) => {
    const H = 16;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(boxGeo(0.3, H, 0.3), WL.rust, sx * 1.2, H / 2, sz * 1.2, sz * 0.09, 0, -sx * 0.09);
    for (let y = 1.5; y < H; y += 2.2) { const w = 2.7 - (y / H) * 2.2; for (const s of [-1, 1]) { b.box(w * 2, 0.15, 0.15, WL.rustDark, 0, y, s * w); b.box(0.15, 0.15, w * 2, WL.rustDark, s * w, y, 0); } }
    b.box(1.4, 0.8, 1.4, WL.ironDark, 0, H, 0);
    b.box(4, 0.4, 4, WL.ironDark, 0, 0.2, 0);
    b.box(3, 2.4, 2.4, WL.galv, 4, 1.2, 0);
  });
  // balancín: base fija (plantilla) + viga que cabecea (malla aparte)
  const tPumpBase = () => template('w-pump', (b) => {
    b.box(6, 0.5, 1.6, WL.ironDark, 0, 0.25, 0);
    for (const s of [-1, 1]) b.box(0.25, 4.4, 0.25, WL.ironDark, 0, 2.4, s * 0.6, s * -0.15);
    b.box(1.8, 1.6, 1.3, 0x4a4540, -2.2, 1.1, 0);
    b.cyl(0.16, 0.16, 2.2, 6, WL.steel, 3.1, 1.1, 0);
  });
  let beamGeo = null;
  const pumpBeam = () => {
    if (!beamGeo) {
      const b = new Baker();
      b.box(7.2, 0.5, 0.45, WL.orange, 0.3, 0, 0);
      b.box(0.5, 1.9, 0.6, WL.ironDark, 3.9, -0.7, 0);
      b.box(1.5, 0.8, 0.6, WL.ironDark, -3.2, -0.3, 0);
      beamGeo = b.geometry();
    }
    return beamGeo;
  };
  const tPumpTower = () => template('w-windpump', (b) => bakeWindPump(b, 0, 0, 0, 0, 1.3));
  const tFence = () => template('w-fence', (b) => {
    // tramo de valla de chapa y estacas (6 m)
    const cols = [WL.rust, WL.galv, WL.iron, WL.rustDark];
    for (let i = 0; i < 4; i++) b.box(1.6, 2 + (i % 2) * 0.4, 0.06, cols[i], -2.25 + i * 1.5, 1.1, (i % 2) * 0.08, 0, 0, (i - 1.5) * 0.04);
    for (let i = 0; i < 4; i++) b.add(coneGeo(0.06, 0.5, 4), WL.plank, -2.25 + i * 1.5, 2.6, 0);
    for (const x of [-3, 0, 3]) b.box(0.14, 2.6, 0.14, WL.plankDark, x, 1.3, -0.1);
  });
  // carguero de hélice estrellado
  const tPlane = () => template('w-plane', (b) => {
    const f = xf(b, 0, 0, 0, 0, 1);
    f.cyl(2.2, 2.0, 18, 12, 0x9a9488, 0, 1.2, 0, Math.PI / 2 - 0.06, 0, 0.12);
    f.add(coneGeo(2.0, 4, 12), 0x8a8478, 0, 1.6, 11, Math.PI / 2 - 0.06, 0, 0.12);
    f.box(20, 0.3, 3.2, 0x8a8478, 2, 1.8, 2, 0, 0.1, 0.18);
    f.box(5, 0.3, 2.4, 0x8a8478, 0, 2.6, -8.5, 0, 0, -0.1);
    f.box(0.3, 3.6, 2.4, 0x7a7468, 0, 4.0, -8.5);
    for (const s of [-5, 6]) f.cyl(0.7, 0.8, 1.6, 8, WL.ironDark, s, 1.4, 2.6, Math.PI / 2);
    f.add(icoGeo(1, 0), WL.sandLight, 2.5, 0.2, -2, 0, 0.3, 0, 6, 1.6, 5);
  });

  // ---------- rasgos por macro-celda ----------
  const feats = macroFeatures(190, 71, seed, (mi, mj, x, z, r) => {
    const d = rectDist(bounds, x, z);
    if (d < 110) return null;
    if (mesaH(x, z) > 0.5) return null;
    const roll = r();
    if (roll < 0.17) return { type: 'oil', x, z, r: 28, ry: r() * 6, n: 2 + Math.floor(r() * 3) };
    if (roll < 0.34) return { type: 'graveyard', x, z, r: 22, ry: r() * 6, n: 10 + Math.floor(r() * 10) };
    if (roll < 0.5) return { type: 'windpump', x, z, r: 8, ry: r() * 6 };
    if (roll < 0.62) return { type: 'camp', x, z, r: 18, ry: r() * 6 };
    if (roll < 0.66) return { type: 'plane', x, z, r: 14, ry: r() * 6 };
    return null;
  });
  const towns = new Map();
  const town = (ctx, n) => {
    if (!towns.has(n.key)) towns.set(n.key, n.r < 0.4 ? townLayout(ctx, n, { start: 18, len: 55 + n.r * 90, spacing: 11, setback: 4, rad: 4.5, p: 0.7 }) : []);
    return towns.get(n.key);
  };

  function* populate(ctx) {
    const { props, glow, r, x0, z0, size } = ctx;
    const zones = feats.near(x0, z0, x0 + size, z0 + size, 10).filter((f) => ctx.gap(f.x, f.z) > f.r * 0.5 + 6);
    const townZones = [];
    for (let i = Math.floor(x0 / 230) - 1; i <= Math.floor((x0 + size) / 230) + 1; i++) for (let j = Math.floor(z0 / 230) - 1; j <= Math.floor((z0 + size) / 230) + 1; j++) {
      const n = ctx.net.node(i, j);
      if (n.ok && n.r < 0.4 && Math.abs(n.x - (x0 + size / 2)) < 300 && Math.abs(n.z - (z0 + size / 2)) < 300) townZones.push({ x: n.x, z: n.z, r: 55 + n.r * 90, n });
    }
    yield;
    // --- poblados de chatarra en los cruces: chabolas, contenedores, torres y hogueras ---
    for (const tz of townZones) {
      for (const bl of town(ctx, tz.n)) {
        if (!ctx.inChunk(bl.x, bl.z) || mesaH(bl.x, bl.z) > 0.5) continue;
        const y = ctx.H(bl.x, bl.z);
        if (bl.k < 0.5) { props.stamp(tShack(Math.floor(bl.k * 16) % 4), bl.x, y, bl.z, bl.ry); ctx.obst(bl.x, bl.z, 3.6); }
        else if (bl.k < 0.75) {
          props.stamp(tStack(Math.floor(bl.k * 40) % 8), bl.x, y, bl.z, bl.ry + Math.PI / 2);
          const cs = Math.sin(bl.ry + Math.PI / 2), cn = Math.cos(bl.ry + Math.PI / 2);
          ctx.obst(bl.x + cs * 1.8, bl.z + cn * 1.8, 1.8); ctx.obst(bl.x - cs * 1.8, bl.z - cn * 1.8, 1.8);
          if (Math.floor(bl.k * 40) % 2) ctx.obst(bl.x - Math.cos(bl.ry) * 2.6, bl.z + Math.sin(bl.ry) * 2.6, 1.8);
        } else if (bl.k < 0.86) { props.stamp(tTower(), bl.x, y, bl.z, bl.ry); ctx.obst(bl.x, bl.z, 1.8); glow.stamp(tBulb(), bl.x, y + 7.6, bl.z, 0, 1.4, 1.4, 1.4, BULB); }
        else if (bl.k < 0.93) { props.stamp(tTank(Math.floor(bl.k * 30) % 2), bl.x, y, bl.z, bl.ry); ctx.obst(bl.x, bl.z, 3.6); }
        else { props.stamp(tFence(), bl.x, y, bl.z, bl.ry); ctx.obst(bl.x, bl.z, 1.2); }
        // hoguera en un bidón delante de algunas
        if ((bl.k * 97) % 1 < 0.35) {
          const fx = bl.x + Math.sin(bl.ry) * 5.5, fz = bl.z + Math.cos(bl.ry) * 5.5;
          if (ctx.gap(fx, fz) > 1.5) { const fy = ctx.H(fx, fz); props.stamp(tBarrel(), fx, fy, fz, 0); glow.stamp(tFlame(), fx, fy + 0.9, fz, bl.k * 6, 1, 1, 1, FIRE); ctx.obst(fx, fz, 0.45); }
        }
      }
    }
    yield;
    for (const f of zones) {
      const fr = rand(f.seed);
      if (f.type === 'oil') {
        for (let k = 0; k < f.n; k++) {
          const a = f.ry + k * 2.3, dd = 6 + k * 7;
          const x = f.x + Math.cos(a) * dd, z = f.z + Math.sin(a) * dd;
          if (!ctx.inChunk(x, z) || ctx.gap(x, z) < 7) continue;
          const y = ctx.H(x, z), ry = a + 1.2;
          if (k === 0) { props.stamp(tDerrick(), x, y, z, ry); ctx.obst(x, z, 2.2); ctx.obst(x + Math.cos(ry) * 4, z - Math.sin(ry) * 4, 1.8); glow.stamp(tBulb(), x, y + 16.6, z, 0, 2, 2, 2, rgb(WL.signal).map((v) => v * 3)); continue; }
          props.stamp(tPumpBase(), x, y, z, ry);
          ctx.obst(x - Math.cos(ry) * 2.2, z + Math.sin(ry) * 2.2, 1.3); ctx.obst(x, z, 1.2); ctx.obst(x + Math.cos(ry) * 3, z - Math.sin(ry) * 3, 0.6);
          const m = new THREE.Mesh(pumpBeam(), ctx.mats.prop);
          m.position.set(x, y + 4.6, z);
          m.rotation.set(0, ry, 0);
          m.castShadow = true;
          const ph = fr() * 6, sp = 1.1 + fr() * 0.5;
          let t = 0;
          ctx.spin(m, (dt) => { t += dt; m.rotation.z = Math.sin(t * sp + ph) * 0.3; });
        }
        if (ctx.inChunk(f.x, f.z)) {
          const tx = f.x - Math.cos(f.ry) * 14, tz = f.z + Math.sin(f.ry) * 14;
          if (ctx.gap(tx, tz) > 6) { props.stamp(tTank(1), tx, ctx.H(tx, tz), tz, 0); ctx.obst(tx, tz, 4.1); }
        }
      } else if (f.type === 'graveyard') {
        for (let k = 0; k < f.n; k++) {
          const a = fr() * 6.28, dd = Math.sqrt(fr()) * f.r;
          const x = f.x + Math.cos(a) * dd, z = f.z + Math.sin(a) * dd;
          if (!ctx.inChunk(x, z) || ctx.gap(x, z) < 3.5) continue;
          const y = ctx.H(x, z);
          if (fr() < 0.82) { props.stamp(tWreck(Math.floor(fr() * 6)), x, y - 0.05, z, fr() * 6); ctx.obst(x, z, 1.9); }
          else { props.stamp(tTyres(Math.floor(fr() * 3)), x, y, z, 0); ctx.obst(x, z, 0.7); }
        }
        if (ctx.inChunk(f.x, f.z) && ctx.gap(f.x, f.z) > 4) { props.stamp(tScrap(0), f.x, ctx.H(f.x, f.z), f.z, f.ry, 1.8); ctx.obst(f.x, f.z, 3.6); }
      } else if (f.type === 'windpump' && ctx.inChunk(f.x, f.z)) {
        const y = ctx.H(f.x, f.z);
        props.stamp(tPumpTower(), f.x, y, f.z, f.ry);
        ctx.obst(f.x, f.z, 1.1); ctx.obst(f.x + Math.cos(f.ry) * 2.6, f.z - Math.sin(f.ry) * 2.6 + 1, 1.5);
        const m = new THREE.Mesh(windRotorGeo(Baker), ctx.mats.prop);
        m.position.set(f.x + Math.sin(f.ry) * 0.45, y + WINDPUMP_HUB * 1.3, f.z + Math.cos(f.ry) * 0.45);
        m.rotation.y = f.ry;
        m.scale.setScalar(1.3);
        m.castShadow = true;
        const sp = 1.2 + fr();
        ctx.spin(m, (dt) => { m.rotation.z -= dt * sp; });
        props.stamp(tSkull(), f.x + 5, ctx.H(f.x + 5, f.z + 3), f.z + 3, fr() * 6);
      } else if (f.type === 'camp') {
        // campamento: anillo de contenedores y vallas, torre de vigía y hoguera en el centro
        for (let k = 0; k < 8; k++) {
          const a = f.ry + (k / 8) * Math.PI * 2, dd = 13;
          const x = f.x + Math.cos(a) * dd, z = f.z + Math.sin(a) * dd;
          if (!ctx.inChunk(x, z) || ctx.gap(x, z) < 4) continue;
          const y = ctx.H(x, z), ry = -a;
          if (k % 2) { props.stamp(tContainer(k + Math.floor(fr() * 4)), x, y, z, ry); ctx.obst(x + Math.sin(ry) * 1.6, z + Math.cos(ry) * 1.6, 1.6); ctx.obst(x - Math.sin(ry) * 1.6, z - Math.cos(ry) * 1.6, 1.6); }
          else if (k !== 0) { props.stamp(tFence(), x, y, z, ry + Math.PI / 2); ctx.obst(x, z, 1.4); }
        }
        if (ctx.inChunk(f.x, f.z) && ctx.gap(f.x, f.z) > 3) {
          const y = ctx.H(f.x, f.z);
          props.stamp(tBarrel(), f.x, y, f.z, 0);
          glow.stamp(tFlame(), f.x, y + 0.9, f.z, 0, 1.4, 1.6, 1.4, FIRE);
          ctx.obst(f.x, f.z, 0.5);
          const tx = f.x + 6, tz = f.z - 4;
          if (ctx.gap(tx, tz) > 3) { const ty = ctx.H(tx, tz); props.stamp(tTower(), tx, ty, tz, f.ry); ctx.obst(tx, tz, 1.8); glow.stamp(tBulb(), tx, ty + 7.6, tz, 0, 1.4, 1.4, 1.4, BULB); }
          props.stamp(tDrums(), f.x - 4, ctx.H(f.x - 4, f.z + 3), f.z + 3, fr() * 6);
          ctx.obst(f.x - 3.7, f.z + 3.3, 1.0);
        }
      } else if (f.type === 'plane' && ctx.inChunk(f.x, f.z)) {
        props.stamp(tPlane(), f.x, ctx.H(f.x, f.z) - 0.3, f.z, f.ry);
        const cs = Math.cos(f.ry), sn = Math.sin(f.ry);
        for (let s = -8; s <= 10; s += 3) ctx.obst(f.x + sn * s, f.z + cs * s, 2.2);
      }
    }
    yield;
    // --- dispersión: rocas, matojos, cactus, árboles secos, huesos, chatarra ---
    const allZones = zones.concat(townZones.map((t) => ({ x: t.x, z: t.z, r: t.r * 0.5 })));
    yield* scatter(ctx, 7.5, (x, z) => {
      const dc = ctx.d(x, z);
      if (dc < 8 || ctx.gap(x, z) < 2.5) return;
      if (inZones(allZones, x, z, 2)) return;
      const y = ctx.H(x, z);
      const mh = mesaH(x, z);
      const sk = saltK(x, z, dc), bk = bedK(x, z, dc);
      const roll = r();
      if (mh > 1.5) { if (roll < 0.04) props.stamp(tRock(Math.floor(r() * 3)), x, y - 0.2, z, r() * 6, 1 + r(), 0.8, 1 + r()); return; }
      if (sk > 0.5) { if (roll < 0.01) { props.stamp(tSkull(), x, y, z, r() * 6); ctx.obst(x, z, 0.6); } return; }
      if (bk > 0.3) { if (roll < 0.35) { const s = 0.3 + r() * 0.7; props.stamp(tRock(Math.floor(r() * 3)), x, y - 0.1, z, r() * 6, s, s * 0.6, s); } else if (roll < 0.4) props.stamp(tTree(Math.floor(r() * 4)), x, y, z, r() * 6, 1); return; }
      // cinturón de chatarra alrededor del fortín: coches, montones, neumáticos y hogueras
      if (dc < 45) {
        const k = roll * (1 + dc / 20);
        if (k < 0.05) { props.stamp(tWreck(Math.floor(r() * 6)), x, y - 0.05, z, r() * 6); ctx.obst(x, z, 1.9); return; }
        if (k < 0.08) { const s = 0.8 + r() * 0.8; props.stamp(tScrap(Math.floor(r() * 3)), x, y, z, r() * 6, s); ctx.obst(x, z, 2 * s); return; }
        if (k < 0.12) { props.stamp(tTyres(Math.floor(r() * 3)), x, y, z, 0); ctx.obst(x, z, 0.7); return; }
        if (k < 0.135) { props.stamp(tBarrel(), x, y, z, 0); glow.stamp(tFlame(), x, y + 0.9, z, r() * 6, 1, 1, 1, FIRE); ctx.obst(x, z, 0.45); return; }
        if (k < 0.15) { props.stamp(tDrums(), x, y, z, r() * 6); ctx.obst(x, z, 1); return; }
      }
      const sc = scrubN(x * 0.01, z * 0.01);
      if (roll < 0.06 + sc * 0.12) props.stamp(tScrub(Math.floor(r() * 3)), x, y, z, r() * 6, 1, 1, 1, tintOf(r, 0.12));
      else if (roll < 0.08 + sc * 0.14) { const s = 0.9 + r() * 0.6; props.stamp(tCactus(Math.floor(r() * 5)), x, y, z, r() * 6, s); ctx.obst(x, z, 0.35 * s); }
      else if (roll < 0.095 + sc * 0.15) { props.stamp(tTree(Math.floor(r() * 4)), x, y, z, r() * 6, 1 + r() * 0.4); ctx.obst(x, z, 0.3); }
      else if (roll < 0.13 + sc * 0.15) { const s = 0.5 + r() * 1.8; props.stamp(tRock(Math.floor(r() * 3)), x, y - 0.15 * s, z, r() * 6, s, s * (0.6 + r() * 0.5), s); if (s > 1) ctx.obst(x, z, s * 0.9); }
      else if (roll < 0.135 + sc * 0.15) { props.stamp(tSkull(), x, y, z, r() * 6); ctx.obst(x, z, 0.6); }
      else if (roll < 0.14 + sc * 0.15 && dc > 40) { props.stamp(tWreck(Math.floor(r() * 6)), x, y - 0.05, z, r() * 6); ctx.obst(x, z, 1.9); }
      else if (roll < 0.145 + sc * 0.15) { props.stamp(tTyres(Math.floor(r() * 3)), x, y, z, 0); ctx.obst(x, z, 0.7); }
    });
    // coches abandonados en las cunetas
    for (const road of ctx.roads) {
      if (hash2(Math.floor(road.xs[0]), Math.floor(road.zs[0]), seed + 13) > 0.5) continue;
      const i = Math.floor(road.n * (0.3 + hash2(road.n, 7, seed) * 0.4));
      if (i < 2 || i > road.n - 3) continue;
      const tx = road.xs[i + 1] - road.xs[i - 1], tz = road.zs[i + 1] - road.zs[i - 1], l = Math.hypot(tx, tz) || 1;
      const side = hash2(i, road.n, seed) < 0.5 ? -1 : 1, off = road.halfW + 3;
      const x = road.xs[i] + (tz / l) * off * side, z = road.zs[i] - (tx / l) * off * side;
      if (!ctx.inChunk(x, z) || ctx.gap(x, z) < 2.2 || ctx.d(x, z) < 20) continue;
      props.stamp(tWreck(i % 6), x, ctx.H(x, z) - 0.05, z, Math.atan2(tx, tz) + 0.4 * side);
      ctx.obst(x, z, 1.9);
    }
  }

  // ---------- carreteras ----------
  const road = {
    color: (k) => (k === 'highway' || k === 'ring' ? P.asphaltHw : k === 'exit' ? P.asphalt : P.asphalt),
    junction: P.asphaltHw,
    marks(rd, mark, i) {
      const w = rd.halfW;
      // línea amarilla comida por la arena: falta a trozos
      if (hash2(i, Math.floor(rd.xs[0]), seed) > 0.3) mark(0, 0.16, P.line, true);
      // arena acumulada en los bordes
      mark(-w + 0.35, 0.7, P.drift, false); mark(w - 0.35, 0.7, P.drift, false);
      if (hash2(i, 3, seed + 5) < 0.25) mark(-w + 1.0, 0.6, P.drift, true);
    },
  };

  return {
    id: 'wasteland', water: null, coverCity: true,
    widths: { highway: 5.2, road: 3.6, ring: 4.8, exit: 3 },
    fade: { color: 0xe7b47e, near: 230, far: 440 },
    natural, ground, populate, road,
    // buitres en círculo, polvo que arrastra el viento, remolinos y tormenta en el horizonte
    ambient({ group }) {
      const birds = birdFlocks({ group, color: 0x2e2620, flocks: 2, per: 5, seed: seed + 3 });
      const motes = dustMotes({ seed });
      const storm = sandStorm({ R: 330, seed });
      const H = (x, z) => natural(x, z, rectDist(bounds, x, z));
      const devils = [dustDevil({ heightAt: H, orbit: 80, phase: 0, seed: seed + 1 }), dustDevil({ heightAt: H, orbit: 120, phase: 2.5, seed: seed + 2 })];
      group.add(motes.points, storm.group, ...devils.map((d) => d.group));
      return {
        update(dt, t, x, z) {
          birds.update(dt, t, x, z);
          motes.update(dt, t, x, z, Math.max(0, H(x, z)) - 4);
          storm.update(dt, t, x, z, 0);
          for (const d of devils) d.update(dt, t, x, z);
        },
        dispose() { birds.dispose(); motes.dispose(); storm.dispose(); for (const d of devils) d.dispose(); group.remove(motes.points, storm.group, ...devils.map((d) => d.group)); },
      };
    },
  };
}
