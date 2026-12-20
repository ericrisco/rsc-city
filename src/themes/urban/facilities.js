// Lo que ocupa un solar vacío en la ciudad: parque con fuente, plaza con quiosco y banderas,
// cancha de baloncesto, aparcamiento y parque infantil. Casi todo horneado en una malla;
// solo lo que se mueve va aparte.
import * as THREE from 'three';
import { mat, neon, pick } from '../../kit.js';
import { U, Baker, bakedMat, boxGeo, cylGeo, icoGeo, coneGeo, bakeTree, bakeBush, bakeBench, bakeFlowerBed, paveMat, asphaltMat } from './parts.js';
import { makeVehicle } from './vehicles.js';

const HALF = 9.3; // medio lado útil (dentro de la acera)

const torusGeo = (() => {
  const c = new Map();
  return (R, t, rs, ts, arc = Math.PI * 2) => {
    const k = [R, t, rs, ts, arc].join(',');
    if (!c.has(k)) c.set(k, new THREE.TorusGeometry(R, t, rs, ts, arc));
    return c.get(k);
  };
})();

// farola de parque horneada (la bombilla brilla aparte)
function bakeParkLamp(b, x, z, bulbs) {
  b.cyl(0.07, 0.1, 3.0, 6, U.dark, x, 1.5, z);
  b.cyl(0.18, 0.22, 0.2, 6, U.dark, x, 0.1, z);
  b.cyl(0.26, 0.12, 0.3, 6, U.dark, x, 3.25, z);
  bulbs.push([x, 3.05, z]);
}
function bulbMesh(list) {
  const g = new THREE.Group();
  for (const [x, y, z] of list) {
    const m = new THREE.Mesh(icoGeo(0.17, 0), neon(0xffe2a8, 2.4));
    m.position.set(x, y, z);
    g.add(m);
  }
  return g;
}

export function createFacility(lot, r, idx, animated) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const kind = idx % 5;
  const b = new Baker();
  const bulbs = [];
  if (kind === 0) park(g, b, r, animated, bulbs);
  else if (kind === 1) plaza(g, b, r, animated, bulbs);
  else if (kind === 2) court(g, b, r, animated);
  else if (kind === 3) parking(g, b, r, animated, bulbs);
  else playground(g, b, r, animated);
  if (b.parts.length) g.add(b.mesh());
  if (bulbs.length) g.add(bulbMesh(bulbs));
  return g;
}

