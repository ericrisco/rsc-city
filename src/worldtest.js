// Banco de pruebas del mundo exterior: la ciudad de verdad (sin edificios) + el mundo procedural,
// un coche sencillo y una cámara de persecución. /world.html?theme=urban|medieval|mars|space|wasteland
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const q = new URLSearchParams(location.search);
const themeId = q.get('theme') || q.get('style') || 'urban';
// theme.js elige el estilo con ?style=: lo ponemos antes de importarlo
if (q.get('style') !== themeId) { q.set('style', themeId); history.replaceState(null, '', '?' + q.toString()); }
// el páramo es un mundo aparte (no es un estilo de la ciudad): su propio aspecto y su fortín en el centro
const WASTE = themeId === 'wasteland' ? await import('./themes/wasteland/world.js') : null;
const T = WASTE ? (await import('./themes/wasteland.js')).default : (await import('./theme.js')).T;
const { createCity } = await import('./city.js');
const { createWorld, cityExits, hideCitySurroundings } = await import('./world.js');
const { rng } = await import('./kit.js');

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = T.lights.exposure ?? 1;
renderer.info.autoReset = false;
document.body.prepend(renderer.domElement);
document.body.style.background = T.css;

const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.3, 9000);
scene.add(cam);
const backdrop = T.backdrop ? T.backdrop() : null;
if (backdrop) cam.add(backdrop.group);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, cam));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), ...(T.bloom || [0.75, 0.55, 0.92])));
composer.addPass(new OutputPass());

scene.add(new THREE.HemisphereLight(...T.lights.hemi));
const rim = new THREE.DirectionalLight(...T.lights.rim);
rim.position.set(-120, 60, -160);
scene.add(rim);
const sun = new THREE.DirectionalLight(...T.lights.sun);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 500 });
scene.add(sun, sun.target);

// ciudad real (sin torres) y su borde; en el páramo, el fortín de chatarra
let city, bounds, exits, restore, world;
if (WASTE) {
  const wl = WASTE.createWasteland({ scene, seed: Number(q.get('seed') || 1234) });
  window.__wasteland = wl;
  city = { group: wl.hub.group, updateCars() {} };
  ({ bounds, exits } = wl.hub);
  restore = () => {};
  world = wl.world;
} else {
  city = createCity(4);
  scene.add(city.group);
  ({ bounds, exits } = cityExits(city));
  restore = hideCitySurroundings(city.group, bounds);
  world = createWorld({ scene, theme: T.id, bounds, exits, seed: Number(q.get('seed') || 7) });
  scene.add(world.group);
}

// coche
const car = T.vehicle(rng(3));
car.traverse((o) => { if (o.isMesh) o.castShadow = true; });
scene.add(car);
const VY = (T.vehicleY ?? 0.3) - 0.1; // altura del vehículo sobre la calzada
const st = { x: exits[1].x + 1.4, z: bounds.maxZ - 10, heading: 0, v: 0, steer: 0, vy: 0, y: 0 };
const keys = new Set();
const NOKEYS = q.has('nokeys'); // pruebas automáticas: el teclado real no cuenta
addEventListener('keydown', (e) => {
  if (NOKEYS) return;
  keys.add(e.code);
  if (e.code === 'KeyC') camMode = (camMode + 1) % 3;
  if (e.code === 'KeyR') toRoad();
});
addEventListener('keyup', (e) => { if (!NOKEYS) keys.delete(e.code); });
addEventListener('blur', () => keys.clear());
const k = (...c) => c.some((x) => keys.has(x));
let camMode = 0; // 0 persecución, 1 alta, 2 libre (ratón)
let camYaw = 0, camPitch = 0.25, drag = null;
addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; });
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', (e) => { if (!drag) return; camYaw -= (e.clientX - drag[0]) * 0.006; camPitch = Math.max(-0.2, Math.min(1.4, camPitch + (e.clientY - drag[1]) * 0.004)); drag = [e.clientX, e.clientY]; });

