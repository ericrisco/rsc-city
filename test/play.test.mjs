// The rules of play mode that need no screen: ammunition, driving, how much the police want you, collisions, drivers and the queue of agents.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createAmmo, ARMS, armOf } from '../src/play/ammo.js';
import { rideSpec, stepDrive } from '../src/play/driving.js';
import { createWanted, STAR_HEAT } from '../src/play/wanted.js';
import { bodyDist, overlap, pushOut, rayBody } from '../src/play/bodies.js';
import { createPark } from '../src/skate/park.js';
import { createSolids } from '../src/play/solids.js';
import { createTraffic } from '../src/play/traffic.js';
import { createPlayAgents } from '../src/play/agents.js';

const DT = 1 / 60;
const run = (seconds, fn) => { const out = []; for (let i = 0; i < Math.round(seconds / DT); i++) out.push(fn(i)); return out; };
// a box on the ground, like a vehicle: 2 m wide, 4 long and 1.5 high
function box(x = 0, z = 0, yaw = 0) {
  const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(2, 1.5, 4));
  m.position.y = 0.75; g.add(m); g.position.set(x, 0, z); g.rotation.y = yaw; g.updateMatrixWorld(true);
  return g;
}
const at = (x, y, z) => new THREE.Vector3(x, y, z);

test('the AK-47 fires in bursts while you hold the trigger, and reloads by itself', () => {
  const a = createAmmo();
  a.select('ak');
  run(0.3, () => a.step(DT, false));
  const shots = run(1, () => a.step(DT, true)).filter((e) => e === 'shot').length;
  assert.ok(shots >= 8 && shots <= 11, `${shots} shots in a second`);
  const rest = run(5, () => a.step(DT, true));
  assert.equal(shots + rest.slice(0, rest.indexOf('reload')).filter((e) => e === 'shot').length, 30, 'a whole magazine before it reloads');
  assert.ok(rest.includes('loaded'));
  assert.equal(a.stock.reserve, 120);
});

test('the pistol fires once per click, and never runs out', () => {
  const a = createAmmo();
  a.select('pistol');
  run(0.3, () => a.step(DT, false));
  assert.equal(run(1, () => a.step(DT, true)).filter((e) => e === 'shot').length, 1);
  let shots = 0;
  run(60, (i) => { if (a.step(DT, i % 12 < 6) === 'shot') shots++; });
  assert.ok(shots > 60, `${shots}`);
});

test('the bazooka: one rocket at a time, and it clicks when there are none left', () => {
  const a = createAmmo();
  a.select('bazooka');
  const seen = run(30, (i) => a.step(DT, i % 20 < 10)).filter(Boolean);
  assert.equal(seen.filter((e) => e === 'shot').length, 1 + armOf('bazooka').reserve);
  assert.ok(seen.includes('empty'));
  assert.equal(a.add('bazooka', 3), 3);
  assert.equal(a.add('bazooka', 99), armOf('bazooka').max - 3, 'it only takes what fits');
  assert.equal(a.add('pistol', 5), 0);
});

test('changing weapon stops the reload, and the spread closes again', () => {
  const a = createAmmo();
  a.select('ak'); run(0.3, () => a.step(DT, false)); run(0.5, () => a.step(DT, true));
  const open = a.spread;
  assert.ok(open > armOf('ak').spread * 2);
  assert.ok(a.reload()); a.select('katana'); assert.equal(a.loading, 0); assert.equal(a.stock, null);
  a.select('ak'); run(1, () => a.step(DT, false)); assert.equal(a.spread, armOf('ak').spread);
  for (let i = 0; i < ARMS.length; i++) a.next();
  assert.equal(a.now.id, 'ak', 'the wheel comes back round');
});

const fresh = () => ({ heading: 0, vel: { x: 0, z: 0 }, steer: 0 });
test('a vehicle reaches its top speed, and the patrol is the fastest one', () => {
  const top = (kind, boost) => { const d = fresh(), s = rideSpec(8, kind); let v = 0; run(9, () => { v = stepDrive(d, { gas: 1, boost }, s, DT); }); return [v, s.top]; };
  for (const kind of [undefined, 'bus', 'taxi', 'police']) { const [v, max] = top(kind); assert.ok(v > max * 0.9 && v <= max * 1.01, `${kind}: ${v} of ${max}`); }
  assert.ok(top('police')[0] > top('taxi')[0] * 1.15);
  assert.ok(top('taxi', true)[0] > top('taxi')[0] * 1.2, 'the turbo');
});

