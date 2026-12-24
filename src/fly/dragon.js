// The dragon of the medieval city: neck, tail and wings move on their own, it breathes on its nest and spits fire in the air.
import * as THREE from 'three';
import { neon } from '../kit.js';
import { Baker, bakedMat, icoGeo, coneGeo } from '../themes/urban/parts.js';

const SKIN = 0xa93226, DEEP = 0x7c2019, BELLY = 0xe3b45c, HORN = 0x3a2c22, BONE = 0xe9dcc0, LEATHER = 0x5a3620;
const HALF = Math.PI / 2;
const ball = new THREE.SphereGeometry(1, 16, 11);
const scales = () => bakedMat({ roughness: 0.62, metalness: 0.08 });
const damp = (now, to, dt, k) => now + (to - now) * Math.min(1, dt * k);

// the skin between the fingers of a wing: a fan from the first point, with the edge scooped between the tips
function membrane(points, scoop) {
  const [o, ...tips] = points, edge = [];
  tips.forEach((p, i) => { edge.push(p); const q = tips[i + 1]; if (q) for (const k of [0.25, 0.5, 0.75]) { const x = p[0] + (q[0] - p[0]) * k, z = p[1] + (q[1] - p[1]) * k, s = 1 - scoop * Math.sin(k * Math.PI); edge.push([o[0] + (x - o[0]) * s, o[1] + (z - o[1]) * s]); } });
  const pos = [];
  for (let i = 0; i + 1 < edge.length; i++) for (const [x, z] of [o, edge[i], edge[i + 1]]) pos.push(x, 0, z);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  return g;
}
// a bone from one point to another, on the plane of the wing
function bone(b, [x0, z0], [x1, z1], r0, r1, color = DEEP) { const L = Math.hypot(x1 - x0, z1 - z0); b.cyl(r1, r0, L, 7, color, (x0 + x1) / 2, 0, (z0 + z1) / 2, HALF, Math.atan2(x1 - x0, z1 - z0)); }

function wing(side, skin) {
  const root = new THREE.Group(), arm = new THREE.Group(), hand = new THREE.Group();
  root.position.set(side * 0.55, 2.35, 0.55); root.scale.x = side; // both are drawn as the one of +x
  const a = new Baker(); bone(a, [0, 0], [2.5, 0.45], 0.19, 0.12); a.add(icoGeo(0.17, 1), DEEP, 2.5, 0, 0.45);
  arm.add(a.mesh(scales()), new THREE.Mesh(membrane([[0, 0], [2.5, 0.45], [2.35, -2.0], [1.0, -2.1], [-0.1, -1.9]], 0.16), skin));
  hand.position.set(2.5, 0, 0.45);
  const tips = [[3.3, -0.35], [3.15, -1.75], [1.75, -2.75], [-0.15, -2.45]], h = new Baker();
  tips.forEach((p, i) => bone(h, [0, 0], p, i ? 0.065 : 0.1, 0.025)); h.add(coneGeo(0.07, 0.4, 6), BONE, 0.05, 0.05, 0.25, HALF);
  hand.add(h.mesh(scales()), new THREE.Mesh(membrane([[0, 0], ...tips], 0.2), skin));
  arm.add(hand); root.add(arm);
  return { root, arm, hand };
}

function leg(front) {
  const g = new THREE.Group(), b = new Baker(), k = front ? 0.8 : 1;
  b.add(ball, SKIN, 0, -0.28 * k, 0, 0, 0, 0, 0.3 * k, 0.55 * k, 0.4 * k);
  b.cyl(0.17 * k, 0.12 * k, 0.85, 8, SKIN, 0, -0.85, front ? 0.05 : -0.12, front ? 0.12 : -0.25);
  b.add(ball, DEEP, 0, -1.3, 0.12, 0, 0, 0, 0.21, 0.12, 0.3);
  for (const x of [-0.14, 0, 0.14]) b.add(coneGeo(0.05, 0.24, 5), BONE, x, -1.33, 0.48, HALF);
  g.add(b.mesh(scales()));
  return g;
}

