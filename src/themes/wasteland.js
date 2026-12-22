// «Páramo»: el aspecto del mundo aparte del modo juego (no es un estilo de la ciudad de agentes).
// Un desierto sin fin a la hora del sol bajo con un fortín de chatarra en el centro.
// Este módulo tiene la forma de un estilo (luces, cielo, bloom, vehicle(r)…) y además las piezas
// con las que se monta el fortín: calles de asfalto roto, aceras de planchas, torres de
// contenedores y fortines de chapa con pinchos, instalaciones, farolas de bidón ardiendo y la
// muralla con pórticos en cada salida. El conjunto lo arma src/themes/wasteland/world.js.
// Todo es original: nada sale de ninguna película.
import * as THREE from 'three';
import { mat, at, pick, neon, rng } from '../kit.js';
import { Baker, bakedMat, boxGeo, cylGeo, icoGeo, coneGeo, inst } from './urban/parts.js';
import { edgeRuns } from './urban.js';
import { windowRing } from './space.js';
import { WL } from './wasteland/palette.js';
import { roadTex, crossTex, crackedTex, corrugatedTex, containerTex, plankTex, plateTex, glowTex, dustTex, repeated } from './wasteland/textures.js';
import { makeVehicle } from './wasteland/vehicles.js';
import { xf, torusGeo, bakeDrum, bakeTyre, bakeTyreStack, bakeWreck, bakeScrapPile, bakeSkull, bakeWindPump, windRotorGeo, WINDPUMP_HUB, bakeDeadTree, bakeCactus, bakeScrub, bakeWatchtower } from './wasteland/props.js';

const LOT = 22, ROAD = 6;

// materiales con textura (cacheados por textura + color + repetición)
const texMats = new Map();
function texMat(tex, rx, ry, color = 0xffffff, extra = {}) {
  const k = `${tex.uuid}:${rx}:${ry}:${color}:${JSON.stringify(extra)}`;
  if (!texMats.has(k)) texMats.set(k, new THREE.MeshStandardMaterial({ map: repeated(tex, rx, ry), color, roughness: 0.85, metalness: 0.05, ...extra }));
  return texMats.get(k);
}
const corrMat = (color, rx = 1, ry = 1) => texMat(corrugatedTex(), rx, ry, color, { roughness: 0.7, metalness: 0.25 });
const contMat = (color, rx = 1, ry = 1) => texMat(containerTex(), rx, ry, color, { roughness: 0.7, metalness: 0.2 });
const ring = (col, x, z, rad) => col && col.push({ x, z, r: rad });
// contorno de un rectángulo con círculos (para colisiones de círculo contra paredes rectas)
function rectRing(col, x, z, w, d, rad = 0.8) {
  if (!col) return;
  const step = rad * 1.4;
  for (let s = -w / 2; s <= w / 2 + 0.01; s += step) { col.push({ x: x + s, z: z - d / 2, r: rad }, { x: x + s, z: z + d / 2, r: rad }); }
  for (let s = -d / 2 + step; s < d / 2; s += step) { col.push({ x: x - w / 2, z: z + s, r: rad }, { x: x + w / 2, z: z + s, r: rad }); }
}

// ---------- cielo: sol enorme y bajo, calima por bandas, columnas de humo y polvo que pasa ----------
function createSky() {
  const group = new THREE.Group();
  group.position.z = -4500;
  const r = rng(91);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('sunhalo', [[0, 'rgba(255,214,150,.9)'], [0.25, 'rgba(255,170,90,.45)'], [1, 'rgba(255,140,60,0)']]), transparent: true, depthWrite: false, fog: false }));
  halo.position.set(290, 40, -5);
  halo.scale.set(520, 520, 1);
  group.add(halo);
  const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('sundisc', [[0, 'rgba(255,248,225,1)'], [0.42, 'rgba(255,220,160,1)'], [0.5, 'rgba(255,190,120,.6)'], [1, 'rgba(255,160,90,0)']]), transparent: true, depthWrite: false, fog: false }));
  sun.position.set(290, 40, 0);
  sun.scale.set(130, 130, 1);
  group.add(sun);
  const tex = dustTex();
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: i % 2 ? 0xf3c48a : 0xe8a868, transparent: true, depthWrite: false, opacity: 0.5, fog: false }));
    sp.position.set((r() - 0.5) * 600, -40 + i * 30, 6);
    sp.scale.set(1400, 90, 1);
    group.add(sp);
  }
  // columnas de humo lejanas
  const smokeTex = glowTex('skysmoke', [[0, 'rgba(70,56,48,.6)'], [0.6, 'rgba(90,72,60,.25)'], [1, 'rgba(90,72,60,0)']], 128);
  const plumes = [];
  for (const [x, n] of [[-380, 7], [-140, 5], [460, 6]]) {
    for (let k = 0; k < n; k++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.7 - k * 0.07, fog: false }));
      sp.position.set(x + k * k * 2.2, -30 + k * 26, 3);
      const s = 30 + k * 16;
      sp.scale.set(s, s, 1);
      group.add(sp);
      plumes.push({ sp, x0: x, k });
    }
  }
  const clouds = [];
  for (let i = 0; i < 10; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffd9a8, transparent: true, depthWrite: false, opacity: 0.35 + r() * 0.3, fog: false }));
    sp.position.set((r() - 0.5) * 1100, 60 + r() * 220, 10);
    const s = 180 + r() * 260;
    sp.scale.set(s, s * 0.3, 1);
    group.add(sp);
    clouds.push({ sp, v: 3 + r() * 6 });
  }
  let t = 0;
  return {
    group,
    update(dt, zoom = 1, halfHeight = 260) {
      t += dt;
      group.scale.setScalar(halfHeight / 260 / zoom);
      for (const c of clouds) { c.sp.position.x += c.v * dt; if (c.sp.position.x > 620) c.sp.position.x = -620; }
      for (const p of plumes) p.sp.position.x = p.x0 + p.k * p.k * 2.2 + Math.sin(t * 0.3 + p.k) * p.k * 2;
    },
    dispose() { group.traverse((o) => o.material?.dispose?.()); },
  };
}

// ---------- fuego de bidón: llama de neón que parpadea ----------
export function flameMesh(s = 1) {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(coneGeo(0.26 * s, 0.75 * s, 6), neon(WL.fire, 2.6, 0.9));
  outer.position.y = 0.37 * s;
  const inner = new THREE.Mesh(coneGeo(0.14 * s, 0.45 * s, 5), neon(WL.fireCore, 3.2));
  inner.position.y = 0.25 * s;
  g.add(outer, inner);
  g.traverse((o) => { o.raycast = () => {}; });
  return g;
}
export function flicker(flames) {
  return (dt, t) => flames.forEach((f, i) => {
    const k = 1 + Math.sin(t * 13 + i * 1.7) * 0.18 + Math.sin(t * 29 + i) * 0.1;
    f.scale.set(1 + Math.sin(t * 17 + i) * 0.08, k, 1);
    f.rotation.y = t * 2 + i;
  });
}
export function burningBarrel(g, b, x, y, z, flames, col) {
  bakeDrum(b, x, y, z, WL.rustDark);
  b.cyl(0.26, 0.26, 0.04, 8, 0x2a1a10, x, y + 0.9, z);
  const f = flameMesh();
  f.position.set(x, y + 0.88, z);
  g.add(f);
  flames.push(f);
  ring(col, x, z, 0.45);
}