test('it brakes, goes backwards, grips in the turns and slides with the handbrake', () => {
  const s = rideSpec(8), d = fresh();
  run(4, () => stepDrive(d, { gas: 1 }, s, DT));
  const fast = d.long;
  run(1, () => stepDrive(d, { gas: -1 }, s, DT));
  assert.ok(d.long < fast * 0.2, 'the brake');
  run(3, () => stepDrive(d, { gas: -1 }, s, DT));
  assert.ok(d.long < -4 && d.long >= -s.back);
  const slide = (hand) => { const c = fresh(); run(3, () => stepDrive(c, { gas: 1 }, s, DT)); let m = 0; run(0.8, () => { stepDrive(c, { gas: 1, steer: 1, hand }, s, DT); m = Math.max(m, Math.abs(c.slip)); }); return m; };
  assert.ok(slide(true) > slide(false) * 2, `${slide(true)} against ${slide(false)}`);
});

test('driving does not depend on how many frames the screen gives', () => {
  const go = (dt) => { const d = fresh(), s = rideSpec(8); let z = 0; for (let t = 0; t < 4; t += dt) { stepDrive(d, { gas: 1 }, s, dt); z += d.vel.z * dt; } return z; };
  assert.ok(Math.abs(go(1 / 30) - go(1 / 120)) < go(1 / 120) * 0.04);
});

test('stars: they come with the heat and go out one by one when nobody sees you', () => {
  const w = createWanted();
  assert.equal(w.add(10), false); assert.equal(w.stars, 0);
  assert.equal(w.add(25), true); assert.equal(w.stars, 1);
  w.add(5000); assert.equal(w.stars, STAR_HEAT.length - 1);
  run(30, () => w.step(DT, true)); assert.equal(w.stars, 5, 'while they see you, nothing');
  run(14, () => w.step(DT, false)); assert.equal(w.stars, 4);
  run(60, () => w.step(DT, false)); assert.equal(w.stars, 0);
  w.add(29); run(30, () => w.step(DT, false)); w.add(5); assert.equal(w.stars, 0, 'small things are forgotten');
});

test('the shape of a vehicle turns with it', () => {
  const a = box(), b = box(0, 0, Math.PI / 2);
  assert.equal(bodyDist(a, 0, 1.9), 0); assert.ok(Math.abs(bodyDist(a, 0, 3) - 1) < 1e-6);
  assert.ok(Math.abs(bodyDist(b, 0, 3) - 2) < 1e-6);
  const p = at(1.2, 0, 0), h = pushOut(p, 0.45, a);
  assert.ok(Math.abs(p.x - 1.45) < 1e-6 && Math.abs(h.x - 1) < 1e-6);
  const q = at(0.1, 0, 0.1); pushOut(q, 0.45, a); assert.ok(bodyDist(a, q.x, q.z) >= 0.449, 'also from the inside');
  assert.equal(pushOut(at(5, 0, 0), 0.45, a), null);
});

test('two vehicles overlap or not depending on how they are placed', () => {
  assert.equal(overlap(box(), box(2.3, 0)), null, 'side by side');
  assert.ok(overlap(box(), box(0, 3)), 'one behind the other, touching');
  const h = overlap(box(), box(1.5, 0));
  assert.ok(h.x > 0.99 && Math.abs(h.depth - 0.5) < 1e-6);
});

test('a shot finds the bodywork, and flies over it', () => {
  assert.ok(Math.abs(rayBody(at(0, 1, -10), at(0, 0, 1), box(), 50) - 8) < 1e-6);
  assert.equal(rayBody(at(0, 3, -10), at(0, 0, 1), box(), 50), null);
  assert.equal(rayBody(at(0, 1, -10), at(0, 0, 1), box(), 5), null, 'out of range');
  assert.ok(Math.abs(rayBody(at(0, 1, -10), at(0, 0, 1), box(0, 0, Math.PI / 2), 50) - 9) < 1e-6);
});

const flat = { sw: 200, sd: 200, houses: [], obstacles: [{ minX: -2, maxX: 2, minZ: -2, maxZ: 2, h: 10 }, { minX: 20, maxX: 24, minZ: -2, maxZ: 2, h: 1 }] };
test('walls stop bullets and eyes, up to their height', () => {
  const s = createSolids({ city: flat, world: null, hq: null, realm: null });
  assert.equal(s.rayWalls(at(-10, 1, 0), at(1, 0, 0), 50), 8);
  assert.equal(s.rayWalls(at(-10, 12, 0), at(1, 0, 0), 50), 50);
  assert.equal(s.rayClear(at(-10, 1.5, 0), at(10, 1.5, 0)), false);
  assert.equal(s.rayClear(at(10, 1.5, 0), at(30, 1.5, 0)), true, 'over the low wall');
  assert.equal(s.roofAt(0, 0), 10); assert.equal(s.roofAt(10, 0), 0);
  assert.ok(s.solidAt(at(0, 5, 0)) && !s.solidAt(at(0, 11, 0)));
  const p = at(2.2, 0, 0), n = s.collide(p, 0.45);
  assert.ok(Math.abs(p.x - 2.45) < 1e-6 && n.x === 1);
  const edge = at(99.5, 0, 0); s.collide(edge, 0.45); assert.ok(edge.x < 100, 'nobody leaves the city');
});

