import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createCity, gridFor, decorateLot } from './city.js';
import { createBuilding } from './building.js';
import { createPerson } from './person.js';
import { updateTweens, tween, ease, rng, hash, COLORS, STATUS_LABEL } from './kit.js';
import { createUI, agentName } from './ui.js';
import { startDemo } from './demo.js';
import './style.css';

const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');
const HAND_UP_MS = 30 * 60_000; // al terminar, mano arriba durante 30 min

// ---------- escena ----------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
app.appendChild(renderer.domElement);

const labels = new CSS2DRenderer();
labels.setSize(innerWidth, innerHeight);
labels.domElement.className = 'labels';
app.appendChild(labels.domElement);

const scene = new THREE.Scene();
let viewSize = 90;
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 2000);
const ELEV = Math.atan(1 / Math.SQRT2); // isométrico de verdad (35,26°)
let azIndex = 0;
let az = Math.PI / 4;

const controls = new MapControls(camera, labels.domElement);
controls.enableRotate = false;
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.screenSpacePanning = false;
controls.minZoom = 0.35;
controls.maxZoom = 9;
controls.zoomToCursor = true;

function resize() {
  const a = innerWidth / innerHeight;
  camera.left = -viewSize * a / 2;
  camera.right = viewSize * a / 2;
  camera.top = viewSize / 2;
  camera.bottom = -viewSize / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  labels.setSize(innerWidth, innerHeight);
}
addEventListener('resize', resize);

function placeCamera() {
  const t = controls.target;
  const d = 400;
  camera.position.set(
    t.x + Math.sin(az) * Math.cos(ELEV) * d,
    t.y + Math.sin(ELEV) * d,
    t.z + Math.cos(az) * Math.cos(ELEV) * d,
  );
  camera.lookAt(t);
}

