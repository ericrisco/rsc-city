// Day sky: low poly clouds that drift, fixed to the camera
// (like the space background: they do not move when you pan and always take up the same).
import * as THREE from 'three';
import { rng } from '../../kit.js';
import { Baker, icoGeo } from './parts.js';

export function createSky() {
  const group = new THREE.Group();
  group.position.z = -4500;
  const r = rng(2024);
  // clouds: white with a bluish shadow below, no fog and no strong tone mapping
  const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false, emissive: 0x9fb4c8, emissiveIntensity: 0.55 });
  const clouds = [];
  const N = 14;
  for (let i = 0; i < N; i++) {
    const b = new Baker();
    const puffs = 4 + Math.floor(r() * 4);
    const len = 40 + r() * 50;
    for (let p = 0; p < puffs; p++) {
      const t = p / (puffs - 1) - 0.5;
      const s = (1 - Math.abs(t) * 1.1) * (14 + r() * 8);
      b.add(icoGeo(1, 1), p % 2 ? 0xffffff : 0xf3f7fb, t * len, s * 0.35 + r() * 3, (r() - 0.5) * 6, 0, r() * 3, 0, s * 1.2, s * 0.85, s);
    }
    // flat base
    b.add(icoGeo(1, 1), 0xdfe8f1, 0, -2, 0, 0, 0, 0, len * 0.62, 6, 14);
    const m = b.mesh(cloudMat, false);
    m.renderOrder = -10;
    const y = -40 + r() * 280;
    m.position.set((r() - 0.5) * 1000, y, -r() * 60);
    const sc = 0.55 + r() * 0.75 + (y > 150 ? 0.3 : 0);
    m.scale.setScalar(sc);
    group.add(m);
    clouds.push({ m, speed: 2 + r() * 4 });
  }
  // two very soft strips of mist on the horizon
  let t = 0;
  return {
    group,
    update(dt, zoom, halfHeight = 260) {
      t += dt;
      group.scale.setScalar(halfHeight / 260 / zoom);
      for (const c of clouds) {
        c.m.position.x += c.speed * dt;
        if (c.m.position.x > 560) c.m.position.x = -560;
      }
    },
  };
}
