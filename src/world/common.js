// Piezas comunes a todos los estilos del mundo exterior: tejados, rasgos por macro-celda,
// pueblos a lo largo de las carreteras de un nodo, dispersión con semilla y puentes.
import * as THREE from 'three';
import { rand, seedOf, hash2 } from './noise.js';
import { STEP } from './roads.js';
import { rgb } from './geo.js';

// prisma de tejado a dos aguas: base en y = 0 (ancho 1 en x, largo 1 en z), cumbrera en y = 1
let _roof = null;
export function roofGeo() {
  if (_roof) return _roof;
  const v = [];
  const A = [-0.5, 0, 0.5], Bp = [0.5, 0, 0.5], C = [0, 1, 0.5], D = [-0.5, 0, -0.5], E = [0.5, 0, -0.5], F = [0, 1, -0.5];
  const t = (a, b, c) => v.push(...a, ...b, ...c);
  t(A, Bp, C); t(E, D, F); // hastiales
  t(Bp, E, F); t(Bp, F, C); // faldón derecho
  t(D, A, C); t(D, C, F); // faldón izquierdo
  t(A, D, E); t(A, E, Bp); // base
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  _roof = g;
  return g;
}

// media esfera (cúpulas)
const _domes = new Map();
export function domeGeo(seg = 10) {
  if (!_domes.has(seg)) _domes.set(seg, new THREE.SphereGeometry(1, seg, Math.max(3, seg / 2), 0, Math.PI * 2, 0, Math.PI / 2));
  return _domes.get(seg);
}

// rasgos grandes (granjas, parques eólicos, castillos, cráteres…) anclados en una macro-celda.
// decide(mi, mj, ax, az, r) → { x, z, r, type, … } o null. Se cachea: cualquier trozo puede preguntar.
export function macroFeatures(size, salt, seed, decide) {
  const cache = new Map();
  const get = (mi, mj) => {
    const k = mi + ',' + mj;
    if (cache.has(k)) return cache.get(k);
    const r = rand(seedOf(mi, mj, seed, salt));
    const ax = (mi + 0.2 + r() * 0.6) * size, az = (mj + 0.2 + r() * 0.6) * size;
    const f = decide(mi, mj, ax, az, r);
    if (f) f.seed = seedOf(mi, mj, seed, salt + 1);
    cache.set(k, f);
    return f;
  };
  return {
    get,
    // los que tocan un rectángulo
    near(x0, z0, x1, z1, pad = 0) {
      const out = [];
      for (let i = Math.floor((x0 - pad) / size) - 1; i <= Math.floor((x1 + pad) / size) + 1; i++) for (let j = Math.floor((z0 - pad) / size) - 1; j <= Math.floor((z1 + pad) / size) + 1; j++) {
        const f = get(i, j);
        if (f && f.x + f.r > x0 - pad && f.x - f.r < x1 + pad && f.z + f.r > z0 - pad && f.z - f.r < z1 + pad) out.push(f);
      }
      return out;
    },
  };
}

