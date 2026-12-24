// The two giants who come when you have had five stars for two minutes: when, where and how they fight.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAlarm, createDuel, pickArena, CALM, FAR, MOVES } from '../src/giants/duel.js';

const dice = (seed) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

test('they come after two minutes with the five stars: losing one stops the clock, and losing the police resets it', () => {
  assert.equal(CALM, 120);
  const a = createAlarm(), run = (secs, stars) => { let up = false; for (let i = 0; i < secs * 10; i++) up = a.step(0.1, stars); return up; };
  assert.equal(run(119, 5), false); assert.equal(run(30, 4), false); assert.equal(run(2, 5), true);
  a.reset(); run(100, 5); run(1, 0); assert.equal(run(100, 5), false);
});

test('they fight where there is nothing tall, near you but not on top of you, and never on the HQ', () => {
  const crossings = [-120, -60, 0, 60, 120].flatMap((x) => [-120, -60, 0, 60, 120].map((z) => [x, z])), hq = { minX: -30, maxX: 30, minZ: -30, maxZ: 30 };
  const tower = (x, z) => ({ minX: x - 9, maxX: x + 9, minZ: z - 9, maxZ: z + 9, h: 30 });
  const at = pickArena({ crossings, boxes: [tower(60, 0), tower(60, 60)], you: { x: 5, z: 5 }, avoid: hq, limit: { x: 170, z: 170 } });
  assert.ok(Math.hypot(at.x, at.z) > 30 && !(at.x === 60 && at.z >= 0), JSON.stringify(at));
  assert.equal(pickArena({ crossings: [[0, 0]], boxes: [], you: { x: 0, z: 0 }, avoid: hq, limit: { x: 170, z: 170 } }), null);
});

test('every fight ends, in a minute or two, with one winner, and nobody hits from where it cannot reach', () => {
  const wins = { hulk: 0, crane: 0 }, used = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    let secs = 0, d;
    const log = [];
    d = createDuel({ r: dice(seed), on: (w, e) => { log.push(w); if (w === 'start') { const m = MOVES[e.who][e.move]; used.add(e.move); assert.ok(d.gap <= m.reach && d.gap >= (m.from || 0), `${e.move} at ${d.gap}`); } } });
    while (d.phase !== 'over' && secs < 400) { d.step(1 / 30); secs += 1 / 30; assert.ok(d.gap > 8 && d.gap <= FAR + 0.01 && Math.abs(d.hulk.at + d.crane.at) / 2 < 6.5, `gap ${d.gap}`); }
    assert.ok(secs > 35 && secs < 190, `${seed}: ${secs}`); wins[d.winner]++;
    assert.deepEqual(['down', 'over'].map((w) => log.filter((x) => x === w).length), [1, 1]);
  }
  assert.ok(wins.hulk > 12 && wins.crane > 12, JSON.stringify(wins));
  assert.equal(used.size, 8, [...used].join());
});

test('you can help one of them: what you shoot counts, but only while they fight', () => {
  const d = createDuel({ r: dice(3) }); d.hurt('crane', 50); assert.equal(d.crane.hp, 100);
  for (let i = 0; i < 200; i++) d.step(1 / 30);
  assert.equal(d.phase, 'fight'); d.hurt('crane', 500); assert.equal(d.winner, 'hulk'); d.hurt('hulk', 500); assert.equal(d.winner, 'hulk');
});
