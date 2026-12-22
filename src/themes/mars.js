// Estilo «Marte»: una colonia en el regolito rojo. Terreno con cráteres, mesetas y un volcán
// a lo lejos, remolinos de polvo, módulos de composite con bandas naranjas, rovers de seis ruedas,
// cúpulas habitables, invernaderos, granjas solares, perforadoras de hielo y un cohete que despega.
import * as THREE from 'three';
import { mat, at, pick, neon, neonBox, rng } from '../kit.js';
import { Baker, boxGeo, cylGeo, icoGeo, coneGeo, inst } from './urban/parts.js';
import { MARS } from './mars/palette.js';
import { createTerrain, scatterRocks, dustMotes, dustDevil } from './mars/terrain.js';
import { panelTex, padTex, roadTex, crossTex, landingTex, solarTex, glowTex, dustCloudTex, repeated } from './mars/textures.js';
import { windowRing } from './space.js';

const LOT = 22, ROAD = 6;
const padMats = [];
const texMat = (tex, rx, ry, extra = {}) => new THREE.MeshStandardMaterial({ map: repeated(tex, rx, ry), roughness: 0.85, metalness: 0.05, ...extra });
const panelMat = (rx, ry, color = 0xffffff) => texMat(panelTex(), rx, ry, { color });

// cielo de Marte: calima, sol pequeño y pálido, Fobos y Deimos
function createMarsSky() {
  const group = new THREE.Group();
  group.position.z = -4500;
  const r = rng(77);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('marsSun', [[0, 'rgba(255,250,235,1)'], [0.12, 'rgba(255,240,210,.95)'], [0.3, 'rgba(255,200,150,.35)'], [1, 'rgba(255,180,120,0)']]), transparent: true, depthWrite: false, fog: false }));
  sun.position.set(320, 170, 0);
  sun.scale.set(150, 150, 1);
  group.add(sun);
  for (const [x, y, s, c] of [[-300, 210, 16, 0x8a7a6a], [-170, 250, 8, 0x9a8a7a]]) {
    const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), new THREE.MeshBasicMaterial({ color: c, fog: false }));
    moon.position.set(x, y, -20);
    moon.scale.set(1.3, 0.9, 1);
    group.add(moon);
  }
  const clouds = [];
  const tex = dustCloudTex();
  for (let i = 0; i < 12; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.35 + r() * 0.3, fog: false }));
    sp.position.set((r() - 0.5) * 1100, -60 + r() * 260, 10);
    const s = 160 + r() * 260;
    sp.scale.set(s, s * 0.35, 1);
    group.add(sp);
    clouds.push({ sp, v: 3 + r() * 5 });
  }
  return {
    group,
    update(dt, zoom, halfHeight = 260) {
      group.scale.setScalar(halfHeight / 260 / zoom);
      for (const c of clouds) { c.sp.position.x += c.v * dt; if (c.sp.position.x > 620) c.sp.position.x = -620; }
    },
  };
}

function rover(r) {
  const g = new THREE.Group();
  const b = new Baker();
  const body = pick([MARS.hab, MARS.hab, MARS.habBeige, MARS.habOrange], r);
  for (const z of [-1.1, 0, 1.1]) for (const s of [-1, 1]) {
    b.cyl(0.38, 0.38, 0.32, 10, 0x2a2624, s * 0.92, 0.38, z, 0, 0, Math.PI / 2);
    b.cyl(0.2, 0.2, 0.34, 8, MARS.metal, s * 0.92, 0.38, z, 0, 0, Math.PI / 2);
    b.box(0.08, 0.08, 0.5, MARS.metalDark, s * 0.72, 0.55, z);
  }
  b.box(1.5, 0.3, 3.2, MARS.habDark, 0, 0.7, 0);
  b.box(1.45, 0.75, 2.0, body, 0, 1.2, -0.35);
  b.box(1.4, 0.55, 0.9, body, 0, 1.08, 1.05);
  b.box(1.3, 0.38, 0.06, MARS.glassDark, 0, 1.25, 1.52, -0.35);
  for (const s of [-1, 1]) b.box(0.04, 0.32, 1.2, MARS.glassDark, s * 0.735, 1.3, -0.3);
  b.box(1.47, 0.12, 2.02, MARS.habOrange, 0, 1.05, -0.35);
  // panel solar inclinado y antena
  b.box(1.7, 0.05, 1.5, MARS.solar, 0, 1.75, -0.6, 0.12);
  b.cyl(0.02, 0.02, 1.0, 4, MARS.metal, -0.55, 2.0, 0.6);
  b.add(icoGeo(0.07, 0), MARS.red, -0.55, 2.52, 0.6);
  const g2 = b.mesh();
  g.add(g2);
  for (const s of [-1, 1]) { const l = new THREE.Mesh(boxGeo(0.22, 0.1, 0.04), neon(MARS.ice, 2.6)); l.position.set(s * 0.5, 0.9, 1.52); g.add(l); }
  return g;
}

