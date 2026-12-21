// Galería de desarrollo: personas en sus posturas y los vehículos de cada estilo, de cerca.
// Abre /lineup.html con el servidor de desarrollo (npx vite).
//   ?focus=space|urban|medieval|mars|wasteland  vehículos de un estilo (wasteland = el páramo, mundo aparte)
//   ?crowd                            multitud de 120 personas (rendimiento)
//   ?iso                              cámara lejana, como en la ciudad
//   ?custom | ?custom=open            botón (o abierto) del personalizador
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createPerson, randomLook, loadPeople, LOOK_OPTIONS } from './person.js';
import { openCustomizer } from './customizer.js';
import * as peopleLib from './people/library.js';
import './style.css';
import { rng } from './kit.js';
import space from './themes/space.js';
import urban from './themes/urban.js';
import medieval from './themes/medieval.js';
import mars from './themes/mars.js';
import wasteland from './themes/wasteland.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a3142);
const cam = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 300);
const q = new URLSearchParams(location.search);
const focus = q.get('focus') || 'people';
cam.position.set(0, focus === 'people' ? 4 : 6, focus === 'people' ? 15 : 16);
const controls = new OrbitControls(cam, renderer.domElement);
controls.target.set(0, focus === 'people' ? 1.2 : 1, 0);
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x403a30, 1.3));
const sun = new THREE.DirectionalLight(0xfff2dc, 2.6);
sun.position.set(6, 10, 8);
sun.castShadow = true;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25 });
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: 0x3a4152 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const people = [];
const vehicles = [];
const loops = []; // animaciones de la galería (ataque, corte, caída…)
const seed = Number(q.get('seed') || 0);
const label = (text, x, z) => {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 48;
  const g = c.getContext('2d');
  g.fillStyle = '#e6ecff'; g.font = '600 26px system-ui'; g.textAlign = 'center'; g.fillText(text, 128, 34);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false }));
  s.scale.set(1.6, 0.3, 1);
  s.position.set(x, 0.06, z + 1.1);
  scene.add(s);
};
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
// mesa y silla con las medidas de building.js (escala de las personas de las torres: 1,25)
function desk(x, z) {
  const g = new THREE.Group();
  const m = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
  const box = (w, h, d, c, px, py, pz) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m(c)); b.position.set(px, py, pz); b.castShadow = b.receiveShadow = true; g.add(b); };
  box(1.5, 0.08, 0.8, 0x2b3240, 0, 0.75, 0);
  box(0.06, 0.72, 0.06, 0x444b5a, -0.7, 0.36, 0.35); box(0.06, 0.72, 0.06, 0x444b5a, 0.7, 0.36, 0.35);
  box(0.06, 0.72, 0.06, 0x444b5a, -0.7, 0.36, -0.35); box(0.06, 0.72, 0.06, 0x444b5a, 0.7, 0.36, -0.35);
  box(0.6, 0.38, 0.04, 0x111827, 0, 1.05, 0.2); // pantalla
  box(0.5, 0.02, 0.16, 0x1f2937, 0, 0.8, -0.1); // teclado
  box(0.55, 0.08, 0.5, 0x374151, 0, 0.45, -0.85); // silla
  box(0.55, 0.6, 0.08, 0x374151, 0, 0.8, -1.12);
  g.position.set(x, 0, z + 0.8);
  g.rotation.y = 0;
  scene.add(g);
  return new THREE.Vector3(x, 0, z); // asiento
}
function addPerson(p, x, z = 0) {
  p.root.position.set(x, 0, z);
  scene.add(p.root);
  people.push(p);
  return p;
}

