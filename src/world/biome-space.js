// «Puerto espacial» → el vacío: la plataforma de la ciudad queda rodeada por un anillo de autopista
// de neón; de él salen autopistas elevadas (skyways) que suben y bajan entre islas flotantes
// (asteroides con la cara de arriba pavimentada) con cúpulas, cristales, antenas y hangares.
// Fuera de las autopistas y las islas no hay nada: surfaceAt = 'void'.
import { smooth, rand, seedOf, hash2 } from './noise.js';
import { template, rgb, mix } from './geo.js';
import { boxGeo, icoGeo, coneGeo } from '../themes/urban/parts.js';
import { domeGeo, rail, skirt } from './common.js';
import { SPACE } from '../kit.js';

const S = {
  deck: rgb(SPACE.deck), lane: rgb(0x1a2030), laneHw: rgb(0x161b28), edge: rgb(SPACE.deckEdge), hull: rgb(SPACE.hullDeep),
  rock: [rgb(0x4a4560), rgb(0x3b3750), rgb(0x564d6e), rgb(0x2f2c40)],
  cyan: rgb(SPACE.cyan).map((v) => v * 1.5), orange: rgb(SPACE.orange).map((v) => v * 1.5), magenta: rgb(SPACE.magenta).map((v) => v * 1.5), violet: rgb(SPACE.violet).map((v) => v * 1.7),
  dash: rgb(SPACE.cyan).map((v) => v * 1.1),
};

