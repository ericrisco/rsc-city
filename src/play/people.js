// The pedestrians of play mode: they walk along the pavements, run from trouble, fly off when something hits them and,
// after a while, another one appears where you are not looking.
import * as THREE from 'three';
import { createPerson } from '../person.js';
import { pick } from '../kit.js';

const SHIRTS = [0xe07a5f, 0x3d5a80, 0x81b29a, 0xf2cc8f, 0x9b5de5, 0xf15bb5, 0x00bbf9, 0xfee440, 0x8d99ae, 0xef476f];
const G = 24, SIZE = 1.25;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createPeople({ scene, r, city, count, groundY, collide, burst, getYou, hidden }) {
  const list = [];
  // the pavements: lines on both sides of each street; they go from corner to corner
  const LX = [], LZ = [];
  for (let k = 0; k <= city.n; k++) LX.push(city.roadX(k) - city.SIDE, city.roadX(k) + city.SIDE);
  for (let k = 0; k <= city.m; k++) LZ.push(city.roadZ(k) - city.SIDE, city.roadZ(k) + city.SIDE);
  const offLimits = (ix, iz) => !!city.inCampus?.(LX[ix], LZ[iz]); // they go round the campus
  const spot = (ix, iz) => new THREE.Vector3(LX[ix], groundY(LX[ix], LZ[iz]), LZ[iz]);

  function nextTarget(p) {
    const opts = [[p.ix - 1, p.iz], [p.ix + 1, p.iz], [p.ix, p.iz - 1], [p.ix, p.iz + 1]].filter(([x, z]) => x >= 0 && z >= 0 && x < LX.length && z < LZ.length && !offLimits(x, z));
    [p.ix, p.iz] = pick(opts, r) || [p.ix, p.iz];
    p.target = spot(p.ix, p.iz);
  }
  function place(p, far) {
    const you = getYou();
    for (let k = 0; k < 40; k++) {
      p.ix = Math.floor(r() * LX.length); p.iz = Math.floor(r() * LZ.length);
      if (offLimits(p.ix, p.iz)) continue;
      const d = you ? Math.hypot(LX[p.ix] - you.x, LZ[p.iz] - you.z) : 99;
      if (!far || (d > 28 && (d > 70 || hidden(spot(p.ix, p.iz))))) break;
    }
    const root = p.person.root;
    root.position.copy(spot(p.ix, p.iz)); root.rotation.set(0, 0, 0); root.scale.setScalar(SIZE); root.visible = true;
    p.person.restore?.(); p.person.setPose('walk');
    p.state = 'walk'; p.flee = 0; p.from = null; p.hurry = 0;
    nextTarget(p);
  }
  for (let i = 0; i < count; i++) {
    const person = createPerson('peaton-' + i, 'claude', { shirt: pick(SHIRTS, r), logo: false });
    person.walkSpeed = 1.3 + r() * 0.6;
    scene.add(person.root);
    const p = { person, vel: new THREE.Vector3(), spin: new THREE.Vector3(), timer: 0 };
    list.push(p);
    place(p, false);
  }

  function launch(p, vel) {
    if (p.state !== 'walk') return false;
    p.state = 'fly'; p.timer = 0; p.flee = 0;
    p.vel.copy(vel);
    const k = vel.y > 6.5 ? 13 : 0; // thrown into the air it spins; otherwise it just falls
    p.spin.set((r() - 0.5) * k, (r() - 0.5) * k * 0.7, (r() - 0.5) * k);
    p.person.die?.();
    return true;
  }
  function cut(p, parts) { p.state = 'cut'; p.timer = 0; p.parts = parts; }
  // from: the point they run away from
  function scare(from, R, time = 3) {
    for (const p of list) if (p.state === 'walk' && Math.hypot(p.person.root.position.x - from.x, p.person.root.position.z - from.z) < R) { if (p.flee <= 0) p.person.playOnce?.('hit', { upper: true }); p.flee = time + r() * 1.5; p.from = { x: from.x, z: from.z }; }
  }
  // the driver you have thrown out: one of those who are not seen, moved to the door
  function eject(at, yaw) {
    const p = list.find((x) => x.state === 'wait') || list.reduce((a, b) => (far(b) > far(a) ? b : a));
    if (!p) return;
    const root = p.person.root;
    p.person.restore?.();
    root.visible = true; root.scale.setScalar(SIZE); root.position.set(at.x, groundY(at.x, at.z), at.z); root.rotation.set(0, yaw, 0);
    collide(root.position, 0.4);
    p.state = 'walk'; p.flee = 5; p.from = { x: at.x + Math.sin(yaw + Math.PI / 2) * 2, z: at.z + Math.cos(yaw + Math.PI / 2) * 2 };
  }
  const far = (p) => { const y = getYou(), q = p.person.root.position; return p.state === 'walk' ? Math.hypot(q.x - y.x, q.z - y.z) : -1; };

  function update(dt, t, { danger }) {
    for (const p of list) {
      const root = p.person.root;
      if (p.state === 'walk') {
        if (p.flee <= 0) { const z = danger(root.position); if (z) { p.flee = 3; p.from = { x: z.x, z: z.z }; } }
        let dx, dz, v;
        if (p.flee > 0) {
          p.flee -= dt;
          dx = root.position.x - p.from.x; dz = root.position.z - p.from.z; v = 6.5;
          if (p.flee <= 0) { // back to the nearest pavement
            let bd = Infinity;
            for (let i = 0; i < LX.length; i++) for (let j = 0; j < LZ.length; j++) { const d = Math.hypot(LX[i] - root.position.x, LZ[j] - root.position.z); if (d < bd && !offLimits(i, j)) { bd = d; p.ix = i; p.iz = j; } }
            p.target = spot(p.ix, p.iz);
          }
        } else {
          dx = p.target.x - root.position.x; dz = p.target.z - root.position.z; v = p.person.walkSpeed;
          if (Math.hypot(dx, dz) <= v * dt + 0.05) { nextTarget(p); continue; }
        }
        const L = Math.hypot(dx, dz) || 1;
        root.position.x += (dx / L) * v * dt; root.position.z += (dz / L) * v * dt;
        if (p.flee > 0) collide(root.position, 0.4);
        root.position.y = groundY(root.position.x, root.position.z);
        root.rotation.y += wrap(Math.atan2(dx, dz) - root.rotation.y) * Math.min(1, dt * 9);
        p.person.setPose(p.flee > 0 ? 'run' : 'walk');
        p.person.update(dt, t);
      } else if (p.state === 'fly') {
        p.timer += dt;
        p.vel.y -= G * dt;
        root.position.addScaledVector(p.vel, dt);
        root.rotation.x += p.spin.x * dt; root.rotation.y += p.spin.y * dt; root.rotation.z += p.spin.z * dt;
        const y = groundY(root.position.x, root.position.z);
        if (root.position.y < y) {
          root.position.y = y;
          if (p.vel.y < -4) p.vel.y *= -0.3; else { p.vel.y = 0; root.rotation.x = root.rotation.z = 0; p.spin.set(0, 0, 0); } // it ends up lying on the ground
          p.vel.x *= 0.5; p.vel.z *= 0.5; p.spin.multiplyScalar(0.5);
        }
        collide(root.position, 0.3);
        p.person.update(dt, t);
        if (p.timer > 6) { p.state = 'poof'; p.timer = 0; }
      } else if (p.state === 'cut') {
        p.timer += dt;
        for (const q of p.parts) {
          q.v.y -= G * dt; q.o.position.addScaledVector(q.v, dt);
          q.o.rotation.x += q.s.x * dt; q.o.rotation.z += q.s.z * dt;
          if (q.o.position.y < 0.3) { q.o.position.y = 0.3; q.v.y = Math.abs(q.v.y) * 0.3; q.v.x *= 0.5; q.v.z *= 0.5; q.s.multiplyScalar(0.4); }
        }
        if (p.timer > 2.2) {
          burst(p.parts[0].o.position, 8);
          for (const q of p.parts) if (q.o !== root) q.o.parent?.remove(q.o);
          p.parts = null; p.person.restore?.(); root.visible = false; p.state = 'wait'; p.timer = 0;
        }
      } else if (p.state === 'poof') {
        p.timer += dt;
        root.scale.setScalar(Math.max(0.01, SIZE * (1 - p.timer / 0.3)));
        if (p.timer > 0.3) { root.visible = false; p.state = 'wait'; p.timer = 0; }
      } else if ((p.timer += dt) > 4) place(p, true);
    }
  }
  function dispose() { for (const p of list) { for (const q of p.parts || []) q.o.parent?.remove(q.o); scene.remove(p.person.root); } list.length = 0; }
  return { list, LX, LZ, offLimits, update, launch, cut, scare, eject, dispose };
}
