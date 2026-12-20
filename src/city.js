// La ciudad: isla tipo maqueta, calles, solares, parques, barrio de casas y coches.
import * as THREE from 'three';
import { COLORS, mat, box, cyl, at, rng, pick } from './kit.js';

export const LOT = 22;
export const ROAD = 6;
export const P = LOT + ROAD;
const SIDE = 3.4; // distancia del eje de la calle a la acera por la que se camina

export function gridFor(count) {
  return Math.max(3, Math.ceil(Math.sqrt(count + 2)));
}

export function createCity(n) {
  const m = n + 1; // la última fila es el barrio de casas
  const group = new THREE.Group();
  const r = rng(1234 + n);
  const lamps = [];
  const W = n * P, D = m * P;
  const lotX = (i) => (i - (n - 1) / 2) * P;
  const lotZ = (j) => (j - (m - 1) / 2) * P;
  const roadX = (k) => (k - n / 2) * P;
  const roadZ = (k) => (k - m / 2) * P;

  // --- isla ---
  const margin = 7;
  const sw = W + margin * 2, sd = D + margin * 2;
  group.add(at(box(sw, 1.2, sd, COLORS.grass), 0, -0.6, 0));
  group.add(at(box(sw - 0.6, 3.5, sd - 0.6, COLORS.slabSide), 0, -2.95, 0));
  group.add(at(box(sw - 1.6, 3, sd - 1.6, COLORS.slabDeep), 0, -6.1, 0));
  // rocas en el borde
  for (let i = 0; i < 70; i++) {
    const side = Math.floor(r() * 4);
    const t = (r() - 0.5);
    const x = side < 2 ? t * sw : (side === 2 ? -1 : 1) * (sw / 2 - 0.6);
    const z = side >= 2 ? t * sd : (side === 0 ? -1 : 1) * (sd / 2 - 0.6);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + r() * 0.9, 0), mat(r() < 0.5 ? 0xa8a29e : 0x8d8780));
    rock.position.set(x, -0.2 - r() * 2.5, z);
    rock.castShadow = true;
    group.add(rock);
  }

  // --- calles ---
  const roadMat = mat(COLORS.road, { roughness: 0.95 });
  for (let k = 0; k <= n; k++) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(ROAD, 0.1, D + ROAD), roadMat);
    g.position.set(roadX(k), 0.05, 0);
    g.receiveShadow = true;
    group.add(g);
  }
  for (let k = 0; k <= m; k++) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(W + ROAD, 0.1, ROAD), roadMat);
    g.position.set(0, 0.051, roadZ(k));
    g.receiveShadow = true;
    group.add(g);
  }
  // líneas discontinuas y pasos de cebra
  const lineMat = mat(COLORS.roadLine);
  const dash = new THREE.BoxGeometry(0.22, 0.02, 1.4);
  const dashes = [];
  for (let k = 0; k <= n; k++) {
    for (let j = 0; j < m; j++) {
      for (let s = -LOT / 2 + 2; s <= LOT / 2 - 2; s += 3) dashes.push([roadX(k), lotZ(j) + s, 0]);
    }
  }
  for (let k = 0; k <= m; k++) {
    for (let i = 0; i < n; i++) {
      for (let s = -LOT / 2 + 2; s <= LOT / 2 - 2; s += 3) dashes.push([lotX(i) + s, roadZ(k), Math.PI / 2]);
    }
  }
  const dashMesh = new THREE.InstancedMesh(dash, lineMat, dashes.length);
  const tmp = new THREE.Object3D();
  dashes.forEach(([x, z, ry], i) => { tmp.position.set(x, 0.11, z); tmp.rotation.set(0, ry, 0); tmp.updateMatrix(); dashMesh.setMatrixAt(i, tmp.matrix); });
  group.add(dashMesh);
  const zebra = new THREE.BoxGeometry(0.5, 0.02, 2.2);
  const zebras = [];
  for (let a = 0; a <= n; a++) {
    for (let b = 0; b <= m; b++) {
      const x = roadX(a), z = roadZ(b);
      for (let s = -2; s <= 2; s += 1) {
        if (b > 0) zebras.push([x + s * 1, z - ROAD / 2 - 1.3, 0]);
        if (a > 0) zebras.push([x - ROAD / 2 - 1.3, z + s * 1, Math.PI / 2]);
      }
    }
  }
  const zebraMesh = new THREE.InstancedMesh(zebra, lineMat, zebras.length);
  zebras.forEach(([x, z, ry], i) => { tmp.position.set(x, 0.11, z); tmp.rotation.set(0, ry, 0); tmp.updateMatrix(); zebraMesh.setMatrixAt(i, tmp.matrix); });
  group.add(zebraMesh);

  // --- solares (acera + césped) ---
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      group.add(at(box(LOT + 0.01, 0.22, LOT + 0.01, COLORS.sidewalk), lotX(i), 0.11, lotZ(j)));
      group.add(at(box(LOT - 1.6, 0.26, LOT - 1.6, j === m - 1 ? COLORS.grassDark : COLORS.grass), lotX(i), 0.13, lotZ(j)));
    }
  }

  // farolas en las esquinas de los solares
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffd27a, emissiveIntensity: 0 });
  for (let a = 0; a <= n; a++) {
    for (let b = 0; b <= m; b++) {
      const x = roadX(a) + ROAD / 2 + 0.5, z = roadZ(b) + ROAD / 2 + 0.5;
      if (x > W / 2 || z > D / 2) continue;
      const lamp = new THREE.Group();
      lamp.add(at(cyl(0.07, 0.09, 3.2, 6, COLORS.dark), 0, 1.6, 0));
      lamp.add(at(box(0.7, 0.08, 0.08, COLORS.dark), -0.3, 3.2, 0));
      const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), bulbMat);
      bulb.position.set(-0.6, 3.08, 0);
      lamp.add(bulb);
      lamp.position.set(x, 0.22, z);
      lamp.rotation.y = Math.PI / 4;
      group.add(lamp);
      lamps.push(lamp);
    }
  }

  // --- barrio de casas (última fila) ---
  const houses = [];
  for (let i = 0; i < n; i++) {
    const cx = lotX(i), cz = lotZ(m - 1);
    for (const [dx, dz] of [[-5, -4.5], [5, -4.5], [-5, 5], [5, 5]]) {
      const h = createHouse(r);
      h.group.position.set(cx + dx, 0.26, cz + dz);
      // la puerta mira a la calle de arriba (-z) en la fila de delante, y abajo en la de atrás
      const facing = dz < 0 ? -1 : 1;
      h.group.rotation.y = facing < 0 ? Math.PI : 0;
      h.door = new THREE.Vector3(cx + dx, 0.26, cz + dz + facing * 3.1);
      h.walkZ = facing < 0 ? roadZ(m - 1) + SIDE : roadZ(m) - SIDE;
      group.add(h.group);
      houses.push(h);
    }
  }

  // --- coches ---
  const cars = [];
  const nodes = (a, b) => new THREE.Vector3(roadX(a), 0.1, roadZ(b));
  const nCars = Math.min(28, 4 + n * 4);
  for (let c = 0; c < nCars; c++) {
    const car = createCar(pick(COLORS.cars, r), r() < 0.2);
    group.add(car);
    const a = Math.floor(r() * (n + 1)), b = Math.floor(r() * (m + 1));
    cars.push({ mesh: car, from: [a, b], to: null, seg: null, t: 0, speed: 6 + r() * 4, pts: null });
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
      // giro suave por el cruce
      const p0 = car.mesh.position.clone();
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

  function updateCars(dt) {
    for (const car of cars) {
      let step = car.speed * dt;
      while (step > 0 && car.pts.length) {
        const target = car.pts[0];
        const pos = car.mesh.position;
        const d = target.clone().sub(pos);
        d.y = 0;
        const len = d.length();
        if (len <= step) {
          pos.x = target.x; pos.z = target.z;
          car.pts.shift();
          step -= len;
        } else {
          pos.addScaledVector(d.normalize(), step);
          step = 0;
        }
        if (len > 0.001) {
          const yaw = Math.atan2(d.x, d.z);
          let dy = yaw - car.mesh.rotation.y;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          car.mesh.rotation.y += dy * Math.min(1, dt * 10);
        }
      }
      if (!car.pts.length) planCar(car, car.dir);
    }
  }

  // --- solares para proyectos: del centro hacia fuera ---
  const lots = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m - 1; j++) lots.push({ i, j, x: lotX(i), z: lotZ(j) });
  }
  const cz0 = lotZ(0) + ((m - 2) * P) / 2;
  lots.sort((a, b) => Math.hypot(a.x, a.z - cz0) - Math.hypot(b.x, b.z - cz0));

  // ruta a pie (por las aceras) de un punto de un solar a una casa
  function walkRoute(fromDoor, lot, house) {
    const zs = lot.z + P / 2 - SIDE; // acera sur del solar del edificio
    const xv = lot.x - P / 2 + SIDE; // acera oeste
    const pts = [
      fromDoor.clone(),
      new THREE.Vector3(fromDoor.x, 0.26, zs),
      new THREE.Vector3(xv, 0.26, zs),
      new THREE.Vector3(xv, 0.26, house.walkZ),
      new THREE.Vector3(house.door.x, 0.26, house.walkZ),
      house.door.clone(),
    ];
    return pts;
  }

  return {
    group, n, m, lots, houses, lamps, bulbMat, updateCars, walkRoute,
    size: Math.max(sw, sd),
    parkLot(lot) { group.add(createPark(lot, r)); },
  };
}

