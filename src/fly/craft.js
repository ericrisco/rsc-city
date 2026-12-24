// What stands on the pad of the HQ, one per style: a helicopter, a ship, a tiltrotor… and in the medieval city, a dragon.
// Forward is +z and the origin is on the ground, between its feet.
import * as THREE from 'three';
import { neon } from '../kit.js';
import { Baker, bakedMat } from '../themes/urban/parts.js';
import { textMaterial } from '../hq/style.js';
import { createDragon } from './dragon.js';

const HALF = Math.PI / 2;
const ball = new THREE.SphereGeometry(1, 22, 14);
const paint = () => bakedMat({ roughness: 0.42, metalness: 0.18 });
const glassOf = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.06, metalness: 0.5 });
const air = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
const put = (g, geo, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); g.add(m); return m; };
// a flat piece with the outline of some points [x, z], as thick as you say
function plate(points, thick) {
  const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z)));
  return new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).rotateX(HALF);
}
// the letters on its side
function sign(g, text, color, h, places) {
  const t = textMaterial(text, { fg: color, px: 110 });
  for (const [x, y, z] of places) { const m = put(g, new THREE.PlaneGeometry(h * t.ratio, h), t.mat, x, y, z); m.rotation.y = x > 0 ? HALF : -HALF; }
}
// lamps that blink, each one with its rhythm
const blink = (lamps) => (t, on) => { for (const [m, speed, duty] of lamps) m.visible = on && (t * speed) % 1 < duty; };
const gunsAt = (g, y, z, s) => { const m = new THREE.Group(); m.position.set(0, y, z); m.scale.setScalar(s); g.add(m); return m; };

// ---------- city: helicopter ----------
function helicopter() {
  const g = new THREE.Group(), b = new Baker(), RED = 0xe4572e, WHITE = 0xf6f3ec, DARK = 0x232830, STEEL = 0x8f98a3;
  b.add(ball, RED, 0, 1.62, 0.1, 0, 0, 0, 1.08, 1.0, 1.85);
  b.add(ball, WHITE, 0, 1.36, 0.05, 0, 0, 0, 1.1, 0.72, 1.8);
  b.add(ball, RED, 0, 2.42, -0.45, 0, 0, 0, 0.62, 0.5, 1.25); // engine
  for (const s of [-1, 1]) { b.cyl(0.16, 0.2, 0.7, 12, DARK, s * 0.42, 2.5, -1.35, HALF); b.cyl(0.19, 0.19, 0.12, 12, STEEL, s * 0.42, 2.52, 0.42, HALF); }
  b.cyl(0.44, 0.17, 4.1, 14, RED, 0, 2.05, -3.3, HALF + 0.06);
  b.cyl(0.33, 0.28, 0.5, 14, WHITE, 0, 2.08, -3.2, HALF + 0.06);
  b.add(plate([[-0.02, 0], [0.62, 0.15], [1.75, -0.55], [1.75, -1.0], [0.1, -0.75]], 0.12), RED, 0.06, 2.1, -4.75, 0, 0, HALF); // fin
  b.box(2.1, 0.07, 0.5, RED, 0, 2.18, -4.4); for (const s of [-1, 1]) b.box(0.07, 0.5, 0.62, WHITE, s * 1.06, 2.22, -4.42);
  b.cyl(0.13, 0.2, 0.62, 10, DARK, 0, 3.05, -0.1);
  // skids
  for (const s of [-1, 1]) {
    b.cyl(0.065, 0.065, 3.3, 8, DARK, s * 1.08, 0.07, 0.1, HALF); b.cyl(0.065, 0.065, 0.6, 8, DARK, s * 1.08, 0.23, 1.97, HALF - 0.65);
    for (const z of [-0.75, 0.95]) b.cyl(0.05, 0.06, 1.0, 8, STEEL, s * 0.86, 0.48, z, 0, 0, s * 0.45);
    b.box(0.05, 1.05, 0.05, DARK, s * 1.07, 1.75, -0.28); b.box(0.06, 0.05, 0.22, DARK, s * 1.11, 1.55, -0.55); // door
  }
  const hull = b.mesh(paint()); g.add(hull);
  const glass = put(g, ball, glassOf(0x17344a), 0, 1.78, 0.62); glass.scale.set(0.99, 0.84, 1.42); glass.castShadow = true;
  sign(g, 'RSC', '#ffffff', 0.5, [[0.47, 2.06, -2.3], [-0.47, 2.06, -2.3]]);
  // rotors
  const rotor = new THREE.Group(); rotor.position.set(0, 3.36, -0.1); g.add(rotor);
  const rb = new Baker();
  rb.cyl(0.2, 0.24, 0.18, 12, STEEL, 0, 0, 0);
  for (let k = 0; k < 4; k++) { const a = k * HALF, s = Math.sin(a), c = Math.cos(a); rb.box(0.3, 0.05, 4.7, DARK, s * 2.5, 0, c * 2.5, 0.012, a, 0.05); rb.box(0.31, 0.055, 0.4, 0xffd23f, s * 4.6, 0.02, c * 4.6, 0.012, a, 0.05); }
  rotor.add(rb.mesh(paint()));
  const disc = put(g, new THREE.CircleGeometry(4.8, 40).rotateX(-HALF), air(0xaebccb, 0), 0, 3.38, -0.1);
  const tail = new THREE.Group(); tail.position.set(0.24, 2.75, -5.35); g.add(tail);
  const tb = new Baker(); for (const a of [0, HALF]) tb.box(0.04, 1.6, 0.15, DARK, 0, 0, 0, a); tb.cyl(0.07, 0.07, 0.14, 8, STEEL, 0, 0, 0, 0, 0, HALF); tail.add(tb.mesh(paint()));
  const lamps = blink([[put(g, new THREE.SphereGeometry(0.09, 8, 6), neon(0xff2a3a, 4), 0, 3.0, -1.4), 1.1, 0.16], [put(g, new THREE.SphereGeometry(0.08, 8, 6), neon(0xffffff, 4), 0, 3.32, -5.4), 1.4, 0.1]]);
  put(g, new THREE.SphereGeometry(0.07, 8, 6), neon(0xff3344, 2.5), 1.08, 2.18, -4.1); put(g, new THREE.SphereGeometry(0.07, 8, 6), neon(0x33ff88, 2.5), -1.08, 2.18, -4.1);
  let turn = 0;
  return {
    g, mount: gunsAt(g, 0.36, 1.05, 0.82),
    update(dt, t, s) {
      turn += dt * (s.power * 30); rotor.rotation.y = turn; tail.rotation.x = turn * 1.7;
      disc.material.opacity = Math.max(0, s.power - 0.3) * 0.17; disc.visible = s.power > 0.32;
      lamps(t, s.power > 0.3 || t % 4 < 2);
    },
  };
}

