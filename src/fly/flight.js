// How what you fly moves: a helicopter, a ship, a tiltrotor or a dragon. Arcade: let go of the keys and it hovers.
// Pure numbers (test/fly.test.mjs): play/flight.js feeds it with the keys and craft.js draws it.
// Speeds in m/s. lean: how much it tips forwards · bank: how much it tips in the turns · nose: how much it looks where it climbs.
export const SPECS = {
  urban: { kind: 'heli', top: 38, back: 15, side: 17, climb: 14, acc: 1.5, turn: 1.75, lean: 0.4, bank: 0.42, nose: 0, r: 1.9, h: 3, hp: 280 },
  space: { kind: 'ship', top: 52, back: 14, side: 20, climb: 17, acc: 1.7, turn: 1.9, lean: 0.06, bank: 0.75, nose: 0.5, r: 2.1, h: 2.2, hp: 260 },
  medieval: { kind: 'dragon', top: 42, back: 9, side: 11, climb: 13, acc: 1.35, turn: 1.9, lean: 0.1, bank: 0.7, nose: 0.55, r: 1.9, h: 3.4, hp: 340 },
  mars: { kind: 'tilt', top: 40, back: 18, side: 20, climb: 15, acc: 1.9, turn: 2, lean: 0.28, bank: 0.4, nose: 0.1, r: 2.1, h: 2.4, hp: 280 },
};
export const specOf = (style) => SPECS[style] || SPECS.urban;

export const CEILING = 95; // metres
const OUT = 55; // how far past the edge of the city you get before you are turned back
const STEP = 0.6; // what is this much higher than your feet still counts as ground
const ease = (dt, k) => 1 - Math.exp(-k * dt);