// ---------- parque con fuente ----------
function park(g, b, r, animated, bulbs) {
  // camino en anillo + 4 brazos
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.4, 5.9, 48), paveMat(U.path, 1.5));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  ring.receiveShadow = true;
  g.add(ring);
  const armMat = paveMat(U.path, 1);
  for (const [w, d, x, z] of [[1.7, HALF - 5.6, 0, (HALF + 5.6) / 2], [1.7, HALF - 5.6, 0, -(HALF + 5.6) / 2], [HALF - 5.6, 1.7, (HALF + 5.6) / 2, 0], [HALF - 5.6, 1.7, -(HALF + 5.6) / 2, 0]]) {
    const p = new THREE.Mesh(boxGeo(w, 0.05, d), armMat);
    p.position.set(x, 0.025, z);
    p.receiveShadow = true;
    g.add(p);
  }
  // fuente: pilón, platos y columna
  b.cyl(3.0, 3.1, 0.55, 20, U.stone, 0, 0.27, 0);
  b.cyl(2.75, 2.75, 0.1, 20, 0xd8d2c6, 0, 0.56, 0);
  b.cyl(0.32, 0.42, 1.5, 10, U.stone, 0, 1.1, 0);
  b.cyl(1.25, 0.55, 0.32, 14, U.stone, 0, 1.9, 0);
  b.cyl(0.18, 0.24, 0.7, 8, U.stone, 0, 2.3, 0);
  b.cyl(0.65, 0.3, 0.2, 12, U.stone, 0, 2.7, 0);
  const water = new THREE.Mesh(cylGeo(2.72, 2.72, 0.06, 24), new THREE.MeshStandardMaterial({ color: 0x7fd0e0, roughness: 0.08, metalness: 0.1, emissive: 0x1d5e6e, emissiveIntensity: 0.25, transparent: true, opacity: 0.88 }));
  water.position.y = 0.5;
  g.add(water);
  const top = new THREE.Mesh(cylGeo(1.15, 1.15, 0.05, 16), water.material);
  top.position.y = 2.03;
  g.add(top);
  const jetMat = new THREE.MeshStandardMaterial({ color: 0xe8fbff, roughness: 0.1, transparent: true, opacity: 0.7, emissive: 0x8fd8e8, emissiveIntensity: 0.3, depthWrite: false });
  const jet = new THREE.Mesh(coneGeo(0.16, 1.4, 8), jetMat);
  jet.position.y = 3.4;
  g.add(jet);
  const fallMat = jetMat.clone();
  fallMat.opacity = 0.35;
  const fallTop = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.75, 0.6, 16, 1, true), fallMat);
  fallTop.position.y = 2.45;
  const fall = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 1.4, 20, 1, true), fallMat);
  fall.position.y = 1.25;
  g.add(fallTop, fall);
  const ripples = [0, 1].map(() => {
    const m = new THREE.Mesh(torusGeo(1, 0.04, 3, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }));
    m.rotation.x = Math.PI / 2;
    m.position.y = 0.55;
    g.add(m);
    return m;
  });
  animated.push((dt, t) => {
    const k = 1 + Math.sin(t * 5.3) * 0.08 + Math.sin(t * 9.1) * 0.05;
    jet.scale.set(1, k, 1);
    jet.position.y = 2.75 + 0.7 * k;
    fall.scale.set(1 + Math.sin(t * 4) * 0.02, 1, 1 + Math.cos(t * 4) * 0.02);
    ripples.forEach((m, i) => {
      const u = ((t * 0.45 + i * 0.5) % 1);
      const s = 1.6 + u * 1.05;
      m.scale.set(s, s, 1);
      m.material.opacity = 0.45 * (1 - u);
    });
  });
  // bancos mirando a la fuente y farolas
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    bakeBench(b, Math.sin(a) * 6.6, 0, Math.cos(a) * 6.6, a + Math.PI);
    const la = a + 0.42;
    bakeParkLamp(b, Math.sin(la) * 6.5, Math.cos(la) * 6.5, bulbs);
  }
  // macizos de flores dentro del anillo
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    bakeFlowerBed(b, r, Math.sin(a) * 3.7, 0, Math.cos(a) * 3.7, 1.4, 0.7);
  }
  // árboles en las cuatro esquinas, arbustos en los bordes
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    bakeTree(b, r, sx * 7.4, 0, sz * 7.4, 1.25);
    bakeTree(b, r, sx * (7.6 - r() * 0.6), 0, sz * (3.6 + r()), 0.95);
    bakeTree(b, r, sx * (3.4 + r()), 0, sz * (7.8 - r() * 0.5), 0.9);
    bakeBush(b, r, sx * 5.6, 0, sz * 8.4, 0.9);
    bakeBush(b, r, sx * 8.4, 0, sz * 5.8, 0.8);
  }
}

