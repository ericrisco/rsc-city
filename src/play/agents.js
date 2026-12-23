// The agents in play mode: they are the same ones you see in the HQ (at their desk, in the café or playing).
// Any weapon can kill them; when one falls, play.js pauses and main.js asks whether we really
// remove it. If a blast catches several, they are asked about one by one.
export function createPlayAgents({ getAgents, onKilled }) {
  const falling = []; // { agent, t }
  const asking = [];
  let busy = false, rest = 0;

  function kill(a) {
    if (falling.some((f) => f.agent.id === a.id) || asking.some((x) => x.id === a.id) || a.person.dead) return false;
    a.person.setAir(false);
    a.person.path = null;
    a.person.die?.();
    falling.push({ agent: a, t: 0 });
    return true;
  }
  async function askNext() {
    if (busy || !asking.length) return;
    busy = true;
    const a = asking.shift();
    try { await onKilled(a); } finally { busy = false; }
    rest = 0.5; // a moment between one question and the next, so that one answer does not count for two
  }
  function update(dt) {
    for (const f of [...falling]) if ((f.t += dt) > 1.1) { falling.splice(falling.indexOf(f), 1); asking.push(f.agent); }
    if (!busy && (rest -= dt) <= 0) askNext();
  }
  // when leaving the game with someone on the ground: they get up
  function clear() { for (const a of [...falling.map((f) => f.agent), ...asking]) a.person.restore?.(); falling.length = 0; asking.length = 0; }

  return { kill, update, clear, get targets() { return getAgents(); } };
}
