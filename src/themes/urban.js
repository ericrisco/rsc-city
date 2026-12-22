// Estilo «Ciudad»: una ciudad de día en una isla con playa. Asfalto con pasos de cebra, aceras,
// torres de ladrillo, hormigón y cristal, depósitos de agua en las azoteas, casas con jardín,
// coches, taxis, furgonetas y autobuses. Barcos de vela alrededor y una avioneta.
import * as THREE from 'three';
import { mat, at, pick, neon } from '../kit.js';
import { U, Baker, bakedMat, boxGeo, cylGeo, icoGeo, coneGeo, bakeTree, bakeBush, bakeBench, bakeFlowerBed, paveMat, asphaltMat, makeTree, inst } from './urban/parts.js';
import { makeVehicle } from './urban/vehicles.js';
import { createFacility } from './urban/facilities.js';
import { createSky } from './urban/sky.js';
import { windowRing } from './space.js';

const LOT = 22, ROAD = 6;

// el borde de la ciudad partido en tramos: los macizos y los que cortan una calle que sale al
// mundo (los «gates»). Cada tramo: [x, z, largo, vaAlolargoDeX]. gap = media anchura del hueco.
export function edgeRuns({ sw, sd, n, m, roadX, roadZ }, gap = 3.8) {
  const solid = [], gates = [];
  const side = (len, cuts, put) => {
    let a = -len / 2;
    for (const c of [...cuts].sort((p, q) => p - q)) {
      if (c - gap > a + 0.05) put(solid, a, c - gap);
      put(gates, Math.max(a, c - gap), c + gap);
      a = c + gap;
    }
    if (len / 2 > a + 0.05) put(solid, a, len / 2);
  };
  const xs = [], zs = [];
  for (let k = 0; k <= n; k++) xs.push(roadX(k));
  for (let k = 0; k <= m; k++) zs.push(roadZ(k));
  for (const sz of [-1, 1]) side(sw, xs, (L, a, b) => L.push([(a + b) / 2, sz * sd / 2, b - a, true]));
  for (const sx of [-1, 1]) side(sd, zs, (L, a, b) => L.push([sx * sw / 2, (a + b) / 2, b - a, false]));
  return { solid, gates };
}

// prisma triangular: con giro (-π/2, 0, π/2) en el horneador, el eje va en x y el vértice arriba.
// Escala (medio fondo / 0,866, largo, alto / 1,5); la base queda a −alto/3 del centro.
let _prism = null;
export const prismGeo = () => (_prism ||= new THREE.CylinderGeometry(1, 1, 1, 3));

function radialFade(inner = 0.55) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grd.addColorStop(0, '#fff');
  grd.addColorStop(inner, '#fff');
  grd.addColorStop(1, '#000');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function sailboat(color) {
  const b = new Baker();
  b.box(1.4, 0.5, 4, 0xf7f4ee, 0, 0.25, 0);
  b.box(1.2, 0.12, 3.6, U.wood, 0, 0.55, 0);
  b.add(coneGeo(0.7, 1.2, 4), 0xf7f4ee, 0, 0.25, 2.4, Math.PI / 2, Math.PI / 4, 0, 1, 1, 0.5);
  b.cyl(0.06, 0.06, 5, 5, U.dark, 0, 3, 0.3);
  b.add(coneGeo(1.6, 4.2, 3), color, 0, 3, -0.4, 0, 0, 0, 0.05, 1, 1);
  b.add(coneGeo(1.0, 3.4, 3), 0xf7f4ee, 0, 2.7, 1.2, 0, 0, 0, 0.05, 1, 1);
  const g = new THREE.Group();
  g.add(b.mesh());
  return g;
}

function plane() {
  const b = new Baker();
  b.cyl(0.45, 0.35, 4.2, 8, 0xf7f4ee, 0, 0, 0, Math.PI / 2);
  b.add(coneGeo(0.45, 0.8, 8), 0xe76f51, 0, 0, 2.5, Math.PI / 2);
  b.box(6.4, 0.1, 1.1, 0xf7f4ee, 0, 0.15, 0.4);
  b.box(6.4, 0.06, 0.3, 0xe76f51, 0, 0.21, 0.6);
  b.box(2.2, 0.08, 0.7, 0xf7f4ee, 0, 0.1, -1.9);
  b.box(0.08, 1.0, 0.8, 0xe76f51, 0, 0.55, -1.9);
  b.box(0.8, 0.35, 0.8, U.glassCar, 0, 0.45, 0.9);
  const g = new THREE.Group();
  g.add(b.mesh(undefined, false));
  return g;
}