// ---------- chabola: un contenedor reconvertido con porche (puerta hacia +z) ----------
function shack(r) {
  const g = new THREE.Group();
  const b = new Baker();
  const col = pick(WL.containers, r);
  const w = 4.8, d = 2.5, h = 2.5;
  b.box(w + 0.4, 0.3, d + 1.4, WL.plankDark, 0, 0.15, 0.3);
  const box = new THREE.Mesh(boxGeo(w, h, d), contMat(col, 2, 1));
  box.position.set(0, 0.3 + h / 2, 0);
  box.castShadow = true;
  g.add(box);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.18, h + 0.04, 0.18, WL.ironDark, sx * (w / 2), 0.3 + h / 2, sz * (d / 2));
  b.box(w + 0.7, 0.08, d + 2.0, WL.rust, 0, 0.3 + h + 0.35, 0.7, 0.12);
  for (const s of [-1, 1]) b.box(0.12, h + 0.1, 0.12, WL.plankDark, s * (w / 2 + 0.15), 0.3 + (h + 0.1) / 2, d / 2 + 1.55);
  b.box(1.0, 1.9, 0.08, WL.ironDark, 0.6, 0.3 + 0.95, d / 2 + 0.03);
  b.box(0.08, 0.08, 0.06, WL.steel, 0.95, 0.3 + 0.95, d / 2 + 0.09);
  b.box(1.4, 0.18, 0.7, WL.plank, 0.6, 0.39, d / 2 + 0.55);
  b.cyl(0.4, 0.4, 1.1, 10, pick([0x3f6a6e, WL.galv, WL.rust], r), -w / 2 - 0.55, 0.85, 0.2);
  bakeTyreStack(b, w / 2 + 0.6, 0.3, -0.3, 2 + Math.floor(r() * 2), 0.9, r);
  b.cyl(0.02, 0.02, 2.4, 4, WL.ironDark, -w / 2 + 0.4, 0.3 + h + 1.4, -d / 2 + 0.3);
  b.box(0.02, 0.4, 0.6, pick(WL.rags, r), -w / 2 + 0.4, 0.3 + h + 2.3, -d / 2 + 0.62);
  if (r() < 0.6) bakeCactus(b, r, -w / 2 - 0.6, 0.3, d / 2 + 1.4, 0.55);
  g.add(b.mesh());
  const winMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.3, metalness: 0.2, emissive: 0xffb45a, emissiveIntensity: 0.9 });
  for (const [x, z, ry, ww] of [[-1.2, d / 2 + 0.02, 0, 1.1], [-1.4, -d / 2 - 0.02, Math.PI, 1.3], [1.3, -d / 2 - 0.02, Math.PI, 1.0], [w / 2 + 0.02, 0, Math.PI / 2, 0.9], [-w / 2 - 0.02, 0, -Math.PI / 2, 0.9]]) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(ww, 0.6), winMat);
    win.position.set(x, 1.75, z);
    win.rotation.y = ry;
    g.add(win);
  }
  g.add(at(new THREE.Mesh(icoGeo(0.09, 0), neon(WL.bulb, 2.4)), 0.6, 0.3 + h + 0.1, d / 2 + 0.6));
  return { group: g, winMat, residents: new Set() };
}