// edificios a lo largo de las carreteras que salen de un nodo (calle mayor de un pueblo)
export function townLayout(ctx, n, o) {
  const r = rand(seedOf(n.i, n.j, ctx.seed, 77));
  const roads = ctx.net.nodeRoadsOf(n);
  const out = [];
  const free = (x, z, rad) => out.every((b) => Math.hypot(b.x - x, b.z - z) > rad + b.rad);
  for (const road of roads) {
    const fromStart = Math.hypot(road.xs[0] - n.x, road.zs[0] - n.z) < 1;
    for (let s = o.start; s < o.len; s += o.spacing * (0.8 + r() * 0.4)) {
      let idx = Math.round(s / STEP);
      if (idx >= road.n - 1) break;
      if (!fromStart) idx = road.n - 1 - idx;
      const a = Math.max(0, idx - 1), b = Math.min(road.n - 1, idx + 1);
      let tx = road.xs[b] - road.xs[a], tz = road.zs[b] - road.zs[a];
      const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      for (const side of [-1, 1]) {
        if (r() > o.p) continue;
        const rad = o.rad * (0.85 + r() * 0.3);
        const off = road.halfW + o.setback + rad * 0.5 + r() * 2;
        // derecha = (tz, -tx)
        const x = road.xs[idx] + tz * off * side, z = road.zs[idx] - tx * off * side;
        if (ctx.d(x, z) < 45) continue;
        if (ctx.gap(x, z) < o.setback + rad * 0.4) continue;
        if (ctx.wet(x, z)) continue;
        if (!free(x, z, rad)) continue;
        // mirando a la carretera
        const ry = Math.atan2(-tz * side, tx * side);
        out.push({ x, z, ry, rad, k: r(), main: s < o.len * 0.5 });
      }
    }
  }
  return out;
}

// dispersión por rejilla con jitter dentro del trozo
export function* scatter(ctx, spacing, fn, rowsPerYield = 4) {
  const { x0, z0, size, r } = ctx;
  let rows = 0;
  for (let z = z0 + spacing / 2; z < z0 + size; z += spacing) {
    for (let x = x0 + spacing / 2; x < x0 + size; x += spacing) fn(x + (r() - 0.5) * spacing * 0.9, z + (r() - 0.5) * spacing * 0.9);
    if (++rows % rowsPerYield === 0) yield;
  }
}

export const inZones = (zones, x, z, pad = 0) => zones.some((f) => Math.hypot(f.x - x, f.z - z) < f.r + pad);

// barreras laterales de un tramo (pretil / barandilla / guardarraíl): una caja estirada entre dos puntos
export function rail(buf, a, b, h, thick, col, y0 = 0) {
  const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1;
  const nx = (-dz / L) * thick / 2, nz = (dx / L) * thick / 2;
  const ya = a[1] + y0, yb = b[1] + y0;
  const p = [
    [a[0] - nx, ya, a[2] - nz], [b[0] - nx, yb, b[2] - nz], [b[0] + nx, yb, b[2] + nz], [a[0] + nx, ya, a[2] + nz],
  ];
  const q = p.map((v) => [v[0], v[1] + h, v[2]]);
  const ref = [(a[0] + b[0]) / 2, (ya + yb) / 2 + h / 2, (a[2] + b[2]) / 2];
  buf.quadOut(q[0], q[1], q[2], q[3], col, ref);
  buf.quadOut(p[0], p[1], q[1], q[0], col, ref);
  buf.quadOut(p[2], p[3], q[3], q[2], col, ref);
  buf.quadOut(p[1], p[2], q[2], q[1], col, ref);
  buf.quadOut(p[3], p[0], q[0], q[3], col, ref);
}

// pila vertical (caja) de y0 a y1
export function post(buf, x, z, y0, y1, w, col) {
  const h = w / 2;
  const c = [[x - h, z - h], [x + h, z - h], [x + h, z + h], [x - h, z + h]];
  const ref = [x, (y0 + y1) / 2, z];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = c[k], [bx, bz] = c[(k + 1) % 4];
    buf.quadOut([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], col, ref);
  }
  buf.quadOut([c[0][0], y1, c[0][1]], [c[1][0], y1, c[1][1]], [c[2][0], y1, c[2][1]], [c[3][0], y1, c[3][1]], col, ref);
}

// canto de un tablero: cara desde el borde hacia abajo, mirando hacia fuera de ref
export function skirt(buf, a, b, depth, col, ref) {
  const a2 = [a[0], a[1] - depth, a[2]], b2 = [b[0], b[1] - depth, b[2]];
  buf.quadOut(a, a2, b2, b, col, ref);
}

export { rgb, hash2 };

