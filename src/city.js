// El puerto espacial: plataforma flotante, carriles de luz, lanzaderas,
// cápsulas habitacionales, cúpulas, plataformas de aterrizaje y anillo orbital.
import * as THREE from 'three';
import { COLORS, SPACE, mat, box, cyl, at, rng, pick, neon, neonBox, deckMat } from './kit.js';

export const LOT = 22;
export const ROAD = 6;
export const P = LOT + ROAD;
const SIDE = 3.4; // distancia del eje del carril a la pasarela por la que se camina
const HOVER = 1.9; // altura de vuelo de las lanzaderas

export function gridFor(count) {
  return Math.max(3, Math.ceil(Math.sqrt(count + 2)));
}

export function createCity(n) {
  const m = n + 1; // la última fila es el barrio de cápsulas
  const group = new THREE.Group();
  const r = rng(1234 + n);
  const lamps = [];
  const animated = []; // funciones (dt, t) de cosas que se mueven
  const W = n * P, D = m * P;
  const lotX = (i) => (i - (n - 1) / 2) * P;
  const lotZ = (j) => (j - (m - 1) / 2) * P;
  const roadX = (k) => (k - n / 2) * P;
  const roadZ = (k) => (k - m / 2) * P;

  // --- plataforma ---
  const margin = 7;
  const sw = W + margin * 2, sd = D + margin * 2;
  const top = new THREE.Mesh(new THREE.BoxGeometry(sw, 1.2, sd), [
    mat(SPACE.deckEdge), mat(SPACE.deckEdge), deckMat(SPACE.deck, sw / 7), mat(SPACE.hullDeep), mat(SPACE.deckEdge), mat(SPACE.deckEdge),
  ]);
  top.position.y = -0.6;
  top.receiveShadow = true;
  group.add(top);
  // bordes de luz alrededor de la cubierta
  const edge = (len, x, z, ry, y, col, k) => { const e = neonBox(len, 0.12, 0.12, col, k); e.position.set(x, y, z); e.rotation.y = ry; group.add(e); };
  for (const [y, col, k] of [[0.02, SPACE.cyan, 2.2], [-1.05, SPACE.orange, 1.6]]) {
    edge(sw, 0, sd / 2 + 0.02, 0, y, col, k); edge(sw, 0, -sd / 2 - 0.02, 0, y, col, k);
    edge(sd, sw / 2 + 0.02, 0, Math.PI / 2, y, col, k); edge(sd, -sw / 2 - 0.02, 0, Math.PI / 2, y, col, k);
  }

  // casco inferior escalonado con detalles
  const layers = [[sw - 1.5, 2.6, sd - 1.5, -2.5, 0x232935], [sw - 9, 3.2, sd - 9, -5.4, 0x1c212b], [sw * 0.45, 4.5, sd * 0.45, -9.2, 0x161a22]];
  for (const [w, h, d, y, c] of layers) {
    const l = box(w, h, d, c, { metalness: 0.5, roughness: 0.5 });
    l.position.y = y;
    group.add(l);
  }
  // rejillas de luz y tuberías en los costados del casco
  const l1w = sw - 1.5, l1d = sd - 1.5;
  for (let i = 0; i < 44; i++) {
    const side = i % 4;
    const t = (r() - 0.5) * 0.9;
    const along = side < 2 ? t * l1w : t * l1d;
    const x = side < 2 ? along : (side === 2 ? -1 : 1) * (l1w / 2 + 0.05);
    const z = side >= 2 ? along : (side === 0 ? -1 : 1) * (l1d / 2 + 0.05);
    const kind = r();
    let g;
    if (kind < 0.45) g = neonBox(side < 2 ? 1.6 : 0.1, 0.18, side < 2 ? 0.1 : 1.6, r() < 0.7 ? SPACE.cyan : SPACE.orange, 1.8);
    else if (kind < 0.75) g = box(side < 2 ? 2.4 : 0.6, 0.9, side < 2 ? 0.6 : 2.4, 0x3a4252, { metalness: 0.6 });
    else { g = cyl(0.22, 0.22, 3 + r() * 4, 8, 0x4b5565, { metalness: 0.7 }); g.rotation.z = side < 2 ? Math.PI / 2 : 0; g.rotation.x = side < 2 ? 0 : Math.PI / 2; }
    g.position.set(x, -2.2 - r() * 1.4, z);
    group.add(g);
  }
  // motores bajo la plataforma
  const engineGlow = [];
  for (const [ex, ez] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) {
    const e = cyl(2.2, 1.6, 2.2, 16, 0x2a303c, { metalness: 0.7 });
    e.position.set(ex * sw, -12.4, ez * sd);
    group.add(e);
    const g = new THREE.Mesh(new THREE.CircleGeometry(1.5, 24), neon(SPACE.cyan, 3));
    g.rotation.x = Math.PI / 2;
    g.position.set(ex * sw, -13.55, ez * sd);
    group.add(g);
    engineGlow.push(g);
  }
  animated.push((dt, t) => { const k = 2.6 + Math.sin(t * 7) * 0.4; for (const g of engineGlow) g.material.color.setRGB(0.22 * k, 0.88 * k, 1 * k); });

  // anillo orbital alrededor del puerto (gira despacio)
  const ringR = Math.max(sw, sd) * 0.8;
  const ring = new THREE.Group();
  ring.position.y = -3.5;
  ring.rotation.x = 0.08;
  const torus = new THREE.Mesh(new THREE.TorusGeometry(ringR, 1.1, 10, 160), mat(SPACE.hull, { metalness: 0.4, roughness: 0.4 }));
  torus.rotation.x = Math.PI / 2;
  torus.castShadow = true;
  ring.add(torus);
  const ringLight = new THREE.Mesh(new THREE.TorusGeometry(ringR - 1.15, 0.12, 6, 160), neon(SPACE.cyan, 2.4));
  ringLight.rotation.x = Math.PI / 2;
  ring.add(ringLight);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const pod = box(3.2, 1.6, 2.2, i % 4 === 0 ? SPACE.hullDark : SPACE.hull, { metalness: 0.4 });
    pod.position.set(Math.cos(a) * ringR, 0, Math.sin(a) * ringR);
    pod.rotation.y = -a;
    ring.add(pod);
    const lt = neonBox(0.12, 0.3, 1.6, i % 4 === 0 ? SPACE.orange : SPACE.cyan, 2.5);
    lt.position.set(Math.cos(a) * (ringR + 1.65), 0, Math.sin(a) * (ringR + 1.65));
    lt.rotation.y = -a;
    ring.add(lt);
  }
  group.add(ring);
  animated.push((dt) => { ring.rotation.y += dt * 0.03; });

  // --- carriles de luz ---
  const laneMat = mat(SPACE.lane, { roughness: 0.35, metalness: 0.5 });
  const laneEdges = [];
  for (let k = 0; k <= n; k++) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(ROAD, 0.1, D + ROAD), laneMat);
    g.position.set(roadX(k), 0.05, 0);
    g.receiveShadow = true;
    group.add(g);
    for (const s of [-1, 1]) laneEdges.push([roadX(k) + s * (ROAD / 2 - 0.15), 0, D + ROAD, 0]);
  }
  for (let k = 0; k <= m; k++) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(W + ROAD, 0.1, ROAD), laneMat);
    g.position.set(0, 0.051, roadZ(k));
    g.receiveShadow = true;
    group.add(g);
    for (const s of [-1, 1]) laneEdges.push([0, roadZ(k) + s * (ROAD / 2 - 0.15), W + ROAD, Math.PI / 2]);
  }
  for (const [x, z, len, ry] of laneEdges) {
    const e = neonBox(0.08, 0.03, len, SPACE.cyan, 0.9);
    e.position.set(x, 0.115, z);
    e.rotation.y = ry;
    group.add(e);
  }
  const tmp = new THREE.Object3D();
  const instanced = (geo, material, items, y) => {
    const im = new THREE.InstancedMesh(geo, material, items.length);
    items.forEach(([x, z, ry], i) => { tmp.position.set(x, y, z); tmp.rotation.set(0, ry, 0); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); });
    group.add(im);
    return im;
  };
  const dashes = [];
  for (let k = 0; k <= n; k++) for (let j = 0; j < m; j++) for (let s = -LOT / 2 + 2; s <= LOT / 2 - 2; s += 3) dashes.push([roadX(k), lotZ(j) + s, 0]);
  for (let k = 0; k <= m; k++) for (let i = 0; i < n; i++) for (let s = -LOT / 2 + 2; s <= LOT / 2 - 2; s += 3) dashes.push([lotX(i) + s, roadZ(k), Math.PI / 2]);
  instanced(new THREE.BoxGeometry(0.16, 0.02, 1.2), neon(SPACE.cyan, 1.6), dashes, 0.12);
  // cruces: chevrons de luz
  const chev = [];
  for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
    const x = roadX(a), z = roadZ(b);
    for (const [dx, dz, ry] of [[0, -ROAD / 2 - 1.2, 0], [0, ROAD / 2 + 1.2, 0], [-ROAD / 2 - 1.2, 0, Math.PI / 2], [ROAD / 2 + 1.2, 0, Math.PI / 2]]) {
      if (Math.abs(x + dx) > W / 2 + ROAD / 2 || Math.abs(z + dz) > D / 2 + ROAD / 2) continue;
      for (let s = -2; s <= 2; s++) chev.push([x + dx + (ry ? 0 : s), z + dz + (ry ? s : 0), ry]);
    }
  }
  instanced(new THREE.BoxGeometry(0.35, 0.02, 1.6), mat(0x3b4556), chev, 0.11);

  // --- módulos (solares) ---
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      group.add(at(box(LOT + 0.01, 0.22, LOT + 0.01, SPACE.deckEdge, { metalness: 0.5, roughness: 0.45 }), lotX(i), 0.11, lotZ(j)));
      const pad = new THREE.Mesh(new THREE.BoxGeometry(LOT - 1.6, 0.26, LOT - 1.6), deckMat(j === m - 1 ? 0x323a48 : SPACE.deckLight, 3));
      pad.position.set(lotX(i), 0.13, lotZ(j));
      pad.receiveShadow = true;
      group.add(pad);
    }
  }

  // balizas de luz en las esquinas
  const bulbMat = neon(SPACE.orange, 2.4);
  for (let a = 0; a <= n; a++) {
    for (let b = 0; b <= m; b++) {
      const x = roadX(a) + ROAD / 2 + 0.5, z = roadZ(b) + ROAD / 2 + 0.5;
      if (x > W / 2 || z > D / 2) continue;
      const lamp = new THREE.Group();
      lamp.add(at(cyl(0.1, 0.16, 2.6, 6, SPACE.metal, { metalness: 0.7 }), 0, 1.3, 0));
      const cap = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), (a + b) % 2 ? bulbMat : neon(SPACE.cyan, 2.4));
      cap.position.y = 2.75;
      lamp.add(cap);
      lamp.position.set(x, 0.22, z);
      group.add(lamp);
      lamps.push(lamp);
    }
  }

  // --- barrio de cápsulas (última fila) ---
  const houses = [];
  for (let i = 0; i < n; i++) {
    const cx = lotX(i), cz = lotZ(m - 1);
    for (const [dx, dz] of [[-5, -4.5], [5, -4.5], [-5, 5], [5, 5]]) {
      const h = createPod(r);
      h.group.position.set(cx + dx, 0.26, cz + dz);
      const facing = dz < 0 ? -1 : 1;
      h.group.rotation.y = facing < 0 ? Math.PI : 0;
      h.door = new THREE.Vector3(cx + dx, 0.26, cz + dz + facing * 3.2);
      h.walkZ = facing < 0 ? roadZ(m - 1) + SIDE : roadZ(m) - SIDE;
      group.add(h.group);
      houses.push(h);
    }
  }

  // --- lanzaderas por los carriles ---
  const cars = [];
  const nodes = (a, b) => new THREE.Vector3(roadX(a), HOVER, roadZ(b));
  const nCars = Math.min(30, 5 + n * 4);
  for (let c = 0; c < nCars; c++) {
    const car = createShuttle(pick(SPACE.accents, r), r);
    group.add(car);
    const a = Math.floor(r() * (n + 1)), b = Math.floor(r() * (m + 1));
    cars.push({ mesh: car, from: [a, b], pts: null, speed: 7 + r() * 5, bob: r() * 10 });
  }
  function neighbors([a, b]) {
    const out = [];
    if (a > 0) out.push([a - 1, b]);
    if (a < n) out.push([a + 1, b]);
    if (b > 0) out.push([a, b - 1]);
    if (b < m) out.push([a, b + 1]);
    return out;
  }
  const LANE = 1.4;
  function planCar(car, prevDir) {
    const opts = neighbors(car.from).filter(([a, b]) => !(car.prev && a === car.prev[0] && b === car.prev[1]));
    const next = pick(opts.length ? opts : neighbors(car.from), r);
    const A = nodes(...car.from), B = nodes(...next);
    const dir = B.clone().sub(A).normalize();
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    const start = A.clone().addScaledVector(dir, ROAD / 2).addScaledVector(right, LANE);
    const end = B.clone().addScaledVector(dir, -ROAD / 2).addScaledVector(right, LANE);
    const pts = [];
    if (prevDir && car.mesh.userData.placed) {
      const p0 = car.mesh.position.clone();
      p0.y = HOVER;
      const prevRight = new THREE.Vector3(-prevDir.z, 0, prevDir.x);
      const ctrl = A.clone().addScaledVector(prevRight, LANE).addScaledVector(right, LANE);
      if (Math.abs(prevDir.dot(dir)) > 0.9) ctrl.copy(p0.clone().add(start).multiplyScalar(0.5));
      for (let i = 1; i <= 8; i++) {
        const t = i / 8;
        pts.push(new THREE.Vector3().addScaledVector(p0, (1 - t) * (1 - t)).addScaledVector(ctrl, 2 * (1 - t) * t).addScaledVector(start, t * t));
      }
    } else {
      car.mesh.position.copy(start);
      car.mesh.userData.placed = true;
    }
    pts.push(end);
    car.pts = pts;
    car.dir = dir;
    car.prev = car.from;
    car.from = next;
  }
  for (const car of cars) planCar(car, null);

  // naves grandes que cruzan el cielo
  const flyers = [];
  for (let i = 0; i < 2; i++) {
    const ship = createFreighter(i);
    group.add(ship);
    flyers.push({ mesh: ship, t: i * 0.5, speed: 0.025 + i * 0.01, axis: i, alt: 34 + i * 12 });
  }

  let time = 0;
  function updateCars(dt) {
    time += dt;
    for (const car of cars) {
      let step = car.speed * dt;
      while (step > 0 && car.pts.length) {
        const target = car.pts[0];
        const pos = car.mesh.position;
        const d = target.clone().sub(pos);
        d.y = 0;
        const len = d.length();
        if (len <= step) { pos.x = target.x; pos.z = target.z; car.pts.shift(); step -= len; }
        else { pos.addScaledVector(d.normalize(), step); step = 0; }
        if (len > 0.001) {
          const yaw = Math.atan2(d.x, d.z);
          let dy = yaw - car.mesh.rotation.y;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          car.mesh.rotation.y += dy * Math.min(1, dt * 10);
          car.mesh.rotation.z = -dy * 0.6; // se inclina al girar
        }
      }
      car.mesh.position.y = HOVER + Math.sin(time * 2 + car.bob) * 0.12;
      if (!car.pts.length) planCar(car, car.dir);
    }
    const span = Math.max(sw, sd) * 1.6;
    for (const f of flyers) {
      f.t = (f.t + dt * f.speed) % 1;
      const s = (f.t - 0.5) * span;
      if (f.axis === 0) { f.mesh.position.set(s, f.alt, -sd * 0.15); f.mesh.rotation.y = Math.PI / 2; }
      else { f.mesh.position.set(sw * 0.2, f.alt, -s); f.mesh.rotation.y = Math.PI; }
    }
    for (const fn of animated) fn(dt, time);
  }

  // --- solares para proyectos: del centro hacia fuera ---
  const lots = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) lots.push({ i, j, x: lotX(i), z: lotZ(j) });
  const cz0 = lotZ(0) + ((m - 2) * P) / 2;
  lots.sort((a, b) => Math.hypot(a.x, a.z - cz0) - Math.hypot(b.x, b.z - cz0));

  function walkRoute(fromDoor, lot, house) {
    const zs = lot.z + P / 2 - SIDE;
    const xv = lot.x - P / 2 + SIDE;
    return [
      fromDoor.clone(),
      new THREE.Vector3(fromDoor.x, 0.26, zs),
      new THREE.Vector3(xv, 0.26, zs),
      new THREE.Vector3(xv, 0.26, house.walkZ),
      new THREE.Vector3(house.door.x, 0.26, house.walkZ),
      house.door.clone(),
    ];
  }

  let parkCount = 0;
  return {
    group, n, m, lots, houses, lamps, bulbMat, updateCars, walkRoute,
    size: Math.max(sw, sd),
    parkLot(lot) { group.add(createFacility(lot, r, parkCount++, animated)); },
  };
}