// ---------- space: ship ----------
function starship() {
  const g = new THREE.Group(), b = new Baker(), WHITE = 0x98a2b3, GREY = 0x465064, DARK = 0x222937, CYAN = 0x38e1ff;
  b.add(ball, WHITE, 0, 1.35, 0.2, 0, 0, 0, 0.92, 0.6, 3.1);
  b.add(ball, GREY, 0, 1.12, 0.0, 0, 0, 0, 0.86, 0.5, 2.7);
  b.box(1.5, 0.62, 2.2, WHITE, 0, 1.4, -1.5); b.box(0.9, 0.3, 2.4, GREY, 0, 1.78, -1.3);
  const wing = [[0.5, 1.1], [1.2, 0.55], [3.5, -1.7], [3.5, -2.5], [0.5, -2.2]];
  for (const s of [-1, 1]) {
    const pts = wing.map(([x, z]) => [x * s, z]);
    b.add(plate(pts, 0.14), WHITE, 0, 1.4, 0, 0, 0, s * 0.06);
    b.add(plate(pts.map(([x, z]) => [s * 0.5 + (x - s * 0.5) * 0.62, z * 0.72 - 0.35]), 0.08), GREY, 0, 1.47, 0, 0, 0, s * 0.06);
    b.add(plate([[0, -1.55], [0.95, -2.35], [0.95, -2.75], [-0.35, -2.5], [-0.35, -1.7]], 0.09), CYAN, s * 3.5 + 0.045, 1.65, 0, 0, 0, HALF); // winglet
    b.cyl(0.5, 0.6, 2.0, 18, GREY, s * 0.92, 1.42, -2.0, HALF); b.cyl(0.62, 0.62, 0.35, 18, WHITE, s * 0.92, 1.42, -1.1, HALF); b.cyl(0.66, 0.56, 0.4, 18, DARK, s * 0.92, 1.42, -3.05, HALF);
    b.cyl(0.08, 0.06, 1.5, 8, DARK, s * 2.1, 1.2, 0.3, HALF);
  }
  g.add(b.mesh(paint()));
  const glass = put(g, ball, glassOf(0x0f3550), 0, 1.68, 1.05); glass.scale.set(0.52, 0.42, 1.15); glass.castShadow = true;
  // lines and engines that glow
  const lb = new Baker(); for (const s of [-1, 1]) { lb.box(0.05, 0.05, 3.4, CYAN, s * 0.88, 1.32, 0.1); lb.box(1.9, 0.035, 0.06, CYAN, s * 2.1, 1.38, -2.27, 0, 0, s * 0.06); }
  g.add(lb.mesh(neon(CYAN, 1.5), false));
  const fires = [];
  for (const s of [-1, 1]) {
    put(g, new THREE.CircleGeometry(0.5, 24), neon(0x7fe6ff, 1.5), s * 0.92, 1.42, -3.22).rotation.y = Math.PI;
    const f = put(g, new THREE.ConeGeometry(0.44, 1, 18, 1, true).rotateX(-HALF).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x46c8ff).multiplyScalar(1.1), transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), s * 0.92, 1.42, -3.24);
    fires.push(f);
  }
  const lift = [[0, 1.6], [-1.7, -1.4], [1.7, -1.4]].map(([x, z]) => { put(g, new THREE.CylinderGeometry(0.3, 0.3, 0.1, 16), neon(0x7fe6ff, 1.2), x, 0.98 + Math.abs(x) * 0.14, z); return put(g, new THREE.ConeGeometry(0.34, 1, 14, 1, true).translate(0, -0.5, 0).rotateX(0), fires[0].material, x, 0.95 + Math.abs(x) * 0.14, z); });
  for (const c of lift) c.rotation.x = 0;
  // legs: they go up in the air
  const legs = [[0, 1.7], [-1.3, -1.6], [1.3, -1.6]].map(([x, z]) => { const l = new THREE.Group(), k = new Baker(); k.cyl(0.07, 0.09, 1.0, 8, DARK, 0, -0.5, 0); k.box(0.5, 0.07, 0.7, GREY, 0, -0.98, 0.05); l.position.set(x, 1.02, z); l.add(k.mesh(paint())); g.add(l); return l; });
  sign(g, 'RSC', '#17324a', 0.42, [[0.765, 1.42, -1.0], [-0.765, 1.42, -1.0]]);
  const lamps = blink([[put(g, new THREE.SphereGeometry(0.1, 8, 6), neon(0xff4466, 4), 3.5, 1.7, -1.6), 1, 0.2], [put(g, new THREE.SphereGeometry(0.1, 8, 6), neon(0x44ff99, 4), -3.5, 1.7, -1.6), 1, 0.2]]);
  let gear = 1;
  return {
    g, mount: gunsAt(g, 0.5, 1.5, 0.75),
    update(dt, t, s) {
      const push = Math.max(0.06, (s.power - 0.3) * (0.7 + Math.max(0, s.go) * 1.6 + (s.turbo ? 1.4 : 0)));
      fires.forEach((f, i) => { f.scale.set(1, 1, push * 1.7 * (0.9 + 0.1 * Math.sin(t * 47 + i * 2))); f.visible = s.power > 0.3; });
      for (const l of lift) { l.visible = s.power > 0.35; l.scale.set(1, (0.35 + Math.max(0, s.climb) * 0.8) * (0.9 + 0.1 * Math.sin(t * 60)), 1); }
      gear += ((s.landed || s.low ? 1 : 0) - gear) * Math.min(1, dt * 4);
      for (const l of legs) { l.scale.y = Math.max(0.02, gear); l.visible = gear > 0.06; }
      lamps(t, true);
    },
  };
}