// vida en el cielo: bandadas que planean en círculos alrededor del jugador (alas que aletean).
// Dos InstancedMesh (ala izquierda / derecha) y unas pocas matrices por fotograma.
export function birdFlocks({ group, mats, color = 0x2b2a2e, flocks = 3, per = 7, seed = 1 }) {
  const wing = new THREE.BoxGeometry(0.9, 0.05, 0.32).translate(0.45, 0, 0);
  const body = new THREE.BoxGeometry(0.16, 0.12, 0.5);
  const mat = new THREE.MeshLambertMaterial({ color });
  const N = flocks * per;
  const L = new THREE.InstancedMesh(wing, mat, N), R = new THREE.InstancedMesh(wing, mat, N), Bd = new THREE.InstancedMesh(body, mat, N);
  for (const m of [L, R, Bd]) { m.frustumCulled = false; m.raycast = () => {}; group.add(m); }
  const r = rand(seedOf(seed, 3, 5, 91));
  const fl = [];
  for (let f = 0; f < flocks; f++) {
    const birds = [];
    for (let k = 0; k < per; k++) {
      // en «V»: el primero delante, los demás en dos alas
      const side = k === 0 ? 0 : k % 2 ? 1 : -1, row = Math.ceil(k / 2);
      birds.push({ dx: side * row * 1.6 + (r() - 0.5) * 0.4, dz: -row * 1.5 + (r() - 0.5) * 0.4, dy: (r() - 0.5) * 0.8, ph: r() * 6 });
    }
    fl.push({ a: r() * Math.PI * 2, rad: 60 + r() * 110, h: 26 + r() * 30, sp: (0.05 + r() * 0.05) * (r() < 0.5 ? -1 : 1), birds, cx: 0, cz: 0 });
  }
  const o = new THREE.Object3D(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler();
  let first = true;
  return {
    update(dt, t, x, z) {
      let i = 0;
      for (const F of fl) {
        // el centro del círculo sigue al jugador sin prisa (no se pegan a la cámara)
        if (first) { F.cx = x; F.cz = z; }
        F.cx += (x - F.cx) * Math.min(1, dt * 0.15); F.cz += (z - F.cz) * Math.min(1, dt * 0.15);
        F.a += F.sp * dt;
        const px = F.cx + Math.cos(F.a) * F.rad, pz = F.cz + Math.sin(F.a) * F.rad;
        const yaw = Math.atan2(-Math.sin(F.a) * Math.sign(F.sp), Math.cos(F.a) * Math.sign(F.sp));
        const cs = Math.cos(yaw), sn = Math.sin(yaw);
        for (const b of F.birds) {
          const bx = px + b.dx * cs + b.dz * sn, bz = pz - b.dx * sn + b.dz * cs, by = F.h + b.dy + Math.sin(t * 0.7 + b.ph) * 0.6;
          const flap = Math.sin(t * 7 + b.ph) * 0.55;
          o.position.set(bx, by, bz);
          o.rotation.set(0, yaw, -Math.sign(F.sp) * 0.18);
          o.scale.setScalar(1);
          o.updateMatrix();
          Bd.setMatrixAt(i, o.matrix);
          q.copy(o.quaternion);
          e.set(0, 0, flap);
          o.quaternion.multiply(q2.setFromEuler(e));
          o.updateMatrix();
          R.setMatrixAt(i, o.matrix);
          o.quaternion.copy(q);
          e.set(0, Math.PI, -flap);
          o.quaternion.multiply(q2.setFromEuler(e));
          o.updateMatrix();
          L.setMatrixAt(i, o.matrix);
          i++;
        }
      }
      first = false;
      L.instanceMatrix.needsUpdate = R.instanceMatrix.needsUpdate = Bd.instanceMatrix.needsUpdate = true;
    },
    dispose() { wing.dispose(); body.dispose(); mat.dispose(); for (const m of [L, R, Bd]) { m.dispose?.(); group.remove(m); } },
  };
}