function hab(r) {
  const g = new THREE.Group();
  const b = new Baker();
  const accent = pick(MARS.accents, r);
  // berma de sacos de regolito
  b.cyl(3.0, 3.2, 0.5, 14, MARS.compacted, 0, 0.25, 0);
  b.cyl(2.5, 2.6, 1.2, 16, MARS.hab, 0, 1.0, 0);
  b.add(new THREE.SphereGeometry(2.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), MARS.hab, 0, 1.6, 0);
  b.cyl(2.53, 2.53, 0.22, 16, MARS.habOrange, 0, 1.55, 0);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; b.box(0.06, 2.2, 0.06, MARS.habMid, Math.cos(a) * 2.2, 2.6, Math.sin(a) * 2.2, Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7); }
  // esclusa hacia +z
  b.box(1.4, 1.9, 1.3, MARS.habBeige, 0, 1.15, 2.55);
  b.box(1.0, 1.55, 0.06, MARS.habDark, 0, 1.0, 3.22);
  b.box(1.42, 0.14, 1.32, MARS.habOrange, 0, 2.15, 2.55);
  b.box(1.2, 0.04, 1.6, MARS.metalDark, 0, 0.27, 3.9);
  // depósito de oxígeno y antena
  b.cyl(0.35, 0.35, 1.4, 8, 0xe8e8e8, 2.6, 0.95, -1.0);
  b.cyl(0.03, 0.03, 1.6, 4, MARS.metal, -1.2, 4.5, 0);
  g.add(b.mesh());
  const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.1), neon(accent, 3));
  tip.position.set(-1.2, 5.35, 0);
  g.add(tip);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1a1412, emissive: 0xffc27a, emissiveIntensity: 0, roughness: 0.2 });
  for (const a of [0.85, -0.85, Math.PI]) {
    const w = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16), winMat);
    w.position.set(Math.sin(a) * 2.53, 1.0, Math.cos(a) * 2.53);
    w.rotation.y = a;
    g.add(w);
  }
  return { group: g, winMat, residents: new Set() };
}

function plantPod(r, s = 1) {
  const b = new Baker();
  b.cyl(0.7 * s, 0.8 * s, 0.4 * s, 10, MARS.habDark, 0, 0.2 * s, 0);
  for (let k = 0; k < 3; k++) b.add(icoGeo(0.35 * s, 0), pick([0x5fae5a, 0x77c26a, 0x4c9a52], r), (r() - 0.5) * 0.5 * s, 0.6 * s + k * 0.15 * s, (r() - 0.5) * 0.5 * s);
  const g = new THREE.Group();
  g.add(b.mesh());
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.75 * s, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffe6d0, transparent: true, opacity: 0.25, roughness: 0.05, depthWrite: false }));
  dome.position.y = 0.4 * s;
  g.add(dome);
  return g;
}

