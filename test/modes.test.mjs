// The two games of the court, with no screen: the arcade one (jumps, fire, shoves) and the pro one (clock, moves, legs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, PERFECT, THEM, YOU } from '../src/hq/game.js';
import { BURNS, HOT, MODES, MOVES, SLAM, bigDunk, clockText, inTheAir, leapFrom, moveFor, readShot } from '../src/hq/modes.js';

const DT = 1 / 60, W = 16, L = 27;
const dice = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const hands = () => ({ x: 0, z: 0, sprint: false, shoot: false, pass: false, steal: false, jump: false, move: false });
function match(mode, n = 1, r = dice(7)) {
  const seen = [], g = createGame({ W, L, r, on: (what, d) => seen.push([what, d]) });
  for (let i = 0; i < n; i++) g.join(`a${i}`, `A${i}`, null, { x: i - 2, z: 6 });
  g.mode = mode;
  const me = g.join('you', 'You', null, { z: -1, input: hands() });
  return { g, me, seen, count: (what) => seen.filter(([w]) => w === what).length, foe: g.players.find((p) => p.team === THEM) };
}
const run = (g, s, each = () => {}) => { for (let i = 0; i < s / DT; i++) { if (each(i) === false) return; g.step(DT); } };
function withBall(mode, d, n = 1, r) {
  const c = match(mode, n, r), h = c.g.hoops[0];
  Object.assign(c.me, { x: 0, z: h.z + d }); if (c.foe) Object.assign(c.foe, { x: 7, z: 11 });
  Object.assign(c.g.ball, { x: 0, z: c.me.z, y: 0.3, vx: 0, vy: 0, vz: 0 });
  c.g.step(DT); run(c.g, 0.2); assert.equal(c.g.holder, c.me);
  return c;
}
const fly = (c, from) => { Object.assign(c.me.input, { z: -1, sprint: true }); run(c.g, 4, () => { if (Math.abs(c.me.z - c.g.hoops[0].z) < from) c.me.input.shoot = true; return !c.me.dunk; }); };

test('arcade: with turbo you take off from far away, over the rim, and it goes in', () => {
  const c = withBall('arcade', 11, 1, () => 0.5);
  fly(c, 8);
  assert.ok(c.me.dunk?.big);
  let top = 0;
  run(c.g, 3, () => { top = Math.max(top, c.me.jump); return !c.count('basket'); });
  assert.ok(top > 3, `only ${top} m`);
  assert.deepEqual([c.seen.find(([w]) => w === 'basket')[1].big, c.g.score[YOU]], [true, 2]);
  run(c.g, 1.5);
  for (const k of ['jump', 'flip', 'twist']) assert.equal(c.me[k] || 0, 0, `${k}: on its feet again`);
});

test('from that far there is no dunk in the pro game, nor in the arcade one without turbo', () => {
  const pro = withBall('pro', 11, 1, () => 0.5); fly(pro, 8); assert.ok(!pro.me.dunk?.big);
  const tired = withBall('arcade', 11, 1, () => 0.5); tired.me.energy = 0; tired.me.winded = true;
  Object.assign(tired.me.input, { z: -1, sprint: true }); run(tired.g, 0.8, () => { tired.me.input.shoot = true; tired.me.energy = 0; });
  assert.ok(!tired.me.dunk);
  assert.ok(leapFrom('arcade', 1) > leapFrom('arcade', 0) && leapFrom('arcade', 0) > leapFrom('pro', 0));
});

test('the big dunk: whatever the style, it begins on the floor, gets to the rim upright and with the ball over the head', () => {
  for (let i = 0; i < 40; i++) for (const d of [2.5, 5, 8, 12]) {
    const b = bigDunk(d, dice(i * 99 + 5), i % 2), a = inTheAir(b, 0), z = inTheAir(b, SLAM);
    assert.ok(a.jump === 0 && Math.abs(z.jump - 1.55) < 1e-9 && z.go === 1);
    for (const k of ['flip', 'twist', 'arm']) assert.ok(Math.abs(Math.sin(z[k] / 2)) < 0.02, `${b.style}: ${k} ends at ${z[k]}`);
  }
});

test(`${HOT} in a row and you catch fire: turbo with no end; a basket of the others puts it out`, () => {
  let luck = () => 0.01;
  const c = withBall('arcade', 2.5, 1, () => luck());
  const score = () => { const n = c.g.score[YOU]; Object.assign(c.me, { x: 0, z: c.g.hoops[0].z + 2.5, stun: 0 }); run(c.g, 12, () => { Object.assign(c.foe, { x: 7, z: 11, stun: 1 }); if (c.g.holder !== c.me) { Object.assign(c.g.ball, { x: c.me.x, z: c.me.z, y: 0.3, vx: 0, vz: 0 }); } c.me.input.shoot = c.g.holder === c.me && !(c.me.charge >= PERFECT); return c.g.score[YOU] === n; }); assert.ok(c.g.score[YOU] > n); };
  score(); assert.equal(c.me.fire, 0); score(); assert.equal(c.count('heat'), 1); score();
  assert.equal(c.me.fire, BURNS); assert.equal(c.count('fire'), 1);
  Object.assign(c.me.input, { x: 1, sprint: true, shoot: false }); run(c.g, 1); assert.equal(c.me.energy, 1);
  Object.assign(c.me, { x: 7, z: -11 }); c.me.input.x = 0;
  const was = c.g.score[THEM]; luck = dice(5);
  run(c.g, 60, () => { Object.assign(c.me, { x: 7, z: -11 }); return c.g.score[THEM] === was; });
  assert.equal(c.me.fire, 0); assert.equal(c.count('out'), 1);
});

