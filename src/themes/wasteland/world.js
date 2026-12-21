// El «Páramo» como mundo aparte del modo juego: un desierto procedural sin fin y, en el origen,
// en lugar de la ciudad de agentes, un fortín de chatarra (calles de asfalto roto, torres de
// contenedores, mercado, pozo, pista de carreras, depósito de combustible, desguace, chabolas,
// muralla con huecos y pórticos en cada salida, torres de vigía y bidones ardiendo).
//
//   import { createWasteland } from './themes/wasteland/world.js';
//   const wl = createWasteland({ scene, seed: 1234 });
//   wl.applyLook({ renderer, hemi, rim, sun, bloom, camera });   // luces, cielo y bloom del páramo
//   cada fotograma: wl.update(x, z, dt, { zoom, halfHeight }) · wl.world.heightAt(x, z) · wl.world.obstacles(x, z, r)
//   al salir: wl.restoreLook(); wl.dispose();
//
// wl.world tiene la misma interfaz que createWorld() (heightAt, surfaceAt, obstacles, roadsNear,
// nearestRoad, update, warm, stats, group) pero incluye el fortín: dentro, heightAt da el suelo
// del fortín (0,26 en los solares, 0,06 en las calles) y obstacles suma sus colisiones.
import * as THREE from 'three';
import { rng, pick } from '../../kit.js';
import { createWorld, CHUNK } from '../../world.js';
import T from '../wasteland.js';
import { makeVehicle } from './vehicles.js';
import { WL } from './palette.js';

const LOT = 22, ROAD = 6, P = LOT + ROAD, FLOOR_H = 2.6;

