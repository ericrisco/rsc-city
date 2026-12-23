// What you can carry on foot, and its ammunition: magazines, reserve, rate of fire and spread. No graphics (test/play.test.mjs).
import { say } from '../i18n.js';

// dmg: a person has 100 · head: multiplier · spread in radians: standing still, and what each shot adds
export const ARMS = [
  { id: 'hands', key: 1, name: say('Fists') },
  { id: 'katana', key: 2, name: 'Katana' },
  { id: 'pistol', key: 3, name: say('Pistol'), mag: 12, reserve: Infinity, max: Infinity, every: 0.17, reload: 1.1, dmg: 40, spread: 0.004, bloom: 0.012, range: 120, heat: 3 },
  { id: 'ak', key: 4, name: 'AK-47', mag: 30, reserve: 150, max: 300, every: 0.1, reload: 1.9, dmg: 34, spread: 0.006, bloom: 0.009, range: 170, heat: 0.8, auto: true, long: true },
  { id: 'bazooka', key: 5, name: 'Bazooka', mag: 1, reserve: 8, max: 15, every: 0.4, reload: 1.5, range: 220, heat: 12, long: true, rocket: true },
];
export const armOf = (id) => ARMS.find((a) => a.id === id);
const MAX_BLOOM = 0.055;

export function createAmmo() {
  const stock = {};
  let now = ARMS[0], wait = 0, loading = 0, bloom = 0, pressed = false;

  function refill() { for (const a of ARMS) if (a.mag) stock[a.id] = { mag: a.mag, reserve: a.reserve }; loading = 0; }
  refill();

  function select(id) {
    const a = armOf(id);
    if (!a || a === now) return false;
    now = a; loading = 0; bloom = 0; wait = 0.18; // the time it takes to raise it
    return true;
  }
  function next(d = 1) { return select(ARMS[(ARMS.indexOf(now) + d + ARMS.length) % ARMS.length].id); }
  function reload() {
    const s = stock[now.id];
    if (!s || loading > 0 || s.mag >= now.mag || s.reserve <= 0) return false;
    loading = now.reload;
    return true;
  }
  // called every frame with the trigger: returns 'shot', 'empty', 'reload' (it starts by itself), 'loaded' or null
  function step(dt, trigger) {
    const s = stock[now.id];
    const fresh = trigger && !pressed;
    pressed = trigger;
    wait = Math.max(0, wait - dt);
    bloom = Math.max(0, bloom - dt * 0.11);
    if (!s) return null;
    if (loading > 0) {
      loading -= dt;
      if (loading > 0) return null;
      loading = 0;
      const n = Math.min(now.mag - s.mag, s.reserve);
      s.mag += n; s.reserve -= n;
      return 'loaded';
    }
    if (!trigger || wait > 0 || (!now.auto && !fresh)) return null;
    if (s.mag <= 0) return reload() ? 'reload' : fresh ? 'empty' : null;
    s.mag--; wait = now.every;
    bloom = Math.min(MAX_BLOOM, bloom + (now.bloom || 0));
    return 'shot';
  }
  // ammunition you pick up; returns how much fitted
  function add(id, n) {
    const a = armOf(id), s = stock[id];
    if (!s || !Number.isFinite(a.max)) return 0;
    const fits = Math.max(0, Math.min(n, a.max - s.reserve));
    s.reserve += fits;
    return fits;
  }
  return {
    select, next, reload, step, add, refill,
    get now() { return now; },
    get stock() { return stock[now.id] || null; },
    get loading() { return loading > 0 ? 1 - loading / now.reload : 0; }, // 0-1 while it reloads
    get spread() { return (now.spread || 0) + bloom; },
  };
}
