// The rules of the court and of the table, with no screen: the ball always comes back, the teams are fair, a match ends, and
// nobody says anything that is not in their session.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGame, chance, rivals, window_, MAX_PLAYERS, PERFECT, THEM, WIN, YOU } from '../src/hq/game.js';
import { createTable, lift } from '../src/hq/table.js';
import { readRecord, settle } from '../src/play/hoops.js';
import { smallTalk } from '../src/play/cafe.js';

const DT = 1 / 60, W = 16, L = 27;
const dice = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hands = () => ({ x: 0, z: 0, sprint: false, shoot: false, pass: false, steal: false, jump: false });
function court(n, { seed = 7, you = false, r = dice(seed) } = {}) {
  const seen = [], g = createGame({ W, L, r, on: (what, d) => seen.push([what, d]) });
  for (let i = 0; i < n; i++) g.join(`a${i}`, `A${i}`, null, { x: i - 2, z: 2 });
  const me = you ? g.join('you', 'You', null, { z: -1, input: hands() }) : null;
  return { g, seen, me, count: (what, ok = () => true) => seen.filter(([w, d]) => w === what && ok(d)).length };
}
const run = (g, seconds, each = () => {}) => { for (let i = 0; i < seconds / DT; i++) { if (each(i) === false) return; g.step(DT); } };
// you have the ball, at `d` metres of your rim
function withBall(d, n = 0, opts) {
  const c = court(n, { you: true, ...opts }), h = c.g.hoops[0];
  c.me.x = 0; c.me.z = h.z + d;
  Object.assign(c.g.ball, { x: 0, z: c.me.z, y: 0.3, vx: 0, vy: 0, vz: 0 });
  c.g.step(DT); run(c.g, 0.25);
  assert.equal(c.g.holder, c.me);
  return c;
}

test('among themselves: they score, and the ball never stays where nobody can get it', () => {
  for (const n of [1, 2, 5, 6]) {
    const { g, count } = court(n);
    let quiet = 0, worst = 0, last = 0;
    run(g, 240, () => {
      const b = g.ball, s = count('basket');
      assert.ok(Math.abs(b.x) <= W / 2 && Math.abs(b.z) <= L / 2 && b.y > 0 && b.y < 12, `the ball at ${b.x}, ${b.y}, ${b.z}`);
      if (s !== last) { last = s; quiet = 0; } else worst = Math.max(worst, (quiet += DT));
    });
    assert.ok(last > 8, `${n}: ${last} baskets in 4 minutes`);
    assert.ok(worst < 90, `${n}: ${Math.round(worst)} s with no basket`);
  }
});

test('the teams: even with an odd number of agents, one more against you with an even one, and always six at most', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(rivals), [0, 1, 2, 2, 3, 3]);
  for (let n = 0; n <= 5; n++) {
    const { g, me } = court(n, { you: true });
    assert.equal(me.team, YOU);
    assert.equal(g.players.filter((p) => p.team === THEM).length, rivals(n));
  }
  const { g } = court(5, { you: true });
  assert.equal(g.join('x', 'X', null), null);
  assert.equal(g.players.length, MAX_PLAYERS);
});

test('whoever leaves for work does not end the match: the score stays and the teams are made up again', () => {
  const { g, me } = court(4, { you: true });
  g.score[YOU] = 6; g.score[THEM] = 4;
  for (let left = 3; left >= 1; left--) {
    g.leave(g.players.find((p) => p !== me && p.team === THEM).id);
    assert.equal(g.players.filter((p) => p.team === THEM).length, rivals(left));
    assert.deepEqual([...g.score], [4, 6]);
    run(g, 2);
  }
  g.leave('you');
  assert.deepEqual([...g.score], [0, 0], 'without you it is another game');
  assert.equal(g.you, null);
});