// ---------- Mars: tiltrotor with four fans ----------
function tiltrotor() {
  const g = new THREE.Group(), b = new Baker(), CREAM = 0xefe8da, ORANGE = 0xe0622a, GREY = 0x6d7077, DARK = 0x33353b;
  b.add(ball, CREAM, 0, 1.35, 0.1, 0, 0, 0, 1.0, 0.82, 2.0);
  b.add(ball, ORANGE, 0, 1.12, 0.05, 0, 0, 0, 1.02, 0.55, 1.95);
  b.box(1.5, 0.1, 2.0, 0x1f3a5f, 0, 2.2, -0.55, 0.05); for (let k = -1; k < 2; k++) b.box(1.52, 0.11, 0.03, 0xaab4c2, 0, 2.2, -0.55 + k * 0.5, 0.05); // solar panel
  b.box(0.9, 0.5, 0.7, GREY, 0, 1.4, -1.95); b.cyl(0.05, 0.05, 1.0, 6, GREY, 0.45, 2.5, -1.6); b.add(new THREE.SphereGeometry(0.32, 14, 6, 0, Math.PI * 2, 0, 1.1), CREAM, -0.45, 2.3, -1.7, -2.2);
  for (const s of [-1, 1]) for (const z of [1.35, -1.55]) b.box(1.5, 0.16, 0.3, DARK, s * 1.35, 1.72, z, 0, 0, s * 0.12);
  for (const s of [-1, 1]) for (const z of [0.95, -0.95]) { b.cyl(0.05, 0.06, 0.95, 8, DARK, s * 0.88, 0.47, z, 0, 0, s * 0.35); b.cyl(0.24, 0.28, 0.09, 12, GREY, s * 1.05, 0.05, z); }
  g.add(b.mesh(paint()));
  const glass = put(g, ball, glassOf(0x5a3a20), 0, 1.55, 0.85); glass.scale.set(0.82, 0.6, 1.2); glass.castShadow = true;
  sign(g, 'RSC', '#e0622a', 0.42, [[1.0, 1.6, -0.45], [-1.0, 1.6, -0.45]]);
  const fans = [];
  const shell = new THREE.TorusGeometry(1.05, 0.11, 8, 30).rotateX(HALF), wind = air(0xffe0bd, 0);
  for (const s of [-1, 1]) for (const z of [1.5, -1.7]) {
    const f = new THREE.Group(); f.position.set(s * 2.5, 1.95, z);
    const k = new Baker(); k.add(shell, ORANGE, 0, 0, 0); k.cyl(0.18, 0.12, 0.34, 10, DARK, 0, 0, 0); k.box(2.0, 0.05, 0.08, GREY, 0, -0.1, 0); f.add(k.mesh(paint()));
    const prop = new THREE.Group(), p = new Baker(); for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; p.box(0.17, 0.035, 0.92, DARK, Math.sin(a) * 0.5, 0.06, Math.cos(a) * 0.5, 0, a, 0.25); } prop.add(p.mesh(paint())); f.add(prop);
    const d = put(f, new THREE.CircleGeometry(1.0, 26).rotateX(-HALF), wind, 0, 0.07, 0);
    g.add(f); fans.push({ f, prop, d, s, dir: s * Math.sign(z) });
  }
  const lamps = blink([[put(g, new THREE.SphereGeometry(0.08, 8, 6), neon(0xff8a3d, 4), 0.45, 3.02, -1.6), 1.2, 0.18]]);
  put(g, new THREE.SphereGeometry(0.1, 8, 6), neon(0xfff0d0, 3), 0.4, 1.05, 1.85); put(g, new THREE.SphereGeometry(0.1, 8, 6), neon(0xfff0d0, 3), -0.4, 1.05, 1.85);
  let turn = 0;
  return {
    g, mount: gunsAt(g, 0.3, 0.9, 0.75),
    update(dt, t, s) {
      turn += dt * s.power * 38; wind.opacity = Math.max(0, s.power - 0.3) * 0.24;
      for (const f of fans) { f.prop.rotation.y = turn * f.dir; f.d.visible = s.power > 0.32; f.f.rotation.x += ((s.landed ? 0 : s.go * 0.75) - f.f.rotation.x) * Math.min(1, dt * 4); f.f.rotation.z += ((s.landed ? 0 : -s.turn * 0.22 + s.side * -0.3) - f.f.rotation.z) * Math.min(1, dt * 4); }
      lamps(t, true);
    },
  };
}

const MAKE = { heli: helicopter, ship: starship, tilt: tiltrotor, dragon: createDragon };
export const RESTING = { power: 0, landed: true, low: true, go: 0, climb: 0, turn: 0, side: 0, fire: false, turbo: false, dead: false };
// → { g, mount (where the guns hang), mouth and seat (the dragon), update(dt, t, how it flies) }
export function createCraft(kind) {
  const c = MAKE[kind]();
  c.kind = kind; c.live = false; // live: somebody flies it
  c.g.userData.mount = c.mount;
  c.g.userData.dims = { hw: 1.2, hl: 2.4, h: 2.6 }; // its body, without the blades or the wings
  c.g.traverse((o) => { if (o.isMesh && !o.material.transparent && o.material.toneMapped !== false) o.castShadow = o.receiveShadow = true; });
  c.update(0, 0, RESTING);
  return c;
}
