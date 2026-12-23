// The long weapons you see in the hands: an AK-47 and a bazooka. They point to +Z, with the origin at the grip.
// userData: where the hands go (gripR, gripL), where it rests from the right shoulder (rest) and how it hangs (low, lowTurn).
import * as THREE from 'three';
import { neon } from '../kit.js';
import { Baker, bakedMat } from '../themes/urban/parts.js';

const STEEL = 0x2b2e33, BLACK = 0x17191c, WOOD = 0x9a5526, WOOD2 = 0x7d421c, OLIVE = 0x55602f, OLIVE2 = 0x3f4823, SAND = 0xb59a5b;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const flashGeo = new THREE.OctahedronGeometry(1, 0);

function finish(b, tip, info) {
  const g = new THREE.Group();
  g.add(b.mesh(bakedMat({ roughness: 0.5, metalness: 0.35 })));
  const muzzle = new THREE.Object3D();
  muzzle.position.copy(tip);
  g.add(muzzle);
  const flash = new THREE.Mesh(flashGeo, neon(0xffc861, 4, 0.9));
  flash.scale.set(0.05, 0.05, 0.16); flash.position.z = 0.12; flash.visible = false;
  muzzle.add(flash);
  Object.assign(g.userData, info, { muzzle, flash });
  return g;
}

export function makeAK({ dark = false } = {}) { // dark: the rifle of the police, without wood
  const b = new Baker(), w = dark ? BLACK : WOOD, w2 = dark ? STEEL : WOOD2;
  b.box(0.045, 0.075, 0.3, STEEL, 0, 0.055, 0.1); // receiver
  b.box(0.04, 0.03, 0.26, BLACK, 0, 0.102, 0.08); // cover
  b.box(0.038, 0.11, 0.045, w2, 0, -0.035, -0.015, 0.32); // grip
  b.box(0.012, 0.012, 0.09, BLACK, 0, -0.005, 0.055); // trigger guard
  // the curved magazine: three pieces that lean forward
  b.box(0.032, 0.09, 0.062, BLACK, 0, -0.02, 0.135, -0.12);
  b.box(0.032, 0.09, 0.06, BLACK, 0, -0.095, 0.155, -0.38);
  b.box(0.032, 0.08, 0.056, BLACK, 0, -0.162, 0.195, -0.62);
  b.box(0.052, 0.06, 0.18, w, 0, 0.05, 0.34); // handguard
  b.box(0.042, 0.034, 0.16, w2, 0, 0.096, 0.33);
  b.cyl(0.011, 0.011, 0.42, 8, STEEL, 0, 0.06, 0.6, Math.PI / 2); // barrel
  b.cyl(0.009, 0.009, 0.2, 6, BLACK, 0, 0.095, 0.5, Math.PI / 2); // gas tube
  b.cyl(0.017, 0.015, 0.06, 8, BLACK, 0, 0.06, 0.81, Math.PI / 2); // muzzle brake
  b.box(0.01, 0.07, 0.014, BLACK, 0, 0.105, 0.72); // front sight
  b.box(0.026, 0.02, 0.03, BLACK, 0, 0.122, 0.225); // rear sight
  b.box(0.036, 0.075, 0.2, w, 0, 0.03, -0.14, 0.12); // stock
  b.box(0.04, 0.12, 0.06, w, 0, 0.012, -0.25, 0.08);
  b.box(0.042, 0.125, 0.014, BLACK, 0, 0.012, -0.285, 0.08);
  return finish(b, V(0, 0.06, 0.85), { gripR: V(0, -0.04, -0.05), gripL: V(0.02, 0.0, 0.3), rest: [0.09, -0.02, 0.27], low: [0.06, -0.3, 0.2], lowTurn: [0.62, 0.75] });
}

export function makeBazooka() {
  const b = new Baker();
  b.cyl(0.058, 0.058, 0.95, 12, OLIVE, 0, 0, 0.02, Math.PI / 2); // tube
  b.cyl(0.062, 0.095, 0.2, 12, OLIVE2, 0, 0, -0.52, Math.PI / 2); // flared back
  b.cyl(0.096, 0.096, 0.02, 12, BLACK, 0, 0, -0.625, Math.PI / 2);
  b.cyl(0.068, 0.068, 0.05, 12, OLIVE2, 0, 0, 0.47, Math.PI / 2); // mouth
  for (const z of [-0.24, 0.24]) b.cyl(0.064, 0.064, 0.05, 12, SAND, 0, 0, z, Math.PI / 2);
  b.box(0.036, 0.13, 0.05, BLACK, 0, -0.115, 0.1, 0.2); // grips
  b.box(0.034, 0.12, 0.045, BLACK, 0, -0.11, 0.34, -0.1);
  b.box(0.09, 0.05, 0.16, OLIVE2, 0, -0.07, -0.16); // shoulder pad
  b.box(0.05, 0.07, 0.12, BLACK, 0.085, 0.055, 0.16); // sight
  b.box(0.03, 0.03, 0.02, 0x7dd3fc, 0.085, 0.06, 0.225);
  const g = finish(b, V(0, 0, 0.5), { gripR: V(0, -0.12, 0.04), gripL: V(0.02, -0.11, 0.3), rest: [0.0, 0.12, 0.12], low: [0.0, 0.1, 0.06], lowTurn: [-0.35, 0.12] });
  // the warhead that shows while it is loaded
  const h = new Baker();
  h.cyl(0.052, 0.052, 0.08, 12, SAND, 0, 0, 0.53, Math.PI / 2);
  h.cyl(0.012, 0.075, 0.2, 12, 0x4b5320, 0, 0, 0.67, Math.PI / 2);
  h.cyl(0.014, 0.014, 0.05, 6, 0xd9a441, 0, 0, 0.79, Math.PI / 2);
  const head = h.mesh(bakedMat({ roughness: 0.5, metalness: 0.3 }));
  g.add(head);
  g.userData.head = head;
  g.userData.flash.scale.set(0.16, 0.16, 0.45);
  return g;
}

// the rocket in flight
export function makeRocket() {
  const b = new Baker();
  b.cyl(0.05, 0.05, 0.34, 10, SAND, 0, 0, -0.05, Math.PI / 2);
  b.cyl(0.01, 0.08, 0.22, 10, 0x4b5320, 0, 0, 0.22, Math.PI / 2);
  for (const s of [0, 1]) b.box(s ? 0.26 : 0.012, s ? 0.012 : 0.26, 0.1, BLACK, 0, 0, -0.2);
  const g = new THREE.Group();
  g.add(b.mesh(bakedMat({ roughness: 0.5, metalness: 0.3 })));
  const fire = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.7, 8), neon(0xffa040, 4, 0.9));
  fire.rotation.x = -Math.PI / 2; fire.position.z = -0.58;
  g.add(fire);
  g.scale.setScalar(1.5);
  g.userData.fire = fire;
  return g;
}