function createHouse(r) {
  const g = new THREE.Group();
  const wall = pick([0xfaf3e0, 0xf2d7b6, 0xdbe7e4, 0xf6d6d6, 0xe8e3f2], r);
  const roof = pick([0xc0504d, 0x5d6d7e, 0x8e5a3c, 0x4a6fa5], r);
  const w = 5.4, d = 4.6, h = 2.8;
  g.add(at(box(w, h, d, wall), 0, h / 2, 0));
  const roofGeo = new THREE.CylinderGeometry(0.01, 3.6, 2.2, 4, 1);
  roofGeo.rotateY(Math.PI / 4);
  const rm = new THREE.Mesh(roofGeo, mat(roof));
  rm.scale.set(w / 4.8, 1, d / 4.8);
  rm.position.y = h + 1.1;
  rm.castShadow = true;
  g.add(rm);
  g.add(at(box(0.5, 1.3, 0.5, 0x8d6e63), 1.4, h + 1.4, 0.6));
  g.add(at(box(1.0, 1.8, 0.1, 0x8d5a3c), 0, 0.9, d / 2 + 0.03));
  const winMat = new THREE.MeshStandardMaterial({ color: COLORS.glass, flatShading: true, emissive: 0xffc56b, emissiveIntensity: 0 });
  for (const x of [-1.7, 1.7]) {
    const wv = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.9, 0.08), winMat);
    wv.position.set(x, 1.6, d / 2 + 0.03);
    g.add(wv);
  }
  // seto y buzón
  g.add(at(box(w + 1, 0.5, 0.5, 0x6aa84f), 0, 0.25, d / 2 + 1.9));
  return { group: g, winMat, residents: new Set() };
}