// ground(x, z): height of the street · boxes: [{ minX, maxX, minZ, maxZ, h, base }] (base: you fit under it) · limit: half sides of the city { x, z }
// rounds: [{ x, z, r, h }], what is in the middle of the parks: you do not land on it, you slide off to one side
export function createFlight(spec, { ground, boxes = [], rounds = [], limit = { x: 1e6, z: 1e6 } }) {
  const f = {
    p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, spin: 0,
    power: 0, // 0-1: the engine (or the wings) getting going
    landed: true, onRoof: false, over: null, floor: 0, hit: 0, // hit: how hard it has run into a wall in this step
    get speed() { return Math.hypot(f.v.x, f.v.z); },
    get height() { return f.p.y - f.floor; },
    place(x, y, z, yaw) { Object.assign(f.p, { x, y, z }); Object.assign(f.v, { x: 0, y: 0, z: 0 }); Object.assign(f, { yaw, pitch: 0, roll: 0, spin: 0, power: 0, landed: true, hit: 0 }); under(); },
  };

  // what is right under you: the street or the highest roof you are above
  function under() {
    const { x, y, z } = f.p, pad = spec.r * 0.55;
    f.floor = ground(x, z); f.onRoof = false; f.over = null;
    for (const b of boxes) if (b.h > f.floor && b.h <= y + STEP && x > b.minX - pad && x < b.maxX + pad && z > b.minZ - pad && z < b.maxZ + pad) { f.floor = b.h; f.onRoof = true; }
    for (const c of rounds) if (c.h > f.floor && c.h <= y + STEP && Math.hypot(x - c.x, z - c.z) < c.r + pad) { f.floor = c.h; f.onRoof = true; f.over = c; }
  }
  // what is higher than your feet stops you: you slide along it
  function bounce(nx, nz, into) { f.v.x -= nx * into * 1.35; f.v.z -= nz * into * 1.35; f.hit = Math.max(f.hit, -into); }
  function walls() {
    const p = f.p, v = f.v, R = spec.r;
    for (const b of boxes) {
      if (p.y + STEP >= b.h || (b.base && p.y + spec.h <= b.base) || p.x < b.minX - R || p.x > b.maxX + R || p.z < b.minZ - R || p.z > b.maxZ + R) continue;
      const cx = Math.max(b.minX, Math.min(p.x, b.maxX)), cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
      let nx = p.x - cx, nz = p.z - cz, d = Math.hypot(nx, nz);
      if (d >= R) continue;
      if (d > 1e-4) { nx /= d; nz /= d; p.x = cx + nx * R; p.z = cz + nz * R; } else { // inside: out through the nearest side
        const o = [[b.minX - R - p.x, 0], [b.maxX + R - p.x, 0], [0, b.minZ - R - p.z], [0, b.maxZ + R - p.z]].sort((a, c) => Math.abs(a[0] + a[1]) - Math.abs(c[0] + c[1]))[0];
        p.x += o[0]; p.z += o[1]; nx = Math.sign(o[0]); nz = Math.sign(o[1]);
      }
      const into = v.x * nx + v.z * nz;
      if (into < 0) bounce(nx, nz, into);
    }
    for (const c of rounds) {
      let nx = p.x - c.x, nz = p.z - c.z; const d = Math.hypot(nx, nz) || 1e-4;
      if (p.y + STEP >= c.h || d >= c.r + R) continue;
      nx /= d; nz /= d; p.x = c.x + nx * (c.r + R); p.z = c.z + nz * (c.r + R);
      const into = v.x * nx + v.z * nz;
      if (into < 0) bounce(nx, nz, into);
    }
  }

  function part(dt, { fwd, side, turn, up, turbo, dead }) {
    const { p, v } = f, s = Math.sin(f.yaw), c = Math.cos(f.yaw);
    const wants = up > 0 || (f.landed && (fwd || side));
    f.power += ((dead ? 0 : f.landed && !wants ? 0.25 : 1) - f.power) * ease(dt, wants ? 3 : 1.6);
    if (f.landed && !dead) {
      if (!wants || f.power < 0.72) { v.x *= Math.exp(-8 * dt); v.z *= Math.exp(-8 * dt); v.y = 0; f.pitch += -f.pitch * ease(dt, 6); f.roll += -f.roll * ease(dt, 6); f.spin = 0; return; }
      up = Math.max(up, 0.55); // moving also takes off
      f.landed = false;
    }
    // along and across, each one on its own: that is why it does not skid like a car on ice
    let along = v.x * s + v.z * c, across = -v.x * c + v.z * s; // across > 0: to the right
    const top = spec.top * (turbo ? 1.4 : 1), low = Math.min(1, 0.45 + Math.max(0, f.height) / 9); // near the ground, calmer
    if (dead) { fwd = side = 0; turn = 2.6; } else {
      along += ((fwd > 0 ? top * low : fwd < 0 ? -spec.back * low : 0) - along) * ease(dt, fwd ? spec.acc * (turbo ? 1.35 : 1) : 1.1);
      across += (side * spec.side * low - across) * ease(dt, side ? 2 : 2.4);
    }
    f.spin += (turn * spec.turn / (1 + Math.abs(along) / 90) - f.spin) * ease(dt, 6);
    f.yaw -= f.spin * dt;
    const s2 = Math.sin(f.yaw), c2 = Math.cos(f.yaw);
    v.x = s2 * along - c2 * across; v.z = c2 * along + s2 * across;
    if (dead) v.y -= 14 * dt; else {
      // the last metres down, slowly: you land, you do not crash
      let rise = up > 0 ? up * spec.climb : up < 0 ? Math.max(up * spec.climb * 1.15, -1.4 - Math.max(0, f.height) * 1.3) : 0;
      if (p.y > CEILING) rise = Math.min(rise, CEILING - p.y);
      v.y += (rise - v.y) * ease(dt, rise < 0 && v.y < rise ? 9 : 3.4);
    }
    // past the edge of the city something pushes you back, more and more
    for (const [a, L] of [['x', limit.x], ['z', limit.z]]) {
      const over = Math.abs(p[a]) - L, out = Math.sign(p[a]);
      if (over > 0) { v[a] -= out * over * 1.4 * dt; if (!dead && p.y < 9) v.y = Math.max(v.y, 4); }
    }
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
    p.x = Math.max(-limit.x - OUT, Math.min(limit.x + OUT, p.x)); p.z = Math.max(-limit.z - OUT, Math.min(limit.z + OUT, p.z));
    walls(); under();
    if (p.y <= f.floor) { p.y = f.floor; if (v.y < 0) v.y = 0;
      if (f.over && !dead) { const c = f.over, d = Math.hypot(p.x - c.x, p.z - c.z), a = d > 0.05 ? Math.atan2(p.x - c.x, p.z - c.z) : f.yaw; p.x += Math.sin(a) * 6 * dt; p.z += Math.cos(a) * 6 * dt; } else if (up < 0 || dead) f.landed = true;
    }
    // how it holds itself
    const go = along / spec.top, slow = ease(dt, 4);
    f.pitch += (fwd * spec.lean * 0.55 + go * spec.lean * 0.6 - (v.y / spec.climb) * spec.nose * Math.min(1, 0.25 + Math.abs(go)) - f.pitch) * slow;
    f.roll += (f.spin / spec.turn * spec.bank * Math.min(1, 0.25 + Math.abs(go)) + side * spec.bank * 0.5 - f.roll) * slow;
  }

  // keys: fwd, side, turn and up from -1 to 1 (right and up are positive) · dead: nobody holds it any more, it falls
  f.step = (dt, keys = {}) => {
    const k = { fwd: 0, side: 0, turn: 0, up: 0, turbo: false, dead: false, ...keys }, n = Math.max(1, Math.ceil(dt / 0.02));
    f.hit = 0;
    for (let i = 0; i < n; i++) part(dt / n, k);
    return f;
  };
  return f;
}
