// What does not move in the world you play in: buildings, walls and rocks. For walking into them and for stopping bullets.
import * as THREE from 'three';
import { slab } from './bodies.js';

const TALL = 5; // metres, for what does not say its height
export function createSolids({ city, world, hq, realm }) {
  const list = [];
  if (!world) { // the edge of the city (wall, seafront, force field, fence): no going past it
    const W = city.sw / 2 - 1.1, D = city.sd / 2 - 1.1, far = 50;
    list.push({ minX: -W - far, maxX: -W, minZ: -D - far, maxZ: D + far, edge: true }, { minX: W, maxX: W + far, minZ: -D - far, maxZ: D + far, edge: true });
    list.push({ minX: -W, maxX: W, minZ: -D - far, maxZ: -D, edge: true }, { minX: -W, maxX: W, minZ: D, maxZ: D + far, edge: true });
  }
  for (const c of hq?.colliders || []) list.push(c); // walls, desks, partitions and the court
  for (const h of city.houses) { const p = h.group.position; list.push({ minX: p.x - 2.9, maxX: p.x + 2.9, minZ: p.z - 2.9, maxZ: p.z + 2.9 }); }
  if (!realm) for (const o of city.obstacles || []) list.push(o);
  const ramps = hq?.skate || null; // the skatepark: on foot you go over it, a vehicle does not, and it stops bullets where it is high
  const movers = () => (realm ? [] : city.life?.movers || []); // the city bus

  // pushes a circle out of the obstacles; returns the normal of the collision (or null)
  const normal = new THREE.Vector3();
  function collide(pos, rad, vehicle = false) {
    let hit = null;
    const round = (x, z, min) => {
      const dx = pos.x - x, dz = pos.z - z, d = Math.hypot(dx, dz);
      if (d < min && d > 1e-4) { pos.x = x + (dx / d) * min; pos.z = z + (dz / d) * min; hit = normal.set(dx / d, 0, dz / d); }
    };
    for (const m of movers()) round(Math.max(m.x - m.hx, Math.min(pos.x, m.x + m.hx)), Math.max(m.z - m.hz, Math.min(pos.z, m.z + m.hz)), rad);
    // a parked car stops people; for vehicles it is one more vehicle (and the one you drive would stop itself)
    if (world) for (const o of world.obstacles(pos.x, pos.z, rad + 6)) if (!o.parked || rad < 1) round(o.x, o.z, o.r + rad);
    for (const c of vehicle && ramps ? [...list, ...ramps.walls] : list) {
      if (c.circle) { round(c.x, c.z, c.r + rad); continue; }
      if (pos.x < c.minX - rad || pos.x > c.maxX + rad || pos.z < c.minZ - rad || pos.z > c.maxZ + rad) continue;
      const cx = Math.max(c.minX, Math.min(pos.x, c.maxX)), cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      if (Math.hypot(pos.x - cx, pos.z - cz) > 1e-4) { round(cx, cz, rad); continue; }
      // fully inside: leave through the nearest side
      const out = [[c.minX - rad - pos.x, 0], [c.maxX + rad - pos.x, 0], [0, c.minZ - rad - pos.z], [0, c.maxZ + rad - pos.z]].sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]))[0];
      pos.x += out[0]; pos.z += out[1];
      hit = normal.set(Math.sign(out[0]), 0, Math.sign(out[1]));
    }
    return hit ? hit.clone() : null;
  }

  // how far a ray gets before a wall (range if there is none)
  const _o = [0, 0, 0], _d = [0, 0, 0], _lo = [0, -9, 0], _hi = [0, 0, 0];
  function rayWalls(o, d, range) {
    let best = range;
    _o[0] = o.x; _o[1] = o.y; _o[2] = o.z; _d[0] = d.x; _d[1] = d.y; _d[2] = d.z;
    const box = (x0, x1, z0, z1, h) => {
      _lo[0] = x0; _hi[0] = x1; _lo[2] = z0; _hi[2] = z1; _hi[1] = h;
      const t = slab(_o, _d, _lo, _hi, best);
      if (t != null && t < best) best = t;
    };
    for (const c of list) {
      if (c.edge) continue;
      if (c.circle) box(c.x - c.r * 0.8, c.x + c.r * 0.8, c.z - c.r * 0.8, c.z + c.r * 0.8, c.h ?? 3); else box(c.minX, c.maxX, c.minZ, c.maxZ, c.h ?? TALL);
    }
    for (const m of movers()) box(m.x - m.hx, m.x + m.hx, m.z - m.hz, m.z + m.hz, 3);
    return ramps ? rayRamps(o, d, best) : best;
  }
  // step by step over the ramps, from where the ray gets into the park
  const buried = (x, y, z) => { const h = ramps.height(x, z); return h != null && h > ramps.y + 0.1 && y < h; };
  function rayRamps(o, d, best) {
    _lo[0] = ramps.minX; _hi[0] = ramps.maxX; _lo[2] = ramps.minZ; _hi[2] = ramps.maxZ; _hi[1] = ramps.top;
    const from = o.x > ramps.minX && o.x < ramps.maxX && o.z > ramps.minZ && o.z < ramps.maxZ && o.y < ramps.top ? 0 : slab(_o, _d, _lo, _hi, best);
    if (from == null) return best;
    let out = from > 0 || !buried(o.x, o.y, o.z); // whoever starts under the surface comes out first
    for (let t = from; t < best; t += 0.2) {
      const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
      if (x < ramps.minX - 0.2 || x > ramps.maxX + 0.2 || z < ramps.minZ - 0.2 || z > ramps.maxZ + 0.2 || (y > ramps.top && d.y >= 0)) break;
      const b = buried(x, y, z);
      if (!b) out = true; else if (out) return t;
    }
    return best;
  }
  const _r = new THREE.Vector3();
  function rayClear(from, to) {
    _r.copy(to).sub(from);
    const L = _r.length();
    return L < 0.05 || rayWalls(from, _r.divideScalar(L), L) >= L - 0.02;
  }
  const inside = (c, x, z) => !c.circle && !c.edge && x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ;
  function solidAt(p) {
    if (world && p.y < world.heightAt(p.x, p.z) + 0.2) return true;
    if (ramps && buried(p.x, p.y, p.z)) return true;
    return list.some((c) => inside(c, p.x, p.z) && p.y < (c.h ?? TALL));
  }
  function roofAt(x, z) { let h = Math.max(0, ramps?.height(x, z) ?? 0); for (const c of list) if (inside(c, x, z)) h = Math.max(h, c.h ?? TALL); return h; }
  return { list, collide, rayWalls, rayClear, solidAt, roofAt };
}
