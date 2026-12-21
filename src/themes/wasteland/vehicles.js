// Vehículos del «Páramo», hechos con chatarra: coches musculosos oxidados con ariete y pinchos,
// areneros con jaula antivuelco, pickups cargadas de trastos y, de vez en cuando, un camión cisterna.
// Mira a +z, origen en el suelo. La carrocería es UNA malla horneada; los ejes van aparte y giran.
//   userData.tick(dist, dt) → ruedas, petardeo y humo · userData.mount → dónde va la torreta
//   userData.kind → 'muscle' | 'buggy' | 'pickup' | 'tanker' · userData.size → [ancho, largo]
import * as THREE from 'three';
import { pick, neon } from '../../kit.js';
import { Baker, bakedMat, cylGeo, boxGeo, icoGeo, coneGeo } from '../urban/parts.js';
import { torusGeo } from './props.js';
import { glowTex } from './textures.js';
import { WL } from './palette.js';

const TYRE = 0x1e1c1a, RIM = 0x6a655e, HUB = 0x3a3632, CHROME = 0xb9b4aa, TRIM = 0x26221f, GLASS = 0x22201e;
const bodyMat = () => bakedMat({ roughness: 0.72, metalness: 0.18 });
const headMat = new THREE.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffd48a, emissiveIntensity: 1.5, roughness: 0.3 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0x8a1c10, emissive: 0xff3a1a, emissiveIntensity: 1.1, roughness: 0.4 });
const spikeCone = () => coneGeo(0.05, 0.32, 5);

// eje con dos ruedas de tacos (una sola malla) — se cachea por medidas
const axleCache = new Map();
function axleGeo(rad, w, track) {
  const k = `${rad}:${w}:${track}`;
  if (axleCache.has(k)) return axleCache.get(k);
  const b = new Baker();
  for (const s of [-1, 1]) {
    const x = s * track / 2;
    b.add(cylGeo(rad, rad, w, 12), TYRE, x, 0, 0, 0, 0, Math.PI / 2);
    // tacos del dibujo (se ve girar)
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.add(boxGeo(w * 0.92, 0.07, 0.12), 0x2c2926, x, Math.cos(a) * rad, Math.sin(a) * rad, a); }
    b.add(cylGeo(rad * 0.55, rad * 0.55, w + 0.02, 8), RIM, x + s * 0.005, 0, 0, 0, 0, Math.PI / 2);
    b.add(cylGeo(rad * 0.2, rad * 0.2, w + 0.06, 6), HUB, x + s * 0.01, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) b.add(boxGeo(0.03, rad * 0.9, 0.08), HUB, x + s * (w / 2 + 0.015), 0, 0, (i / 4) * Math.PI);
  }
  const g = b.geometry();
  axleCache.set(k, g);
  return g;
}
function axle(g, rad, w, track, z) {
  const m = new THREE.Mesh(axleGeo(rad, w, track), bodyMat());
  m.position.set(0, rad, z);
  m.castShadow = true;
  g.add(m);
  return { m, rad };
}
function lamps(g, W, L, y, { broken = false, wide = 0.26, zf = L / 2 + 0.02, zr = -L / 2 - 0.02, round = true } = {}) {
  for (const s of [-1, 1]) {
    if (!(broken && s > 0)) {
      const h = new THREE.Mesh(round ? new THREE.CylinderGeometry(0.11, 0.11, 0.06, 10).rotateX(Math.PI / 2) : boxGeo(wide, 0.12, 0.05), headMat);
      h.position.set(s * (W / 2 - 0.25), y, zf);
      g.add(h);
    }
    const t = new THREE.Mesh(boxGeo(0.22, 0.1, 0.05), tailMat);
    t.position.set(s * (W / 2 - 0.22), y + 0.02, zr);
    g.add(t);
  }
}
function driver(b, x, y, z, r) {
  const skin = pick([0xe0b090, 0xc68c64, 0x8d5a3b, 0xf0c8a8, 0x6a4430], r);
  b.add(icoGeo(0.13, 1), skin, x, y, z);
  b.add(icoGeo(0.14, 0), pick([0x2b1d14, 0x1a1a1a, 0xc28e4f, 0x6b6b6b, 0x8a3a22], r), x, y + 0.07, z - 0.03, 0, 0, 0, 1, 0.6, 1);
  b.box(0.28, 0.07, 0.06, 0x1a1816, x, y + 0.03, z + 0.11); // gafas de soldar
  b.box(0.3, 0.1, 0.24, pick(WL.rags, r), x, y - 0.12, z); // pañuelo al cuello
  b.box(0.38, 0.3, 0.24, pick([0x4a3a2a, 0x5a4a3a, 0x3a3a36, 0x6a5a40], r), x, y - 0.3, z); // chaqueta
}
// manchas de imprimación y óxido sobre un panel
function patches(b, r, W, y0, L, n = 5) {
  for (let i = 0; i < n; i++) {
    const sd = r() < 0.5 ? -1 : 1;
    b.box(0.015, 0.15 + r() * 0.25, 0.3 + r() * 0.6, pick([WL.rust, WL.rustDark, 0x8a8a80, 0x5a5a52], r), sd * (W / 2 + 0.006), y0 + (r() - 0.5) * 0.2, (r() - 0.5) * (L - 0.8));
  }
}
function spikesFront(b, W, y, z, n = 5) {
  for (let i = 0; i < n; i++) b.add(spikeCone(), CHROME, -W / 2 + 0.2 + (i * (W - 0.4)) / (n - 1), y, z + 0.14, Math.PI / 2);
}