test('a shove needs turbo and to be near; whoever gets it lets go of the ball and gets up again', () => {
  const c = match('arcade', 1, () => 0.3), { g, me, foe } = c;
  Object.assign(foe, { x: 3, z: 3 }); Object.assign(g.ball, { x: 3, z: 3, y: 0.3, vx: 0, vy: 0, vz: 0 }); me.x = -6;
  run(g, 0.1); assert.equal(g.holder, foe);
  Object.assign(me.input, { sprint: true, steal: true }); g.step(DT); assert.equal(c.count('shove'), 0, 'too far');
  me.stealCd = me.stun = 0; Object.assign(me, { x: foe.x + 1.2, z: foe.z }); me.input.steal = true; g.step(DT);
  assert.equal(c.count('shove'), 1); assert.ok(foe.fall > 0); assert.notEqual(g.holder, foe);
  run(g, 1.5); assert.equal(foe.fall, 0);
  const pro = match('pro', 1, () => 0.9); Object.assign(pro.me, { x: pro.foe.x + 1, z: pro.foe.z }); Object.assign(pro.me.input, { sprint: true, steal: true }); pro.g.step(DT);
  assert.equal(pro.count('shove'), 0, 'not in the pro game');
});

test('a pass to a mate next to the rim ends up there', () => {
  const c = match('arcade', 3, () => 0.5), { g, me } = c, mate = g.players.find((p) => p !== me && p.team === YOU);
  for (const p of g.players) if (p.team === THEM) Object.assign(p, { x: 7, z: 12 });
  Object.assign(me, { x: 0, z: 1 }); Object.assign(g.ball, { x: 0, z: 1, y: 0.3, vx: 0, vy: 0, vz: 0 });
  run(g, 0.2); assert.equal(g.holder, me);
  Object.assign(mate, { x: 1, z: g.hoops[0].z + 5 }); me.input.pass = true; g.step(DT);
  assert.ok(mate.dunk?.big && g.air.lob);
  run(g, 3, () => !c.count('basket'));
  const b = c.seen.find(([w]) => w === 'basket')[1];
  assert.ok(b.big && b.who === mate); assert.deepEqual([me.stat.ast, mate.stat.dunk, mate.stat.pts], [1, 1, 2]);
});

test('pro: the moves depend on where you push, cost legs, and only exist there', () => {
  const rim = { x: 0, z: -1 };
  assert.deepEqual([[0, 0], [0, -1], [1, 0], [0, 1]].map(([x, z]) => moveFor({ x, z }, rim)), ['hesitation', 'spin', 'crossover', 'stepback']);
  const c = withBall('pro', 8, 1, () => 0.01), hand = c.me.lead;
  Object.assign(c.foe, { x: 0, z: c.me.z - 1.2 }); Object.assign(c.me.input, { x: 1, move: true });
  c.g.step(DT); assert.equal(c.me.move.kind, 'crossover'); assert.ok(c.me.energy < 1 - MOVES.crossover.cost / 2); assert.equal(c.me.lead, -hand);
  assert.ok(c.foe.fall > 0, 'with that dice, on the floor'); assert.equal(c.count('ankles'), 1);
  const x = c.me.x; run(c.g, 0.4); assert.ok(c.me.x > x + 1 && !c.me.move); assert.equal(c.g.holder, c.me);
  const a = withBall('arcade', 8); a.me.input.move = true; a.g.step(DT); assert.ok(!a.me.move);
});

test('pro: 24 seconds and the ball is theirs', () => {
  const c = withBall('pro', 12, 1, () => 0.99);
  run(c.g, MODES.pro.shot + 1, () => { Object.assign(c.foe, { x: 7, z: 11, stun: 1 }); return !c.count('violation'); });
  assert.equal(c.count('violation'), 1); assert.equal(c.g.next, THEM); assert.notEqual(c.g.holder, c.me);
});

test('pro: four quarters, extra time if it is level, a shot in the air counts, and another match begins from zero', () => {
  const c = match('pro', 3), { g } = c;
  run(g, 400, () => { if (g.clock.quarter <= 4) g.score[0] = g.score[1] = 10; return !g.over; });
  assert.ok(g.over); assert.ok(c.seen.some(([w, d]) => w === 'quarter' && d.extra)); assert.ok(c.count('quarter') >= 4);
  const [, end] = c.seen.find(([w]) => w === 'over'); assert.notEqual(end.score[0], end.score[1]); assert.equal(end.won, end.score[YOU] > end.score[THEM]);
  run(g, 7.5); assert.deepEqual([g.clock.quarter, g.over], [1, 0]); assert.ok(g.score[0] + g.score[1] < 5);
  const s = withBall('pro', 4, 1, () => 0.01); s.me.input.shoot = true; run(s.g, 3, () => { if (s.me.charge >= PERFECT) s.me.input.shoot = false; return s.g.air?.kind !== 'shot'; });
  const quarters = s.count('quarter'), at = s.g.score[YOU]; assert.equal(quarters, 0);
  run(s.g, 3, () => !s.count('basket')); assert.ok(s.g.score[YOU] > at);
});

