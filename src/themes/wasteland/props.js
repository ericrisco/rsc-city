// Piezas horneables del «Páramo» (se usan en la ciudad y como plantillas del mundo exterior):
// bidones, neumáticos, chatarra, coches desguazados, calaveras de res, bombas de viento,
// árboles secos, cactus, matojos, torres de vigía y contenedores.
// Todas se dibujan en un Baker a través de xf(): un marco local con posición, giro en Y y escala.
import * as THREE from 'three';
import { boxGeo, cylGeo, icoGeo, coneGeo } from '../urban/parts.js';
import { WL } from './palette.js';

const geos = new Map();
export function torusGeo(R, t, rs = 6, ts = 12) {
  const k = `t${R}:${t}:${rs}:${ts}`;
  if (!geos.has(k)) geos.set(k, new THREE.TorusGeometry(R, t, rs, ts));
  return geos.get(k);
}

// marco local: lo que se dibuja con él va girado (Y) y escalado (S) alrededor de (ox, oy, oz)
export function xf(b, ox = 0, oy = 0, oz = 0, Y = 0, S = 1) {
  const c = Math.cos(Y), s = Math.sin(Y);
  const f = {
    add(geo, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
      b.add(geo, col, ox + (x * c + z * s) * S, oy + y * S, oz + (-x * s + z * c) * S, rx, ry + Y, rz, sx * S, sy * S, sz * S);
      return f;
    },
    box(w, h, d, col, x, y, z, rx, ry, rz) { return f.add(boxGeo(w, h, d), col, x, y, z, rx, ry, rz); },
    cyl(rt, rb, h, seg, col, x, y, z, rx, ry, rz) { return f.add(cylGeo(rt, rb, h, seg), col, x, y, z, rx, ry, rz); },
  };
  return f;
}

// bidón de aceite (de pie o tumbado)
export function bakeDrum(b, x, y, z, col = WL.rust, s = 1, tipped = false, ry = 0) {
  const f = xf(b, x, y, z, ry, s);
  if (tipped) {
    f.cyl(0.32, 0.32, 0.9, 10, col, 0, 0.32, 0, 0, 0, Math.PI / 2);
    for (const k of [-0.28, 0.28]) f.cyl(0.335, 0.335, 0.05, 10, WL.ironDark, k, 0.32, 0, 0, 0, Math.PI / 2);
  } else {
    f.cyl(0.32, 0.32, 0.9, 10, col, 0, 0.45, 0);
    for (const k of [0.3, 0.6]) f.cyl(0.335, 0.335, 0.05, 10, WL.ironDark, 0, k, 0);
    f.cyl(0.3, 0.3, 0.02, 10, WL.ironDark, 0, 0.905, 0);
  }
}

// neumático (tumbado por defecto; rx = π/2 lo pone de canto)
export function bakeTyre(b, x, y, z, s = 1, rx = Math.PI / 2, ry = 0) {
  b.add(torusGeo(0.42, 0.17, 6, 12), WL.tyre, x, y + 0.17 * s, z, rx, ry, 0, s, s, s);
}
export function bakeTyreStack(b, x, y, z, n = 3, s = 1, r = Math.random) {
  for (let i = 0; i < n; i++) bakeTyre(b, x + (r() - 0.5) * 0.12 * s, y + i * 0.3 * s, z + (r() - 0.5) * 0.12 * s, s);
}