export function spaceBiome(seed) {
  const LIFT = 0.1;
  const tDome = (v) => template('s-dome-' + v, (b) => {
    const R = 4 + v * 2.5;
    b.cyl(R + 0.5, R + 0.7, 1, 18, SPACE.hullDark, 0, 0.5, 0);
    b.add(domeGeo(18), [0x5a7fb0, 0x6b5aa8, 0x4a8f9a][v], 0, 1, 0, 0, 0, 0, R, R * 0.8, R);
    b.box(2.2, 2.4, 2.6, SPACE.hull, 0, 1.2, R + 0.8);
  });
  const tHangar = () => template('s-hangar', (b) => {
    b.box(14, 1, 12, SPACE.deckEdge, 0, 0.5, 0);
    b.cyl(6, 6, 12, 12, SPACE.hull, 0, 1, 0, Math.PI / 2, 0, 0);
    b.box(9, 5, 0.3, SPACE.glassDark, 0, 3, 6.05);
    b.box(14.2, 0.5, 12.2, SPACE.hullDark, 0, 1, 0);
  });
  const tAntenna = () => template('s-ant', (b) => {
    b.cyl(0.2, 0.45, 12, 6, SPACE.metal, 0, 6, 0);
    for (const y of [4, 7, 10]) b.box(2.4, 0.15, 0.15, SPACE.metal, 0, y, 0, 0, y, 0);
    b.add(coneGeo(2.2, 1, 12), SPACE.hull, 0.8, 9, 0, 0, 0, -1.1);
    b.box(2, 1, 2, SPACE.hullDeep, 0, 0.5, 0);
  });
  const tCrystal = () => template('s-crystal', (b) => {
    const r = rand(5);
    for (let k = 0; k < 5; k++) {
      const h = 2 + r() * 4;
      b.add(coneGeo(0.5 + r() * 0.4, h, 4), 0xffffff, (r() - 0.5) * 2, h / 2, (r() - 0.5) * 2, (r() - 0.5) * 0.7, r() * 3, (r() - 0.5) * 0.7);
    }
  });
  const tCrystalBase = () => template('s-crystal-b', (b) => { b.add(icoGeo(1.6, 0), 0x3b3750, 0, 0.2, 0, 0, 0, 0, 1.3, 0.5, 1.3); });
  const tGlowDot = () => template('s-dot', (b) => { b.box(0.35, 0.35, 0.35, 0xffffff, 0, 0, 0); });
  const tPad = () => template('s-pad', (b) => { b.cyl(6, 6.2, 0.4, 20, SPACE.deckEdge, 0, 0.2, 0); b.cyl(4.8, 4.8, 0.42, 20, SPACE.deck, 0, 0.2, 0); });
  const tTree = () => template('s-tree', (b) => { b.cyl(0.12, 0.18, 1.6, 5, 0x6b5a4a, 0, 0.8, 0); b.add(icoGeo(1, 0), 0x3fb39a, 0, 2.2, 0, 0, 0, 0, 1.1, 1.3, 1.1); });
  const tRock = (v) => template('s-rock-' + v, (b) => {
    const r = rand(40 + v);
    b.add(icoGeo(1, 1), [0x4a4560, 0x3b3750, 0x564d6e][v], 0, 0, 0, r(), r(), r(), 1, 0.8, 1.1);
    b.add(icoGeo(0.5, 0), 0x2f2c40, 0.7, 0.3, 0.2, r(), r(), r());
  });
  const CRY = [S.cyan, S.magenta, S.violet];

  function island(ctx, n) {
    const { props, glow } = ctx;
    const top = n.h + LIFT - 0.02;
    const N = 16, R = n.isl;
    const ring = [];
    for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2; const rr = R * ctx.islandShape(n, a); ring.push([n.x + Math.cos(a) * rr, n.z + Math.sin(a) * rr, a]); }
    const r = rand(seedOf(n.i, n.j, seed, 9));
    const ref = [n.x, top - R * 0.4, n.z];
    for (let k = 0; k < N; k++) {
      const [ax, az] = ring[k], [bx, bz] = ring[(k + 1) % N];
      // cubierta
      props.tri(n.x, top, n.z, bx, top, bz, ax, top, az, ...(k % 2 ? S.deck : mix(S.deck, S.edge, 0.25)));
      // canto metálico
      skirt(props, [ax, top, az], [bx, top, bz], 1.2, S.edge, ref);
      // panza de roca: dos anillos y la punta
      const k1 = 0.9, k2 = 0.55 + hash2(n.i * 31 + k, n.j, seed) * 0.15;
      const y1 = top - 1.2, y2 = top - R * 0.45, y3 = top - R * (0.9 + n.r * 0.5);
      const A1 = [n.x + (ax - n.x) * k1, y1 - 0.6, n.z + (az - n.z) * k1], B1 = [n.x + (bx - n.x) * k1, y1 - 0.6, n.z + (bz - n.z) * k1];
      const A2 = [n.x + (ax - n.x) * k2, y2, n.z + (az - n.z) * k2], B2 = [n.x + (bx - n.x) * k2, y2, n.z + (bz - n.z) * k2];
      const tip = [n.x + (r() - 0.5) * 3, y3, n.z + (r() - 0.5) * 3];
      const rc = S.rock[k % 4];
      props.quadOut([ax, y1, az], [bx, y1, bz], B1, A1, S.hull, ref);
      props.quadOut(A1, B1, B2, A2, rc, ref);
      props.tri(A2[0], A2[1], A2[2], B2[0], B2[1], B2[2], tip[0], tip[1], tip[2], ...S.rock[(k + 1) % 4]);
      // borde de neón
      const g = k % 4 === 0 ? S.orange : S.cyan;
      rail(glow, [ax, top, az], [bx, top, bz], 0.12, 0.16, g, -0.02);
    }
    // contenido: según el nodo
    const free = (x, z, rad) => ctx.gap(x, z) > rad + 1 && Math.hypot(x - n.x, z - n.z) < R - rad - 1.5;
    const placed = [];
    const ok = (x, z, rad) => free(x, z, rad) && placed.every((p) => Math.hypot(p[0] - x, p[1] - z) > p[2] + rad + 1);
    const kinds = n.r < 0.3 ? ['dome', 'dome', 'hangar', 'antenna', 'crystal', 'tree', 'tree'] : n.r < 0.6 ? ['crystal', 'crystal', 'antenna', 'crystal', 'pad', 'tree'] : ['dome', 'pad', 'antenna', 'crystal', 'tree', 'tree', 'tree'];
    for (let t = 0; t < 40 && kinds.length; t++) {
      const kind = kinds[0];
      const rad = { dome: 7, hangar: 8, antenna: 1.5, crystal: 2.2, pad: 6.4, tree: 1.2 }[kind];
      const a = r() * Math.PI * 2, d = r() * (R - rad - 1);
      const x = n.x + Math.cos(a) * d, z = n.z + Math.sin(a) * d;
      if (!ok(x, z, rad)) continue;
      kinds.shift();
      placed.push([x, z, rad]);
      const ry = r() * 6;
      if (kind === 'dome') { const v = Math.floor(r() * 3); props.stamp(tDome(v), x, top, z, ry); ctx.obst(x, z, 4.6 + v * 2.5); glow.stamp(tGlowDot(), x, top + 1.1, z + 0, 0, 3 + v * 1.5, 0.4, 3 + v * 1.5, S.cyan); }
      else if (kind === 'hangar') { props.stamp(tHangar(), x, top, z, ry); ctx.obst(x, z, 7); }
      else if (kind === 'antenna') { props.stamp(tAntenna(), x, top, z, ry); glow.stamp(tGlowDot(), x, top + 12.3, z, 0, 1.4, 1.4, 1.4, S.orange); ctx.obst(x, z, 1.3); }
      else if (kind === 'crystal') { props.stamp(tCrystalBase(), x, top, z, ry); glow.stamp(tCrystal(), x, top, z, ry, 1, 1, 1, CRY[Math.floor(r() * 3)]); ctx.obst(x, z, 2); }
      else if (kind === 'pad') { props.stamp(tPad(), x, top, z, 0); glow.stamp(tGlowDot(), x, top + 0.42, z, 0, 9, 0.05, 0.3, S.orange); glow.stamp(tGlowDot(), x, top + 0.42, z, Math.PI / 2, 9, 0.05, 0.3, S.orange); }
      else if (kind === 'tree') { props.stamp(tTree(), x, top, z, ry, 1 + r() * 0.5); ctx.obst(x, z, 0.5); }
    }
  }

  function* populate(ctx) {
    for (const n of ctx.nodesIn()) island(ctx, n);
    yield;
    // asteroides de adorno, lejos de las autopistas
    const r = ctx.r;
    const count = Math.floor(r() * 4);
    for (let k = 0; k < count; k++) {
      const x = ctx.x0 + r() * ctx.size, z = ctx.z0 + r() * ctx.size;
      if (ctx.d(x, z) < 60 || ctx.gap(x, z) < 30) continue;
      const s = 3 + r() * r() * 16;
      const y = (r() - 0.6) * 120;
      ctx.props.stamp(tRock(Math.floor(r() * 3)), x, y, z, r() * 6, s, s * (0.6 + r() * 0.5), s * (0.8 + r() * 0.4));
    }
  }

  const road = {
    color: (k) => (k === 'highway' || k === 'ring' ? S.laneHw : S.lane),
    junction: S.laneHw,
    marks(rd, mark) {
      if (rd.kind === 'highway' || rd.kind === 'ring') { mark(-rd.halfW / 2, 0.14, S.dash, true); mark(rd.halfW / 2, 0.14, S.dash, true); }
      else mark(0, 0.14, S.dash, true);
    },
    // todas las autopistas van colgadas en el vacío: canto, panza y bordes de neón
    edges({ road: rd, L0, R0, L1, R1, props, glow }) {
      const ref = [(L0[0] + R1[0]) / 2, L0[1] - 0.5, (L0[2] + R1[2]) / 2];
      skirt(props, L0, L1, 0.8, S.edge, ref);
      skirt(props, R0, R1, 0.8, S.edge, ref);
      props.quadOut([L0[0], L0[1] - 0.8, L0[2]], [L1[0], L1[1] - 0.8, L1[2]], [R1[0], R1[1] - 0.8, R1[2]], [R0[0], R0[1] - 0.8, R0[2]], S.hull, [ref[0], ref[1] + 2, ref[2]]);
      const g = rd.kind === 'road' ? S.violet : rd.kind === 'ring' ? S.orange : S.cyan;
      rail(glow, L0, L1, 0.14, 0.12, g, 0.02);
      rail(glow, R0, R1, 0.14, 0.12, g, 0.02);
      // franja de luz debajo
      rail(glow, [(L0[0] + R0[0]) / 2, L0[1] - 0.86, (L0[2] + R0[2]) / 2], [(L1[0] + R1[0]) / 2, L1[1] - 0.86, (L1[2] + R1[2]) / 2], 0.05, 0.3, g, 0);
    },
  };

  return {
    id: 'space', water: null, space: true,
    widths: { highway: 5, road: 3.6, ring: 5, exit: 3 },
    fade: { color: 0x0a0d22, near: 280, far: 450 },
    propMat: { roughness: 0.55, metalness: 0.25 },
    glowFade: false,
    natural: () => 0, ground: () => S.deck, populate, road,
  };
}