function rocket() {
  const b = new Baker();
  b.cyl(1.1, 1.1, 9, 16, 0xdedad2, 0, 5.2, 0);
  b.add(coneGeo(1.1, 3, 16), 0xdedad2, 0, 11.2, 0);
  b.cyl(1.12, 1.12, 0.5, 16, MARS.habOrange, 0, 8.6, 0);
  b.cyl(1.12, 1.12, 0.3, 16, MARS.habDark, 0, 2.4, 0);
  for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + Math.PI / 4; b.box(0.12, 2.2, 1.2, MARS.habDark, Math.cos(a) * 1.4, 1.5, Math.sin(a) * 1.4, 0, -a); }
  for (let k = 0; k < 3; k++) b.cyl(0.35, 0.5, 0.7, 10, MARS.metalDark, Math.cos(k * 2.1) * 0.5, 0.45, Math.sin(k * 2.1) * 0.5);
  b.box(0.5, 0.5, 0.06, MARS.glassDark, 0, 9.4, 1.1);
  const g = new THREE.Group();
  g.add(b.mesh());
  const flame = new THREE.Mesh(coneGeo(0.9, 4, 10), neon(0xffb56b, 3.4, 0.85));
  flame.rotation.x = Math.PI;
  flame.position.y = -2;
  flame.visible = false;
  g.add(flame);
  g.userData.flame = flame;
  return g;
}

