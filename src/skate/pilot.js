// An agent skating while it rests: it chooses what to press, and the board obeys the same physics as yours. It goes back and
// forth between two ramps, tries a trick when it feels like it and, now and then, it falls.
const LANES = [
  { z: -9.4, from: -17, to: 18, in: [[16.4, -2.6], [15, -9]] }, // all along the park, from the big wall to the other side
  { z: -8.3, from: -17, to: 18, in: [[16.4, -2.6], [15.2, -8]] },
  { z: 6.2, from: -17, to: -12, in: [[16.4, -2.6], [15, -9.2], [-13.6, -9], [-14.6, -2], [-14.6, 5]] }, // between the big wall and the spine
];
export const PLACES = LANES.length;
export const ENTRY = { x: 17.1, z: 0.1, yaw: Math.PI * 0.93 };
const FLIP = ['L', 'R', 'D', 'UL', 'DL'], GRAB = ['L', 'R', 'U', 'D', 'UR', 'DL'];

export function createPilot(ride, lane = 0, r = Math.random) {
  const L = LANES[lane % PLACES], way = L.in.map(([x, z]) => ({ x, z }));
  let side = -1, plan = null, wasAir = false, think = 0, trickAt = 0, load = false;
  const pick = (a) => a[Math.floor(r() * a.length)];
  return {
    get arrived() { return !way.length; },
    step(dt) {
      const p = ride.p, c = { push: true, turn: 0 };
      if (ride.mode === 'air') {
        if (!wasAir) { // it has just taken off: what will it do up there?
          wasAir = true; load = false;
          const time = ride.vert ? (2 * ride.v.y) / 14.5 : 0.6, x = r();
          plan = x < 0.38 ? { grab: pick(GRAB), until: time * 0.72 } : x < 0.62 ? { flip: pick(FLIP) } : { };
          if (ride.vert && time > 0.75 && r() < 0.5) plan.turn = { way: r() < 0.5 ? -1 : 1, for: Math.min(time * 0.8, (time > 1.25 ? 2 : 1) * 0.47) };
          if (r() < 0.06) plan.until = 9; // it holds on for too long
          trickAt = 0.09 + r() * 0.07;
        }
        if (ride.flew > trickAt) { trickAt = 99; if (plan.flip && (ride.vert || ride.flew < 0.2)) ride.flip(plan.flip); else if (plan.grab) ride.hold(plan.grab); }
        c.grab = !!plan.grab && ride.flew < plan.until;
        if (plan.turn && ride.flew < plan.turn.for) c.turn = plan.turn.way;
        return c;
      }
      wasAir = false;
      if (ride.mode !== 'ground') return c;
      // towards the next point: first the way in, then the other end of its lane
      const go = way[0] || { x: side < 0 ? L.from - 3 : L.to + 3, z: L.z };
      if (way.length && Math.hypot(go.x - p.x, go.z - p.z) < 2.2) way.shift();
      const f = ride.f, flat = Math.hypot(f.x, f.z), s = ride.tag;
      if (!way.length && (s === 'wall' || s === 'east' || s === 'spineW') && Math.abs(f.y) > 0.05) { // on a ramp: straight, and the jump at the lip
        side = p.x < (L.from + L.to) / 2 ? 1 : -1;
        if (f.y > 0) { load ||= r() < 0.03 || ride.crouch > 0; c.jump = load && !(f.y > 0.9); }
        return c;
      }
      const a = Math.atan2(go.x - p.x, go.z - p.z), b = Math.atan2(f.x, f.z), d = Math.atan2(Math.sin(a - b), Math.cos(a - b));
      if (flat > 0.7) c.turn = Math.max(-1, Math.min(1, -d * 2.2));
      if (Math.abs(d) > 1.2 && ride.speed > 4.5) c.brake = true;
      // on the flat, now and then, a jump with a flip
      think -= dt;
      if (think <= 0) { think = 1.4 + r() * 3; if (!way.length && Math.abs(d) < 0.2 && ride.speed > 5 && L.to - L.from > 20 && Math.abs(p.x) < 9) load = 0.35; }
      if (typeof load === 'number') { load -= dt; c.jump = load > 0; if (load <= 0) load = false; }
      // close to the ramp it crouches
      if (!load && !way.length && Math.abs(p.x - go.x) < 6.5 && ride.speed > 6 && (Math.floor(p.z * 10) & 1 || r() < 0.02)) load = true;
      if (load === true) c.jump = true;
      return c;
    },
  };
}
