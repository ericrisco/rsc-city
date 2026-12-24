// How a skateboard moves on the park: rolls along any curve, leaves the lip straight up and falls back into the ramp, grinds,
// holds a manual and falls. The same for you and for the agents. It draws nothing and reads no keys.
import { FLIPS, GRABS, GRINDS, OTHERS, createScore, special_ } from './tricks.js';

const G = 17, G_VERT = 14.5; // up there you hang a little longer
// push: how fast you go by pushing · fast: what the ramps can give · kick, late: how hard you push, at first and when you already go fast · pump: what loading on a curve gives · carve: how it turns
// when it is fast · crash: from here on, the side of something throws you
export const CALM = { push: 9.5, fast: 15.5, kick: 5.2, late: 5.2, pump: 6, carve: 1.6, crash: 6.5 }; // the agents, each in its lane
export const FULL = { push: 15.5, fast: 23, kick: 14, late: 8, pump: 13, carve: 2.3, crash: 15 }; // you
const UP = 15; // straight up from a lip, at most: some 8 m
const H = 1 / 240;
const SPIN = 7.6; // radians per second
const BAIL = 1.7; // seconds on the ground
const HANG = 0.12; // how far inside the lip you fly
const LATE = 0.16; // two keys are never pressed at the very same time: this much later still counts as together
const LINK = 0.32; // seconds to go on with the combo after landing

const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.sqrt(dot(a, a));
const unit = (a) => { const l = len(a) || 1; a.x /= l; a.y /= l; a.z /= l; return a; };
const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const flatten = (f, n) => { const k = dot(f, n); f.x -= n.x * k; f.y -= n.y * k; f.z -= n.z * k; return len(f) < 1e-4 ? null : unit(f); };
function turnAround(f, n, a) { // f turns about n
  const c = Math.cos(a), s = Math.sin(a), q = cross(n, f), k = dot(n, f) * (1 - c);
  f.x = f.x * c + q.x * s + n.x * k; f.y = f.y * c + q.y * s + n.y * k; f.z = f.z * c + q.z * s + n.z * k;
}
const normalOf = (s) => unit({ x: -s.gx, y: 1, z: -s.gz });

