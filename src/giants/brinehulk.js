// Brinehulk: a crustacean as tall as a tower. Coral shell with barnacles, four legs, eyes on stalks,
// one enormous pincer and one small, and two spouts that throw salt water.
import * as THREE from 'three';
import { coneGeo } from '../themes/urban/parts.js';
import { HALF, ball, damp, dispose, glow, joint, piece, skin, smooth, swing } from './rig.js';

const SHELL = 0xd9603f, RIM = 0xa63d33, BELLY = 0xf0cfa0, LEG = 0xc4523a, TIP = 0x5b2436, SHELLFISH = 0xe9e2d2, WEED = 0x3f8f6b, PEARL = 0xbdf5e6;

export function createBrinehulk() {
  const g = new THREE.Group(), hide = skin(0.6), spouts = new THREE.MeshStandardMaterial({ color: 0x7fd8c8, roughness: 0.3, emissive: 0x49e0c0, emissiveIntensity: 0, flatShading: true });
  const hips = joint(g, 0, 4.2, 0), body = joint(hips);
  piece(body, hide, (b) => {
    b.add(ball, SHELL, 0, 1.5, -0.5, -0.12, 0, 0, 3.1, 2.3, 2.3); b.add(ball, RIM, 0, 0.55, -0.2, 0, 0, 0, 3.35, 0.7, 2.45); b.add(ball, BELLY, 0, 0.1, 0.25, 0, 0, 0, 2.6, 0.95, 1.95);
    for (const [x, y, z, r] of [[-1.5, 3.1, -0.4, 0.42], [-0.9, 3.55, -0.9, 0.3], [1.3, 3.25, -1, 0.5], [2.1, 2.55, -0.2, 0.3], [0.2, 3.72, -0.2, 0.36], [-2.3, 2.3, -1, 0.34]]) { b.cyl(r * 0.55, r, r * 1.5, 7, SHELLFISH, x, y, z, 0, 0, -x * 0.22); b.cyl(r * 0.35, r * 0.35, 0.06, 7, TIP, x * 1.06, y + r * 0.78, z, 0, 0, -x * 0.22); }
    for (const [x, z, s] of [[-2.8, 0.9, 1], [2.9, 0.5, 1.2], [-1.9, -2.2, 1.3], [1.6, -2.3, 1]]) for (let k = 0; k < 3; k++) b.box(0.16, 1.5 * s, 0.07, WEED, x + k * 0.22, 0.1 - k * 0.12, z, 0.1 * k, 0.4 * k, 0.12 * (k - 1));
    for (let k = -3; k <= 3; k++) b.add(coneGeo(0.24, 0.75, 5), RIM, k * 0.8, 0.65 - Math.abs(k) * 0.03, 2.25 - Math.abs(k) * 0.24, HALF);
  });
  // the two spouts at the front of the shell
  piece(body, spouts, (b) => { for (const s of [-1, 1]) b.cyl(0.3, 0.45, 0.8, 9, 0xffffff, s * 0.62, 1.75, 1.75, HALF * 0.8); });
  const mouth = joint(body, 0, 1.75, 2.3);
  const jaws = [1, -1].map((s) => { const j = joint(body, s * 0.42, 0.35, 2.0); piece(j, hide, (b) => { b.box(0.3, 0.75, 0.3, RIM, 0, -0.3, 0.05); b.add(coneGeo(0.17, 0.5, 5), SHELLFISH, -s * 0.12, -0.78, 0.08, Math.PI); }); return j; });
  const stalks = [1, -1].map((s) => { const j = joint(body, s * 1.05, 2.5, 1.35); piece(j, hide, (b) => { b.cyl(0.13, 0.2, 1.5, 8, LEG, 0, 0.7, 0); b.add(ball, BELLY, 0, 1.55, 0, 0, 0, 0, 0.42, 0.42, 0.42); }); piece(j, glow(PEARL, 1.1), (b) => b.add(ball, 0xffffff, 0, 1.58, 0.2, 0, 0, 0, 0.3, 0.3, 0.27)); piece(j, hide, (b) => b.box(0.1, 0.36, 0.08, TIP, 0, 1.58, 0.47)); return j; });

  // the arms: k is the size of the pincer
  const arm = (s, k) => {
    const a = joint(body, s * 2.75, 0.75, 0.9), e = joint(a, s * 0.75, 0.2, 1.25), claw = joint(e, 0, 0, 0.5);
    piece(a, hide, (b) => { b.add(ball, LEG, s * 0.35, 0.1, 0.6, 0, s * 0.5, 0, 0.6, 0.6, 1.1); });
    piece(e, hide, (b) => b.add(ball, RIM, 0, 0, 0.1, 0, 0, 0, 0.55, 0.55, 0.55));
    piece(claw, hide, (b) => { b.add(ball, SHELL, 0, 0, 0.9 * k, 0, 0, 0, 0.8 * k, 1.0 * k, 1.15 * k); b.add(coneGeo(0.52 * k, 2.1 * k, 7), SHELL, 0, -0.42 * k, 2.2 * k, HALF); b.add(coneGeo(0.2 * k, 0.6 * k, 6), TIP, 0, -0.42 * k, 3.15 * k, HALF); for (let i = 0; i < 3; i++) b.add(ball, SHELLFISH, 0, -0.08 * k, (1.6 + i * 0.42) * k, 0, 0, 0, 0.16 * k, 0.14 * k, 0.16 * k); });
    const thumb = joint(claw, 0, 0.45 * k, 1.35 * k);
    piece(thumb, hide, (b) => { b.add(coneGeo(0.42 * k, 1.9 * k, 7), RIM, 0, 0.1 * k, 0.75 * k, HALF); b.add(coneGeo(0.17 * k, 0.5 * k, 6), TIP, 0, 0.1 * k, 1.65 * k, HALF); });
    return { a, e, claw, thumb, s };
  };
  const big = arm(1, 1.45), small = arm(-1, 0.75);
  // four legs, each one with its knee above the shell
  const legs = [[1, 0.7], [-1, 0.7], [1, -1.3], [-1, -1.3]].map(([s, z], i) => {
    const a = joint(hips, s * 2.2, 0.2, z), e = joint(a, s * 1.75, 0.95, 0);
    piece(a, hide, (b) => b.cyl(0.42, 0.55, 2.1, 8, LEG, s * 0.88, 0.48, 0, 0, 0, s * -1.07));
    piece(e, hide, (b) => { b.add(ball, RIM, 0, 0, 0, 0, 0, 0, 0.55, 0.55, 0.55); b.cyl(0.46, 0.3, 3.3, 8, LEG, s * 0.3, -1.6, 0, 0, 0, s * 0.18); b.add(coneGeo(0.34, 2.1, 7), TIP, s * 0.62, -4.2, 0, Math.PI); });
    return { a, e, s, turn: s * (z > 0 ? -0.4 : 0.4), odd: i === 0 || i === 3 ? 1 : -1 };
  });

  let charge = 0;
  const S = { lean: 0, turn: 0, drop: 0, slide: 0, up: 0.1, out: 0, reach: 0, open: 0.3, up2: 0.1 };
  return {
    g, mouth, chest: joint(body, 0, 1.2, 1.2), dispose: () => dispose(g),
    // f: how it is in the duel (does, t, walk, hurt) · k: 0-1 of its move
    update(dt, t, f, k) {
      const to = { lean: 0, turn: 0, drop: 0, slide: 0, up: 0.15, out: 0.1, reach: 0, open: 0.28 + Math.sin(t * 1.7) * 0.12, up2: 0.2 }, d = f.does, step = d === 'walk' || d === 'leave' ? f.walk * Math.PI : 0;
      let speed = 7, want = 0, fall = 0;
      if (d === 'pinch') { const go = k > 0.34 && k < 0.72; to.turn = k < 0.34 ? -0.35 : go ? 0.5 : 0; to.reach = go ? 1.9 : k < 0.34 ? -0.7 : 0; to.open = k < 0.46 ? 0.95 : 0; to.lean = go ? 0.12 : -0.05; speed = 15; }
      if (d === 'slam') { const lift = k < 0.42; to.up = lift ? 1.75 : k < 0.75 ? -0.5 : 0.15; to.up2 = lift ? 1.5 : -0.4; to.lean = lift ? -0.42 : k < 0.75 ? 0.3 : 0; to.open = 0.05; speed = lift ? 8 : 20; }
      if (d === 'ram') { const h = swing(k, 0.5); to.drop = k < 0.32 ? 1.1 : 0.5 * h; to.slide = k < 0.32 ? -1.2 : 3.4 * h; to.lean = k < 0.32 ? 0.1 : 0.34 * h; to.up = to.up2 = -0.2; speed = 13; }
      if (d === 'spout') { want = k < 0.46 ? k / 0.46 : 1 - smooth((k - 0.8) / 0.2); to.lean = k < 0.4 ? -0.3 : 0.04; to.drop = 0.5; to.out = 0.55; to.up = to.up2 = 0.4; }
      if (d === 'win' || (d === 'arrive' && f.landed)) { to.up = 1.5 + Math.sin(t * 6) * 0.25; to.up2 = 1.5 - Math.sin(t * 6) * 0.25; to.open = 0.5 + Math.sin(t * 12) * 0.45; to.lean = -0.2; }
      if (d === 'down') { fall = smooth(f.t / 1.5); to.open = 0.7; to.up = to.up2 = 0.9 * fall; }
      if (f.hurt > 0) { to.lean -= f.hurt * 0.3; to.slide -= f.hurt * 0.8; to.turn += Math.sin(t * 30) * 0.07 * f.hurt; }
      for (const key of Object.keys(to)) S[key] = damp(S[key], to[key], dt, speed);
      charge = damp(charge, want, dt, 9);
      // beaten, it ends on its back with the legs in the air
      hips.position.set(0, 4.2 + Math.sin(t * 1.4) * 0.06 + Math.abs(Math.sin(step)) * 0.12 - S.drop + fall * -1.2, S.slide); hips.rotation.set(0, S.turn * 0.6, fall * Math.PI * 0.96);
      body.rotation.set(S.lean, S.turn * 0.4, Math.sin(step) * 0.05);
      for (const [m, up, r] of [[big, S.up, S.reach], [small, S.up2, S.reach * -0.3]]) { m.a.rotation.set(-up * 0.75, m.s * (S.out - 0.18 - Math.max(0, r) * 0.15), 0); m.e.position.z = 1.25 + r * 0.75; m.e.rotation.set(-up * 0.55, m.s * (S.out - 0.35), 0); m.thumb.rotation.x = -S.open * 0.8; }
      legs.forEach((l) => { const p = Math.sin(step + (l.odd > 0 ? 0 : Math.PI)); l.a.rotation.set(0, l.turn + p * 0.22 * l.s, l.s * (Math.max(0, step ? Math.cos(step + (l.odd > 0 ? 0 : Math.PI)) : 0) * 0.16 + S.drop * 0.17)); l.e.rotation.z = l.s * (-S.drop * 0.2 + fall * (0.7 + Math.sin(t * 7 + l.turn * 9) * 0.12)); });
      stalks.forEach((j, i) => { j.rotation.set(Math.sin(t * 1.1 + i * 2) * 0.12 + f.hurt * 0.5, 0, (i ? 1 : -1) * (0.22 + Math.sin(t * 0.8 + i) * 0.08) + fall * 0.4); });
      jaws.forEach((j, i) => { j.rotation.z = (i ? -1 : 1) * (0.12 + Math.max(0, Math.sin(t * 5 + i)) * 0.25); });
      spouts.emissiveIntensity = charge * 1.8;
    },
  };
}