export default {
  id: 'urban',
  name: 'Ciudad',
  icon: 'city',
  css: 'linear-gradient(180deg, #7dbbe8 0%, #b9dcf3 45%, #e8f3fa 100%)',
  lights: { hemi: [0xe6f3ff, 0x7c8c5a, 1.35], rim: [0xffffff, 0.35], sun: [0xfff1d8, 3.1], exposure: 1.0 },
  bloom: [0.28, 0.4, 1.1], // umbral alto: la pintura blanca al sol no se quema; las farolas sí brillan
  fog: null,
  backdrop: createSky,
  vehicleY: 0.08,
  hover: false,
  vehicleSpeed: 8,
  accents: U.accents,

  ground(ctx) {
    const { group, sw, sd, r, animated } = ctx;
    // isla: césped arriba, tierra en capas por los lados
    const top = new THREE.Mesh(new THREE.BoxGeometry(sw, 1.2, sd), [
      mat(U.earth), mat(U.earth), mat(U.grass), mat(U.earthDeep), mat(U.earth), mat(U.earth),
    ]);
    top.position.y = -0.6;
    top.receiveShadow = true;
    group.add(top);
    group.add(at(new THREE.Mesh(boxGeo(sw - 0.6, 1.6, sd - 0.6), mat(U.earthDeep)), 0, -2.0, 0));
    // bordillo de piedra alrededor de la isla, con los tramos de las salidas aparte: en el modo
    // juego se esconden (exitGate) y las calles salen al mundo sin escalón
    const kerb = edgeRuns(ctx, 3.8);
    const stone = mat(U.stone);
    for (const [k, list] of [['solid', kerb.solid], ['gate', kerb.gates]]) {
      if (!list.length) continue;
      const mesh = inst(boxGeo(1, 0.35, 1), stone, list.map(([x, z, len, alongX]) => [x, 0, z, 0, alongX ? len + 0.3 : 0.8, 1, alongX ? 0.8 : len + 0.3]));
      if (k === 'gate') mesh.userData.exitGate = true;
      group.add(mesh);
    }
    // playa y mar
    const beach = new THREE.Mesh(boxGeo(sw + 10, 1, sd + 10), mat(U.sand));
    beach.position.y = -2.65;
    beach.receiveShadow = true;
    group.add(beach);
    group.add(at(new THREE.Mesh(boxGeo(sw + 16, 0.6, sd + 16), mat(U.sandWet)), 0, -3.0, 0));
    const R = Math.max(sw, sd) * 1.7;
    const seaMat = new THREE.MeshStandardMaterial({ color: U.sea, roughness: 0.25, metalness: 0.1, transparent: true, alphaMap: radialFade(0.6), depthWrite: false });
    const sea = new THREE.Mesh(new THREE.CircleGeometry(R, 64), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -2.85;
    sea.renderOrder = -1;
    group.add(sea);
    const shallow = new THREE.Mesh(new THREE.PlaneGeometry(sw + 30, sd + 30), new THREE.MeshStandardMaterial({ color: U.shallow, roughness: 0.2, transparent: true, opacity: 0.55, alphaMap: radialFade(0.35), depthWrite: false }));
    shallow.rotation.x = -Math.PI / 2;
    shallow.position.y = -2.8;
    group.add(shallow);
    // espuma que respira en la orilla
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(sw + 19, sd + 19), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
    foam.rotation.x = -Math.PI / 2;
    foam.position.y = -2.78;
    group.add(foam);
    animated.push((dt, t) => { const k = 1 + Math.sin(t * 0.9) * 0.012; foam.scale.set(k, k, 1); foam.material.opacity = 0.22 + Math.sin(t * 0.9) * 0.1; });
    // palmeras y sombrillas en la playa
    const b = new Baker();
    for (let i = 0; i < 26; i++) {
      const side = i % 4, t = (r() - 0.5) * 0.9;
      const x = side < 2 ? t * sw : (side === 2 ? -1 : 1) * (sw / 2 + 3);
      const z = side >= 2 ? t * sd : (side === 0 ? -1 : 1) * (sd / 2 + 3);
      if (r() < 0.55) {
        const h = 3 + r() * 2;
        b.cyl(0.12, 0.2, h, 5, U.trunk, x, -2.15 + h / 2, z, 0.12, 0, 0.1);
        for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; b.box(0.5, 0.08, 2.2, 0x5a9e55, x + Math.cos(a) * 0.9, -2.15 + h - 0.1, z + Math.sin(a) * 0.9, 0.35, -a + Math.PI / 2, 0); }
      } else {
        b.cyl(0.04, 0.04, 2, 4, U.white, x, -1.15, z);
        b.add(coneGeo(1.1, 0.45, 8), pick([0xe76f51, 0xf4f1e8, 0x2a9d8f, 0xe9c46a], r), x, -0.1, z);
        b.box(0.7, 0.06, 1.7, pick([0xf4f1e8, 0x457b9d], r), x + 0.9, -2.1, z);
      }
    }
    group.add(b.mesh());
    // barcos de vela alrededor y una avioneta
    const boats = [];
    for (let i = 0; i < 4; i++) {
      const s = sailboat(pick([0xe76f51, 0x2a9d8f, 0xe9c46a, 0x457b9d], r));
      group.add(s);
      boats.push({ s, a: r() * Math.PI * 2, rad: Math.max(sw, sd) * (0.75 + r() * 0.35), sp: (0.012 + r() * 0.01) * (i % 2 ? 1 : -1) });
    }
    const pl = plane();
    group.add(pl);
    const span = Math.max(sw, sd) * 0.9;
    animated.push((dt, t) => {
      for (const o of boats) {
        o.a += o.sp * dt;
        o.s.position.set(Math.cos(o.a) * o.rad, -2.85 + Math.sin(t * 1.3 + o.a * 5) * 0.08, Math.sin(o.a) * o.rad);
        o.s.rotation.y = -o.a + (o.sp > 0 ? Math.PI : 0);
        o.s.rotation.z = Math.sin(t * 1.1 + o.a) * 0.05;
      }
      const a = t * 0.05;
      pl.position.set(Math.cos(a) * span, 42 + Math.sin(t * 0.3) * 3, Math.sin(a) * span);
      pl.rotation.set(0, -a, 0.25);
    });
  },

  // borde de la ciudad: malecón con barandilla todo alrededor, puerto con pantalanes y barcos
  // amarrados en el lado sur (+z), un faro y un ferry que va y viene. No se puede salir.
  boundary(ctx) {
    const { group, sw, sd, r, animated } = ctx;
    const posts = [], rails = [];
    const hx = sw / 2 - 0.35, hz = sd / 2 - 0.35;
    for (let x = -hx; x <= hx + 0.01; x += 2.2) posts.push([x, 0.75, hz], [x, 0.75, -hz]);
    for (let z = -hz + 2.2; z <= hz - 2.2; z += 2.2) posts.push([hx, 0.75, z], [-hx, 0.75, z]);
    for (const y of [1.28, 0.85]) {
      rails.push([0, y, hz, 0, sw - 0.7, 1, 1], [0, y, -hz, 0, sw - 0.7, 1, 1]);
      rails.push([hx, y, 0, Math.PI / 2, sd - 0.7, 1, 1], [-hx, y, 0, Math.PI / 2, sd - 0.7, 1, 1]);
    }
    group.add(inst(boxGeo(0.1, 1.0, 0.1), mat(U.dark), posts));
    group.add(inst(boxGeo(1, 0.07, 0.07), mat(U.metalLight, { metalness: 0.5, roughness: 0.4 }), rails));
    // puerto: pantalanes de madera hacia el mar, con norays y barcos amarrados que se mecen
    const b = new Baker();
    const moored = [];
    const nP = Math.max(3, Math.round(sw / 70));
    for (let k = 0; k < nP; k++) {
      const x = (k - (nP - 1) / 2) * (sw / nP);
      const L = 22;
      b.box(3.2, 0.25, L, U.wood, x, -0.4, sd / 2 + L / 2);
      for (let z = 2; z <= L; z += 3.6) for (const s of [-1, 1]) b.cyl(0.18, 0.18, 3.2, 6, U.woodDark, x + s * 1.5, -1.9, sd / 2 + z);
      for (let z = 4; z <= L; z += 5) for (const s of [-1, 1]) {
        b.cyl(0.12, 0.15, 0.35, 6, U.dark, x + s * 1.4, -0.12, sd / 2 + z);
        if (r() < 0.75) moored.push({ x: x + s * 3.6, z: sd / 2 + z, ph: r() * 6, s: sailboat(pick([0xe76f51, 0x2a9d8f, 0xe9c46a, 0x457b9d, 0xf4f1e8], r)) });
      }
    }
    // faro en la esquina
    const lx = sw / 2 + 6, lz = sd / 2 + 6;
    b.cyl(2.6, 3.0, 1.2, 12, U.stone, lx, -2.2, lz);
    for (let i = 0; i < 5; i++) b.cyl(1.3 - i * 0.1, 1.4 - i * 0.1, 2.4, 12, i % 2 ? 0xd1495b : 0xf7f4ee, lx, -0.4 + i * 2.4, lz);
    b.cyl(1.0, 1.0, 1.2, 10, U.dark, lx, 11.8, lz);
    b.add(coneGeo(1.2, 1.2, 10), 0xd1495b, lx, 13.0, lz);
    group.add(b.mesh());
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 2.2, 26, 10, 1, true).rotateZ(Math.PI / 2).translate(13, 0, 0), new THREE.MeshBasicMaterial({ color: 0xfff2c0, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(lx, 11.8, lz);
    group.add(beam);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 8), neon(0xfff2c0, 3));
    lamp.position.set(lx, 11.8, lz);
    group.add(lamp);
    for (const o of moored) { o.s.scale.setScalar(0.9); group.add(o.s); }
    // ferry: del puerto a mar abierto y vuelta
    const ferry = new THREE.Group();
    const fb = new Baker();
    fb.box(4, 1.2, 11, 0xf7f4ee, 0, 0.6, 0); fb.box(4.1, 0.3, 11.1, 0x30638e, 0, 0.15, 0);
    fb.box(3.4, 1.6, 5, 0xf7f4ee, 0, 2.0, -0.5); fb.box(3.45, 0.5, 5.05, 0x1a1f29, 0, 2.3, -0.5);
    fb.cyl(0.4, 0.4, 1.4, 8, 0xd1495b, 0, 3.4, -2.2);
    ferry.add(fb.mesh());
    group.add(ferry);
    const fx = -sw * 0.18;
    animated.push((dt, t) => {
      for (const o of moored) o.s.position.set(o.x, -2.85 + Math.sin(t * 1.4 + o.ph) * 0.1, o.z), o.s.rotation.z = Math.sin(t * 1.1 + o.ph) * 0.06;
      beam.rotation.y = t * 0.8;
      const k = (Math.sin(t * 0.06) + 1) / 2; // 0 = en el puerto, 1 = lejos
      ferry.position.set(fx + Math.sin(t * 0.03) * 10, -2.85 + Math.sin(t * 1.2) * 0.08, sd / 2 + 32 + k * Math.max(sw, sd) * 0.45);
      ferry.rotation.y = Math.cos(t * 0.06) > 0 ? 0 : Math.PI;
    });
  },

  roads(ctx) {
    const { group, n, m, W, D, roadX, roadZ, lotX, lotZ } = ctx;
    const am = asphaltMat();
    for (let k = 0; k <= n; k++) group.add(at(new THREE.Mesh(boxGeo(ROAD, 0.1, D + ROAD), am), roadX(k), 0.05, 0));
    for (let k = 0; k <= m; k++) group.add(at(new THREE.Mesh(boxGeo(W + ROAD, 0.1, ROAD), am), 0, 0.051, roadZ(k)));
    group.traverse((o) => { if (o.isMesh && o.material === am) o.receiveShadow = true; });
    const white = mat(U.line), yellow = mat(U.yellow);
    const dashes = [], edges = [], zebra = [];
    for (let k = 0; k <= n; k++) for (let j = 0; j < m; j++) {
      for (let s = -LOT / 2 + 3.4; s <= LOT / 2 - 3.4; s += 2.6) dashes.push([roadX(k), 0.112, lotZ(j) + s, 0]);
      for (const sd of [-1, 1]) edges.push([roadX(k) + sd * (ROAD / 2 - 0.35), 0.111, lotZ(j), 0, 1, 1, LOT - 5]);
    }
    for (let k = 0; k <= m; k++) for (let i = 0; i < n; i++) {
      for (let s = -LOT / 2 + 3.4; s <= LOT / 2 - 3.4; s += 2.6) dashes.push([lotX(i) + s, 0.112, roadZ(k), Math.PI / 2]);
      for (const sd of [-1, 1]) edges.push([lotX(i), 0.111, roadZ(k) + sd * (ROAD / 2 - 0.35), Math.PI / 2, 1, 1, LOT - 5]);
    }
    // pasos de cebra a la salida de cada cruce
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a), z = roadZ(b);
      for (const [dx, dz, vert] of [[0, -ROAD / 2 - 1.3, true], [0, ROAD / 2 + 1.3, true], [-ROAD / 2 - 1.3, 0, false], [ROAD / 2 + 1.3, 0, false]]) {
        if (Math.abs(x + dx) > W / 2 + ROAD / 2 - 1 || Math.abs(z + dz) > D / 2 + ROAD / 2 - 1) continue;
        for (let s = -2; s <= 2; s++) zebra.push(vert ? [x + s * 1.05, 0.113, z + dz, 0] : [x + dx, 0.113, z + s * 1.05, Math.PI / 2]);
      }
    }
    group.add(inst(boxGeo(0.16, 0.02, 1.3), yellow, dashes));
    group.add(inst(boxGeo(0.12, 0.02, 1), white, edges));
    group.add(inst(boxGeo(0.6, 0.02, 2.2), white, zebra));
    // alcantarillas en los cruces
    const manholes = [];
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) manholes.push([roadX(a) + 1.2, 0.108, roadZ(b) - 1.1]);
    group.add(inst(cylGeo(0.45, 0.45, 0.02, 10), mat(0x3d424b), manholes));
  },

  lot(ctx, x, z, residential) {
    const g = ctx.group;
    g.add(at(new THREE.Mesh(boxGeo(LOT + 0.02, 0.22, LOT + 0.02), mat(U.kerb)), x, 0.11, z));
    const walk = new THREE.Mesh(boxGeo(LOT - 0.3, 0.26, LOT - 0.3), paveMat(U.walk, 6));
    walk.position.set(x, 0.13, z);
    walk.receiveShadow = true;
    g.add(walk);
    const inner = new THREE.Mesh(boxGeo(LOT - 3.4, 0.265, LOT - 3.4), mat(residential ? U.lawn : U.grassDeep));
    inner.position.set(x, 0.1325, z);
    inner.receiveShadow = true;
    g.add(inner);
    // alcorques con árboles en la acera
    const b = new Baker();
    const r = ctx.r;
    for (const s of [-1, 1]) for (const k of [-1, 1]) {
      if (r() < 0.35) continue;
      const tx = x + k * (LOT / 2 - 3.2), tz = z + s * (LOT / 2 - 0.85);
      b.box(1.0, 0.04, 1.0, 0x6b4f3a, tx, 0.27, tz);
      bakeTree(b, r, tx, 0.27, tz, 0.8);
    }
    if (b.parts.length) g.add(b.mesh());
  },

  lamps(ctx) {
    const { group, n, m, W, D, roadX, roadZ, animated } = ctx;
    const lamps = [];
    // farolas horneadas en una malla; bombillas y semáforos, instanciados (una malla por color)
    const bk = new Baker();
    const bulbs = [], tl = [[], [], []];
    const _o = new THREE.Object3D();
    const rot = (x, z, lx, ly, lz) => { const c = Math.cos(Math.PI / 4), s = Math.sin(Math.PI / 4); return [x + lx * c + lz * s, ly, z - lx * s + lz * c]; };
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a) + ROAD / 2 + 0.55, z = roadZ(b) + ROAD / 2 + 0.55;
      if (x > W / 2 || z > D / 2) continue;
      const P = (lx, ly, lz) => rot(x, z, lx, 0.26 + ly, lz);
      bk.add(cylGeo(0.08, 0.12, 4.2, 6), U.dark, ...P(0, 2.1, 0));
      bk.add(cylGeo(0.2, 0.24, 0.3, 6), U.dark, ...P(0, 0.15, 0));
      bk.add(boxGeo(0.08, 0.08, 1.4), U.dark, ...P(0, 4.15, -0.65), 0, Math.PI / 4);
      bk.add(boxGeo(0.5, 0.14, 0.7), U.dark, ...P(0, 4.1, -1.35), 0, Math.PI / 4);
      bulbs.push(P(0, 4.02, -1.35));
      // semáforo en una de cada dos
      if ((a + b) % 2 === 0) {
        bk.add(boxGeo(0.36, 1.0, 0.3), 0x2e333c, ...P(0.32, 2.8, 0), 0, Math.PI / 4);
        const ph = (a * 3 + b * 5) % 10;
        for (let i = 0; i < 3; i++) tl[i].push({ p: P(0.32, 3.12 - i * 0.3, 0.16), ph });
      }
      const lamp = new THREE.Group();
      lamp.position.set(x, 0.26, z);
      lamps.push(lamp);
    }
    if (bk.parts.length) group.add(bk.mesh());
    const placeAll = (im, list, show) => {
      let k = 0;
      for (const it of list) {
        const p = it.p || it;
        if (show && !show(it)) continue;
        _o.position.set(p[0], p[1], p[2]); _o.rotation.set(0, Math.PI / 4, 0); _o.updateMatrix();
        im.setMatrixAt(k++, _o.matrix);
      }
      im.count = k;
      im.instanceMatrix.needsUpdate = true;
    };
    const bulbIm = new THREE.InstancedMesh(boxGeo(0.38, 0.04, 0.5), neon(0xffe2a8, 1.4), Math.max(1, bulbs.length));
    placeAll(bulbIm, bulbs);
    bulbIm.computeBoundingSphere();
    group.add(bulbIm);
    const ims = [0xff4d4d, 0xffc23d, 0x4dff88].map((c, i) => {
      const im = new THREE.InstancedMesh(new THREE.CircleGeometry(0.1, 10), neon(c, 2.2), Math.max(1, tl[i].length));
      im.frustumCulled = false;
      group.add(im);
      return im;
    });
    let last = -1;
    const sync = (t) => {
      const sec = Math.floor(t);
      if (sec === last) return;
      last = sec;
      // verde 5 s, ámbar 1 s, rojo 4 s (cada cruce con su fase)
      ims.forEach((im, i) => placeAll(im, tl[i], ({ ph }) => { const k = Math.floor((t + ph) % 10); return (i === 2 && k < 5) || (i === 1 && k === 5) || (i === 0 && k > 5); }));
    };
    sync(0);
    animated.push((dt, t) => sync(t));
    return lamps;
  },

  house(r) {
    const g = new THREE.Group();
    const b = new Baker();
    const wall = pick(U.houseWalls, r), roof = pick(U.houseRoofs, r), door = pick(U.doors, r);
    const w = 4.6, d = 4.0, h = 2.5;
    b.box(w + 0.3, 0.3, d + 0.3, U.stoneDark, 0, 0.15, 0);
    b.box(w, h, d, wall, 0, 0.3 + h / 2, 0);
    // tejado a dos aguas (cumbrera en x)
    const pitch = 0.62, half = d / 2 + 0.35, slab = half / Math.cos(pitch);
    for (const s of [-1, 1]) b.box(w + 0.5, 0.16, slab, roof, 0, 0.3 + h + Math.sin(pitch) * slab / 2, s * (half / 2), s * pitch);
    // hastiales
    const Hr = Math.tan(pitch) * d / 2;
    b.add(prismGeo(), wall, 0, 0.3 + h + Hr / 3, 0, -Math.PI / 2, 0, Math.PI / 2, d / 2 / 0.866, w, Hr / 1.5);
    b.box(0.55, 1.4, 0.55, 0x8c6f5a, w / 4, 0.3 + h + 1.1, -0.6);
    // puerta, porche y camino
    b.box(0.95, 1.75, 0.12, door, 0, 1.18, d / 2 + 0.04);
    b.box(1.6, 0.12, 0.9, roof, 0, 2.2, d / 2 + 0.45);
    b.box(1.4, 0.2, 0.8, U.stone, 0, 0.3, d / 2 + 0.4);
    b.box(1.0, 0.04, 1.6, U.path, 0, 0.28, d / 2 + 1.6);
    // valla baja y setos
    for (let i = -5; i <= 5; i++) if (Math.abs(i) > 1) b.box(0.1, 0.6, 0.1, U.white, i * 0.55, 0.5, d / 2 + 2.4);
    for (const s of [-1, 1]) b.box(2.4, 0.08, 0.06, U.white, s * 1.95, 0.72, d / 2 + 2.4);
    bakeBush(b, r, -w / 2 + 0.3, 0.2, d / 2 + 0.7, 0.8);
    bakeBush(b, r, w / 2 - 0.3, 0.2, d / 2 + 0.7, 0.7);
    if (r() < 0.6) bakeTree(b, r, w / 2 + 0.6, 0.2, -d / 2 - 0.2, 0.85);
    b.box(0.25, 0.4, 0.2, 0x30638e, 1.2, 0.95, d / 2 + 2.45);
    g.add(b.mesh());
    const winMat = new THREE.MeshStandardMaterial({ color: 0x9fc4d6, roughness: 0.2, metalness: 0.2, emissive: 0xffc56b, emissiveIntensity: 0 });
    for (const [x, z, ry] of [[-1.4, d / 2 + 0.02, 0], [1.4, d / 2 + 0.02, 0], [-1.2, -d / 2 - 0.02, Math.PI], [1.2, -d / 2 - 0.02, Math.PI], [w / 2 + 0.02, 0, Math.PI / 2], [-w / 2 - 0.02, 0, -Math.PI / 2]]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.85), winMat);
      win.position.set(x, 1.6, z);
      win.rotation.y = ry;
      g.add(win);
    }
    return { group: g, winMat, residents: new Set() };
  },

  vehicle: (r) => makeVehicle(r),
  facility: createFacility,
  tree: (r, s) => makeTree(r, s),

  decorateLot(group, lot, W, r) {
    const g = new THREE.Group();
    g.position.set(lot.x, 0.26, lot.z);
    const b = new Baker();
    const free = (LOT - 3.4) / 2;
    const pathLen = free - W / 2;
    if (pathLen > 0.2) {
      const p = new THREE.Mesh(boxGeo(2.4, 0.04, pathLen + 1.7), paveMat(U.plaza, 1));
      p.position.set(0, 0.02, W / 2 + (pathLen + 1.7) / 2);
      g.add(p);
    }
    if (pathLen >= 1.6) {
      const o = W / 2 + pathLen / 2;
      for (let i = 0; i < 9; i++) {
        const side = Math.floor(r() * 4);
        const t = (r() - 0.5) * (LOT - 5);
        const x = side < 2 ? t : (side === 2 ? -o : o);
        const z = side >= 2 ? t : (side === 0 ? -o : o);
        if (side === 1 && x > -2.4 && x < Math.max(3.7, W / 2 - 1.8) + 2.2) continue; // ni en la entrada ni tapando el cartel
        const k = r(), s = Math.min(1, pathLen / 3);
        if (k < 0.45) bakeTree(b, r, x, 0, z, 0.9 * s + 0.2);
        else if (k < 0.65) bakeBush(b, r, x, 0, z, s);
        else if (k < 0.8 && side < 2) bakeBench(b, x, 0, z, side === 0 ? 0 : Math.PI);
        else bakeFlowerBed(b, r, x, 0, z, 1.6 * s + 0.3, 0.7);
      }
      // aparcabicis junto a la entrada
      for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.35, 0.04, 4, 10, Math.PI), U.metal, -1.8 - i * 0.4, 0, W / 2 + 1.0, 0, Math.PI / 2, 0);
    }
    if (b.parts.length) g.add(b.mesh());
    group.add(g);
    return g;
  },

  // torre: tres estilos (ladrillo, hormigón, muro cortina)
  tower({ shell, W, floors, accent, r, FLOOR_H }) {
    const kind = r() < 0.4 ? 'brick' : r() < 0.6 ? 'glass' : 'concrete';
    const facade = kind === 'brick' ? pick(U.masonry, r) : kind === 'glass' ? pick(U.curtain, r) : pick(U.concrete, r);
    const trim = kind === 'brick' ? 0xefe6d6 : 0x8f969e;
    const winMat = new THREE.MeshStandardMaterial({ color: kind === 'glass' ? 0x6f9fb8 : 0x8fb6c9, roughness: 0.12, metalness: 0.45, emissive: 0xffd9a0, emissiveIntensity: 0.12 });
    const b = new Baker();
    b.box(W + 0.7, 0.3, W + 0.7, U.stoneDark, 0, 0.15, 0);
    for (let f = 0; f < floors; f++) {
      const y0 = 0.3 + f * FLOOR_H;
      b.box(W, FLOOR_H, W, facade, 0, y0 + FLOOR_H / 2, 0);
      b.box(W + 0.18, 0.14, W + 0.18, trim, 0, y0 + FLOOR_H, 0);
      if (kind === 'glass') {
        if (f > 0) for (const [sx, sz, w, d] of [[0, 1, W - 0.6, 0.06], [0, -1, W - 0.6, 0.06], [1, 0, 0.06, W - 0.6], [-1, 0, 0.06, W - 0.6]]) {
          const band = new THREE.Mesh(boxGeo(w, FLOOR_H * 0.66, d), winMat);
          band.position.set(sx * (W / 2 + 0.02), y0 + FLOOR_H * 0.52, sz * (W / 2 + 0.02));
          shell.add(band);
        }
      } else if (f > 0) {
        windowRing(shell, W, y0 + FLOOR_H * 0.52, FLOOR_H * 0.46, winMat, false);
        // alféizares
        if (kind === 'brick') for (const s of [-1, 1]) { b.box(W - 0.4, 0.08, 0.16, trim, 0, y0 + FLOOR_H * 0.27, s * (W / 2 + 0.06)); b.box(0.16, 0.08, W - 0.4, trim, s * (W / 2 + 0.06), y0 + FLOOR_H * 0.27, 0); }
      }
    }
    const shellH = floors * FLOOR_H;
    if (floors > 0) {
      // planta baja: escaparates y marquesina del color del proyecto
      for (const [sx, sz, w, d] of [[0, -1, W - 1.2, 0.06], [1, 0, 0.06, W - 1.2], [-1, 0, 0.06, W - 1.2]]) {
        const shop = new THREE.Mesh(boxGeo(w, FLOOR_H * 0.62, d), winMat);
        shop.position.set(sx * (W / 2 + 0.03), 0.3 + FLOOR_H * 0.42, sz * (W / 2 + 0.03));
        shell.add(shop);
      }
      for (const s of [-1, 1]) {
        const shop = new THREE.Mesh(boxGeo((W - 3.6) / 2, FLOOR_H * 0.62, 0.06), winMat);
        shop.position.set(s * (W / 4 + 0.9), 0.3 + FLOOR_H * 0.42, W / 2 + 0.03);
        shell.add(shop);
      }
      b.box(2.0, 2.2, 0.12, 0x2e333c, 0, 0.3 + 1.1, W / 2 + 0.05);
      b.box(3.4, 0.16, 1.6, accent, 0, 0.3 + 2.45, W / 2 + 0.75);
      b.box(3.4, 0.3, 0.06, accent, 0, 0.3 + 2.32, W / 2 + 1.55);
      for (const s of [-1, 1]) b.cyl(0.05, 0.05, 2.35, 5, U.dark, s * 1.6, 0.3 + 1.17, W / 2 + 1.5);
      if (kind !== 'glass') for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.45, shellH + 0.1, 0.45, trim, sx * (W / 2), 0.3 + shellH / 2, sz * (W / 2));
      // escalera de incendios en los de ladrillo
      if (kind === 'brick' && floors > 2) for (let f = 1; f < floors; f++) {
        const y = 0.3 + f * FLOOR_H + 0.05;
        b.box(2.4, 0.06, 0.9, U.dark, W / 2 + 0.45, y, -W / 4, 0, Math.PI / 2);
        b.box(0.04, 0.9, 2.4, U.dark, W / 2 + 0.88, y + 0.45, -W / 4);
        b.box(0.08, FLOOR_H * 1.05, 0.5, U.dark, W / 2 + 0.5, y + FLOOR_H / 2, -W / 4 + (f % 2 ? 0.7 : -0.7), f % 2 ? 0.75 : -0.75);
      }
    }
    if (b.parts.length) shell.add(b.mesh());
    return { facade, lit: [winMat] };
  },

  glass: { color: 0xbfe3f0, opacity: 0.25, emissive: 0x2d5568 },
  officeWall(len, { OFFICE_H, WALL_T, facade, glassMat }) {
    const g = new THREE.Group();
    const low = 0.9, top = 0.45;
    g.add(at(new THREE.Mesh(boxGeo(len, low, WALL_T), mat(facade)), 0, low / 2, 0));
    g.add(at(new THREE.Mesh(boxGeo(len + 0.04, 0.08, WALL_T + 0.08), mat(0xefe6d6)), 0, low, 0));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, OFFICE_H - low - top, 0.06), glassMat);
    glass.position.y = low + (OFFICE_H - low - top) / 2;
    g.add(glass);
    const nMul = Math.max(2, Math.floor(len / 1.8));
    for (let i = 1; i < nMul; i++) g.add(at(new THREE.Mesh(boxGeo(0.1, OFFICE_H - low - top, 0.14), mat(U.dark)), -len / 2 + (len / nMul) * i, glass.position.y, 0));
    g.add(at(new THREE.Mesh(boxGeo(len, top, WALL_T), mat(facade)), 0, OFFICE_H - top / 2, 0));
    return g;
  },

  // azotea: grava, pretil, máquinas, depósito de agua de madera o huerto
  roof(lid, { W, r, accent }) {
    const b = new Baker();
    b.box(W + 0.3, 0.36, W + 0.3, 0x9a9488, 0, 0.18, 0);
    const rim = 0.45, col = 0xd8d0c2;
    b.box(W + 0.3, rim, 0.2, col, 0, 0.36 + rim / 2, W / 2 + 0.05);
    b.box(W + 0.3, rim, 0.2, col, 0, 0.36 + rim / 2, -W / 2 - 0.05);
    b.box(0.2, rim, W + 0.3, col, W / 2 + 0.05, 0.36 + rim / 2, 0);
    b.box(0.2, rim, W + 0.3, col, -W / 2 - 0.05, 0.36 + rim / 2, 0);
    b.box(W + 0.4, 0.06, W + 0.4, accent, 0, 0.62 + rim - 0.27, 0);
    // casetón de escalera
    b.box(2.2, 1.6, 2.0, col, -W / 2 + 1.6, 1.16, -W / 2 + 1.5);
    b.box(0.8, 1.2, 0.06, U.dark, -W / 2 + 1.6, 0.96, -W / 2 + 2.52);
    const kind = r();
    if (kind < 0.45 && W > 6) {
      // depósito de agua de madera sobre patas
      const x = W / 4, z = -W / 4;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.12, 1.6, 0.12, U.dark, x + sx * 0.8, 1.16, z + sz * 0.8);
      b.cyl(1.15, 1.15, 1.8, 12, U.woodDark, x, 2.85, z);
      for (const y of [2.2, 2.85, 3.5]) b.cyl(1.18, 1.18, 0.07, 12, U.dark, x, y, z);
      b.add(coneGeo(1.3, 0.8, 12), U.dark, x, 4.15, z);
    } else if (kind < 0.75) {
      // huerto en la azotea
      for (let i = 0; i < 3; i++) {
        b.box(W * 0.5, 0.4, 0.9, U.woodDark, W / 6, 0.56, -W / 4 + i * 1.3);
        b.box(W * 0.48, 0.08, 0.8, 0x6b4f3a, W / 6, 0.78, -W / 4 + i * 1.3);
        for (let k = 0; k < 5; k++) b.add(icoGeo(0.22, 0), pick(U.leaf, r), W / 6 - W * 0.2 + k * W * 0.1, 0.95, -W / 4 + i * 1.3);
      }
    } else {
      // placas solares
      for (let i = 0; i < 3; i++) b.box(W * 0.45, 0.08, 1.1, 0x1e3a5f, W / 6, 0.9, -W / 4 + i * 1.4, -0.4);
    }
    // máquinas de aire
    const nAC = 1 + Math.floor(r() * 2);
    for (let i = 0; i < nAC; i++) {
      const x = W / 2 - 1.3, z = W / 2 - 1.4 - i * 1.5;
      b.box(1.1, 0.7, 1.0, 0xc3c8ce, x, 0.71, z);
      b.cyl(0.3, 0.3, 0.04, 10, U.dark, x, 1.08, z);
    }
    lid.add(b.mesh());
    return new THREE.Vector3(-W / 2 + 0.9, 1.25, W / 2 - 0.9);
  },
};