// luces
const hemi = new THREE.HemisphereLight(0xdff1ff, 0x9a8f7a, 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ---------- estado ----------
let city = null;
const buildings = new Map(); // projectId → { b, lot, deco }
const people = new Map(); // agentId → registro
const parks = new Map(); // lotIndex → grupo
let lastState = null;
let openId = null;

const ui = createUI({
  onOpen: (id) => enterBuilding(id),
  onClose: () => exitBuilding(),
  onRotate: (d) => rotateCamera(d),
  onZoom: (f) => { tween(0.35, (e, k) => {}, {}); camera.zoom = THREE.MathUtils.clamp(camera.zoom * f, controls.minZoom, controls.maxZoom); camera.updateProjectionMatrix(); },
  onHover: (agentId, on) => highlight(agentId, on),
  demo: DEMO,
});

function buildCity(n) {
  if (city) scene.remove(city.group);
  for (const { b, deco } of buildings.values()) { scene.remove(b.group); disposeLabels(b.group); deco && city?.group.remove(deco); }
  buildings.clear();
  parks.clear();
  for (const p of people.values()) { p.person.root.parent?.remove(p.person.root); disposeLabels(p.person.root); }
  people.clear();
  city = createCity(n);
  scene.add(city.group);
  viewSize = city.size * 0.62;
  const s = city.size * 0.75;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 600 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.position.set(city.size * 0.35, 160, city.size * 0.55);
  resize();
  placeCamera();
}

// CSS2DRenderer no borra del DOM las etiquetas de objetos quitados de la escena
function disposeLabels(obj) {
  obj.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
}

function lotIndexOf(lot) { return city.lots.indexOf(lot); }

function activeCount(project) {
  return project.agents.filter((a) => a.status !== 'home').reduce((n, a) => n + 1 + (a.subagents?.length || 0), 0);
}

function ensureBuilding(project, takenLots) {
  let entry = buildings.get(project.id);
  const need = activeCount(project);
  if (entry && (entry.tier !== project.tier || need > entry.b.desks.length) && openId !== project.id) {
    // reconstruir con el tamaño nuevo, las personas se recolocan solas
    for (const rec of people.values()) {
      if (rec.projectId === project.id && rec.where === 'office') { rec.person.root.parent?.remove(rec.person.root); rec.where = 'gone'; rec.desk = null; }
    }
    scene.remove(entry.b.group);
    disposeLabels(entry.b.group);
    city.group.remove(entry.deco);
    entry = null;
    buildings.delete(project.id);
  }
  if (entry) return entry;
  let lot = takenLots.get(project.id);
  if (!lot) {
    const used = new Set([...buildings.values()].map((e) => e.lot));
    lot = city.lots.find((l) => !used.has(l));
    if (!lot) return null;
  }
  const idx = lotIndexOf(lot);
  if (parks.has(idx)) { city.group.remove(parks.get(idx)); parks.delete(idx); }
  const b = createBuilding(project, need);
  b.group.position.set(lot.x, 0.26, lot.z);
  scene.add(b.group);
  b.group.updateMatrixWorld(true);
  const deco = decorateLot(city.group, lot, b.W, rng(hash(project.id) + 3));
  const tag = makeBuildingTag(project);
  tag.position.set(0, b.height + 1.2, 0);
  b.group.add(tag);
  entry = { b, lot, deco, tier: project.tier, tag };
  buildings.set(project.id, entry);
  return entry;
}

function makeBuildingTag(project) {
  const el = document.createElement('button');
  el.className = 'btag';
  el.addEventListener('click', (e) => { e.stopPropagation(); enterBuilding(project.id); });
  const obj = new CSS2DObject(el);
  obj.center.set(0.5, 1);
  return obj;
}

function updateBuildingTag(entry, project) {
  const c = { working: 0, help: 0, done: 0, idle: 0, home: 0 };
  for (const a of project.agents) c[a.status] = (c[a.status] || 0) + 1;
  const chips = ['help', 'working', 'done', 'idle']
    .filter((s) => c[s])
    .map((s) => `<span class="chip ${s}">${c[s]}</span>`).join('');
  entry.tag.element.innerHTML = `<span class="bname">${escapeHtml(project.name)}</span>${chips}`;
  entry.tag.element.classList.toggle('alert', c.help > 0);
  entry.tag.visible = !openId;
  const col = c.help ? COLORS.status.help : c.working ? COLORS.status.working : c.done ? COLORS.status.done : 0x9ca3af;
  entry.b.beaconMat.emissive.setHex(col);
  entry.alert = c.help > 0;
}

// ---------- personas ----------
function poseFor(agent) {
  if (agent.status === 'working') return 'typing';
  if (agent.status === 'help') return 'hand';
  if (agent.status === 'done') return agent.idleMs < HAND_UP_MS ? 'hand' : 'idle';
  return 'idle';
}

// la mesa libre más alejada de las ocupadas: así se reparten y las etiquetas no se pisan
function freeDesk(b) {
  const free = b.desks.filter((d) => !d.takenBy);
  const taken = b.desks.filter((d) => d.takenBy);
  if (!free.length) return null;
  if (!taken.length) return free[0];
  let best = null, bestScore = -Infinity;
  for (const d of free) {
    const minD = Math.min(...taken.map((t) => t.seat.distanceTo(d.seat)));
    const score = Math.min(minD, 4.5) - d.seat.length() * 0.02;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
}

function seat(rec, b, desk) {
  const p = rec.person;
  b.interior.add(p.root);
  p.root.position.copy(desk.seat);
  p.root.rotation.y = desk.yaw;
  rec.desk = desk;
  desk.takenBy = rec.id;
  rec.where = 'office';
  p.setPose('sit', rec.action);
}

function walkToDesk(rec, b) {
  const p = rec.person;
  const desk = freeDesk(b);
  b.interior.add(p.root);
  p.root.position.copy(b.elevatorPoint);
  p.root.rotation.y = 0;
  p.root.scale.setScalar(0.01);
  tween(0.4, (e) => p.root.scale.setScalar(Math.max(0.01, e * (rec.small ? 1.0 : 1.25))), { easing: ease.back });
  rec.where = 'walking';
  if (!desk) {
    // sin mesa libre: se queda en el café
    p.walkTo([b.coffeePoint.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2))], () => { rec.where = 'office'; p.setPose('stand'); });
    return;
  }
  desk.takenBy = rec.id;
  rec.desk = desk;
  const mid = new THREE.Vector3(desk.aisle.x, 0, b.elevatorPoint.z);
  p.walkTo([mid, desk.aisle, desk.seat], () => {
    p.root.rotation.y = desk.yaw;
    seat(rec, b, desk);
  });
}

