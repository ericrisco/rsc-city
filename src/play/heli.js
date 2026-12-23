// The helicopter of the police: from four stars up it circles over you, lights you up and shoots. A rocket brings it down.
import * as THREE from 'three';
import { neon } from '../kit.js';
import { Baker, bakedMat } from '../themes/urban/parts.js';

function makeHeli() {
  const b = new Baker(), BODY = 0x14213f, WHITE = 0xf4f4f2, DARK = 0x15181e;
  b.box(1.7, 1.35, 3.0, BODY, 0, 0, 0.1);
  b.box(1.5, 0.95, 1.0, 0x24405e, 0, -0.05, 1.75, 0.35); // nose
  b.box(1.72, 0.3, 2.6, WHITE, 0, -0.18, 0.1);
  b.box(1.3, 0.5, 1.6, DARK, 0, 0.8, -0.2); // engine
  b.box(0.42, 0.5, 3.6, BODY, 0, 0.32, -3.0, 0.04); // tail
  b.box(0.1, 1.3, 0.7, WHITE, 0, 0.95, -4.7, -0.3);
  b.box(1.5, 0.08, 0.45, BODY, 0, 0.45, -4.3);
  for (const s of [-1, 1]) { b.box(0.09, 0.09, 3.2, DARK, s * 0.95, -1.15, 0.2); for (const z of [-0.7, 1.0]) b.box(0.07, 0.6, 0.07, DARK, s * 0.88, -0.86, z, 0, 0, s * 0.25); b.box(0.02, 0.62, 0.9, 0x0e1a26, s * 0.86, 0.22, 0.75); }
  const g = new THREE.Group();
  g.add(b.mesh(bakedMat({ roughness: 0.4, metalness: 0.3 })));
  const rotor = new THREE.Group(); rotor.position.set(0, 1.25, -0.1);
  const blade = new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: 0.6 });
  for (const a of [0, Math.PI / 2]) { const m = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.05, 0.28), blade); m.rotation.y = a; rotor.add(m); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(4.2, 28), new THREE.MeshBasicMaterial({ color: 0x9fb3c8, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2; rotor.add(disc);
  g.add(rotor);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.5, 0.14), blade); tail.position.set(0.16, 0.95, -4.75); g.add(tail);
  const lamps = [[0xff2a3a, 0.75], [0x2a6bff, -0.75]].map(([c, x]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.14, 0.25), neon(c, 4)); m.position.set(x, -0.75, 0.6); g.add(m); return m; });
  // the beam: a cone of light, without a lamp that would make every material be prepared again
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 3.4, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xdff1ff, transparent: true, opacity: 0.045, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.geometry.translate(0, -0.5, 0);
  const spot = new THREE.Mesh(new THREE.CircleGeometry(3.4, 32), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }));
  spot.rotation.x = -Math.PI / 2;
  return { g, rotor, tail, lamps, beam, spot };
}

const HIGH = 24, ROUND = 20;
export function createHeli({ scene, r, from, sound, fire, sees, smoke, explode, roofAt, groundY, onDown }) {
  const { g, rotor, tail, lamps, beam, spot } = makeHeli();
  const pos = g.position.set(from.x + (r() < 0.5 ? -120 : 120), HIGH + 30, from.z + (r() - 0.5) * 100);
  const vel = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), light = new THREE.Vector3().copy(from);
  scene.add(g, beam, spot);
  let hp = 320, ang = r() * 6, t = 0, cd = 3, burst = 0, falling = 0, spin = 0, gone = false;

  function hurt(n) {
    if (falling || gone) return;
    hp -= n;
    if (hp <= 0) { falling = 0.01; beam.visible = spot.visible = false; onDown(pos.clone()); }
  }
  // returns whether it sees you
  function update(dt, target, { leaving, stars }) {
    t += dt;
    rotor.rotation.y += dt * (falling ? 14 : 32); tail.rotation.x += dt * 40;
    lamps[0].visible = Math.sin(t * 12) > 0; lamps[1].visible = !lamps[0].visible;
    sound.rotor(gone ? null : pos);
    if (falling) {
      falling += dt; spin += dt * 5;
      vel.y -= 13 * dt; pos.addScaledVector(vel, dt); g.rotation.set(0.35, g.rotation.y + spin * dt, Math.sin(t * 7) * 0.4);
      if (r() < dt * 30) smoke(_a.copy(pos), 0.8, 1);
      if (pos.y < Math.max(groundY(pos.x, pos.z), roofAt(pos.x, pos.z)) + 1 || falling > 6) { explode(pos.clone(), 10, 1.4); dispose(); }
      return false;
    }
    ang += dt * 0.35;
    const goal = leaving ? _a.set(pos.x * 1.5 + 60, HIGH + 60, pos.z * 1.5 + 60) : _a.set(target.pos.x + Math.cos(ang) * ROUND, 0, target.pos.z + Math.sin(ang) * ROUND);
    // over the roofs, always
    if (!leaving) goal.y = target.pos.y + Math.max(HIGH, roofAt(pos.x, pos.z) + 7, roofAt(pos.x + vel.x * 1.5, pos.z + vel.z * 1.5) + 7);
    _b.copy(goal).sub(pos);
    const d = _b.length();
    _b.multiplyScalar(Math.min(26, d * 0.9) / Math.max(d, 0.01));
    vel.lerp(_b, Math.min(1, dt * 1.4));
    pos.addScaledVector(vel, dt);
    if (leaving && (pos.y > HIGH + 45 || t > 90)) { dispose(); return false; }
    // it looks at you and leans where it goes
    const yaw = Math.atan2(target.pos.x - pos.x, target.pos.z - pos.z), dy = Math.atan2(Math.sin(yaw - g.rotation.y), Math.cos(yaw - g.rotation.y));
    const s = Math.sin(g.rotation.y), c = Math.cos(g.rotation.y);
    g.rotation.set(Math.min(0.4, (vel.x * s + vel.z * c) * 0.018), g.rotation.y + dy * Math.min(1, dt * 1.8), -(vel.x * c - vel.z * s) * 0.018, 'YXZ');
    const seen = !leaving && sees(pos, target.pos);
    if (seen) light.lerp(target.pos, Math.min(1, dt * 3.5)); else light.x += Math.sin(t) * dt * 5;
    const gy = groundY(light.x, light.z);
    beam.visible = spot.visible = !leaving && d < 80;
    spot.position.set(light.x, gy + 0.08, light.z);
    beam.position.copy(pos).setY(pos.y - 0.9);
    beam.scale.y = beam.position.distanceTo(spot.position);
    beam.quaternion.setFromUnitVectors(_a.set(0, -1, 0), _b.copy(spot.position).sub(beam.position).normalize());
    // bursts, once the light has found you
    cd -= dt;
    if (seen && cd <= 0 && light.distanceTo(target.pos) < 5) {
      if (burst <= 0) burst = 5 + stars;
      burst--; cd = burst > 0 ? 0.11 : 2.6 + r();
      fire(_a.copy(pos).setY(pos.y - 0.9), { dmg: 4, spread: 0.045, kind: 'heli' });
    }
    return seen;
  }
  function dispose() { if (gone) return; gone = true; scene.remove(g, beam, spot); sound.rotor(null); }
  return { update, hurt, dispose, pos, get gone() { return gone; }, get falling() { return falling > 0; }, get hp() { return hp; } };
}
