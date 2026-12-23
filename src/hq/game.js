// The rules of the court, with no screen: the ball, who does what, the shots, the steals and the score.
// The agents who rest play among themselves; when you come in (src/play/hoops.js) it is a match: your team against theirs.
// Everything is in metres of the court, whose centre is (0, 0). You always attack the rim at -z.
export const RIM_Y = 3.95; // the rim, over the floor (at the scale of the people)
export const BALL_R = 0.21;
export const MAX_PLAYERS = 6;
export const WIN = 15; // the first one here wins the match
export const THREE_AT = 5.7; // from here on, a basket is worth three
export const PERFECT = 0.8; // where the meter has to be when you let go
export const YOU = 1, THEM = 0; // teams of a match
const G = 15, REACH = 2.75; // gravity · how high the raised hands of a person get
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// how wide the good part of the meter is: less from far away and with somebody in front
export const window_ = (d, contest) => clamp(0.135 - d * 0.006, 0.05, 0.12) * (1 - contest * 0.45);
// the chance of scoring when you let go at `m`
export function chance(m, d, contest) {
  const off = Math.abs(m - PERFECT), w = window_(d, contest);
  if (off <= w) return clamp(1.02 - d * 0.012 - contest * 0.3, 0.35, 0.99);
  return clamp((0.72 - d * 0.035) * (1 - Math.min(1, (off - w) / 0.4)) * (1 - contest * 0.55), 0.03, 0.75);
}
// how many of the `k` agents play against you: it is even with an odd number, and with an even one they are one more
export const rivals = (k) => (k ? Math.floor(k / 2) + 1 : 0);

