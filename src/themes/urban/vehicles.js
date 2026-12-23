// City traffic: saloons, compacts, SUVs, taxis, vans and buses.
// The bodywork is ONE baked mesh (vertex colours); the headlights and tail lights are separate so they glow.
// Faces +z, origin on the ground.
import * as THREE from 'three';
import { pick } from '../../kit.js';
import { say } from '../../i18n.js';
import { Baker, bakedMat, cylGeo, boxGeo, icoGeo, U } from './parts.js';

const TYRE = 0x1d2025, RIM = 0xc9ced4, HUB = 0x6b7280, BUMPER = 0x2c3138, TRIM = 0x23272e, GLASS = 0x1c2b36, PLATE = 0xf3f1ea;
const carMat = () => bakedMat({ roughness: 0.45, metalness: 0.15 });
const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff0c8, emissiveIntensity: 1.6, roughness: 0.2 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xff2a2a, emissiveIntensity: 1.3, roughness: 0.3 });
const signMat = new THREE.MeshStandardMaterial({ color: 0xfff7d6, emissive: 0xffd36b, emissiveIntensity: 1.2, roughness: 0.4 });

function wheel(b, x, z, rad = 0.36, w = 0.28) {
  const s = Math.sign(x);
  b.add(cylGeo(rad, rad, w, 14), TYRE, x, rad, z, 0, 0, Math.PI / 2);
  b.add(cylGeo(rad * 0.62, rad * 0.62, w + 0.02, 12), RIM, x + s * 0.005, rad, z, 0, 0, Math.PI / 2);
  b.add(cylGeo(rad * 0.22, rad * 0.22, w + 0.05, 8), HUB, x + s * 0.01, rad, z, 0, 0, Math.PI / 2);
  for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; b.box(0.02, rad * 0.9, 0.06, HUB, x + s * (w / 2 + 0.012), rad, z, a, 0, 0); }
}
function arch(b, x, z, rad = 0.36) {
  // dark wheel arch that cuts into the bodywork
  b.box(0.04, rad * 0.55, rad * 2.4, TRIM, x, rad + rad * 0.62, z);
}
function lights(g, W, L, yF, yR, { wide = 0.34 } = {}) {
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(boxGeo(wide, 0.12, 0.05), headMat); h.position.set(s * (W / 2 - wide / 2 - 0.08), yF, L / 2 + 0.02); g.add(h);
    const t = new THREE.Mesh(boxGeo(wide * 0.9, 0.11, 0.05), tailMat); t.position.set(s * (W / 2 - wide / 2 - 0.08), yR, -L / 2 - 0.02); g.add(t);
  }
}
function driver(b, x, y, z, r) {
  b.add(icoGeo(0.13, 1), pick([0xf5d0b5, 0xc98e6a, 0x7a4e35, 0xe8b894], r), x, y, z);
  b.add(icoGeo(0.135, 0), pick([0x2b1d14, 0x1a1a1a, 0xc28e4f, 0x6b6b6b], r), x, y + 0.06, z - 0.03, 0, 0, 0, 1, 0.7, 1);
  b.box(0.36, 0.3, 0.22, pick([0x334155, 0xd97757, 0x10a37f, 0xf1f5f9], r), x, y - 0.25, z);
}
function plates(b, W, L, y) {
  b.box(0.5, 0.13, 0.02, PLATE, 0, y, L / 2 + 0.11);
  b.box(0.08, 0.13, 0.025, 0x1d4ed8, -0.21, y, L / 2 + 0.115);
  b.box(0.5, 0.13, 0.02, PLATE, 0, y + 0.12, -L / 2 - 0.03);
}

