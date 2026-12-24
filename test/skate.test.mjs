// The skatepark: its shape, how a board moves on it, what tricks are worth and how the agents skate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPark, PARK } from '../src/skate/park.js';
import { createRide, FULL } from '../src/skate/ride.js';
import { createScore } from '../src/skate/tricks.js';
import { createPilot, PLACES, ENTRY } from '../src/skate/pilot.js';

const park = createPark();
const dice = (seed) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const DT = 1 / 60, WEST = -Math.PI / 2, EAST = Math.PI / 2;
// rides until `stop` or the seconds run out; drive(ride, t) gives the input. Returns what happened
function go([x, z, yaw], drive, { stop = () => false, secs = 10, r = () => 0.5, on } = {}) {
  const log = [], ride = createRide(park, { r, on: (w, d) => { log.push([w, d]); on?.(w, d, ride); } });
  ride.place(x, z, yaw);
  let top = 0, t = 0;
  for (; t < secs && !stop(ride, t); t += DT) { ride.step(DT, drive(ride, t) || {}); top = Math.max(top, ride.p.y); }
  return { ride, log, top, t, did: (w) => log.filter(([k]) => k === w).map(([, d]) => d) };
}

test('the ground has no holes, and each lip is where its ramp says', () => {
  for (let x = -PARK.W / 2; x <= PARK.W / 2; x += 0.5) for (let z = -PARK.D / 2; z <= PARK.D / 2; z += 0.5) { const s = park.ground(x, z); assert.ok(s.y >= 0 && s.y < 3.5 && Number.isFinite(s.gx + s.gz), `${x}, ${z}`); }
  for (const { lip } of park.pieces) { if (!lip) continue; const p = lip.at(0, -0.01), s = park.ground(p.x, p.z); assert.ok(Math.abs(s.y - lip.H) < 0.12, `${lip.tag}: ${s.y}`); }
  for (const l of [...park.letters, park.disc]) assert.ok(park.inside(l.x, l.z) && l.y > park.ground(l.x, l.z).y + 0.3, `${l.id} can be reached`);
});

test('up the big wall you fly straight up and fall back into it; with the jump loaded, higher', () => {
  const plain = go([-4, -9, WEST], () => ({ push: true }), { stop: (r, t) => t > 3.5 });
  const load = go([-4, -9, WEST], (r) => ({ push: true, jump: r.mode === 'ground' && r.p.x > -19.8 }), { stop: (r, t) => t > 3.6 && r.mode === 'ground' && r.p.x > -17 });
  assert.equal(plain.did('bail').length + load.did('bail').length, 0);
  assert.ok(load.top > 4.3 && load.top > plain.top + 0.8, `${plain.top} → ${load.top}`);
  assert.ok(load.did('land').some((d) => d.vert));
  assert.ok(load.ride.p.x > -17.2 && Math.abs(load.ride.p.z + 9) < 0.2, 'it comes back by the same line');
});

test('Shift at the lip takes you over the spine, and that has a name', () => {
  const { did, ride } = go([-15, 9, EAST], (r) => ({ push: true, over: true, jump: r.mode === 'ground' && r.p.x < -10.8 }), { stop: (r) => r.mode === 'ground' && r.p.x > -8.5 });
  assert.equal(ride.tag, 'spineE');
  assert.deepEqual(did('trick').filter((d) => d.gap).map((d) => d.id), ['spine']);
});

test('a rail: you get on with the key, it is worth more the longer it lasts, and you leave at the end', () => {
  const ride = (grind) => go([15, -7, WEST], (r) => ({ push: true, jump: r.mode === 'ground' && r.p.x > 14.1, grind }), { stop: (r, t) => t > 5 });
  const { did, ride: r } = ride(true);
  assert.deepEqual(did('grind').map((d) => d.id), ['fifty']);
  assert.ok(r.score.total > 300, `${r.score.total}`);
  assert.equal(did('bail').length, 0);
  assert.equal(ride(false).did('grind').length, 0);
});

test('landing badly loses the combo: with the board still turning, holding it or sideways', () => {
  const late = (act, more) => go([4, 6, WEST], (r) => { if (r.mode === 'air' && r.flew > 0.38 && !r.trick && !r.grab) act(r); return { push: true, jump: r.mode === 'ground' && r.p.x > -1, ...more?.(r) }; }, { stop: (r) => r.mode === 'bail', secs: 3 });
  for (const [why, run] of [['trick', late((r) => r.flip('DL'))], ['grab', late((r) => r.hold('L'), () => ({ grab: true }))], ['sideways', late(() => {}, (r) => ({ turn: r.mode === 'air' && Math.abs(r.spin) < 0.6 ? 1 : 0 }))]]) {
    assert.deepEqual(run.did('bail').map((d) => d.why), [why]);
    assert.equal(run.ride.score.total, 0, why);
  }
  const { ride } = go([4, 6, WEST], (r, t) => { if (t === 0) r.bail('wall'); }, { secs: 2.5 });
  assert.equal(ride.mode, 'ground', 'and you get up again');
});

