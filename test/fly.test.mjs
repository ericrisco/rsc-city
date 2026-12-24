// What you fly from the pad of the HQ: how it takes off, hovers, runs into things, lands and falls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFlight, SPECS, specOf, CEILING } from '../src/fly/flight.js';

const TOWER = { minX: -5, maxX: 5, minZ: 30, maxZ: 40, h: 20 };
const make = (style = 'urban', extra = {}) => { const f = createFlight(specOf(style), { ground: () => 0.3, boxes: [TOWER], limit: { x: 100, z: 100 }, ...extra }); f.place(0, 0.3, 0, 0); return f; };
const fly = (f, secs, keys, each) => { for (let t = 0; t < secs; t += 1 / 60) { f.step(1 / 60, typeof keys === 'function' ? keys(f, t) : keys); each?.(f); } return f; };

for (const style of Object.keys(SPECS)) {
  test(`${style}: it waits on the pad, takes off, reaches its speed, hovers when you let go and lands softly`, () => {
    const f = make(style);
    fly(f, 2, {});
    assert.ok(f.landed && f.p.y === 0.3 && f.speed === 0, 'without keys it does not move');
    fly(f, 4, { up: 1 });
    assert.ok(!f.landed && f.p.y > 20, `it climbs: ${f.p.y}`);
    f.p.z = -90; fly(f, 3.2, { fwd: 1 });
    assert.ok(f.speed > SPECS[style].top * 0.85 && f.speed <= SPECS[style].top * 1.01, `its speed: ${f.speed}`);
    assert.ok(f.p.z > 0 && Math.abs(f.p.x) < 0.01, 'forwards is where it looks');
    const y = f.p.y;
    f.p.x = 40; f.p.z = 0; fly(f, 6, {});
    assert.ok(f.speed < 0.3 && Math.abs(f.p.y - y) < 1.5, 'it stays there on its own');
    let down = 0;
    fly(f, 12, { up: -1 }, () => { if (f.height < 0.4 && !f.landed) down = Math.min(down, f.v.y); });
    assert.ok(f.landed && !f.onRoof && f.p.y === 0.3, 'on the street');
    assert.ok(down > -3.5, `softly: ${down}`);
  });
}

test('turning right goes to your right and tips that way; the turbo goes faster', () => {
  const f = make(); fly(f, 2, { up: 1 });
  fly(f, 0.6, { fwd: 1, turn: 1 });
  assert.ok(f.yaw < 0 && f.p.x < 0 && f.roll > 0.05); // looking at +z, your right is -x
  const s = make(); fly(s, 2, { up: 1 }); fly(s, 0.7, { side: 1 });
  assert.ok(s.p.x < -2 && Math.abs(s.yaw) < 0.01, 'sideways does not turn');
  const speed = (turbo) => { const g = make('urban', { boxes: [], limit: { x: 1e4, z: 1e4 } }); fly(g, 2, { up: 1 }); fly(g, 4, { fwd: 1, turbo }); return g.speed; };
  assert.ok(speed(true) > speed(false) * 1.3);
});

test('a tower stops you at any speed, says how hard it was, and from above it is a place to land', () => {
  const f = make('space'); fly(f, 1.2, { up: 1 });
  let hard = 0, after = 99;
  fly(f, 5, { fwd: 1, turbo: true }, () => { if (f.hit > hard) { hard = f.hit; after = f.v.z; } assert.ok(f.p.y > TOWER.h || f.p.z < TOWER.minZ - SPECS.space.r + 0.01, `inside the tower: ${f.p.z}`); });
  assert.ok(hard > 12 && after <= 0, `it hits it at ${hard}, and that takes its speed: ${after}`);
  const g = make(); g.place(0, 35, 35, 0); g.landed = false; fly(g, 12, { up: -1 });
  assert.ok(g.landed && g.onRoof && Math.abs(g.p.y - TOWER.h) < 0.01);
  // one long frame does not go through it either
  const h = make(); h.place(0, 5, 25, 0); h.landed = false; h.v.z = 50; h.step(0.25, { fwd: 1, turbo: true });
  assert.ok(h.p.z < TOWER.minZ);
});

test('what is in the middle of a park stops you too, and landing on it you slide off to the ground', () => {
  const PARK = { x: 0, z: 40, r: 7, h: 12 }, far = (f) => Math.hypot(f.p.x - PARK.x, f.p.z - PARK.z);
  const f = make('urban', { boxes: [], rounds: [PARK] }); fly(f, 0.6, { up: 1 });
  let hard = 0;
  fly(f, 3, { fwd: 1 }, () => { hard = Math.max(hard, f.hit); assert.ok(f.p.y > PARK.h - 0.7 || far(f) >= PARK.r + SPECS.urban.r - 0.01); });
  assert.ok(hard > 8, `${hard}`);
  for (const [x, z] of [[0, 40], [1, 40], [-4, 43]]) { const g = make('urban', { boxes: [], rounds: [PARK] }); g.place(x, 25, z, 0); g.landed = false; fly(g, 14, { up: -1 }); assert.ok(g.landed && !g.onRoof && g.p.y === 0.3 && far(g) > PARK.r, `from ${x},${z}: ${JSON.stringify(g.p)}`); }
});

test('a bridge stops you, holds you from above, and you fit under it', () => {
  const BRIDGE = { minX: -50, maxX: 50, minZ: 38, maxZ: 41, base: 6.4, h: 8 };
  const cross = (y) => { const f = make('urban', { boxes: [BRIDGE] }); f.place(0, y, 20, 0); f.landed = false; let hard = 0; fly(f, 1.6, { fwd: 1 }, () => { hard = Math.max(hard, f.hit); }); return [hard > 8, f.p.z > 41]; };
  assert.deepEqual(cross(2.5), [false, true]); assert.deepEqual(cross(5), [true, false]); assert.deepEqual(cross(9), [false, true]);
  const g = make('urban', { boxes: [BRIDGE] }); g.place(0, 20, 39, 0); g.landed = false; fly(g, 8, { up: -1 }); assert.ok(g.landed && g.onRoof && g.p.y === 8);
});

test('there is a ceiling, and an edge that brings you back', () => {
  const f = make('space', { boxes: [] }); fly(f, 20, { up: 1 });
  assert.ok(f.p.y > CEILING - 3 && f.p.y < CEILING + 3, `${f.p.y}`);
  fly(f, 12, { fwd: 1, turbo: true }, () => assert.ok(Math.abs(f.p.z) <= 155.01));
  fly(f, 20, {});
  assert.ok(f.p.z < 104, `it comes back: ${f.p.z}`);
  // out there it does not get down to the ground
  const g = make('urban', { boxes: [] }); g.place(130, 30, 0, 0); g.landed = false;
  fly(g, 4, { up: -1, turn: 0 }, () => assert.ok(!g.landed || Math.abs(g.p.x) < 101));
});

test('shot down, it falls spinning until it hits the ground', () => {
  const f = make(); fly(f, 3, { up: 1 }); const yaw = f.yaw;
  fly(f, 6, { dead: true, up: 1, fwd: 1 });
  assert.ok(f.landed && f.p.y === 0.3 && Math.abs(f.yaw - yaw) > 1);
});
