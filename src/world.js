// The outside world: when you leave the city in play mode, an endless procedural terrain that
// matches each style (countryside with towns, medieval villages, Mars, neon motorways in the void).
// It is generated in chunks around the player (near ones load, far ones unload), spreading the
// work over frames. Everything is deterministic: same seed and same place, same world.
//
//   const world = createWorld({ scene, theme: 'urban', bounds, exits, seed });
//   scene.add(world.group);  world.update(x, z, dt);  world.heightAt(x, z) …
import * as THREE from 'three';
import { Network, rectDist, BS, MAXR } from './world/roads.js';
import { Buf, fadeMaterial, rgb } from './world/geo.js';
import { smooth, lerp, hash2, rand, seedOf } from './world/noise.js';
import { getBiome } from './world/biomes.js';

export const CHUNK = 96; // side of a chunk (m)
const GS = 4; // step of the terrain mesh
const NV = CHUNK / GS + 1;
const R_LOAD = 450, R_UNLOAD = 560;
export const CITY_Y = 0; // the grass / deck of the city is at y = 0 (the streets, from 0 to 0.1)
export const LIFT = 0.1; // the roadway goes 10 cm above the terrain, like the streets of the city
const BLEND = 70; // metres to go from the level of the city to the natural terrain
const FLAT_IN = 5, FLAT_OUT = 15; // levelled ground at the sides of the roadway
const VOID_Y = -60;
const KIND_Y = { ring: 0.014, highway: 0.01, road: 0.005, exit: 0 };

// exits of the city from what createCity() returns: one point per street on the edge
export function cityExits(city) {
  const bounds = { minX: -city.sw / 2, maxX: city.sw / 2, minZ: -city.sd / 2, maxZ: city.sd / 2 };
  const exits = [];
  for (let k = 0; k <= city.n; k++) {
    const x = city.roadX(k);
    exits.push({ x, z: bounds.minZ, dx: 0, dz: -1 }, { x, z: bounds.maxZ, dx: 0, dz: 1 });
  }
  for (let k = 0; k <= city.m; k++) {
    const z = city.roadZ(k);
    exits.push({ x: bounds.minX, z, dx: -1, dz: 0 }, { x: bounds.maxX, z, dx: 1, dz: 0 });
  }
  return { bounds, exits };
}

// Hides what the style draws outside the city (sea, meadow, forest, Mars terrain, orbital
// ring…) so that it does not cross with the world. Returns a function that shows it again.
export function hideCitySurroundings(cityGroup, bounds, margin = 4.5) {
  const hidden = [];
  const box = new THREE.Box3();
  cityGroup.updateMatrixWorld(true);
  for (const o of cityGroup.children) {
    if (!o.visible) continue;
    // stretches of the edge that cross an exit (kerb, battlements…): out, so you can leave
    if (o.userData.exitGate) { o.visible = false; hidden.push(o); continue; }
    box.setFromObject(o);
    if (box.isEmpty()) continue;
    const out = box.min.x < bounds.minX - margin || box.max.x > bounds.maxX + margin || box.min.z < bounds.minZ - margin || box.max.z > bounds.maxZ + margin;
    // what floats very high (ships, birds) stays
    if (out && box.min.y < 20) { o.visible = false; hidden.push(o); }
  }
  return () => { for (const o of hidden) o.visible = true; };
}