function head() {
  const g = new THREE.Group(), b = new Baker(), jaw = new THREE.Group(), j = new Baker();
  b.add(ball, SKIN, 0, 0.06, 0.12, 0, 0, 0, 0.33, 0.29, 0.42);
  b.add(ball, SKIN, 0, 0.02, 0.6, 0, 0, 0, 0.23, 0.17, 0.48); b.add(ball, DEEP, 0, 0.12, 0.92, 0, 0, 0, 0.17, 0.1, 0.16);
  for (const s of [-1, 1]) {
    b.add(coneGeo(0.09, 0.85, 7), HORN, s * 0.2, 0.42, -0.32, -1.05, 0, s * -0.15); b.add(coneGeo(0.05, 0.4, 6), HORN, s * 0.31, 0.1, -0.22, -1.3, 0, s * -0.4);
    b.add(ball, DEEP, s * 0.2, 0.25, 0.3, 0.2, 0, 0, 0.08, 0.06, 0.18);
    for (let k = 0; k < 4; k++) b.add(coneGeo(0.026, 0.12, 4), BONE, s * (0.19 - k * 0.02), -0.11, 0.46 + k * 0.14, Math.PI);
    b.add(coneGeo(0.035, 0.14, 5), HORN, s * 0.08, 0.24, 0.94);
  }
  g.add(b.mesh(scales()));
  const eb = new Baker(); for (const s of [-1, 1]) eb.add(ball, 0xffe14a, s * 0.255, 0.15, 0.32, 0, 0, 0, 0.05, 0.055, 0.085); g.add(eb.mesh(neon(0xffd23f, 2.2), false));
  j.add(ball, BELLY, 0, -0.06, 0.4, 0, 0, 0, 0.19, 0.08, 0.46); j.add(ball, 0xb0413e, 0, 0.0, 0.42, 0, 0, 0, 0.1, 0.04, 0.34);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) j.add(coneGeo(0.022, 0.1, 4), BONE, s * (0.15 - k * 0.02), 0.04, 0.5 + k * 0.14);
  jaw.position.set(0, -0.1, 0.05); jaw.add(j.mesh(scales())); g.add(jaw);
  const mouth = new THREE.Group(); mouth.position.set(0, -0.08, 1.05); g.add(mouth);
  return { g, jaw, mouth };
}

