// The two ways of playing a match, with no screen: what each one allows and its numbers. game.js plays by them.
//   arcade: jumps over the rim from far away, turbo, shoves, and whoever scores three in a row catches fire
//   pro: four quarters with a clock, 24 seconds to shoot, dribble moves, tired legs and layups
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const MODES = {
  arcade: { win: 21, run: 5.2, sprint: 7.9, drain: 0.26, rest: 0.2, window: 1.25, leap: 6.6, superLeap: 9.2, pace: 1.24 },
  pro: { quarters: 4, quarter: 60, extra: 45, shot: 24, run: 4.3, sprint: 6.6, drain: 0.13, rest: 0.09, window: 0.9, leap: 6.1, superLeap: 6.1, pace: 1.02 },
};
export const HOT = 3; // baskets in a row, with none of the other team in between, to catch fire
export const BURNS = 4; // and the ones you score on fire before it goes out by itself
export const SLAM = 0.78; // the moment of a big dunk in which the ball goes in (0-1)
export const RIM_HANG = 1.55; // how high your feet are then

// how far from the rim you can take off
export const leapFrom = (mode, fire) => (mode === 'arcade' ? (fire ? 12 : 8.5) : 3.3);
// a big dunk from `d` metres: how long, how high the feet get, and what the body does on the way
const STYLES = ['flip', 'spin', 'windmill', 'tomahawk', 'double'];
export function bigDunk(d, r, fire) {
  const far = clamp((d - 2) / 8, 0, 1), list = far > 0.45 ? STYLES : STYLES.slice(1, 4);
  return { dur: 0.95 + far * 0.55, top: 2.3 + far * 2.3 + (fire ? 0.7 : 0), style: list[Math.floor(r() * list.length)] };
}
// where the body is at `e` (0-1): height of the feet, turns forward and sideways, and how far it has gone
export function inTheAir({ top, style }, e) {
  const u = Math.min(1, e / SLAM), k = clamp((u - 0.12) / 0.72, 0, 1), turn = k * k * (3 - 2 * k) * Math.PI * 2;
  return {
    go: u, jump: RIM_HANG * u + 4 * (top - RIM_HANG / 2) * u * (1 - u),
    flip: style === 'flip' ? turn : style === 'double' ? turn * 2 : 0, twist: style === 'spin' ? turn : 0,
    // where the ball goes round the shoulders: 0 over the head, half a turn down by the legs
    arm: style === 'windmill' ? (1 - k) * Math.PI * 2 : style === 'tomahawk' ? -1.1 * Math.sin(Math.min(1, u / 0.85) * Math.PI) : 0,
  };
}

// the dribble moves of the pro game, by where you push compared with the rim (both are unit vectors, or { x: 0, z: 0 })
export const MOVES = {
  hesitation: { dur: 0.36, dist: 0, cost: 0.06, fool: 0.4 },
  crossover: { dur: 0.3, dist: 1.7, cost: 0.12, fool: 0.5 },
  spin: { dur: 0.46, dist: 2.3, cost: 0.18, fool: 0.55 },
  stepback: { dur: 0.34, dist: 1.8, cost: 0.16, fool: 0.45 },
};
export function moveFor(push, rim) {
  if (!push.x && !push.z) return 'hesitation';
  const along = push.x * rim.x + push.z * rim.z;
  return along > 0.6 ? 'spin' : along < -0.5 ? 'stepback' : 'crossover';
}

// what the panel says after a shot: when you let go, how alone you were, and from how far
export function readShot({ m, d, c, perfect }, good) {
  const off = m - good;
  return { timing: perfect ? 'perfect' : Math.abs(off) < 0.16 ? (off < 0 ? 'bit-early' : 'bit-late') : off < 0 ? 'early' : 'late', cover: Math.round(c * 100), open: c < 0.15, metres: Math.round(d * 10) / 10 };
}
export const clockText = (s) => (s >= 10 ? `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}` : (Math.max(0, Math.ceil(s * 10)) / 10).toFixed(1));