export function createWorld({ scene, theme = 'urban', bounds, exits = [], seed = 1 }) {
  const B = getBiome(theme, seed, bounds);
  const group = new THREE.Group();
  group.name = 'world';

  // ---------- shared materials (with their own "fog") ----------
  const fade = { color: { value: new THREE.Color(B.fade.color) }, near: { value: B.fade.near }, far: { value: B.fade.far } };
  const terrainMat = fadeMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), fade);
  const propMat = fadeMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.04, ...(B.propMat || {}) }), fade);
  const glowMat = fadeMaterial(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), B.glowFade ? fade : { color: { value: new THREE.Color(B.fade.color) }, near: { value: B.fade.near + 80 }, far: { value: Math.min(B.fade.far + 200, R_LOAD - 8) } }); // neon reaches further, but fades out before the loading edge (no pop-in)
  const mats = [terrainMat, propMat, glowMat];

  // ---------- terrain ----------
  const blended = (x, z) => {
    const d = rectDist(bounds, x, z);
    if (d <= 0) return CITY_Y;
    let h = lerp(CITY_Y, B.natural(x, z, d), smooth(0, BLEND, d));
    if (B.nearCity) h = B.nearCity(h, d, x, z);
    return h;
  };
  const net = new Network({
    bounds, exits, seed, terrain: blended, water: B.water, space: !!B.space, widths: B.widths, ring: B.ring ?? 36, cityY: CITY_Y,
  });
  const tmpRoads = [];
  function finalH(x, z) {
    let h = blended(x, z);
    if (B.space) return h;
    tmpRoads.length = 0;
    net.near(x, z, (road, d, rh, br) => {
      if (br) return;
      const g = d - road.halfW;
      if (g < FLAT_IN + FLAT_OUT) tmpRoads.push(g, rh);
    });
    if (tmpRoads.length === 2) h = lerp(h, tmpRoads[1], 1 - smooth(FLAT_IN, FLAT_IN + FLAT_OUT, tmpRoads[0]));
    else if (tmpRoads.length) {
      // from the farthest to the nearest: the closest one wins
      const idx = [];
      for (let i = 0; i < tmpRoads.length; i += 2) idx.push(i);
      idx.sort((a, b) => tmpRoads[b] - tmpRoads[a]);
      for (const i of idx) h = lerp(h, tmpRoads[i + 1], 1 - smooth(FLAT_IN, FLAT_IN + FLAT_OUT, tmpRoads[i]));
    }
    return h;
  }

  // space islands (on the nodes)
  function islandAt(x, z) {
    const ci = Math.floor(x / 230), cj = Math.floor(z / 230);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const n = net.node(i, j);
      if (!n.ok) continue;
      const d = Math.hypot(x - n.x, z - n.z);
      if (d < n.isl * islandShape(n, Math.atan2(z - n.z, x - n.x))) return n;
    }
    return null;
  }
  // irregular outline of an island (relative radius depending on the angle)
  function islandShape(n, a) { return 0.92 + 0.08 * Math.sin(a * 3 + n.r * 20) + 0.04 * Math.sin(a * 7 + n.r * 9); }

  // ---------- chunks ----------
  const chunks = new Map(); // key → chunk
  const queue = [];
  let gen = null; // generator in progress { key, it }
  const stats = { chunks: 0, genMs: 0, genCount: 0, lastGenMs: 0, pending: 0, maxStepMs: 0, frameMs: 0 };
  const keyOf = (cx, cz) => cx + ',' + cz;

  function* buildChunk(cx, cz) {
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const ch = { cx, cz, x0, z0, group: new THREE.Group(), obst: [], anim: [], H: null, geos: [] };
    net.ensureArea(x0 - MAXR, z0 - MAXR, x0 + CHUNK + MAXR, z0 + CHUNK + MAXR);
    yield 'net';
    const terrain = new Buf(B.space ? 16 : NV * NV * 6 + 2048);
    const props = new Buf(4096), glow = new Buf(1024);

    // --- heights ---
    if (!B.space) {
      const H = new Float32Array(NV * NV);
      const X = new Float32Array(NV * NV), Z = new Float32Array(NV * NV);
      const inside = new Uint8Array(NV * NV);
      for (let j = 0; j < NV; j++) {
        for (let i = 0; i < NV; i++) {
          let x = x0 + i * GS, z = z0 + j * GS;
          const k = j * NV + i;
          if (rectDist(bounds, x, z) <= 0 && x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < bounds.maxZ) {
            inside[k] = 1;
            if (B.coverCity) { H[k] = CITY_Y - 0.12; }
            else {
              // it sticks to the edge of the city
              const dl = x - bounds.minX, dr = bounds.maxX - x, dn = z - bounds.minZ, df = bounds.maxZ - z;
              const m = Math.min(dl, dr, dn, df);
              if (m === dl) x = bounds.minX; else if (m === dr) x = bounds.maxX; else if (m === dn) z = bounds.minZ; else z = bounds.maxZ;
              H[k] = CITY_Y;
            }
          } else H[k] = finalH(x, z);
          X[k] = x; Z[k] = z;
        }
        if (j % 6 === 5) yield 'heights';
      }
      ch.H = H;
      // --- mesh with a colour per face ---
      const tri = (a, b, c) => {
        const ax = X[a], ay = H[a], az = Z[a], bx = X[b], by = H[b], bz = Z[b], cx2 = X[c], cy = H[c], cz2 = Z[c];
        const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx2 - ax, vy = cy - ay, vz = cz2 - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const l = Math.hypot(nx, ny, nz);
        if (l < 1e-6) return; // degenerate (stuck to the edge)
        const mx = (ax + bx + cx2) / 3, mz = (az + bz + cz2) / 3, mh = (ay + by + cy) / 3;
        const col = B.ground(mx, mz, mh, Math.abs(ny / l), rectDist(bounds, mx, mz));
        const jit = 0.95 + hash2(Math.floor(mx * 3), Math.floor(mz * 3), seed) * 0.08;
        terrain.tri(ax, ay, az, cx2, cy, cz2, bx, by, bz, col[0] * jit, col[1] * jit, col[2] * jit);
      };
      for (let j = 0; j < NV - 1; j++) for (let i = 0; i < NV - 1; i++) {
        const a = j * NV + i, b = a + 1, c = a + NV, d = c + 1;
        if (!B.coverCity && inside[a] && inside[b] && inside[c] && inside[d]) continue;
        // fixed a-d diagonal (heightAt uses the same one)
        tri(a, b, d);
        tri(a, d, c);
      }
      yield 'mesh';
    }

    // --- roads of the chunk ---
    const roads = new Set();
    for (let bx = Math.floor(x0 / BS); bx <= Math.floor((x0 + CHUNK - 0.01) / BS); bx++) for (let bz = Math.floor(z0 / BS); bz <= Math.floor((z0 + CHUNK - 0.01) / BS); bz++) {
      const a = net.buckets.get(bx * 73856093 ^ bz * 19349663);
      if (a) for (let q = 0; q < a.length; q += 2) roads.add(a[q]);
    }
    const inChunk = (x, z) => x >= x0 && x < x0 + CHUNK && z >= z0 && z < z0 + CHUNK;
    for (const road of roads) emitRoad(road, inChunk, B.space ? props : terrain, props, glow);
    // crossings: discs on the nodes and where the exits touch the ring
    // a single disc per crossing (that of the widest road): several coplanar discs flicker
    const discs = new Map();
    for (const road of roads) {
      for (const end of [0, road.n - 1]) {
        if (road.closed) continue;
        const x = road.xs[end], z = road.zs[end];
        if (!inChunk(x, z)) continue;
        if (end === 0 && road.kind === 'exit') continue;
        const k = Math.round(x) + ',' + Math.round(z), rad = road.halfW + 1.4, prev = discs.get(k);
        if (!prev || rad > prev.rad) discs.set(k, { x, z, y: road.hs[end], rad, col: B.road.junction || B.road.color(road.kind) });
      }
    }
    for (const d of discs.values()) disc(B.space ? props : terrain, d.x, d.y + LIFT + 0.018, d.z, d.rad, d.col);
    yield 'roads';

    // --- what goes on top: the style decides ---
    const r = rand(seedOf(cx, cz, seed, 3));
    const ctx = {
      x0, z0, size: CHUNK, r, seed, net, bounds, props, glow, chunk: ch, B,
      inChunk,
      H: finalH, blended,
      gap: (x, z) => net.gap(x, z),
      wet: (x, z) => B.water != null && finalH(x, z) < B.water + 0.4,
      d: (x, z) => rectDist(bounds, x, z),
      obst: (x, z, rad) => ch.obst.push({ x, z, r: rad }),
      add: (obj) => { ch.group.add(obj); },
      spin: (obj, fn) => { ch.group.add(obj); ch.anim.push(fn); },
      roads,
      islandShape,
      nodesIn() {
        const out = [];
        for (let i = Math.floor(x0 / 230) - 1; i <= Math.floor((x0 + CHUNK) / 230) + 1; i++) for (let j = Math.floor(z0 / 230) - 1; j <= Math.floor((z0 + CHUNK) / 230) + 1; j++) {
          const n = net.node(i, j);
          if (n.ok && inChunk(n.x, n.z)) out.push(n);
        }
        return out;
      },
      mats: { prop: propMat, glow: glowMat, terrain: terrainMat },
    };
    if (B.populate) {
      const it = B.populate(ctx);
      if (it && it.next) for (;;) { const s = it.next(); if (s.done) break; yield 'props'; }
    }

    // --- meshes ---
    const tg = terrain.geometry();
    if (tg) { const m = new THREE.Mesh(tg, terrainMat); m.receiveShadow = true; m.matrixAutoUpdate = false; ch.group.add(m); ch.geos.push(tg); }
    const pg = props.geometry();
    if (pg) { const m = new THREE.Mesh(pg, propMat); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; ch.group.add(m); ch.geos.push(pg); }
    const gg = glow.geometry();
    if (gg) { const m = new THREE.Mesh(gg, glowMat); m.matrixAutoUpdate = false; ch.group.add(m); ch.geos.push(gg); }
    return ch;
  }

  // a road inside the chunk: roadway, markings and (if needed) a bridge
  function emitRoad(road, inChunk, surf, props, glow) {
    const st = B.road;
    const col = st.color(road.kind);
    const n = road.n, segs = road.closed ? n : n - 1;
    const xs = road.xs, zs = road.zs, hs = road.hs, w = road.halfW;
    const tan = (i) => {
      const a = road.closed ? (i - 1 + n) % n : Math.max(0, i - 1), b = road.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
      const dx = xs[b] - xs[a], dz = zs[b] - zs[a], l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l];
    };
    // the main roads go a hair above: at the crossings one ribbon covers the other cleanly,
    // without flickering (z-fighting) between coplanar roadways of different colours
    const lift = LIFT + (KIND_Y[road.kind] ?? 0);
    let along = 0;
    for (let i = 0; i < segs; i++) {
      const j = (i + 1) % n;
      const segLen = Math.hypot(xs[j] - xs[i], zs[j] - zs[i]);
      const mx = (xs[i] + xs[j]) / 2, mz = (zs[i] + zs[j]) / 2;
      along += segLen;
      if (!inChunk(mx, mz)) continue;
      const [tx0, tz0] = tan(i), [tx1, tz1] = tan(j);
      const y0 = hs[i] + lift, y1 = hs[j] + lift;
      // left = (−tz, tx)
      const L0 = [xs[i] - tz0 * w, y0, zs[i] + tx0 * w], R0 = [xs[i] + tz0 * w, y0, zs[i] - tx0 * w];
      const L1 = [xs[j] - tz1 * w, y1, zs[j] + tx1 * w], R1 = [xs[j] + tz1 * w, y1, zs[j] - tx1 * w];
      surf.quad(L0, L1, R1, R0, col);
      const nearEnd = !road.closed && (i < 2 || i > segs - 3);
      // road markings
      const mark = (off, width, c, dash) => {
        if (dash && i % 2) return;
        const e = 0.012;
        const a0 = [xs[i] + tz0 * (off - width / 2), y0 + e, zs[i] - tx0 * (off - width / 2)], a1 = [xs[i] + tz0 * (off + width / 2), y0 + e, zs[i] - tx0 * (off + width / 2)];
        const f = dash ? 0.5 : 1;
        const xe = xs[i] + (xs[j] - xs[i]) * f, ze = zs[i] + (zs[j] - zs[i]) * f, ye = y0 + (y1 - y0) * f;
        const tx = tx0 + (tx1 - tx0) * f, tz = tz0 + (tz1 - tz0) * f;
        const b0 = [xe + tz * (off - width / 2), ye + e, ze - tx * (off - width / 2)], b1 = [xe + tz * (off + width / 2), ye + e, ze - tx * (off + width / 2)];
        surf.quad(a0, b0, b1, a1, c);
      };
      if (!nearEnd && st.marks) st.marks(road, mark, i);
      const bridge = road.br[i] | road.br[j];
      if (bridge && st.bridge) st.bridge({ road, i, j, L0, R0, L1, R1, tx0, tz0, tx1, tz1, props, glow, water: B.water, segLen });
      if (st.edges && rectDist(bounds, mx, mz) > 0.5 && !(B.space && islandAt(mx, mz))) st.edges({ road, i, j, L0, R0, L1, R1, props, glow, surf, bridge });
    }
  }

  function disc(buf, x, y, z, rad, col) {
    const N = 14;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2, b = ((k + 1) / N) * Math.PI * 2;
      buf.tri(x, y, z, x + Math.cos(b) * rad, y, z + Math.sin(b) * rad, x + Math.cos(a) * rad, y, z + Math.sin(a) * rad, col[0], col[1], col[2]);
    }
  }

  function unload(key) {
    const ch = chunks.get(key);
    if (!ch) return;
    group.remove(ch.group);
    for (const g of ch.geos) g.dispose();
    ch.group.traverse((o) => { if (o.isMesh && o.userData.ownGeo) o.geometry.dispose(); });
    chunks.delete(key);
  }

  // ---------- water (a plane that follows the player) ----------
  let water = null;
  if (B.water != null) {
    const wm = fadeMaterial(new THREE.MeshStandardMaterial({ color: B.waterColor, roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.88 }), fade);
    mats.push(wm);
    water = new THREE.Mesh(new THREE.PlaneGeometry((R_LOAD + 120) * 2, (R_LOAD + 120) * 2).rotateX(-Math.PI / 2), wm);
    water.position.y = B.water;
    water.receiveShadow = true;
    water.renderOrder = 1;
    group.add(water);
  }
  const ambient = B.ambient ? B.ambient({ group, fade, mats }) : null;

  // ---------- loop ----------
  let lastCx = null, lastCz = null, time = 0, plan = 0;
  function update(x, z, dt = 0.016) {
    time += dt;
    const pcx = Math.floor(x / CHUNK), pcz = Math.floor(z / CHUNK);
    plan -= dt;
    if (pcx !== lastCx || pcz !== lastCz || plan <= 0) {
      lastCx = pcx; lastCz = pcz; plan = 0.5;
      const R = Math.ceil(R_LOAD / CHUNK) + 1;
      const want = [];
      for (let i = pcx - R; i <= pcx + R; i++) for (let j = pcz - R; j <= pcz + R; j++) {
        const d = distToChunk(x, z, i, j);
        if (d > R_LOAD) continue;
        const k = keyOf(i, j);
        if (chunks.has(k) || (gen && gen.key === k)) continue;
        if (!B.space && chunkInsideCity(i, j)) continue;
        want.push([d, i, j, k]);
      }
      want.sort((a, b) => a[0] - b[0]);
      queue.length = 0;
      for (const w of want) queue.push(w);
      for (const [k, ch] of chunks) if (distToChunk(x, z, ch.cx, ch.cz) > R_UNLOAD) unload(k);
    }
    // spread work: ~4 ms per frame
    const t0 = performance.now();
    while (performance.now() - t0 < 4) {
      if (!gen) {
        const w = queue.shift();
        if (!w) break;
        gen = { key: w[3], it: buildChunk(w[1], w[2]), ms: 0 };
      }
      const s0 = performance.now();
      const s = gen.it.next();
      const stepMs = performance.now() - s0;
      gen.ms += stepMs;
      if (stepMs > stats.maxStepMs) { stats.maxStepMs = stepMs; stats.maxStepName = s.done ? 'meshes' : s.value; }
      if (s.done) {
        const ch = s.value;
        chunks.set(gen.key, ch);
        group.add(ch.group);
        stats.lastGenMs = gen.ms;
        stats.genMs += gen.ms;
        stats.genCount++;
        gen = null;
      }
    }
    stats.frameMs = performance.now() - t0;
    stats.chunks = chunks.size;
    stats.pending = queue.length + (gen ? 1 : 0);
    if (water) { water.position.x = Math.round(x / 64) * 64; water.position.z = Math.round(z / 64) * 64; }
    for (const ch of chunks.values()) for (const fn of ch.anim) fn(dt, time);
    ambient?.update?.(dt, time, x, z);
  }
  function distToChunk(x, z, i, j) {
    const cx = Math.max(i * CHUNK, Math.min(x, (i + 1) * CHUNK)), cz = Math.max(j * CHUNK, Math.min(z, (j + 1) * CHUNK));
    return Math.hypot(x - cx, z - cz);
  }
  function chunkInsideCity(i, j) {
    if (B.coverCity) return false;
    return i * CHUNK >= bounds.minX && (i + 1) * CHUNK <= bounds.maxX && j * CHUNK >= bounds.minZ && (j + 1) * CHUNK <= bounds.maxZ;
  }

  // generates the nearest chunks right now (without spreading): so the world is not empty at the start
  function warm(x, z, ms = 250) {
    update(x, z, 0);
    const t0 = performance.now();
    while (performance.now() - t0 < ms && (queue.length || gen)) {
      if (!gen) { const w = queue.shift(); gen = { key: w[3], it: buildChunk(w[1], w[2]), ms: 0 }; }
      const s0 = performance.now();
      const s = gen.it.next();
      gen.ms += performance.now() - s0;
      if (s.done) { chunks.set(gen.key, s.value); group.add(s.value.group); stats.genMs += gen.ms; stats.genCount++; stats.lastGenMs = gen.ms; gen = null; }
    }
  }

  // ---------- queries ----------
  function gridHeight(x, z) {
    const ch = chunks.get(keyOf(Math.floor(x / CHUNK), Math.floor(z / CHUNK)));
    if (!ch || !ch.H) return null;
    const fx = (x - ch.x0) / GS, fz = (z - ch.z0) / GS;
    const i = Math.min(NV - 2, Math.floor(fx)), j = Math.min(NV - 2, Math.floor(fz));
    const u = fx - i, v = fz - j;
    const H = ch.H, a = H[j * NV + i], b = H[j * NV + i + 1], c = H[(j + 1) * NV + i], d = H[(j + 1) * NV + i + 1];
    // same a-d diagonal as the mesh
    return u >= v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v;
  }

  function heightAt(x, z) {
    const dc = rectDist(bounds, x, z);
    if (dc <= 0) return B.coverCity ? CITY_Y : CITY_Y;
    const on = net.on(x, z, 0.15);
    if (on) return on.h + LIFT;
    if (B.space) {
      const n = islandAt(x, z);
      return n ? n.h + LIFT - 0.02 : VOID_Y;
    }
    if (dc > GS * 2) { const g = gridHeight(x, z); if (g != null) return g; }
    return finalH(x, z);
  }

  function surfaceAt(x, z) {
    if (rectDist(bounds, x, z) <= 0) return 'ground';
    if (net.on(x, z, 0.15)) return 'road';
    if (B.space) return islandAt(x, z) ? 'ground' : 'void';
    if (B.water != null && heightAt(x, z) < B.water - 0.15) return 'water';
    return 'ground';
  }

  const _obs = [];
  function obstacles(x, z, radius = 3) {
    _obs.length = 0;
    const R = radius + 12;
    for (let i = Math.floor((x - R) / CHUNK); i <= Math.floor((x + R) / CHUNK); i++) for (let j = Math.floor((z - R) / CHUNK); j <= Math.floor((z + R) / CHUNK); j++) {
      const ch = chunks.get(keyOf(i, j));
      if (!ch) continue;
      for (const o of ch.obst) if (Math.abs(o.x - x) < radius + o.r && Math.abs(o.z - z) < radius + o.r && Math.hypot(o.x - x, o.z - z) < radius + o.r) _obs.push(o);
    }
    return _obs.slice();
  }

  function roadsNear(x, z, radius = 300) { return net.segmentsNear(x, z, radius); }

  function dispose() {
    for (const k of [...chunks.keys()]) unload(k);
    queue.length = 0;
    gen = null;
    if (water) water.geometry.dispose();
    ambient?.dispose?.();
    for (const m of mats) m.dispose();
    group.parent?.remove(group);
  }

  return {
    group, update, warm, heightAt, surfaceAt, obstacles, roadsNear, dispose,
    stats, theme: B.id, water: B.water,
    // helpers for whoever integrates it (minimap, respawning on a road…)
    nearestRoad(x, z) { let best = null; net.near(x, z, (road, d, h, br, i, t) => { if (!best || d < best.dist) { const k = (i + 1) % road.n; best = { dist: d, x: road.xs[i] + (road.xs[k] - road.xs[i]) * t, z: road.zs[i] + (road.zs[k] - road.zs[i]) * t, y: h + LIFT, dirX: road.xs[k] - road.xs[i], dirZ: road.zs[k] - road.zs[i] }; } }); return best; },
    get chunkCount() { return chunks.size; },
    _net: net,
  };
}