// saloon, compact, SUV or taxi (same base, different proportions)
function car(b, g, color, r, kind) {
  const suv = kind === 'suv', hatch = kind === 'hatch', taxi = kind === 'taxi', police = kind === 'police';
  const L = hatch ? 3.3 : suv ? 3.8 : 3.7, W = suv ? 1.78 : 1.66;
  const rad = suv ? 0.4 : 0.34, base = suv ? 0.72 : 0.6, bodyH = suv ? 0.5 : 0.42;
  const wz = L / 2 - (hatch ? 0.62 : 0.72);
  for (const z of [wz, -wz]) for (const s of [-1, 1]) wheel(b, s * (W / 2 - 0.1), z, rad, suv ? 0.32 : 0.28);
  // lower body, bonnet and boot
  b.box(W, bodyH, L, color, 0, base, 0);
  b.box(W - 0.04, 0.1, 1.05, color, 0, base + bodyH / 2 + 0.03, L / 2 - 0.55, 0.07);
  if (!hatch) b.box(W - 0.04, 0.1, 0.72, color, 0, base + bodyH / 2 + 0.03, -L / 2 + 0.38, -0.05);
  for (const z of [wz, -wz]) for (const s of [-1, 1]) arch(b, s * (W / 2 + 0.005), z, rad);
  // cabin: glass, roof, pillars and slanted windows
  const cabZ = hatch ? -0.35 : -0.2, cabL = hatch ? 1.95 : 1.7, cabH = suv ? 0.58 : 0.48, y0 = base + bodyH / 2;
  b.box(W - 0.14, cabH, cabL, GLASS, 0, y0 + cabH / 2, cabZ);
  b.box(W - 0.16, 0.08, cabL - 0.34, color, 0, y0 + cabH + 0.02, cabZ - 0.05);
  b.box(W - 0.1, cabH, 0.08, color, 0, y0 + cabH / 2, cabZ + 0.05); // middle pillar
  b.box(W - 0.16, cabH + 0.16, 0.05, GLASS, 0, y0 + cabH / 2 + 0.02, cabZ + cabL / 2 + 0.12, -0.62); // windscreen
  if (!hatch) b.box(W - 0.16, cabH + 0.12, 0.05, GLASS, 0, y0 + cabH / 2, cabZ - cabL / 2 - 0.1, 0.62); // rear window
  else b.box(W - 0.16, cabH + 0.02, 0.05, GLASS, 0, y0 + cabH / 2, cabZ - cabL / 2 - 0.02, 0.15);
  for (const s of [-1, 1]) {
    b.box(0.06, cabH + 0.1, 0.08, color, s * (W / 2 - 0.08), y0 + cabH / 2 + 0.02, cabZ + cabL / 2 + 0.08, -0.62); // A-pillar
    b.box(0.08, 0.1, 0.16, color, s * (W / 2 + 0.04), y0 + 0.12, cabZ + cabL / 2 - 0.05); // wing mirror
    b.box(0.02, 0.035, 0.14, TRIM, s * (W / 2 + 0.005), base + 0.12, cabZ + 0.35); // handles
    b.box(0.02, 0.035, 0.14, TRIM, s * (W / 2 + 0.005), base + 0.12, cabZ - 0.45);
    b.box(0.015, bodyH * 0.8, 0.02, TRIM, s * (W / 2 + 0.003), base, cabZ + 0.05); // door line
  }
  // bumpers, grille and number plates
  b.box(W + 0.04, 0.2, 0.2, BUMPER, 0, base - bodyH / 2 + 0.06, L / 2 + 0.02);
  b.box(W + 0.04, 0.2, 0.2, BUMPER, 0, base - bodyH / 2 + 0.06, -L / 2 - 0.02);
  b.box(W - 0.8, 0.16, 0.04, TRIM, 0, base + 0.06, L / 2 + 0.01);
  plates(b, W, L, base - bodyH / 2 + 0.06);
  lights(g, W, L, base + 0.1, base + 0.12);
  driver(b, -0.38, y0 + 0.28, cabZ + 0.3, r);
  if (suv) { for (const s of [-1, 1]) b.box(0.05, 0.05, cabL - 0.4, 0x9ca3af, s * (W / 2 - 0.2), y0 + cabH + 0.1, cabZ - 0.05); }
  if (police) {
    // black and white: doors and roof in white, bull bar, and the word on both sides
    b.box(W - 0.15, 0.03, cabL - 0.36, 0xf4f4f2, 0, y0 + cabH + 0.07, cabZ - 0.05);
    for (const s of [-1, 1]) {
      b.box(0.012, bodyH * 0.86, 1.62, 0xf4f4f2, s * (W / 2 + 0.002), base + 0.02, cabZ + 0.02);
      b.box(0.05, 0.34, 0.05, BUMPER, s * 0.42, base + 0.02, L / 2 + 0.17);
      const word = new THREE.Mesh(boxGeo(0.004, 0.26, 1.3), policeWord());
      word.position.set(s * (W / 2 + 0.012), base + 0.05, cabZ + 0.02);
      g.add(word);
    }
    b.box(1.0, 0.05, 0.05, BUMPER, 0, base + 0.18, L / 2 + 0.17);
    b.box(1.0, 0.05, 0.05, BUMPER, 0, base - 0.06, L / 2 + 0.17);
  }
  if (taxi) {
    const sign = new THREE.Mesh(boxGeo(0.7, 0.2, 0.3), signMat);
    sign.position.set(0, y0 + cabH + 0.16, cabZ);
    g.add(sign);
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) b.box(0.012, 0.09, 0.22, i % 2 ? 0x111111 : 0xffffff, s * (W / 2 + 0.006), base + 0.18, -L / 2 + 0.6 + i * 0.22);
  }
}

