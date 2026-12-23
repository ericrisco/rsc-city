// Tyre marks: a fixed number of little stripes on the ground; the oldest one is used again.
import * as THREE from 'three';

const MAX = 700;
export function createSkids(scene) {
  const geo = new THREE.PlaneGeometry(0.2, 1); geo.rotateX(-Math.PI / 2);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x0c0d10, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), MAX);
  m.frustumCulled = false; m.count = 0;
  scene.add(m);
  const o = new THREE.Object3D(), last = [null, null];
  let i = 0;
  return {
    // wheel: 0 or 1; on = it is sliding now
    mark(wheel, x, y, z, on) {
      const a = last[wheel];
      if (!on) { last[wheel] = null; return; }
      if (!a) { last[wheel] = { x, z }; return; }
      const dx = x - a.x, dz = z - a.z, L = Math.hypot(dx, dz);
      if (L < 0.35) return;
      if (L < 4) {
        o.position.set((x + a.x) / 2, y + 0.02, (z + a.z) / 2); o.rotation.y = Math.atan2(dx, dz); o.scale.set(1, 1, L + 0.06); o.updateMatrix();
        m.setMatrixAt(i, o.matrix); m.instanceMatrix.needsUpdate = true;
        i = (i + 1) % MAX; m.count = Math.max(m.count, i || MAX);
      }
      last[wheel] = { x, z };
    },
    dispose() { scene.remove(m); geo.dispose(); m.material.dispose(); m.dispose(); },
  };
}
