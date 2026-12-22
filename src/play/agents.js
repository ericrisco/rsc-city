// Los agentes en el modo juego: son los mismos que ves en la sede (en su mesa, en el café o jugando).
// Se les puede matar con cualquier arma; al caer, play.js se pausa y main.js pregunta si de verdad
// lo eliminamos.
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
  // al salir del juego con alguien en el suelo: se levanta
  function clear() { for (const f of falling) f.agent.person.restore?.(); falling.length = 0; }

  return { kill, update, clear, get targets() { return getAgents(); } };
}