// the word on the doors, painted once
let wordMat = null;
function policeWord() {
  if (wordMat) return wordMat;
  const c = document.createElement('canvas'); c.width = 320; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#f4f4f2'; x.fillRect(0, 0, 320, 64);
  x.fillStyle = '#1d3f9b'; x.fillRect(0, 0, 320, 7); x.fillRect(0, 57, 320, 7);
  x.fillStyle = '#12151b'; x.font = '900 44px Inter, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(say('POLICE'), 160, 34, 300);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (wordMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }));
}

function van(b, g, color, r) {
  const L = 4.2, Wd = 1.8;
  for (const z of [1.35, -1.3]) for (const s of [-1, 1]) wheel(b, s * (Wd / 2 - 0.1), z, 0.38, 0.3);
  b.box(Wd, 1.7, 2.9, color, 0, 1.33, -0.6); // box
  b.box(Wd, 0.8, 1.3, color, 0, 0.85, 1.45); // nose
  b.box(Wd - 0.1, 0.62, 0.05, GLASS, 0, 1.5, 1.05, -0.45); // windscreen
  b.box(Wd - 0.06, 0.1, 0.6, color, 0, 1.92, 0.86);
  for (const s of [-1, 1]) {
    b.box(0.03, 0.5, 0.7, GLASS, s * (Wd / 2 + 0.005), 1.5, 0.95); // side window
    b.box(0.03, 0.3, 2.7, pick([0x457b9d, 0xe76f51, 0x2a9d8f], r), s * (Wd / 2 + 0.006), 1.45, -0.6); // stripe
    b.box(0.015, 1.4, 0.02, TRIM, s * (Wd / 2 + 0.004), 1.2, -0.2); // sliding door
    b.box(0.1, 0.12, 0.18, color, s * (Wd / 2 + 0.05), 1.55, 1.25);
  }
  b.box(Wd + 0.04, 0.22, 0.2, BUMPER, 0, 0.5, L / 2 + 0.02);
  b.box(Wd + 0.04, 0.22, 0.2, BUMPER, 0, 0.5, -2.07);
  b.box(Wd - 0.6, 0.2, 0.04, TRIM, 0, 0.86, L / 2 + 0.01);
  b.box(0.02, 1.5, 0.02, TRIM, 0, 1.3, -2.06); // rear doors
  plates(b, Wd, L, 0.5);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(boxGeo(0.34, 0.14, 0.05), headMat); h.position.set(s * 0.62, 1.0, L / 2 + 0.01); g.add(h);
    const t = new THREE.Mesh(boxGeo(0.16, 0.42, 0.05), tailMat); t.position.set(s * 0.78, 1.0, -2.07); g.add(t);
  }
  driver(b, -0.42, 1.42, 1.0, r);
}

