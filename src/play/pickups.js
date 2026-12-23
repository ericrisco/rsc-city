// What you find on the pavements: ammunition, rockets, health and a vest. You take it by walking (or driving) over it, and it comes back.
import * as THREE from 'three';
import { neon } from '../kit.js';
import { Baker, bakedMat } from '../themes/urban/parts.js';

export const GOODS = { ak: 0xffb020, rocket: 0xff5a3c, health: 0x22e07a, armour: 0x38a8ff };
const ORDER = ['ak', 'health', 'rocket', 'armour', 'ak', 'rocket'];
const BACK = 40; // seconds

const made = {};
function model(kind) {
  if (!made[kind]) {
    const b = new Baker();
    if (kind === 'ak') { b.box(0.62, 0.34, 0.36, 0x4b5320, 0, 0.17, 0); b.box(0.64, 0.05, 0.38, 0x2f361a, 0, 0.35, 0); for (let i = -2; i <= 2; i++) b.cyl(0.035, 0.035, 0.2, 8, 0xd9a441, i * 0.1, 0.46, 0); }
    if (kind === 'rocket') { b.box(0.34, 0.24, 0.9, 0x6b4a2a, 0, 0.12, 0); for (const s of [-1, 1]) { b.cyl(0.06, 0.06, 0.5, 10, 0xb59a5b, s * 0.08, 0.31, -0.05, Math.PI / 2); b.cyl(0.01, 0.09, 0.22, 10, 0x4b5320, s * 0.08, 0.31, 0.3, Math.PI / 2); } }
    if (kind === 'health') { b.box(0.6, 0.42, 0.24, 0xf4f4f2, 0, 0.26, 0); b.box(0.2, 0.06, 0.08, 0x9ca3af, 0, 0.5, 0); for (const z of [-0.125, 0.125]) { b.box(0.28, 0.09, 0.01, 0xdc2626, 0, 0.26, z); b.box(0.09, 0.28, 0.01, 0xdc2626, 0, 0.26, z); } }
    if (kind === 'armour') { b.box(0.5, 0.56, 0.2, 0x1d3f9b, 0, 0.36, 0); b.box(0.36, 0.3, 0.24, 0x14264f, 0, 0.3, 0); for (const s of [-1, 1]) b.box(0.1, 0.16, 0.2, 0x1d3f9b, s * 0.19, 0.7, 0); }
    made[kind] = b.mesh(bakedMat({ roughness: 0.6 }));
  }
  return made[kind].clone();
}
const ringGeo = new THREE.RingGeometry(0.62, 0.74, 28);

export function createPickups({ scene, r, spots, groundY, onTake }) {
  const items = [];
  let t = 0;
  function put(kind, x, z, once = false) {
    const g = new THREE.Group(), m = model(kind), ring = new THREE.Mesh(ringGeo, neon(GOODS[kind], 2.2, 0.8));
    m.scale.setScalar(1.35); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
    g.add(m, ring); g.position.set(x, groundY(x, z), z);
    scene.add(g);
    items.push({ kind, g, m, wait: 0, once, life: once ? 30 : Infinity, seed: r() * 6 });
  }
  spots.forEach(([x, z], i) => put(ORDER[i % ORDER.length], x, z));
  function update(dt, you, reach) {
    t += dt;
    for (let i = items.length - 1; i >= 0; i--) {
      const k = items[i];
      k.life -= dt;
      if (k.life <= 0) { scene.remove(k.g); items.splice(i, 1); continue; }
      if (k.wait > 0) { k.wait -= dt; k.g.visible = k.wait <= 0; continue; }
      k.m.rotation.y = t * 1.5 + k.seed; k.m.position.y = 0.32 + Math.sin(t * 2.4 + k.seed) * 0.08;
      if (Math.hypot(you.x - k.g.position.x, you.z - k.g.position.z) > reach || !onTake(k.kind, k.g.position)) continue;
      if (k.once) { scene.remove(k.g); items.splice(i, 1); } else { k.wait = BACK; k.g.visible = false; }
    }
  }
  return { update, drop: (p, kind) => put(kind, p.x, p.z, true), get items() { return items.filter((k) => k.wait <= 0); }, dispose() { for (const k of items) scene.remove(k.g); items.length = 0; } };
}