test('a manual links two jumps in one combo, and it falls if nobody holds it', () => {
  const link = (manual) => { let n = 0; return go([16, -9.3, WEST], (r) => {
    if (r.mode === 'air' && r.flew > 0.05 && r.flew < 0.08) r.flip(n++ ? 'R' : 'L');
    if (manual && r.mode === 'air' && r.flew > 0.5 && n === 1) r.wantManual(1);
    return { push: true, jump: r.mode === 'ground' && ((n === 0 && r.p.x > 10) || (n === 1 && (manual ? r.manual?.t < 0.5 : !r.score.open && r.p.x > -2))), lean: r.manual ? -Math.sign(r.manual.bal) : 0 };
  }, { stop: (r) => r.p.x < -14, r: dice(3) }); };
  const one = link(true), two = link(false);
  assert.deepEqual(one.did('bank').map((d) => d.items.map((x) => x.id)), [['kickflip', 'manual', 'heelflip']]);
  assert.equal(two.did('bank').length, 2);
  assert.ok(one.ride.score.total > two.ride.score.total * 2);
  const flat = { ...park, ground: () => ({ y: 0, gx: 0, gz: 0, tag: 'flat', lip: null }), inside: () => true };
  const holds = (lean) => { let sum = 0; for (let k = 0; k < 20; k++) { const r = createRide(flat, { r: dice(k + 1) }); r.place(0, 0, 0); for (let i = 0; i < 90; i++) r.step(DT, { push: true }); r.wantManual(1); r.step(DT, {}); let t = 0; for (; r.manual && t < 12; t += DT) r.step(DT, { lean: lean(r) }); sum += t; } return sum / 20; };
  const alone = holds(() => 0), held = holds((r) => (Math.abs(r.manual.bal) > 0.1 ? -Math.sign(r.manual.bal) : 0));
  assert.ok(alone > 0.7 && alone < 3.5 && held > alone * 1.8, `alone ${alone.toFixed(1)} s, held ${held.toFixed(1)} s`);
});

test('points: a combo multiplies, repeating is worth less, and the special needs its bar full', () => {
  const s = createScore();
  s.add('kickflip', 100); s.add('fifty', 100);
  assert.equal(s.bank(), 400);
  s.add('kickflip', 100);
  assert.equal(s.bank(), 75, 'the second time');
  assert.equal(s.bank(), 0, 'nothing open');
  s.add('tre', 500); s.lose();
  assert.deepEqual([s.total, s.best, s.open], [475, 400, false]);
  assert.equal(s.hot, false);
  s.add('nine', 9000); s.bank();
  assert.equal(s.hot, true);
  for (let i = 0; i < 40; i++) s.tick(1);
  assert.equal(s.hot, false, 'it runs out');
});

test('the two keys of a special arrive one after the other, and it still comes out', () => {
  for (const [first, second] of [['flip', 'hold'], ['hold', 'flip']]) for (const [gap, ok] of [[2, true], [20, false]]) {
    const ride = createRide(park, { r: () => 0.5 });
    ride.place(-4, -9, WEST); ride.score.add('x', 90_000); ride.score.bank(); assert.ok(ride.score.hot);
    for (let i = 0; i < 400 && ride.mode !== 'air'; i++) ride.step(DT, { push: true, jump: ride.p.x > -19.8 });
    ride[first](''); for (let i = 0; i < gap; i++) ride.step(DT, { grab: true });
    assert.equal(!!ride.special('L'), ok, `${first}, ${second}, ${gap} frames`);
    if (ok) assert.deepEqual(ride.score.items.map((x) => x.id), ['push'], 'and what the first key began does not count');
  }
});

test('the 900 turns 900 degrees, however high you go', () => {
  for (const up of [0.3, 0.6, 1]) {
    const ride = createRide(park, { r: () => 0.5 });
    ride.place(-4, -9, WEST); ride.score.add('x', 90_000); ride.score.bank();
    for (let i = 0; i < 400 && ride.mode !== 'air'; i++) ride.step(DT, { push: true, jump: ride.p.x > -19.8 });
    ride.special('U'); let air = 0;
    // more height than the ramp gives: a little lift while it goes up
    while (ride.mode === 'air' && air < 4) { if (air < 0.1) ride.p.y += up; ride.step(DT, {}); air += DT; if (!ride.trick && ride.mode === 'air') assert.ok(Math.abs(Math.abs(ride.spin) - 5 * Math.PI) < 1e-6, `${(ride.spin * 180) / Math.PI}`); }
    assert.ok(air > 1.15); assert.equal(ride.mode, 'ground', `lands after ${air.toFixed(2)} s`);
  }
});