function createFacility(lot, r, idx, animated) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const b = new Baker();
  const kind = idx % 5;
  if (kind === 0) {
    // plataforma de lanzamiento: un cohete que despega y vuelve
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 8.8, 0.2, 24), [mat(MARS.metalDark), texMat(landingTex(), 1, 1), mat(MARS.metalDark)]);
    pad.position.y = 0.1;
    g.add(pad);
    b.box(1.2, 14, 1.2, MARS.metalDark, -6, 7, -2);
    for (let y = 2; y < 14; y += 2.2) b.box(2.4, 0.15, 0.15, MARS.metal, -4.9, y, -2);
    const ship = rocket();
    g.add(ship);
    const lights = [];
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const l = new THREE.Mesh(new THREE.OctahedronGeometry(0.18), neon(MARS.beacon, 3)); l.position.set(Math.cos(a) * 8.9, 0.35, Math.sin(a) * 8.9); g.add(l); lights.push(l); }
    const ph = r() * 40;
    animated.push((dt, t) => {
      const k = ((t + ph) % 40) / 40;
      let y = 0.2;
      if (k > 0.5 && k < 0.95) { const u = (k - 0.5) / 0.45; y = 0.2 + Math.sin(u * Math.PI) ** 1.5 * 60; }
      ship.position.y = y;
      ship.userData.flame.visible = y > 0.3;
      ship.userData.flame.scale.y = 0.8 + Math.sin(t * 30) * 0.2;
      lights.forEach((l, i) => { l.visible = k < 0.5 || Math.floor(t * 5 + i) % 2 === 0; });
    });
  } else if (kind === 1) {
    // invernadero: cúpula de cristal con hileras de cultivo
    b.cyl(8, 8.2, 0.5, 24, MARS.habBeige, 0, 0.25, 0);
    b.cyl(7.6, 7.6, 0.06, 24, 0x4a3226, 0, 0.52, 0);
    for (let i = -3; i <= 3; i++) {
      const len = Math.sqrt(Math.max(0, 49 - (i * 1.8) ** 2)) * 1.8;
      b.box(0.9, 0.35, len, MARS.habDark, i * 1.8, 0.7, 0);
      for (let z = -len / 2 + 0.4; z < len / 2; z += 0.7) b.add(icoGeo(0.3, 0), pick([0x5fae5a, 0x77c26a, 0x4c9a52, 0x8fcf6a], r), i * 1.8, 1.05, z);
    }
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7.8, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffe8d4, transparent: true, opacity: 0.2, roughness: 0.05, metalness: 0.1, depthWrite: false }));
    dome.position.y = 0.5;
    g.add(dome);
    const frame = new THREE.Mesh(new THREE.SphereGeometry(7.82, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf4e3c3, wireframe: true, transparent: true, opacity: 0.45 }));
    frame.position.y = 0.5;
    g.add(frame);
    const grow = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.1, 4, 48), neon(0xff5fd2, 2));
    grow.rotation.x = Math.PI / 2;
    grow.position.y = 3.2;
    g.add(grow);
    animated.push((dt, t) => { grow.material.color.setRGB(1.6 + Math.sin(t) * 0.3, 0.6, 1.6); });
  } else if (kind === 2) {
    // granja solar con baterías
    const sm = texMat(solarTex(), 3, 1.5, { metalness: 0.6, roughness: 0.25 });
    for (let row = 0; row < 4; row++) for (let col = 0; col < 2; col++) {
      const x = -4.5 + col * 8, z = -7 + row * 4.4;
      b.box(0.15, 1.2, 0.15, MARS.metal, x, 0.6, z);
      const p = new THREE.Mesh(boxGeo(6.6, 0.08, 2.8), sm);
      p.position.set(x, 1.3, z);
      p.rotation.x = -0.35;
      p.castShadow = true;
      g.add(p);
    }
    for (let i = 0; i < 3; i++) { b.box(1.6, 1.4, 1.0, MARS.hab, 8, 0.7, -5 + i * 1.4); b.box(1.62, 0.12, 1.02, MARS.habOrange, 8, 1.2, -5 + i * 1.4); }
  } else if (kind === 3) {
    // perforadora de hielo: torre, cabezal que sube y baja, tubería y tanques
    b.box(7, 0.3, 7, MARS.metalDark, -3, 0.15, -3);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.25, 11, 0.25, MARS.habOrange, -3 + sx * 1.6, 5.5, -3 + sz * 1.6, sz * 0.1, 0, -sx * 0.1);
    for (let y = 2; y < 11; y += 2.5) b.box(3.4, 0.12, 3.4, MARS.metal, -3, y, -3);
    const head = new THREE.Group();
    head.add(at(new THREE.Mesh(boxGeo(1.4, 1.2, 1.4), mat(MARS.hab)), 0, 0, 0));
    head.add(at(new THREE.Mesh(cylGeo(0.18, 0.18, 6, 6), mat(MARS.metal)), 0, -3.5, 0));
    head.position.set(-3, 8, -3);
    g.add(head);
    animated.push((dt, t) => { head.position.y = 6.5 + Math.sin(t * 0.6) * 2; head.rotation.y += dt * 2; });
    for (const [x, z] of [[4.5, -4.5], [4.5, 0], [4.5, 4.5]]) {
      b.cyl(1.4, 1.4, 3, 12, 0xe4ecf2, x, 1.5, z);
      b.add(new THREE.SphereGeometry(1.4, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xe4ecf2, x, 3, z);
      b.cyl(1.42, 1.42, 0.2, 12, 0x6fb0ff, x, 2.2, z);
    }
    b.cyl(0.18, 0.18, 9, 6, MARS.metal, 1.2, 0.5, -1.5, 0, 0, Math.PI / 2);
    b.cyl(0.18, 0.18, 9, 6, MARS.metal, 4.5, 0.5, 0, Math.PI / 2);
  } else {
    // mástil de comunicaciones y parabólica
    b.cyl(0.5, 1.0, 16, 6, MARS.hab, 0, 8, 0);
    for (let y = 4; y < 16; y += 4) b.cyl(1.0, 1.0, 0.3, 8, MARS.habOrange, 0, y, 0);
    const dish = new THREE.Group();
    dish.position.set(5, 0, 4);
    dish.add(at(new THREE.Mesh(cylGeo(0.4, 0.8, 3, 8), mat(MARS.habDark)), 0, 1.5, 0));
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(3, 16, 8, 0, Math.PI * 2, 0, Math.PI / 3.2), mat(MARS.hab, { side: THREE.DoubleSide }));
    bowl.rotation.x = Math.PI * 0.7;
    bowl.position.y = 4;
    dish.add(bowl);
    g.add(dish);
    animated.push((dt) => { dish.rotation.y += dt * 0.2; });
    const blink = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), neon(MARS.red, 3));
    blink.position.y = 16.4;
    g.add(blink);
    animated.push((dt, t) => { blink.visible = Math.floor(t * 1.5) % 2 === 0; });
    for (let i = 0; i < 4; i++) { const p = plantPod(r, 1.2); p.position.set(-6 + i * 1.8, 0, 7); g.add(p); }
  }
  if (b.parts.length) g.add(b.mesh());
  return g;
}