// ---------- coche musculoso: capó largo, compresor que asoma, escapes laterales, ariete ----------
function muscle(b, g, r) {
  const color = pick(WL.cars, r);
  const W = 1.78, L = 4.0, base = 0.62, bodyH = 0.42;
  const yTop = base + bodyH / 2;
  b.box(W, bodyH, L, color, 0, base, 0);
  b.box(W - 0.06, 0.1, 1.5, color, 0, yTop + 0.03, L / 2 - 0.78, 0.04); // capó
  b.box(W - 0.06, 0.08, 0.8, color, 0, yTop + 0.02, -L / 2 + 0.42, -0.04);
  // pasos de rueda ensanchados (detrás más gordos)
  for (const s of [-1, 1]) { b.box(0.18, 0.28, 1.0, color, s * (W / 2 + 0.05), base + 0.12, -1.25); b.box(0.12, 0.24, 0.9, color, s * (W / 2 + 0.03), base + 0.1, 1.25); }
  patches(b, r, W, base, L);
  // habitáculo bajo y estrecho
  const cabZ = -0.45, cabL = 1.5, cabH = 0.42;
  b.box(W - 0.24, cabH, cabL, GLASS, 0, yTop + cabH / 2, cabZ);
  b.box(W - 0.26, 0.07, cabL - 0.3, color, 0, yTop + cabH + 0.02, cabZ - 0.05);
  b.box(W - 0.26, cabH + 0.14, 0.05, GLASS, 0, yTop + cabH / 2, cabZ + cabL / 2 + 0.12, -0.7);
  b.box(W - 0.26, cabH + 0.1, 0.05, GLASS, 0, yTop + cabH / 2, cabZ - cabL / 2 - 0.1, 0.75);
  for (const s of [-1, 1]) b.box(0.06, cabH + 0.1, 0.08, color, s * (W / 2 - 0.13), yTop + cabH / 2, cabZ + cabL / 2 + 0.1, -0.7);
  // rejilla de protección soldada sobre el parabrisas
  for (let i = -2; i <= 2; i++) b.box(0.03, 0.03, 0.62, TRIM, i * 0.3, yTop + cabH / 2 + 0.05, cabZ + cabL / 2 + 0.18, -0.7);
  // compresor con toma de aire
  b.box(0.6, 0.22, 0.7, CHROME, 0, yTop + 0.18, 0.95);
  b.box(0.5, 0.3, 0.32, 0x2a2724, 0, yTop + 0.44, 0.95);
  for (const s of [-1, 1]) b.box(0.18, 0.06, 0.26, CHROME, s * 0.14, yTop + 0.62, 0.95);
  // escapes laterales
  for (const s of [-1, 1]) {
    b.add(cylGeo(0.06, 0.06, 1.6, 6), CHROME, s * (W / 2 + 0.12), base - 0.12, 0.15, Math.PI / 2);
    for (let k = 0; k < 3; k++) b.add(cylGeo(0.05, 0.05, 0.12, 6), CHROME, s * (W / 2 + 0.04), base - 0.1, 0.9 - k * 0.25, 0, 0, Math.PI / 2);
  }
  // ariete de vigas delante, con pinchos
  b.box(W + 0.1, 0.16, 0.18, WL.ironDark, 0, base - 0.12, L / 2 + 0.12);
  for (let i = -2; i <= 2; i++) b.box(0.08, 0.5, 0.08, WL.ironDark, i * 0.38, base + 0.0, L / 2 + 0.3, -0.6);
  b.box(W, 0.08, 0.08, WL.iron, 0, base + 0.18, L / 2 + 0.42);
  spikesFront(b, W, base + 0.18, L / 2 + 0.42, 6);
  b.box(W - 0.6, 0.14, 0.04, TRIM, 0, base + 0.05, L / 2 + 0.01);
  // rueda de repuesto en el maletero y bidón atado
  b.add(torusGeo(0.3, 0.12, 6, 12), TYRE, 0, yTop + 0.12, -L / 2 + 0.45, Math.PI / 2);
  b.box(W + 0.06, 0.16, 0.16, WL.ironDark, 0, base - 0.12, -L / 2 - 0.06);
  driver(b, -0.36, yTop + 0.3, cabZ + 0.2, r);
  lamps(g, W, L, base + 0.04, { broken: r() < 0.25 });
  return { W, L, axles: [[0.36, 0.3, W - 0.12, 1.25], [0.42, 0.42, W + 0.02, -1.25]], mount: [0, yTop + cabH + 0.06, cabZ - 0.05], pipes: [[-(W / 2 + 0.12), base - 0.12, -0.65], [W / 2 + 0.12, base - 0.12, -0.65]] };
}