// ---------- instalaciones de un solar (col: colisiones {x, z, r} en coordenadas del mundo) ----------
function createFacility(lot, r, idx, animated, col) {
  const g = new THREE.Group();
  g.position.set(lot.x, 0.26, lot.z);
  const b = new Baker();
  const flames = [];
  const C = (x, z, rad) => ring(col, lot.x + x, lot.z + z, rad);
  const kind = idx % 5;
  if (kind === 0) {
    // mercado de chatarra: contenedores apilados, puestos con toldo y una grúa
    g.add(at(new THREE.Mesh(boxGeo(LOT - 3, 0.04, LOT - 3), texMat(plateTex(), 4, 4)), 0, 0.02, 0));
    for (const [x, z, y, rot] of [[-6, -6.5, 0, 0], [-6, -6.5, 2.6, 1], [-6, -3.6, 0, 0], [6.5, -6, 0, 0.5], [6.5, -6, 2.6, 0.5]]) {
      const m = new THREE.Mesh(boxGeo(6, 2.6, 2.44), contMat(pick(WL.containers, r), 2, 1));
      m.position.set(x, y + 1.3, z); m.rotation.y = rot * 0.2; m.castShadow = true; m.receiveShadow = true; g.add(m);
      if (!y) for (const dx of [-2, 0, 2]) C(x + dx, z, 1.4);
    }
    for (let i = 0; i < 4; i++) {
      const x = -6 + i * 4, z = 3.5;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.1, 2.2, 0.1, WL.plankDark, x + sx * 1.4, 1.1, z + sz * 1.0);
      b.box(3.2, 0.06, 2.6, pick(WL.rags, r), x, 2.25, z, 0.15);
      b.box(2.8, 0.8, 0.8, WL.plank, x, 0.4, z + 0.6);
      for (let k = 0; k < 4; k++) b.box(0.3, 0.25, 0.3, pick([WL.rust, WL.galv, WL.canvas, 0x3f6a6e, WL.orange], r), x - 1 + k * 0.6, 0.93, z + 0.6);
      C(x - 0.8, z + 0.6, 0.6); C(x + 0.8, z + 0.6, 0.6);
    }
    for (let y = 0; y < 9; y += 1.5) { b.box(0.8, 0.08, 0.08, WL.orange, 2, y + 0.75, -1.6); b.box(0.08, 0.08, 0.8, WL.orange, 2.4, y + 0.75, -2); }
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.12, 9, 0.12, WL.orange, 2 + sx * 0.4, 4.5, -2 + sz * 0.4);
    b.box(9, 0.3, 0.3, WL.orange, 4.5, 9.1, -2);
    b.box(1.2, 0.8, 1.0, WL.ironDark, -0.4, 9.1, -2);
    b.cyl(0.02, 0.02, 4.5, 4, WL.ironDark, 8.4, 6.8, -2);
    b.box(1.6, 0.06, 1.0, WL.galv, 8.4, 4.5, -2, 0.3);
    C(2, -2, 0.7);
    burningBarrel(g, b, -1.5, 0, 7, flames); C(-1.5, 7, 0.45);
    burningBarrel(g, b, 7.5, 0, 6.5, flames); C(7.5, 6.5, 0.45);
    bakeScrapPile(b, r, 6, 0, 1.5, 1.1); C(6, 1.5, 2.2);
  } else if (kind === 1) {
    // pozo: torre-depósito sobre patas, bomba de viento y huerto en neumáticos
    g.add(at(new THREE.Mesh(boxGeo(LOT - 3, 0.04, LOT - 3), texMat(crackedTex(), 2, 2)), 0, 0.02, 0));
    const tx = -4, tz = -3;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { b.box(0.3, 8, 0.3, WL.plankDark, tx + sx * 1.8, 4, tz + sz * 1.8, sz * 0.03, 0, -sx * 0.03); C(tx + sx * 1.8, tz + sz * 1.8, 0.4); }
    for (const y of [2.5, 5.2]) for (const s of [-1, 1]) { b.box(3.8, 0.12, 0.12, WL.plank, tx, y, tz + s * 1.8, 0, 0, 0.6); b.box(0.12, 0.12, 3.8, WL.plank, tx + s * 1.8, y, tz, 0.6); }
    b.box(4.6, 0.2, 4.6, WL.plank, tx, 8, tz);
    b.cyl(2.2, 2.2, 3.2, 14, WL.galv, tx, 9.7, tz);
    for (const y of [8.6, 9.7, 10.8]) b.cyl(2.23, 2.23, 0.08, 14, WL.ironDark, tx, y, tz);
    b.add(coneGeo(2.4, 1.0, 14), WL.rust, tx, 11.8, tz);
    b.cyl(0.12, 0.12, 8, 6, WL.iron, tx + 2.0, 4, tz + 2.0);
    for (let i = 0; i < 6; i++) b.add(cylGeo(0.06, 0.06, 0.3 + r() * 0.5, 4), WL.rust, tx + (r() - 0.5) * 3.6, 9.5 - r() * 1.6, tz + 2.21);
    bakeWindPump(b, 5, 0, -4, 0.4, 1);
    C(5, -4, 0.9); C(7, -3.2, 1.2);
    const rotor = new THREE.Mesh(windRotorGeo(Baker), bakedMat());
    rotor.position.set(5 + Math.sin(0.4) * 0.35, WINDPUMP_HUB, -4 + Math.cos(0.4) * 0.35);
    rotor.rotation.y = 0.4;
    rotor.castShadow = true;
    g.add(rotor);
    animated.push((dt) => { rotor.rotation.z -= dt * 1.6; });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const x = -6 + i * 2.2, z = 4 + j * 2.2;
      bakeTyre(b, x, 0, z, 1.1);
      b.add(icoGeo(0.38, 0), pick([0x6f9a4a, 0x86a85a, 0x5a8a40], r), x, 0.45, z);
    }
    b.cyl(1.2, 1.2, 0.5, 12, WL.iron, 6, 0.25, 6);
    b.cyl(1.1, 1.1, 0.02, 12, 0x4a7a86, 6, 0.48, 6);
    C(6, 6, 1.2);
  } else if (kind === 2) {
    // pista de carreras: óvalo de tierra con muros de neumáticos y una grada de andamio
    g.add(at(new THREE.Mesh(boxGeo(LOT - 3, 0.04, LOT - 3), mat(WL.packed)), 0, 0.02, 0));
    const track = new THREE.Mesh(new THREE.RingGeometry(4.2, 8.2, 32).rotateX(-Math.PI / 2), mat(0x8a6644));
    track.scale.set(1, 1, 0.78);
    track.position.y = 0.05;
    g.add(track);
    const tyres = [];
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; tyres.push([Math.cos(a) * 3.8, 0.17, Math.sin(a) * 3.8 * 0.78, 0, 1, 1, 1, Math.PI / 2], [Math.cos(a) * 3.8, 0.47, Math.sin(a) * 3.8 * 0.78, 0, 1, 1, 1, Math.PI / 2]); }
    g.add(inst(torusGeo(0.42, 0.17, 6, 12), mat(WL.tyre), tyres, { shadow: true }));
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; C(Math.cos(a) * 3.4, Math.sin(a) * 2.6, 0.9); }
    bakeWreck(b, r, 0, 0, 0, 0.6, 1);
    for (let s = 0; s < 4; s++) b.box(10, 0.12, 0.7, WL.plank, 0, 0.45 + s * 0.5, 8.8 + s * 0.6);
    for (let x = -5; x <= 5; x += 2.5) for (const z of [8.6, 10.6]) b.box(0.08, 2.4, 0.08, WL.ironDark, x, 1.2, z);
    for (let x = -4.5; x <= 4.5; x += 1.5) C(x, 9.7, 1.1);
    for (let k = 0; k < 10; k++) b.box(0.4, 0.4, 0.02, pick(WL.rags, r), -4.5 + k, 2.9, 10.7, 0, 0, Math.PI / 4);
    for (const [x, z, ry] of [[-6, -0.5, 0.2], [6, 0.5, -2.9]]) { const v = makeVehicle(rng(idx * 7 + x + 50), x < 0 ? 'buggy' : 'muscle'); v.position.set(x, 0.0, z); v.rotation.y = ry; g.add(v); C(x, z, 1.6); }
    burningBarrel(g, b, -8, 0, 8.2, flames); C(-8, 8.2, 0.45);
    burningBarrel(g, b, 8, 0, 8.2, flames); C(8, 8.2, 0.45);
  } else if (kind === 3) {
    // depósito de combustible: tanques, balancín que cabecea y antorcha de gas
    g.add(at(new THREE.Mesh(boxGeo(LOT - 3, 0.04, LOT - 3), texMat(plateTex(), 4, 4)), 0, 0.02, 0));
    for (const [x, z, R, H] of [[-5, -5, 2.6, 4.2], [0.8, -6, 2.0, 3.4], [-6, 1.5, 1.8, 3.0]]) {
      b.cyl(R, R, H, 16, pick([WL.galv, WL.ironLight, 0xb8862e], r), x, H / 2, z);
      b.cyl(R + 0.03, R + 0.03, 0.12, 16, WL.rust, x, H * 0.33, z);
      b.cyl(R + 0.03, R + 0.03, 0.12, 16, WL.rust, x, H * 0.66, z);
      b.add(coneGeo(R + 0.1, 0.5, 16), WL.iron, x, H + 0.25, z);
      for (let i = 0; i < 5; i++) b.box(0.04, H * 0.7, 0.2, WL.rust, x + Math.cos(i * 1.3) * R, H * 0.55, z + Math.sin(i * 1.3) * R, 0, -i * 1.3);
      C(x, z, R + 0.1);
    }
    b.cyl(0.15, 0.15, 10, 6, WL.iron, -1, 0.4, -1.5, 0, 0, Math.PI / 2);
    b.cyl(0.15, 0.15, 7, 6, WL.iron, -5, 0.4, -1.5, Math.PI / 2);
    const px = 4.5, pz = 4;
    b.box(4.4, 0.4, 1.2, WL.ironDark, px, 0.2, pz);
    for (const s of [-1, 1]) b.box(0.18, 3.2, 0.18, WL.ironDark, px, 1.8, pz + s * 0.45, s * -0.15);
    b.box(1.3, 1.2, 1.0, 0x4a4540, px - 1.6, 0.8, pz);
    b.cyl(0.12, 0.12, 1.6, 6, WL.steel, px + 2.2, 0.8, pz);
    C(px - 1.4, pz, 0.9); C(px + 0.6, pz, 0.9); C(px + 2.2, pz, 0.5);
    const beam = new THREE.Group();
    beam.position.set(px, 3.3, pz);
    const bb = new Baker();
    bb.box(5.4, 0.4, 0.35, pick([WL.orange, 0xb8862e, WL.rust], r), 0.2, 0, 0);
    bb.box(0.4, 1.4, 0.5, WL.ironDark, 2.9, -0.5, 0);
    bb.box(1.1, 0.6, 0.5, WL.ironDark, -2.4, -0.2, 0);
    beam.add(bb.mesh());
    g.add(beam);
    animated.push((dt, t) => { beam.rotation.z = Math.sin(t * 1.4) * 0.28; });
    b.cyl(0.18, 0.24, 9, 6, WL.iron, 7.5, 4.5, -6.5);
    b.cyl(0.32, 0.22, 0.5, 6, WL.ironDark, 7.5, 9.1, -6.5);
    C(7.5, -6.5, 0.4);
    const fl = flameMesh(2.2);
    fl.position.set(7.5, 9.3, -6.5);
    g.add(fl);
    flames.push(fl);
    for (let i = 0; i < 5; i++) bakeDrum(b, 1.5 + (i % 3) * 0.7, 0, 6.5 + Math.floor(i / 3) * 0.7, pick([WL.rust, 0x3f6a6e, WL.orange], r));
    C(2.2, 6.8, 1.2);
  } else {
    // desguace con taller: coches apilados, nave de chapa abierta y una pluma para motores
    g.add(at(new THREE.Mesh(boxGeo(LOT - 3, 0.04, LOT - 3), mat(WL.packed)), 0, 0.02, 0));
    for (let i = 0; i < 6; i++) {
      const x = -7 + (i % 3) * 2.2, z = 3 + Math.floor(i / 3) * 4.2;
      bakeWreck(b, r, x, 0, z, Math.PI / 2 + (r() - 0.5) * 0.3, 1);
      if (r() < 0.6) bakeWreck(b, r, x + 0.1, 1.0, z, Math.PI / 2 + (r() - 0.5) * 0.4, 0.95);
      C(x, z - 1.1, 0.9); C(x, z + 1.1, 0.9);
    }
    const sx = 3.5, sz = -3.5;
    const shed = new THREE.Group();
    shed.position.set(sx, 0, sz);
    for (const [w, d, x, z] of [[8, 0.08, 0, -3.5], [0.08, 7, -4, 0], [0.08, 7, 4, 0]]) { const m = new THREE.Mesh(boxGeo(w, 3.6, d), corrMat(pick([WL.galv, WL.rust, WL.iron], r), Math.max(1, w / 3), 1.5)); m.position.set(x, 1.8, z); m.castShadow = true; shed.add(m); }
    const roofM = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 7.2, 12, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), texMat(corrugatedTex(), 4, 2, WL.rust, { roughness: 0.7, metalness: 0.25, side: THREE.DoubleSide }));
    roofM.scale.set(1, 0.4, 1);
    roofM.position.set(0, 3.6, 0);
    roofM.castShadow = true;
    shed.add(roofM);
    g.add(shed);
    for (let s = -3.6; s <= 3.6; s += 1.2) { C(sx + s, sz - 3.5, 0.6); C(sx - 4, sz + s * 0.9, 0.6); C(sx + 4, sz + s * 0.9, 0.6); }
    const v = makeVehicle(rng(idx * 13 + 5), 'pickup');
    v.position.set(sx, 0.0, sz);
    v.rotation.y = Math.PI;
    g.add(v);
    C(sx, sz - 1, 1.2); C(sx, sz + 1, 1.2);
    b.box(0.15, 3, 0.15, WL.orange, sx + 2.5, 1.5, sz + 4.6);
    b.box(2.2, 0.15, 0.15, WL.orange, sx + 1.5, 3, sz + 4.6);
    b.cyl(0.02, 0.02, 1.4, 4, WL.ironDark, sx + 0.5, 2.3, sz + 4.6);
    b.box(0.7, 0.5, 0.6, 0x4a4540, sx + 0.5, 1.4, sz + 4.6);
    burningBarrel(g, b, -8.5, 0, -8, flames); C(-8.5, -8, 0.45);
    bakeTyreStack(b, -3, 0, -7.5, 4, 1, r);
    bakeTyreStack(b, -2, 0, -7.8, 3, 1, r);
    C(-2.5, -7.6, 1.1);
  }
  if (b.parts.length) g.add(b.mesh());
  if (flames.length) animated.push(flicker(flames));
  return g;
}

