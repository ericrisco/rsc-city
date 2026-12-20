// Galería de desarrollo: personas en sus posturas y los vehículos de cada estilo, de cerca.
// Abre /lineup.html con el servidor de desarrollo (npx vite). ?v=space|urban|medieval|mars
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createPerson } from './person.js';
import { rng } from './kit.js';
import space from './themes/space.js';
import urban from './themes/urban.js';
import medieval from './themes/medieval.js';
import mars from './themes/mars.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a3142);
const cam = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 200);
const q = new URLSearchParams(location.search);
const focus = q.get('focus') || 'people';
cam.position.set(0, focus === 'people' ? 3.2 : 6, focus === 'people' ? 9 : 16);
const controls = new OrbitControls(cam, renderer.domElement);
controls.target.set(0, focus === 'people' ? 1.3 : 1, 0);
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x403a30, 1.3));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.6);
sun.position.set(6, 10, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x3a4152 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const people = [];
const vehicles = [];
if (focus === 'people') {
  const poses = [['stand'], ['walk'], ['sit', 'typing'], ['sit', 'hand'], ['stand'], ['walk'], ['sit', 'idle'], ['stand']];
  poses.forEach(([pose, action], i) => {
    const p = createPerson('galeria-' + (Number(q.get('seed') || 0) + i), i % 3 === 1 ? 'codex' : 'claude');
    p.root.position.set((i - (poses.length - 1) / 2) * 1.25, 0, 0);
    p.setPose(pose, action);
    p.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(p.root);
    people.push(p);
  });
} else {
  const T = { space, urban, medieval, mars }[focus] || urban;
  const r = rng(7);
  for (let i = 0; i < 6; i++) {
    const v = T.vehicle(r);
    v.position.set((i - 2.5) * 4.2, T.vehicleY ?? 0.3, 0);
    v.rotation.y = 0.6;
    v.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(v);
    vehicles.push(v);
  }
}
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
  for (const p of people) p.update(dt, t);
  for (const v of vehicles) v.userData.tick?.(dt * 4);
  controls.update();
  renderer.render(scene, cam);
});
addEventListener('resize', () => { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