// coche desguazado: carrocería oxidada, sin ruedas o con una, cristales rotos; a veces boca abajo
export function bakeWreck(b, r, x, y, z, ry = 0, s = 1, col = null) {
  const color = col ?? [WL.rust, WL.rustDark, 0x7a5a3a, 0x5a5e58, 0x8a3a22][Math.floor(r() * 5)];
  const flip = r() < 0.2;
  const f = xf(b, x, y, z, ry, s);
  const rz = flip ? Math.PI : (r() - 0.5) * 0.12;
  const yb = flip ? 0.95 : 0.42;
  f.box(1.7, 0.5, 3.7, color, 0, yb, 0, (r() - 0.5) * 0.08, 0, rz);
  const yc = flip ? 0.45 : 0.9;
  f.box(1.45, 0.45, 1.7, color, 0, yc, -0.25, 0, 0, rz);
  f.box(1.3, 0.36, 1.5, WL.glassDark, 0, yc + (flip ? -0.02 : 0.02), -0.25, 0, 0, rz);
  if (!flip) {
    f.box(1.2, 0.08, 1.0, WL.rustDark, 0, 0.72, 1.3, -0.25); // capó abierto/hundido
    if (r() < 0.6) f.add(torusGeo(0.34, 0.14, 6, 10), WL.tyre, 0.8, 0.34, 1.15, 0, 0, Math.PI / 2);
    if (r() < 0.5) f.add(torusGeo(0.34, 0.14, 6, 10), WL.tyre, -0.8, 0.34, -1.2, 0, 0, Math.PI / 2);
  } else {
    for (const [wx, wz] of [[0.8, 1.15], [-0.8, 1.15], [0.8, -1.2]]) f.add(torusGeo(0.34, 0.14, 6, 10), WL.tyre, wx, 1.4, wz, 0, 0, Math.PI / 2);
  }
  // arena que se le ha metido por un lado
  f.add(icoGeo(1, 0), WL.sandDark, 0.9, 0.05, 0.2, 0, 0.4, 0, 0.9, 0.35, 1.6);
}

// montón de chatarra: duna de arena con planchas, vigas, neumáticos y bidones
export function bakeScrapPile(b, r, x, y, z, s = 1) {
  const f = xf(b, x, y, z, r() * 6, s);
  f.add(coneGeo(2.2, 1.3, 7), WL.sandDark, 0, 0.5, 0);
  for (let i = 0; i < 7; i++) {
    const a = r() * 6.28, d = 0.4 + r() * 1.2;
    const col = [WL.rust, WL.iron, WL.rustDark, WL.galv, WL.rustLight][Math.floor(r() * 5)];
    f.box(0.9 + r() * 1.2, 0.06, 0.6 + r() * 0.7, col, Math.cos(a) * d, 0.5 + r() * 0.7, Math.sin(a) * d, (r() - 0.5) * 1.6, r() * 3, (r() - 0.5) * 1.6);
  }
  for (let i = 0; i < 2; i++) f.box(0.12, 0.12, 2.4, WL.ironDark, (r() - 0.5) * 1.2, 0.9, (r() - 0.5) * 1.2, 0.5 + r() * 0.4, r() * 3, 0);
  f.add(torusGeo(0.42, 0.17, 6, 12), WL.tyre, 1.2, 0.5, 0.4, 1.0, 0.4, 0);
  if (r() < 0.6) f.cyl(0.32, 0.32, 0.9, 10, WL.rust, -1.4, 0.32, -0.6, 0, 0.7, Math.PI / 2);
}

// calavera de una res grande con cuernos (huesos limpios, nada de sangre)
export function bakeSkull(b, x, y, z, ry = 0, s = 1) {
  const f = xf(b, x, y, z, ry, s);
  f.add(icoGeo(0.34, 1), WL.bone, 0, 0.3, 0, 0, 0, 0, 1, 0.85, 1.05);
  f.box(0.34, 0.24, 0.6, WL.bone, 0, 0.2, 0.38, 0.2); // hocico
  for (const sd of [-1, 1]) {
    f.box(0.1, 0.1, 0.1, WL.glassDark, sd * 0.14, 0.34, 0.25); // cuencas
    f.box(0.5, 0.1, 0.1, WL.boneDark, sd * 0.45, 0.42, -0.05, 0, 0, sd * 0.25); // cuernos
    f.box(0.32, 0.08, 0.08, WL.boneDark, sd * 0.78, 0.6, -0.05, 0, 0, sd * 1.1);
  }
}
// costillar medio enterrado
export function bakeRibs(b, x, y, z, ry = 0, s = 1) {
  const f = xf(b, x, y, z, ry, s);
  f.box(0.12, 0.12, 2.4, WL.boneDark, 0, 0.12, 0);
  for (let i = 0; i < 6; i++) for (const sd of [-1, 1]) f.box(0.07, 0.9 - Math.abs(i - 2.5) * 0.08, 0.07, WL.bone, sd * 0.32, 0.42, -0.95 + i * 0.38, 0, 0, sd * -0.45);
}