function build() {
  if (focus === 'people' && q.has('crowd')) {
    // multitud: 120 personas andando por un círculo, para medir rendimiento
    const r = rng(seed + 3);
    const n = Number(q.get('crowd')) || 120;
    for (let i = 0; i < n; i++) {
      const p = addPerson(createPerson('multitud-' + (seed + i), i % 3 ? 'claude' : 'codex', { shirt: i % 2 ? 0x3d5a80 : null, logo: false }), 0, 0);
      const run = r() < 0.25;
      p.setPose(run ? 'run' : 'walk');
      const rad = 4 + r() * 16, w0 = r() * 6.28, sp = (run ? 4.5 : 1.5 + r() * 0.6) / rad * (r() < 0.5 ? 1 : -1);
      loops.push((t) => {
        const a = w0 + t * sp;
        p.root.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
        p.root.rotation.y = Math.atan2(-Math.sin(a) * sp, Math.cos(a) * sp);
      });
    }
    cam.position.set(0, 26, 34);
    controls.target.set(0, 0, 0);
    return;
  }
  if (q.has('solo')) {
    // una sola persona de cerca: ?solo=typing|hand|sit|ride|stand|walk|run&model=m-suit
    const pose = q.get('solo') || 'typing';
    const p = addPerson(createPerson('solo', q.get('codex') != null ? 'codex' : 'claude', q.get('model') ? { look: { model: q.get('model'), tint: q.get('tint') || null } } : {}), 0);
    if (['typing', 'hand', 'sit'].includes(pose)) { p.root.position.copy(desk(0, 0)); p.setPose('sit', pose === 'sit' ? 'idle' : pose); }
    else if (pose === 'ride') { p.root.scale.setScalar(0.85 * 1.25); p.setPose('ride'); p.root.position.y = 1 - p.seatDrop * 0.85 * 1.25; const h = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 1.6), new THREE.MeshStandardMaterial({ color: 0x7c4a2a })); h.position.set(0, 0.7, 0); scene.add(h); }
    else p.setPose(pose, q.get('action') || 'idle');
    cam.position.set(3.2, 1.3, 0.6); controls.target.set(0, 0.75, 0.2);
    return;
  }
  if (focus !== 'people') {
    const Th = { space, urban, medieval, mars, wasteland }[focus] || urban;
    const r = rng(7);
    for (let i = 0; i < 6; i++) {
      const v = Th.vehicle(r);
      v.position.set((i - 2.5) * 4.2, Th.vehicleY ?? 0.3, 0);
      v.rotation.y = 0.6;
      v.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(v);
      vehicles.push(v);
    }
    return;
  }
  // fila 1: posturas y acciones
  const poses = ['stand', 'walk', 'run', 'typing', 'hand', 'sit', 'ride', 'katana', 'sword', 'gun', 'jump', 'die', 'split'];
  const gap = 2.6;
  poses.forEach((pose, i) => {
    const x = (i - (poses.length - 1) / 2) * gap;
    label(pose, x, 0);
    const p = addPerson(createPerson('galeria-' + (seed + i), i % 3 === 1 ? 'codex' : 'claude', ['katana', 'sword', 'gun', 'die', 'split', 'jump'].includes(pose) ? { look: randomLook('g' + i), logo: false } : {}), x);
    p.root.rotation.y = 0.25;
    if (pose === 'typing' || pose === 'hand' || pose === 'sit') {
      p.root.position.copy(desk(x, 0));
      p.root.rotation.y = 0;
      p.setPose('sit', pose === 'sit' ? 'idle' : pose);
    } else if (pose === 'ride') {
      p.root.position.y = 1.0;
      p.root.scale.setScalar(0.85 * 1.25);
      p.setPose('ride');
      const horse = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.6, 1.6), new THREE.MeshStandardMaterial({ color: 0x7c4a2a }));
      horse.position.set(x, 0.7, 0);
      horse.castShadow = true;
      scene.add(horse);
      p.root.position.y = 1.0 - p.seatDrop * 0.85 * 1.25;
    } else if (pose === 'katana') {
      p.handR.add(katana());
      p.setPose('run');
      loops.push((t) => { if (!p.attacking && (t % 1.1) < 0.05) p.attack(); });
    } else if (pose === 'sword') {
      p.hold('sword');
      p.setPose('stand');
      loops.push((t) => { if (!p.attacking && (t % 1.6) < 0.05) p.attack(); });
    } else if (pose === 'gun') {
      p.hold('gun');
      p.setPose('walk');
      loops.push((t) => { if ((t % 0.5) < 0.02) p.shoot(); });
    } else if (pose === 'jump') {
      let next = 0;
      loops.push((t) => {
        if (t > next) { p.playOnce('jump'); next = t + 1.6; }
        const e = (t - (next - 1.6));
        p.root.position.y = e < 0.6 ? Math.sin((e / 0.6) * Math.PI) * 0.9 : 0;
        p.setAir(e > 0.15 && e < 0.55);
      });
    } else if (pose === 'die') {
      let t0 = -1;
      loops.push((t) => {
        if (t0 < 0 || t - t0 > 2.6) { p.restore(); p.setPose('stand'); t0 = t; p.die(); }
      });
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
    } else p.setPose(pose);
  });
  // fila 2: todos los personajes, con el color del agente y sin teñir
  const models = LOOK_OPTIONS.model.choices;
  models.forEach((m, i) => {
    const x = (i - (models.length - 1) / 2) * 1.8;
    const p = addPerson(createPerson('modelo-' + i, 'claude', { look: { model: m.id, tint: null }, logo: false }), x, -4.5);
    p.setPose('stand');
    label(m.label, x, -4.5);
    const p2 = addPerson(createPerson('agente-' + i, i % 2 ? 'codex' : 'claude', { look: { model: m.id, tint: i % 2 ? '#10a37f' : '#d97757' } }), x, -8);
    p2.setPose('stand');
  });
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
}

const clock = new THREE.Timer();
let simT = 0;
let fps = 0, frames = 0, fpsT = 0, upd = 0;
renderer.setAnimationLoop(() => {
  const slow = Number(q.get('slow') || 1);
  clock.update();
  const raw = clock.getDelta();
  const dt = Math.min(0.05, raw) * slow;
  simT += dt;
  const t = simT;
  for (const f of loops) f(t, dt);
  const t0 = performance.now();
  for (const p of people) p.update(dt, t);
  upd = upd * 0.95 + (performance.now() - t0) * 0.05;
  for (const v of vehicles) v.userData.tick?.(dt * 9, dt);
  controls.update();
  renderer.render(scene, cam);
  frames++; fpsT += raw;
  if (fpsT > 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
});
loadPeople().then(build);
window.__people = people;
window.__peopleLib = peopleLib; // depuración: medidas de cada modelo
window.__shot = () => { controls.update(); renderer.render(scene, cam); return renderer.domElement.toDataURL('image/jpeg', 0.85); };
window.__view = (x, y, z, tx, ty, tz) => { cam.position.set(x, y, z); controls.target.set(tx, ty, tz); };
window.__stats = () => ({ people: people.length, fps: Math.round(fps), updateMs: +upd.toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries });
addEventListener('resize', () => { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
