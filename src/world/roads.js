// Red de carreteras infinita y determinista: un anillo alrededor de la ciudad, una salida recta por
// cada calle del borde, radios hasta los primeros nodos y una rejilla gruesa de nodos con jitter
// unidos por curvas (autovías cada 3 filas/columnas, carreteras secundarias con probabilidad).
// Cada tramo es una polilínea con alturas (perfil suavizado, puentes sobre el agua) y se indexa
// en cubos de 32 m para responder rápido «¿qué carretera tengo cerca?».
import { hash2, smooth } from './noise.js';

export const CELL = 230; // separación media de nodos
export const STEP = 5; // muestreo de las polilíneas (m)
export const BS = 32; // tamaño de cubo del índice espacial
export const MAXR = 28; // alcance máximo de una carretera (calzada + explanación)

export function rectDist(b, x, z) {
  const dx = Math.max(b.minX - x, 0, x - b.maxX), dz = Math.max(b.minZ - z, 0, z - b.maxZ);
  return Math.hypot(dx, dz);
}

function bezier(ax, az, c1x, c1z, c2x, c2z, bx, bz) {
  // muestreo fino y luego remuestreo a paso constante
  const fine = [];
  const N = 96;
  for (let i = 0; i <= N; i++) {
    const t = i / N, u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    fine.push([a * ax + b * c1x + c * c2x + d * bx, a * az + b * c1z + c * c2z + d * bz]);
  }
  return resample(fine);
}
function resample(pts, closed = false) {
  const out = [pts[0].slice()];
  let acc = 0; // recorrido desde el último punto emitido
  for (let i = 1; i < pts.length; i++) {
    let px = pts[i - 1][0], pz = pts[i - 1][1];
    const qx = pts[i][0], qz = pts[i][1];
    let seg = Math.hypot(qx - px, qz - pz);
    while (seg > 1e-9 && acc + seg >= STEP) {
      const need = STEP - acc, t = need / seg;
      px += (qx - px) * t; pz += (qz - pz) * t;
      out.push([px, pz]);
      seg -= need;
      acc = 0;
    }
    acc += seg;
  }
  const last = pts[pts.length - 1], o = out[out.length - 1];
  const tail = Math.hypot(last[0] - o[0], last[1] - o[1]);
  if (closed) { if (tail < STEP * 0.5) out.pop(); }
  else if (tail > STEP * 0.35) out.push(last.slice());
  else out[out.length - 1] = last.slice();
  return out;
}

function smoothArr(h, rad, iters, closed, fixEnds) {
  const n = h.length;
  let a = Float32Array.from(h);
  for (let it = 0; it < iters; it++) {
    const b = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let k = -rad; k <= rad; k++) {
        let j = i + k;
        if (closed) j = (j + n) % n;
        else if (j < 0 || j >= n) continue;
        s += a[j]; c++;
      }
      b[i] = s / c;
    }
    if (fixEnds && !closed) { b[0] = a[0]; b[n - 1] = a[n - 1]; }
    a = b;
  }
  return a;
}

// recorta la pendiente entre muestras a `g` (subida/bajada por metro) sin mover los extremos
function limitGrade(h, xs, zs, g, closed) {
  const n = h.length;
  const lim = (i, j) => Math.hypot(xs[i] - xs[j], zs[i] - zs[j]) * g;
  for (let it = 0; it < 4; it++) {
    for (let i = 1; i < n; i++) {
      if (!closed && i === n - 1) break;
      const d = lim(i, i - 1);
      if (h[i] > h[i - 1] + d) h[i] = h[i - 1] + d; else if (h[i] < h[i - 1] - d) h[i] = h[i - 1] - d;
    }
    for (let i = n - 2; i >= 0; i--) {
      if (!closed && i === 0) break;
      const d = lim(i, i + 1);
      if (h[i] > h[i + 1] + d) h[i] = h[i + 1] + d; else if (h[i] < h[i + 1] - d) h[i] = h[i + 1] - d;
    }
    if (closed) {
      const d = lim(0, n - 1);
      if (h[0] > h[n - 1] + d) h[0] = h[n - 1] + d; else if (h[0] < h[n - 1] - d) h[0] = h[n - 1] - d;
    }
  }
}