test('whole matches of both games, with any number of agents: nothing breaks and they end', () => {
  for (const mode of ['arcade', 'pro']) for (let n = 1; n <= 5; n++) {
    const c = match(mode, n, dice(n * 31 + 1));
    run(c.g, 900, (i) => {
      const { me, g } = c; if (i % 50 === 0) Object.assign(me.input, { x: Math.sin(i), z: Math.cos(i * 1.3), sprint: i % 100 === 0, move: true, steal: true, jump: i % 150 === 0, pass: i % 200 === 0 });
      me.input.shoot = i % 90 < 45;
      for (const p of g.players) assert.ok([p.x, p.z, p.jump, p.yaw].every(Number.isFinite) && Math.abs(p.x) <= W / 2 && Math.abs(p.z) <= L / 2 && p.jump < 9 && p.energy >= 0 && p.energy <= 1, `${mode} ${n}`);
      assert.ok(Number.isFinite(g.ball.x + g.ball.y + g.ball.z) && g.ball.y > -0.2);
      return !g.over;
    });
    assert.ok(c.g.over, `${mode} with ${n}: ${c.g.score}`);
    const pts = (t) => c.g.players.filter((p) => p.team === t).reduce((s, p) => s + p.stat.pts, 0);
    assert.deepEqual([pts(0), pts(1)], [...c.g.score], 'the numbers of each one add up');
  }
});

test('leaving goes back to the game of always; coming in again starts from zero', () => {
  const c = match('arcade', 3); c.me.fire = 2; c.g.players[0].hot = 2;
  c.g.leave('you'); assert.equal(c.g.mode, null); assert.equal(c.g.clock, null);
  assert.ok(c.g.players.every((p) => !p.fire && !p.hot && !p.dunk?.big));
  run(c.g, 60); assert.ok(!c.seen.slice(-50).some(([w]) => ['fire', 'shove', 'violation'].includes(w)));
});

test('a dunk or a spin cut short leaves nobody lying in the air: changing game, the 24 seconds, a steal', () => {
  const upright = (p) => assert.ok(!p.flip && !p.twist && !p.arm, `${p.name}: ${p.flip} ${p.twist} ${p.arm}`);
  const c = withBall('arcade', 11, 1, () => 0.01); fly(c, 8); run(c.g, 0.5); assert.ok(c.me.dunk);
  Object.assign(c.foe, { dunk: { ...c.me.dunk, t: 0.4 } }); run(c.g, 0.1); assert.ok(c.foe.flip || c.foe.twist || c.foe.arm);
  c.g.leave('you'); c.g.mode = 'pro'; const me = c.g.join('you', 'You', null, { z: -1, input: hands() }); run(c.g, 0.1); upright(c.foe); upright(me); run(c.g, 1); assert.equal(c.foe.jump, 0);
  const s = withBall('pro', 10, 1, () => 0.99); Object.assign(s.me.input, { z: -1, move: true }); run(s.g, 0.2); assert.ok(s.me.twist); s.me.move = null; s.g.step(DT); upright(s.me);
});

test('if everybody leaves at the end and somebody comes, a match begins, and it says so', () => {
  const c = match('arcade', 1); c.g.score[YOU] = 20; Object.assign(c.me, { x: 0, z: c.g.hoops[0].z + 2 });
  run(c.g, 120, () => { if (c.g.holder === c.me) { c.me.input.shoot = !(c.me.charge >= PERFECT); } else { Object.assign(c.foe, { stun: 1 }); if (!c.g.air) Object.assign(c.g.ball, { x: c.me.x, z: c.me.z, y: 0.3, vx: 0, vz: 0 }); } return !c.g.over; });
  assert.ok(c.g.over); c.g.leave('a0'); const n = c.count('start'); c.g.join('b', 'B', null, { x: 2, z: 2 });
  assert.equal(c.count('start'), n + 1); assert.deepEqual([...c.g.score, c.g.over], [0, 0, 0]);
});

test('what the panel says of a shot, and the clock', () => {
  assert.deepEqual(readShot({ m: 0.7, d: 6.04, c: 0.1, perfect: false }, 0.8), { timing: 'bit-early', cover: 10, open: true, metres: 6 });
  assert.equal(readShot({ m: 1.1, d: 3, c: 0.6, perfect: false }, 0.8).timing, 'late'); assert.equal(readShot({ m: 0.8, d: 3, c: 0.6, perfect: true }, 0.8).timing, 'perfect');
  assert.deepEqual([60, 59.2, 10, 9.94, 0].map(clockText), ['1:00', '1:00', '0:10', '10.0', '0.0']);
});
