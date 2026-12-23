// The camera that follows you: behind, wherever you turn it; over your shoulder while you aim; behind the vehicle when you drive.
// It never goes through a wall or under the ground.
import * as THREE from 'three';

export const LOW = -1.05; // how far up you can look
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function createCamera(cam) {
  const focus = new THREE.Vector3(), dir = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3(), right = new THREE.Vector3(), _t = new THREE.Vector3();
  const c = {
    yaw: 0, pitch: 0.38, dist: 9, aim: 0, shake: 0, side: 0, snap: true, touched: -10, // touched: when you last turned it yourself
    turn(dx, dy, time) { c.yaw = wrap(c.yaw - dx); c.pitch = Math.max(LOW, Math.min(1.25, c.pitch + dy)); c.touched = time; },
    zoom(k) { c.dist = Math.max(4, Math.min(28, c.dist * k)); },
    // solid(p, focus): does the camera not fit there? · reach(from, dir, L): metres free in a straight line
    update(dt, { at, aiming, fov, far = 1, indoors, hq, solids, floorAt, r }) {
      c.aim += ((aiming ? 1 : 0) - c.aim) * Math.min(1, dt * 11);
      const k = c.aim < 0.001 ? 0 : c.aim;
      dir.set(Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch));
      right.set(Math.cos(c.yaw), 0, -Math.sin(c.yaw));
      focus.copy(at).addScaledVector(right, 0.72 * k); focus.y += 0.25 * k;
      const dist = c.dist * far * (1 - k) + 2.7 * k;
      want.copy(focus).addScaledVector(dir, dist);
      if (k > 0.5) { // close behind you: the first wall stops it
        const free = solids.rayWalls(focus, dir, dist);
        if (free < dist) want.copy(focus).addScaledVector(dir, Math.max(0.5, free - 0.25));
      } else {
        // against a tall block or the walls of the HQ it comes closer; above something low (houses, kiosks) it rises
        const tall = focus.y + 6;
        const shut = (p) => (hq && p.y < hq.H + (indoors ? 4 : 0.5) && hq.inside(p.x, p.z) !== indoors) || solids.list.some((b) => !b.circle && !b.edge && !b.hq && b.h != null && b.h > tall && p.y < b.h && p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ);
        if (shut(want)) {
          let lo = 0, hi = 1;
          for (let i = 0; i < 8; i++) { const m = (lo + hi) / 2; if (shut(_t.lerpVectors(focus, want, m))) hi = m; else lo = m; }
          want.lerpVectors(focus, _t.copy(want), Math.max(0.12, lo * 0.92));
        }
        for (const b of solids.list) if (!b.circle && !b.edge && !b.hq && b.h != null && b.h <= tall && want.y < b.h && want.x > b.minX && want.x < b.maxX && want.z > b.minZ && want.z < b.maxZ) want.y = b.h + 1;
      }
      want.y = Math.max(want.y, floorAt(want.x, want.z) + 0.45);
      if (c.snap) { cam.position.copy(want); c.snap = false; } else cam.position.lerp(want, Math.min(1, dt * (10 + 16 * k)));
      if (c.shake > 0) {
        cam.position.x += (r() - 0.5) * c.shake * 0.7; cam.position.y += (r() - 0.5) * c.shake * 0.7; cam.position.z += (r() - 0.5) * c.shake * 0.7;
        c.shake = Math.max(0, c.shake - dt * 2.5);
      }
      // it looks at you; aiming, or looking up, it looks where it points
      const free = Math.max(k, Math.min(1, Math.max(0, (0.1 - c.pitch) / 0.12)));
      look.copy(cam.position).addScaledVector(dir, -dist).lerp(focus, 1 - free);
      cam.lookAt(look);
      const f = fov * (1 - k) + 46 * k;
      if (Math.abs(cam.fov - f) > 0.02) { cam.fov += (f - cam.fov) * Math.min(1, dt * (k > 0.01 ? 12 : 3)); cam.updateProjectionMatrix(); }
    },
  };
  return c;
}