// bomba de viento (molino de agua): torre de celosía y depósito; la rueda va aparte (windRotorGeo)
export const WINDPUMP_HUB = 7.4;
export function bakeWindPump(b, x, y, z, ry = 0, s = 1) {
  const f = xf(b, x, y, z, ry, s);
  const H = WINDPUMP_HUB;
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.box(0.12, H, 0.12, WL.iron, sx * 0.55, H / 2, sz * 0.55, sz * 0.07, 0, -sx * 0.07);
  for (let k = 1; k < 5; k++) {
    const w = 1.1 - k * 0.15, yy = k * H / 5;
    f.box(w * 2, 0.06, 0.06, WL.ironDark, 0, yy, w); f.box(w * 2, 0.06, 0.06, WL.ironDark, 0, yy, -w);
    f.box(0.06, 0.06, w * 2, WL.ironDark, w, yy, 0); f.box(0.06, 0.06, w * 2, WL.ironDark, -w, yy, 0);
  }
  f.box(0.3, 0.3, 0.9, WL.ironDark, 0, H, -0.2);
  f.box(0.05, 0.9, 1.4, WL.rust, 0, H, -1.2); // veleta
  // depósito de agua de chapa y abrevadero
  f.cyl(1.1, 1.1, 1.1, 12, WL.galv, 2.0, 0.55, 0.8);
  f.cyl(1.13, 1.13, 0.06, 12, WL.ironDark, 2.0, 1.1, 0.8);
  f.box(2.2, 0.4, 0.6, WL.iron, 1.6, 0.2, -1.2);
}
let _rotor = null;
export function windRotorGeo(Baker) {
  if (_rotor) return _rotor;
  const b = new Baker();
  b.cyl(0.14, 0.14, 0.3, 8, WL.ironDark, 0, 0, 0, Math.PI / 2);
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    b.add(boxGeo(0.32, 1.15, 0.03), k % 3 ? WL.galv : WL.rust, Math.sin(a) * 0.85, Math.cos(a) * 0.85, 0.05, 0.25, 0, -a);
  }
  b.add(torusGeo(1.35, 0.03, 4, 18), WL.ironDark, 0, 0, 0.05);
  _rotor = b.geometry();
  return _rotor;
}

