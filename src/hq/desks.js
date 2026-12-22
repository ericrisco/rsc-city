// Mesas: la pantalla de cada agente (su estado) y una pantalla más por cada subagente.
import * as THREE from 'three';
import { COLORS, mat, box, at, rng, tween, ease, neonBox } from '../kit.js';

// texturas de pantalla compartidas por estado
const screenMats = {};
export function screenMaterial(status) {
  if (screenMats[status]) return screenMats[status];
  const c = document.createElement('canvas');
  c.width = 128; c.height = 80;
  const g = c.getContext('2d');
  const col = '#' + COLORS.status[status].toString(16).padStart(6, '0');
  g.fillStyle = '#121826';
  g.fillRect(0, 0, 128, 80);
  if (status === 'working') {
    const r = rng(7);
    const cols = ['#7dd3fc', '#c4b5fd', '#86efac', '#fda4af', '#fde68a'];
    for (let y = 8; y < 76; y += 8) {
      let x = 8 + Math.floor(r() * 3) * 8;
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const w = 10 + r() * 30;
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.fillRect(x, y, w, 4);
        x += w + 6;
      }
    }
  } else if (status === 'help' || status === 'done') {
    g.fillStyle = col;
    g.beginPath(); g.arc(64, 40, 24, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 34px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(status === 'help' ? '!' : '✓', 64, 42);
  } else {
    g.fillStyle = '#1f2a3d';
    g.fillRect(0, 0, 128, 80);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  screenMats[status] = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  return screenMats[status];
}

// --- pantallas de subagentes ---
// Alrededor de la pantalla principal: dos laterales en ángulo y una fila encima.
const SUB_SLOTS = [
  [-0.66, 1.24, 0.1, 0.5], [0.66, 1.24, 0.1, -0.5],
  [-0.37, 1.66, 0.2, 0], [0, 1.66, 0.2, 0], [0.37, 1.66, 0.2, 0],
  [-0.74, 1.62, 0.06, 0.5], [0.74, 1.62, 0.06, -0.5],
];
let subTex = null;
const subMats = [];
function subScreenMaterial(i) {
  if (!subTex) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#0c1424';
    g.fillRect(0, 0, 64, 128);
    const r = rng(11);
    const cols = ['#67e8f9', '#a78bfa', '#86efac', '#fcd34d', '#f9a8d4'];
    for (let y = 4; y < 128; y += 6) {
      let x = 4 + Math.floor(r() * 3) * 5;
      for (let k = 0; k < 1 + Math.floor(r() * 3); k++) {
        const w = 6 + r() * 18;
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.fillRect(x, y, w, 3);
        x += w + 4;
      }
    }
    subTex = new THREE.CanvasTexture(c);
    subTex.colorSpace = THREE.SRGBColorSpace;
    subTex.wrapT = THREE.RepeatWrapping;
  }
  if (!subMats[i]) {
    const t = subTex.clone();
    t.repeat.set(1, 0.42);
    t.offset.y = (i * 0.37) % 1;
    t.needsUpdate = true;
    subMats[i] = new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  }
  return subMats[i];
}
// el código de las pantallas de subagentes se desplaza (llamar en cada frame)
export function tickScreens(dt) {
  subMats.forEach((m, i) => { m.map.offset.y = (m.map.offset.y + dt * (0.06 + (i % 3) * 0.02)) % 1; });
}
const subFrameGeo = new THREE.BoxGeometry(0.4, 0.26, 0.03);
const subScreenGeo = new THREE.PlaneGeometry(0.36, 0.22);
export function syncSubScreens(desk, g, list, accent) {
  const want = Math.min(list.length, SUB_SLOTS.length);
  while (desk.subs.length > want) { const s = desk.subs.pop(); g.remove(s); }
  while (desk.subs.length < want) {
    const i = desk.subs.length;
    const [x, y, z, ry] = SUB_SLOTS[i];
    const s = new THREE.Group();
    s.add(new THREE.Mesh(subFrameGeo, mat(0x1a1f29, { metalness: 0.4 })));
    const scr = new THREE.Mesh(subScreenGeo, subScreenMaterial(i));
    scr.position.z = -0.017;
    scr.rotation.y = Math.PI;
    s.add(scr);
    s.add(at(neonBox(0.4, 0.015, 0.035, accent, 2), 0, -0.135, 0));
    if (y > 1.5) s.add(at(box(0.03, 0.3, 0.03, 0x3a4252), 0, -0.26, 0.02));
    s.position.set(x, y, z);
    s.rotation.y = ry;
    s.scale.setScalar(0.01);
    tween(0.35, (e) => s.scale.setScalar(Math.max(0.01, e)), { easing: ease.back });
    g.add(s);
    desk.subs.push(s);
  }
}