test('leaving with the ball in your hands, or while it flies to you, leaves it on the floor', () => {
  const a = withBall(6, 1);
  a.g.leave('you');
  assert.equal(a.g.holder, null); assert.equal(a.g.state, 'loose');
  run(a.g, 20); assert.ok(a.count('basket') + a.count('miss') > 0, 'the game goes on');
});

test('the meter: in the green it nearly always goes in; early, late, far away or with somebody in front, less', () => {
  assert.ok(chance(PERFECT, 3, 0) > 0.95);
  assert.ok(chance(PERFECT, 3, 0) > chance(PERFECT - 0.2, 3, 0) && chance(PERFECT, 3, 0) > chance(PERFECT + 0.2, 3, 0));
  assert.ok(chance(PERFECT - 0.2, 3, 0) > chance(PERFECT - 0.2, 7, 0));
  assert.ok(chance(PERFECT, 5, 1) < chance(PERFECT, 5, 0));
  assert.ok(window_(7, 0) < window_(2, 0) && window_(4, 1) < window_(4, 0));
  for (const m of [0, 0.5, 1.2]) for (const d of [0, 5, 20]) for (const c of [0, 1]) { const p = chance(m, d, c); assert.ok(p > 0 && p < 1); }
});

test('holding and letting go shoots: three from far, two from near', () => {
  for (const [d, pts] of [[4, 2], [7, 3]]) {
    const { g, me, seen } = withBall(d, 1, { r: () => 0.01 });
    const rival = g.players.find((p) => p !== me); rival.x = 6; rival.z = 11;
    me.input.shoot = true;
    run(g, 0.3); assert.ok(me.charge > 0.2, 'the meter climbs');
    run(g, 5, () => { if (me.charge >= PERFECT) me.input.shoot = false; return !seen.some(([w]) => w === 'basket'); });
    const [, b] = seen.find(([w]) => w === 'basket');
    assert.equal(b.pts, pts); assert.equal(b.by, me); assert.equal(g.score[YOU], pts);
  }
});

test('a basket counts for the team that shot, also if whoever shot has left meanwhile', () => {
  const { g, me, seen } = court(3, { you: true, r: () => 0.45 }), mate = g.players.find((p) => p !== me && p.team === YOU);
  for (const p of g.players) if (p !== mate) { p.x = 6; p.z = 11; }
  Object.assign(mate, { x: 0, z: g.hoops[0].z + 4 }); Object.assign(g.ball, { x: 0, z: mate.z, y: 0.3, vx: 0, vy: 0, vz: 0 });
  g.step(DT); assert.equal(g.holder, mate);
  run(g, 20, () => g.air?.kind !== 'shot');
  assert.equal(g.air.by, mate);
  const was = [...g.score]; g.leave(mate.id);
  run(g, 3, () => !seen.some(([w]) => w === 'basket'));
  assert.equal(g.score[THEM], was[THEM]); assert.ok(g.score[YOU] > was[YOU]);
});

test('running to the rim it is a dunk', () => {
  const { g, me, seen } = withBall(6, 0);
  Object.assign(me.input, { z: -1, sprint: true });
  run(g, 4, () => { if (Math.abs(me.z - g.hoops[0].z) < 3) me.input.shoot = true; return !seen.some(([w]) => w === 'basket'); });
  assert.ok(seen.some(([w, d]) => w === 'basket' && d.dunk));
  run(g, 1); assert.equal(me.dunk, null); assert.equal(me.jump, 0);
});

test('stealing needs to be near, and does not work on a ball just caught', () => {
  const { g, me } = court(1, { you: true, r: () => 0 }), q = g.players[0];
  Object.assign(q, { x: 3, z: 3 }); Object.assign(g.ball, { x: 3, z: 3, y: 0.3 }); me.x = -6;
  g.step(DT); assert.equal(g.holder, q);
  me.input.steal = true; g.step(DT); assert.equal(g.holder, q, 'from the other side of the court, no');
  me.stealCd = 0; me.stun = 0; me.x = q.x + 1; me.z = q.z; me.input.steal = true; g.step(DT); assert.equal(g.holder, q, 'it just caught it');
  run(g, 0.8, () => { me.x = q.x + 1; me.z = q.z; });
  if (g.holder === q) { me.stealCd = 0; me.stun = 0; q.windup = 0.3; me.input.steal = true; g.step(DT); assert.equal(g.holder, me); assert.equal(q.windup, 0); assert.notEqual(q.arms, 'shoot'); }
});

