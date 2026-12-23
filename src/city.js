// The layout of the city (grid of lots, streets, housing district, traffic and walking routes).
// Everything you see is drawn by the active style (src/themes/*): space port, city, medieval, Mars…
import * as THREE from 'three';
import { rng, pick } from './kit.js';
import { T } from './theme.js';
import { buildDistrict, planDistricts } from './districts.js';
import { createLife } from './life.js';
import { freeCpu } from './gpu.js';
import { mergeStatic, consolidate } from './merge.js';

export const LOT = 22;
export const ROAD = 6;
export const P = LOT + ROAD;
const SIDE = 3.4; // distance from the axis of the street to the pavement people walk on

// Rings of districts around the campus (low ones near, skyscrapers far: nothing should hide it)
export function ringsFor(n) {
  return n >= 6 ? 2 : 3;
}

// The HQ campus takes n × m lots in a row, with no streets inside; below it goes the row of
// agents' houses and, around it, E rings of districts. Streets, traffic and people go round it.
export function createCity(n, m) {
  const maxFloors = 24;
  const E = ringsFor(n);
  const coreM = m + 1; // the last row is the agents' housing district
  const N = n + 2 * E, M = coreM + 2 * E;
  const group = new THREE.Group();
  const r = rng(1234 + n);
  const animated = []; // functions (dt, t) of things that move
  const W = N * P, D = M * P;
  const lotX = (i) => (i - (N - 1) / 2) * P;
  const lotZ = (j) => (j - (M - 1) / 2) * P;
  const roadX = (k) => (k - N / 2) * P;
  const roadZ = (k) => (k - M / 2) * P;
  const margin = 7;
  const sw = W + margin * 2, sd = D + margin * 2;
  const campus = { minX: roadX(E) + ROAD / 2, maxX: roadX(E + n) - ROAD / 2, minZ: roadZ(E) + ROAD / 2, maxZ: roadZ(E + m) - ROAD / 2 };
  // crossings the campus has eaten: no cars pass there and there are no street lamps
  const skipNode = (a, b) => a > E && a < E + n && b > E && b < E + m;
  const obstacles = []; // fixed boxes and circles of the districts (collisions in play mode)
  const life = { seats: [], spots: [], vendors: [], stops: [], lit: new Set(), litLocal: [], pitch: null };
  const ctx = { group, r, animated, n: N, m: M, W, D, sw, sd, margin, lotX, lotZ, roadX, roadZ, LOT, ROAD, P, obstacles, maxFloors, skipNode };
  const houseRow = E + coreM - 1;
  const inCore = (i, j) => i >= E && i < E + n && j >= E && j < E + coreM;
  const ringOf = (i, j) => Math.max(E - i, i - (E + n - 1), E - j, j - (E + coreM - 1), 0);

  T.ground(ctx);
  // streets, lots and lamps are fixed: in a big city, merging them saves hundreds of draw calls
  const bake = (fn) => {
    const before = new Set(group.children);
    const out = fn();
    const tmp = new THREE.Group();
    for (const o of [...group.children]) if (!before.has(o)) { group.remove(o); tmp.add(o); }
    mergeStatic(tmp);
    group.add(tmp);
    return out;
  };
  bake(() => {
    T.roads(ctx);
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) if (!inCore(i, j) || j === houseRow) T.lot(ctx, lotX(i), lotZ(j), inCore(i, j) && j === houseRow);
  });
  const lamps = bake(() => T.lamps(ctx) || []);
  T.boundary?.(ctx); // edge of the city: there is no way out (wall, seafront, force field, rocky ridge)

  // --- districts around ---
  const outer = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) if (!inCore(i, j)) outer.push({ i, j, x: lotX(i), z: lotZ(j), ring: ringOf(i, j) });
  planDistricts(outer, r);
  outer.forEach((lot, k) => buildDistrict(ctx, lot, lot.ring, k, life));
  consolidate(group); // streets + districts + edge: few draw calls even if the city is big

  // --- housing district (last row of the projects) ---
  const houses = [];
  for (let i = E; i < E + n; i++) {
    const cx = lotX(i), cz = lotZ(houseRow);
    for (const [dx, dz] of [[-5, -4.5], [5, -4.5], [-5, 5], [5, 5]]) {
      const h = T.house(r);
      h.group.position.set(cx + dx, 0.26, cz + dz);
      const facing = dz < 0 ? -1 : 1;
      h.group.rotation.y = facing < 0 ? Math.PI : 0;
      h.door = new THREE.Vector3(cx + dx, 0.26, cz + dz + facing * 3.2);
      h.walkZ = facing < 0 ? roadZ(houseRow) + SIDE : roadZ(houseRow + 1) - SIDE;
      h.residents = h.residents || new Set();
      group.add(h.group);
      houses.push(h);
    }
  }

  // --- traffic on the streets ---
  const Y = T.vehicleY ?? 0.3;
  const cars = [];
  const nodes = (a, b) => new THREE.Vector3(roadX(a), Y, roadZ(b));
  const nCars = Math.min(T.id === 'space' ? 36 : 60, 10 + N * 4); // shuttles cost more draw calls
  for (let c = 0; c < nCars; c++) {
    const car = T.vehicle(r);
    group.add(car);
    let a, b;
    do { a = Math.floor(r() * (N + 1)); b = Math.floor(r() * (M + 1)); } while (skipNode(a, b));
    cars.push({ mesh: car, from: [a, b], pts: null, speed: (T.vehicleSpeed ?? 9) * (0.75 + r() * 0.5), bob: r() * 10 });
  }
  function neighbors([a, b]) {
    const out = [];
    if (a > 0) out.push([a - 1, b]);
    if (a < N) out.push([a + 1, b]);
    if (b > 0) out.push([a, b - 1]);
    if (b < M) out.push([a, b + 1]);
    return out.filter(([x, z]) => !skipNode(x, z));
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
  let ahead = null; // in play mode, what each driver sees in front (play/traffic.js)
  // something that does not move is in the way: round it by the other lane, if there is street left
  function goRound(car) {
    const p = car.mesh.position, end = car.pts[car.pts.length - 1];
    if (!end || !car.dir || Math.hypot(end.x - p.x, end.z - p.z) < 15) return false;
    const { x, z } = car.dir, side = LANE * 2, at = (f, s) => new THREE.Vector3(p.x + x * f + z * s, Y, p.z + z * f - x * s);
    car.pts = [at(4, side), at(11, side), at(14.5, 0), end];
    return true;
  }
  function updateCars(dt) {
    time += dt;
    for (const car of cars) {
      if (car.driven) continue; // you are driving it
      if (car.stunned > 0) { car.stunned -= dt; continue; }
      let want = car.speed * (car.panic > 0 ? 1.7 : 1);
      if (car.panic > 0) car.panic -= dt;
      if (ahead) {
        const { free, who } = ahead(car);
        want = Math.min(want, free * 1.5);
        car.waiting = want < 0.5 ? (car.waiting || 0) + dt : 0;
        if (car.honked > 0) car.honked -= dt;
        // a siren: to the kerb, and there it waits
        if (who === 'siren' && !car.round) {
          const m = car.mesh, d = car.dir;
          if ((car.aside || 0) < 1 && d && Math.sin(m.rotation.y) * d.x + Math.cos(m.rotation.y) * d.z > 0.97) { const s = Math.min(1 - (car.aside || 0), dt * 1.6); car.aside = (car.aside || 0) + s; m.position.x -= d.z * s; m.position.z += d.x * s; want = 2.4; }
        } else if (car.aside) car.aside = 0; // it comes back to its lane by itself
        if (car.waiting > 3.2 && who !== 'siren' && who !== 'someone' && !car.round) { car.round = goRound(car) ? 3 : 0; car.waiting = 0; }
        if (car.round > 0) { car.round -= dt; want = Math.max(want, 3.5); if (car.round <= 0) car.round = 0; }
      }
      car.v = (car.v ?? car.speed) + (want - (car.v ?? car.speed)) * Math.min(1, dt * (want < (car.v ?? 0) ? 7 : 1.8));
      let step = car.v * dt;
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
          if (T.hover) car.mesh.rotation.z = -dy * 0.6; // it leans when turning
        }
      }
      car.mesh.position.y = Y + (T.hover ? Math.sin(time * 2 + car.bob) * 0.12 : 0);
      if (!car.pts.length) planCar(car, car.dir);
    }
    for (const fn of animated) fn(dt, time);
  }
  // a car you left goes back to traffic from the nearest crossing
  function releaseCar(car) {
    car.driven = false;
    const p = car.mesh.position;
    let a = Math.max(0, Math.min(N, Math.round(p.x / P + N / 2)));
    const b = Math.max(0, Math.min(M, Math.round(p.z / P + M / 2)));
    if (skipNode(a, b)) a = p.x < 0 ? E : E + n; // you left it inside the campus: it comes out on the nearest side
    car.from = [a, b];
    car.prev = null;
    car.mesh.userData.placed = false;
    car.mesh.rotation.set(0, car.mesh.rotation.y, 0);
    planCar(car, null);
  }

  // play mode puts patrols on the streets, takes them away and sends the scrap somewhere else
  function addCar(mesh, props = {}) {
    const car = { mesh, from: [0, 0], pts: [], speed: (T.vehicleSpeed ?? 9) * 1.05, bob: 0, ...props };
    group.add(mesh);
    cars.push(car);
    return car;
  }
  function removeCar(car) {
    const i = cars.indexOf(car);
    if (i >= 0) cars.splice(i, 1);
    group.remove(car.mesh);
  }
  // to a crossing far from that point
  function placeCar(car, from, min = 60) {
    let a = 0, b = 0;
    for (let k = 0; k < 60; k++) {
      a = Math.floor(r() * (N + 1)); b = Math.floor(r() * (M + 1));
      if (!skipNode(a, b) && (!from || Math.hypot(roadX(a) - from.x, roadZ(b) - from.z) > min)) break;
    }
    car.driven = false; car.stunned = 0; car.v = 0; car.round = 0; car.waiting = 0;
    car.from = [a, b]; car.prev = null;
    car.mesh.userData.placed = false;
    car.mesh.rotation.set(0, 0, 0);
    planCar(car, null);
    car.mesh.rotation.y = Math.atan2(car.dir.x, car.dir.z);
  }

  // from the campus fence to a house, along the pavements
  function homeRoute(gate, house) {
    const col = Math.round((house.door.x - lotX(0)) / P);
    const xv = lotX(col) + (gate.x < lotX(col) ? -1 : 1) * (P / 2 - SIDE);
    const zs = roadZ(E + m) - SIDE;
    return [
      new THREE.Vector3(gate.x, 0.26, zs), new THREE.Vector3(xv, 0.26, zs),
      new THREE.Vector3(xv, 0.26, house.walkZ), new THREE.Vector3(house.door.x, 0.26, house.walkZ),
      house.door.clone(),
    ];
  }

  // --- street life: pedestrians, benches, groups, dogs, bikes, bus, birds… ---
  const city = {
    group, n: N, m: M, coreN: n, coreM: m, E, houses, lamps, cars, updateCars, homeRoute, releaseCar, addCar, removeCar, placeCar, lookAhead: (fn) => { ahead = fn; }, campus, skipNode, animated, obstacles,
    size: Math.max(sw, sd), sw, sd, W, D, roadX, roadZ, lotX, lotZ, SIDE, lit: life.lit,
    // is that point of the pavement inside the campus?
    inCampus: (x, z) => x > campus.minX + 1 && x < campus.maxX - 1 && z > campus.minZ + 1 && z < campus.maxZ - 1,
    // the campus and the houses (the bus goes round the outside)
    core: { minX: roadX(E), maxX: roadX(E + n), minZ: roadZ(E), maxZ: roadZ(E + coreM) },
  };
  city.life = createLife(city, ctx, life);
  freeCpu(group); // fixed parts already merged: drop the copy in RAM as soon as it is on the graphics card
  return city;
}