function leaveOffice(rec, b, then) {
  const p = rec.person;
  if (rec.desk) { rec.desk.takenBy = null; rec.desk.setStatus('idle'); }
  const desk = rec.desk;
  rec.desk = null;
  rec.where = 'walking';
  p.setPose('stand');
  const pts = [];
  if (desk) pts.push(desk.aisle.clone(), new THREE.Vector3(desk.aisle.x, 0, b.elevatorPoint.z));
  pts.push(b.elevatorPoint.clone());
  setTimeout(() => p.walkTo(pts, () => {
    tween(0.35, (e) => p.root.scale.setScalar(Math.max(0.01, (1 - e) * (rec.small ? 1.0 : 1.25))), {
      onDone: () => { p.root.parent?.remove(p.root); p.root.scale.setScalar(rec.small ? 1.0 : 1.25); then?.(); },
    });
  }), 500);
}

function houseFor(id) {
  return city.houses[hash(id) % city.houses.length];
}

function walkHome(rec, entry) {
  const p = rec.person;
  const house = houseFor(rec.id);
  const door = entry.b.door.clone().add(entry.b.group.position);
  door.y = 0.26;
  city.group.add(p.root);
  p.root.position.copy(door);
  p.root.scale.setScalar(STREET_SCALE);
  rec.where = 'street';
  streetLabel(rec, 'se va a casa');
  p.walkTo(city.walkRoute(door, entry.lot, house), () => {
    p.root.parent?.remove(p.root);
    p.root.scale.setScalar(rec.small ? 1.0 : 1.25);
    rec.label.visible = false;
    house.residents.add(rec.id);
    rec.where = 'home';
  });
}

function walkToWork(rec, entry) {
  const p = rec.person;
  const house = houseFor(rec.id);
  house.residents.delete(rec.id);
  const door = entry.b.door.clone().add(entry.b.group.position);
  door.y = 0.26;
  const route = city.walkRoute(door, entry.lot, house).reverse();
  city.group.add(p.root);
  p.root.position.copy(route[0]);
  p.root.scale.setScalar(STREET_SCALE);
  rec.where = 'street';
  streetLabel(rec, 'vuelve al trabajo');
  p.walkTo(route.slice(1), () => {
    p.root.parent?.remove(p.root);
    p.root.scale.setScalar(rec.small ? 1.0 : 1.25);
    walkToDesk(rec, entry.b);
  });
}

const STREET_SCALE = 2.2;
function streetLabel(rec, text) {
  rec.label.element.className = 'alabel street';
  rec.label.element.innerHTML = `<i></i><em>${escapeHtml(agentName(rec.id))}</em><span>${text}</span>`;
  rec.label.visible = !openId;
}

function makeAgentLabel(rec) {
  const el = document.createElement('div');
  el.className = 'alabel';
  const obj = new CSS2DObject(el);
  obj.position.set(0, 2.0, 0);
  obj.center.set(0.5, 1);
  rec.person.root.add(obj);
  return obj;
}

function updateAgentLabel(rec, a) {
  const icon = { help: '!', done: '✓', working: '', idle: '' }[a.status] || '';
  if (rec.where === 'street') return;
  rec.label.element.className = `alabel ${a.status}${rec.small ? ' small' : ''}`;
  const text = a.status === 'working' ? shortText(a.activity, rec.small ? 22 : 28) : STATUS_LABEL[a.status];
  const who = rec.small ? '' : `<em>${escapeHtml(agentName(rec.id))}</em>`;
  rec.label.element.innerHTML = `${icon ? `<b>${icon}</b>` : '<i></i>'}${who}<span>${escapeHtml(text)}</span>`;
  rec.label.visible = openId === rec.projectId && (rec.where === 'office' || rec.where === 'walking');
}

