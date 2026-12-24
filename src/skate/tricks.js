// The tricks: how much each one is worth, how long it takes and how the board turns. The points of a combo, like in the arcade
// games: everything you link adds up, and it is multiplied by how many tricks there are. If you fall, it is lost.
// dir: the arrow pressed with the trick ('' none, U D L R and their diagonals)
const flip = (id, pts, dur, roll = 0, yaw = 0, pitch = 0) => ({ id, kind: 'flip', pts, dur, roll, yaw, pitch });
export const FLIPS = {
  '': flip('kickflip', 100, 0.42, 1), L: flip('kickflip', 100, 0.42, 1), R: flip('heelflip', 100, 0.42, -1),
  D: flip('shove', 100, 0.38, 0, 0.5), U: flip('impossible', 150, 0.5, 0, 0, 1),
  UL: flip('varialKick', 300, 0.52, 1, 0.5), UR: flip('varialHeel', 300, 0.52, -1, -0.5), DL: flip('tre', 500, 0.62, 1, 1), DR: flip('hardflip', 350, 0.52, 1, -0.5, 0.5),
};
const grab = (id, pts) => ({ id, kind: 'grab', pts, dur: 0.24 });
export const GRABS = {
  '': grab('indy', 100), R: grab('indy', 100), L: grab('melon', 100), U: grab('nosegrab', 120), D: grab('tailgrab', 120),
  UL: grab('japan', 200), UR: grab('method', 200), DL: grab('stalefish', 180), DR: grab('benihana', 220),
};
const special = (id, pts, dur, more) => ({ id, kind: 'special', pts, dur, roll: 0, yaw: 0, pitch: 0, spin: 0, ...more });
export const SPECIALS = {
  U: special('nine', 5000, 1.15, { spin: 900 }), L: special('push', 4000, 0.85, { roll: 2, yaw: 1 }),
  R: special('merge', 4000, 0.85, { roll: -2, pitch: 1 }), D: special('christ', 4500, 0.95, {}),
};
SPECIALS[''] = SPECIALS.L;
export const special_ = (dir) => SPECIALS[dir] || SPECIALS[dir.at(-1)] || SPECIALS.L;
export const GRINDS = { fifty: 100, nose: 150, fiveO: 150, board: 200, lip: 250, smith: 250, feeble: 250, tail: 200 };
export const OTHERS = { ollie: 75, revert: 100, manual: 100, noseManual: 100 };
const STALE = [1, 0.75, 0.5, 0.25, 0.1];

export function createScore(on = () => {}) {
  let items = [], used = new Map(), total = 0, best = 0, meter = 0, hot = false;
  const sum = () => items.reduce((n, x) => n + x.pts, 0);
  const s = {
    get items() { return items; }, get total() { return total; }, get best() { return best; }, get meter() { return meter; }, get hot() { return hot; },
    get base() { return Math.round(sum()); }, get times() { return items.length; }, get open() { return items.length > 0; },
    // k: how much more it is worth (the turn). Returns the entry, so that a grind or a grab goes on adding
    add(id, pts, { k = 1, spin = 0, gap = false } = {}) {
      const n = gap ? 0 : used.get(id) || 0;
      if (!gap) used.set(id, n + 1);
      const x = { id, spin, gap, fade: STALE[Math.min(n, STALE.length - 1)], pts: 0 };
      x.pts = pts * k * x.fade;
      items.push(x);
      on('trick', x);
      return x;
    },
    undo(x) { if (!items.includes(x)) return; items = items.filter((y) => y !== x); used.set(x.id, used.get(x.id) - 1); },
    more(x, pts) { x.pts += pts * x.fade; },
    bank() {
      if (!items.length) return 0;
      const got = Math.round(sum()) * items.length, list = items;
      items = []; total += got; best = Math.max(best, got);
      meter = Math.min(1, meter + got / 9000);
      if (meter >= 1 && !hot) { hot = true; on('hot', {}); }
      on('bank', { pts: got, items: list });
      return got;
    },
    lose() { const lost = Math.round(sum()) * items.length; items = []; meter = 0; hot = false; on('lost', { pts: lost }); },
    tick(dt) { if (items.length) return; meter = Math.max(0, meter - dt * (hot ? 0.035 : 0.015)); if (hot && meter < 0.3) hot = false; },
    reset() { items = []; used = new Map(); total = 0; best = 0; meter = 0; hot = false; },
  };
  return s;
}