// ---------- arenero con jaula: chasis tubular, motor al aire detrás, ruedas traseras enormes ----------
function buggy(b, g, r) {
  const color = pick([WL.orange, WL.rust, 0xb8862e, 0x5d6b3a, 0x8a8a80, 0x34506e], r);
  const W = 1.7, L = 3.4, base = 0.58;
  const tube = (x, y, z, len, rx, rz, c = WL.ironDark) => b.add(cylGeo(0.045, 0.045, len, 5), c, x, y, z, rx, 0, rz);
  // bandeja inferior y morro
  b.box(1.1, 0.12, 2.9, WL.ironDark, 0, base - 0.12, 0);
  b.box(1.0, 0.34, 1.0, color, 0, base + 0.08, 1.15, 0.18);
  b.box(1.2, 0.06, 0.5, color, 0, base + 0.25, 1.55, 0.25);
  // asientos
  for (const s of [-1, 1]) { b.box(0.42, 0.12, 0.45, 0x2a2622, s * 0.28, base + 0.06, -0.1); b.box(0.42, 0.55, 0.1, 0x2a2622, s * 0.28, base + 0.32, -0.33, -0.15); }
  // jaula antivuelco
  const H = 1.25;
  for (const s of [-1, 1]) {
    tube(s * 0.6, base + H / 2, -0.45, H, 0, 0, color);
    tube(s * 0.6, base + H * 0.55, 0.32, H * 1.12, -0.55, 0, color);
    tube(s * 0.6, base + H, -0.05, 0.85, Math.PI / 2, 0, color);
    tube(s * 0.6, base + 0.4, -1.0, 1.15, 0.9, 0, color);
  }
  tube(0, base + H, -0.45, 1.2, 0, Math.PI / 2, color);
  tube(0, base + H, 0.36, 1.2, 0, Math.PI / 2, color);
  tube(0, base + H + 0.01, -0.05, 1.5, 0.55, Math.PI / 2 - 0.0, color);
  // motor al aire con tubos y filtro
  b.box(0.8, 0.5, 0.7, 0x4a4540, 0, base + 0.2, -1.2);
  b.box(0.6, 0.12, 0.6, CHROME, 0, base + 0.5, -1.2);
  b.add(cylGeo(0.14, 0.14, 0.22, 8), 0x2a2622, 0.2, base + 0.66, -1.05);
  for (const s of [-1, 1]) b.add(cylGeo(0.05, 0.06, 0.9, 6), CHROME, s * 0.3, base + 0.45, -1.7, 0.9);
  // guardabarros traseros de chapa
  for (const s of [-1, 1]) b.box(0.4, 0.06, 1.1, WL.rust, s * (W / 2 - 0.05), base + 0.48, -1.1, 0, 0, s * 0.15);
  b.box(W + 0.1, 0.12, 0.12, WL.ironDark, 0, base - 0.05, L / 2 - 0.05);
  spikesFront(b, W, base - 0.05, L / 2 - 0.05, 4);
  driver(b, -0.28, base + 0.6, -0.12, r);
  if (r() < 0.6) driver(b, 0.28, base + 0.6, -0.12, r);
  // bandera de trapo en un mástil flexible
  b.add(cylGeo(0.015, 0.015, 1.4, 4), WL.ironDark, -0.6, base + H + 0.6, -0.45);
  b.box(0.02, 0.3, 0.5, pick(WL.rags, r), -0.6, base + H + 1.15, -0.72);
  lamps(g, 1.1, L, base + 0.2, { zf: 1.62, zr: -1.56 });
  // dos focos en la jaula
  for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 8).rotateX(Math.PI / 2), headMat); h.position.set(s * 0.3, base + H + 0.1, 0.42); g.add(h); }
  return { W, L, axles: [[0.38, 0.28, W - 0.1, 1.15], [0.52, 0.42, W + 0.05, -1.15]], mount: [0, base + H + 0.06, -0.05], pipes: [[-0.3, base + 0.2, -2.1], [0.3, base + 0.2, -2.1]] };
}

