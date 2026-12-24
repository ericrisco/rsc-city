// The sky of each style, hung from the world and not from the camera: if you turn or walk, the clouds stay where they are.
//   From above: the clouds float around the city, lower than the ground. What is infinitely far (stars, sun, planet) does
//   not change when you move, so it stays behind.
//   In the street: everything is on a dome around you, each thing in its own direction.
// Each style draws its sky flat, as on a sheet of 1120 × 520 (see themes/README.md), and here it is folded.
import * as THREE from 'three';

const WIDE = 1120, FAR = 4500, HALF = 260; // the sheet, and how far the dome is
const BIG = FAR / (HALF / Math.tan(THREE.MathUtils.degToRad(29))); // so that in the street each thing looks the size it was drawn
const TURN = Math.PI * 2;

// where a point of the sheet falls on the dome: its direction and how high it is
export function onDome(x, y) {
  const turn = (x / WIDE) * TURN, up = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(6 + ((y + 60) / 320) * 44, 7, 60));
  return { turn, up, at: new THREE.Vector3(Math.sin(turn) * Math.cos(up), Math.sin(up), -Math.cos(turn) * Math.cos(up)) };
}
// and around the city, seen from above. i: which one it is, so that they are not all in a ring
export function aroundCity(x, y, i, size) {
  const turn = (x / WIDE) * TURN, far = size * (1.15 + ((i * 0.618) % 1) * 1.7);
  return new THREE.Vector3(Math.sin(turn) * far, -size * 0.22 - y * 0.15, -Math.cos(turn) * far);
}

export function hangSky(sheet, scene) {
  const { group } = sheet, dome = new THREE.Group(), around = new THREE.Group();
  dome.visible = around.visible = false;
  scene.add(dome, around);
  const drift = new Map((sheet.clouds || []).map((c) => [c.o, c.v])), bands = new Set(sheet.bands || []);
  const items = group.children.map((o) => ({ o, x: o.position.x, y: o.position.y, z: o.position.z, scale: o.scale.clone(), turn: o.quaternion.clone(), v: drift.get(o), stars: o.isPoints }));
  // on the sheet they filled the screen; all around you, the same ones are few: they are repeated
  const copies = [];
  for (const it of items) {
    const n = it.stars ? 3 : it.v != null ? (it.o.isSprite ? 2 : 3) : bands.has(it.o) ? 4 : 1;
    if (it.stars) it.bent = bend(it.o.geometry);
    for (let k = 0; k < n; k++) copies.push({ it, k: k / n, i: copies.length, o: k || it.stars ? new it.o.constructor(...(it.o.isSprite ? [it.o.material] : [it.bent || it.o.geometry, it.o.material])) : null });
  }
  for (const c of copies) if (c.o) { c.o.renderOrder = c.it.o.renderOrder; c.o.frustumCulled = !c.it.stars; }
  const clouds = copies.filter((c) => c.it.v != null);
  const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
  let street = null;

  function placeInStreet(c) {
    const o = c.o || c.it.o, { it } = c;
    if (it.stars) { o.rotation.y = c.k * TURN; return; }
    const p = onDome(it.x + c.k * WIDE, it.y);
    o.position.copy(p.at).multiplyScalar(FAR - it.z * 8);
    o.quaternion.copy(q.setFromEuler(e.set(p.up, -p.turn, 0))).multiply(it.turn);
    o.scale.copy(it.scale).multiplyScalar(BIG);
  }
  function placeAround(c, size) {
    const o = c.o || c.it.o;
    o.position.copy(aroundCity(c.it.x + c.k * WIDE, c.it.y, c.i, size));
    o.quaternion.copy(c.it.turn);
    o.scale.copy(c.it.scale).multiplyScalar(size / 420);
  }

  return {
    group, dome, around,
    above(camera) {
      street = null;
      camera.add(group);
      for (const c of copies) {
        if (c.it.v != null) around.add(c.o || c.it.o);
        else if (c.o) c.o.removeFromParent();
        else { const { o, x, y, z, scale, turn } = c.it; group.add(o); o.position.set(x, y, z); o.scale.copy(scale); o.quaternion.copy(turn); }
      }
      for (const it of items) if (it.stars) group.add(it.o);
      dome.visible = false; around.visible = true;
    },
    street(camera) {
      street = camera;
      group.removeFromParent();
      for (const it of items) it.o.removeFromParent();
      for (const c of copies) { dome.add(c.o || c.it.o); placeInStreet(c); }
      dome.visible = true; around.visible = false;
    },
    // size: how much the city measures (only from above)
    update(dt, zoom = 1, halfHeight = HALF, size = 300) {
      sheet.update(dt, zoom, halfHeight);
      for (const it of items) if (it.v != null) it.x = (it.x + it.v * dt) % WIDE; // they drift slowly, and come back round
      if (street) { street.getWorldPosition(dome.position); clouds.forEach(placeInStreet); } else for (const c of clouds) placeAround(c, size);
    },
    dispose() {
      for (const x of [group, dome, around]) x.removeFromParent();
      for (const it of items) it.bent?.dispose();
      sheet.dispose?.();
      const seen = new Set(items.map((it) => it.o));
      for (const o of seen) o.traverse((x) => { if (!x.isSprite) x.geometry?.dispose(); // all the sprites of three share theirs
        for (const m of [x.material].flat()) m?.dispose?.(); });
    },
  };
}

// the stars, from the sheet to the dome: from the horizon to the top
function bend(geo) {
  const g = geo.clone(), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const turn = (p.getX(i) / 900) * TURN, up = Math.asin(THREE.MathUtils.clamp(p.getY(i) / 520 + 0.5, 0.01, 0.99)); // as many per piece of sky, high or low
    p.setXYZ(i, Math.sin(turn) * Math.cos(up) * FAR, Math.sin(up) * FAR, -Math.cos(turn) * Math.cos(up) * FAR);
  }
  return g;
}
