// The patrol of each style, with its light bar. The same vehicle for the police, for the traffic and for you when you steal it.
import * as THREE from 'three';
import { neon } from '../kit.js';
import { dims } from './bodies.js';

const barGeo = new THREE.BoxGeometry(1.15, 0.1, 0.32), lampGeo = new THREE.BoxGeometry(0.5, 0.15, 0.28);
const black = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 });
const off = [new THREE.MeshStandardMaterial({ color: 0x5b1219, roughness: 0.3 }), new THREE.MeshStandardMaterial({ color: 0x14285c, roughness: 0.3 })];

export function makeSquad(T, r) {
  const mesh = T.patrol ? T.patrol(r) : T.vehicle(r);
  mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const d = dims(mesh), rider = !!mesh.userData.seat;
  const bar = new THREE.Group();
  const lamps = [-1, 1].map((s, i) => { const m = new THREE.Mesh(lampGeo, off[i]); m.position.set(s * 0.28, 0.11, 0); bar.add(m); return m; });
  bar.add(new THREE.Mesh(barGeo, black));
  if (rider) { // on horseback, two lanterns on a pole behind the saddle
    bar.scale.setScalar(0.55); bar.position.set(0, 2.62, -0.5);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 5), black);
    pole.position.set(0, 2.05, -0.5); mesh.add(pole);
  } else {
    const box = new THREE.Box3().setFromObject(mesh);
    bar.position.set(0, box.max.y - mesh.position.y + 0.05, -0.1);
    // your turret goes behind, so that the lights are still seen
    if (!mesh.userData.mount) { const m = new THREE.Object3D(); m.position.set(0, Math.max(0.7, d.h * 0.68), -d.hl * 0.68); mesh.add(m); mesh.userData.mount = m; }
  }
  mesh.add(bar);
  mesh.userData.kind = 'police';
  mesh.userData.police = {
    lights(on, t) { const a = Math.sin(t * 15) > 0; lamps[0].material = on && a ? neon(0xff2a3a, 4) : off[0]; lamps[1].material = on && !a ? neon(0x2a6bff, 4) : off[1]; return on ? (a ? 0xff2a3a : 0x2a6bff) : 0; },
  };
  return mesh;
}