function bus(b, g, color, r) {
  const L = 6.4, Wd = 2.05;
  for (const z of [2.1, -2.0]) for (const s of [-1, 1]) wheel(b, s * (Wd / 2 - 0.12), z, 0.46, 0.34);
  b.box(Wd, 0.95, L, color, 0, 1.0, 0); // skirt
  b.box(Wd - 0.02, 0.9, L - 0.1, GLASS, 0, 1.9, 0); // continuous windows
  b.box(Wd, 0.3, L, 0xf4f1e8, 0, 2.48, 0); // roof
  b.box(1.3, 0.24, 2.2, 0xdfe3e6, 0, 2.74, -1.4); // air conditioning
  for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) b.box(0.05, 0.9, 0.12, color, s * (Wd / 2), 1.9, i * 1.25); // pillars
  for (const s of [-1, 1]) { b.box(0.03, 0.08, L - 0.3, 0xf4f1e8, s * (Wd / 2 + 0.005), 1.42, 0); b.box(0.02, 1.7, 0.9, GLASS, s * (Wd / 2 + 0.01), 1.4, 2.3); }
  b.box(Wd - 0.3, 0.28, 0.05, 0x111111, 0, 2.25, L / 2 + 0.01); // route sign
  b.box(Wd + 0.04, 0.24, 0.16, BUMPER, 0, 0.56, L / 2);
  b.box(Wd + 0.04, 0.24, 0.16, BUMPER, 0, 0.56, -L / 2);
  plates(b, Wd, L, 0.56);
  const line = new THREE.Mesh(boxGeo(0.9, 0.18, 0.04), signMat); line.position.set(-0.25, 2.25, L / 2 + 0.04); g.add(line);
  for (const s of [-1, 1]) {
    const h = new THREE.Mesh(boxGeo(0.36, 0.16, 0.05), headMat); h.position.set(s * 0.72, 0.82, L / 2 + 0.01); g.add(h);
    const t = new THREE.Mesh(boxGeo(0.22, 0.4, 0.05), tailMat); t.position.set(s * 0.8, 0.95, -L / 2 - 0.01); g.add(t);
  }
  driver(b, -0.5, 1.75, 2.6, r);
}

// kind: 'sedan' | 'hatch' | 'suv' | 'taxi' | 'van' | 'bus' | 'police' (never by chance); if not given, it is drawn at random
export function makeVehicle(r, kind) {
  if (!kind) {
    const k = r();
    kind = k < 0.32 ? 'sedan' : k < 0.5 ? 'hatch' : k < 0.64 ? 'suv' : k < 0.78 ? 'taxi' : k < 0.91 ? 'van' : 'bus';
  }
  const b = new Baker();
  const g = new THREE.Group();
  if (kind === 'police') car(b, g, 0x14171d, r, 'police');
  else if (kind === 'taxi') car(b, g, 0xf2c14e, r, 'taxi');
  else if (kind === 'van') van(b, g, pick([0xf4f1e8, 0xf4f1e8, 0xdfe3e6, 0x30638e, 0x81b29a], r), r);
  else if (kind === 'bus') bus(b, g, pick([0xd1495b, 0x2a9d8f, 0x30638e], r), r);
  else car(b, g, pick(U.cars, r), r, kind);
  const body = b.mesh(carMat(), true);
  g.add(body);
  g.userData.kind = kind;
  return g;
}