function createCar(color, isVan) {
  const g = new THREE.Group();
  const L = isVan ? 3.6 : 3.0;
  g.add(at(box(1.5, 0.6, L, color), 0, 0.55, 0));
  g.add(at(box(1.3, 0.55, isVan ? 2.6 : 1.6, isVan ? color : 0xeef6fb), 0, 1.1, isVan ? -0.3 : -0.15));
  if (!isVan) g.add(at(box(1.32, 0.42, 1.62, COLORS.glass), 0, 1.08, -0.15));
  for (const [x, z] of [[-0.75, L / 2 - 0.6], [0.75, L / 2 - 0.6], [-0.75, -L / 2 + 0.6], [0.75, -L / 2 + 0.6]]) {
    const w = cyl(0.3, 0.3, 0.22, 8, 0x1f2937);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.3, z);
    g.add(w);
  }
  g.add(at(box(0.3, 0.14, 0.05, 0xfff2b0, { emissive: 0xfff2b0, emissiveIntensity: 0.6 }), -0.45, 0.6, L / 2 + 0.01));
  g.add(at(box(0.3, 0.14, 0.05, 0xfff2b0, { emissive: 0xfff2b0, emissiveIntensity: 0.6 }), 0.45, 0.6, L / 2 + 0.01));
  return g;
}