// ---------- plaza con quiosco, terraza y banderas ----------
function plaza(g, b, r, animated, bulbs) {
  const floor = new THREE.Mesh(boxGeo(2 * HALF, 0.05, 2 * HALF), paveMat(0xf4efe4, 5));
  floor.position.y = 0.025;
  floor.receiveShadow = true;
  g.add(floor);
  // rosetón central
  b.cyl(4.6, 4.6, 0.06, 32, 0xcfc5b3, 0, 0.05, 0);
  b.cyl(4.0, 4.0, 0.07, 32, 0xe9e2d4, 0, 0.055, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.box(0.25, 0.075, 3.6, 0xcfc5b3, Math.sin(a) * 2.2, 0.06, Math.cos(a) * 2.2, 0, a);
  }
  // escultura: aro inclinado sobre pedestal
  b.box(1.8, 0.9, 1.8, 0xd9d2c4, 0, 0.45, 0);
  b.box(2.0, 0.12, 2.0, U.stone, 0, 0.92, 0);
  const sculpt = new THREE.Mesh(torusGeo(1.25, 0.32, 6, 18), mat(0xe76f51, { roughness: 0.5, metalness: 0.2 }));
  sculpt.position.y = 2.35;
  sculpt.castShadow = true;
  g.add(sculpt);
  animated.push((dt) => { sculpt.rotation.y += dt * 0.25; });

  // quiosco de prensa
  const kx = -5.6, kz = -5.6;
  b.box(2.6, 2.1, 2.0, 0x2f5d62, kx, 1.05, kz);
  b.box(3.0, 0.16, 2.4, 0x24484c, kx, 2.2, kz);
  b.box(2.2, 0.5, 1.8, 0x2f5d62, kx, 2.5, kz);
  b.box(2.0, 0.35, 0.05, 0xf4f1e8, kx, 2.5, kz + 0.92);
  for (let i = 0; i < 6; i++) b.box(0.46, 0.06, 0.7, i % 2 ? 0xf4f1e8 : 0xe76f51, kx - 1.15 + i * 0.46, 1.86, kz + 1.32, -0.45, 0, 0);
  for (let i = 0; i < 5; i++) b.box(0.32, 0.42, 0.04, pick([0xe9c46a, 0xe76f51, 0x457b9d, 0xf4f1e8, 0x8ab17d], r), kx - 0.9 + i * 0.45, 1.1, kz + 1.02, -0.2);
  // terraza: mesas con sombrilla
  const umbrellaCols = [0xe76f51, 0xf4f1e8, 0x2a9d8f];
  for (const [x, z, c] of [[4.2, -5.6, 0], [7.0, -3.2, 1], [4.4, -1.6, 2]]) {
    b.cyl(0.45, 0.45, 0.05, 10, U.white, x, 0.75, z);
    b.cyl(0.05, 0.05, 2.3, 5, U.dark, x, 1.15, z);
    b.add(coneGeo(1.35, 0.45, 8), umbrellaCols[c], x, 2.3, z);
    for (let a = 0; a < 3; a++) {
      const ca = a * 2.1 + 0.4;
      b.box(0.4, 0.45, 0.4, U.dark, x + Math.cos(ca) * 0.85, 0.22, z + Math.sin(ca) * 0.85);
    }
  }
  // árboles en alcorques y bancos en los bordes
  for (const [x, z] of [[-7.6, 7.6], [7.6, 7.6], [7.6, -7.8], [-7.8, 0]]) {
    b.box(1.6, 0.25, 1.6, U.stone, x, 0.12, z);
    b.box(1.3, 0.05, 1.3, 0x6b4f3a, x, 0.26, z);
    bakeTree(b, r, x, 0.25, z, 1.15);
  }
  bakeBench(b, -3.0, 0, 7.6, Math.PI);
  bakeBench(b, 3.0, 0, 7.6, Math.PI);
  bakeBench(b, 7.6, 0, 3.2, -Math.PI / 2);
  bakeFlowerBed(b, r, -7.6, 0, -2.8, 0.9, 2.2);
  bakeFlowerBed(b, r, 0, 0, 8.3, 2.2, 0.8);
  bakeParkLamp(b, -4.6, 4.6, bulbs);
  bakeParkLamp(b, 4.6, 4.6, bulbs);

  // banderas al viento
  const flagCols = [0x457b9d, 0xe9c46a, 0xe76f51];
  const flags = [];
  for (let i = 0; i < 3; i++) {
    const x = -1.8 + i * 1.8, z = -8.0;
    b.cyl(0.06, 0.08, 6.2, 6, U.white, x, 3.1, z);
    b.add(icoGeo(0.12, 0), 0xe9c46a, x, 6.25, z);
    b.cyl(0.25, 0.3, 0.2, 8, U.stone, x, 0.1, z);
    const geo = new THREE.PlaneGeometry(1.7, 1.05, 8, 3);
    geo.translate(0.85, 0, 0);
    const base = geo.attributes.position.array.slice();
    const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: flagCols[i], side: THREE.DoubleSide, roughness: 0.8, flatShading: true }));
    flag.position.set(x + 0.06, 5.55, z);
    flag.castShadow = true;
    g.add(flag);
    flags.push({ geo, base, ph: i * 1.3 });
  }
  animated.push((dt, t) => {
    for (const f of flags) {
      const p = f.geo.attributes.position.array;
      for (let v = 0; v < p.length; v += 3) {
        const x = f.base[v];
        p[v + 2] = Math.sin(x * 2.6 - t * 4.2 + f.ph) * 0.16 * x;
        p[v + 1] = f.base[v + 1] - x * 0.06;
      }
      f.geo.attributes.position.needsUpdate = true;
      f.geo.computeVertexNormals();
    }
  });
}

