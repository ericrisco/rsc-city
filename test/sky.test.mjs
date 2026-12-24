// The sky hangs from the world: turning or walking does not take the clouds along.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { hangSky } from '../src/sky.js';

function sample() {
  const group = new THREE.Group(), mat = new THREE.MeshBasicMaterial(), cloud = new THREE.Mesh(new THREE.BoxGeometry(), mat), sun = new THREE.Mesh(new THREE.BoxGeometry(), mat);
  cloud.position.set(200, 100, 0); sun.position.set(320, 170, 0);
  group.add(cloud, sun);
  return { sheet: { group, clouds: [{ o: cloud, v: 0 }], update() {} }, cloud, sun };
}
const where = (o) => o.getWorldPosition(new THREE.Vector3()).toArray().map((x) => Math.round(x));

test('in the street, a cloud stays in its direction when you turn, and does not come closer when you walk', () => {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), { sheet, cloud } = sample(), sky = hangSky(sheet, scene);
  scene.add(cam);
  sky.street(cam); sky.update(0.1);
  const before = where(cloud);
  cam.rotation.y = 2; sky.update(0.1);
  assert.deepEqual(where(cloud), before);
  cam.position.set(50, 0, -30); sky.update(0.1);
  assert.deepEqual(where(cloud), [before[0] + 50, before[1], before[2] - 30], 'as far as always');
  assert.ok(before[1] > 0, 'over the horizon');
});

test('from above, the clouds are in the world, lower than the city; and all goes back after playing', () => {
  const scene = new THREE.Scene(), above = new THREE.OrthographicCamera(), street = new THREE.PerspectiveCamera(), { sheet, cloud, sun } = sample(), sky = hangSky(sheet, scene);
  scene.add(above, street);
  sky.above(above); sky.update(0.1, 1, 260, 300);
  const before = where(cloud), sunAt = sun.position.toArray();
  above.position.set(80, 10, 5); sky.update(0.1, 2, 260, 300);
  assert.deepEqual(where(cloud), before, 'neither moving nor zooming takes it along');
  assert.ok(before[1] < 0 && Math.hypot(before[0], before[2]) > 300, 'around the city, not over it');
  sky.street(street); sky.above(above); sky.update(0.1, 1, 260, 300);
  assert.deepEqual([where(cloud), sun.position.toArray(), sun.scale.x], [before, sunAt, 1]);
  assert.ok(sky.around.visible && !sky.dome.visible);
});
