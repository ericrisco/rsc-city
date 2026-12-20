// Tráfico de la ciudad: turismos, taxis, furgonetas y autobuses.
// Cada vehículo es UNA malla (piezas horneadas con color por vértice), mira a +z y tiene el origen en el suelo.
import * as THREE from 'three';
import { pick } from '../../kit.js';
import { Baker, bakedMat, cylGeo, U } from './parts.js';

const TYRE = 0x23262c, HUB = 0xc9ced4, LIGHT = 0xfff4d6, TAIL = 0xd63b3b, BUMPER = 0x3a3f47, GLASS = U.glassCar;
const carMat = () => bakedMat({ roughness: 0.55, metalness: 0.08 });

function wheels(b, halfW, zs, rad = 0.34, w = 0.28) {
  for (const z of zs) for (const s of [-1, 1]) {
    b.add(cylGeo(rad, rad, w, 10), TYRE, s * halfW, rad, z, 0, 0, Math.PI / 2);
    b.add(cylGeo(rad * 0.5, rad * 0.5, w + 0.02, 8), HUB, s * halfW, rad, z, 0, 0, Math.PI / 2);
  }
}

function sedan(b, color, taxi) {
  const L = 3.4, Wd = 1.62;
  wheels(b, Wd / 2 - 0.1, [1.05, -1.05]);
  b.box(Wd, 0.5, L, color, 0, 0.58, 0); // carrocería
  b.box(Wd - 0.04, 0.12, L - 0.3, color, 0, 0.88, -0.05); // hombros
  b.box(Wd - 0.2, 0.46, 1.7, GLASS, 0, 1.15, -0.2); // cristales
  b.box(Wd - 0.18, 0.1, 1.5, color, 0, 1.42, -0.25); // techo
  b.box(Wd - 0.16, 0.44, 0.12, color, 0, 1.15, -1.0); // pilar trasero
  b.box(Wd + 0.02, 0.16, 0.18, BUMPER, 0, 0.42, L / 2);
  b.box(Wd + 0.02, 0.16, 0.18, BUMPER, 0, 0.42, -L / 2);
  for (const s of [-1, 1]) {
    b.box(0.32, 0.14, 0.06, LIGHT, s * 0.55, 0.66, L / 2 + 0.01);
    b.box(0.3, 0.12, 0.06, TAIL, s * 0.58, 0.68, -L / 2 - 0.01);
    b.box(0.08, 0.1, 0.16, color, s * (Wd / 2 + 0.03), 1.0, 0.62); // retrovisores
  }
  if (taxi) {
    b.box(0.62, 0.22, 0.34, 0xfdf6e3, 0, 1.58, -0.25);
    b.box(0.64, 0.06, 0.36, 0x2b2b2b, 0, 1.47, -0.25);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.box(0.02, 0.1, 0.24, i % 2 ? 0x222222 : 0xffffff, s * (Wd / 2 + 0.005), 0.72, -1.2 + i * 0.24 + 0.6);
  }
}

function van(b, color) {
  const L = 3.8, Wd = 1.7;
  wheels(b, Wd / 2 - 0.1, [1.25, -1.2], 0.36);
  b.box(Wd, 1.55, 2.6, color, 0, 1.2, -0.55); // caja
  b.box(Wd, 0.75, 1.2, color, 0, 0.78, 1.3); // morro
  b.box(Wd - 0.12, 0.55, 0.6, GLASS, 0, 1.38, 1.0); // parabrisas
  b.box(Wd - 0.06, 0.1, 0.75, color, 0, 1.7, 0.95);
  b.box(Wd + 0.02, 0.22, 0.04, pick([U.accents[0], U.accents[1], U.accents[3]], () => (color & 0xff) / 255), 0, 1.35, -0.55, 0, 0, 0); // franja
  for (const s of [-1, 1]) {
    b.box(0.03, 0.22, 2.5, 0x3d5a80, s * (Wd / 2 + 0.005), 1.35, -0.55);
    b.box(0.3, 0.14, 0.06, LIGHT, s * 0.58, 0.88, L / 2 + 0.0);
    b.box(0.2, 0.3, 0.06, TAIL, s * 0.7, 0.9, -1.86);
    b.box(0.04, 0.45, 0.5, GLASS, s * (Wd / 2 + 0.005), 1.38, 0.95);
  }
  b.box(Wd + 0.02, 0.18, 0.18, BUMPER, 0, 0.45, L / 2);
  b.box(Wd + 0.02, 0.18, 0.18, BUMPER, 0, 0.45, -1.92);
}

function bus(b, color) {
  const L = 6.2, Wd = 2.0;
  wheels(b, Wd / 2 - 0.12, [2.0, -1.9], 0.44, 0.32);
  b.box(Wd, 0.9, L, color, 0, 0.95, 0); // faldón
  b.box(Wd - 0.02, 0.85, L - 0.1, GLASS, 0, 1.82, 0); // ventanas corridas
  b.box(Wd, 0.3, L, 0xf4f1e8, 0, 2.38, 0); // techo blanco
  b.box(1.2, 0.22, 2.0, 0xdfe3e6, 0, 2.62, -1.4); // aire acondicionado
  for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) b.box(0.04, 0.85, 0.12, color, s * (Wd / 2), 1.82, i * 1.2); // montantes
  b.box(Wd - 0.3, 0.26, 0.05, 0x111111, 0, 2.15, L / 2 + 0.01); // letrero de línea
  b.box(0.6, 0.18, 0.06, 0xffb703, -0.35, 2.15, L / 2 + 0.02);
  b.box(Wd + 0.02, 0.22, 0.14, BUMPER, 0, 0.52, L / 2);
  b.box(Wd + 0.02, 0.22, 0.14, BUMPER, 0, 0.52, -L / 2);
  for (const s of [-1, 1]) {
    b.box(0.34, 0.16, 0.06, LIGHT, s * 0.7, 0.78, L / 2 + 0.01);
    b.box(0.24, 0.36, 0.06, TAIL, s * 0.78, 0.9, -L / 2 - 0.01);
  }
}

// kind: 'sedan' | 'taxi' | 'van' | 'bus'; si no se da, se sortea
export function makeVehicle(r, kind) {
  if (!kind) {
    const k = r();
    kind = k < 0.56 ? 'sedan' : k < 0.74 ? 'taxi' : k < 0.9 ? 'van' : 'bus';
  }
  const b = new Baker();
  if (kind === 'sedan') sedan(b, pick(U.cars, r), false);
  else if (kind === 'taxi') sedan(b, 0xf2c14e, true);
  else if (kind === 'van') van(b, pick([0xf4f1e8, 0xf4f1e8, 0xdfe3e6, 0x30638e, 0x81b29a], r));
  else bus(b, pick([0xd1495b, 0x2a9d8f, 0x30638e], r));
  // sombra de contacto bajo el vehículo
  const g = new THREE.Group();
  const body = b.mesh(carMat(), true);
  g.add(body);
  g.userData.kind = kind;
  return g;
}