// ---------- cancha de baloncesto ----------
function court(g, b, r, animated) {
  const L = 15, Wd = 9;
  b.box(L + 2, 0.08, Wd + 2, 0x4e8f86, 0, 0.04, 0);
  b.box(L, 0.09, Wd, 0xc96a45, 0, 0.045, 0);
  const line = 0xf7f4ee, y = 0.1;
  b.box(L, 0.02, 0.1, line, 0, y, Wd / 2); b.box(L, 0.02, 0.1, line, 0, y, -Wd / 2);
  b.box(0.1, 0.02, Wd, line, L / 2, y, 0); b.box(0.1, 0.02, Wd, line, -L / 2, y, 0);
  b.box(0.1, 0.02, Wd, line, 0, y, 0);
  b.add(torusGeo(1.3, 0.05, 3, 28), line, 0, y, 0, Math.PI / 2);
  for (const s of [-1, 1]) {
    b.box(3.2, 0.095, 2.6, 0xb4583a, s * (L / 2 - 1.6), 0.048, 0); // zona
    b.box(0.08, 0.02, 2.6, line, s * (L / 2 - 3.2), y, 0);
    b.box(3.2, 0.02, 0.08, line, s * (L / 2 - 1.6), y, 1.3);
    b.box(3.2, 0.02, 0.08, line, s * (L / 2 - 1.6), y, -1.3);
    b.add(torusGeo(3.6, 0.05, 3, 32, Math.PI), line, s * (L / 2 - 0.4), y, 0, Math.PI / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
    // canasta
    const px = s * (L / 2 + 0.55);
    b.cyl(0.1, 0.12, 3.3, 8, U.metal, px, 1.65, 0);
    b.box(0.7, 0.1, 0.1, U.metal, s * (L / 2 + 0.2), 3.1, 0);
    b.box(0.08, 1.0, 1.6, U.white, s * (L / 2 - 0.15), 3.15, 0);
    b.box(0.09, 0.4, 0.55, 0xc96a45, s * (L / 2 - 0.16), 2.95, 0);
    b.add(torusGeo(0.27, 0.035, 4, 14), 0xe76f51, s * (L / 2 - 0.48), 2.82, 0, Math.PI / 2);
  }
  // valla: alta solo en los lados de atrás (no tapa la cancha a la cámara)
  const fx = L / 2 + 1.0, fz = Wd / 2 + 1.0;
  const posts = [];
  for (let x = -fx; x <= fx + 0.01; x += (2 * fx) / 6) posts.push([x, -fz, 3.2], [x, fz, 0.9]);
  for (let z = -fz; z <= fz + 0.01; z += (2 * fz) / 4) posts.push([-fx, z, 3.2], [fx, z, 0.9]);
  for (const [x, z, h] of posts) b.cyl(0.05, 0.05, h, 5, U.metal, x, h / 2, z);
  b.box(2 * fx, 0.06, 0.06, U.metal, 0, 3.2, -fz); b.box(0.06, 0.06, 2 * fz, U.metal, -fx, 3.2, 0);
  b.box(2 * fx, 0.06, 0.06, U.metal, 0, 0.9, fz); b.box(0.06, 0.06, 2 * fz, U.metal, fx, 0.9, 0);
  const meshMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
  for (const [w, x, z, ry] of [[2 * fx, 0, -fz, 0], [2 * fz, -fx, 0, Math.PI / 2]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.1), meshMat);
    p.position.set(x, 1.6, z);
    p.rotation.y = ry;
    g.add(p);
  }
  // gradas pequeñas
  for (let i = 0; i < 3; i++) b.box(6, 0.4, 0.7, i % 2 ? 0x457b9d : 0x5c8fb8, -1, 0.2 + i * 0.4, -fz - 0.6 - i * 0.7 + 1.4 - 1.4);
  bakeTree(b, r, -fx + 0.2, 0, fz + 2.0, 1.0);
  bakeTree(b, r, fx - 0.4, 0, -fz - 2.2, 1.1);
  bakeBush(b, r, fx + 0.6, 0, fz + 1.8, 0.9);
  // balón que bota
  const ball = new THREE.Mesh(icoGeo(0.24, 1), mat(0xe07a3f, { roughness: 0.7 }));
  ball.castShadow = true;
  g.add(ball);
  animated.push((dt, t) => {
    const u = (t * 0.25) % 1;
    const x = -3 + Math.sin(u * Math.PI * 2) * 2.5;
    ball.position.set(x, 0.34 + Math.abs(Math.sin(t * 3.6)) * 1.4, Math.cos(u * Math.PI * 2) * 1.6);
  });
}