// el fortín: una rejilla n × m de solares como la de la ciudad, con la muralla en el borde
export function createHub({ seed = 1234, n = 3, m = 3 } = {}) {
  const group = new THREE.Group();
  group.name = 'wasteland-hub';
  const r = rng(seed);
  const animated = [];
  const col = []; // colisiones {x, z, r}
  const W = n * P, D = m * P;
  const lotX = (i) => (i - (n - 1) / 2) * P;
  const lotZ = (j) => (j - (m - 1) / 2) * P;
  const roadX = (k) => (k - n / 2) * P;
  const roadZ = (k) => (k - m / 2) * P;
  const margin = 7;
  const sw = W + margin * 2, sd = D + margin * 2;
  const ctx = { group, r, animated, n, m, W, D, sw, sd, margin, lotX, lotZ, roadX, roadZ, LOT, ROAD, P };

  T.roads(ctx);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) T.lot(ctx, lotX(i), lotZ(j), false);
  T.lamps(ctx, col);
  const gates = T.walls(ctx, col);

  // qué va en cada solar: el torreón en el centro, instalaciones y torres alrededor, un barrio de chabolas
  const lots = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) lots.push({ i, j, x: lotX(i), z: lotZ(j) });
  lots.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  const plan = ['keep', 'fac0', 'tower', 'fac1', 'fac2', 'shacks', 'fac3', 'tower', 'fac4'];
  const towers = [];
  lots.forEach((lot, k) => {
    const what = plan[k % plan.length];
    if (what === 'keep' || what === 'tower') {
      const Wt = what === 'keep' ? 13 : 10 + Math.floor(r() * 3);
      const floors = what === 'keep' ? 6 : 3 + Math.floor(r() * 3);
      const shell = new THREE.Group();
      shell.position.set(lot.x, 0.26, lot.z);
      const accent = pick(WL.accents, r);
      T.tower({ shell, W: Wt, floors, accent, r, FLOOR_H });
      const lid = new THREE.Group();
      lid.position.y = 0.3 + floors * FLOOR_H;
      T.roof(lid, { W: Wt, r, accent });
      shell.add(lid);
      group.add(shell);
      T.decorateLot(group, lot, Wt, r, animated, col);
      // contorno: torre + muro de neumáticos + andamio
      const step = 1.2, half = Wt / 2 + 1.3;
      for (let s = -half; s <= half + 0.01; s += step) {
        col.push({ x: lot.x + s, z: lot.z - half, r: 0.9 }, { x: lot.x - half, z: lot.z + s, r: 0.9 }, { x: lot.x + half, z: lot.z + s, r: 0.9 });
        if (Math.abs(s) > 2.6) col.push({ x: lot.x + s, z: lot.z + half - 0.6, r: 0.9 });
      }
      for (let s = -Wt / 2 + 1; s <= Wt / 2 - 1; s += 1.6) col.push({ x: lot.x + s, z: lot.z + Wt / 2 - 0.6, r: 0.9 }); // la fachada (detrás del portón)
      col.push({ x: lot.x - 2.1, z: lot.z + Wt / 2 + 0.6, r: 0.45 }, { x: lot.x + 2.1, z: lot.z + Wt / 2 + 0.5, r: 0.45 });
      towers.push({ x: lot.x, z: lot.z, W: Wt, floors, height: 0.3 + floors * FLOOR_H + 4, door: new THREE.Vector3(lot.x, 0.26, lot.z + Wt / 2 + 1.6) });
    } else if (what === 'shacks') {
      for (const [dx, dz] of [[-5, -4.5], [5, -4.5], [-5, 5], [5, 5]]) {
        const h = T.house(r);
        const facing = dz < 0 ? -1 : 1;
        h.group.position.set(lot.x + dx, 0.26, lot.z + dz);
        h.group.rotation.y = facing < 0 ? Math.PI : 0;
        group.add(h.group);
        for (const ox of [-1.8, 0, 1.8]) col.push({ x: lot.x + dx + ox, z: lot.z + dz, r: 1.4 });
        col.push({ x: lot.x + dx - 2.9 * facing, z: lot.z + dz + 0.2 * facing, r: 0.5 });
      }
    } else {
      const g = T.facility(lot, r, Number(what.slice(3)), animated, col);
      group.add(g);
    }
  });

  // trastos y coches aparcados en los márgenes de las calles
  const parked = [];
  for (let k = 0; k < 7; k++) {
    const vert = r() < 0.5;
    const a = Math.floor(r() * ((vert ? n : m) + 1));
    const along = (r() - 0.5) * ((vert ? D : W) - P);
    const side = r() < 0.5 ? -1 : 1;
    const x = vert ? roadX(a) + side * (ROAD / 2 - 0.9) : along, z = vert ? along : roadZ(a) + side * (ROAD / 2 - 0.9);
    if (parked.some((p) => Math.hypot(p.position.x - x, p.position.z - z) < 8)) continue;
    // lejos de los cruces
    const near = (v, f, kk) => { for (let q = 0; q <= kk; q++) if (Math.abs(v - f(q)) < ROAD) return true; return false; };
    if (vert ? near(z, roadZ, m) : near(x, roadX, n)) continue;
    const v = makeVehicle(rng(seed + k * 31));
    v.position.set(x, T.vehicleY, z);
    v.rotation.y = vert ? (side > 0 ? Math.PI : 0) : (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    v.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(v);
    parked.push(v);
  }

  const bounds = { minX: -sw / 2, maxX: sw / 2, minZ: -sd / 2, maxZ: sd / 2 };
  const exits = [];
  for (let k = 0; k <= n; k++) exits.push({ x: roadX(k), z: bounds.minZ, dx: 0, dz: -1 }, { x: roadX(k), z: bounds.maxZ, dx: 0, dz: 1 });
  for (let k = 0; k <= m; k++) exits.push({ x: bounds.minX, z: roadZ(k), dx: -1, dz: 0 }, { x: bounds.maxX, z: roadZ(k), dx: 1, dz: 0 });
  // puntos de aparición: cruces de las calles del fortín (mirando a +z) y las puertas (mirando hacia fuera)
  const spawnPoints = [];
  for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) spawnPoints.push({ x: roadX(a), z: roadZ(b), heading: 0, kind: 'cross' });
  for (const e of exits) spawnPoints.push({ x: e.x - e.dx * 3, z: e.z - e.dz * 3, heading: Math.atan2(e.dx, e.dz), kind: 'gate' });

  const inside = (x, z) => x > bounds.minX && x < bounds.maxX && z > bounds.minZ && z < bounds.maxZ;
  const onRoad = (x, z) => {
    for (let k = 0; k <= n; k++) if (Math.abs(x - roadX(k)) < ROAD / 2 && Math.abs(z) < D / 2 + ROAD / 2) return true;
    for (let k = 0; k <= m; k++) if (Math.abs(z - roadZ(k)) < ROAD / 2 && Math.abs(x) < W / 2 + ROAD / 2) return true;
    return false;
  };
  const onLot = (x, z) => {
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (Math.abs(x - lotX(i)) < LOT / 2 && Math.abs(z - lotZ(j)) < LOT / 2) return true;
    return false;
  };
  // suelo del fortín: 0,26 en los solares, 0,06 en las calles, la arena (0) en el margen
  const groundY = (x, z) => (onLot(x, z) ? 0.26 : onRoad(x, z) ? 0.06 : 0);

  // colisiones en una rejilla de 16 m
  const G = 16, grid = new Map();
  for (const c of col) {
    const k = Math.floor(c.x / G) + ',' + Math.floor(c.z / G);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(c);
  }
  const _near = [];
  function obstacles(x, z, radius = 3) {
    _near.length = 0;
    const R = radius + 3;
    for (let i = Math.floor((x - R) / G); i <= Math.floor((x + R) / G); i++) for (let j = Math.floor((z - R) / G); j <= Math.floor((z + R) / G); j++) {
      const a = grid.get(i + ',' + j);
      if (a) for (const o of a) if (Math.abs(o.x - x) < radius + o.r && Math.abs(o.z - z) < radius + o.r) _near.push(o);
    }
    for (const v of parked) if (v.visible && Math.abs(v.position.x - x) < radius + 2 && Math.abs(v.position.z - z) < radius + 2) _near.push({ x: v.position.x, z: v.position.z, r: 1.7 });
    return _near.slice();
  }

  let time = 0;
  function update(dt) { time += dt; for (const fn of animated) fn(dt, time); }

  return {
    group, bounds, exits, gates, colliders: col, spawnPoints, center: new THREE.Vector3(0, 0.26, 0), towers, parked,
    n, m, W, D, sw, sd, roadX, roadZ, lotX, lotZ, inside, onRoad, groundY, obstacles, update,
  };
}