test('the first one to get there wins, and then another match starts', () => {
  const { g, me, seen } = withBall(2.5, 1, { r: () => 0.01 });
  g.score[YOU] = WIN - 1; me.input.shoot = true;
  run(g, 4, () => { if (me.charge >= PERFECT) me.input.shoot = false; return !g.over; });
  assert.deepEqual(seen.find(([w]) => w === 'over')[1].won, true);
  run(g, 7);
  assert.ok(g.score[YOU] < 5 && g.score[THEM] < 5); assert.equal(g.over, 0);
});

test('if you do not take the ball out, somebody else does', () => {
  const { g, me } = court(1, { you: true });
  me.x = -7; me.z = 12;
  let theirs = false;
  run(g, 60, () => { if (g.holder && g.holder !== me) theirs = true; });
  assert.ok(theirs && g.score[THEM] > 2, `${g.score}`);
});

test('the record: what is not a record counts as none, and your rivals follow your level', () => {
  for (const bad of [null, '', '{', '5', '{"won":"x","skill":-3}', '{"won":-1}']) assert.deepEqual(readRecord(bad), { won: 0, lost: 0, skill: 0 });
  assert.deepEqual(settle({ won: 2, lost: 1, skill: 5 }, true), { won: 3, lost: 1, skill: 5 });
  assert.deepEqual(settle({ won: 2, lost: 1, skill: 0 }, false), { won: 2, lost: 2, skill: 0 });
});

test('at the table: the cup goes up and comes back to its place, also if you get up in the middle', () => {
  assert.equal(lift('sip', 0), 0); assert.ok(lift('sip', 1.4) > 0.99); assert.ok(lift('sip', 2.6) < 0.01);
  const group = new THREE.Group(), cup = new THREE.Object3D(); cup.position.set(1, 0.8, 1); group.position.set(5, 0, 5); group.add(cup);
  const person = { root: new THREE.Object3D(), hands: null, dead: false }, seat = { cup }, t = createTable();
  assert.ok(t.start('sip', person, seat)); assert.ok(!t.start('sip', person, seat), 'one sip at a time');
  for (let i = 0; i < 80; i++) t.update(DT);
  assert.ok(person.hands.R); assert.notDeepEqual(cup.position.toArray(), [1, 0.8, 1]);
  assert.ok(t.start('toast', person, seat), 'a toast does not wait for the sip');
  let clinks = 0;
  for (let i = 0; i < 60; i++) t.update(DT, () => clinks++);
  assert.equal(clinks, 1);
  t.end(seat);
  assert.deepEqual(cup.position.toArray(), [1, 0.8, 1]); assert.equal(person.hands, null);
});

test('what they tell you is in their session: no project, no title and no tasks, then nothing about them', () => {
  assert.equal(smallTalk({ status: 'idle' }).length, 2);
  for (const status of ['working', 'help']) assert.deepEqual(smallTalk({ status }), [], 'whoever is busy does not say it has nothing to do');
  assert.ok(smallTalk({ title: 'Fix the login', status: 'done' })[0].includes('Fix the login'));
  assert.ok(!smallTalk({ title: 'Fix the login', status: 'working' }).some((l) => l.includes('Fix the login')), 'it does not say it finished what it did not');
  assert.ok(smallTalk({ title: 'x'.repeat(300), status: 'idle' })[0].length < 120);
  assert.ok(smallTalk({ project: 'blog', team: 1, todo: 3 }).some((l) => l.includes('3')));
});
