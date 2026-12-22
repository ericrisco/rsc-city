// Adapter for the Wasteland: a world apart (not a city style) you travel to from play mode.
// Wraps createWasteland() (src/themes/wasteland/world.js) with what play.js needs:
//   { T, world, hub, center, parked, spawn(out), applyLook(targets), restoreLook(), update(x, z, dt, sky), dispose() }
import * as THREE from 'three';
import { createWasteland } from '../themes/wasteland/world.js';

export function openWasteland({ scene, seed = 1234 }) {
  const wl = createWasteland({ scene, seed });
  const { T, world, hub } = wl;
  // parked cars of the fort: shaped like those of the city traffic (play.js can steal them)
  const parked = hub.parked.map((mesh) => ({ mesh, hp: 100, driven: false, wrecked: false, stunned: 0, parked: true }));

  // where you appear: next to a parked car, on the free side (if there are no cars, a crossing of the fort)
  const _o = new THREE.Vector3();
  function spawn(out) {
    // the first parked car still in the fort, whole and free (when you respawn, yours may be out in the desert)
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
    dispose: () => wl.dispose(), // also undoes the look if it is still on
  };
}