// --- cápsula habitacional (la «casa» del agente) ---
function createPod(r) {
  const g = new THREE.Group();
  const accent = pick(SPACE.accents, r);
  g.add(at(cyl(2.9, 3.1, 0.35, 6, SPACE.deckEdge, { metalness: 0.5 }), 0, 0.17, 0));
  const body = cyl(2.5, 2.7, 2.6, 6, SPACE.hull, { metalness: 0.25, roughness: 0.45 });
  body.position.y = 1.65;
  g.add(body);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.35, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(SPACE.hullDark, { metalness: 0.4 }));
  dome.position.y = 2.95;
  dome.castShadow = true;
  g.add(dome);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(2.56, 2.56, 0.16, 6, 1, true), neon(accent, 1.8));
  band.position.y = 2.6;
  g.add(band);
  // puerta y ventana redonda que se enciende cuando el agente está en casa
  g.add(at(box(1.1, 1.8, 0.2, 0x2a303c), 0, 1.25, 2.38));
  const door = neonBox(1.25, 0.06, 0.06, accent, 2); door.position.set(0, 2.2, 2.45); g.add(door);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x0f1a2a, emissive: 0xffc56b, emissiveIntensity: 0, roughness: 0.2 });
  for (const a of [0.9, -0.9]) {
    const w = new THREE.Mesh(new THREE.CircleGeometry(0.45, 16), winMat);
    w.position.set(Math.sin(a) * 2.5, 1.9, Math.cos(a) * 2.5);
    w.rotation.y = a;
    g.add(w);
  }
  const ant = cyl(0.04, 0.04, 1.4, 4, SPACE.metal);
  ant.position.set(0.8, 4.4, 0);
  g.add(ant);
  const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), neon(SPACE.orange, 3));
  tip.position.set(0.8, 5.15, 0);
  g.add(tip);
  return { group: g, winMat, residents: new Set() };
}