// el mundo entero: fortín + desierto + aspecto (luces, cielo, bloom)
export function createWasteland({ scene = null, seed = 1234 } = {}) {
  const hub = createHub({ seed });
  const raw = createWorld({ scene, theme: 'wasteland', bounds: hub.bounds, exits: hub.exits, seed });
  const group = new THREE.Group();
  group.name = 'wasteland';
  group.add(hub.group, raw.group);
  if (scene) scene.add(group);

  const world = {
    group,
    stats: raw.stats,
    theme: 'wasteland',
    water: null,
    heightAt: (x, z) => (hub.inside(x, z) ? hub.groundY(x, z) : raw.heightAt(x, z)),
    surfaceAt: (x, z) => (hub.inside(x, z) ? (hub.onRoad(x, z) ? 'road' : 'ground') : raw.surfaceAt(x, z)),
    obstacles(x, z, radius = 3) {
      const out = raw.obstacles(x, z, radius);
      const b = hub.bounds;
      if (x > b.minX - radius - 6 && x < b.maxX + radius + 6 && z > b.minZ - radius - 6 && z < b.maxZ + radius + 6) for (const o of hub.obstacles(x, z, radius)) out.push(o);
      return out;
    },
    roadsNear: (x, z, rad) => raw.roadsNear(x, z, rad),
    nearestRoad: (x, z) => raw.nearestRoad(x, z),
    warm: (x, z, ms) => raw.warm(x, z, ms),
    update(x, z, dt = 0.016) { raw.update(x, z, dt); hub.update(dt); },
    get chunkCount() { return raw.chunkCount; },
    dispose() { raw.dispose(); },
    _raw: raw,
  };

  // ---------- aspecto: se aplica sobre las luces y el bloom de quien lo integra ----------
  let saved = null, sky = null;
  function applyLook({ renderer, hemi, rim, sun, bloom, camera, scene: sc = scene, hide = [] } = {}) {
    if (saved) restoreLook();
    saved = { hide: hide.filter(Boolean).map((o) => [o, o.visible]) };
    if (renderer) { saved.exposure = renderer.toneMappingExposure; renderer.toneMappingExposure = T.lights.exposure ?? 1; }
    if (hemi) { saved.hemi = [hemi.color.getHex(), hemi.groundColor.getHex(), hemi.intensity]; hemi.color.set(T.lights.hemi[0]); hemi.groundColor.set(T.lights.hemi[1]); hemi.intensity = T.lights.hemi[2]; }
    if (rim) { saved.rim = [rim.color.getHex(), rim.intensity]; rim.color.set(T.lights.rim[0]); rim.intensity = T.lights.rim[1]; }
    if (sun) { saved.sun = [sun.color.getHex(), sun.intensity]; sun.color.set(T.lights.sun[0]); sun.intensity = T.lights.sun[1]; }
    if (bloom) { saved.bloom = [bloom.strength, bloom.radius, bloom.threshold]; [bloom.strength, bloom.radius, bloom.threshold] = T.bloom; }
    if (sc) { saved.fog = sc.fog; saved.bg = sc.background; sc.fog = null; }
    saved.css = document.body.style.getPropertyValue('background');
    saved.cssPrio = document.body.style.getPropertyPriority('background');
    document.body.style.setProperty('background', T.css, 'important');
    for (const [o] of saved.hide) o.visible = false;
    if (camera) { sky = T.backdrop(); camera.add(sky.group); saved.camera = camera; }
    saved.scene = sc;
  }
  function restoreLook({ renderer, hemi, rim, sun, bloom } = {}) {
    if (!saved) return;
    const s = saved;
    saved = null;
    if (renderer && s.exposure != null) renderer.toneMappingExposure = s.exposure;
    if (hemi && s.hemi) { hemi.color.set(s.hemi[0]); hemi.groundColor.set(s.hemi[1]); hemi.intensity = s.hemi[2]; }
    if (rim && s.rim) { rim.color.set(s.rim[0]); rim.intensity = s.rim[1]; }
    if (sun && s.sun) { sun.color.set(s.sun[0]); sun.intensity = s.sun[1]; }
    if (bloom && s.bloom) [bloom.strength, bloom.radius, bloom.threshold] = s.bloom;
    if (s.scene) { s.scene.fog = s.fog; s.scene.background = s.bg; }
    document.body.style.setProperty('background', s.css, s.cssPrio);
    for (const [o, v] of s.hide) o.visible = v;
    if (sky) { s.camera?.remove(sky.group); sky.dispose?.(); sky = null; }
  }
  // applyLook guarda los valores de los objetos que le pasas; restoreLook necesita los mismos objetos
  let lookTargets = null;
  const apply = (targets = {}) => { lookTargets = targets; applyLook(targets); };
  const restore = () => restoreLook(lookTargets || {});

  function update(x, z, dt = 0.016, { zoom = 1, halfHeight = 260 } = {}) {
    world.update(x, z, dt);
    sky?.update(dt, zoom, halfHeight);
  }

  function dispose() {
    restore();
    world.dispose();
    group.parent?.remove(group);
    hub.group.traverse((o) => { if (o.isMesh && o.geometry && !o.geometry.parameters) o.geometry.dispose(); });
  }

  return { T, hub, world, group, update, applyLook: apply, restoreLook: restore, dispose, CHUNK };
}