// on(kind, data): basket · miss · bounce · steal · block · pass · dunk · start · over · teams
export function createGame({ W, L, r = Math.random, on = () => {} }) {
  const hw = W / 2, hl = L / 2, pl = hl - 1.3; // half width · half length · baseline
  const hoops = [{ x: 0, z: -(pl - 1.25) }, { x: 0, z: pl - 1.25 }];
  const ball = { x: 0, y: BALL_R, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 };
  const players = []; // { id, name, person, team, x, z, yaw, jump (height), jv, pose, think, spot, input (you), charge, … }
  const score = [0, 0];
  let state = 'loose', holder = null, air = null, dribble = 0, time = 0;
  let skill = 0; // 0-5: how good your rivals are (it grows as you win)
  let next = null, looseT = 0, over = 0; // the team that takes the ball out · how long it has been on the floor · seconds until the next match
  const you = () => players.find((p) => p.input) || null;
  const foes = (p) => players.filter((q) => q.team !== p.team);
  const mates = (p) => players.filter((q) => q !== p && q.team === p.team);
  const alone = () => players.length < 2;

  // ---------- teams ----------
  function split(reset) {
    const me = you();
    if (me) {
      me.team = YOU;
      const rest = players.filter((p) => p !== me), want = rivals(rest.length);
      // the ones who already play stay where they are; the fewest possible change side
      for (const p of rest) p.team ??= rest.filter((q) => q.team === THEM).length < want ? THEM : YOU;
      for (;;) {
        const them = rest.filter((p) => p.team === THEM), mine = rest.filter((p) => p.team === YOU);
        if (them.length < want) mine.at(-1).team = THEM; else if (them.length > want) them.at(-1).team = YOU; else break;
      }
    } else players.forEach((p, i) => { p.team = alone() ? 0 : i % 2; });
    if (reset) { score[0] = score[1] = 0; over = 0; }
    on('teams');
  }
  function join(id, name, person, { x = 0, z = 0, yaw = 0, input = null } = {}) {
    if (players.length >= MAX_PLAYERS || players.some((p) => p.id === id)) return null;
    const p = { id, name, person, team: null, x, z, yaw, vx: 0, vz: 0, jump: 0, jv: 0, pose: 'stand', think: 1, spot: r() * 6, side: 1, input, charge: null, stun: 0, stealCd: 0, dunk: null, arms: null };
    const had = players.length;
    players.push(p);
    split(!!input || had < 2);
    if (input) kickOff();
    return p;
  }
  // a match begins: the ball in the air, in the middle
  function kickOff() {
    for (const p of players) { p.charge = null; p.windup = 0; p.dunk = null; }
    next = null; drop(null, 0);
    ball.x = ball.z = ball.vx = ball.vz = 0; ball.y = 2.4; ball.vy = 5;
    on('start');
  }
  function leave(id) {
    const i = players.findIndex((p) => p.id === id);
    if (i < 0) return;
    const [p] = players.splice(i, 1);
    if (holder === p) drop(p, 1);
    if (air?.to === p) { air = null; drop(null, 0); }
    if (p.input) { for (const q of players) q.team = null; next = null; }
    split(!!p.input || (players.length < 2 && !you()));
  }

  // ---------- the ball ----------
  function drop(p, k = 1) {
    if (p) { ball.x = p.x; ball.z = p.z; ball.y = Math.max(ball.y, 1); }
    holder = null; air = null; state = 'loose'; looseT = 0;
    ball.vx = (r() - 0.5) * 3 * k; ball.vy = 2 * k; ball.vz = (r() - 0.5) * 3 * k;
  }
  function give(p) {
    for (const q of players) { q.charge = null; q.call = false; }
    holder = p; state = 'held'; air = null; next = null;
    p.think = 0.6 + r() * 1.4; p.windup = 0; p.gotAt = time;
    if (alone() && !p.input && r() < 0.35) p.side = 1 - p.side;
  }
  function fly(x, y, z, dur, extra) {
    air = { t: 0, dur, x0: ball.x, y0: ball.y, z0: ball.z, x1: x, y1: y, z1: z, h: 1, tried: new Set(), ...extra };
    state = 'air'; holder = null;
  }
  // which rim it attacks: yours is always the same; with nobody else, the nearest one
  function target(p) {
    if (alone()) return p.input ? hoops[p.z < 0 ? 0 : 1] : hoops[p.side];
    return p.team === YOU ? hoops[0] : hoops[1];
  }
  // 0-1: how much the nearest rival bothers a shot
  function contest(p) {
    let c = 0;
    for (const q of foes(p)) c = Math.max(c, clamp(1 - (dist(p, q) - 0.8) / 1.5, 0, 1) * (q.jump > 0.2 ? 1 : 0.6));
    return c;
  }
  const jump = (p, v) => { if (p.jump > 0 || p.jv > 0 || p.dunk) return false; p.jv = v; return true; };

  function shoot(p, odds) {
    const h = target(p), d = dist(p, h);
    jump(p, 4.2);
    p.charge = null; p.windup = 0;
    ball.x = p.x; ball.z = p.z; ball.y = 2.6 + p.jump;
    const good = r() < odds, off = good ? 0 : 0.34 + r() * 0.12, a = r() * 6.28;
    fly(h.x + Math.cos(a) * off, RIM_Y + 0.12, h.z + Math.sin(a) * off, 0.55 + d * 0.055, { h: 1.4 + d * 0.16, kind: 'shot', good, by: p, team: p.team, pts: d > THREE_AT ? 3 : 2, hoop: hoops.indexOf(h) });
    on('shot', { by: p, d });
  }
  function dunk(p) {
    const h = target(p), s = Math.sign(h.z);
    p.charge = null; p.windup = 0;
    p.dunk = { t: 0, dur: 0.62, x0: p.x, z0: p.z, x1: h.x + clamp(p.x - h.x, -0.35, 0.35), z1: h.z - s * 0.72, hoop: hoops.indexOf(h), done: false };
    p.yaw = Math.atan2(h.x - p.x, h.z - p.z);
    p.dunk.c = contest(p);
    for (const q of foes(p)) if (!q.input && Math.min(dist(q, h), dist(q, p)) < 2.4 && r() < 0.6) jump(q, 6);
    on('takeoff', { by: p });
  }
  function pass(p, to = null) {
    const list = mates(p);
    if (!list.length) return false;
    to ||= list[Math.floor(r() * list.length)];
    p.charge = null; p.windup = 0;
    ball.y = 1.5;
    fly(to.x, 1.4, to.z, 0.22 + dist(p, to) * 0.05, { h: 0.45, kind: 'pass', to, by: p, team: p.team });
    on('pass', { by: p, to });
    return true;
  }
  function basket(a) {
    const real = players.includes(a.by), team = a.team; // the one of the shot: whoever shot may have left, or changed side, meanwhile
    const pts = alone() ? 1 : a.pts;
    score[team] += pts;
    ball.x = hoops[a.hoop].x; ball.z = hoops[a.hoop].z; ball.y = RIM_Y - 0.2;
    drop(null, 0); ball.vx = 0; ball.vz = 0; ball.vy = -2;
    next = alone() ? null : 1 - team; // the other team restarts
    const done = !!you() && !alone() && score[team] >= WIN;
    if (!you() && Math.max(...score) >= 100) score[0] = score[1] = 0;
    on('basket', { by: real ? a.by : null, team, pts, dunk: !!a.dunk, hoop: a.hoop });
    if (done) { over = 6; on('over', { won: team === YOU, score: [...score] }); }
  }

  // ---------- moving ----------
  const bound = (p) => { p.x = clamp(p.x, -hw + 0.7, hw - 0.7); p.z = clamp(p.z, -pl, pl); };
  function move(p, tx, tz, sp, dt, look) {
    tx = clamp(tx, -hw + 0.7, hw - 0.7); tz = clamp(tz, -pl, pl);
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    const v = d < 0.12 || p.stun > 0 ? 0 : Math.min(sp, d * 3.5);
    if (v) { p.x += (dx / d) * v * dt; p.z += (dz / d) * v * dt; }
    turn(p, v > 0.8 ? Math.atan2(dx, dz) : look ? Math.atan2(look.x - p.x, look.z - p.z) : p.yaw, dt);
    p.v = v; p.pose = v > 2.3 ? 'run' : v > 0.25 ? 'walk' : 'stand';
  }
  const turn = (p, a, dt) => { p.yaw += wrap(a - p.yaw) * Math.min(1, dt * 9); };

  // you: what your hands do comes in p.input { x, z, sprint, shoot, pass, steal, jump }; shoot is held, the rest is once
  function mine(p, dt) {
    const i = p.input, len = Math.hypot(i.x, i.z), h = target(p);
    const mineBall = p === holder;
    const sp = p.stun > 0 ? 0.8 : p.charge != null ? 1.5 : (i.sprint ? 6.5 : 4.5) * (mineBall ? 0.92 : 1);
    const k = Math.min(1, dt * (p.jump > 0 ? 2 : 11)), wall = mineBall && len > 0 && foes(p).some((q) => !(q.stun > 0) && dist(p, q) < 1.15 && ((q.x - p.x) * i.x + (q.z - p.z) * i.z) / len / dist(p, q) > 0.55) ? 0.45 : 1; // a body in front of you: go round it
    p.vx += ((len ? i.x / len : 0) * sp * wall - p.vx) * k; p.vz += ((len ? i.z / len : 0) * sp * wall - p.vz) * k;
    p.x += p.vx * dt; p.z += p.vz * dt; bound(p);
    p.v = Math.hypot(p.vx, p.vz);
    p.pose = p.v > 4.9 ? 'run' : p.v > 0.3 ? 'walk' : 'stand';
    turn(p, p.charge != null ? Math.atan2(h.x - p.x, h.z - p.z) : p.v > 0.5 ? Math.atan2(p.vx, p.vz) : mineBall ? Math.atan2(h.x - p.x, h.z - p.z) : Math.atan2(ball.x - p.x, ball.z - p.z), dt * 1.4);
    if (over) { i.pass = i.steal = i.jump = false; p.charge = null; return; }
    if (mineBall) {
      if (i.pass) {
        // to the mate you are moving towards or, standing still, the freest one
        const free = (q) => Math.min(9, ...foes(q).map((f) => dist(f, q)));
        const to = mates(p).sort((a, b) => ease(b) - ease(a))[0];
        function ease(q) { const d = dist(p, q) || 1; return len ? ((q.x - p.x) * i.x + (q.z - p.z) * i.z) / d / len : free(q) / 9; }
        if (to) pass(p, to);
      } else if (i.shoot && p.charge == null && p.jump <= 0 && !p.shotHeld && time - p.gotAt > 0.15) {
        if (dist(p, h) < 3.3 && p.v > 2.7 && (p.vx * (h.x - p.x) + p.vz * (h.z - p.z)) > 0) dunk(p); else p.charge = 0;
        p.shotHeld = true;
      } else if (p.charge != null) {
        p.charge += dt / 0.85;
        if (!i.shoot || p.charge >= 1.18) { const m = p.charge, d = dist(p, h), c = contest(p); p.release = { m, d, c, perfect: Math.abs(m - PERFECT) <= window_(d, c), t: time }; shoot(p, chance(m, d, c)); }
      }
    } else {
      p.charge = null;
      if (i.pass && holder && holder.team === p.team) p.call = true;
      if (i.jump && jump(p, 6.1)) on('jump', { by: p });
      if (i.steal && p.stealCd <= 0) { p.stealCd = 0.9; p.swipe = 0.3; const q = holder; if (q && q.team !== p.team && dist(p, q) < 1.45) swipe(p, q, 0.14 + (q.v > 2.3 ? 0 : 0.1) + (q.windup > 0 ? 0.12 : 0)); else p.stun = 0.15; on('swipe', { by: p }); }
    }
    if (!i.shoot) p.shotHeld = false;
    i.pass = i.steal = i.jump = false;
  }
  function swipe(p, q, odds) {
    if (q.dunk) return false;
    if (time - q.gotAt < 0.7 || r() >= odds) { p.stun = 0.5; return false; } // just caught it: it still has it in both hands
    give(p); q.stun = 0.5; q.windup = 0;
    on('steal', { by: p, from: q });
    return true;
  }

  // ---------- the others ----------
  function theirs(p, dt, chaser, attack) {
    const match = !!you(), hard = match && p.team === THEM ? skill : 0, pace = match ? 1.18 + hard * 0.03 : 1;
    if (over) { move(p, p.x, p.z, 0, dt, hoops[0]); p.windup = 0; return; }
    if (p === holder) {
      const h = target(p), d = dist(p, h);
      p.think -= dt;
      if (p.windup > 0) { // about to shoot: you have a moment to jump
        move(p, p.x, p.z, 0, dt, h);
        if ((p.windup -= dt) <= 0) shoot(p, clamp(0.84 + hard * 0.03 - d * 0.055, 0.28, 0.9) * (1 - contest(p) * 0.5));
        return;
      }
      if (p.think <= 0.4 && d < 3.1 && p.v > 2.5 && contest(p) < 0.5) { dunk(p); return; }
      const me = you();
      if (me?.call && me.team === p.team) { me.call = false; pass(p, me); return; }
      // looks for a shooting spot: circles around the rim it attacks
      const R = 2.6 + (Math.sin(p.spot * 3.1) * 0.5 + 0.5) * 3.6, a = (h.z > 0 ? -Math.PI / 2 : Math.PI / 2) + Math.sin(p.spot) * 1.05;
      const tx = h.x + Math.cos(a) * R, tz = h.z + Math.sin(a) * R;
      move(p, tx, tz, 4.3 * pace, dt, h);
      if (p.think > 0) return;
      if (mates(p).length && r() < 0.4 && pass(p)) { p.spot += 1.7; return; }
      if (Math.hypot(p.x - tx, p.z - tz) < 0.5) { p.windup = 0.42; p.spot += 1 + r() * 2; return; }
      p.think = 0.4;
    } else if (p === chaser) move(p, ball.x + ball.vx * 0.25, ball.z + ball.vz * 0.25, 4.8 * pace, dt, ball);
    else if (attack >= 0 && p.team !== attack) defend(p, dt, attack, pace, match);
    else {
      // attack without the ball: it opens up to one side
      const h = target(p), i = players.indexOf(p), a = (h.z > 0 ? -Math.PI / 2 : Math.PI / 2) + (i % 4 < 2 ? -1 : 1) * (0.75 + Math.sin(time * 0.35 + i) * 0.35);
      move(p, h.x + Math.cos(a) * 5.2, h.z + Math.sin(a) * 5.2, 3.6 * pace, dt, ball);
    }
  }
  // between its opponent and the rim it protects; the one who has the ball gets the nearest defender
  function defend(p, dt, attack, pace, match) {
    const them = players.filter((q) => q.team === attack), us = players.filter((q) => q.team === p.team && !q.input);
    if (!them.length) { move(p, p.x, p.z, 0, dt, ball); return; }
    let m = them[us.indexOf(p) % them.length];
    if (match && holder && us.length) {
      const first = [...us].sort((a, b) => dist(a, holder) - dist(b, holder))[0];
      if (p === first) m = holder; else if (m === holder && them.length > 1) m = them.find((q) => q !== holder);
    }
    const h = hoops[p.team === YOU ? 1 : 0], D = Math.hypot(h.x - m.x, h.z - m.z) || 1;
    const second = match && m === holder && us.length > 1 && them.length === 1 && us.indexOf(p) > 0; // two against one: the other one waits under the rim
    const help = match && holder && m !== holder && dist(holder, h) < 7.5; // the others close the way to the rim
    const gap = match ? clamp(second || help ? D * 0.62 : m === holder ? 1.2 : 1.8, 0, D * 0.8) / D : 0.3;
    // in a match it goes where you will be; if you have left it behind, straight to the rim
    const beaten = match && m === holder && dist(p, h) > D + 0.4, lead = match && m.input ? 0.32 : 0;
    const tx = beaten ? h.x : m.x + (m.vx || 0) * lead + (h.x - m.x) * gap + (match ? 0 : 0.4), tz = beaten ? h.z * 0.94 : m.z + (m.vz || 0) * lead + (h.z - m.z) * gap;
    move(p, tx, tz, (match ? 5.1 + (p.team === THEM ? skill * 0.14 : 0) : 4.0) * (m.v > 5 ? 1.17 : 1), dt, m);
    if (!match || m !== holder || p.stun > 0) return;
    const near = dist(p, m);
    if (near < 1.9 && (m.charge > 0.45 || (m.windup > 0 && m.windup < 0.2)) && !p.leapt && r() < dt * 3.2) { p.leapt = true; jump(p, 5.4); }
    if (m.charge == null && !m.windup) p.leapt = false;
    // it reaches for the ball if you stand there with it
    if (near < 1.25 && p.stealCd <= 0 && m.charge == null && !m.windup) { p.stealCd = 0.9 + r() * 0.8; if (r() < 0.6) { p.swipe = 0.3; swipe(p, m, (m.v > 3 ? 0.1 : 0.26) + skill * 0.02); } }
  }

  // ---------- every frame ----------
  function step(dt) {
    time += dt;
    if (over && (over = Math.max(0, over - dt)) === 0) { score[0] = score[1] = 0; on('teams'); kickOff(); }
    if (state === 'air') flight(dt); else if (state === 'loose') bounce(dt);
    if (!players.length) return;

    let chaser = null;
    if (state === 'loose') {
      if ((looseT += dt) > 7) next = null; // whoever had to take it out does not want to
      let bd = Infinity;
      for (const p of players) {
        if (next != null && players.length > 1 && p.team !== next) continue;
        const d = dist(p, ball);
        if (d < 0.95 && ball.y < 2.1 + p.jump && !(p.stun > 0) && !over) { give(p); chaser = null; break; }
        if (!p.input && d < bd) { bd = d; chaser = p; }
      }
      if (state !== 'loose') chaser = null;
    }
    const attack = holder ? holder.team : air?.team ?? -1;
    for (const p of players) {
      p.stun = Math.max(0, p.stun - dt); p.stealCd = Math.max(0, p.stealCd - dt); p.swipe = Math.max(0, (p.swipe || 0) - dt);
      if (p.dunk) flyDunk(p, dt); else if (p.input) mine(p, dt); else theirs(p, dt, chaser, attack);
    }
    // so they do not walk through each other
    for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
      const p = players[i], q = players[j], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.01;
      if (d >= 0.85 || p.dunk || q.dunk) continue;
      const k = (0.85 - d) / 2 / d; p.x -= dx * k; p.z -= dz * k; q.x += dx * k; q.z += dz * k; bound(p); bound(q);
    }
    for (const p of players) {
      if (!p.dunk && (p.jv || p.jump)) { p.jv -= G * dt; p.jump = Math.max(0, p.jump + p.jv * dt); if (!p.jump && p.jv < 0) p.jv = 0; }
      p.arms = p.dunk || p.charge != null || p.windup > 0 || (air?.by === p && air.kind === 'shot' && p.jump > 0) ? 'shoot' : p === holder ? 'dribble' : p.swipe > 0 ? 'swipe' : p.jump > 0.05 ? 'block' : null;
    }
    if (state === 'held' && holder) carry(holder, dt);
  }
  // where the ball is while somebody has it: next to the right hand, over the head before a shot
  function carry(p, dt) {
    const sn = Math.sin(p.yaw), cs = Math.cos(p.yaw);
    if (p.dunk || p.charge != null || p.windup > 0) {
      const up = p.dunk ? 1 : Math.min(1, (p.charge ?? 1 - p.windup / 0.42) * 2.2);
      ball.x = p.x + sn * 0.34; ball.z = p.z + cs * 0.34; ball.y = 1.3 + up * 1.35 + p.jump; ball.spin = 0;
      return;
    }
    const was = Math.cos(dribble);
    dribble += dt * (p.pose === 'run' ? 7.6 : 6);
    if (Math.sign(was) !== Math.sign(Math.cos(dribble))) on('bounce', { v: 0.5 });
    ball.x = p.x + sn * 0.5 - cs * 0.34; ball.z = p.z + cs * 0.5 + sn * 0.34;
    ball.y = BALL_R + Math.abs(Math.cos(dribble)) * 0.95; ball.spin = 6;
  }
  function flyDunk(p, dt) {
    const d = p.dunk, was = d.t;
    d.t += dt;
    const e = Math.min(1, d.t / d.dur);
    p.x = d.x0 + (d.x1 - d.x0) * Math.min(1, e / 0.72); p.z = d.z0 + (d.z1 - d.z0) * Math.min(1, e / 0.72);
    p.jump = 1.55 * Math.sin(Math.min(1, e / 0.72) * Math.PI * 0.5) * (e > 0.86 ? 1 - ((e - 0.86) / 0.14) * 0.3 : 1);
    p.v = 0; p.vx = p.vz = 0; p.pose = 'stand';
    if (was / d.dur < 0.72 && e >= 0.72 && !d.done) {
      d.done = true;
      const wall = holder === p && foes(p).find((q) => q.jump > 0.4 && dist(q, p) < (q.input ? 1.9 : 1.5));
      if (wall && r() < 0.6) { drop(p, 1.6); ball.y = RIM_Y; on('block', { by: wall, on: p }); } else if (holder === p && r() < d.c * 0.5) { drop(p, 1.8); ball.y = RIM_Y; ball.vy = 4; on('miss', { by: p, hoop: d.hoop }); } else if (holder === p) basket({ by: p, team: p.team, pts: 2, dunk: true, hoop: d.hoop });
    }
    if (e >= 1) { p.dunk = null; p.jv = -0.01; }
  }
  function flight(dt) {
    const a = air;
    a.t += dt;
    const e = Math.min(1, a.t / a.dur);
    if (a.to) { a.x1 = a.to.x; a.z1 = a.to.z; }
    ball.x = a.x0 + (a.x1 - a.x0) * e; ball.z = a.z0 + (a.z1 - a.z0) * e;
    ball.y = a.y0 + (a.y1 - a.y0) * e + Math.sin(e * Math.PI) * a.h;
    // hands in the way: a block if it was going to the rim and they are in the air, a cut if it was a pass
    if (you()) for (const q of players) {
      if (q === a.by || q.team === a.team || a.tried.has(q) || dist(q, ball) > (a.kind === 'shot' ? 1.05 : 0.6) || ball.y > REACH + q.jump) continue;
      if (a.kind === 'shot' && (q.jump < 0.3 || e > 0.45)) continue;
      a.tried.add(q);
      if (r() > (a.kind === 'shot' ? (q.input ? 0.85 : 0.35) : 0.3)) continue;
      if (a.kind === 'pass') { give(q); on('steal', { by: q, from: a.by }); return; }
      const s = Math.sign(ball.z - a.z1) || 1;
      drop(null, 1); ball.vz = s * (3 + r() * 3); ball.vy = 1.5; ball.vx = (r() - 0.5) * 5; next = null;
      on('block', { by: q, on: a.by });
      return;
    }
    if (e < 1) return;
    if (a.kind === 'pass') { give(a.to); return; }
    if (a.good) { basket(a); return; }
    const s = Math.sign(hoops[a.hoop].z);
    drop(null, 1); ball.vx = (r() - 0.5) * 6; ball.vy = 3 + r() * 2.5; ball.vz = -s * (1.5 + r() * 4); next = null;
    on('miss', { by: a.by, hoop: a.hoop });
  }
  function bounce(dt) {
    ball.vy -= G * dt;
    ball.x += ball.vx * dt; ball.y += ball.vy * dt; ball.z += ball.vz * dt;
    if (ball.y < BALL_R) {
      const v = Math.abs(ball.vy);
      ball.y = BALL_R; ball.vy = v > 1 ? v * 0.62 : 0; ball.vx *= 0.82; ball.vz *= 0.82;
      if (v > 1.4) on('bounce', { v: Math.min(1, v / 8) });
    }
    // it never gets where nobody can pick it up
    if (Math.abs(ball.x) > hw - 0.4) { ball.x = Math.sign(ball.x) * (hw - 0.4); ball.vx *= -0.6; }
    if (Math.abs(ball.z) > pl + 0.4) { ball.z = Math.sign(ball.z) * (pl + 0.4); ball.vz *= -0.6; }
    ball.spin = Math.hypot(ball.vx, ball.vz) * 3;
  }

  return {
    hoops, ball, players, score, join, leave, step, target, contest,
    get you() { return you(); }, get holder() { return holder; }, get state() { return state; }, get air() { return air; }, get over() { return over; }, get next() { return next; },
    get skill() { return skill; }, set skill(v) { skill = clamp(v, 0, 5); },
    has: (id) => players.some((p) => p.id === id),
  };
}
