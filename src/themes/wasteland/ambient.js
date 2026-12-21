// Ambiente del «Páramo» que acompaña al jugador: motas de polvo que arrastra el viento (con
// rachas), un frente de tormenta de arena que rueda por el horizonte y remolinos de polvo.
// Todo sigue a un punto (el jugador) para servir en un mundo sin fin.
import * as THREE from 'three';
import { dustTex, glowTex } from './textures.js';

// motas de polvo en una caja de W × H × W alrededor del punto (se recolocan al salirse)
export function dustMotes({ N = 1400, W = 160, H = 26, color = 0xe9c497, seed = 1 } = {}) {
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) pos.set([(r() - 0.5) * W, r() * H, (r() - 0.5) * W], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ color, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.38, depthWrite: false }));
  points.frustumCulled = false;
  points.raycast = () => {};
  const update = (dt, t, cx = 0, cz = 0, cy = 0) => {
    points.position.set(cx, cy, cz);
    const gust = 1 + Math.max(0, Math.sin(t * 0.13)) * 1.8;
    for (let i = 0; i < N; i++) {
      let x = pos[i * 3] + dt * (4 + Math.sin(t * 0.3 + i) * 1) * gust;
      let y = pos[i * 3 + 1] + Math.sin(t * 1.3 + i * 0.7) * dt * 0.5;
      let z = pos[i * 3 + 2] + dt * 1.4 * gust;
      if (x > W / 2) x -= W;
      if (z > W / 2) z -= W;
      if (y < 0) y += H; else if (y > H) y -= H;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return { points, update, dispose() { geo.dispose(); points.material.dispose(); } };
}

// frente de tormenta de arena: un muro de nubes de polvo a ~R del punto, que va girando despacio
export function sandStorm({ R = 300, seed = 3 } = {}) {
  let s = seed * 7919 + 13;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const group = new THREE.Group();
  const tex = dustTex();
  const clouds = [];
  for (let i = 0; i < 18; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xd29a5c, transparent: true, depthWrite: false, opacity: 0.55 + r() * 0.3 }));
    const sz = 60 + r() * 60;
    sp.scale.set(sz * 1.8, sz * 0.9, 1);
    group.add(sp);
    clouds.push({ sp, off: (i / 18 - 0.5) * 1.0, h: sz * 0.3 + r() * 10, ph: r() * 6 });
  }
  const base = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('stormbase', [[0, 'rgba(200,140,80,.55)'], [1, 'rgba(200,140,80,0)']]), transparent: true, depthWrite: false }));
  base.scale.set(R * 1.2, 50, 1);
  group.add(base);
  group.traverse((o) => { o.raycast = () => {}; });
  const update = (dt, t, cx = 0, cz = 0, cy = 0) => {
    const a = -2.4 + t * 0.004 + Math.sin(t * 0.01) * 0.6;
    for (const c of clouds) {
      const aa = a + c.off;
      c.sp.position.set(cx + Math.cos(aa) * R, cy + c.h + Math.sin(t * 0.4 + c.ph) * 2, cz + Math.sin(aa) * R);
      c.sp.material.rotation = Math.sin(t * 0.1 + c.ph) * 0.1;
    }
    base.position.set(cx + Math.cos(a) * R, cy + 12, cz + Math.sin(a) * R);
  };
  return { group, update, dispose() { group.traverse((o) => o.material?.dispose?.()); } };
}

// remolino de polvo que pasea alrededor del punto
export function dustDevil({ heightAt = () => 0, orbit = 70, phase = 0, seed = 5 } = {}) {
  let s = seed * 3571 + 7;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const g = new THREE.Group();
  const N = 380;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const h = Math.pow(r(), 0.8) * 20;
    const rad = 0.5 + h * 0.22 + r() * 0.8;
    const a = r() * Math.PI * 2;
    pos.set([Math.cos(a) * rad, h, Math.sin(a) * rad], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe0b080, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.4, depthWrite: false }));
  pts.frustumCulled = false;
  g.add(pts);
  const tex = glowTex('devil', [[0, 'rgba(230,180,130,.45)'], [0.5, 'rgba(215,160,110,.18)'], [1, 'rgba(0,0,0,0)']]);
  for (let k = 0; k < 4; k++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 }));
    sp.position.y = 2 + k * 5;
    sp.scale.set(4 + k * 3, 8, 1);
    g.add(sp);
  }
  g.traverse((o) => { o.raycast = () => {}; });
  let cx0 = null, cz0 = null;
  const update = (dt, t, cx = 0, cz = 0) => {
    // el centro de la órbita sigue al jugador sin prisa
    if (cx0 == null) { cx0 = cx; cz0 = cz; }
    cx0 += (cx - cx0) * Math.min(1, dt * 0.08); cz0 += (cz - cz0) * Math.min(1, dt * 0.08);
    const a = phase + t * 0.03;
    const rad = orbit + Math.sin(t * 0.05 + phase) * 25;
    const x = cx0 + Math.cos(a) * rad, z = cz0 + Math.sin(a) * rad;
    g.position.set(x, heightAt(x, z), z);
    pts.rotation.y = -t * 2.6;
  };
  return { group: g, update, dispose() { geo.dispose(); g.traverse((o) => o.material?.dispose?.()); } };
}