export class Network {
  // o: { bounds, exits, seed, terrain(x,z), water, space, widths: { highway, road, ring, exit } }
  constructor(o) {
    Object.assign(this, o);
    this.nodes = new Map();
    this.cells = new Set();
    this.buckets = new Map();
    this.ready = new Set();
    this.roads = [];
    this.nodeRoads = new Map();
    this.nextId = 1;
    this.keep = (o.ring ?? 36) + 80; // sin nodos tan cerca de la ciudad
    this.buildStatic();
  }

  // ---------- nodos ----------
  node(i, j) {
    const k = i + ',' + j;
    let n = this.nodes.get(k);
    if (n) return n;
    const s = this.seed;
    const x = (i + 0.5 + (hash2(i, j, s + 11) - 0.5) * 0.6) * CELL;
    const z = (j + 0.5 + (hash2(i, j, s + 12) - 0.5) * 0.6) * CELL;
    const d = rectDist(this.bounds, x, z);
    let ok = d > this.keep;
    let h;
    if (this.space) {
      h = (hash2(i, j, s + 13) - 0.5) * 34 * smooth(this.keep, this.keep + 400, d);
      // algunos nodos faltan: huecos en el vacío
      if (hash2(i, j, s + 14) < 0.12) ok = false;
    } else {
      // cota del cruce: media del terreno alrededor (un nodo al pie de un acantilado no deja una
      // carretera colgada de la pared), y fuera si cae en un sitio muy abrupto
      const h0 = this.terrain(x, z);
      let sum = h0, lo = h0, hi = h0;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2, t = this.terrain(x + Math.cos(a) * 14, z + Math.sin(a) * 14);
        sum += t; if (t < lo) lo = t; if (t > hi) hi = t;
      }
      h = sum / 9;
      if (hi - lo > 9) ok = false;
      if (this.water != null && Math.min(h, h0) < this.water + 0.8) ok = false;
    }
    n = { i, j, x, z, h, ok, key: k, r: hash2(i, j, s + 15), d, isl: this.space ? 20 + hash2(i, j, s + 16) * 20 : 0 };
    this.nodes.set(k, n);
    return n;
  }

  // ---------- carreteras fijas: anillo, salidas y radios ----------
  buildStatic() {
    const b = this.bounds, R = this.ring ?? 36;
    const pts = [];
    const arc = (cx, cz, a0, a1) => { for (let k = 1; k < 12; k++) { const a = a0 + ((a1 - a0) * k) / 12; pts.push([cx + Math.cos(a) * R, cz + Math.sin(a) * R]); } };
    pts.push([b.minX, b.minZ - R], [b.maxX, b.minZ - R]);
    arc(b.maxX, b.minZ, -Math.PI / 2, 0);
    pts.push([b.maxX + R, b.minZ], [b.maxX + R, b.maxZ]);
    arc(b.maxX, b.maxZ, 0, Math.PI / 2);
    pts.push([b.maxX, b.maxZ + R], [b.minX, b.maxZ + R]);
    arc(b.minX, b.maxZ, Math.PI / 2, Math.PI);
    pts.push([b.minX - R, b.maxZ], [b.minX - R, b.minZ]);
    arc(b.minX, b.minZ, Math.PI, Math.PI * 1.5);
    pts.push([b.minX, b.minZ - R]);
    const ring = this.addRoad(resample(pts, true), { kind: 'ring', halfW: this.widths.ring, closed: true });
    this.ringRoad = ring;

    // salidas: rectas desde dentro de la ciudad (4 m) hasta el anillo
    for (const e of this.exits) {
      const sx = e.x - e.dx * 4, sz = e.z - e.dz * 4;
      const ex = e.x + e.dx * R, ez = e.z + e.dz * R;
      const line = [];
      const L = Math.hypot(ex - sx, ez - sz), n = Math.max(2, Math.round(L / STEP));
      for (let k = 0; k <= n; k++) line.push([sx + ((ex - sx) * k) / n, sz + ((ez - sz) * k) / n]);
      const hEnd = this.ringHeightAt(ex, ez);
      this.addRoad(line, { kind: 'exit', halfW: this.widths.exit, hA: this.cityY - 0.08, hB: hEnd, cityStart: 4, straight: true });
    }

    // radios: del anillo a los nodos de la primera corona
    const ci0 = Math.floor((b.minX - this.keep - CELL * 2) / CELL), ci1 = Math.floor((b.maxX + this.keep + CELL * 2) / CELL);
    const cj0 = Math.floor((b.minZ - this.keep - CELL * 2) / CELL), cj1 = Math.floor((b.maxZ + this.keep + CELL * 2) / CELL);
    for (let i = ci0; i <= ci1; i++) for (let j = cj0; j <= cj1; j++) {
      const n = this.node(i, j);
      if (!n.ok) continue;
      const nb = [this.node(i + 1, j), this.node(i - 1, j), this.node(i, j + 1), this.node(i, j - 1)];
      if (!nb.some((m) => m.d <= this.keep)) continue;
      // punto del anillo más cercano
      let bi = 0, bd = Infinity;
      for (let k = 0; k < ring.n; k++) { const d = Math.hypot(ring.xs[k] - n.x, ring.zs[k] - n.z); if (d < bd) { bd = d; bi = k; } }
      const px = ring.xs[bi], pz = ring.zs[bi];
      // normal hacia fuera del anillo en ese punto
      const cx = Math.max(b.minX, Math.min(px, b.maxX)), cz = Math.max(b.minZ, Math.min(pz, b.maxZ));
      let nx = px - cx, nz = pz - cz;
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const L = bd;
      const dx = (n.x - px) / L, dz = (n.z - pz) / L;
      const line = bezier(px, pz, px + nx * L * 0.4, pz + nz * L * 0.4, n.x - dx * L * 0.3, n.z - dz * L * 0.3, n.x, n.z);
      const rd = this.addRoad(line, { kind: 'highway', halfW: this.widths.highway, hA: ring.hs[bi], hB: n.h, b: n });
      this.linkNode(n, rd);
    }
  }

  ringHeightAt(x, z) {
    const r = this.ringRoad;
    let bi = 0, bd = Infinity;
    for (let k = 0; k < r.n; k++) { const d = (r.xs[k] - x) ** 2 + (r.zs[k] - z) ** 2; if (d < bd) { bd = d; bi = k; } }
    return r.hs[bi];
  }

  linkNode(n, road) {
    if (!this.nodeRoads.has(n.key)) this.nodeRoads.set(n.key, []);
    this.nodeRoads.get(n.key).push(road);
  }

  // ---------- perfil de alturas ----------
  addRoad(pts, opt) {
    const n = pts.length;
    const xs = new Float32Array(n), zs = new Float32Array(n);
    pts.forEach((p, i) => { xs[i] = p[0]; zs[i] = p[1]; });
    const road = { id: this.nextId++, xs, zs, n, hs: null, br: new Uint8Array(n), halfW: opt.halfW, kind: opt.kind, closed: !!opt.closed, a: opt.a || null, b: opt.b || null };
    const base = new Float32Array(n);
    let hs;
    if (this.space) {
      const hA = opt.hA ?? 0, hB = opt.hB ?? 0;
      hs = new Float32Array(n);
      // sobre la cubierta de una isla la calzada va plana (a su cota) y la rampa empieza al salir
      const acc = new Float32Array(n);
      for (let i = 1; i < n; i++) acc[i] = acc[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
      const L = acc[n - 1] || 1;
      const sA = opt.a ? opt.a.isl * 1.12 + 2 : 0, sB = opt.b ? opt.b.isl * 1.12 + 2 : 0;
      const span = Math.max(1, L - sA - sB);
      for (let i = 0; i < n; i++) {
        if (opt.closed) { hs[i] = this.cityY; continue; }
        let t = Math.min(1, Math.max(0, (acc[i] - sA) / span));
        t = t * t * (3 - 2 * t);
        hs[i] = hA + (hB - hA) * t;
      }
    } else {
      for (let i = 0; i < n; i++) base[i] = this.terrain(xs[i], zs[i]);
      hs = Float32Array.from(base);
      if (opt.straight) for (let i = 0; i < n; i++) { const t = i / (n - 1); hs[i] = opt.hA + (opt.hB - opt.hA) * t * t * (3 - 2 * t); }
      if (opt.hA != null) hs[0] = opt.hA;
      if (opt.hB != null) hs[n - 1] = opt.hB;
      hs = smoothArr(hs, 4, 3, road.closed, true);
      // pendiente máxima: la calzada no trepa paredes (el terreno se explana a su cota: trinchera o
      // terraplén) y un suavizado corto redondea los cambios de rasante
      limitGrade(hs, xs, zs, this.maxGrade ?? 0.11, road.closed);
      hs = smoothArr(hs, 2, 2, road.closed, true);
      if (this.water != null) {
        const top = this.water + 1.7;
        const wet = new Uint8Array(n);
        for (let i = 0; i < n; i++) if (base[i] < this.water + 0.5) wet[i] = 1;
        for (let it = 0; it < 3; it++) {
          for (let i = 0; i < n; i++) if (wet[i] && hs[i] < top) hs[i] = top;
          hs = smoothArr(hs, 2, 1, road.closed, true);
        }
        for (let i = 0; i < n; i++) if (wet[i] && hs[i] < top) hs[i] = top;
        // puente: sobre agua, y un tramo de estribo a cada lado
        for (let i = 0; i < n; i++) if (wet[i]) for (let k = -1; k <= 1; k++) { const j = i + k; if (j >= 0 && j < n) road.br[j] = 1; }
      }
    }
    // dentro de la ciudad, la calzada queda justo bajo la calle de la ciudad
    if (opt.cityStart) for (let i = 0; i < n; i++) { if (rectDist(this.bounds, xs[i], zs[i]) <= 0.01) { hs[i] = this.cityY - 0.08 * Math.min(1, this.insideDepth(xs[i], zs[i]) / 2); road.br[i] = 0; } }
    road.hs = hs;
    let len = 0;
    for (let i = 1; i < n; i++) len += Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]);
    road.len = len;
    this.roads.push(road);
    this.index(road);
    return road;
  }

  insideDepth(x, z) {
    const b = this.bounds;
    return Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);
  }

  index(road) {
    const segs = road.closed ? road.n : road.n - 1;
    const R = road.halfW + MAXR;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % road.n;
      const x0 = Math.min(road.xs[i], road.xs[j]) - R, x1 = Math.max(road.xs[i], road.xs[j]) + R;
      const z0 = Math.min(road.zs[i], road.zs[j]) - R, z1 = Math.max(road.zs[i], road.zs[j]) + R;
      for (let bx = Math.floor(x0 / BS); bx <= Math.floor(x1 / BS); bx++) for (let bz = Math.floor(z0 / BS); bz <= Math.floor(z1 / BS); bz++) {
        const k = bx * 73856093 ^ bz * 19349663;
        let a = this.buckets.get(k);
        if (!a) { a = []; this.buckets.set(k, a); }
        a.push(road, i);
      }
    }
  }

  // ---------- rejilla de nodos (se genera a demanda) ----------
  ensureCell(i, j) {
    const k = i + ',' + j;
    if (this.cells.has(k)) return;
    this.cells.add(k);
    const a = this.node(i, j);
    if (!a.ok) return;
    const s = this.seed;
    const pH = this.space ? 0.62 : 0.6;
    for (const [di, dj, major, hk] of [[1, 0, j % 3 === 0, 21], [0, 1, i % 3 === 0, 22]]) {
      const b = this.node(i + di, j + dj);
      if (!b.ok) continue;
      if (!major && hash2(i, j, s + hk) > pH) continue;
      const L = Math.hypot(b.x - a.x, b.z - a.z);
      const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
      const ra = (hash2(i, j, s + hk + 10) - 0.5) * 0.8, rb = (hash2(i, j, s + hk + 20) - 0.5) * 0.8;
      const ta = [dx * Math.cos(ra) - dz * Math.sin(ra), dx * Math.sin(ra) + dz * Math.cos(ra)];
      const tb = [dx * Math.cos(rb) - dz * Math.sin(rb), dx * Math.sin(rb) + dz * Math.cos(rb)];
      const line = bezier(a.x, a.z, a.x + ta[0] * L * 0.35, a.z + ta[1] * L * 0.35, b.x - tb[0] * L * 0.35, b.z - tb[1] * L * 0.35, b.x, b.z);
      const road = this.addRoad(line, { kind: major ? 'highway' : 'road', halfW: major ? this.widths.highway : this.widths.road, hA: a.h, hB: b.h, a, b });
      this.linkNode(a, road);
      this.linkNode(b, road);
    }
  }

  ensureBucket(bx, bz) {
    const k = bx * 73856093 ^ bz * 19349663;
    if (this.ready.has(k)) return;
    this.ready.add(k);
    const x = (bx + 0.5) * BS, z = (bz + 0.5) * BS;
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let i = ci - 2; i <= ci + 1; i++) for (let j = cj - 2; j <= cj + 1; j++) this.ensureCell(i, j);
  }

  ensureArea(x0, z0, x1, z1) {
    for (let bx = Math.floor(x0 / BS); bx <= Math.floor(x1 / BS); bx++) for (let bz = Math.floor(z0 / BS); bz <= Math.floor(z1 / BS); bz++) this.ensureBucket(bx, bz);
  }

  // los nodos cuyos caminos ya están generados (para pueblos, islas…)
  nodeRoadsOf(n) {
    for (let i = n.i - 1; i <= n.i; i++) for (let j = n.j - 1; j <= n.j; j++) this.ensureCell(i, j);
    return this.nodeRoads.get(n.key) || [];
  }

  // cada carretera cercana una vez, con su punto más próximo: cb(road, dist, h, bridge, segIndex, t)
  near(x, z, cb) {
    const bx = Math.floor(x / BS), bz = Math.floor(z / BS);
    this.ensureBucket(bx, bz);
    const a = this.buckets.get(bx * 73856093 ^ bz * 19349663);
    if (!a) return;
    // mejor punto por carretera
    let curRoad = null, best = Infinity, bh = 0, bb = 0, bi = 0, bt = 0;
    const flush = () => { if (curRoad) cb(curRoad, best, bh, bb, bi, bt); };
    // los segmentos de una misma carretera están seguidos en el cubo
    for (let q = 0; q < a.length; q += 2) {
      const road = a[q], i = a[q + 1];
      if (road !== curRoad) { flush(); curRoad = road; best = Infinity; }
      const j = (i + 1) % road.n;
      const ax = road.xs[i], az = road.zs[i], ex = road.xs[j] - ax, ez = road.zs[j] - az;
      const L2 = ex * ex + ez * ez || 1;
      let t = ((x - ax) * ex + (z - az) * ez) / L2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + ex * t - x, pz = az + ez * t - z;
      const d = Math.sqrt(px * px + pz * pz);
      if (d < best) { best = d; bh = road.hs[i] + (road.hs[j] - road.hs[i]) * t; bb = road.br[i] | road.br[j]; bi = i; bt = t; }
    }
    flush();
  }

  // la carretera bajo un punto (o null): { road, h, bridge, dist, dir }
  on(x, z, pad = 0) {
    let res = null;
    this.near(x, z, (road, d, h, br, i, t) => {
      if (d <= road.halfW + pad && (!res || d < res.dist)) res = { road, h, bridge: !!br, dist: d, i, t };
    });
    return res;
  }

  // distancia al borde de la calzada más cercana (Infinity si no hay ninguna a < MAXR)
  gap(x, z) {
    let g = Infinity;
    this.near(x, z, (road, d) => { const v = d - road.halfW; if (v < g) g = v; });
    return g;
  }

  // segmentos para el minimapa
  segmentsNear(x, z, radius) {
    const out = [];
    const seen = new Set();
    const r2 = radius * radius;
    for (let bx = Math.floor((x - radius) / BS); bx <= Math.floor((x + radius) / BS); bx++) for (let bz = Math.floor((z - radius) / BS); bz <= Math.floor((z + radius) / BS); bz++) {
      const k = bx * 73856093 ^ bz * 19349663;
      if (!this.ready.has(k)) continue; // solo lo ya generado (no forzar trabajo por el minimapa)
      const a = this.buckets.get(k);
      if (!a) continue;
      for (let q = 0; q < a.length; q += 2) {
        const road = a[q], i = a[q + 1];
        const key = road.id * 100000 + i;
        if (seen.has(key)) continue;
        seen.add(key);
        const j = (i + 1) % road.n;
        const mx = (road.xs[i] + road.xs[j]) / 2 - x, mz = (road.zs[i] + road.zs[j]) / 2 - z;
        if (mx * mx + mz * mz > r2) continue;
        out.push({ ax: road.xs[i], az: road.zs[i], bx: road.xs[j], bz: road.zs[j], kind: road.kind, w: road.halfW * 2 });
      }
    }
    return out;
  }
}