// ---------- pickup cargada de trastos, con defensa y barra de luces ----------
function pickup(b, g, r) {
  const color = pick(WL.cars, r);
  const W = 1.86, L = 4.3, base = 0.82, bodyH = 0.5;
  const yTop = base + bodyH / 2;
  b.box(W, bodyH, L, color, 0, base, 0);
  patches(b, r, W, base, L, 6);
  // cabina
  const cabZ = 0.45, cabL = 1.45, cabH = 0.62;
  b.box(W - 0.1, cabH, cabL, color, 0, yTop + cabH / 2, cabZ);
  b.box(W - 0.12, cabH * 0.72, 0.05, GLASS, 0, yTop + cabH * 0.55, cabZ + cabL / 2 + 0.08, -0.35);
  for (const s of [-1, 1]) b.box(0.03, cabH * 0.55, cabL * 0.7, GLASS, s * (W / 2 - 0.04), yTop + cabH * 0.6, cabZ);
  b.box(W - 0.04, 0.12, 1.1, color, 0, yTop + 0.06, L / 2 - 0.55, 0.05); // capó
  // caja: laterales y portón
  for (const s of [-1, 1]) b.box(0.08, 0.38, 1.85, color, s * (W / 2 - 0.04), yTop + 0.19, -1.15);
  b.box(W, 0.38, 0.08, color, 0, yTop + 0.19, -L / 2 + 0.04);
  // trastos en la caja
  const cargo = Math.floor(r() * 3);
  b.add(cylGeo(0.28, 0.28, 0.8, 10), WL.rust, -0.45, yTop + 0.4, -1.4);
  b.add(cylGeo(0.28, 0.28, 0.8, 10), pick([WL.galv, 0x3f6a6e, WL.rustLight], r), 0.15, yTop + 0.4, -1.55);
  if (cargo > 0) b.add(torusGeo(0.36, 0.14, 6, 12), TYRE, 0.45, yTop + 0.2, -0.75, Math.PI / 2 - 0.4);
  if (cargo !== 1) b.box(1.3, 0.05, 0.9, WL.galv, 0.1, yTop + 0.75, -1.0, 0.5, 0.3, 0.2);
  // barra antivuelco con focos
  for (const s of [-1, 1]) b.add(cylGeo(0.05, 0.05, 0.75, 6), WL.ironDark, s * 0.8, yTop + 0.5, -0.38);
  b.add(cylGeo(0.05, 0.05, 1.65, 6), WL.ironDark, 0, yTop + 0.88, -0.38, 0, 0, Math.PI / 2);
  // defensa delantera de tubo y pinchos laterales
  b.box(W + 0.1, 0.12, 0.12, WL.ironDark, 0, base - 0.1, L / 2 + 0.15);
  for (const s of [-1, 0, 1]) b.box(0.08, 0.62, 0.08, WL.ironDark, s * 0.5, base + 0.12, L / 2 + 0.17);
  b.box(W - 0.2, 0.08, 0.08, WL.ironDark, 0, base + 0.42, L / 2 + 0.17);
  spikesFront(b, W, base - 0.1, L / 2 + 0.15, 5);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) b.add(spikeCone(), CHROME, s * (W / 2 + 0.12), base - 0.05, -0.6 + k * 0.5, 0, 0, -s * Math.PI / 2);
  b.box(W + 0.04, 0.16, 0.16, WL.ironDark, 0, base - 0.12, -L / 2 - 0.04);
  driver(b, -0.42, yTop + 0.42, cabZ - 0.1, r);
  lamps(g, W, L, base + 0.08, { broken: r() < 0.2, round: false, wide: 0.3 });
  for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 8).rotateX(Math.PI / 2), headMat); h.position.set(s * 0.45, yTop + 0.96, -0.32); g.add(h); }
  return { W, L, axles: [[0.44, 0.34, W - 0.06, 1.35], [0.44, 0.34, W - 0.06, -1.3]], mount: [0, yTop + cabH + 0.06, cabZ], pipes: [[0.6, base - 0.2, -2.2]] };
}