// --- lanzadera ---
function createShuttle(accent, r) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const hullC = r() < 0.75 ? SPACE.hull : 0x2b313d;
  body.add(at(box(1.5, 0.45, 2.6, hullC, { metalness: 0.35, roughness: 0.4 }), 0, 0, -0.1));
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.75, 1.1, 4, 1), mat(hullC, { metalness: 0.35 }));
  nose.rotation.x = Math.PI / 2;
  nose.rotation.y = Math.PI / 4;
  nose.scale.set(1, 1, 0.42);
  nose.position.set(0, 0, 1.7);
  nose.castShadow = true;
  body.add(nose);
  body.add(at(box(0.9, 0.32, 1.0, SPACE.glassDark, { metalness: 0.6, roughness: 0.15 }), 0, 0.34, 0.45));
  body.add(at(neonBox(1.52, 0.06, 0.06, accent, 2.4), 0, 0.06, 0.9));
  for (const s of [-1, 1]) {
    const pod = cyl(0.26, 0.3, 1.2, 8, SPACE.metal, { metalness: 0.7 });
    pod.rotation.x = Math.PI / 2;
    body.add(at(pod, s * 0.95, -0.05, -0.8));
    const eng = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), neon(accent, 3.5));
    eng.position.set(s * 0.95, -0.05, -1.42);
    eng.rotation.y = Math.PI;
    body.add(eng);
    // ala
    body.add(at(box(0.7, 0.06, 0.9, hullC, { metalness: 0.35 }), s * 0.5, -0.12, -0.6));
  }
  const under = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.2), neon(accent, 0.9, 0.5));
  under.rotation.x = Math.PI / 2;
  under.position.y = -0.26;
  body.add(under);
  return g;
}