// ---------- aparcamiento ----------
function parking(g, b, r, animated, bulbs) {
  const pad = new THREE.Mesh(boxGeo(2 * HALF, 0.06, 2 * HALF), asphaltMat());
  pad.position.y = 0.03;
  pad.receiveShadow = true;
  g.add(pad);
  const line = 0xf4f1e8;
  const stall = 2.6, nS = 6, x0 = -((nS - 1) / 2) * stall - 1.2;
  for (const row of [-1, 1]) {
    const zc = row * 5.6;
    for (let i = 0; i <= nS; i++) b.box(0.1, 0.02, 4.4, line, x0 - stall / 2 + i * stall, 0.07, zc);
    b.box(nS * stall, 0.02, 0.1, line, x0 + ((nS - 1) / 2) * stall, 0.07, zc - row * 2.2 * -1 * -1 + row * 0);
    // coches aparcados
    for (let i = 0; i < nS; i++) {
      if (r() < 0.35) continue;
      const car = makeVehicle(r, r() < 0.15 ? 'van' : 'sedan');
      car.position.set(x0 + i * stall + (r() - 0.5) * 0.2, 0.06, zc + row * 0.3);
      car.rotation.y = row < 0 ? Math.PI : 0;
      g.add(car);
    }
    // isleta con árboles al final de la fila
    b.box(2.2, 0.22, 4.4, U.kerb, 7.6, 0.11, zc);
    b.box(1.9, 0.05, 4.1, U.grass, 7.6, 0.24, zc);
    bakeTree(b, r, 7.6, 0.24, zc - 0.9, 0.95);
    bakeBush(b, r, 7.6, 0.24, zc + 1.2, 0.7);
  }
  // flechas del pasillo
  for (const x of [-4, 2]) {
    b.box(1.4, 0.02, 0.18, line, x, 0.07, 0);
    b.add(coneGeo(0.35, 0.6, 3), line, x + 0.9, 0.07, 0, 0, 0, -Math.PI / 2);
  }
  // caseta y barrera de salida
  b.box(1.4, 2.0, 1.4, 0xf4f1e8, 8.0, 1.0, -0.8 - 1.6);
  b.box(1.6, 0.15, 1.6, 0x30638e, 8.0, 2.08, -2.4);
  b.box(1.42, 0.5, 1.0, U.glass, 8.0, 1.45, -2.4);
  b.box(0.3, 1.0, 0.3, 0xf2c14e, 7.6, 0.5, -1.1);
  const arm = new THREE.Group();
  arm.position.set(7.6, 0.95, -1.1);
  const bar = new THREE.Mesh(boxGeo(0.1, 0.1, 3.6), mat(0xe76f51));
  bar.position.z = 1.8;
  arm.add(bar);
  for (let i = 0; i < 3; i++) { const w = new THREE.Mesh(boxGeo(0.11, 0.11, 0.4), mat(0xf7f4ee)); w.position.z = 0.6 + i * 1.1; arm.add(w); }
  g.add(arm);
  animated.push((dt, t) => {
    const u = (t % 14) / 14;
    arm.rotation.x = u > 0.6 && u < 0.85 ? -Math.min(1.3, Math.sin(((u - 0.6) / 0.25) * Math.PI) * 2) : 0;
  });
  // cargadores eléctricos y farolas
  for (const x of [-6, -3.4]) {
    b.box(0.45, 1.3, 0.3, 0xf4f1e8, x, 0.65, -8.6);
    b.box(0.3, 0.25, 0.05, 0x2a9d8f, x, 1.0, -8.44);
  }
  bakeParkLamp(b, -8.6, 0, bulbs);
  bakeParkLamp(b, 3.0, 0, bulbs);
}

