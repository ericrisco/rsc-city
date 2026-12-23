// The small effects of play mode: confetti, sparks, dust where a bullet ends, and texts that rise from the street.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { pick } from '../kit.js';

const PARTY = [0xffd166, 0xef476f, 0x06d6a0, 0x118ab2, 0xffffff, 0xf78c6b].map((c) => new THREE.MeshBasicMaterial({ color: c }));
const glow = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });
const SPARK = [0xffffff, 0xbfeaff, 0x7dd3fc].map((c) => glow(c, 2)), METAL = [glow(0xffe08a, 3), glow(0xffb347, 3)], DUST = [0xb9b2a4, 0x8d877b].map((c) => new THREE.MeshBasicMaterial({ color: c }));
const geo = new THREE.BoxGeometry(0.18, 0.18, 0.05);
const POOL = 260;

export function createEffects({ scene, r }) {
  // the bits: a fixed number of them; the oldest one is used again
  const bits = Array.from({ length: POOL }, () => { const m = new THREE.Mesh(geo, PARTY[0]); m.visible = false; scene.add(m); return { m, v: new THREE.Vector3(), life: 0, max: 1, size: 1, spin: 0, floor: 0 }; });
  const list = []; // texts and the trail of the katana
  let n = 0;
  function bit(pos, mat, vx, vy, vz, life, size, floor) {
    const b = bits[n = (n + 1) % POOL];
    b.m.material = mat; b.m.position.copy(pos); b.m.visible = true; b.m.scale.setScalar(size);
    b.v.set(vx, vy, vz); b.life = b.max = life; b.size = size; b.spin = (r() - 0.5) * 24; b.floor = floor;
  }
  const _p = new THREE.Vector3(), any = (k) => (r() - 0.5) * k;
  return {
    list,
    burst(pos, count = 26) { _p.copy(pos).y += 1; for (let i = 0; i < count; i++) bit(_p, pick(PARTY, r), any(12), 5 + r() * 9, any(12), 1.2 + r() * 0.6, 1, pos.y); },
    sparks(pos, up = 1.2, count = 14) { _p.copy(pos).y += up; for (let i = 0; i < count; i++) bit(_p, pick(SPARK, r), any(10), 3 + r() * 6, any(10), 0.4 + r() * 0.3, 0.45, pos.y); },
    // where a bullet ends: sparks on metal, dust everywhere else
    impact(pos, kind) {
      if (kind === 'flesh') return;
      const m = kind === 'metal' ? METAL : DUST, k = kind === 'metal' ? 7 : 4;
      for (let i = 0; i < 5; i++) bit(pos, pick(m, r), any(k), 1.2 + r() * 3.6, any(k), 0.2 + r() * 0.2, 0.26, pos.y - 2);
    },
    text(pos, html, cls = '') {
      const el = document.createElement('div');
      el.className = 'hpop'; if (cls) el.classList.add(cls);
      el.innerHTML = `<div>${html}</div>`;
      const o = new CSS2DObject(el);
      o.position.copy(pos).y += 2.6;
      scene.add(o);
      list.push({ label: o, life: 1.3, max: 1.3 });
      if (list.length > 24) list[0].life = 0;
    },
    update(dt) {
      for (const b of bits) {
        if (!b.m.visible) continue;
        b.life -= dt; b.v.y -= 19 * dt;
        b.m.position.addScaledVector(b.v, dt); b.m.rotation.x += b.spin * dt; b.m.rotation.y += b.spin * dt;
        if (b.m.position.y < b.floor + 0.05) { b.m.position.y = b.floor + 0.05; b.v.multiplyScalar(0.3); }
        b.m.scale.setScalar(b.size * Math.min(1, (b.life / b.max) * 2.5));
        if (b.life <= 0) b.m.visible = false;
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i];
        f.life -= dt;
        if (f.trail) { f.trail.material.opacity = 0.85 * Math.max(0, f.life / f.max); f.trail.scale.setScalar(1 + (1 - f.life / f.max) * 0.35); }
        if (f.label) { f.label.position.y += dt * 2.2; f.label.element.style.opacity = Math.max(0, Math.min(1, f.life * 2.5)); }
        if (f.life > 0) continue;
        if (f.trail) { scene.remove(f.trail); f.trail.material.dispose(); }
        if (f.label) { scene.remove(f.label); f.label.element.remove(); }
        list.splice(i, 1);
      }
    },
    clear() { for (const f of list) f.life = 0; for (const b of bits) b.life = 0; this.update(0.001); },
    dispose() { this.clear(); for (const b of bits) scene.remove(b.m); },
  };
}