const NECK = 7, TAIL = 11;
export function createDragon() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const b = new Baker();
  b.add(ball, SKIN, 0, 1.75, 0.1, 0, 0, 0, 0.86, 0.82, 1.6); b.add(ball, SKIN, 0, 1.8, -1.1, 0, 0, 0, 0.62, 0.6, 1.0); b.add(ball, SKIN, 0, 1.95, 1.1, 0.4, 0, 0, 0.56, 0.6, 0.8);
  b.add(ball, BELLY, 0, 1.52, 0.2, 0, 0, 0, 0.72, 0.68, 1.5);
  for (let k = 0; k < 5; k++) b.add(coneGeo(0.13, 0.42 - k * 0.03, 5), HORN, 0, 2.6 - k * k * 0.018, -0.55 - k * 0.36, -0.45);
  // saddle
  b.box(0.66, 0.1, 0.78, LEATHER, 0, 2.58, 0.42, 0.1); b.box(0.5, 0.2, 0.1, LEATHER, 0, 2.7, 0.8, -0.1); b.box(0.56, 0.26, 0.1, LEATHER, 0, 2.74, 0.04, -0.15); b.box(1.62, 0.06, 0.14, LEATHER, 0, 2.3, 0.45); for (const s of [-1, 1]) b.box(0.06, 1.0, 0.14, LEATHER, s * 0.82, 1.85, 0.45, 0, 0, s * 0.08);
  body.add(b.mesh(scales()));
  const seat = new THREE.Group(); seat.position.set(0, 2.66, 0.4); body.add(seat);

  const skin = new THREE.MeshStandardMaterial({ color: 0xc9603a, roughness: 0.75, side: THREE.DoubleSide, flatShading: true });
  const wings = [wing(1, skin), wing(-1, skin)]; for (const w of wings) body.add(w.root);
  const legs = [[0.55, 1.35, 1.05, true], [-0.55, 1.35, 1.05, true], [0.6, 1.42, -0.95, false], [-0.6, 1.42, -0.95, false]].map(([x, y, z, front]) => { const l = leg(front); l.position.set(x, y, z); body.add(l); return { l, front }; });

  // neck and tail: rings that follow a curve
  const ring = (r, L, last) => { const k = new Baker(); k.add(ball, SKIN, 0, 0, L / 2, 0, 0, 0, r, r, L * 0.82); k.add(ball, BELLY, 0, -r * 0.3, L / 2, 0, 0, 0, r * 0.8, r * 0.78, L * 0.78); k.add(coneGeo(r * 0.3, r * 0.95, 5), HORN, 0, r * 1.15, L * 0.35, -0.5); if (last) { for (const s of [-1, 1]) k.add(coneGeo(0.24, 0.7, 4), DEEP, s * 0.12, 0, L + 0.15, HALF, s * 0.45, 0, 1, 1, 0.3); } const m = k.mesh(scales()); body.add(m); return m; };
  const NL = 0.36, TL = 0.44;
  const neck = Array.from({ length: NECK }, (_, i) => ring(0.42 - i * 0.026, NL)), tail = Array.from({ length: TAIL }, (_, i) => ring(0.44 - i * 0.036, TL, i === TAIL - 1));
  const skull = head(); body.add(skull.g);
  const _p = new THREE.Vector3(), _d = new THREE.Vector3();
  // chain: each link starts where the one before ends. up and side: its angles
  function chain(links, L, start, back, angle, end) {
    _p.copy(start);
    links.forEach((m, i) => {
      const [up, side] = angle(i), yaw = side + (back ? Math.PI : 0);
      m.position.copy(_p); m.rotation.set(-up, yaw, 0, 'YXZ');
      _p.add(_d.set(Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)).multiplyScalar(L));
      if (end && i === links.length - 1) end(_p, up, side);
    });
  }
  const from = new THREE.Vector3(0, 2.15, 1.5), rump = new THREE.Vector3(0, 1.85, -1.75);

  let beat = 0, open = 0, amp = 0, air = 0, bend = 0, lift = 0, jaw = 0, gazeY = 0, gazeX = 0;
  const out = { g, mount: null, mouth: skull.mouth, seat, flap: null, // flap(): each time the wings go down
    update(dt, t, s) {
      const up = s.landed ? 0 : 1, glide = up && !s.dead ? Math.min(1, Math.max(0, s.go * 1.3 - 0.35)) * (s.climb > 0.25 || s.turbo ? 0 : 1) : 0;
      open = damp(open, s.landed ? s.power * 0.9 : 1, dt, 5); air = damp(air, up, dt, 5); bend = damp(bend, s.turn, dt, 4); lift = damp(lift, s.climb, dt, 4);
      amp = damp(amp, s.dead ? 0 : (0.25 + s.power * 0.75) * (1 - glide * 0.82) * (s.landed && s.power < 0.1 ? 0 : 1), dt, 4);
      const was = Math.sin(beat);
      beat += dt * (6.2 + Math.max(0, s.climb) * 3.4 + (s.turbo ? 3 : 0));
      const w = Math.sin(beat) * amp; // up, down
      if (was > 0 && Math.sin(beat) <= 0 && s.power > 0.2 && amp > 0.3) out.flap?.(amp);
      for (const { arm, hand } of wings) {
        const f = 1 - open; // folded: the arm goes up and back, the hand closes along the body
        arm.rotation.set(0, f * 0.95, 0.12 * open + w * 0.75 + f * 0.75 + (s.dead ? 0.9 : 0), 'YXZ');
        hand.rotation.set(0, f * 1.45, (Math.sin(beat - 0.95) * amp * 0.6 - 0.12) * open - f * 0.35 + (s.dead ? 0.6 : 0), 'YXZ');
        hand.scale.setScalar(1 - f * 0.25);
      }
      const breath = Math.sin(t * 1.7) * (1 - air);
      body.position.y = breath * 0.025 - w * 0.22 * air;
      for (const { l, front } of legs) l.rotation.x = air * (front ? 0.95 : 1.15) + (s.dead ? Math.sin(t * 9 + front) * 0.4 : 0);
      // breathing fire, the head goes where you aim
      gazeY = damp(gazeY, s.gaze ? Math.max(-1.7, Math.min(1.7, s.gaze[0])) : 0, dt, 9); gazeX = damp(gazeX, s.gaze ? Math.max(-1.1, Math.min(0.7, s.gaze[1])) : 0, dt, 9);
      const look = (1 - air) * Math.sin(t * 0.35) * 0.5;
      chain(neck, NL, from, false, (i) => { const k = i / (NECK - 1), rest = 1.25 - k * k * 1.15, fly = 0.42 - k * 0.42 + lift * 0.18; return [rest * (1 - air) + fly * air + breath * 0.02 + gazeX * k * 0.6, look * k + gazeY * Math.min(1, k * 1.3) + bend * -0.3 * k + Math.sin(t * 1.3 - k * 2) * 0.05 * air]; },
        (p, a, side) => { skull.g.position.copy(p); skull.g.rotation.set((1 - air) * 0.12 - lift * 0.1 * air - gazeX * 0.9, side * 1.08, 0, 'YXZ'); });
      chain(tail, TL, rump, true, (i) => { const k = i / (TAIL - 1); return [(-0.62 + k * 0.95) * (1 - air) + (-0.12 + Math.sin(beat * 0.5 - k * 3) * 0.16) * air, Math.sin(t * (1.1 + air * 1.4) - k * 2.6) * (0.14 + k * 0.16) + bend * 0.22 * k]; });
      jaw = damp(jaw, s.fire ? 1 : s.roar ? 0.9 : breath > 0.9 ? 0.12 : 0, dt, 14); skull.jaw.rotation.x = jaw * 0.6;
    } };
  return out;
}
