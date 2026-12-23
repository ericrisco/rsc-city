// What is left of a vehicle that blows up: burnt all over, until it is used again.
import * as THREE from 'three';

const burnt = new THREE.MeshStandardMaterial({ color: 0x1b1815, roughness: 0.95, metalness: 0.2 });
export function char(mesh, on = true) {
  mesh.traverse((o) => {
    if (!o.isMesh) return;
    if (on && !o.userData.clean) { o.userData.clean = o.material; o.material = burnt; } else if (!on && o.userData.clean) { o.material = o.userData.clean; o.userData.clean = null; }
  });
}