// --- carguero que cruza el cielo ---
function createFreighter(i) {
  const g = new THREE.Group();
  const c = i ? SPACE.hullDark : SPACE.hull;
  g.add(at(box(4, 2.2, 16, c, { metalness: 0.4 }), 0, 0, 0));
  g.add(at(box(6, 1.2, 5, 0x3a4252, { metalness: 0.5 }), 0, -0.6, -3));
  g.add(at(box(2.4, 1.2, 3, SPACE.glassDark), 0, 1.2, 6));
  for (let k = 0; k < 4; k++) g.add(at(box(2.6, 1.6, 2.4, [0xe07a5f, 0x3d5a80, 0x81b29a, 0xf2cc8f][k]), 0, 1.7, -4 + k * 2.6));
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.CircleGeometry(0.8, 16), neon(i ? SPACE.orange : SPACE.cyan, 3.5));
    e.position.set(s * 1.2, 0, -8.05);
    e.rotation.y = Math.PI;
    g.add(e);
  }
  g.add(at(neonBox(4.05, 0.1, 14, i ? SPACE.orange : SPACE.cyan, 1.6), 0, -0.4, 0));
  g.traverse((o) => { o.castShadow = false; });
  return g;
}

export function createTree(r, scale = 1) {
  const g = new THREE.Group();
  const trunkH = 0.7 + r() * 0.5;
  g.add(at(cyl(0.1, 0.14, trunkH, 5, COLORS.trunk), 0, trunkH / 2, 0));
  const leafMat = mat(pick(COLORS.leaf, r));
  const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75 + r() * 0.25, 0), leafMat);
  blob.position.y = trunkH + 0.55;
  blob.castShadow = true;
  g.add(blob);
  g.scale.setScalar(scale * (0.85 + r() * 0.4));
  g.rotation.y = r() * Math.PI;
  return g;
}

