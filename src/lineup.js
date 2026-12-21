// Galería de desarrollo: personas en sus posturas y los vehículos de cada estilo, de cerca.
// Abre /lineup.html con el servidor de desarrollo (npx vite). ?v=space|urban|medieval|mars
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createPerson, randomLook, DEFAULT_PLAYER_LOOK } from './person.js';
import { openCustomizer } from './customizer.js';
import './style.css';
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
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x3a4152 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const people = [];
const vehicles = [];
const loops = []; // animaciones de la galería (ataque y corte)
const seed = Number(q.get('seed') || 0);
function katana() {
  const g = new THREE.Group();
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.62, 0.05), new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.9, roughness: 0.2 }));
  blade.position.y = 0.42;
  const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.015, 10), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  guard.position.y = 0.1;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0x7f1d1d }));
  g.add(blade, guard, grip);
  return g;
}
function addPerson(p, x, z = 0) {
  p.root.position.set(x, 0, z);
  scene.add(p.root);
  people.push(p);
  return p;
}
if (focus === 'people' && q.has('crowd')) {
  // multitud: 80 personas andando, para medir rendimiento
  const r = rng(seed + 3);
  for (let i = 0; i < 80; i++) {
    const p = addPerson(createPerson('multitud-' + (seed + i), i % 3 ? 'claude' : 'codex'), (r() - 0.5) * 30, (r() - 0.5) * 30);
    p.setPose(r() < 0.3 ? 'run' : 'walk');
    p.root.rotation.y = r() * 6.28;
  }
  cam.position.set(0, 26, 34);
  controls.target.set(0, 0, 0);
} else if (focus === 'people') {
  const poses = [['stand'], ['walk'], ['run'], ['sit', 'typing'], ['sit', 'hand'], ['attack'], ['split'], ['ride']];
  poses.forEach(([pose, action], i) => {
    const look = pose === 'attack' || pose === 'split' ? DEFAULT_PLAYER_LOOK : null;
    const p = addPerson(createPerson('galeria-' + (seed + i), i % 3 === 1 ? 'codex' : 'claude', look ? { look, logo: false } : {}), (i - (poses.length - 1) / 2) * 1.25);
    if (pose === 'attack') {
      p.handR.add(katana());
      p.setPose('run');
      loops.push((t) => { if (!p.attacking && (t % 1.1) < 0.05) p.attack(); });
    } else if (pose === 'split') {
      let parts = null, t0 = 0;
      loops.push((t, dt) => {
        if (!parts && t - t0 > 1.2) { parts = p.split(); t0 = t; }
        if (parts) {
          const e = t - t0;
          parts.upper.position.x += dt * 0.5; parts.upper.position.y += dt * (1.6 - e * 4); parts.upper.rotation.z -= dt * 2;
          parts.lower.rotation.x = Math.min(1.5, e * e * 3);
          if (e > 1.4) { p.restore(); parts = null; t0 = t; }
        }
      });
    } else p.setPose(pose, action);
  });
  // segunda fila: looks variados
  for (let i = 0; i < 8; i++) {
    const p = addPerson(createPerson('look-' + (seed + i), 'claude', { look: randomLook('look-' + (seed + i)), logo: i % 2 === 0 }), (i - 3.5) * 1.25, -2.2);
    p.setPose('stand');
  }
  if (q.has('iso')) {
    // vista de la ciudad: cámara isométrica lejana
    cam.fov = 14; cam.position.set(30, 30, 30); controls.target.set(0, 0.8, -1); cam.updateProjectionMatrix();
  }
  if (q.has('custom')) {
    const b = document.createElement('button');
    b.textContent = 'Personalizar';
    Object.assign(b.style, { position: 'fixed', top: '12px', left: '12px', zIndex: 5, padding: '8px 14px' });
    b.onclick = () => openCustomizer({ onSave: (l) => console.log('guardado', l) });
    document.body.appendChild(b);
    if (q.get('custom') === 'open') openCustomizer();
  }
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
let simT = 0;
renderer.setAnimationLoop(() => {
  const slow = Number(q.get('slow') || 1);
  const dt = Math.min(0.05, clock.getDelta()) * slow;
  simT += dt;
  const t = simT;
  for (const p of people) p.update(dt, t);
  for (const f of loops) f(t, dt);
  for (const v of vehicles) v.userData.tick?.(dt * 9, dt);
  controls.update();
  renderer.render(scene, cam);
});
window.__people = people;
window.__shot = () => { controls.update(); renderer.render(scene, cam); return renderer.domElement.toDataURL("image/jpeg", 0.85); };
window.__view = (x, y, z, tx, ty, tz) => { cam.position.set(x, y, z); controls.target.set(tx, ty, tz); };
window.__stats = () => ({ people: people.length, meshes: people.map((p) => { let n = 0; p.root.traverse((o) => { if (o.isMesh && o.visible) n++; }); return n; }), calls: renderer.info.render.calls, tris: renderer.info.render.triangles });
addEventListener('resize', () => { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
