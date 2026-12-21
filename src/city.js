// El trazado de la ciudad (rejilla de solares, calles, barrio de casas, tráfico y rutas a pie).
// Todo lo que se ve lo dibuja el estilo activo (src/themes/*): puerto espacial, ciudad, medieval, Marte…
import * as THREE from 'three';
import { rng, pick } from './kit.js';
import { T } from './theme.js';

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
  const animated = []; // funciones (dt, t) de cosas que se mueven
  const W = n * P, D = m * P;
  const lotX = (i) => (i - (n - 1) / 2) * P;
  const lotZ = (j) => (j - (m - 1) / 2) * P;
  const roadX = (k) => (k - n / 2) * P;
  const roadZ = (k) => (k - m / 2) * P;
  const margin = 7;
  const sw = W + margin * 2, sd = D + margin * 2;
  const ctx = { group, r, animated, n, m, W, D, sw, sd, margin, lotX, lotZ, roadX, roadZ, LOT, ROAD, P };

  T.ground(ctx);
  T.roads(ctx);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) T.lot(ctx, lotX(i), lotZ(j), j === m - 1);
  const lamps = T.lamps(ctx) || [];

  // --- barrio de casas (última fila) ---
  const houses = [];
  for (let i = 0; i < n; i++) {
    const cx = lotX(i), cz = lotZ(m - 1);
    for (const [dx, dz] of [[-5, -4.5], [5, -4.5], [-5, 5], [5, 5]]) {
      const h = T.house(r);
      h.group.position.set(cx + dx, 0.26, cz + dz);
      const facing = dz < 0 ? -1 : 1;
      h.group.rotation.y = facing < 0 ? Math.PI : 0;
      h.door = new THREE.Vector3(cx + dx, 0.26, cz + dz + facing * 3.2);
      h.walkZ = facing < 0 ? roadZ(m - 1) + SIDE : roadZ(m) - SIDE;
      h.residents = h.residents || new Set();
      group.add(h.group);
      houses.push(h);
    }
  }

  // --- tráfico por las calles ---
  const Y = T.vehicleY ?? 0.3;
  const cars = [];
  const nodes = (a, b) => new THREE.Vector3(roadX(a), Y, roadZ(b));
  const nCars = Math.min(30, 5 + n * 4);
  for (let c = 0; c < nCars; c++) {
    const car = T.vehicle(r);
    group.add(car);
    const a = Math.floor(r() * (n + 1)), b = Math.floor(r() * (m + 1));
    cars.push({ mesh: car, from: [a, b], pts: null, speed: (T.vehicleSpeed ?? 9) * (0.75 + r() * 0.5), bob: r() * 10 });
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
      p0.y = Y;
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

  let time = 0;
  function updateCars(dt) {
    time += dt;
    for (const car of cars) {
      if (car.driven) continue; // lo conduces tú
      if (car.stunned > 0) { car.stunned -= dt; continue; }
      let step = car.speed * dt;
      car.mesh.userData.tick?.(step, dt);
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
          if (T.hover) car.mesh.rotation.z = -dy * 0.6; // se inclina al girar
        }
      }
      car.mesh.position.y = Y + (T.hover ? Math.sin(time * 2 + car.bob) * 0.12 : 0);
      if (!car.pts.length) planCar(car, car.dir);
    }
    for (const fn of animated) fn(dt, time);
  }
  // un coche que has dejado vuelve al tráfico desde el cruce más cercano
  function releaseCar(car) {
    car.driven = false;
    const p = car.mesh.position;
    const a = Math.max(0, Math.min(n, Math.round(p.x / P + n / 2)));
    const b = Math.max(0, Math.min(m, Math.round(p.z / P + m / 2)));
    car.from = [a, b];
    car.prev = null;
    car.mesh.userData.placed = false;
    car.mesh.rotation.set(0, car.mesh.rotation.y, 0);
    planCar(car, null);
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
    group, n, m, lots, houses, lamps, cars, updateCars, walkRoute, releaseCar, animated,
    size: Math.max(sw, sd), sw, sd, W, D, roadX, roadZ, lotX, lotZ, SIDE,
    parkLot(lot) {
      const g = T.facility(lot, r, parkCount++, animated);
      group.add(g);
      return g;
    },
  };
}

export function decorateLot(group, lot, W, r) {
  return T.decorateLot(group, lot, W, r);
}
