// Adaptador del Páramo: un mundo aparte (no es un estilo de la ciudad) al que se viaja desde el modo juego.
// Envuelve createWasteland() (src/themes/wasteland/world.js) con lo que necesita play.js:
//   { T, world, hub, center, parked, spawn(out), applyLook(targets), restoreLook(), update(x, z, dt, sky), dispose() }
import * as THREE from 'three';
import { createWasteland } from '../themes/wasteland/world.js';

export function openParamo({ scene, seed = 1234 }) {
  const wl = createWasteland({ scene, seed });
  const { T, world, hub } = wl;
  // coches aparcados del fortín: con la forma de los del tráfico de la ciudad (play.js los puede robar)
  const parked = hub.parked.map((mesh) => ({ mesh, hp: 100, driven: false, wrecked: false, stunned: 0, parked: true }));

  // dónde apareces: al lado de un coche aparcado, en el hueco libre (si no hay coches, un cruce del fortín)
  const _o = new THREE.Vector3();
  function spawn(out) {
    // el primer coche aparcado que siga en el fortín, entero y libre (al reaparecer, el tuyo puede estar en el desierto)
    const home = parked.find((c) => !c.driven && !c.wrecked && hub.inside(c.mesh.position.x, c.mesh.position.z));
    if (home) {
      const m = home.mesh, yaw = m.rotation.y;
      let best = null, bn = Infinity;
      for (const [sx, sz] of [[2.6, 0], [-2.6, 0], [0, 3.4], [0, -3.4]]) {
        _o.set(m.position.x + Math.cos(yaw) * sx + Math.sin(yaw) * sz, 0, m.position.z - Math.sin(yaw) * sx + Math.cos(yaw) * sz);
        const n = world.obstacles(_o.x, _o.z, 0.6).filter((ob) => Math.hypot(ob.x - m.position.x, ob.z - m.position.z) > 0.5).length;
        if (n < bn) { bn = n; best = _o.clone(); }
      }
      return out.set(best.x, world.heightAt(best.x, best.z), best.z);
    }
    const s = hub.spawnPoints.find((p) => p.kind === 'cross') || hub.spawnPoints[0];
    return out.set(s.x, world.heightAt(s.x, s.z), s.z);
  }

  return {
    T, world, hub, parked, spawn,
    center: hub.center,
    gates: hub.spawnPoints.filter((p) => p.kind === 'gate'),
    applyLook: (targets) => wl.applyLook(targets),
    restoreLook: () => wl.restoreLook(),
    update: (x, z, dt, sky) => wl.update(x, z, dt, sky),
    dispose: () => wl.dispose(), // también deshace el aspecto si sigue puesto
  };
}