export function createRide(park, { on = () => {}, r = Math.random, power = CALM } = {}) {
  const { push: TOP, fast: FAST } = power;
  const p = { x: 0, y: 0, z: 0 }, v = { x: 0, y: 0, z: 0 };
  let f = { x: 0, y: 0, z: 1 }, n = { x: 0, y: 1, z: 0 };
  let mode = 'ground', u = 0, stance = 1, time = 0, left = 0;
  let crouch = 0, held = false; // how much you have loaded the jump
  let vert = null; // flying over a lip: { lip, s, vs }
  let spin = 0, spinV = 0, trick = null, grabbing = null, from = null, flew = 0, popped = false;
  let grind = null, manual = null, leftRail = null, leftAt = -1, down = 0, link = 0, wantManual = null, wantAt = -1, landedVert = -1, tagNow = 'flat';
  let jump = []; // what you have done since you took off
  const score = createScore(on);

  const vel = () => (mode === 'ground' ? { x: f.x * u, y: f.y * u, z: f.z * u } : mode === 'grind' ? { x: grind.d.x * grind.u, y: grind.d.y * grind.u, z: grind.d.z * grind.u } : { ...v });
  function place(x, z, yaw = 0) {
    Object.assign(p, { x, z, y: park.ground(x, z).y }); f = { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }; n = { x: 0, y: 1, z: 0 };
    Object.assign(v, { x: 0, y: 0, z: 0 });
    mode = 'ground'; u = 0; stance = 1; vert = null; grind = null; manual = null; trick = null; grabbing = null; link = 0; crouch = 0; held = false; spin = spinV = 0; wantManual = null; jump = [];
  }

  // ---------- changing from one thing to another ----------
  function fly(vx, vy, vz, over = null) {
    Object.assign(v, { x: vx, y: vy, z: vz });
    mode = 'air'; vert = over; spin = 0; spinV = 0; trick = null; grabbing = null; flew = 0; link = 0; manual = null; grind = null; popped = false; jump = [];
    from = { x: p.x, z: p.z, tag: tagNow };
  }
  // over the lip: the speed towards the outside is lost, so that it falls back into the ramp
  function flyVert(lip, up, more = 0) {
    const q = lip.of(p.x, p.z), w = vel(), vs = w.x * q.ax + w.z * q.az;
    const c = lip.at(q.s, -HANG);
    p.x = c.x; p.z = c.z;
    fly(q.ax * vs, Math.min(UP, up + more), q.az * vs, { lip, s: q.s, vs });
  }
  function bail(why) {
    if (mode === 'bail') return;
    const w = vel();
    Object.assign(v, w); v.y = Math.min(v.y, 2);
    mode = 'bail'; down = 0; vert = null; grind = null; manual = null; trick = null; grabbing = null; link = 0; crouch = 0; held = false; jump = [];
    score.lose();
    on('bail', { why, speed: len(w) });
  }
  function pop() { // the jump, wherever you are
    const k = Math.min(1, crouch), up = 4.3 + 2.4 * k, s = park.ground(p.x, p.z);
    crouch = 0; held = false;
    if (mode === 'grind') { leaveRail(up * 0.92); on('pop', { k }); return; }
    if (mode !== 'ground') return;
    const w = vel(), near = s.lip && s.lip.of(p.x, p.z).d > -0.95 && w.y > 0.8;
    const wasManual = !!manual;
    if (near) flyVert(s.lip, len(w) * 0.98, 1 + 1.4 * k); else fly(w.x + n.x * up * 0.7, w.y + up * (0.3 + 0.7 * n.y), w.z + n.z * up * 0.7);
    popped = true;
    if (!wasManual && !score.open) link = 0;
    on('pop', { k });
  }

  function land(s) {
    const m = normalOf(s), hit = -dot(v, m), t = { x: v.x + m.x * hit, y: v.y + m.y * hit, z: v.z + m.z * hit }, fast = len(t);
    const before = { ...f }, g = flatten({ ...f }, m) || { x: t.x, y: t.y, z: t.z };
    p.y = s.y; tagNow = s.tag;
    if (trick && trick.t < trick.dur * 0.86) return bail('trick');
    if (grabbing) return bail('grab');
    if (dot(n, m) < 0.2) return bail('crooked');
    if (hit > 14.5) return bail('high');
    const along = fast > 0.01 ? dot(g, t) / fast : 1;
    if (fast > 2 && Math.abs(along) < 0.54) return bail('sideways');
    // it settles in the direction it goes
    if (fast > 0.6) { f = { x: t.x / fast, y: t.y / fast, z: t.z / fast }; if (along < 0) stance = -stance; } else f = unit(g);
    n = m; u = Math.min(FAST, fast * (hit > 9 && !s.lip ? 0.85 : 1));
    mode = 'ground';
    const deg = Math.round(Math.abs(spin) / Math.PI) * 180, wasVert = !!vert;
    settleSpin(deg);
    const gap = from && flew > 0.25 ? park.gapOf(from, { x: p.x, z: p.z, tag: s.tag }) : null;
    if (gap) score.add(gap.id, gap.pts, { gap: true });
    vert = null; trick = null; grabbing = null;
    link = score.open ? LINK : 0; landedVert = wasVert ? time : -1;
    on('land', { hit, deg, vert: wasVert, before });
  }
  // the turn is worth more than anything: it multiplies what you did in that jump, or it is a trick of its own
  function settleSpin(deg) {
    if (deg >= 180) {
      const k = 1 + deg / 360;
      if (jump.length) { for (const x of jump) { x.pts *= k; x.spin = deg; } on('spun', { deg }); } else score.add('spin', deg * 1.2, { spin: deg });
    } else if (!jump.length && popped && score.open) score.add('ollie', OTHERS.ollie);
    jump = [];
  }

  function toRail(hit, c) {
    const a = park.along(hit.rail, hit.s), w = vel();
    let k = w.x * a.dx + w.z * a.dz;
    if (Math.abs(k) < 0.6) k = (f.x * a.dx + f.z * a.dz) || 1; // it came across: where the board points
    const dir = Math.sign(k) || 1, d = { x: a.dx * dir, y: a.dy * dir, z: a.dz * dir };
    const flat = Math.hypot(f.x, f.z) || 1, para = hit.rail.lip ? 1 - Math.min(1, Math.abs(f.y)) : Math.abs((f.x * d.x + f.z * d.z) / flat);
    const id = para < 0.55 ? (c.dir?.includes('U') ? 'lip' : c.dir?.includes('D') ? 'tail' : 'board')
      : c.dir === 'U' ? 'nose' : c.dir === 'D' ? 'fiveO' : /D[LR]/.test(c.dir || '') ? 'smith' : /U[LR]/.test(c.dir || '') ? 'feeble' : 'fifty';
    const deg = Math.round(Math.abs(spin) / Math.PI) * 180;
    settleSpin(deg);
    grind = { rail: hit.rail, s: hit.s, dir, d, u: Math.min(FAST, Math.max(4.2, Math.hypot(w.x, w.z), Math.abs(k))), id, item: score.add(id, GRINDS[id]), bal: (r() - 0.5) * 0.24, balV: 0, t: 0, across: id === 'board' || id === 'lip' || id === 'tail', side: Math.sign(d.x * f.z - d.z * f.x) || 1 };
    jump = []; mode = 'grind'; vert = null; trick = null; grabbing = null; tagNow = 'rail';
    Object.assign(p, { x: a.x, y: a.y, z: a.z });
    on('grind', { id });
  }
  function leaveRail(up, side = 0) {
    const { d, u: s, rail } = grind, turn = last.turn || side;
    leftRail = rail; leftAt = time;
    const right = { x: -d.z, z: d.x };
    if (stanceAcross()) f = { x: d.x, y: 0, z: d.z };
    unit(f);
    if (rail.lip && !last.over) { // back into the ramp
      const q = rail.lip.of(p.x, p.z), c = rail.lip.at(q.s, -HANG), vs = (d.x * q.ax + d.z * q.az) * s;
      p.x = c.x; p.z = c.z;
      n = unit({ x: -q.ox, y: 0.25, z: -q.oz }); f = flatten(up > 1 ? { x: 0, y: 1, z: 0 } : { x: d.x, y: 0, z: d.z }, n) || f;
      tagNow = rail.lip.tag;
      fly(q.ax * vs, Math.max(up, 0.4), q.az * vs, { lip: rail.lip, s: q.s, vs });
    } else {
      n = { x: 0, y: 1, z: 0 };
      let ox = 0, oz = 0;
      if (rail.lip) { const q = rail.lip.of(p.x, p.z); ox = q.ox * 2; oz = q.oz * 2; }
      fly(d.x * s + right.x * turn * 2.4 + ox, d.y * s + up, d.z * s + right.z * turn * 2.4 + oz);
    }
    popped = up > 2;
  }
  const stanceAcross = () => grind.across;

  // keeping your balance: it gets harder every second. Returns true when you fall
  function balance(b, push, dt, hard) {
    b.t += dt;
    b.balV += (b.bal * (4.5 + b.t * hard) + (r() - 0.5) * 9 + push * (6.5 + b.t * 0.5)) * dt;
    b.balV *= Math.exp(-1.6 * dt);
    b.bal += b.balV * dt;
    return Math.abs(b.bal) >= 1;
  }

  // ---------- each step ----------
  let last = {};
  function ground(c, h) {
    let s = park.ground(p.x, p.z);
    tagNow = s.tag;
    n = normalOf(s);
    f = flatten(f, n) || f;
    const curved = !!s.lip;
    u -= G * f.y * h;
    // loading the jump on a curve also pumps: that is how height is gained
    if (curved && held && f.y < -0.1) u += power.pump * h;
    if (!manual) {
      if (c.push && u < TOP && !curved) u += (u < 3 ? 9 : u < TOP * 0.7 ? power.kick : power.late) * h;
      if (c.brake) u -= Math.min(u, 10 * h);
    }
    u -= u * (s.tag === 'stairs' ? 0.9 : manual ? 0.16 : 0.055) * h;
    if (u > FAST) u = FAST;
    if (u < 0) { u = -u; f = { x: -f.x, y: -f.y, z: -f.z }; stance = -stance; } // it rolls back: now the other end leads
    if (!manual || !c.lean) turnAround(f, n, -(c.turn || 0) * (manual ? 1.1 : Math.max(power.carve, 2.9 - u * 0.1)) * h);
    const nx = p.x + f.x * u * h, nz = p.z + f.z * u * h, wy = f.y * u;

    if (curved) {
      const q = s.lip.of(nx, nz);
      if (q.d > -0.1) {
        const out = f.x * q.ox + f.z * q.oz;
        if (c.over && (wy > 0.6 || out > 0.3)) { // over the lip, to the other side
          const w = Math.max(2.2, u * 0.45), back = s.lip.deck < 0.5;
          if (back) { const x = s.lip.at(q.s, s.lip.deck + 0.05); p.x = x.x; p.z = x.z; p.y = s.lip.H + 0.05; f = { x: q.ox, y: 0, z: q.oz }; n = { x: 0, y: 1, z: 0 }; const vs = (vel().x * q.ax + vel().z * q.az) * 0.6; tagNow = s.tag; fly(q.ox * 1.5 + q.ax * vs, Math.max(2.5, wy), q.oz * 1.5 + q.az * vs); return; }
          const x = s.lip.at(q.s, 0.12); p.x = x.x; p.z = x.z; p.y = s.lip.H; f = unit({ x: q.ox, y: 0, z: q.oz }); n = { x: 0, y: 1, z: 0 }; u = w; return;
        }
        if (wy > 1.3) { p.y = s.lip.H; flyVert(s.lip, wy); return; }
        const x = s.lip.at(q.s, -0.11); // it does not reach: it stays by the lip and falls
        p.x = x.x; p.z = x.z; p.y = park.ground(p.x, p.z).y; u *= 0.9;
        if (wy > 0) u = Math.max(0, u - 9 * h * 4);
        return;
      }
    }
    if (!park.inside(nx, nz, -0.3)) { // the edge: you slide along it, or you come back if you go straight at it
      const side = !park.inside(nx, p.z, -0.3), g = { x: side ? 0 : f.x, y: 0, z: side ? f.z : 0 }, k = len(g);
      if (k > 0.5) { f = unit(g); u *= 1 - (1 - k) * 0.6; } else { f = { x: side ? -f.x : f.x, y: f.y, z: side ? f.z : -f.z }; u *= 0.45; }
      on('bump', { speed: u }); return;
    }
    const t = park.ground(nx, nz), rise = t.y - (p.y + wy * h);
    const steep = Math.hypot(t.gx, t.gz) * u * h * 1.6;
    if (rise > 0.26 + steep) { if (u > power.crash) return bail('wall'); u *= 0.25; f = { x: -f.x, y: -f.y, z: -f.z }; stance = -stance; return; }
    // from a deck to the ramp below: it drops in
    if (t.lip && !curved && rise < -0.02 && t.lip.of(nx, nz).d > -0.5 && u < 7) {
      const q = t.lip.of(nx, nz), x = t.lip.at(q.s, -0.14);
      p.x = x.x; p.z = x.z; const b = park.ground(p.x, p.z); p.y = b.y; n = normalOf(b);
      f = flatten({ x: -q.ox * 0.1, y: -1, z: -q.oz * 0.1 }, n) || f; u = Math.max(2.6, u); return;
    }
    const m = normalOf(t), away = f.x * u * m.x + wy * m.y + f.z * u * m.z;
    p.x = nx; p.z = nz;
    if (rise < -0.06 || (away > 1.1 && t.y < p.y + wy * h)) { p.y += wy * h; const w = vel(); fly(w.x, w.y, w.z); return; }
    p.y = t.y;
  }
  function air(c, h) {
    flew += h;
    const oy = p.y, ox = p.x, oz = p.z;
    v.y -= (vert ? G_VERT : G) * h;
    if (vert) {
      vert.s += vert.vs * h;
      if (!vert.lip.holds(vert.s)) { const q = vert.lip.of(p.x, p.z); v.x = q.ax * vert.vs; v.z = q.az * vert.vs; vert = null; } else {
        const x = vert.lip.at(vert.s, -HANG), q = vert.lip.of(x.x, x.z);
        p.x = x.x; p.z = x.z; v.x = q.ax * vert.vs; v.z = q.az * vert.vs;
        if (c.over && v.y < 2.5 && p.y > vert.lip.H + 0.25) { const back = vert.lip.deck < 0.5; v.x += q.ox * (back ? 2.6 : 1.8); v.z += q.oz * (back ? 2.6 : 1.8); vert = null; } // to the other side
      }
    }
    if (!vert) { p.x += v.x * h; p.z += v.z * h; }
    p.y += v.y * h;
    // turning
    const auto = trick?.spin ? (trick.spin * Math.PI) / 180 / trick.dur * (trick.way || 1) : null;
    const want = auto != null ? auto : (c.turn || 0) * SPIN;
    spinV += (want - spinV) * Math.min(1, h * (auto != null ? 40 : c.turn ? 11 : 7));
    turnAround(f, n, -spinV * h); spin += spinV * h;
    // the feet look for the ground they are going to touch
    let m = { x: 0, y: 1, z: 0 };
    if (vert) { const q = vert.lip.of(p.x, p.z); m = unit({ x: -q.ox, y: 0.14, z: -q.oz }); } else {
      const t = 0.16, s = park.ground(p.x + v.x * t, p.z + v.z * t);
      if (v.y < 1 && p.y + v.y * t - s.y < 0.6) m = normalOf(s);
    }
    const k = Math.min(1, h * (vert ? 14 : 9));
    n = unit({ x: n.x + (m.x - n.x) * k, y: n.y + (m.y - n.y) * k, z: n.z + (m.z - n.z) * k });
    f = flatten(f, n) || f;
    if (trick) {
      trick.t += h;
      if (trick.t >= trick.dur) {
        // a turn with a number ends exactly there, however high you are
        if (trick.spin) { const more = trick.from + ((trick.spin * Math.PI) / 180) * trick.way - spin; turnAround(f, n, -more); spin += more; spinV = 0; }
        trick = null;
      }
    }
    if (grabbing) { grabbing.t += h; if (grabbing.t > 0.24) score.more(grabbing.item, 320 * h); if (!c.grab && grabbing.t > 0.24) grabbing = null; }
    if (c.grind && !trick && !grabbing && v.y < 2.2 && flew > 0.08) {
      const hit = park.railNear(p.x, p.y, p.z, vert ? 0.5 : 0.95, 0.45, 0.6);
      if (hit && !(hit.rail === leftRail && time - leftAt < 0.45) && !(hit.rail.lip && !vert && hit.rail.lip.H > p.y + 0.3)) return toRail(hit, c);
    }
    if (!park.inside(p.x, p.z, -0.25)) { p.x = ox; p.z = oz; v.x *= -0.3; v.z *= -0.3; }
    const s = park.ground(p.x, p.z);
    if (p.y > s.y) return;
    const step = Math.hypot(p.x - ox, p.z - oz), was = park.ground(ox, oz).y;
    if (s.y - oy > 0.3 + Math.hypot(s.gx, s.gz) * step * 1.6 && was <= oy + 0.01) { // against the side of something
      p.x = ox; p.z = oz;
      if (Math.hypot(v.x, v.z) > power.crash * 0.8) { bail('wall'); return; }
      v.x *= -0.4; v.z *= -0.4; return;
    }
    land(s);
  }
  function rail(c, h) {
    const g = grind, a = park.along(g.rail, g.s);
    g.d = { x: a.dx * g.dir, y: a.dy * g.dir, z: a.dz * g.dir };
    g.u = Math.max(0, Math.min(FAST, g.u - G * g.d.y * h - (0.35 + g.u * 0.03) * h));
    score.more(g.item, 230 * h);
    g.s += g.u * g.dir * h;
    if (g.rail.closed) g.s = ((g.s % g.rail.len) + g.rail.len) % g.rail.len;
    const b = park.along(g.rail, Math.max(0, Math.min(g.rail.len, g.s)));
    Object.assign(p, { x: b.x, y: b.y, z: b.z });
    // the board, along the line or across it
    n = unit({ x: -g.d.y * g.d.x, y: 1 - g.d.y * g.d.y, z: -g.d.y * g.d.z });
    f = g.across ? unit({ x: -g.d.z * g.side, y: 0, z: g.d.x * g.side }) : { ...g.d };
    if (balance(g, c.turn || 0, h, 0.9)) return bail('balance');
    if (g.s < 0 || g.s > g.rail.len || g.u < 1.6) leaveRail(g.u < 1.6 ? 0.2 : 0.9);
  }
  function lying(h) {
    down += h;
    v.y -= G * h;
    const s = Math.exp(-(p.y <= park.ground(p.x, p.z).y + 0.05 ? 2.6 : 0.2) * h);
    v.x *= s; v.z *= s;
    const nx = p.x + v.x * h, nz = p.z + v.z * h, t = park.ground(nx, nz);
    if (!park.inside(nx, nz, -0.4) || t.y - p.y > 0.4 + Math.hypot(t.gx, t.gz) * 0.1) { v.x *= -0.3; v.z *= -0.3; } else { p.x = nx; p.z = nz; }
    p.y += v.y * h;
    const y = park.ground(p.x, p.z);
    if (p.y < y.y) { p.y = y.y; v.y = 0; if (y.lip || y.gx || y.gz) { v.x -= Math.max(-3, Math.min(3, y.gx)) * 9 * h; v.z -= Math.max(-3, Math.min(3, y.gz)) * 9 * h; } }
    n = unit({ x: n.x * 0.98, y: n.y + 0.03, z: n.z * 0.98 });
    if (down < BAIL) return;
    // back on the board, on the flat
    const q = park.ground(p.x, p.z);
    if (q.lip) { const w = q.lip.of(p.x, p.z), x = q.lip.at(w.s, -q.lip.L - 0.6); p.x = x.x; p.z = x.z; }
    p.y = park.ground(p.x, p.z).y;
    const flat = Math.hypot(f.x, f.z) || 1;
    f = { x: f.x / flat, y: 0, z: f.z / flat }; if (Math.hypot(f.x, f.z) < 0.5) f = { x: 0, y: 0, z: 1 };
    n = { x: 0, y: 1, z: 0 }; u = 0; mode = 'ground'; on('up', {});
  }

  return {
    p, score, place, bail,
    get v() { return vel(); }, get f() { return f; }, get n() { return n; }, get mode() { return mode; }, get speed() { return mode === 'ground' ? u : len(vel()); },
    get stance() { return stance; }, get crouch() { return held ? 0.35 + 0.65 * Math.min(1, crouch) : 0; }, get trick() { return trick; }, get grab() { return grabbing; }, get grind() { return grind; }, get manual() { return manual; },
    get vert() { return vert; }, get spin() { return spin; }, get down() { return down; }, get tag() { return tagNow; }, get flew() { return flew; },
    // c: { turn -1..1, push, brake, jump (held), grab (held), grind (held), over (held), dir, lean -1..1 }
    step(dt, c = {}) {
      last = c;
      if (mode !== 'bail') {
        if (c.jump) { held = mode !== 'air'; crouch = held ? Math.min(1, crouch + dt * 2.2) : 0; } else if (held) pop();
      }
      left = Math.min(0.1, left + dt);
      while (left >= H) {
        left -= H; time += H;
        if (mode === 'ground') {
          ground(c, H);
          if (mode === 'ground') {
            if (manual) {
              score.more(manual.item, 130 * H);
              if (balance(manual, c.lean || 0, H, 1.1)) bail('balance'); else if (u < 1.2) { manual = null; link = 0.05; }
            } else if (wantManual && time - wantAt < 0.45 && u > 1.5) startManual(wantManual);
            else if (link > 0) { link -= H; if (link <= 0) { link = 0; score.bank(); } }
          }
        } else if (mode === 'air') air(c, H); else if (mode === 'grind') rail(c, H); else lying(H);
      }
      score.tick(dt);
    },
    // a trick key, with its arrow. Returns what it does, or null
    flip(dir = '') {
      if (mode !== 'air' || trick || grabbing) return null;
      const t = FLIPS[dir] || FLIPS[''];
      trick = { ...t, t: 0, item: score.add(t.id, t.pts) }; jump.push(trick.item); on('flip', t);
      return t;
    },
    hold(dir = '') {
      if (mode !== 'air' || trick || grabbing) return null;
      const t = GRABS[dir] || GRABS[''];
      grabbing = { ...t, t: 0, item: score.add(t.id, t.pts) }; jump.push(grabbing.item); on('grab', t);
      return t;
    },
    special(dir = '') {
      if (mode !== 'air' || !score.hot) return null;
      const just = trick?.kind === 'flip' && trick.t < LATE ? trick.item : grabbing && grabbing.t < LATE ? grabbing.item : null;
      if ((trick || grabbing) && !just) return null;
      if (just) { score.undo(just); jump = jump.filter((x) => x !== just); trick = null; grabbing = null; } // the first of the two keys had begun something else
      const t = special_(dir);
      trick = { ...t, t: 0, way: last.turn < 0 ? -1 : 1, from: spin }; jump.push(score.add(t.id, t.pts)); on('special', t);
      return t;
    },
    // pressed a moment before landing or just after it
    wantManual(way) { if (mode === 'bail' || manual) return; wantManual = way; wantAt = time; },
    revert() {
      if (mode !== 'ground' || landedVert < 0 || time - landedVert > 0.45 || manual) return false;
      landedVert = -1; f = { x: -f.x, y: -f.y, z: -f.z }; stance = -stance; f = { x: -f.x, y: -f.y, z: -f.z };
      score.add('revert', OTHERS.revert); link = 0.55; on('revert', {});
      return true;
    },
    // the run is over: what is open counts
    finish() { if (mode === 'ground') score.bank(); },
  };
  function startManual(way) {
    wantManual = null; link = 0;
    const id = way > 0 ? 'manual' : 'noseManual';
    manual = { way, id, item: score.add(id, OTHERS[id]), bal: (r() - 0.5) * 0.2, balV: 0, t: 0 };
    on('manual', { id });
  }
}