// ---------- camión cisterna: cabina blindada con planchas, cisterna oxidada, tres ejes ----------
function tanker(b, g, r) {
  const color = pick([WL.rust, 0x5d6b3a, 0x4a5a5e, 0x7a2a2a], r);
  const W = 2.2, L = 7.2, base = 0.95;
  b.box(1.0, 0.3, L - 0.2, WL.ironDark, 0, base - 0.15, 0); // chasis
  // cabina chata delante
  const cz = L / 2 - 1.0;
  b.box(W, 1.6, 1.7, color, 0, base + 0.75, cz);
  b.box(W - 0.2, 0.42, 0.05, GLASS, 0, base + 1.2, cz + 0.86);
  for (let i = -3; i <= 3; i++) b.box(0.05, 0.5, 0.05, TRIM, i * 0.28, base + 1.2, cz + 0.9); // rejilla soldada
  for (const s of [-1, 1]) {
    b.box(0.04, 0.4, 0.7, GLASS, s * (W / 2 + 0.005), base + 1.2, cz + 0.3);
    b.box(0.06, 0.9, 1.4, pick([WL.galv, WL.rust, WL.iron], r), s * (W / 2 + 0.04), base + 0.5, cz - 0.05); // planchas de blindaje
  }
  b.box(W + 0.1, 0.5, 0.25, WL.ironDark, 0, base + 0.1, L / 2 + 0.08); // parachoques ariete
  spikesFront(b, W + 0.1, base + 0.2, L / 2 + 0.12, 7);
  for (let i = -3; i <= 3; i++) b.box(0.08, 0.55, 0.06, CHROME, i * 0.22, base + 0.6, L / 2 - 0.12);
  // escapes verticales
  for (const s of [-1, 1]) b.add(cylGeo(0.08, 0.08, 1.9, 6), CHROME, s * (W / 2 - 0.12), base + 1.55, cz - 0.95);
  // cisterna
  const tz = -1.15, tl = 4.6;
  b.add(cylGeo(0.95, 0.95, tl, 14), pick([WL.galv, WL.iron, 0xb8862e], r), 0, base + 0.95, tz, Math.PI / 2);
  for (const k of [-1.8, -0.6, 0.6, 1.8]) b.add(cylGeo(0.98, 0.98, 0.1, 14), WL.ironDark, 0, base + 0.95, tz + k, Math.PI / 2);
  for (const k of [-tl / 2, tl / 2]) b.add(icoGeo(0.95, 1), WL.iron, 0, base + 0.95, tz + k, 0, 0, 0, 1, 1, 0.25);
  // chorretones de óxido y pasarela de arriba
  for (let i = 0; i < 6; i++) b.box(0.03, 0.9, 0.2, WL.rust, (r() < 0.5 ? -1 : 1) * 0.9, base + 0.85, tz + (r() - 0.5) * 3.8);
  b.box(0.5, 0.06, tl - 0.6, WL.ironDark, 0, base + 1.93, tz);
  b.box(0.5, 0.25, 0.5, WL.ironDark, 0, base + 2.0, tz + 0.6);
  b.box(W, 0.14, 0.14, WL.ironDark, 0, base - 0.1, -L / 2 + 0.05);
  driver(b, -0.5, base + 1.25, cz + 0.25, r);
  lamps(g, W, L, base + 0.35, { round: false, wide: 0.32, zf: L / 2 + 0.22 });
  return {
    W, L, axles: [[0.5, 0.42, W - 0.1, L / 2 - 1.0], [0.5, 0.42, W - 0.1, -1.7], [0.5, 0.42, W - 0.1, -2.85]],
    mount: [0, base + 1.6, cz], pipes: [], stacks: [[-(W / 2 - 0.12), base + 2.5, cz - 0.95], [W / 2 - 0.12, base + 2.5, cz - 0.95]],
  };
}