function shortText(s, n) {
  s = String(s || '').replace(/^Ha terminado: /, '✓ ');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function reconcile(state, firstLoad) {
  const projects = state.projects;
  const n = gridFor(projects.length);
  if (!city || n > city.n) buildCity(n);
  const seenAgents = new Set();
  const takenLots = new Map([...buildings].map(([id, e]) => [id, e.lot]));

  for (const project of projects) {
    const entry = ensureBuilding(project, takenLots);
    if (!entry) continue;
    updateBuildingTag(entry, project);
    const b = entry.b;
    const flat = [];
    for (const a of project.agents) {
      flat.push({ ...a, small: false });
      for (const s of a.subagents || []) {
        flat.push({ ...a, id: a.id + '/' + s.id, activity: s.activity, status: a.status === 'home' ? 'home' : 'working', idleMs: 0, small: true, parent: a.id, subagents: [] });
      }
    }
    for (const a of flat) {
      seenAgents.add(a.id);
      let rec = people.get(a.id);
      const action = poseFor(a);
      if (!rec) {
        const person = createPerson(a.id, a.provider, { small: a.small });
        rec = { id: a.id, person, projectId: project.id, where: 'none', desk: null, action, small: a.small, status: a.status };
        rec.label = makeAgentLabel(rec);
        people.set(a.id, rec);
        if (a.status === 'home') {
          if (!a.small) houseFor(a.id).residents.add(a.id);
          rec.where = 'home';
        } else if (firstLoad || !rec.everSeen) {
          const desk = freeDesk(b);
          if (desk && firstLoad) seat(rec, b, desk);
          else walkToDesk(rec, b);
        }
      } else if (rec.where === 'gone' && a.status !== 'home') {
        // su edificio se ha reconstruido
        const desk = freeDesk(b);
        if (desk) seat(rec, b, desk); else walkToDesk(rec, b);
      }
      rec.everSeen = true;
      rec.action = action;
      rec.agent = a;
      // transiciones de estado
      if (a.status === 'home' && (rec.where === 'office')) {
        leaveOffice(rec, b, () => (a.small ? (rec.where = 'gone') : walkHome(rec, entry)));
        rec.where = 'leaving';
      } else if (a.status !== 'home' && rec.where === 'home') {
        walkToWork(rec, entry);
      }
      if (rec.where === 'office' && rec.desk) {
        rec.person.setPose('sit', action);
        rec.desk.setStatus(a.status === 'done' || a.status === 'help' || a.status === 'working' ? a.status : 'idle');
      }
      if (rec.status !== a.status && !firstLoad) {
        if (a.status === 'help') ui.toast(`${project.name}: ${a.title || 'un agente'} necesita ayuda`, 'help');
        else if (a.status === 'done' && rec.status === 'working') ui.toast(`${project.name}: ${a.title || 'un agente'} ha terminado`, 'done');
      }
      rec.status = a.status;
      updateAgentLabel(rec, a);
    }
  }
  // agentes que ya no están en la lista
  for (const rec of people.values()) {
    if (seenAgents.has(rec.id)) continue;
    if (rec.where === 'office') {
      const entry = buildings.get(rec.projectId);
      rec.where = 'leaving';
      leaveOffice(rec, entry.b, () => { disposeLabels(rec.person.root); people.delete(rec.id); });
    } else if (rec.where === 'home') {
      for (const h of city.houses) h.residents.delete(rec.id);
      disposeLabels(rec.person.root);
      people.delete(rec.id);
    }
  }
  // parques en los solares libres
  const used = new Set([...buildings.values()].map((e) => lotIndexOf(e.lot)));
  city.lots.forEach((lot, i) => {
    if (!used.has(i) && !parks.has(i)) {
      const before = city.group.children.length;
      city.parkLot(lot);
      parks.set(i, city.group.children[before]);
    }
  });
  for (const h of city.houses) h.winMat.emissiveIntensity = h.residents.size ? 1.4 : 0;
  ui.render(state, openId);
  if (openId) ui.renderPanel(projects.find((p) => p.id === openId), state.now);
  document.title = (state.projects.some((p) => p.agents.some((a) => a.status === 'help')) ? '✋ ' : '') + 'Agent City';
}

function highlight(agentId, on) {
  const rec = people.get(agentId);
  if (!rec) return;
  rec.label.element.classList.toggle('hi', on);
  rec.person.root.scale.setScalar((rec.small ? 1.0 : 1.25) * (on ? 1.18 : 1));
}

// ---------- cámara: entrar y salir ----------
function moveCamera(target, zoom, dur = 1.1) {
  const t0 = controls.target.clone();
  const z0 = camera.zoom;
  tween(dur, (e) => {
    controls.target.lerpVectors(t0, target, e);
    camera.zoom = z0 + (zoom - z0) * e;
    camera.updateProjectionMatrix();
    placeCamera();
  }, { easing: ease.inOut });
}

function enterBuilding(id) {
  const entry = buildings.get(id);
  if (!entry) return;
  if (openId && openId !== id) buildings.get(openId)?.b.close();
  openId = id;
  const b = entry.b;
  const zoom = Math.min(controls.maxZoom, viewSize / (b.W * 1.2));
  const target = new THREE.Vector3(entry.lot.x, b.officeY + 1, entry.lot.z);
  // desplazar para que el edificio quede centrado en el hueco que deja el panel
  const pxToWorld = viewSize / zoom / innerHeight;
  const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
  target.addScaledVector(right, (innerWidth > 900 ? 190 : 0) * pxToWorld);
  moveCamera(target, zoom);
  setTimeout(() => b.open(azIndex), 450);
  document.body.classList.add('inside');
  if (lastState) reconcile(lastState, false);
}

function exitBuilding() {
  if (!openId) return;
  const entry = buildings.get(openId);
  openId = null;
  entry?.b.close();
  moveCamera(new THREE.Vector3(0, 0, 0), 1, 1.0);
  document.body.classList.remove('inside');
  ui.renderPanel(null);
  if (lastState) reconcile(lastState, false);
}

function rotateCamera(dir) {
  azIndex = (azIndex + dir + 4) % 4;
  const from = az;
  const to = Math.PI / 4 + azIndex * (Math.PI / 2);
  let delta = to - from;
  delta = Math.atan2(Math.sin(delta), Math.cos(delta));
  tween(0.7, (e) => { az = from + delta * e; placeCamera(); }, { easing: ease.inOut });
  if (openId) {
    const b = buildings.get(openId).b;
    b.close(() => { if (openId) b.open(azIndex); });
  }
}

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') exitBuilding();
  if (e.key === 'q' || e.key === 'Q') rotateCamera(-1);
  if (e.key === 'e' || e.key === 'E') rotateCamera(1);
});