export function createTree(r, scale = 1) {
  const g = new THREE.Group();
  const kind = Math.floor(r() * 3);
  const trunkH = 0.9 + r() * 0.6;
  g.add(at(cyl(0.12, 0.16, trunkH, 5, COLORS.trunk), 0, trunkH / 2, 0));
  const leafMat = mat(pick(COLORS.leaf, r));
  if (kind === 0) {
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.0 - i * 0.25, 1.1, 7), leafMat);
      cone.position.y = trunkH + 0.4 + i * 0.6;
      cone.castShadow = true;
      g.add(cone);
    }
  } else {
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9 + r() * 0.3, 0), leafMat);
    blob.position.y = trunkH + 0.7;
    blob.castShadow = true;
    g.add(blob);
    if (kind === 2) {
      const b2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), leafMat);
      b2.position.set(0.5, trunkH + 1.3, 0.2);
      b2.castShadow = true;
      g.add(b2);
    }
  }
  g.scale.setScalar(scale * (0.85 + r() * 0.4));
  g.rotation.y = r() * Math.PI;
  return g;
}

function createPark(lot, r) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const kind = Math.floor(r() * 2);
  if (kind === 0) {
    // estanque con caminos
    const pond = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.1, 12), mat(COLORS.water, { roughness: 0.2 }));
    pond.position.y = 0.04;
    g.add(pond);
    g.add(at(box(LOT - 1.6, 0.04, 1.6, COLORS.sidewalk), 0, 0.02, 7));
  } else {
    // plaza con fuente
    g.add(at(box(9, 0.06, 9, COLORS.sidewalk), 0, 0.03, 0));
    g.add(at(cyl(2.2, 2.4, 0.6, 10, 0xd6d3d1), 0, 0.3, 0));
    g.add(at(cyl(1.9, 1.9, 0.1, 10, COLORS.water, { roughness: 0.2 }), 0, 0.58, 0));
    g.add(at(cyl(0.3, 0.4, 1.4, 8, 0xd6d3d1), 0, 1.0, 0));
    for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
      const bench = new THREE.Group();
      bench.add(at(box(2, 0.12, 0.6, COLORS.wood), 0, 0.5, 0));
      bench.add(at(box(2, 0.5, 0.1, COLORS.wood), 0, 0.8, -0.3));
      bench.add(at(box(0.1, 0.5, 0.5, COLORS.dark), -0.85, 0.25, 0));
      bench.add(at(box(0.1, 0.5, 0.5, COLORS.dark), 0.85, 0.25, 0));
      bench.position.set(Math.sin(a) * 3.6, 0, Math.cos(a) * 3.6);
      bench.rotation.y = a + Math.PI;
      g.add(bench);
    }
  }
  for (let i = 0; i < 9; i++) {
    const ang = r() * Math.PI * 2, rad = 6 + r() * 3.5;
    const t = createTree(r, 1.1);
    t.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    g.add(t);
  }
  return g;
}

// árboles y camino de entrada alrededor de un edificio
export function decorateLot(group, lot, W, r) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  g.add(at(box(2.4, 0.04, (LOT - 1.6) / 2 - W / 2, COLORS.sidewalk), 0, 0.02, W / 2 + ((LOT - 1.6) / 2 - W / 2) / 2));
  const free = (LOT - 1.6) / 2;
  for (let i = 0; i < 10; i++) {
    const side = Math.floor(r() * 4);
    const t = (r() - 0.5) * (LOT - 3);
    const o = W / 2 + (free - W / 2) / 2;
    if (free - W / 2 < 1.6) break;
    let x = side < 2 ? t : (side === 2 ? -o : o);
    let z = side >= 2 ? t : (side === 0 ? -o : o);
    if (side === 1 && Math.abs(x) < 2.2) continue; // no tapar la entrada
    const tree = createTree(r, Math.min(1, (free - W / 2) / 3));
    tree.position.set(x, 0, z);
    g.add(tree);
  }
  group.add(g);
  return g;
}
