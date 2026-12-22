// The agents in play mode: they are the same ones you see in the HQ (at their desk, in the café or playing).
// Any weapon can kill them; when one falls, play.js pauses and main.js asks whether we really
// remove it.
export function createPlayAgents({ getAgents, onKilled }) {
  const falling = []; // { agent, t }

  function kill(a) {
    if (falling.some((f) => f.agent.id === a.id) || a.person.dead) return false;
    a.person.setAir(false);
    a.person.path = null;
    a.person.die?.();
    falling.push({ agent: a, t: 0 });
    return true;
  }
  function update(dt) {
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i];
      if ((f.t += dt) > 1.1) { falling.splice(i, 1); onKilled(f.agent); }
    }
  }
  // when leaving the game with someone on the ground: they get up
  function clear() { for (const f of falling) f.agent.person.restore?.(); falling.length = 0; }

  return { kill, update, clear, get targets() { return getAgents(); } };
}