const theme = {
  id: 'wasteland',
  name: 'Páramo',
  icon: 'fuel',
  css: 'linear-gradient(180deg, #a8673f 0%, #d18f55 30%, #ebb57a 60%, #f4d3a2 100%)',
  lights: { hemi: [0xffd8a6, 0x6e4426, 1.12], rim: [0xffa860, 0.55], sun: [0xffc58a, 2.9], exposure: 1.0 },
  bloom: [0.55, 0.5, 0.88],
  fog: null,
  backdrop: createSky,
  vehicleY: 0.08,
  hover: false,
  vehicleSpeed: 8,
  accents: WL.accents,
  vehicle: (r, kind) => makeVehicle(r, kind),
  house: shack,
  facility: createFacility,
  tree(r, s = 1) {
    const b = new Baker();
    if (r() < 0.55) bakeDeadTree(b, r, 0, 0, 0, s * 0.8);
    else bakeCactus(b, r, 0, 0, 0, s * 0.8);
    const g = new THREE.Group();
    g.add(b.mesh());
    return g;
  },

  // la muralla de chatarra del fortín, con huecos y pórticos en cada salida, y torres de vigía
  // (ctx como el de city.js; col = colisiones)
  walls(ctx, col) {
    const { group, r, animated, sw, sd } = ctx;
    const flames = [];
    const runs = edgeRuns(ctx, 3.8);
    const panels = [], cols = [], spikes = [];
    const wb = new Baker();
    const panelCols = [WL.rust, WL.rustDark, WL.galv, WL.iron, WL.rustLight, ...WL.containers.slice(0, 4)];
    for (const [cx, cz, len, alongX] of runs.solid) {
      const out = alongX ? Math.sign(cz) : Math.sign(cx);
      const ry = alongX ? 0 : Math.PI / 2;
      let s = -len / 2;
      while (s < len / 2 - 0.3) {
        const w = Math.min(len / 2 - s, 1.2 + r() * 1.3);
        const h = 2.2 + r() * 1.4, mid = s + w / 2;
        const x = alongX ? cx + mid : cx + out * (r() - 0.5) * 0.25, z = alongX ? cz + out * (r() - 0.5) * 0.25 : cz + mid;
        panels.push([x, h / 2, z, ry, w + 0.15, h, 1, 0, (r() - 0.5) * 0.1]);
        cols.push(pick(panelCols, r));
        if (r() < 0.75) for (let k = 0; k < 3; k++) { const o = (k - 1) * w * 0.3; spikes.push([alongX ? x + o : x, h + 0.25, alongX ? z : z + o, 0, 1, 1 + r() * 0.6, 1, alongX ? out * 0.25 : 0, alongX ? 0 : -out * 0.25]); }
        s += w;
      }
      for (let p = -len / 2; p <= len / 2; p += 2.4) {
        const x = alongX ? cx + p : cx - out * 0.2, z = alongX ? cz - out * 0.2 : cz + p;
        wb.box(0.16, 2.6, 0.16, WL.plankDark, x, 1.3, z);
        const ox = alongX ? cx + p : cx + out * 0.8, oz = alongX ? cz + out * 0.8 : cz + p;
        const k = r();
        if (k < 0.2) bakeTyreStack(wb, ox, 0, oz, 2 + Math.floor(r() * 3), 1, r);
        else if (k < 0.3) bakeDrum(wb, ox, 0, oz, pick([WL.rust, 0x3f6a6e, WL.orange], r));
      }
      wb.box(alongX ? len : 0.1, 0.12, alongX ? 0.1 : len, WL.plankDark, cx - (alongX ? 0 : out * 0.28), 1.8, cz - (alongX ? out * 0.28 : 0));
      // colisión: una hilera de círculos a lo largo del tramo
      if (col) for (let p = -len / 2 + 0.5; p <= len / 2 - 0.5; p += 0.9) col.push({ x: alongX ? cx + p : cx, z: alongX ? cz : cz + p, r: 0.6 });
    }
    group.add(inst(boxGeo(1, 1, 0.08), corrMat(0xffffff, 1, 1), panels, { colors: cols, shadow: true }));
    group.add(inst(coneGeo(0.07, 0.55, 4), mat(WL.plank), spikes));
    // pórticos sobre cada salida
    const bulbs = [];
    const gates = [];
    for (let k = 0; k <= ctx.n; k++) for (const sz of [-1, 1]) gates.push([ctx.roadX(k), sz * sd / 2, true]);
    for (let k = 0; k <= ctx.m; k++) for (const sx of [-1, 1]) gates.push([sx * sw / 2, ctx.roadZ(k), false]);
    for (const [gx, gz, alongX] of gates) {
      const f = xf(wb, gx, 0, gz, alongX ? 0 : Math.PI / 2);
      for (const s of [-1, 1]) {
        f.box(0.35, 5.6, 0.35, WL.ironDark, s * 3.9, 2.8, 0);
        bakeTyreStack(wb, gx + (alongX ? s * 4.5 : 0), 0, gz + (alongX ? 0 : s * 4.5), 3, 1.1, r);
        ring(col, gx + (alongX ? s * 4.2 : 0), gz + (alongX ? 0 : s * 4.2), 0.8);
      }
      f.box(8.6, 0.4, 0.4, WL.rust, 0, 5.5, 0);
      f.box(8.2, 0.16, 0.5, WL.ironDark, 0, 5.85, 0);
      for (const s of [-2.6, 2.6]) { f.cyl(0.015, 0.015, 0.8, 3, WL.ironDark, s, 4.9, 0); f.add(torusGeo(0.42, 0.17, 6, 12), WL.tyre, s, 4.3, 0); }
      bakeSkull(wb, gx, 5.55, gz, alongX ? 0 : Math.PI / 2, 1.3);
      for (let i = -3; i <= 3; i++) { if (i === 0) continue; bulbs.push([gx + (alongX ? i * 1.1 : 0), 5.12, gz + (alongX ? 0 : i * 1.1)]); }
    }
    group.add(wb.mesh());
    group.add(inst(icoGeo(0.1, 0), neon(WL.bulb, 2.6), bulbs));
    // torres de vigía en las esquinas: foco que barre y bidón ardiendo arriba
    const tb = new Baker();
    const lights = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = sx * (sw / 2 - 0.4), z = sz * (sd / 2 - 0.4);
      bakeWatchtower(tb, r, x, 0, z, Math.atan2(sx, sz) + Math.PI, 1, 6.5);
      for (const [dx, dz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) ring(col, x + dx, z + dz, 0.4);
      const beam = new THREE.Group();
      beam.position.set(x + sx * 0.6, 7.6, z + sz * 0.6);
      const lamp = new THREE.Mesh(cylGeo(0.22, 0.3, 0.45, 8), mat(WL.ironDark));
      lamp.rotation.x = Math.PI / 2;
      beam.add(lamp);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.21, 10), neon(0xfff2c8, 3));
      lens.position.z = 0.24;
      beam.add(lens);
      group.add(beam);
      lights.push({ beam, a0: Math.atan2(sx, sz) });
      const fx = x - sx * 0.9, fz = z - sz * 0.9;
      bakeDrum(tb, fx, 6.6, fz, WL.rustDark, 0.7);
      const fl = flameMesh(0.8);
      fl.position.set(fx, 7.22, fz);
      group.add(fl);
      flames.push(fl);
    }
    group.add(tb.mesh());
    animated.push((dt, t) => lights.forEach((l, i) => { l.beam.rotation.y = l.a0 + Math.sin(t * 0.5 + i * 1.6) * 0.8; l.beam.rotation.x = 0.25; }));
    animated.push(flicker(flames));
    return gates;
  },

  roads(ctx) {
    const { group, n, m, W, D, roadX, roadZ, r } = ctx;
    const rt = roadTex();
    for (let k = 0; k <= n; k++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, D + ROAD).rotateX(-Math.PI / 2), texMat(rt, 1, (D + ROAD) / 24, 0xffffff, { roughness: 1 }));
      p.position.set(roadX(k), 0.06, 0);
      p.receiveShadow = true;
      group.add(p);
    }
    for (let k = 0; k <= m; k++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, W + ROAD).rotateX(-Math.PI / 2), texMat(rt, 1, (W + ROAD) / 24, 0xffffff, { roughness: 1 }));
      p.position.set(0, 0.061, roadZ(k));
      p.rotation.y = Math.PI / 2;
      p.receiveShadow = true;
      group.add(p);
    }
    const cm = texMat(crossTex(), 1, 1, 0xffffff, { roughness: 1 });
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(ROAD, ROAD).rotateX(-Math.PI / 2), cm);
      c.position.set(roadX(a), 0.065, roadZ(b));
      c.rotation.y = ((a * 3 + b) % 4) * Math.PI / 2;
      c.receiveShadow = true;
      group.add(c);
    }
    // lenguas de arena sobre el asfalto y baches
    const drifts = [], holes = [];
    for (let k = 0; k <= n; k++) for (let z = -D / 2; z < D / 2; z += 3 + r() * 5) {
      if (r() < 0.5) drifts.push([roadX(k) + (r() < 0.5 ? -1 : 1) * (ROAD / 2 - 0.3), 0.02, z, r() * 0.4, 0.8 + r() * 0.6, 0.1, 2 + r() * 2.5]);
      if (r() < 0.12) holes.push([roadX(k) + (r() - 0.5) * 3, 0.071, z, 0, 0.3 + r() * 0.4, 1, 0.3 + r() * 0.5]);
    }
    for (let k = 0; k <= m; k++) for (let x = -W / 2; x < W / 2; x += 3 + r() * 5) {
      if (r() < 0.5) drifts.push([x, 0.02, roadZ(k) + (r() < 0.5 ? -1 : 1) * (ROAD / 2 - 0.3), Math.PI / 2 + r() * 0.4, 0.8 + r() * 0.6, 0.1, 2 + r() * 2.5]);
      if (r() < 0.12) holes.push([x, 0.071, roadZ(k) + (r() - 0.5) * 3, 0, 0.3 + r() * 0.4, 1, 0.3 + r() * 0.5]);
    }
    group.add(inst(icoGeo(1, 1), mat(WL.sand, { roughness: 1 }), drifts));
    group.add(inst(cylGeo(1, 1, 0.01, 9), mat(0x2a2622), holes));
  },

  lot(ctx, x, z, residential) {
    const g = ctx.group;
    g.add(at(new THREE.Mesh(boxGeo(LOT + 0.02, 0.22, LOT + 0.02), mat(WL.rustDark, { metalness: 0.3, roughness: 0.7 })), x, 0.11, z));
    const walk = new THREE.Mesh(boxGeo(LOT - 0.3, 0.26, LOT - 0.3), texMat(plateTex(), 6, 6));
    walk.position.set(x, 0.13, z);
    walk.receiveShadow = true;
    g.add(walk);
    const inner = new THREE.Mesh(boxGeo(LOT - 3.4, 0.265, LOT - 3.4), texMat(crackedTex(), 2, 2, residential ? 0xf2dcc0 : 0xffffff, { roughness: 1 }));
    inner.position.set(x, 0.1325, z);
    inner.receiveShadow = true;
    g.add(inner);
    const b = new Baker();
    for (const s of [-1, 1]) { b.box(LOT - 3.2, 0.1, 0.25, WL.plankDark, x, 0.27, z + s * (LOT / 2 - 1.65)); b.box(0.25, 0.1, LOT - 3.2, WL.plankDark, x + s * (LOT / 2 - 1.65), 0.27, z); }
    g.add(b.mesh(undefined, false));
  },

  // farolas: poste de madera torcido con jaula y bombilla; una de cada dos con bidón ardiendo
  lamps(ctx, col) {
    const { group, n, m, W, D, roadX, roadZ, animated } = ctx;
    const lamps = [], flames = [];
    const bulb = neon(WL.bulb, 2.2);
    for (let a = 0; a <= n; a++) for (let b = 0; b <= m; b++) {
      const x = roadX(a) + ROAD / 2 + 0.55, z = roadZ(b) + ROAD / 2 + 0.55;
      if (x > W / 2 || z > D / 2) continue;
      const lamp = new THREE.Group();
      const bk = new Baker();
      bk.cyl(0.1, 0.14, 4.6, 6, WL.plankDark, 0, 2.3, 0, 0.03, 0, -0.04);
      bk.box(1.4, 0.1, 0.1, WL.plankDark, 0, 4.2, 0);
      for (const s of [-0.6, 0.6]) bk.cyl(0.04, 0.05, 0.14, 5, 0x6a8a8a, s, 4.32, 0);
      bk.box(0.08, 0.08, 1.3, WL.ironDark, 0, 3.9, -0.6, 0.1);
      bk.cyl(0.015, 0.015, 0.4, 3, WL.ironDark, 0, 3.65, -1.2);
      bk.cyl(0.16, 0.12, 0.3, 6, WL.ironDark, 0, 3.4, -1.2);
      bk.box(0.5, 0.3, 0.06, pick(WL.rags, ctx.r), 0.16, 2.5, 0.12, 0, 0, 0.1);
      ring(col, x, z, 0.3);
      if ((a + b) % 2 === 0) {
        burningBarrel(lamp, bk, 0.7, 0, 0.5, flames);
        const c = Math.cos(Math.PI / 4), s = Math.sin(Math.PI / 4);
        ring(col, x + 0.7 * c + 0.5 * s, z - 0.7 * s + 0.5 * c, 0.45);
      }
      lamp.add(bk.mesh());
      const l = new THREE.Mesh(icoGeo(0.12, 0), bulb);
      l.position.set(0, 3.3, -1.2);
      lamp.add(l);
      lamp.position.set(x, 0.26, z);
      lamp.rotation.y = Math.PI / 4;
      group.add(lamp);
      lamps.push(lamp);
    }
    animated.push(flicker(flames));
    return lamps;
  },

  // detalles alrededor de una torre de ancho W (animated: opcional, para las llamas)
  decorateLot(group, lot, W, r, animated, col) {
    const g = new THREE.Group();
    g.position.set(lot.x, 0.26, lot.z);
    const b = new Baker();
    const flames = [];
    const free = (LOT - 3.4) / 2;
    const pathLen = free - W / 2;
    if (pathLen > 0.2) {
      const p = new THREE.Mesh(boxGeo(2.4, 0.04, pathLen + 1.7), texMat(plankTex(), 1, Math.max(1, Math.round((pathLen + 1.7) / 3))));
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
        let rad = 0.5;
        if (k < 0.18) bakeCactus(b, r, x, 0, z, 0.5 + s * 0.4);
        else if (k < 0.3) bakeDeadTree(b, r, x, 0, z, 0.5 + s * 0.4);
        else if (k < 0.5) { const nn = 1 + Math.floor(r() * 3); for (let c = 0; c < nn; c++) bakeDrum(b, x + c * 0.7 * s, 0, z, pick([WL.rust, 0x3f6a6e, WL.orange, WL.galv], r), Math.max(0.6, s), r() < 0.25, r() * 3); rad = 0.5 + nn * 0.3; }
        else if (k < 0.65) bakeTyreStack(b, x, 0, z, 2 + Math.floor(r() * 3), Math.max(0.6, s), r);
        else if (k < 0.75) { bakeScrapPile(b, r, x, 0, z, 0.45 * s + 0.2); rad = 1.2 * s + 0.4; }
        else if (k < 0.82) { bakeSkull(b, x, 0, z, r() * 6, 0.8); rad = 0; }
        else if (k < 0.9 && flames.length < 2) burningBarrel(g, b, x, 0, z, flames);
        else { bakeScrub(b, r, x, 0, z, 1); rad = 0; }
        if (rad) ring(col, lot.x + x, lot.z + z, rad);
      }
    }
    if (b.parts.length) g.add(b.mesh());
    if (flames.length && animated) animated.push(flicker(flames));
    group.add(g);
    return g;
  },

  // torre: contenedores apilados, fortín de chapa con pinchos o esqueleto de hormigón remendado
  tower({ shell, W, floors, accent, r, FLOOR_H }) {
    const k = r();
    const kind = k < 0.42 ? 'containers' : k < 0.75 ? 'fortress' : 'husk';
    const winMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 0.3, metalness: 0.3, emissive: 0xffb45a, emissiveIntensity: 0.45 });
    const facade = kind === 'containers' ? pick(WL.containers, r) : kind === 'fortress' ? pick([WL.rust, WL.galv, WL.iron, WL.rustLight], r) : pick([0xb8ab96, 0xa89c88, 0xc4b8a2], r);
    const b = new Baker();
    const bulbs = [];
    b.box(W + 0.7, 0.3, W + 0.7, WL.ironDark, 0, 0.15, 0);
    for (let f = 0; f < floors; f++) {
      const y0 = 0.3 + f * FLOOR_H;
      let m;
      if (kind === 'containers') {
        const col = f === 0 ? facade : pick(WL.containers, r);
        m = new THREE.Mesh(boxGeo(W, FLOOR_H, W), contMat(col, Math.max(1, Math.round(W / 4)), 1));
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { b.box(0.3, 0.3, 0.3, WL.ironDark, sx * W / 2, y0 + 0.15, sz * W / 2); b.box(0.3, 0.3, 0.3, WL.ironDark, sx * W / 2, y0 + FLOOR_H - 0.15, sz * W / 2); }
        if (f > 0 && r() < 0.55) {
          const sd = r() < 0.5 ? -1 : 1, ext = 0.9 + r() * 1.3, along = r() < 0.5;
          const L = W * (0.35 + r() * 0.25);
          const off = (r() - 0.5) * (W - L);
          const sub = new THREE.Mesh(along ? boxGeo(ext * 2, FLOOR_H - 0.1, L) : boxGeo(L, FLOOR_H - 0.1, ext * 2), contMat(pick(WL.containers, r), 1, 1));
          if (along) sub.position.set(sd * (W / 2), y0 + FLOOR_H / 2, off); else sub.position.set(off, y0 + FLOOR_H / 2, sd * (W / 2));
          sub.castShadow = true;
          shell.add(sub);
        }
      } else if (kind === 'fortress') {
        m = new THREE.Mesh(boxGeo(W, FLOOR_H, W), corrMat(f % 2 ? facade : pick([WL.rust, WL.galv, WL.iron, WL.rustDark], r), Math.max(1, Math.round(W / 3)), 1));
        if (f % 2 === 1) {
          b.box(W + 0.3, 0.2, W + 0.3, WL.ironDark, 0, y0 + FLOOR_H, 0);
          for (let i = 0; i < Math.floor(W / 1.1); i++) {
            const p = -W / 2 + 0.55 + i * 1.1;
            for (const [x, z, rx, rz] of [[p, W / 2 + 0.25, Math.PI / 2, 0], [p, -W / 2 - 0.25, -Math.PI / 2, 0], [W / 2 + 0.25, p, 0, -Math.PI / 2], [-W / 2 - 0.25, p, 0, Math.PI / 2]]) b.add(coneGeo(0.07, 0.6, 4), WL.steel, x, y0 + FLOOR_H, z, rx, 0, rz);
          }
        }
      } else {
        m = new THREE.Mesh(boxGeo(W, FLOOR_H, W), mat(facade));
        b.box(W + 0.2, 0.22, W + 0.2, 0x8a7e6c, 0, y0 + FLOOR_H, 0);
        for (let i = 0; i < 2; i++) {
          const sd = Math.floor(r() * 4), p = (r() - 0.5) * (W - 2), w = 1 + r() * 1.5;
          const col = pick([WL.rust, WL.galv, WL.iron], r);
          if (sd === 0) b.box(w, FLOOR_H * 0.7, 0.06, col, p, y0 + FLOOR_H / 2, W / 2 + 0.06, 0, 0, (r() - 0.5) * 0.2);
          else if (sd === 1) b.box(w, FLOOR_H * 0.7, 0.06, col, p, y0 + FLOOR_H / 2, -W / 2 - 0.06, 0, 0, (r() - 0.5) * 0.2);
          else b.box(0.06, FLOOR_H * 0.7, w, col, (sd === 2 ? 1 : -1) * (W / 2 + 0.06), y0 + FLOOR_H / 2, p, (r() - 0.5) * 0.2);
        }
      }
      m.position.set(0, y0 + FLOOR_H / 2, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      shell.add(m);
      if (f > 0) windowRing(shell, W, y0 + FLOOR_H * 0.55, FLOOR_H * (kind === 'husk' ? 0.45 : 0.32), winMat, false);
    }
    const shellH = floors * FLOOR_H;
    if (floors > 0) {
      // entrada: portón, toldo de chapa del color de acento y bidones
      b.box(2.4, 2.3, 0.14, WL.ironDark, 0, 0.3 + 1.15, W / 2 + 0.06);
      for (const s of [-1, 1]) b.box(0.18, 2.6, 0.18, WL.steel, s * 1.25, 0.3 + 1.3, W / 2 + 0.1);
      b.box(3.6, 0.08, 1.8, accent, 0, 0.3 + 2.55, W / 2 + 0.85, 0.18);
      for (const s of [-1, 1]) b.cyl(0.05, 0.05, 2.4, 5, WL.plankDark, s * 1.7, 0.3 + 1.2, W / 2 + 1.65);
      bakeDrum(b, -2.1, 0.3, W / 2 + 0.6, WL.rust);
      bakeDrum(b, 2.1, 0.3, W / 2 + 0.5, 0x3f6a6e);
      for (const s of [-1, 1]) bulbs.push([s * 1.25, 0.3 + 2.75, W / 2 + 0.3]);
      // muro bajo de neumáticos alrededor (salvo la entrada)
      for (let p = -W / 2; p <= W / 2; p += 0.9) {
        const list = [[W / 2 + 0.45, p], [-W / 2 - 0.45, p], [p, -W / 2 - 0.45]];
        if (Math.abs(p) > 2.6) list.push([p, W / 2 + 0.45]);
        for (const [x, z] of list) { b.add(torusGeo(0.42, 0.17, 6, 10), WL.tyre, x, 0.3, z, Math.PI / 2); b.add(torusGeo(0.42, 0.17, 6, 10), WL.tyre, x, 0.6, z, Math.PI / 2); }
      }
      // andamio con escaleras y pasarelas por un lateral, con bombillas
      const sx = r() < 0.5 ? 1 : -1;
      const scH = Math.min(shellH, FLOOR_H * Math.max(2, Math.ceil(floors * 0.7)));
      for (const pz of [-W / 2 + 0.6, 0, W / 2 - 0.6]) { b.box(0.1, scH, 0.1, WL.ironDark, sx * (W / 2 + 1.2), 0.3 + scH / 2, pz); b.box(0.1, scH, 0.1, WL.ironDark, sx * (W / 2 + 0.25), 0.3 + scH / 2, pz); }
      for (let y = FLOOR_H; y <= scH + 0.01; y += FLOOR_H) {
        const fl = Math.round(y / FLOOR_H);
        b.box(1.05, 0.08, W - 1.0, WL.plank, sx * (W / 2 + 0.72), 0.3 + y - 0.04, 0);
        b.box(0.05, 0.05, W - 1.0, WL.ironDark, sx * (W / 2 + 1.2), 0.3 + y + 0.9, 0);
        b.box(0.06, FLOOR_H * 1.1, 0.4, WL.ironDark, sx * (W / 2 + 0.72), 0.3 + y - FLOOR_H / 2, fl % 2 ? W / 4 : -W / 4, fl % 2 ? 0.7 : -0.7);
        for (let q = -1; q <= 1; q++) bulbs.push([sx * (W / 2 + 1.2), 0.3 + y + 0.82, q * (W / 2 - 1)]);
      }
      b.cyl(0.13, 0.13, shellH, 6, WL.rust, -sx * (W / 2 + 0.2), 0.3 + shellH / 2, -W / 3);
      if (floors > 1) {
        const ty = 0.3 + FLOOR_H * Math.min(floors - 1, 2);
        b.box(1.4, 0.12, 1.4, WL.ironDark, 0, ty, -W / 2 - 0.9);
        b.cyl(0.65, 0.65, 1.4, 10, pick([WL.galv, 0x3f6a6e, WL.rust], r), 0, ty + 0.75, -W / 2 - 0.9);
        b.box(0.08, 0.08, 1.3, WL.ironDark, 0.5, ty - 0.5, -W / 2 - 0.5, 0.7);
      }
      for (let i = 0; i < 3; i++) b.box(0.5, 0.7, 0.03, pick(WL.rags, r), (i - 1) * 1.6 + 0.3, 0.3 + Math.min(shellH, FLOOR_H * 2) - 0.6, W / 2 + 0.1);
    }
    if (b.parts.length) shell.add(b.mesh());
    if (bulbs.length) shell.add(inst(icoGeo(0.09, 0), neon(WL.bulb, 2.4), bulbs));
    return { facade, lit: [winMat] };
  },

  glass: { color: 0xffd6a0, opacity: 0.22, emissive: 0x5a2c10 },
  officeWall(len, { OFFICE_H, WALL_T, facade, glassMat }) {
    const g = new THREE.Group();
    const low = 0.95, top = 0.45;
    g.add(at(new THREE.Mesh(boxGeo(len, low, WALL_T), corrMat(facade, Math.max(1, Math.round(len / 3)), 0.5)), 0, low / 2, 0));
    g.add(at(new THREE.Mesh(boxGeo(len + 0.04, 0.1, WALL_T + 0.08), mat(WL.ironDark)), 0, low, 0));
    const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 0.2, OFFICE_H - low - top, 0.06), glassMat);
    glass.position.y = low + (OFFICE_H - low - top) / 2;
    g.add(glass);
    const nMul = Math.max(2, Math.floor(len / 1.6));
    for (let i = 1; i < nMul; i++) g.add(at(new THREE.Mesh(boxGeo(0.1, OFFICE_H - low - top, 0.14), mat(WL.rustDark)), -len / 2 + (len / nMul) * i, glass.position.y, 0));
    g.add(at(new THREE.Mesh(boxGeo(len - 0.2, 0.06, 0.1), mat(WL.rustDark)), 0, low + (OFFICE_H - low - top) * 0.5, 0.02));
    g.add(at(new THREE.Mesh(boxGeo(len, top, WALL_T), corrMat(facade, Math.max(1, Math.round(len / 3)), 0.3)), 0, OFFICE_H - top / 2, 0));
    return g;
  },

  // azotea: planchas, pretil de chapa, caseta, depósito o huerto, molinillo, banderas y bombilla
  roof(lid, { W, r, accent }) {
    const b = new Baker();
    b.box(W + 0.3, 0.36, W + 0.3, 0x6a645c, 0, 0.18, 0);
    const rim = 0.5;
    for (const [w, d, x, z] of [[W + 0.3, 0.12, 0, W / 2 + 0.09], [W + 0.3, 0.12, 0, -W / 2 - 0.09], [0.12, W + 0.3, W / 2 + 0.09, 0], [0.12, W + 0.3, -W / 2 - 0.09, 0]]) b.box(w, rim, d, pick([WL.rust, WL.galv, WL.iron], r), x, 0.36 + rim / 2, z);
    b.box(W + 0.34, 0.07, W + 0.34, accent, 0, 0.05, 0);
    b.box(2.2, 1.7, 2.0, WL.galv, -W / 2 + 1.6, 1.2, -W / 2 + 1.5);
    b.box(2.5, 0.08, 2.3, WL.rust, -W / 2 + 1.6, 2.1, -W / 2 + 1.5, 0.1);
    b.box(0.8, 1.3, 0.06, WL.ironDark, -W / 2 + 1.6, 1.0, -W / 2 + 2.52);
    if (r() < 0.5 && W > 6) {
      const x = W / 4, z = -W / 4;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.12, 1.8, 0.12, WL.ironDark, x + sx * 0.85, 1.26, z + sz * 0.85);
      b.cyl(1.2, 1.2, 1.7, 12, pick([WL.galv, WL.rust, 0x3f6a6e], r), x, 3.0, z);
      for (const y of [2.4, 3.0, 3.6]) b.cyl(1.23, 1.23, 0.07, 12, WL.ironDark, x, y, z);
      b.add(coneGeo(1.3, 0.6, 12), WL.ironDark, x, 4.15, z);
    } else {
      for (let i = 0; i < 4; i++) { const x = W / 6 + (i % 2) * 1.1, z = -W / 4 + Math.floor(i / 2) * 1.1; b.cyl(0.4, 0.4, 0.6, 10, pick([WL.rust, 0x3f6a6e, WL.orange], r), x, 0.66, z); b.add(icoGeo(0.36, 0), pick([0x6f9a4a, 0x86a85a], r), x, 1.08, z); }
      b.box(2.6, 0.04, 2.2, WL.canvas, W / 6 + 0.55, 2.0, -W / 4 + 0.55, 0.15);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.box(0.06, 1.7, 0.06, WL.plankDark, W / 6 + 0.55 + sx * 1.2, 1.2, -W / 4 + 0.55 + sz * 1.0);
    }
    b.box(0.14, 2.6, 0.14, WL.ironDark, W / 2 - 1.2, 1.66, W / 2 - 2.2);
    for (let k = 0; k < 4; k++) b.box(0.5, 1.2, 0.04, k % 2 ? WL.galv : WL.rust, W / 2 - 1.2 + Math.sin(k * 1.57) * 0.6, 2.96 + Math.cos(k * 1.57) * 0.6, W / 2 - 2.05, 0, 0, -k * 1.57);
    for (const [sx, sz] of [[1, -1], [-1, 1]]) {
      b.cyl(0.03, 0.03, 2.6, 4, WL.ironDark, sx * (W / 2 - 0.3), 1.66, sz * (W / 2 - 0.3));
      b.box(0.03, 0.5, 0.8, pick(WL.rags, r), sx * (W / 2 - 0.3), 2.7, sz * (W / 2 - 0.3) + 0.42, 0, 0, 0.05);
    }
    bakeTyreStack(b, W / 2 - 1.3, 0.36, -W / 2 + 1.3, 3, 0.9, r);
    lid.add(b.mesh());
    const warm = new THREE.Mesh(icoGeo(0.14, 0), neon(WL.bulb, 2.8));
    warm.position.set(-W / 2 + 1.6, 2.3, -W / 2 + 2.6);
    lid.add(warm);
    return new THREE.Vector3(-W / 2 + 0.9, 1.3, W / 2 - 0.9);
  },
};

export default theme;
