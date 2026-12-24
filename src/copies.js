// The working copies of a project on the page: their colour, who is in each one and which desks they take.
import { hash } from './kit.js';

export const COLORS = ['#ffb020', '#22d3ee', '#f472b6', '#a3e635', '#a78bfa', '#fb7185', '#34d399', '#60a5fa'];
export const nameOf = (copy) => copy.branch || copy.name;

// [{ copy, color, agents }]: the main one first (copy: null), and then the others by name. Only one group if there are no copies
export function groupsOf(agents) {
  const by = new Map();
  for (const a of agents) { const k = a.copy?.id || ''; if (!by.has(k)) by.set(k, { copy: a.copy || null, color: '', agents: [] }); by.get(k).agents.push(a); }
  const list = [...by.values()].sort((a, b) => !!a.copy - !!b.copy || (a.copy && a.copy.id.localeCompare(b.copy.id)) || 0), used = new Set();
  for (const g of list) { // always the same colour for the same copy, unless a neighbour has it
    if (!g.copy) continue;
    let i = hash(g.copy.id) % COLORS.length;
    for (let k = 0; used.has(i) && k < COLORS.length; k++) i = (i + 1) % COLORS.length;
    used.add(i); g.color = COLORS[i];
  }
  return list;
}

// Who sits where, so that those of one copy are together. Desks go in pairs, one facing the other (0-1, 2-3…).
// was: Map agent → { desk, copy } of the time before: nobody moves unless they change copy. Returns the same kind of Map
export function seatPlan(total, agents, was = new Map()) {
  const plan = new Map(), desks = Array(total).fill(null); // desk → its copy ('' is the main one)
  const key = (a) => a.copy?.id || '';
  const sit = (a, d) => { plan.set(a.id, { desk: d, copy: key(a) }); desks[d] = key(a); };
  const news = [];
  for (const a of agents) { const w = was.get(a.id); if (w && w.copy === key(a) && w.desk >= 0 && w.desk < total && desks[w.desk] == null) sit(a, w.desk); else news.push(a); }
  const pair = (d) => d >> 1, size = (k) => news.filter((a) => key(a) === k).length;
  news.sort((a, b) => size(key(b)) - size(key(a)) || key(a).localeCompare(key(b)));
  for (const a of news) {
    const k = key(a), mine = desks.flatMap((c, d) => (c === k ? [d] : [])), others = desks.flatMap((c, d) => (c != null && c !== k ? [d] : []));
    let best = -1, low = Infinity;
    for (let d = 0; d < total; d++) {
      if (desks[d] != null) continue;
      const mate = desks[d ^ 1] ?? null, near = (list) => Math.min(9, ...list.map((o) => Math.abs(pair(o) - pair(d))));
      // next to its own, and if it is the first one, in an empty pair away from the rest
      const cost = (mine.length ? near(mine) * 4 : -near(others)) + (mate != null && mate !== k ? 14 : 0) + d * 0.01;
      if (cost < low) { low = cost; best = d; }
    }
    if (best >= 0) sit(a, best);
  }
  return plan;
}

// who can change desk now. wanted: [[who, who sits where it goes]]. If the desk is not going to be free, they stay where they are
export function movers(wanted) {
  const go = new Map(wanted);
  for (let again = true; again;) { again = false; for (const [who, there] of go) if (there && there !== who && !go.has(there)) { go.delete(who); again = true; } }
  return [...go.keys()];
}