export default {
  id: 'mars',
  name: 'Marte',
  icon: 'rocket',
  css: 'linear-gradient(180deg, #b8714a 0%, #d79a6c 40%, #ecc29a 75%, #f3d6b4 100%)',
  lights: { hemi: [0xffd6b0, 0x7a3a20, 1.15], rim: [0x9fc8ff, 0.4], sun: [0xffe6cc, 2.6], exposure: 1.0 },
  bloom: [0.55, 0.5, 0.9],
  fog: null,
  backdrop: createMarsSky,
  vehicleY: 0.08,
  hover: false,
  vehicleSpeed: 7,
  accents: MARS.accents,

  ground(ctx) {
    const { group, r, animated } = ctx;
    const T = createTerrain(ctx);
    group.add(T.mesh);
    group.add(scatterRocks(T, r));
    const motes = dustMotes(ctx, r);
    group.add(motes.points);
    animated.push(motes.update);
    for (let i = 0; i < 2; i++) {
      const dd = dustDevil(T, r, i * Math.PI);
      group.add(dd.group);
      animated.push(dd.update);
    }
  },

  // borde: perímetro de la colonia. Una cresta de rocas fuera, una valla de postes con balizas
  // rojas que parpadean y torres de antena en las esquinas. No se sale.
  boundary(ctx) {
    const { group, sw, sd, r, animated } = ctx;
    const hx = sw / 2 - 0.5, hz = sd / 2 - 0.5;
    const posts = [], beacons = [], rails = [];
    for (let x = -hx; x <= hx + 0.01; x += 5) posts.push([x, 0.9, hz], [x, 0.9, -hz]);
    for (let z = -hz + 5; z <= hz - 5; z += 5) posts.push([hx, 0.9, z], [-hx, 0.9, z]);
    posts.forEach(([x, , z], i) => { if (i % 4 === 0) beacons.push([x, 1.95, z]); });
    for (const y of [0.6, 1.3]) {
      rails.push([0, y, hz, 0, sw - 1, 1, 1], [0, y, -hz, 0, sw - 1, 1, 1], [hx, y, 0, Math.PI / 2, sd - 1, 1, 1], [-hx, y, 0, Math.PI / 2, sd - 1, 1, 1]);
    }
    group.add(inst(boxGeo(0.18, 1.8, 0.18), mat(MARS.habDark, { metalness: 0.4, roughness: 0.5 }), posts));
    group.add(inst(boxGeo(1, 0.08, 0.08), mat(MARS.habOrange), rails));
    const bIm = inst(boxGeo(0.22, 0.22, 0.22), neon(MARS.red, 3), beacons);
    group.add(bIm);
    // cresta de rocas fuera de la valla
    const rocks = [];
    const ring = (n, f) => { for (let i = 0; i < n; i++) rocks.push(f(i / n)); };
    const per = 2 * (sw + sd);
    ring(Math.round(per / 2.2), (k) => {
      const s = k * per;
      const out = 3 + r() * 6, h = 1.2 + r() * 3.2;
      let x, z;
      if (s < sw) { x = -sw / 2 + s; z = sd / 2 + out; } else if (s < sw + sd) { x = sw / 2 + out; z = sd / 2 - (s - sw); } else if (s < 2 * sw + sd) { x = sw / 2 - (s - sw - sd); z = -sd / 2 - out; } else { x = -sw / 2 - out; z = -sd / 2 + (s - 2 * sw - sd); }
      return [x, h * 0.3, z, r() * 6, 1.2 + r() * 1.6, h, 1.2 + r() * 1.6, r() * 0.5, r() * 0.5];
    });
    const rockIm = inst(new THREE.DodecahedronGeometry(1, 0), mat(MARS.rock, { flatShading: true }), rocks, { shadow: true });
    const cols = rocks.map(() => pick([MARS.rock, MARS.rockDark, MARS.regolithDark, MARS.strata[0]], r));
    cols.forEach((c, i) => rockIm.setColorAt(i, new THREE.Color(c)));
    group.add(rockIm);
    // torres de antena en las esquinas
    const b = new Baker();
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = sx * (sw / 2 + 4), z = sz * (sd / 2 + 4);
      b.box(2.4, 0.5, 2.4, MARS.habDark, x, 0.25, z);
      for (const [a, c] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) b.cyl(0.08, 0.12, 14, 5, MARS.metal, x + a * (1 - 0.0), 7, z + c);
      for (let y = 2; y < 14; y += 2.5) b.box(1.4, 0.08, 1.4, MARS.metal, x, y, z);
      b.cyl(1.0, 0.2, 0.5, 10, MARS.hab, x, 14.3, z, 0.5);
    }
    group.add(b.mesh());
    let on = true, acc = 0;
    animated.push((dt) => { acc += dt; if (acc > 0.6) { acc = 0; on = !on; bIm.visible = on; } });
  },

  roads(ctx) {
    const { group, n, m, W, D, roadX, roadZ } = ctx;
    const rt = roadTex();
    for (let k = 0; k <= n; k++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, D + ROAD).rotateX(-Math.PI / 2), texMat(rt, 1, (D + ROAD) / 24, { roughness: 1 }));
      p.position.set(roadX(k), 0.06, 0);
      p.receiveShadow = true;
      group.add(p);
    }
    for (let k = 0; k <= m; k++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, W + ROAD).rotateX(-Math.PI / 2), texMat(rt, 1, (W + ROAD) / 24, { roughness: 1 }));
      p.position.set(0, 0.061, roadZ(k));
      p.rotation.y = Math.PI / 2;
      p.receiveShadow = true;
      group.add(p);
    }
    const cm = texMat(crossTex(), 1, 1, { roughness: 1 });
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, ROAD).rotateX(-Math.PI / 2), cm);
      c.position.set(roadX(a), 0.065, roadZ(b));
      group.add(c);
    }
    // balizas bajas en los bordes de las calles
    const studs = [];
    for (let k = 0; k <= n; k++) for (let z = -D / 2; z <= D / 2; z += 7) for (const s of [-1, 1]) studs.push([roadX(k) + s * (ROAD / 2 - 0.2), 0.12, z]);
    for (let k = 0; k <= m; k++) for (let x = -W / 2; x <= W / 2; x += 7) for (const s of [-1, 1]) studs.push([x, 0.12, roadZ(k) + s * (ROAD / 2 - 0.2)]);
    group.add(inst(boxGeo(0.18, 0.1, 0.18), neon(MARS.beacon, 1.6), studs));
  },

  lot(ctx, x, z, residential) {
    const g = ctx.group;
    g.add(at(new THREE.Mesh(boxGeo(LOT + 0.02, 0.22, LOT + 0.02), mat(MARS.metalDark, { metalness: 0.4, roughness: 0.6 })), x, 0.11, z));
    const pad = new THREE.Mesh(boxGeo(LOT - 0.6, 0.265, LOT - 0.6), mat(MARS.compacted));
    pad.position.set(x, 0.1325, z);
    pad.receiveShadow = true;
    g.add(pad);
    // la cara de arriba con su textura, aparte (así todos los solares se juntan en una malla)
    (padMats[residential ? 1 : 0] ||= texMat(padTex(residential), 1, 1, { roughness: 1 }));
    const top = new THREE.Mesh(new THREE.PlaneGeometry(LOT - 0.6, LOT - 0.6).rotateX(-Math.PI / 2), padMats[residential ? 1 : 0]);
    top.position.set(x, 0.2655, z);
    top.receiveShadow = true;
    g.add(top);
  },

  lamps(ctx) {
    const { group, n, m, W, D, roadX, roadZ } = ctx;
    const lamps = [];
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a) + ROAD / 2 + 0.55, z = roadZ(b) + ROAD / 2 + 0.55;
      if (x > W / 2 || z > D / 2) continue;
      const lamp = new THREE.Group();
      const bk = new Baker();
      bk.box(0.5, 0.3, 0.5, MARS.habDark, 0, 0.15, 0);
      bk.cyl(0.08, 0.12, 3.6, 6, MARS.hab, 0, 1.9, 0);
      bk.box(0.9, 0.25, 0.35, MARS.habDark, 0, 3.6, 0);
      lamp.add(bk.mesh());
      const fl = new THREE.Mesh(boxGeo(0.8, 0.05, 0.28), neon(0xffe2c0, 2));
      fl.position.y = 3.46;
      lamp.add(fl);
      const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), neon((a + b) % 2 ? MARS.beacon : 0x3fd6c8, 2.6));
      tip.position.y = 3.9;
      lamp.add(tip);
      lamp.position.set(x, 0.26, z);
      group.add(lamp);
      lamps.push(lamp);
    }
    return lamps;
  },

  house: hab,
  vehicle: (r) => rover(r),
  facility: createFacility,
  tree: (r, s = 1) => plantPod(r, s),

  decorateLot(group, lot, W, r) {
    const g = new THREE.Group();
    g.position.set(lot.x, 0.26, lot.z);
    const b = new Baker();
    const free = (LOT - 0.6) / 2;
    const pathLen = free - W / 2;
    if (pathLen > 0.2) {
      b.box(2.4, 0.05, pathLen, MARS.metalDark, 0, 0.025, W / 2 + pathLen / 2);
      for (let z = 0.6; z < pathLen; z += 1.4) for (const s of [-1, 1]) b.box(0.12, 0.08, 0.5, MARS.habOrange, s * 1.25, 0.05, W / 2 + z);
    }
    if (pathLen >= 1.6) {
      const o = W / 2 + pathLen / 2;
      for (let i = 0; i < 8; i++) {
        const side = Math.floor(r() * 4);
        const t = (r() - 0.5) * (LOT - 4);
        const x = side < 2 ? t : (side === 2 ? -o : o);
        const z = side >= 2 ? t : (side === 0 ? -o : o);
        if (side === 1 && x > -2.4 && x < Math.max(3.7, W / 2 - 1.8) + 2.2) continue; // ni en la entrada ni tapando el cartel
        const k = r(), s = Math.min(1, pathLen / 3);
        if (k < 0.35) { const p = plantPod(r, s); p.position.set(x, 0, z); g.add(p); }
        else if (k < 0.7) {
          const nC = 1 + Math.floor(r() * 3);
          for (let c = 0; c < nC; c++) {
            const col = pick([MARS.hab, MARS.habBeige, MARS.habOrange, MARS.habMid], r);
            b.box(0.9 * s, 0.7 * s, 0.9 * s, col, x + c * 0.95 * s - 0.5, 0.35 * s, z);
          }
        } else {
          for (let c = 0; c < 3; c++) b.cyl(0.25 * s, 0.25 * s, 1.3 * s, 8, c === 1 ? 0x6fb0ff : 0xe8e8e8, x + c * 0.55 * s, 0.65 * s, z);
        }
      }
    }
    if (b.parts.length) g.add(b.mesh());
    group.add(g);
    return g;
  },

  // módulo de composite: paneles blancos, bandas naranjas, ventanas cálidas
  tower({ shell, W, floors, accent, r, FLOOR_H }) {
    const facade = pick([MARS.hab, MARS.hab, MARS.habBeige], r);
    const pm = panelMat(W / 4, FLOOR_H / 4 + 0.35, facade);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x1a1412, roughness: 0.15, metalness: 0.4, emissive: 0xffc27a, emissiveIntensity: 0.5 });
    const b = new Baker();
    b.box(W + 0.8, 0.3, W + 0.8, MARS.habDark, 0, 0.15, 0);
    for (let f = 0; f < floors; f++) {
      const y0 = 0.3 + f * FLOOR_H;
      shell.add(at(new THREE.Mesh(boxGeo(W, FLOOR_H, W), pm), 0, y0 + FLOOR_H / 2, 0));
      b.box(W + 0.16, 0.16, W + 0.16, f % 3 === 2 ? MARS.habOrange : MARS.habMid, 0, y0 + FLOOR_H, 0);
      if (f > 0) windowRing(shell, W, y0 + FLOOR_H * 0.55, FLOOR_H * 0.3, winMat, false);
    }
    const shellH = floors * FLOOR_H;
    if (floors > 0) {
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.6, shellH + 0.2, 0.6, MARS.habDark, sx * (W / 2), 0.3 + shellH / 2, sz * (W / 2));
      // esclusa de entrada
      b.box(2.6, 2.6, 1.2, MARS.habBeige, 0, 0.3 + 1.3, W / 2 + 0.6);
      b.box(1.8, 2.0, 0.06, MARS.habDark, 0, 0.3 + 1.0, W / 2 + 1.22);
      b.box(2.62, 0.18, 1.22, accent, 0, 0.3 + 2.5, W / 2 + 0.6);
      // tubos verticales por una fachada
      b.cyl(0.14, 0.14, shellH, 6, MARS.metal, W / 2 + 0.2, 0.3 + shellH / 2, -W / 4);
      b.cyl(0.14, 0.14, shellH, 6, MARS.habOrange, W / 2 + 0.2, 0.3 + shellH / 2, -W / 4 + 0.4);
    }
    if (b.parts.length) shell.add(b.mesh());
    if (floors > 0) shell.add(at(neonBox(1.9, 0.06, 0.08, accent, 2.2), 0, 0.3 + 2.1, W / 2 + 1.26));
    return { facade, lit: [winMat] };
  },

  glass: { color: 0xffd0a0, opacity: 0.2, emissive: 0x5a2a10 },
  officeWall(len, { OFFICE_H, WALL_T, facade, glassMat }) {
    const g = new THREE.Group();
    const low = 0.95, top = 0.45;
    g.add(at(new THREE.Mesh(boxGeo(len, low, WALL_T), mat(facade)), 0, low / 2, 0));
    g.add(at(new THREE.Mesh(boxGeo(len + 0.02, 0.1, WALL_T + 0.04), mat(MARS.habOrange)), 0, low, 0));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, OFFICE_H - low - top, 0.06), glassMat);
    glass.position.y = low + (OFFICE_H - low - top) / 2;
    g.add(glass);
    const nMul = Math.max(2, Math.floor(len / 2));
    for (let i = 1; i < nMul; i++) g.add(at(new THREE.Mesh(boxGeo(0.14, OFFICE_H - low - top, 0.18), mat(MARS.habDark)), -len / 2 + (len / nMul) * i, glass.position.y, 0));
    g.add(at(new THREE.Mesh(boxGeo(len, top, WALL_T), mat(facade)), 0, OFFICE_H - top / 2, 0));
    return g;
  },

  // tapa: placas solares, radiadores, antena con luz roja
  roof(lid, { W, r, accent }) {
    const b = new Baker();
    b.box(W + 0.3, 0.36, W + 0.3, MARS.habMid, 0, 0.18, 0);
    const rim = 0.3;
    for (const [w, d, x, z] of [[W + 0.3, 0.2, 0, W / 2 + 0.05], [W + 0.3, 0.2, 0, -W / 2 - 0.05], [0.2, W + 0.3, W / 2 + 0.05, 0], [0.2, W + 0.3, -W / 2 - 0.05, 0]]) b.box(w, rim, d, MARS.hab, x, 0.36 + rim / 2, z);
    b.box(W + 0.32, 0.08, W + 0.32, accent, 0, 0.05, 0);
    // radiadores
    for (let i = 0; i < 3; i++) b.box(0.08, 0.9, 2.2, 0xe4ecf2, W / 2 - 1.0 - i * 0.35, 0.81, -W / 4);
    b.box(1.4, 0.8, 1.2, MARS.hab, -W / 2 + 1.4, 0.76, -W / 2 + 1.3);
    b.box(1.42, 0.12, 1.22, MARS.habOrange, -W / 2 + 1.4, 1.1, -W / 2 + 1.3);
    b.cyl(0.03, 0.03, 2.4, 4, MARS.metal, W / 2 - 1, 1.56, W / 2 - 1.8);
    lid.add(b.mesh());
    const sm = texMat(solarTex(), 2, 1, { metalness: 0.6, roughness: 0.25 });
    const nP = Math.max(1, Math.floor((W - 2) / 2.6));
    for (let i = 0; i < nP; i++) {
      const p = new THREE.Mesh(boxGeo(W * 0.45, 0.06, 2.0), sm);
      p.position.set(-W / 10, 0.85, -W / 2 + 2.6 + i * 2.6);
      p.rotation.x = -0.3;
      if (p.position.z < W / 2 - 1.5) lid.add(p);
    }
    const red = new THREE.Mesh(new THREE.OctahedronGeometry(0.12), neon(MARS.red, 3));
    red.position.set(W / 2 - 1, 2.85, W / 2 - 1.8);
    lid.add(red);
    return new THREE.Vector3(-W / 2 + 0.9, 1.15, W / 2 - 0.9);
  },
};