// árbol seco retorcido
export function bakeDeadTree(b, r, x, y, z, s = 1) {
  const f = xf(b, x, y, z, r() * 6, s);
  const h = 2.2 + r() * 1.4;
  f.cyl(0.1, 0.2, h, 5, WL.deadwood, 0, h / 2, 0, (r() - 0.5) * 0.2, 0, (r() - 0.5) * 0.2);
  for (let i = 0; i < 4; i++) {
    const a = r() * 6.28, yy = h * (0.45 + r() * 0.5), L = 0.8 + r() * 1.1;
    const tilt = 0.7 + r() * 0.5;
    f.cyl(0.03, 0.07, L, 4, WL.deadwood, Math.cos(a) * L * 0.35, yy + L * 0.3, Math.sin(a) * L * 0.35, Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
  }
}
// cactus columnar con brazos
export function bakeCactus(b, r, x, y, z, s = 1) {
  const f = xf(b, x, y, z, r() * 6, s);
  const h = 1.8 + r() * 1.6, col = r() < 0.5 ? WL.cactus : WL.cactusDark;
  f.cyl(0.2, 0.24, h, 7, col, 0, h / 2, 0);
  f.add(icoGeo(0.2, 0), col, 0, h, 0, 0, 0, 0, 1, 0.8, 1);
  const arms = 1 + Math.floor(r() * 2);
  for (let i = 0; i < arms; i++) {
    const sd = i ? -1 : 1, yy = h * (0.35 + r() * 0.25), L = 0.5 + r() * 0.3, up = 0.5 + r() * 0.7;
    f.cyl(0.13, 0.13, L, 6, col, sd * (L / 2 + 0.15), yy, 0, 0, 0, Math.PI / 2);
    f.cyl(0.13, 0.14, up, 6, col, sd * (L + 0.12), yy + up / 2, 0);
    f.add(icoGeo(0.13, 0), col, sd * (L + 0.12), yy + up, 0);
  }
}
// matojo seco
export function bakeScrub(b, r, x, y, z, s = 1) {
  const col = r() < 0.5 ? WL.scrub : WL.scrubDark;
  b.add(icoGeo(1, 0), col, x, y + 0.3 * s, z, r(), r() * 3, r(), 0.55 * s, 0.4 * s, 0.55 * s);
}

// torre de vigía: cuatro patas de madera con aspas, plataforma, garita de chapa y escalera
export function bakeWatchtower(b, r, x, y, z, ry = 0, s = 1, H = 6) {
  const f = xf(b, x, y, z, ry, s);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.box(0.22, H + 0.4, 0.22, WL.plankDark, sx * 1.1, H / 2, sz * 1.1, sz * 0.05, 0, -sx * 0.05);
  for (let k = 1; k < 3; k++) {
    const yy = (k * H) / 3;
    for (const sd of [-1, 1]) { f.box(0.1, 0.1, 3.0, WL.plank, sd * 1.1, yy - H / 6, 0, 0.9); f.box(3.0, 0.1, 0.1, WL.plank, 0, yy - H / 6, sd * 1.1, 0, 0, 0.9); }
  }
  f.box(3.2, 0.18, 3.2, WL.plank, 0, H, 0);
  // parapeto de chapa a media altura y garita
  for (const [w, d, px, pz] of [[3.2, 0.06, 0, 1.6], [3.2, 0.06, 0, -1.6], [0.06, 3.2, 1.6, 0], [0.06, 3.2, -1.6, 0]]) f.box(w, 0.8, d, r() < 0.5 ? WL.rust : WL.galv, px, H + 0.5, pz);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.box(0.1, 1.9, 0.1, WL.plankDark, sx * 1.5, H + 1.0, sz * 1.5);
  f.box(3.6, 0.08, 3.6, WL.rust, 0, H + 2.0, 0, 0.12);
  // escalera
  f.box(0.06, H, 0.06, WL.plankDark, -0.3, H / 2, 1.55, -0.12); f.box(0.06, H, 0.06, WL.plankDark, 0.3, H / 2, 1.55, -0.12);
  for (let k = 0.4; k < H; k += 0.5) f.box(0.6, 0.05, 0.05, WL.plank, 0, k, 1.55 + (H / 2 - k) * 0.12);
  // trapo en un mástil
  f.cyl(0.03, 0.03, 2.2, 4, WL.ironDark, 1.5, H + 3.0, 1.5);
}

// contenedor macizo con costillas (para las plantillas del mundo, sin textura)
export function bakeContainer(b, x, y, z, ry, col, L = 6, H = 2.6, W = 2.44) {
  const f = xf(b, x, y, z, ry);
  f.box(W, H, L, col, 0, H / 2, 0);
  const dark = new THREE.Color(col).multiplyScalar(0.72).getHex();
  for (let k = -L / 2 + 0.4; k < L / 2; k += 0.55) for (const sd of [-1, 1]) f.box(0.05, H - 0.24, 0.16, dark, sd * (W / 2 + 0.02), H / 2, k);
  f.box(W + 0.06, 0.14, L + 0.06, dark, 0, H - 0.05, 0);
  f.box(W + 0.06, 0.14, L + 0.06, dark, 0, 0.07, 0);
  f.box(W - 0.2, H - 0.3, 0.04, dark, 0, H / 2, L / 2 + 0.02);
  f.box(0.04, H - 0.3, 0.05, WL.ironDark, 0, H / 2, L / 2 + 0.05);
}