test('after a fall, the next turn counts on its own', () => {
  const turn = (fall) => {
    const log = [], ride = createRide(park, { r: () => 0.5, on: (w, d) => log.push([w, d]) });
    if (fall) { ride.place(0, 5, WEST); ride.step(DT, { jump: true }); ride.step(DT, {}); ride.flip('DL'); ride.bail('test'); for (let i = 0; i < 300 && ride.mode !== 'ground'; i++) ride.step(DT, {}); log.length = 0; }
    ride.place(-4, -9, WEST);
    for (let i = 0; i < 900 && !(log.some(([w]) => w === 'land')); i++) ride.step(DT, { push: true, turn: ride.mode === 'air' && Math.abs(ride.spin) < 2.6 ? 1 : 0 });
    return log.filter(([w]) => w === 'trick').map(([, d]) => d.id);
  };
  assert.deepEqual(turn(true), turn(false)); assert.deepEqual(turn(true), ['spin']);
});

test('you can go fast: pushing, more on the ramps, and the edge of the park does not throw you', () => {
  const run = (power, ctl, secs, at = [4.5, 4.2, WEST]) => { let top = 0, fell = 0, high = 0; const q = createRide(park, { r: () => 0.5, power, on: (w) => { if (w === 'bail') fell++; } }); q.place(...at); for (let t = 0; t < secs; t += DT) { q.step(DT, ctl(q, t)); top = Math.max(top, q.speed); high = Math.max(high, q.p.y); } return { top, fell, high, q }; };
  const push = () => ({ push: true });
  const calm = run(undefined, push, 1.6), full = run(FULL, push, 1.6);
  assert.ok(full.top > 11 && full.top > calm.top + 2.5, `${calm.top.toFixed(1)} → ${full.top.toFixed(1)} m/s in 1.6 s`);
  const line = run(FULL, (q) => ({ push: true, jump: q.mode === 'ground' && !!park.ground(q.p.x, q.p.z).lip && q.p.x > -19.8 }), 14, [-4, -9, WEST]);
  assert.ok(line.top > 16 && line.high > 6 && line.high < 12.5, `${line.top.toFixed(1)} m/s, ${line.high.toFixed(1)} m`);
  for (const yaw of [0, 0.5, 1, 2.6, Math.PI]) { const e = run(FULL, push, 3, [5.8, 4, yaw]); assert.equal(e.fell, 0, `against the edge, ${yaw}`); }
});

test('whatever the keys, the board stays in the park, over the ground and in one piece', () => {
  for (let k = 0; k < 25; k++) {
    const r = dice(k * 97 + 5), ride = createRide(park, { r });
    ride.place(park.start.x, park.start.z, park.start.yaw);
    let c = {}, n = 0;
    for (let t = 0; t < 30; t += DT) {
      if (n-- <= 0) { n = 5 + r() * 30; const dir = ['', 'U', 'D', 'L', 'R', 'UL', 'DR'][Math.floor(r() * 7)]; c = { push: r() < 0.8, brake: r() < 0.05, turn: r() < 0.5 ? 0 : r() * 2 - 1, jump: r() < 0.4, grab: r() < 0.3, grind: r() < 0.5, over: r() < 0.2, lean: r() * 2 - 1, dir }; if (r() < 0.4) ride.flip(dir); else if (c.grab) ride.hold(dir); if (r() < 0.2) ride.special(dir); if (r() < 0.2) ride.wantManual(1); if (r() < 0.3) ride.revert(); }
      ride.step(r() < 0.02 ? 0.3 : DT, c);
      const { p, f, n: up } = ride;
      assert.ok(park.inside(p.x, p.z, 0.01) && p.y > park.ground(p.x, p.z).y - 0.02 && p.y < 14, `${k}: ${ride.mode} ${JSON.stringify(p)}`);
      assert.ok(Math.abs(Math.hypot(f.x, f.y, f.z) - 1) < 0.01 && Math.abs(Math.hypot(up.x, up.y, up.z) - 1) < 0.01);
    }
  }
});

test('the agents skate by themselves: they get to their lane, never get stuck, do tricks and seldom fall', () => {
  for (let lane = 0; lane < PLACES; lane++) {
    let falls = 0, lands = 0, still = 0;
    for (let k = 0; k < 3; k++) {
      const r = dice(lane * 31 + k + 1), ride = createRide(park, { r, on: (w) => { if (w === 'bail') falls++; if (w === 'land') lands++; } });
      ride.place(ENTRY.x, ENTRY.z, ENTRY.yaw);
      const pilot = createPilot(ride, lane, r);
      let x = 0, z = 0, since = 0;
      for (let t = 0; t < 60; t += DT) { ride.step(DT, pilot.step(DT)); if (Math.hypot(ride.p.x - x, ride.p.z - z) > 1) { ({ x, z } = ride.p); since = t; } if (t - since > 5) { still++; since = t; } }
      assert.ok(pilot.arrived);
    }
    assert.equal(still, 0, `lane ${lane}`);
    assert.ok(lands > 30 && falls < lands / 4, `lane ${lane}: ${lands} landings, ${falls} falls`);
  }
});