// ---------- parque infantil ----------
function playground(g, b, r, animated) {
  b.box(13, 0.07, 11, 0xe9a27b, -0.5, 0.035, -0.5); // suelo de caucho
  b.box(4.2, 0.08, 3.6, 0x7fb3a8, 3.6, 0.04, 2.6);
  b.cyl(2.0, 2.0, 0.12, 14, U.wood, -4.2, 0.06, 3.0); // arenero
  b.cyl(1.8, 1.8, 0.13, 14, 0xf1dfb0, -4.2, 0.07, 3.0);
  b.add(coneGeo(0.35, 0.4, 6), 0xe76f51, -4.0, 0.3, 2.6);
  b.box(0.5, 0.3, 0.5, 0x457b9d, -4.8, 0.25, 3.4);
  // tobogán: torre, rampa y escalera
  const tx = -3.6, tz = -3.4;
  for (const [dx, dz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) b.box(0.16, 2.6, 0.16, 0xe9c46a, tx + dx, 1.3, tz + dz);
  b.box(1.8, 0.14, 1.8, U.wood, tx, 1.6, tz);
  b.add(coneGeo(1.45, 1.0, 4), 0xe76f51, tx, 3.1, tz, 0, Math.PI / 4);
  b.box(0.9, 0.08, 3.2, 0x2a9d8f, tx + 2.15, 0.85, tz, 0, 0, -0.5 + 0.5, 0);
  b.box(3.4, 0.08, 0.9, 0x2a9d8f, tx + 2.25, 0.85, tz, 0, 0, -0.5);
  for (const s of [-1, 1]) b.box(3.4, 0.25, 0.06, 0x2a9d8f, tx + 2.25, 0.98, tz + s * 0.45, 0, 0, -0.5);
  for (let i = 0; i < 5; i++) b.box(0.9, 0.06, 0.1, U.woodDark, tx, 0.3 + i * 0.3, tz - 1.0 - (i * 0.05));
  // columpios
  const sx = 3.2, sz = -4.0;
  for (const s of [-1, 1]) {
    b.box(0.14, 3.0, 0.14, 0x457b9d, sx + s * 2.0, 1.5, sz - 0.6, 0.2);
    b.box(0.14, 3.0, 0.14, 0x457b9d, sx + s * 2.0, 1.5, sz + 0.6, -0.2);
  }
  b.cyl(0.08, 0.08, 4.2, 6, 0x457b9d, sx, 2.9, sz, 0, 0, Math.PI / 2);
  const swings = [];
  for (const dx of [-0.9, 0.9]) {
    const piv = new THREE.Group();
    piv.position.set(sx + dx, 2.9, sz);
    for (const s of [-1, 1]) { const rope = new THREE.Mesh(boxGeo(0.03, 2.2, 0.03), mat(U.dark)); rope.position.set(s * 0.3, -1.1, 0); piv.add(rope); }
    const seat = new THREE.Mesh(boxGeo(0.75, 0.07, 0.35), mat(0xe76f51));
    seat.position.y = -2.2;
    seat.castShadow = true;
    piv.add(seat);
    g.add(piv);
    swings.push(piv);
  }
  // balancín
  b.box(0.3, 0.45, 0.3, U.dark, 3.6, 0.22, 2.6);
  const see = new THREE.Mesh(boxGeo(3.4, 0.1, 0.35), mat(0xe9c46a));
  see.position.set(3.6, 0.5, 2.6);
  see.castShadow = true;
  g.add(see);
  animated.push((dt, t) => {
    swings[0].rotation.x = Math.sin(t * 1.9) * 0.55;
    swings[1].rotation.x = Math.sin(t * 1.9 + 2.2) * 0.4;
    see.rotation.z = Math.sin(t * 1.3) * 0.22;
  });
  // bancos para los padres, árboles y valla baja
  bakeBench(b, -1.0, 0, 7.4, Math.PI);
  bakeBench(b, 7.6, 0, -0.6, -Math.PI / 2);
  for (const [x, z, s] of [[-7.8, -7.8, 1.25], [7.8, 7.8, 1.1], [-7.8, 7.6, 1.0], [7.9, -7.9, 1.0], [0.8, -8.2, 0.9]]) bakeTree(b, r, x, 0, z, s);
  for (let i = -4; i <= 4; i++) b.box(0.12, 0.7, 0.12, U.white, i * 1.6 - 0.5, 0.35, 5.6 + 0.4);
  b.box(13, 0.08, 0.08, U.white, -0.5, 0.6, 6.0);
}