function toRoad() {
  const r = world.nearestRoad(st.x, st.z);
  if (!r) return;
  st.x = r.x; st.z = r.z; st.heading = Math.atan2(r.dirX, r.dirZ); st.v = 0;
}

const MAX = (T.vehicleSpeed ?? 8) * 4.6;
function drive(dt) {
  const fwdIn = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
  const sideIn = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
  if (fwdIn > 0) st.v += (st.v < 0 ? 40 : 22 * (1 - Math.max(0, st.v) / MAX)) * dt;
  else if (fwdIn < 0) st.v -= (st.v > 0 ? 40 : 14) * dt;
  else st.v *= Math.exp(-0.9 * dt);
  if (k('Space')) st.v *= Math.exp(-2.5 * dt);
  st.steer += (-sideIn - st.steer) * Math.min(1, dt * 8);
  st.heading += st.steer * Math.min(1, Math.abs(st.v) / 8) * 2.1 * dt * Math.sign(st.v || 1);
  const nx = st.x + Math.sin(st.heading) * st.v * dt, nz = st.z + Math.cos(st.heading) * st.v * dt;
  const surf = world.surfaceAt(nx, nz);
  if (surf === 'void' || surf === 'water') { st.v *= -0.3; return; }
  st.x = nx; st.z = nz;
  for (const o of world.obstacles(st.x, st.z, 1.5)) {
    const dx = st.x - o.x, dz = st.z - o.z, d = Math.hypot(dx, dz), min = o.r + 1.5;
    if (d < min && d > 1e-4) { st.x = o.x + (dx / d) * min; st.z = o.z + (dz / d) * min; st.v *= 0.6; }
  }
}

