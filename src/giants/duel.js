// The two giants: when they come, where they fight and what each one does. Only numbers (test/giants.test.mjs):
// play/giants.js puts them in the city, and brinehulk.js and overtime.js draw them.
export const CALM = 120; // seconds with the five stars until they come
export const NEAR = 25, FAR = 50; // how far apart they stand to hit each other, and at most

// counts the time with five stars: it waits if you lose one, and starts again when nobody is after you
export function createAlarm() {
  let t = 0;
  return { get t() { return t; }, reset() { t = 0; }, step(dt, stars) { if (!stars) t = 0; else if (stars >= 5) t += dt; return t >= CALM; } };
}

// Where: a crossing with nothing tall around, not on top of you and not far. boxes: [{ minX, maxX, minZ, maxZ, h }]
// Returns { x, z, yaw }: the giants stand on that line, one at each side
export function pickArena({ crossings, boxes, you, avoid, limit }) {
  let best = null, low = Infinity;
  const inside = (b, x0, x1, z0, z1) => b.minX < x1 && b.maxX > x0 && b.minZ < z1 && b.maxZ > z0;
  for (const [x, z] of crossings) for (const yaw of [0, Math.PI / 2]) {
    const L = FAR / 2 + 6, hx = yaw ? L : 9, hz = yaw ? 9 : L;
    if (Math.abs(x) + hx > limit.x || Math.abs(z) + hz > limit.z) continue;
    if (avoid && inside(avoid, x - hx, x + hx, z - hz, z + hz)) continue;
    let cost = 0;
    for (const b of boxes) if (b.h > 6 && inside(b, x - hx, x + hx, z - hz, z + hz)) cost += b.h;
    const d = Math.hypot(x - you.x, z - you.z);
    cost += Math.max(0, d - 85) * 0.9 + Math.max(0, 50 - d) * 2.5;
    if (cost < low) { low = cost; best = { x, z, yaw }; }
  }
  return best;
}

// what they can do. reach: up to what distance · from: from what distance · hit: when it lands · time: how long it takes · push: metres back
export const MOVES = {
  hulk: { pinch: { reach: 30, hit: 0.75, time: 1.5, dmg: 8, push: 5 }, ram: { reach: 32, hit: 0.95, time: 1.9, dmg: 11, push: 13 }, slam: { reach: 28, hit: 0.8, time: 1.7, dmg: 9, push: 3 }, spout: { from: 31, reach: 99, hit: 1.5, time: 3.2, dmg: 13, push: 8 } },
  crane: { scoop: { reach: 29, hit: 0.6, time: 1.3, dmg: 8, push: 5 }, stomp: { reach: 29, hit: 0.75, time: 1.6, dmg: 10, push: 12 }, wreck: { from: 30, reach: 99, hit: 1.25, time: 2.8, dmg: 12, push: 9 }, steam: { reach: 40, from: 26, hit: 1.2, time: 2.9, dmg: 13, push: 9 } },
};
const ARRIVE = { hulk: 4.5, crane: 3.6 }, FALL = 7, LEAVE = 5;

// on(what, data): 'land', 'start', 'hit', 'step', 'down', 'over'
export function createDuel({ r = Math.random, on = () => {} } = {}) {
  const mk = (id, side) => ({ id, side, at: (side * 40) / 2, hp: 100, does: 'arrive', t: 0, landed: false, hurt: 0, walk: 0, stun: 0 });
  const hulk = mk('hulk', -1), crane = mk('crane', 1), all = [hulk, crane], rival = (f) => (f === hulk ? crane : hulk);
  let phase = 'arrive', rest = 1.2, last = null, winner = null, t = 0;
  const gap = () => crane.at - hulk.at;
  const set = (f, does) => { f.does = does; f.t = 0; f.landed = false; };

  function choose() {
    // whoever did not hit last goes first, most of the times
    const f = last && r() < 0.72 ? rival(last) : all[r() < 0.5 ? 0 : 1], d = gap();
    const can = Object.entries(MOVES[f.id]).filter(([, m]) => d <= m.reach && d >= (m.from || 0)).map(([k]) => k);
    if (!can.length || (d > 32 && r() < 0.45)) { for (const g of all) if (g.does === 'idle') set(g, 'walk'); return; }
    last = f; set(f, can[Math.floor(r() * can.length) % can.length]); on('start', { who: f.id, move: f.does });
  }
  function hurt(f, n, push = 0, move = '') {
    if (phase !== 'fight') return;
    f.hp = Math.max(0, f.hp - n); f.hurt = 1; f.stun = push ? 0.8 : f.stun;
    // the one that is hit goes back; the other follows if there is no more room
    f.at += f.side * push; const over = gap() - FAR; if (over > 0) rival(f).at += f.side * over;
    const off = (hulk.at + crane.at) / 2; if (Math.abs(off) > 5) for (const g of all) g.at -= off - Math.sign(off) * 5;
    if (move) on('hit', { who: rival(f).id, on: f.id, move });
    if (f.hp > 0) return;
    phase = 'fall'; t = 0; winner = rival(f); set(f, 'down'); set(winner, 'idle'); on('down', { who: f.id, winner: winner.id });
  }
  function step(dt) {
    t += dt;
    for (const f of all) { f.t += dt; f.hurt = Math.max(0, f.hurt - dt * 2.2); f.stun = Math.max(0, f.stun - dt); }
    if (phase === 'arrive') {
      for (const f of all) if (!f.landed && f.t >= ARRIVE[f.id]) { f.landed = true; on('land', { who: f.id }); }
      if (all.every((f) => f.landed) && t > 5.6) { phase = 'fight'; t = 0; for (const f of all) set(f, 'idle'); rest = 1; on('fight', {}); }
      return;
    }
    if (phase === 'fall') { if (t > 1.6 && winner.does === 'idle') { set(winner, 'win'); on('win', { who: winner.id }); } if (t > FALL) { phase = 'leave'; t = 0; for (const f of all) set(f, f === winner ? 'leave' : 'gone'); on('leave', {}); } return; }
    if (phase === 'leave') { if (t > LEAVE) { phase = 'over'; on('over', { winner: winner.id }); } return; }
    if (phase !== 'fight') return;
    let busy = false;
    for (const f of all) {
      if (f.does === 'walk') {
        busy = true; const was = f.walk; f.at -= f.side * dt * 6.5; f.walk += dt * 1.15;
        if (Math.floor(f.walk) !== Math.floor(was)) on('step', { who: f.id });
        if (gap() <= NEAR || f.t > 3.4) { for (const g of all) if (g.does === 'walk') set(g, 'idle'); }
      } else if (f.does !== 'idle' && f.does !== 'down') {
        const m = MOVES[f.id][f.does]; busy = true;
        if (!f.landed && f.t >= m.hit) { f.landed = true; hurt(rival(f), m.dmg * (0.8 + r() * 0.5), m.push, f.does); if (phase !== 'fight') return; }
        if (f.t >= m.time) set(f, 'idle');
      }
    }
    if (busy) rest = 0.25 + r() * 0.7; else if ((rest -= dt) <= 0) choose();
  }
  return { step, hulk, crane, hurt: (id, n) => hurt(id === 'hulk' ? hulk : crane, n), get phase() { return phase; }, get winner() { return winner?.id || null; }, get gap() { return gap(); }, get t() { return t; } };
}
