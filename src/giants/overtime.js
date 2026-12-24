// Overtime: the robot of the building site. White and orange, a crane cab for a head, tracks for feet,
// a digger bucket on one arm and a wrecking ball on a chain on the other. It comes down on a parachute.
import * as THREE from 'three';
import { HALF, ball, damp, dispose, glow, joint, piece, skin, smooth, swing } from './rig.js';

const ORANGE = 0xf2811d, CREAM = 0xf3ead9, TAR = 0x34383f, IRON = 0x7b838c, RUST = 0x9a5434, GLASS = 0x6fb7c9;

export function createOvertime() {
  const g = new THREE.Group(), paint = skin(0.55, 0.15), lamps = glow(0xfff0c0, 1.4), beacon = new THREE.MeshStandardMaterial({ color: 0xffa51f, emissive: 0xff8a00, emissiveIntensity: 0.4, roughness: 0.3 });
  const hips = joint(g, 0, 3.6, 0);
  piece(hips, paint, (b) => { b.box(3.0, 0.7, 1.7, TAR, 0, 0, 0); b.cyl(1.0, 1.15, 0.5, 14, IRON, 0, 0.5, 0); });
  const body = joint(hips, 0, 0.75, 0);
  piece(body, paint, (b) => {
    // a body like a container, with the boiler behind and the stripes of the works in front
    b.box(3.7, 2.7, 2.2, ORANGE, 0, 1.4, 0); b.box(3.85, 0.28, 2.35, TAR, 0, 0.18, 0); b.box(3.85, 0.28, 2.35, TAR, 0, 2.68, 0); b.box(2.5, 1.35, 0.1, CREAM, 0, 1.55, 1.13);
    for (let k = -3; k <= 3; k++) b.box(0.2, 0.62, 0.06, k % 2 ? TAR : CREAM, k * 0.45, 0.55, 1.14, 0, 0, -0.6);
    b.cyl(0.95, 0.95, 2.5, 14, RUST, 0, 1.4, -1.5); for (const y of [0.5, 1.4, 2.3]) b.cyl(1.0, 1.0, 0.1, 14, TAR, 0, y, -1.5);
    for (const s of [-1, 1]) { b.cyl(0.2, 0.26, 2.1, 9, IRON, s * 1.15, 3.4, -1.25); b.cyl(0.29, 0.29, 0.2, 9, TAR, s * 1.15, 4.45, -1.25); }
  });
  const gauge = joint(body, 0, 1.6, 1.22), needle = joint(gauge, 0, 0, 0.05);
  piece(gauge, paint, (b) => { b.cyl(0.5, 0.5, 0.08, 18, TAR, 0, 0, 0, HALF); b.cyl(0.42, 0.42, 0.1, 18, 0xffffff, 0, 0, 0, HALF); });
  piece(needle, paint, (b) => b.box(0.06, 0.36, 0.04, 0xc0392b, 0, 0.16, 0.02));
  const vents = [1, -1].map((s) => joint(body, s * 1.15, 4.6, -1.25));

  // the head: the cab of a crane, off to one side, with its two lamps and its beacon
  const head = joint(body, -0.35, 2.85, 0.15);
  piece(head, paint, (b) => { b.box(1.7, 0.2, 1.5, TAR, 0, 0.1, 0); b.box(1.6, 1.15, 0.12, CREAM, 0, 0.75, -0.68); for (const [x, z] of [[-0.74, 0.62], [0.74, 0.62], [-0.74, -0.62], [0.74, -0.62]]) b.box(0.14, 1.2, 0.14, CREAM, x, 0.78, z); b.box(1.45, 0.95, 1.2, GLASS, 0, 0.72, 0); b.box(1.95, 0.2, 1.75, ORANGE, 0, 1.42, 0.05); b.cyl(0.24, 0.24, 0.2, 10, TAR, 0.4, 1.6, 0); });
  piece(head, lamps, (b) => { for (const s of [-1, 1]) b.cyl(0.24, 0.24, 0.14, 12, 0xffffff, s * 0.42, 0.8, 0.68, HALF); });
  piece(head, beacon, (b) => b.cyl(0.19, 0.21, 0.32, 10, 0xffffff, 0.4, 1.85, 0));

  const shoulder = (s) => { const a = joint(body, s * 2.15, 2.2, 0); piece(a, paint, (b) => { b.cyl(0.62, 0.62, 0.7, 14, TAR, 0, 0, 0, 0, 0, HALF); b.cyl(0.3, 0.3, 0.8, 10, CREAM, 0, 0, 0, 0, 0, HALF); }); return a; };
  // right: the digger. boom, stick and bucket
  const boom = shoulder(1), stick = joint(boom, 0.25, -1.9, 0), bucket = joint(stick, 0, -1.8, 0);
  piece(boom, paint, (b) => { b.box(0.6, 2.0, 0.75, ORANGE, 0.25, -0.95, 0); b.cyl(0.13, 0.13, 1.5, 8, IRON, 0.25, -0.9, 0.52); });
  piece(stick, paint, (b) => { b.cyl(0.4, 0.4, 0.75, 12, TAR, 0, 0, 0, 0, 0, HALF); b.box(0.5, 1.8, 0.55, ORANGE, 0, -0.9, 0); b.cyl(0.11, 0.11, 1.2, 8, IRON, 0, -0.8, -0.4); });
  piece(bucket, paint, (b) => { b.box(1.7, 0.2, 1.5, IRON, 0, -0.9, 0.25); b.box(1.7, 1.1, 0.2, IRON, 0, -0.45, -0.42); for (const s of [-1, 1]) b.box(0.16, 1.0, 1.2, IRON, s * 0.78, -0.48, 0.1); for (let k = -2; k <= 2; k++) b.box(0.2, 0.18, 0.5, CREAM, k * 0.36, -0.9, 1.15); });
  // left: a lattice jib with the chain and the ball
  const jib = shoulder(-1), tip = joint(jib, -0.25, -2.7, 0);
  piece(jib, paint, (b) => { for (const x of [-0.5, 0]) for (const z of [-0.25, 0.25]) b.box(0.12, 2.8, 0.12, ORANGE, x, -1.35, z); for (let k = 0; k < 5; k++) { b.box(0.62, 0.09, 0.09, CREAM, -0.25, -0.35 - k * 0.55, 0.25, 0, 0, k % 2 ? 0.7 : -0.7); b.box(0.62, 0.09, 0.09, CREAM, -0.25, -0.35 - k * 0.55, -0.25, 0, 0, k % 2 ? -0.7 : 0.7); } b.cyl(0.32, 0.32, 0.7, 12, TAR, -0.25, -2.7, 0, 0, 0, HALF); });
  const chain = new THREE.InstancedMesh(new THREE.TorusGeometry(0.13, 0.045, 5, 8), new THREE.MeshStandardMaterial({ color: IRON, roughness: 0.5, metalness: 0.5 }), 40); chain.frustumCulled = false; g.add(chain);
  const wreck = joint(g); piece(wreck, paint, (b) => { b.add(ball, TAR, 0, 0, 0, 0, 0, 0, 0.95, 0.95, 0.95); b.cyl(0.98, 0.98, 0.14, 18, CREAM, 0, 0, 0); b.cyl(0.22, 0.3, 0.35, 8, IRON, 0, 0.98, 0); });

  const legs = [1, -1].map((s) => {
    const a = joint(hips, s * 1.05, -0.2, 0), e = joint(a, 0, -1.35, 0), f = joint(e, 0, -1.3, 0);
    piece(a, paint, (b) => { b.box(0.85, 1.35, 0.9, CREAM, 0, -0.6, 0); b.cyl(0.48, 0.48, 1.0, 12, TAR, 0, -1.35, 0, 0, 0, HALF); });
    piece(e, paint, (b) => { b.box(0.75, 1.1, 0.8, ORANGE, 0, -0.65, 0); for (const x of [-0.45, 0.45]) b.cyl(0.1, 0.1, 1.1, 8, IRON, x, -0.6, 0.3); });
    piece(f, paint, (b) => { b.box(1.25, 0.55, 2.3, TAR, 0, -0.4, 0.15); b.box(1.4, 0.2, 1.7, ORANGE, 0, -0.02, 0.1); for (const z of [-0.75, 0.15, 1.05]) b.cyl(0.24, 0.24, 1.32, 12, IRON, 0, -0.42, z, 0, 0, HALF); });
    return { a, e, f };
  });
  // the parachute, of cloth in slices
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), dome = new THREE.SphereGeometry(5.6, 16, 6, 0, Math.PI * 2, 0, 1.25).toNonIndexed();
  { const p = dome.attributes.position, c = new Float32Array(p.count * 3), A = new THREE.Color(ORANGE), B = new THREE.Color(CREAM); for (let i = 0; i < p.count; i += 3) { const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, z = (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3, k = Math.floor(((Math.atan2(z, x) + Math.PI) / Math.PI) * 4) % 2 ? A : B; for (let j = 0; j < 3; j++) k.toArray(c, (i + j) * 3); } dome.setAttribute('color', new THREE.BufferAttribute(c, 3)); dome.computeVertexNormals(); }
  const chute = joint(g, 0, 10.5, -0.5); { const m = new THREE.Mesh(dome, cloth); m.position.y = 1.6; chute.add(m); }
  piece(chute, paint, (b) => { for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2, x = Math.cos(a) * 5.2, z = Math.sin(a) * 5.2, L = Math.hypot(x, z, 6.4), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 6.4, z).normalize())); b.cyl(0.035, 0.035, L, 4, TAR, x / 2, 0.2, z / 2, e.x, e.y, e.z); } });

  let heat = 0, cloth1 = 0;
  const S = { lean: 0, turn: 0, b: -0.6, s: -1.0, k: 0.4, j: -0.9, jz: 0.15, l0: 0 }, from = new THREE.Vector3(), at = new THREE.Vector3(), inv = new THREE.Matrix4(), mat = new THREE.Matrix4(), rot = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), eul = new THREE.Euler(), hang = new THREE.Vector3(0, -3, 0), pull = new THREE.Vector3(0, -3, 0);
  return {
    g, vents, ball: wreck, chest: joint(body, 0, 1.4, 1.2), dispose: () => { dispose(g); chain.dispose(); },
    // reach: how far away the other one is, in units of the model · chuted: it hangs from the parachute
    update(dt, t, f, k, { reach = 6, chuted = false } = {}) {
      const to = { lean: 0.04, turn: 0, b: -0.6, s: -1.0, k: 0.4, j: -0.9, jz: 0.15, l0: 0 }, d = f.does, step = d === 'walk' ? Math.sin(f.walk * Math.PI) : 0;
      let speed = 8, want = 0.15, fall = 0; pull.set(Math.sin(t * 1.6) * 0.35, -2.6, Math.sin(t * 1.1) * 0.3);
      if (d === 'scoop') { const h = swing(k, 0.5); to.b = k < 0.35 ? 0.7 : -1.9 * h; to.s = k < 0.35 ? -0.4 : -0.5; to.k = k < 0.35 ? -0.6 : 1.2 * h; to.turn = k < 0.35 ? -0.4 : 0.55 * h; to.lean = 0.04 + 0.22 * h; speed = 14; }
      if (d === 'stomp') { const h = k < 0.46 ? smooth(k / 0.4) : 0; to.l0 = h; to.lean = -0.18 * h; speed = k < 0.46 ? 9 : 26; }
      if (d === 'wreck') { const a = smooth((k - 0.12) / 0.34), back = smooth((k - 0.62) / 0.3); to.j = k < 0.2 ? 0.8 : k < 0.7 ? -1.75 : -0.9; to.turn = k < 0.2 ? 0.5 : k < 0.7 ? -0.35 : 0; to.lean = k < 0.7 ? 0.12 : 0.04; speed = 12; pull.lerp(at.set(0, 2.4 * Math.sin(Math.PI * a) - 1.2, Math.max(3, reach - 3.2)), a * (1 - back)); }
      if (d === 'steam') { want = k < 0.4 ? k / 0.4 : 1 - smooth((k - 0.82) / 0.18); to.lean = k < 0.38 ? -0.15 : 0.42; to.b = -0.2; to.jz = 0.6; to.j = -0.3; }
      if (d === 'win' || (d === 'arrive' && f.landed)) { to.b = -2.5; to.s = -0.5 + Math.sin(t * 9) * 0.2; to.k = Math.sin(t * 9) * 0.6; to.lean = -0.08; }
      if (d === 'down') { fall = smooth(f.t / 1.6); to.b = -0.2; to.s = -0.2; to.j = -0.2; }
      if (chuted) { to.b = -0.3; to.s = -0.4; to.j = -0.3; to.l0 = 0.25; }
      if (f.hurt > 0) { to.lean -= f.hurt * 0.3; to.turn += Math.sin(t * 34) * 0.09 * f.hurt; }
      for (const key of Object.keys(to)) S[key] = damp(S[key], to[key], dt, speed);
      heat = damp(heat, want, dt, 7); cloth1 = damp(cloth1, chuted ? 1 : 0, dt, 3);
      hips.position.y = 3.6 + Math.abs(step) * 0.12 - fall * 2.1; hips.rotation.set(fall * 1.35, S.turn * 0.3, step * 0.05);
      body.rotation.set(S.lean, S.turn * 0.8, 0); head.rotation.set(-S.lean * 0.5, -S.turn * 0.7 + Math.sin(t * 0.8) * 0.15 * (1 - fall), fall * 0.5);
      boom.rotation.x = S.b - step * 0.15; stick.rotation.x = S.s; bucket.rotation.x = S.k; jib.rotation.set(S.j, 0, -S.jz); needle.rotation.z = 1.9 - heat * 3.8 + Math.sin(t * 22) * 0.06;
      legs.forEach((l, i) => { const p = i ? -step : step, up = i ? 0 : S.l0; l.a.rotation.x = -p * 0.35 - up * 1.15; l.e.rotation.x = Math.max(0, p) * 0.5 + up * 1.3; l.f.rotation.x = -(l.a.rotation.x + l.e.rotation.x); });
      beacon.emissiveIntensity = fall > 0.5 ? 0.05 : 0.4 + Math.max(0, Math.sin(t * 7)) * 2;
      chute.visible = cloth1 > 0.03; chute.scale.set(cloth1, 0.4 + cloth1 * 0.6, cloth1); chute.rotation.z = Math.sin(t * 1.3) * 0.06;
      // the chain goes from the tip of the jib to the ball, wherever each one is
      hang.lerp(pull, Math.min(1, dt * (d === 'wreck' ? 16 : 5)));
      g.updateWorldMatrix(true, true); inv.copy(g.matrixWorld).invert(); from.setFromMatrixPosition(tip.matrixWorld).applyMatrix4(inv);
      wreck.position.copy(from).add(hang); wreck.position.y = Math.max(0.95, wreck.position.y); if (d === 'wreck') wreck.rotation.x += dt * 5;
      const n = Math.min(40, Math.max(6, Math.ceil(from.distanceTo(wreck.position) / 0.27)));
      for (let i = 0; i < n; i++) { const u = i / (n - 1); at.lerpVectors(from, wreck.position, u); at.y -= Math.sin(u * Math.PI) * 0.35; mat.compose(at, rot.setFromEuler(eul.set(i % 2 ? HALF : 0, i % 2 ? 0 : HALF, 0)), one); chain.setMatrixAt(i, mat); }
      chain.count = n; chain.instanceMatrix.needsUpdate = true;
    },
  };
}