const v3 = new THREE.Vector3(), look = new THREE.Vector3();
const dbg = document.getElementById('dbg');
const mini = document.getElementById('mini').getContext('2d');
let fpsT = 0, fpsN = 0, fps = 0, lastDbg = 0;
const clock = new THREE.Timer();
let first = true;
function frame() {
  clock.update();
  const dt = Math.min(0.05, clock.getDelta());
  if (!window.__pause) drive(dt);
  const gy = world.heightAt(st.x, st.z);
  st.y = gy + VY + (T.hover ? Math.sin(clock.getElapsed() * 3) * 0.1 : 0);
  // cabeceo según la pendiente
  const f = 1.6;
  const yf = world.heightAt(st.x + Math.sin(st.heading) * f, st.z + Math.cos(st.heading) * f), yb = world.heightAt(st.x - Math.sin(st.heading) * f, st.z - Math.cos(st.heading) * f);
  car.position.set(st.x, st.y, st.z);
  car.rotation.set(0, 0, 0);
  car.rotation.order = 'YXZ';
  car.rotation.y = st.heading;
  car.rotation.x = Math.abs(yf - yb) < 3 ? -Math.atan2(yf - yb, f * 2) : 0;
  car.userData.tick?.(Math.abs(st.v) * dt);
  if (first) { world.warm(st.x, st.z, 400); first = false; }
  world.update(st.x, st.z, dt);
  city.updateCars(dt);

  // cámara
  if (camMode === 0) {
    const back = 13 + Math.abs(st.v) * 0.12;
    const want = v3.set(st.x - Math.sin(st.heading) * back, st.y + 5.5, st.z - Math.cos(st.heading) * back);
    want.y = Math.max(want.y, world.heightAt(want.x, want.z) + 2);
    cam.position.lerp(want, Math.min(1, dt * 5));
    look.set(st.x, st.y + 1.6, st.z);
  } else if (camMode === 1) {
    cam.position.lerp(v3.set(st.x - Math.sin(st.heading) * 90, st.y + 70, st.z - Math.cos(st.heading) * 90), Math.min(1, dt * 3));
    look.set(st.x, st.y, st.z);
  } else {
    const dist = 26;
    cam.position.set(st.x + Math.sin(camYaw) * Math.cos(camPitch) * dist, st.y + 2 + Math.sin(camPitch) * dist, st.z + Math.cos(camYaw) * Math.cos(camPitch) * dist);
    look.set(st.x, st.y + 1.5, st.z);
  }
  if (window.__camOverride) window.__camOverride(cam, look);
  cam.lookAt(look);
  backdrop?.update(dt, 1, 4500 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
  // el sol (y su sombra) siguen al coche
  sun.target.position.set(st.x, st.y, st.z);
  sun.position.set(st.x + 60, st.y + 160, st.z + 90);

  renderer.info.reset();
  composer.render();

  fpsN++; fpsT += dt;
  if (fpsT > 0.5) { fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
  const now = performance.now();
  if (now - lastDbg > 200) {
    lastDbg = now;
    const s = world.stats;
    dbg.textContent = `${T.id}  fps ${fps.toFixed(0)}\nchunks ${s.chunks} (pendientes ${s.pending})\ngen ${s.genCount ? (s.genMs / s.genCount).toFixed(1) : '-'} ms/trozo (último ${s.lastGenMs.toFixed(1)})\ndraw calls ${renderer.info.render.calls}  tris ${(renderer.info.render.triangles / 1000).toFixed(0)}k\npos ${st.x.toFixed(0)}, ${st.z.toFixed(0)}  y ${gy.toFixed(2)}  ${world.surfaceAt(st.x, st.z)}\n${(Math.abs(st.v) * 3.6).toFixed(0)} km/h`;
    drawMini();
  }
  requestAnimationFrame(frame);
}

function drawMini() {
  const S = 200, sc = S / 700;
  mini.clearRect(0, 0, S, S);
  mini.save();
  mini.beginPath(); mini.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); mini.clip();
  mini.translate(S / 2, S / 2);
  mini.rotate(-st.heading + Math.PI);
  mini.scale(sc, sc);
  mini.translate(-st.x, -st.z);
  mini.fillStyle = 'rgba(120,140,180,.4)';
  mini.fillRect(bounds.minX, bounds.minZ, bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
  mini.strokeStyle = 'rgba(220,230,250,.85)';
  mini.lineCap = 'round';
  for (const s of world.roadsNear(st.x, st.z, 380)) { mini.lineWidth = s.w; mini.beginPath(); mini.moveTo(s.ax, s.az); mini.lineTo(s.bx, s.bz); mini.stroke(); }
  mini.restore();
  mini.fillStyle = '#ff8a3d';
  mini.beginPath(); mini.moveTo(S / 2, S / 2 - 7); mini.lineTo(S / 2 + 5, S / 2 + 5); mini.lineTo(S / 2 - 5, S / 2 + 5); mini.fill();
}

addEventListener('resize', () => { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });
frame();

// ganchos para pruebas automáticas
window.__world = {
  world, st, T, city, bounds, exits, restore, keys,
  teleport(x, z, heading = st.heading) { st.x = x; st.z = z; st.heading = heading; st.v = 0; },
  road: toRoad,
  key(code, down = true) { if (down) keys.add(code); else keys.delete(code); },
  cam(mode) { camMode = mode; },
  info: () => ({ ...world.stats, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, fps }),
};

// pruebas: ponerse en una carretera a ~dist m de la ciudad (en el nodo n-ésimo más cercano con pueblo)
window.__world.goNode = (k = 0, back = 14, filter = (n) => true) => {
  const net = world._net;
  const list = [...net.nodes.values()].filter((n) => n.ok && filter(n)).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
  const n = list[k];
  if (!n) return null;
  const rd = net.nodeRoadsOf(n)[0];
  const fromStart = Math.hypot(rd.xs[0] - n.x, rd.zs[0] - n.z) < 1;
  const i = fromStart ? Math.min(back, rd.n - 2) : Math.max(1, rd.n - 1 - back), j = fromStart ? i - 1 : i + 1;
  st.x = rd.xs[i]; st.z = rd.zs[i]; st.heading = Math.atan2(rd.xs[j] - rd.xs[i], rd.zs[j] - rd.zs[i]); st.v = 0;
  return { x: n.x, z: n.z, r: n.r };
};
