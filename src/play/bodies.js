// The shape of the vehicles, for collisions and shots: a box that turns with them, instead of a circle.
import * as THREE from 'three';

const _b = new THREE.Box3(), _q = new THREE.Quaternion(), _p = new THREE.Vector3();
// half width, half length and height; measured once per vehicle
export function dims(mesh) {
  if (mesh.userData.dims) return mesh.userData.dims;
  const parent = mesh.parent;
  _q.copy(mesh.quaternion); _p.copy(mesh.position);
  mesh.position.set(0, 0, 0); mesh.quaternion.identity();
  parent?.remove(mesh);
  mesh.updateMatrixWorld(true);
  _b.setFromObject(mesh);
  mesh.position.copy(_p); mesh.quaternion.copy(_q);
  parent?.add(mesh);
  mesh.updateMatrixWorld(true);
  return (mesh.userData.dims = { hw: Math.min(1.3, Math.max(0.45, (_b.max.x - _b.min.x) / 2)), hl: Math.min(3.6, Math.max(1, (_b.max.z - _b.min.z) / 2)), h: Math.min(3.4, Math.max(1.3, _b.max.y)) });
}

// from the world to the vehicle: x to its right side of the drawing, z forwards
const local = (m, x, z) => { const s = Math.sin(m.rotation.y), c = Math.cos(m.rotation.y), dx = x - m.position.x, dz = z - m.position.z; return [dx * c - dz * s, dx * s + dz * c, s, c]; };

// distance from a point to the bodywork (0 = inside)
export function bodyDist(mesh, x, z) {
  const { hw, hl } = dims(mesh), [lx, lz] = local(mesh, x, z);
  return Math.hypot(Math.max(0, Math.abs(lx) - hw), Math.max(0, Math.abs(lz) - hl));
}

// takes a circle out of the bodywork; returns the direction it leaves in, or null
export function pushOut(pos, rad, mesh) {
  const { hw, hl } = dims(mesh), [lx, lz, s, c] = local(mesh, pos.x, pos.z);
  const qx = Math.max(-hw, Math.min(hw, lx)), qz = Math.max(-hl, Math.min(hl, lz));
  let dx = lx - qx, dz = lz - qz;
  const d = Math.hypot(dx, dz);
  if (d >= rad) return null;
  let out;
  if (d > 1e-4) { dx /= d; dz /= d; out = rad - d; } else if (hw - Math.abs(lx) < hl - Math.abs(lz)) { dx = Math.sign(lx) || 1; dz = 0; out = hw - Math.abs(lx) + rad; } else { dx = 0; dz = Math.sign(lz) || 1; out = hl - Math.abs(lz) + rad; }
  const nx = dx * c + dz * s, nz = -dx * s + dz * c;
  pos.x += nx * out; pos.z += nz * out;
  return { x: nx, z: nz, depth: out };
}

// two vehicles: each one is two circles, front and back. Returns the direction from a to b and how much they overlap
export function overlap(a, b) {
  const A = dims(a), B = dims(b);
  const reach = A.hl + B.hl;
  if (Math.abs(a.position.x - b.position.x) > reach || Math.abs(a.position.z - b.position.z) > reach) return null;
  const spots = (m, D) => { const o = Math.max(0, D.hl - D.hw), s = Math.sin(m.rotation.y) * o, c = Math.cos(m.rotation.y) * o, p = m.position; return [[p.x + s, p.z + c], [p.x, p.z], [p.x - s, p.z - c]]; };
  let best = null;
  const sb = spots(b, B), min = A.hw + B.hw;
  for (const [ax, az] of spots(a, A)) for (const [bx, bz] of sb) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    if (d < min && (!best || min - d > best.depth)) best = d > 1e-4 ? { x: dx / d, z: dz / d, depth: min - d, at: [ax, az] } : { x: 1, z: 0, depth: min, at: [ax, az] };
  }
  return best;
}

// a shot against the bodywork: distance, or null
export function rayBody(o, d, mesh, range) {
  const { hw, hl, h } = dims(mesh);
  const far = (o.x - mesh.position.x) ** 2 + (o.z - mesh.position.z) ** 2;
  if (far > (range + hl + 1) ** 2) return null;
  const [lx, lz, s, c] = local(mesh, o.x, o.z), dx = d.x * c - d.z * s, dz = d.x * s + d.z * c;
  return slab([lx, o.y - mesh.position.y, lz], [dx, d.y, dz], [-hw, -0.4, -hl], [hw, h, hl], range);
}
// a ray against a box: distance to where it goes in, or null (also if it starts inside)
export function slab(o, d, lo, hi, range) {
  let t0 = 0, t1 = range;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-7) { if (o[i] < lo[i] || o[i] > hi[i]) return null; continue; }
    let a = (lo[i] - o[i]) / d[i], b = (hi[i] - o[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  return t0 > 0 ? t0 : null;
}