test('the skatepark: on foot you go over it, a vehicle does not, and its ramps stop bullets', () => {
  const park = createPark(), X = 40, height = (x, z) => (park.inside(x - X, z) ? 0.27 + park.height(x - X, z) : null);
  const walls = park.walls.map(([x0, x1, z0, z1]) => ({ minX: X + x0, maxX: X + x1, minZ: z0, maxZ: z1 }));
  const skate = { y: 0.27, top: 3.5, minX: X - 22, maxX: X + 22, minZ: -15, maxZ: 15, height, walls };
  const s = createSolids({ city: { ...flat, obstacles: [] }, world: null, hq: { colliders: [], skate }, realm: null });
  const car = at(X - 20.5, 0, 0), foot = car.clone();
  assert.ok(s.collide(car, 1, true) && Math.hypot(car.x - foot.x, car.z - foot.z) > 0.9);
  assert.equal(s.collide(foot, 0.45), null);
  assert.equal(s.collide(at(X - 3, 0, 5), 1, true), null, 'the open floor is free');
  assert.ok(s.collide(at(X - 3, 0, -3.2), 1, true), 'nor through the box');
  const hit = s.rayWalls(at(X - 10, 1.2, -5), at(-1, 0, 0), 14); assert.ok(hit > 7 && hit < 11, `the big wall stops it: ${hit}`);
  assert.ok(s.rayWalls(at(X - 30, 1.2, -5), at(1, 0, 0), 14) < 9, 'also from behind');
  assert.equal(s.rayWalls(at(X - 10, 4, -5), at(-1, 0, 0), 14), 14, 'over it');
  assert.equal(s.rayWalls(at(X - 8, 1.2, 4), at(1, 0, 0), 8), 8, 'and nothing on the flat');
  assert.ok(s.solidAt(at(X - 21, 1, 0)) && !s.solidAt(at(X - 21, 4, 0)) && !s.solidAt(at(X - 8, 0.3, 4)));
  assert.ok(s.roofAt(X - 21, 0) > 3);
});

test('drivers brake for you, for the car in front and for the siren', () => {
  const car = { mesh: box(0, 0) }, other = { mesh: box(0, 12) }, city = { cars: [car] };
  let you = { pos: at(0, 0, 9), inCar: false }, siren = null, honks = 0;
  const t = createTraffic({ getCity: () => city, getPeople: () => [], getUnits: () => [], getYou: () => you, getSiren: () => siren, horn: () => honks++ });
  const a = t.ahead(car);
  assert.ok(a.who === 'you' && a.free > 4 && a.free < 6, JSON.stringify(a));
  you.pos.set(6, 0, 9); assert.equal(t.ahead(car).free, Infinity, 'you are on the pavement');
  you.pos.set(0, 0, 3.5); car.waiting = 2; t.ahead(car); assert.equal(honks, 1);
  you = null; city.cars.push(other); assert.equal(t.ahead(car).who, 'car');
  city.cars.pop(); siren = at(10, 0, 0); assert.deepEqual(t.ahead(car), { free: 0, who: 'siren' });
});

test('several agents down at once: they are asked about one by one, and none twice', async () => {
  const agent = (id) => ({ id, person: { dead: false, setAir() {}, die() { this.dead = true; }, restore() { this.dead = false; } } });
  const asked = [], open = [];
  const q = createPlayAgents({ getAgents: () => [], onKilled: (a) => { asked.push(a.id); return new Promise((r) => open.push(r)); } });
  const [a, b] = [agent('a'), agent('b')];
  assert.ok(q.kill(a) && q.kill(b)); assert.equal(q.kill(a), false);
  run(2, () => q.update(DT));
  assert.deepEqual(asked, ['a']);
  open[0](); await new Promise((r) => setTimeout(r, 0));
  run(0.3, () => q.update(DT)); assert.deepEqual(asked, ['a'], 'not at once: the same key press must not answer two');
  run(0.4, () => q.update(DT)); assert.deepEqual(asked, ['a', 'b']);
  const c = agent('c'); q.kill(c); q.clear(); assert.equal(c.person.dead, false, 'leaving the game brings them back');
});