// jardinera hidropónica con luz
function planter(r) {
  const g = new THREE.Group();
  g.add(at(box(1.8, 0.5, 1.8, 0x3a4252, { metalness: 0.5 }), 0, 0.25, 0));
  const rim = neonBox(1.84, 0.05, 1.84, SPACE.teal, 1.4);
  rim.position.y = 0.5;
  g.add(rim);
  const t = createTree(r, 0.9);
  t.position.y = 0.5;
  g.add(t);
  return g;
}

// instalaciones en los módulos sin proyecto
function createFacility(lot, r, idx, animated) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const kind = idx % 4;
  if (kind === 0) {
    // plataforma de aterrizaje con una nave que despega y vuelve
    g.add(at(cyl(8.2, 8.2, 0.12, 8, 0x2b313d, { metalness: 0.5 }), 0, 0.06, 0));
    const ringL = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.08, 4, 48), neon(SPACE.warn, 1.8));
    ringL.rotation.x = Math.PI / 2;
    ringL.position.y = 0.14;
    g.add(ringL);
    // la «H»
    g.add(at(box(0.6, 0.02, 4.4, SPACE.warn), -1.4, 0.13, 0), at(box(0.6, 0.02, 4.4, SPACE.warn), 1.4, 0.13, 0), at(box(2.4, 0.02, 0.6, SPACE.warn), 0, 0.13, 0));
    const lights = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const l = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), neon(SPACE.warn, 3));
      l.position.set(Math.cos(a) * 8.4, 0.3, Math.sin(a) * 8.4);
      g.add(l);
      lights.push(l);
    }
    const ship = createShuttle(SPACE.cyan, r);
    ship.scale.setScalar(2.2);
    g.add(ship);
    const phase = r() * 30;
    animated.push((dt, t) => {
      const k = ((t + phase) % 30) / 30; // ciclo de 30 s: posada, despega, vuelve
      let y = 1.1;
      if (k > 0.45 && k < 0.95) { const u = (k - 0.45) / 0.5; y = 1.1 + Math.sin(u * Math.PI) * 26; }
      ship.position.y = y;
      ship.rotation.y = k * Math.PI * 0.6;
      lights.forEach((l, i) => { l.visible = Math.floor(t * 4 + i) % 8 < 4 || k < 0.45; });
    });
  } else if (kind === 1) {
    // cúpula hidropónica
    g.add(at(cyl(7.4, 7.6, 0.4, 24, 0x3a4252, { metalness: 0.5 }), 0, 0.2, 0));
    g.add(at(cyl(7, 7, 0.08, 24, 0x5a8f4e), 0, 0.42, 0));
    for (let i = 0; i < 12; i++) {
      const a = r() * Math.PI * 2, rad = r() * 5.6;
      const t = createTree(r, 1.15);
      t.position.set(Math.cos(a) * rad, 0.44, Math.sin(a) * rad);
      g.add(t);
    }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7.2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2, depthWrite: false }));
    dome.position.y = 0.4;
    g.add(dome);
    const frame = new THREE.Mesh(new THREE.SphereGeometry(7.22, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fdcff, wireframe: true, transparent: true, opacity: 0.35 }));
    frame.position.y = 0.4;
    g.add(frame);
    const grow = new THREE.Mesh(new THREE.TorusGeometry(7.3, 0.1, 4, 64), neon(SPACE.magenta, 2));
    grow.rotation.x = Math.PI / 2;
    grow.position.y = 0.45;
    g.add(grow);
  } else if (kind === 2) {
    // antena de comunicaciones y paneles solares
    const dish = new THREE.Group();
    dish.add(at(cyl(0.5, 0.9, 4.5, 8, SPACE.hullDark, { metalness: 0.6 }), 0, 2.25, 0));
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(3.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3.2), mat(SPACE.hull, { side: THREE.DoubleSide, metalness: 0.3 }));
    bowl.rotation.x = Math.PI * 0.7;
    bowl.position.set(0, 5.2, 0);
    bowl.castShadow = true;
    dish.add(bowl);
    const feed = new THREE.Mesh(new THREE.OctahedronGeometry(0.25), neon(SPACE.cyan, 3));
    feed.position.set(0, 6.1, 1.6);
    dish.add(feed);
    dish.position.set(-4, 0, -3);
    g.add(dish);
    animated.push((dt) => { dish.rotation.y += dt * 0.25; });
    for (let i = 0; i < 3; i++) {
      const panel = new THREE.Group();
      panel.add(at(cyl(0.08, 0.08, 1.4, 4, SPACE.metal), 0, 0.7, 0));
      const pv = box(4.2, 0.1, 2.2, 0x1e3a8a, { metalness: 0.8, roughness: 0.2 });
      pv.position.y = 1.45;
      pv.rotation.x = -0.45;
      panel.add(pv);
      panel.add(at(neonBox(4.24, 0.03, 0.05, SPACE.cyan, 1.2), 0, 1.5, 1.0));
      panel.position.set(4.2, 0, -5 + i * 3.6);
      g.add(panel);
    }
  } else {
    // tanques de combustible y reactor pequeño
    for (const [x, z] of [[-4.5, -4], [-4.5, 1], [-0.5, -4]]) {
      const tank = cyl(1.8, 1.8, 5, 12, SPACE.hull, { metalness: 0.4 });
      tank.position.set(x, 2.5, z);
      g.add(tank);
      g.add(at(new THREE.Mesh(new THREE.SphereGeometry(1.8, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(SPACE.hull, { metalness: 0.4 })), x, 5, z));
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.83, 1.83, 0.2, 12, 1, true), neon(SPACE.orange, 1.8));
      band.position.set(x, 3.4, z);
      g.add(band);
    }
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), neon(SPACE.cyan, 2.2));
    core.position.set(4, 2.4, 3);
    g.add(core);
    const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 0), new THREE.MeshBasicMaterial({ color: 0x9aa3b2, wireframe: true }));
    cage.position.copy(core.position);
    g.add(cage, at(cyl(2.4, 2.6, 0.6, 8, 0x3a4252, { metalness: 0.6 }), 4, 0.3, 3));
    animated.push((dt, t) => { core.rotation.y += dt; cage.rotation.y -= dt * 0.4; core.scale.setScalar(1 + Math.sin(t * 3) * 0.06); });
  }
  // jardineras y cajas alrededor
  for (let i = 0; i < 3; i++) {
    const p = planter(r);
    p.position.set((r() - 0.5) * 16, 0, 8.4 * (r() < 0.5 ? -1 : 1));
    if (kind !== 1) g.add(p);
  }
  return g;
}

