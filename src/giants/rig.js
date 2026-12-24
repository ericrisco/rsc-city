// Pieces the two giants share: joints, limbs and shapes. They are drawn 10 units tall and scaled afterwards.
import * as THREE from 'three';
import { Baker, bakedMat } from '../themes/urban/parts.js';

export const HALF = Math.PI / 2;
export const ball = new THREE.SphereGeometry(1, 18, 12);
const shared = new Set(); // these materials belong to the city too: they are not thrown away
export const skin = (rough = 0.7, metal = 0.05) => { const m = bakedMat({ roughness: rough, metalness: metal }); shared.add(m); return m; };
export const damp = (now, to, dt, k) => now + (to - now) * Math.min(1, dt * k);
export const smooth = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
// up to 1 at `peak` and back to 0 at the end (k and peak: 0-1)
export const swing = (k, peak) => (k < peak ? smooth(k / peak) : 1 - smooth((k - peak) / (1 - peak)));
export function joint(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }
// draw(b) paints on a baker, and it hangs from the joint as one mesh
export function piece(parent, material, draw) { const b = new Baker(); draw(b); const m = b.mesh(material); parent.add(m); return m; }
export const glow = (color, k = 1.6) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });
export function dispose(root) { root.traverse((o) => { if (o.geometry && o.geometry !== ball) o.geometry.dispose(); if (o.material) for (const m of [o.material].flat()) if (!shared.has(m)) m.dispose(); }); }