// clic en un edificio
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
labels.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
labels.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects([...buildings.values()].map((x) => x.b.group), true);
  for (const h of hits) {
    let o = h.object;
    while (o && !o.userData.projectId) o = o.parent;
    if (o) {
      if (openId !== o.userData.projectId) enterBuilding(o.userData.projectId);
      return;
    }
  }
  if (openId) exitBuilding();
});

// ---------- día y noche ----------
function hourNow() {
  if (params.has('hour')) return Number(params.get('hour'));
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}

function applyDaylight() {
  const h = hourNow();
  // 1 = día pleno, 0 = noche
  const day = THREE.MathUtils.clamp(Math.min((h - 6) / 2, (21 - h) / 2), 0, 1);
  const night = 1 - day;
  sun.intensity = 0.35 + day * 2.1;
  sun.color.setHex(day > 0.5 ? 0xfff1dc : 0xb8c6ff);
  hemi.intensity = 0.95 + day * 0.35;
  hemi.color.setHex(day > 0.5 ? 0xdff1ff : 0x8fa2d6);
  document.body.style.setProperty('--sky1', day > 0.5 ? '#cfeaf7' : '#27335a');
  document.body.style.setProperty('--sky2', day > 0.5 ? '#f7efe2' : '#0f1530');
  document.body.classList.toggle('night', night > 0.5);
  city.bulbMat.emissiveIntensity = night * 2.2;
  for (const { b } of buildings.values()) b.setNight(night);
}

// ---------- bucle ----------
const timer = new THREE.Timer();
function frame() {
  timer.update();
  const dt = Math.min(0.05, timer.getDelta());
  const t = timer.getElapsed();
  updateTweens(dt);
  controls.update();
  if (city) city.updateCars(dt);
  for (const rec of people.values()) rec.person.update(dt, t);
  for (const { b, alert } of buildings.values()) {
    const pulse = alert ? 0.8 + Math.sin(t * 6) * 0.7 : 1.1;
    b.beaconMat.emissiveIntensity = pulse;
  }
  renderer.render(scene, camera);
  labels.render(scene, camera);
  requestAnimationFrame(frame);
}

// ---------- datos ----------
let first = true;
function onState(state) {
  lastState = state;
  reconcile(state, first);
  if (first) {
    applyDaylight();
    setInterval(applyDaylight, 60_000);
    ui.ready();
  }
  first = false;
}

function connect() {
  if (DEMO) return startDemo(onState);
  const es = new EventSource('/api/events');
  es.onmessage = (ev) => onState(JSON.parse(ev.data));
  es.onerror = () => ui.offline(true);
  es.onopen = () => ui.offline(false);
}

resize();
connect();
frame();

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
window.__agentCity = { enterBuilding, exitBuilding, rotateCamera, buildings, people };