// detalles alrededor de una torre: pasarela de entrada con luz, jardineras y cajas
export function decorateLot(group, lot, W, r) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const free = (LOT - 1.6) / 2;
  const pathLen = free - W / 2;
  if (pathLen > 0.2) {
    g.add(at(box(2.4, 0.04, pathLen, 0x4a5363, { metalness: 0.5 }), 0, 0.02, W / 2 + pathLen / 2));
    for (const s of [-1, 1]) g.add(at(neonBox(0.08, 0.04, pathLen, SPACE.cyan, 1.4), s * 1.25, 0.05, W / 2 + pathLen / 2));
  }
  if (free - W / 2 < 1.6) { group.add(g); return g; }
  const o = W / 2 + (free - W / 2) / 2;
  for (let i = 0; i < 8; i++) {
    const side = Math.floor(r() * 4);
    const t = (r() - 0.5) * (LOT - 4);
    const x = side < 2 ? t : (side === 2 ? -o : o);
    const z = side >= 2 ? t : (side === 0 ? -o : o);
    if (side === 1 && Math.abs(x) < 2.4) continue;
    let item;
    if (r() < 0.55) item = planter(r);
    else {
      item = new THREE.Group();
      const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const c = box(1, 0.8, 1, pick([0x5b6577, 0xd8dde5, 0x8a5a3c], r), { metalness: 0.3 });
        c.position.set(k * 1.05 - 0.5, 0.4, (r() - 0.5) * 0.3);
        item.add(c);
      }
      if (r() < 0.5) item.add(at(box(1, 0.8, 1, SPACE.warn), 0, 1.2, 0));
    }
    item.scale.setScalar(Math.min(1, (free - W / 2) / 3));
    item.position.set(x, 0, z);
    g.add(item);
  }
  group.add(g);
  return g;
}