const smokeMat = () => new THREE.SpriteMaterial({ map: glowTex('smoke', [[0, 'rgba(70,62,56,.75)'], [0.5, 'rgba(90,80,70,.35)'], [1, 'rgba(90,80,70,0)']], 64), transparent: true, depthWrite: false, opacity: 0.6 });

// kind: 'muscle' | 'buggy' | 'pickup' | 'tanker'; si no se da, se sortea
export function makeVehicle(r, kind) {
  if (!kind) {
    const k = r();
    kind = k < 0.36 ? 'muscle' : k < 0.62 ? 'buggy' : k < 0.9 ? 'pickup' : 'tanker';
  }
  const b = new Baker();
  const g = new THREE.Group();
  const spec = { muscle, buggy, pickup, tanker }[kind](b, g, r);
  g.add(b.mesh(bodyMat(), true));
  const axles = spec.axles.map(([rad, w, track, z]) => axle(g, rad, w, track, z));
  const mount = new THREE.Object3D();
  mount.position.set(...spec.mount);
  g.add(mount);
  // petardeo: llamitas en los escapes que salen al acelerar
  const flames = spec.pipes.map(([x, y, z]) => {
    const f = new THREE.Mesh(coneGeo(0.09, 0.45, 6), neon(0xff9a3a, 3.2, 0.9));
    f.rotation.x = -Math.PI / 2;
    f.position.set(x, y, z - 0.2);
    f.visible = false;
    g.add(f);
    return f;
  });
  // humo de las chimeneas del camión
  const puffs = [];
  for (const [x, y, z] of spec.stacks || []) {
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(smokeMat());
      sp.position.set(x, y + i * 0.6, z - i * 0.3);
      g.add(sp);
      puffs.push({ sp, x, y, z, t: i / 3 });
    }
  }
  let pop = 0, popT = 0, speed = 0;
  g.userData.kind = kind;
  g.userData.size = [spec.W, spec.L];
  g.userData.mount = mount;
  g.userData.tick = (dist, dt = 1 / 60) => {
    for (const a of axles) a.m.rotation.x += dist / a.rad;
    const v = dist / Math.max(1e-3, dt);
    const acc = v - speed;
    speed += (v - speed) * Math.min(1, dt * 4);
    if (flames.length) {
      popT -= dt;
      if (popT <= 0 && (acc > 0.4 || v > 18) && Math.random() < dt * 3) { pop = 0.12; popT = 0.6; }
      pop -= dt;
      for (const f of flames) { f.visible = pop > 0; f.scale.setScalar(0.8 + Math.random() * 0.5); }
    }
    for (const p of puffs) {
      p.t = (p.t + dt * (0.6 + Math.min(1, v / 15) * 0.8)) % 1;
      p.sp.position.set(p.x + Math.sin(p.t * 7) * 0.1, p.y + p.t * 2.4, p.z - p.t * (0.4 + v * 0.06));
      const s = 0.4 + p.t * 1.4;
      p.sp.scale.set(s, s, 1);
      p.sp.material.opacity = 0.55 * (1 - p.t);
    }
  };
  return g;
}
