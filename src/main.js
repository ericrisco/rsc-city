import { icon as ico } from './icons.js';
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { T, THEMES, setTheme } from './theme.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createCity, gridFor, decorateLot } from './city.js';
import { createBuilding, FRONT, tickScreens } from './building.js';
import { createBasement, basementSize } from './basement.js';
import { createPerson, loadPeople } from './person.js';
import { updateTweens, tween, ease, rng, hash, COLORS, STATUS_LABEL } from './kit.js';
import { createUI, agentName } from './ui.js';
import { startDemo } from './demo.js';
import { createPlay } from './play.js';
import { openAgentModal, openProjectsModal, openNoteModal, closeModal, modalOpen, api } from './modals.js';
import { gatherResources, disposeResources, freeCpu, gpuBytes } from './gpu.js';
import { createWhip } from './whip.js';
import { createKill } from './kill.js';
import { createMemPanel } from './mem.js';
import { mergeStatic } from './merge.js';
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
renderer.info.autoReset = false; // se pone a cero en cada fotograma (frame): cuenta también sombras y bloom
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = T.lights.exposure ?? 1.0;
app.appendChild(renderer.domElement);

const labels = new CSS2DRenderer();
labels.setSize(innerWidth, innerHeight);
labels.domElement.className = 'labels';
app.appendChild(labels.domElement);

const scene = new THREE.Scene();
let viewSize = 90;
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 6000);
scene.add(camera);
// fondo espacial pegado a la cámara: estrellas, nebulosas y planeta
const backdrop = T.backdrop ? T.backdrop() : { group: new THREE.Group(), update() {} };
document.body.style.setProperty('background', T.css, 'important');
document.body.dataset.style = T.id;
camera.add(backdrop.group);

// bloom: todo lo que es neón brilla
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), ...(T.bloom || [0.75, 0.55, 0.92]));
composer.addPass(bloom);
composer.addPass(new OutputPass());
const ELEV = Math.atan(1 / Math.SQRT2); // isométrico de verdad (35,26°)
let azIndex = 0;
let az = Math.PI / 4;

const controls = new MapControls(camera, labels.domElement);
controls.enableRotate = false;
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.screenSpacePanning = false;
controls.minZoom = 0.45;
controls.maxZoom = 9; // se recalcula con el tamaño de la ciudad (frameHome)
controls.zoomToCursor = true;

function resize() {
  const a = innerWidth / innerHeight;
  camera.left = -viewSize * a / 2;
  camera.right = viewSize * a / 2;
  camera.top = viewSize / 2;
  camera.bottom = -viewSize / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(Math.min(2, devicePixelRatio));
  composer.setSize(innerWidth, innerHeight);
  labels.setSize(innerWidth, innerHeight);
  play?.resize();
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
// luz de estrella cálida + rebote azul del planeta + contraluz cian
const hemi = new THREE.HemisphereLight(...T.lights.hemi);
scene.add(hemi);
const rim = new THREE.DirectionalLight(...T.lights.rim);
rim.position.set(-120, 60, -160);
scene.add(rim);
const sun = new THREE.DirectionalLight(...T.lights.sun);
if (T.fog) scene.fog = new THREE.Fog(...T.fog);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
// el sol, alto (las torres de 100 plantas no tapan media ciudad) y lejos (cabe la más alta)
const SUN_DIR = new THREE.Vector3(0.35, 1.5, 0.55).normalize();
const SUN_DIST = 900;
// la caja de sombras sigue a lo que miras: de lejos, toda la ciudad; de cerca, nítidas
let shadowSpan = 0;
function aimShadows(center, span) {
  sun.target.position.copy(center).setY(0);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, SUN_DIST);
  sun.target.updateMatrixWorld();
  const sc = sun.shadow.camera;
  if (Math.abs(span - shadowSpan) > span * 0.08) {
    shadowSpan = span;
    Object.assign(sc, { left: -span, right: span, top: span, bottom: -span, near: 1, far: SUN_DIST * 2.2 });
    sc.updateProjectionMatrix();
  }
}

// ---------- estado ----------
let city = null;
const buildings = new Map(); // projectId → { b, lot, deco }
const people = new Map(); // agentId → registro
const parks = new Map(); // lotIndex → grupo
let lastState = null;
let lastRaw = null;
// lo que el usuario acaba de hacer, antes de que lo confirmen los ficheros de sesión
const summoned = new Map(); // agente → hasta cuándo vuelve a la oficina
// a casa solo los mandas tú: se recuerda aquí y vuelven solos cuando se ponen a trabajar o los llamas
const sentHome = new Set(JSON.parse(localStorage.getItem('rsc-sent-home') || '[]'));
const saveSentHome = () => localStorage.setItem('rsc-sent-home', JSON.stringify([...sentHome]));
const talking = new Set(); // agentes con un mensaje tuyo en marcha
const whipped = new Map(); // agente → hasta cuándo se le ve currando tras un latigazo
const killing = new Set(); // agentes abatidos esperando que confirmes su eliminación
const deleted = new Set();
// proyectos que has quitado de la ciudad (se guarda en el navegador)
const hiddenProjects = new Set(JSON.parse(localStorage.getItem('rsc-hidden-projects') || '[]'));
function setProjectHidden(ids, hide) {
  for (const id of [].concat(ids)) { if (hide) hiddenProjects.add(id); else hiddenProjects.delete(id); }
  localStorage.setItem('rsc-hidden-projects', JSON.stringify([...hiddenProjects]));
  if (!lastRaw) return;
  lastState = applyOverrides(lastRaw);
  reconcile({ ...lastState, filterChanged: true }, false);
}
let openId = null;

const ui = createUI({
  onOpen: (id) => enterBuilding(id),
  onClose: () => exitBuilding(),
  onRotate: (d) => rotateCamera(d),
  onZoom: (f) => { tween(0.35, (e, k) => {}, {}); camera.zoom = THREE.MathUtils.clamp(camera.zoom * f, controls.minZoom, controls.maxZoom); camera.updateProjectionMatrix(); },
  onHover: (agentId, on) => highlight(agentId, on),
  onBrain: () => enterBasement(),
  onLeaveBrain: () => exitBasement(),
  onProjects: () => showProjects(),
  onAgent: (id) => openAgent(id),
  onSummon: (id) => summon(id, true),
  onSendHome: (id) => sendHome(id),
  onNewAgent: () => { const p = currentProject(); if (p) newAgent(p); },
  onHide: (id) => { const p = lastState?.projects.find((x) => x.id === id); setProjectHidden(id, true); if (p) ui.toast(`${p.name} fuera de la ciudad · «Filtrar» para recuperarlo`, 'done'); },
  onStyle: (id) => { fader.classList.add('on'); setTimeout(() => setTheme(id), 380); },
  onPlay: () => togglePlay(),
  themes: THEMES,
  style: T.id,
  demo: DEMO,
});

// ---------- modo juego ----------
let play = null;
// botón «Páramo»: entra a jugar directamente en el mundo aparte
const paramoBtn = document.createElement('button');
paramoBtn.className = 'card paramobtn';
paramoBtn.title = 'Mundo aparte: desierto, bandas y chatarra (dentro del juego, N va y vuelve)';
paramoBtn.innerHTML = `<span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 20h20"/><path d="M4 20l4-7 3 4 3-6 6 9"/><circle cx="17" cy="5" r="2"/></svg></span><b>Páramo</b><small>N</small>`;
paramoBtn.addEventListener('click', () => {
  if (!play || play.active) return;
  closeModal();
  if (openId || underground) { exitBuilding(); setTimeout(() => play.start({ world: 'wasteland' }), 1200); }
  else play.start({ world: 'wasteland' });
});
document.body.appendChild(paramoBtn);

// panel «Memoria» + selector de vecinos: al cambiarlo se rehace la ciudad (fuera de la oficina y del juego)
let forceRebuild = false;
const PER_NEIGHBOR = 0.27 * 1048576; // medido (22/12): cada vecino animado suma ~0,27 MB de JavaScript; la gráfica comparte su malla
createMemPanel({
  renderer, scene, api, demo: DEMO,
  info: () => (city?.life ? { count: city.life.count, bytes: city.life.count * PER_NEIGHBOR } : null),
  onLife: () => {
    if (!lastState || play?.active) return;
    if (openId || underground) exitBuilding();
    forceRebuild = true;
    reconcile({ ...lastState, filterChanged: true }, false);
    ui.toast('Vecinos cambiados · ciudad rehecha', 'done');
  },
});

function togglePlay() {
  if (!play) return;
  if (!play.active && (openId || underground)) { exitBuilding(); setTimeout(() => play.start(), 1200); return; }
  closeModal();
  play.toggle();
}

// ---------- acciones sobre agentes ----------
function applyOverrides(state) {
  const now = Date.now();
  return {
    ...state,
    hiddenCount: state.projects.filter((p) => hiddenProjects.has(p.id)).length,
    projects: state.projects.filter((p) => !hiddenProjects.has(p.id)).map((p) => ({
      ...p,
      agents: p.agents.filter((a) => !deleted.has(a.id)).map((a) => {
        if (talking.has(a.id)) return { ...a, status: 'working', activity: 'Hablando contigo', idleMs: 0 };
        if ((whipped.get(a.id) || 0) > now && a.status !== 'working') return { ...a, status: 'working', activity: 'Se pone las pilas tras el latigazo', idleMs: 0 };
        if ((summoned.get(a.id) || 0) > now && a.status === 'home') return { ...a, status: 'idle', activity: 'Le has llamado: vuelve a su mesa' };
        if (sentHome.has(a.id)) {
          // se ha puesto a trabajar (le has escrito): vuelve. En la demo trabajan solos al azar: ahí solo vuelve si le llamas
          if (!DEMO && (a.status === 'working' || a.status === 'help')) { sentHome.delete(a.id); saveSentHome(); return a; }
          return { ...a, status: 'home', activity: 'En casa: le mandaste tú' };
        }
        if (a.status === 'home') return { ...a, status: 'idle' }; // nadie se va a casa por su cuenta
        return a;
      }),
    })),
  };
}

function refreshView() {
  if (!lastRaw) return;
  lastState = applyOverrides(lastRaw);
  reconcile(lastState, false);
}

function findAgent(id) {
  const base = String(id).split('/')[0];
  for (const p of lastState?.projects || []) for (const a of p.agents) if (a.id === base) return { agent: a, project: p };
  return null;
}

function openAgent(id) {
  const f = findAgent(id);
  if (!f) return;
  openAgentModal(f.agent, f.project, {
    demo: DEMO,
    toast: (t, k) => ui.toast(t, k),
    onSummon: (aid) => summon(aid, false),
    onSendHome: (aid) => sendHome(aid),
    onBusy: (aid, on) => { if (!aid) return; if (on) talking.add(aid); else talking.delete(aid); refreshView(); },
    onDeleted: (aid, trash) => {
      deleted.add(aid);
      ui.toast(`${agentName(aid)} borrado${trash ? ' · está en ~/.rsc-city/papelera' : ''}`, 'done');
      refreshView();
    },
  });
}

// ---------- modo látigo ----------
// Dentro de una empresa, con el látigo (botón o tecla L), un clic en un agente parado
// le da un latigazo y le manda un mensaje de verdad para que siga con su tarea.
const whip = createWhip({ scene, camera, onToggle: (on) => { if (on) kill?.setOn(false); ui.toast(on ? 'Modo látigo: haz clic en un agente parado' : 'Látigo guardado', 'done'); } });
// modo pistola: un disparo a un agente lo mata y pregunta si lo eliminamos de verdad
const kill = createKill({ scene, camera, onToggle: (on) => { if (on) whip.setOn(false); ui.toast(on ? 'Modo pistola: haz clic en un agente para eliminarlo' : 'Pistola guardada', on ? 'help' : 'done'); } });
let whipShown = false;
const WHIP_TEXT = () => localStorage.getItem('rsc-whip-text') || 'Continúa con lo que estabas haciendo hasta terminarlo.';
function whipAgent(id, { from = null } = {}) {
  const f = findAgent(id);
  const rec = people.get(id) || people.get(String(id).split('/')[0]);
  if (!f || !rec) return;
  const { agent, project } = f;
  const name = agentName(agent.id);
  if (agent.status === 'working' || talking.has(agent.id)) {
    whip.lash(rec.person, { from, text: '¡Ya curra!', onCrack: () => rec.person.playOnce?.('hit', { upper: true }) });
    ui.toast(`${name} ya está trabajando: no hace falta`, 'done');
    return;
  }
  if (agent.status === 'help') {
    whip.lash(rec.person, { from, text: '¡Ay!', onCrack: () => rec.person.playOnce?.('hit', { upper: true }) });
    ui.toast(`${name} espera tu respuesta: ábrelo y contéstale`, 'help');
    return;
  }
  if (agent.status === 'home') return;
  whip.lash(rec.person, {
    from,
    text: '¡ZAS!',
    onCrack: () => {
      rec.person.playOnce?.('hit', { upper: true });
      whipped.set(agent.id, Date.now() + (DEMO ? 25_000 : 45_000));
      refreshView();
      ui.toast(`${name} vuelve al trabajo`, 'done');
      if (!DEMO) sendWhip(agent, project).catch((err) => { whipped.delete(agent.id); refreshView(); ui.toast(`No he podido mandarle el mensaje: ${err.message || err}`, 'help'); });
    },
  });
}
async function killAgent(id) {
  const f = findAgent(id);
  const rec = people.get(id) || people.get(String(id).split('/')[0]);
  if (!f || !rec || killing.has(rec.id) || rec.person.dead) return;
  const { agent } = f;
  killing.add(rec.id);
  kill.shoot(rec.person);
  rec.person.die?.();
  await new Promise((r) => setTimeout(r, 1100)); // que se vea caer antes de preguntar
  const gone = await confirmDelete(agent);
  if (!gone) {
    // perdonado (o no se pudo borrar): se levanta y vuelve a lo suyo
    rec.person.restore?.();
    killing.delete(rec.id);
    rec.person.setPose('sit', rec.action);
    refreshView();
    return;
  }
  killing.delete(rec.id);
  refreshView();
}

// la ventana de «¿seguro?» y, si dices que sí, el borrado de verdad. Devuelve si se ha ido
async function confirmDelete(agent) {
  const name = agentName(agent.id);
  const yes = await kill.confirmKill({ name, prompt: agent.prompt || agent.title || '', working: agent.status === 'working' });
  if (!yes) { ui.toast(`${name} ha resucitado`, 'done'); return false; }
  try {
    let trash = null;
    if (!DEMO) trash = (await (await api('/api/agent/delete', { provider: agent.provider || 'claude', id: agent.id })).json()).trash;
    deleted.add(agent.id);
    ui.toast(`${name} eliminado${trash ? ' · su sesión está en ~/.rsc-city/papelera' : ''}`, 'done');
    return true;
  } catch (err) {
    ui.toast(`No he podido eliminarlo: ${err.message || err}`, 'help');
    return false;
  }
}

// los agentes que bajan a la calle en el modo juego (los subagentes se quedan dentro)
function streetAgents() {
  const out = [];
  for (const p of lastState?.projects || []) for (const a of p.agents || []) {
    if (String(a.id).includes('/') || deleted.has(a.id) || a.status === 'home') continue; // los que están en casa no bajan
    out.push({ id: a.id, provider: a.provider || 'claude', name: agentName(a.id), projectId: p.id, prompt: a.prompt, title: a.title, status: a.status });
  }
  return out;
}

// le manda el mensaje en su sesión, como si se lo escribieras tú; la respuesta se deja correr
async function sendWhip(agent, project) {
  const provider = agent.provider || 'claude';
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('rsc-prefs-' + provider) || '{}'); } catch {}
  const rid = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const res = await api('/api/agent/send', { rid, provider, id: agent.id, project: project.path, cwd: agent.cwd, text: WHIP_TEXT(), ...prefs, fresh: false, fork: false });
  if (!res.ok) throw new Error(res.statusText || 'error');
  const reader = res.body?.getReader();
  if (!reader) return;
  for (;;) { const { done } = await reader.read(); if (done) break; }
}

function newAgent(project) {
  openAgentModal(null, project, { demo: DEMO, toast: (t, k) => ui.toast(t, k) });
}

function sendHome(id) {
  const f = findAgent(id);
  if (!f || !['idle', 'done'].includes(f.agent.status)) return;
  sentHome.add(f.agent.id); saveSentHome();
  ui.toast(`${agentName(f.agent.id)} se va a casa`, 'done');
  refreshView();
}

function summon(id, andOpen) {
  const f = findAgent(id);
  if (!f) return;
  if (sentHome.delete(f.agent.id)) saveSentHome();
  summoned.set(f.agent.id, Date.now() + 10 * 60_000);
  if (f.agent.status === 'home') ui.toast(`${agentName(f.agent.id)} vuelve a ${f.project.name}`, 'done', 'call');
  if (openId !== f.project.id) enterBuilding(f.project.id);
  refreshView();
  if (andOpen) setTimeout(() => openAgent(f.agent.id), 300);
}

function showProjects() {
  if (!lastState) return;
  openProjectsModal(lastRaw, { demo: DEMO, hidden: hiddenProjects, onToggle: (ids, hide) => setProjectHidden(ids, hide), onGo: (id) => enterBuilding(id), onNewAgent: (p) => newAgent(p), toast: (t, k) => ui.toast(t, k) });
}

// lo que se quita de la ciudad (torres viejas, decorados, la ciudad entera al rehacerla) sale de la
// tarjeta gráfica en cuanto deja de usarse; se espera un instante por si lo nuevo comparte piezas
const retiring = new Set();
let retireT = 0;
function retire(root) {
  if (!root) return;
  gatherResources(root, retiring);
  if (!retireT) retireT = setTimeout(() => { retireT = 0; disposeResources(retiring, gatherResources(scene)); retiring.clear(); }, 0);
}

function buildCity(n) {
  if (city) retire(city.group);
  for (const { b, deco, basement } of buildings.values()) { retire(b.group); retire(deco); if (basement) { scene.remove(basement.group); basement.dispose(); } }
  if (city) scene.remove(city.group);
  for (const { b, deco } of buildings.values()) { scene.remove(b.group); disposeLabels(b.group); deco && city?.group.remove(deco); }
  buildings.clear();
  parks.clear();
  for (const p of people.values()) { p.person.root.parent?.remove(p.person.root); disposeLabels(p.person.root); }
  people.clear();
  city = createCity(n, { maxFloors });
  scene.add(city.group);
  homeH = 0;
  frameHome(true);
}

// encuadre de inicio: toda la ciudad y la torre más alta, vistas en isométrico
let homeH = 0;
const homeTarget = new THREE.Vector3(0, 8, 0);
function frameHome(force = false) {
  if (!city) return;
  const tops = [...buildings.values()].map((e) => [e.lot.x, e.b.height + 3, e.lot.z]);
  const maxH = Math.max(0, ...tops.map((t) => t[1]));
  if (!force && Math.abs(maxH - homeH) < 2) return;
  homeH = maxH;
  const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
  const view = new THREE.Vector3(Math.sin(az) * Math.cos(ELEV), Math.sin(ELEV), Math.cos(az) * Math.cos(ELEV)); // hacia la cámara
  const up = new THREE.Vector3().crossVectors(view, right).normalize();
  const pts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push(new THREE.Vector3(sx * city.sw / 2, 0, sz * city.sd / 2));
  for (const [x, y, z] of tops) pts.push(new THREE.Vector3(x, y, z));
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { const a = p.dot(right), b = p.dot(up); x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); }
  const aspect = innerWidth / innerHeight;
  // margen: arriba va la barra de estado y la etiqueta de la torre más alta
  const padTop = (y1 - y0) * 0.16, padBot = (y1 - y0) * 0.03;
  y1 += padTop; y0 -= padBot;
  viewSize = Math.max(y1 - y0, (x1 - x0) / aspect) * 1.03;
  // el centro del encuadre, llevado por la línea de mirada hasta y = 8
  const c = right.clone().multiplyScalar((x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
  c.addScaledVector(view, (8 - c.y) / view.y);
  homeTarget.copy(c);
  controls.maxZoom = Math.max(9, viewSize / 7);
  if (force || (!openId && !underground && !play?.active)) {
    controls.target.copy(homeTarget);
    camera.zoom = 1;
  }
  resize();
  placeCamera();
}
let maxFloors = 6;

// CSS2DRenderer no borra del DOM las etiquetas de objetos quitados de la escena
function disposeLabels(obj) {
  obj.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
}

function lotIndexOf(lot) { return city.lots.indexOf(lot); }

// una mesa por agente del proyecto (también los que están en casa: su mesa les espera)
function deskCount(project) {
  return project.agents.length;
}

function ensureBuilding(project, takenLots) {
  let entry = buildings.get(project.id);
  const need = deskCount(project);
  const changed = entry && (entry.floors !== project.floors || need !== entry.b.desks.length || !!entry.basement !== !!project.brain);
  if (changed && openId !== project.id) {
    // reconstruir con el tamaño nuevo, las personas se recolocan solas
    for (const rec of people.values()) {
      if (rec.projectId === project.id && ['office', 'walking', 'leaving'].includes(rec.where)) {
        rec.person.root.parent?.remove(rec.person.root);
        rec.person.path = null; rec.person.onArrive = null;
        rec.where = 'gone'; rec.desk = null;
      }
    }
    scene.remove(entry.b.group);
    disposeLabels(entry.b.group);
    if (entry.basement) { scene.remove(entry.basement.group); entry.basement.dispose(); }
    city.group.remove(entry.deco);
    retire(entry.b.group); retire(entry.deco);
    entry = null;
    buildings.delete(project.id);
  }
  // el cerebro ha crecido (o menguado) mucho: se rehace solo la sala, a su nueva medida
  if (entry?.basement && project.brain && !(underground && openId === project.id) && Math.abs(basementSize(entry.b.W, project.brain.notes || 0) - entry.basement.inner) > 4) {
    scene.remove(entry.basement.group); entry.basement.dispose(); retire(entry.basement.group);
    entry.basement = createBasement(entry.b.W, project.brain.notes || 0);
    entry.basement.group.position.set(entry.lot.x, 0.26, entry.lot.z);
    entry.basement.group.visible = false;
    scene.add(entry.basement.group);
    entry.graphData = null;
  }
  if (entry) return entry;
  let lot = takenLots.get(project.id);
  if (!lot) {
    const used = new Set([...buildings.values()].map((e) => e.lot));
    lot = city.lots.find((l) => !used.has(l));
    if (!lot) return null;
  }
  const idx = lotIndexOf(lot);
  if (parks.has(idx)) { city.group.remove(parks.get(idx)); retire(parks.get(idx)); parks.delete(idx); }
  const b = createBuilding(project, need);
  b.group.position.set(lot.x, 0.26, lot.z);
  scene.add(b.group);
  b.group.updateMatrixWorld(true);
  const deco = decorateLot(city.group, lot, b.W, rng(hash(project.id) + 3));
  if (deco) { mergeStatic(deco, { canonical: true }); freeCpu(deco); } // decoración estática del solar → pocas llamadas de dibujo
  freeCpu(b.group);
  const tag = makeBuildingTag(project);
  tag.position.set(0, b.height + 1.2, 0);
  b.group.add(tag);
  let basement = null;
  if (project.brain) {
    basement = createBasement(b.W, project.brain.notes || 0);
    basement.group.position.set(lot.x, 0.26, lot.z);
    basement.group.visible = false;
    scene.add(basement.group);
  }
  entry = { b, lot, deco, floors: project.floors, tag, basement };
  buildings.set(project.id, entry);
  return entry;
}

// los subagentes trabajan de pie junto a la mesa de su agente
function handleSubagent(a, rec, b, projectId) {
  if (!rec) {
    const person = createPerson(a.id, a.provider, { small: true });
    person.root.userData.agentId = a.parent;
    rec = { id: a.id, person, projectId, where: 'none', desk: null, small: true, parentId: a.parent, status: a.status };
    rec.label = makeAgentLabel(rec);
    people.set(a.id, rec);
  }
  rec.agent = a;
  const parent = people.get(a.parent);
  const desk = parent?.where === 'office' ? parent.desk : null;
  const p = rec.person;
  if (rec.where !== 'office' || rec.anchor !== desk) {
    b.interior.add(p.root);
    if (desk) {
      // varios subagentes: a la derecha, a la izquierda y detrás
      const sibs = [...people.values()].filter((r) => r.small && r.parentId === a.parent);
      const k = Math.max(0, sibs.indexOf(rec)) % 4;
      const spots = [[0.85, 0.25, -0.7], [-0.85, 0.25, 0.7], [0.45, -0.75, -0.3], [-0.45, -0.75, 0.3]];
      const [ox, oz, turn] = spots[k];
      const off = new THREE.Vector3(ox, 0, oz).applyAxisAngle(new THREE.Vector3(0, 1, 0), desk.yaw);
      p.root.position.copy(desk.seat).add(off);
      p.root.rotation.y = desk.yaw + turn;
    } else {
      p.root.position.copy(b.coffeePoint).add(new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5));
    }
    p.root.scale.setScalar(0.01);
    tween(0.4, (e) => p.root.scale.setScalar(Math.max(0.01, e)), { easing: ease.back });
    p.setPose('stand');
    rec.where = 'office';
    rec.anchor = desk;
  }
  rec.status = a.status;
  updateAgentLabel(rec, a);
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
  const loc = !project.loc ? '' : `<span class="bloc">${fmtLoc(project.loc)}</span>`;
  const brain = project.brain ? `<span class="bbrain" title="Tiene cerebro RSC">${ico('brain', { size: 12 })}</span>` : '';
  entry.tag.element.innerHTML = `${brain}<span class="bname">${escapeHtml(project.name)}</span>${loc}${chips}`;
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

// su casa: una de las más cercanas a su torre (con la ciudad grande, una al azar quedaba a minutos andando)
const homeOf = new Map();
function houseFor(id) {
  const had = homeOf.get(id);
  if (had && city.houses.includes(had)) return had;
  const rec = people.get(id);
  const lot = rec && buildings.get(rec.projectId)?.lot;
  let list = city.houses;
  if (lot) list = [...city.houses].sort((a, b) => Math.hypot(a.door.x - lot.x, a.door.z - lot.z) - Math.hypot(b.door.x - lot.x, b.door.z - lot.z)).slice(0, 8);
  const h = list[hash(id) % list.length];
  homeOf.set(id, h);
  return h;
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
  rec.goingHome = true;
  streetLabel(rec, 'se va a casa');
  p.walkTo(city.walkRoute(door, entry.lot, house), () => {
    rec.goingHome = false;
    p.root.parent?.remove(p.root);
    p.root.scale.setScalar(rec.small ? 1.0 : 1.25);
    rec.label.visible = false;
    house.residents.add(rec.id);
    rec.where = 'home';
  });
}

// midway = iba a casa y se ha puesto a trabajar: da la vuelta desde donde está
function walkToWork(rec, entry, midway = false) {
  const p = rec.person;
  const house = houseFor(rec.id);
  house.residents.delete(rec.id);
  rec.goingHome = false;
  const door = entry.b.door.clone().add(entry.b.group.position);
  door.y = 0.26;
  let route = city.walkRoute(door, entry.lot, house).reverse();
  if (midway) {
    const here = p.root.position;
    let k = 0, bd = Infinity;
    route.forEach((pt, i) => { const d = pt.distanceTo(here); if (d < bd) { bd = d; k = i; } });
    route = [here.clone(), ...route.slice(k + 1)];
  }
  city.group.add(p.root);
  p.root.position.copy(route[0]);
  p.root.scale.setScalar(STREET_SCALE);
  rec.where = 'street';
  const base = p.walkSpeed;
  const hurry = (summoned.get(rec.id) || 0) > Date.now();
  if (hurry) p.walkSpeed = base * 5; // le has llamado: viene corriendo
  streetLabel(rec, hurry ? ico('call', { size: 11 }) + ' viene corriendo' : 'vuelve al trabajo');
  p.walkTo(route.slice(1), () => {
    p.walkSpeed = base;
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
  el.addEventListener('click', (e) => { e.stopPropagation(); openAgent(rec.id); });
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
  const subs = a.subagents?.length || 0;
  rec.label.element.innerHTML = `${icon ? `<b>${icon}</b>` : '<i></i>'}${who}<span>${escapeHtml(text)}</span>${subs ? `<u title="Subagentes: una pantalla más cada uno">${ico('screen', { size: 11 })} ${subs}</u>` : ''}`;
  rec.label.visible = openId === rec.projectId && (rec.where === 'office' || rec.where === 'walking');
}

function shortText(s, n) {
  s = String(s || '').replace(/^Ha terminado: /, '✓ ');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function removeBuilding(id) {
  const entry = buildings.get(id);
  if (!entry) return;
  if (openId === id) { openId = null; document.body.classList.remove('inside'); ui.renderPanel(null); }
  scene.remove(entry.b.group);
  disposeLabels(entry.b.group);
  if (entry.basement) { scene.remove(entry.basement.group); entry.basement.dispose(); }
  city.group.remove(entry.deco);
  retire(entry.b.group); retire(entry.deco);
  buildings.delete(id);
  for (const rec of [...people.values()]) {
    if (rec.projectId !== id) continue;
    rec.person.root.parent?.remove(rec.person.root);
    disposeLabels(rec.person.root);
    for (const h of city.houses) h.residents.delete(rec.id);
    people.delete(rec.id);
  }
}

function reconcile(state, firstLoad) {
  const projects = state.projects;
  const n = gridFor(projects.length);
  maxFloors = Math.max(0, ...projects.map((p) => p.floors ?? 0));
  if (!city || forceRebuild || n > city.coreN || (n < city.coreN && state.filterChanged)) { forceRebuild = false; buildCity(n); firstLoad = true; }
  // torres de proyectos que ya no están (filtrados u olvidados)
  const ids = new Set(projects.map((p) => p.id));
  for (const id of [...buildings.keys()]) if (!ids.has(id)) removeBuilding(id);
  const seenAgents = new Set();
  const takenLots = new Map([...buildings].map(([id, e]) => [id, e.lot]));

  for (const project of projects) {
    const entry = ensureBuilding(project, takenLots);
    if (!entry) continue;
    updateBuildingTag(entry, project);
    const b = entry.b;
    const flat = [];
    for (const a of project.agents) flat.push({ ...a, small: false });
    for (const a of flat) {
      seenAgents.add(a.id);
      let rec = people.get(a.id);
      const action = poseFor(a);
      if (!rec) {
        const person = createPerson(a.id, a.provider, { small: a.small });
        person.root.userData.agentId = a.id;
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
      } else if (rec.where === 'gone') {
        // su edificio se ha reconstruido
        if (a.status === 'home') { houseFor(a.id).residents.add(a.id); rec.where = 'home'; }
        else { const desk = freeDesk(b); if (desk) seat(rec, b, desk); else walkToDesk(rec, b); }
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
      } else if (a.status !== 'home' && rec.where === 'street' && rec.goingHome) {
        walkToWork(rec, entry, true); // iba a casa y vuelve a trabajar: media vuelta
      }
      if (rec.where === 'office' && rec.desk && !killing.has(rec.id)) {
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
    // subagentes = pantallas extra en la mesa de su agente
    for (const d of b.desks) {
      const owner = d.takenBy && people.get(d.takenBy);
      d.setSubs(owner && owner.where === 'office' && owner.desk === d && owner.status !== 'home' ? owner.agent?.subagents || [] : []);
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
      parks.set(i, city.parkLot(lot));
    }
  });
  for (const h of city.houses) h.winMat.emissiveIntensity = h.residents.size ? 1.4 : nightGlow * 0.5;
  frameHome();
  ui.render(state, openId);
  if (underground) renderBrainPanel();
  else if (openId) ui.renderPanel(projects.find((p) => p.id === openId), state.now);
  document.title = (state.projects.some((p) => p.agents.some((a) => a.status === 'help')) ? '(!) ' : '') + 'RSC City';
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

// ---------- sótano: el cerebro ----------
let underground = false;
let hoveredNote = null;
const fader = document.createElement('div');
fader.className = 'fader';
document.body.appendChild(fader);

function fade(mid) {
  fader.classList.add('on');
  setTimeout(() => { mid(); requestAnimationFrame(() => fader.classList.remove('on')); }, 420);
}

function currentProject() {
  return lastState?.projects.find((p) => p.id === openId);
}

function renderBrainPanel() {
  const entry = buildings.get(openId);
  ui.renderBrain(currentProject(), entry?.basement?.stats(), hoveredNote);
}

async function loadGraph(entry, project) {
  if (entry.basement.hasGraph()) return;
  let data;
  if (DEMO) data = demoBrain(project);
  else {
    const res = await fetch(`/api/brain?project=${encodeURIComponent(project.path)}`);
    if (!res.ok) return;
    data = await res.json();
  }
  entry.basement.setGraph(data);
  entry.graphData = data;
  renderBrainPanel();
}

function enterBasement() {
  const entry = buildings.get(openId);
  if (!entry?.basement || underground) return;
  const project = currentProject();
  fade(() => {
    underground = true;
    document.body.classList.add('underground');
    city.group.visible = false;
    for (const e of buildings.values()) e.b.group.visible = false;
    entry.basement.group.visible = true;
    entry.basement.setCut(FRONT[azIndex], 1);
    controls.target.set(entry.lot.x, 0.26 - entry.basement.H * 0.55, entry.lot.z);
    camera.zoom = Math.min(controls.maxZoom, viewSize / (entry.basement.inner * 1.35));
    const pxToWorld = viewSize / camera.zoom / innerHeight;
    controls.target.addScaledVector(new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), (innerWidth > 900 ? 190 : 0) * pxToWorld);
    camera.updateProjectionMatrix();
    placeCamera();
    renderBrainPanel();
    loadGraph(entry, project);
  });
}

function exitBasement(then) {
  if (!underground) return then?.();
  const entry = buildings.get(openId);
  fade(() => {
    underground = false;
    hoveredNote = null;
    document.body.classList.remove('underground');
    city.group.visible = true;
    for (const e of buildings.values()) e.b.group.visible = true;
    if (entry?.basement) entry.basement.group.visible = false;
    if (entry) {
      const zoom = Math.min(controls.maxZoom, viewSize / (entry.b.W * 1.2));
      const target = new THREE.Vector3(entry.lot.x, entry.b.officeY + 1, entry.lot.z);
      target.addScaledVector(new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), (innerWidth > 900 ? 190 : 0) * (viewSize / zoom / innerHeight));
      controls.target.copy(target);
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      placeCamera();
    }
    if (lastState) reconcile(lastState, false);
    then?.();
  });
}

// grafo inventado para el modo demo
function demoBrain(project) {
  const folders = ['producto', 'decisiones', 'arquitectura', 'clientes', 'investigacion'];
  const words = ['Pagos', 'Onboarding', 'API', 'Facturas', 'Roadmap', 'Stripe', 'Seguridad', 'Postgres', 'Precios', 'Soporte', 'Métricas', 'Login', 'Emails', 'Deploy', 'Tests'];
  const r = rng(hash(project.id));
  const notes = Array.from({ length: 160 }, (_, i) => ({
    id: 'n' + i, title: `${words[i % words.length]} ${Math.floor(i / words.length) + 1}`,
    folder: folders[Math.floor(r() * folders.length)], mtime: Date.now() - r() * 20 * 86400000,
    excerpt: 'Nota de ejemplo del cerebro del proyecto: decisiones, aprendizajes y contexto que los agentes leen antes de trabajar.', degree: 0,
  }));
  const links = [];
  for (let i = 1; i < notes.length; i++) {
    links.push(['n' + i, 'n' + Math.floor(r() * Math.min(i, 12))]);
    if (r() < 0.6) links.push(['n' + i, 'n' + Math.floor(r() * i)]);
  }
  for (const [a, b] of links) { notes[+a.slice(1)].degree++; notes[+b.slice(1)].degree++; }
  return { notes, links };
}

function exitBuilding() {
  if (!openId) return;
  if (underground) return exitBasement(() => exitBuilding());
  const entry = buildings.get(openId);
  openId = null;
  entry?.b.close();
  moveCamera(homeTarget.clone(), 1, 1.0);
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
  if (underground) buildings.get(openId)?.basement?.setCut(FRONT[azIndex], 1);
  else if (openId) {
    const b = buildings.get(openId).b;
    b.close(() => { if (openId) b.open(azIndex); });
  }
}

addEventListener('keydown', (e) => {
  if (play?.active) { if (e.key === 'Escape' || e.key === 'g' || e.key === 'G') play.stop(); return; }
  if ((e.key === 'g' || e.key === 'G') && !modalOpen() && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { togglePlay(); return; }
  if (e.key === 'Escape') { if (closeModal()) return; if (underground) exitBasement(); else exitBuilding(); return; }
  if (modalOpen() || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'p' || e.key === 'P') showProjects();
  if (e.key === 'q' || e.key === 'Q') rotateCamera(-1);
  if (e.key === 'e' || e.key === 'E') rotateCamera(1);
  if ((e.key === 'l' || e.key === 'L') && openId && !underground) whip.setOn(!whip.on);
  if ((e.key === 'k' || e.key === 'K') && openId && !underground) kill.setOn(!kill.on);
});

// clic en un edificio
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
labels.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
labels.domElement.addEventListener('pointerup', (e) => {
  if (play?.active) return;
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  if (e.target.closest?.('.alabel, .btag')) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (underground) {
    const entry = buildings.get(openId);
    const note = entry?.basement?.pick(ray);
    if (note) openNoteModal(currentProject(), note.id, { demo: DEMO, graph: entry.graphData });
    return;
  }
  if (openId) {
    // clic en una persona de la oficina abierta: hablar con ella
    const roots = [...people.values()].filter((r) => r.projectId === openId && r.person.root.visible && r.where !== 'home').map((r) => r.person.root);
    for (const h of ray.intersectObjects(roots, true)) {
      let o = h.object;
      while (o && !o.userData.agentId) o = o.parent;
      if (o) { if (kill.on) killAgent(o.userData.agentId); else if (whip.on) whipAgent(o.userData.agentId); else openAgent(o.userData.agentId); return; }
    }
  }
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

// notas del cerebro bajo el ratón
labels.domElement.addEventListener('pointermove', (e) => {
  if (!underground) return;
  const entry = buildings.get(openId);
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const note = entry?.basement?.pick(ray);
  labels.domElement.style.cursor = note ? 'pointer' : '';
  if (note && note.id !== hoveredNote?.id) { hoveredNote = note; renderBrainPanel(); }
});

// ---------- día y noche ----------
function hourNow() {
  if (params.has('hour')) return Number(params.get('hour'));
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}

// de noche: menos sol, cielo oscuro y ventanas encendidas (torres, bloques y casas). En el espacio
// la luz es constante. ?hour=22 fuerza una hora.
let nightGlow = 0; // 0 = día, 1 = noche cerrada
const baseLights = { sun: sun.intensity, hemi: hemi.intensity, rim: rim.intensity };
function applyDaylight() {
  if (T.id === 'space') return;
  const h = hourNow();
  // amanece de 6 a 8, anochece de 19 a 21
  const day = h < 6 || h > 21 ? 0 : h < 8 ? (h - 6) / 2 : h > 19 ? 1 - (h - 19) / 2 : 1;
  nightGlow = 1 - day;
  sun.intensity = baseLights.sun * (0.12 + 0.88 * day);
  hemi.intensity = baseLights.hemi * (0.35 + 0.65 * day);
  rim.intensity = baseLights.rim * (0.6 + 0.4 * day);
  document.body.classList.toggle('night', nightGlow > 0.5);
  if (nightGlow > 0.02) document.body.style.setProperty('background', `linear-gradient(rgba(6, 10, 28, ${0.82 * nightGlow}), rgba(10, 14, 34, ${0.7 * nightGlow})), ${T.css}`, 'important');
  else document.body.style.setProperty('background', T.css, 'important');
  applyWindows();
}
function applyWindows() {
  const k = nightGlow;
  const lit = new Set(city?.lit || []);
  for (const { b } of buildings.values()) for (const m of b.windowsLit) lit.add(m);
  for (const m of lit) {
    if (!m.emissive) continue;
    m.userData.dayEI ??= m.emissiveIntensity;
    m.emissiveIntensity = m.userData.dayEI + k * Math.max(0.9, 1.6 - m.userData.dayEI);
  }
}

// ---------- bucle ----------
const timer = new THREE.Timer();
function frame() {
  renderer.info.reset();
  timer.update();
  const dt = Math.min(0.05, timer.getDelta());
  const t = timer.getElapsed();
  updateTweens(dt);
  if (play?.active) play.update(dt, t); else controls.update();
  if (city) {
    city.updateCars(dt);
    city.life?.update(dt, t, { zoom: camera.zoom, playing: !!play?.active, cam: play?.active ? play.camera.position : null });
  }
  // sombras: siguen a lo que miras (en el modo juego, las mueve play.js)
  if (!play?.active && city) aimShadows(controls.target, THREE.MathUtils.clamp((viewSize / camera.zoom) * 0.8, 40, city.size * 0.75));
  tickScreens(dt);
  for (const rec of people.values()) rec.person.update(dt, t);
  if (underground) buildings.get(openId)?.basement?.update(dt, t);
  for (const { b, alert } of buildings.values()) {
    const pulse = alert ? 0.8 + Math.sin(t * 6) * 0.7 : 1.1;
    b.beaconMat.emissiveIntensity = pulse;
  }
  if (!play?.active) backdrop.update(dt, camera.zoom, viewSize / 2);
  whip.update(dt);
  kill.update(dt);
  const whipShow = !!openId && !underground && !play?.active;
  if (whipShow !== whipShown) { whipShown = whipShow; whip.shown(whipShow); kill.shown(whipShow); }
  composer.render();
  labels.render(scene, play?.active ? play.camera : camera);
  requestAnimationFrame(frame);
}

// ---------- datos ----------
let first = true, buildingsBuilt = -1;
function onState(state) {
  lastRaw = state;
  for (const [id, until] of summoned) if (until < Date.now()) summoned.delete(id);
  state = applyOverrides(state);
  lastState = state;
  reconcile(state, first);
  if (first || buildingsBuilt !== buildings.size) { buildingsBuilt = buildings.size; applyDaylight(); }
  if (first) {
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

play = createPlay({
  scene, renderPass, labels: labels.domElement, backdrop, orthoCamera: camera, T,
  renderer, bloom, hemi, rim, sun, // el Páramo cambia exposición, bloom y luces (y las devuelve al volver)
  getCity: () => city, getBuildings: () => buildings, getParks: () => parks,
  onStart: () => { controls.enabled = false; city?.life?.setPlay(true); },
  onStop: () => { controls.enabled = true; city?.life?.setPlay(false); placeCamera(); },
  onEnterBuilding: (id) => enterBuilding(id),
  getAgents: streetAgents,
  // dentro de una empresa en el modo juego: los agentes de su oficina y el latigazo desde tu mano
  getOfficeAgents: (pid) => [...people.values()].filter((r) => r.projectId === pid && ['office', 'walking'].includes(r.where) && !r.small && r.person.root.visible).map((r) => ({ id: r.id, person: r.person })),
  onWhipAgent: (id, hand) => whipAgent(id, { from: hand }),
  onKillAgent: async (a) => { const gone = await confirmDelete(a); if (gone) refreshView(); return gone; },
});
resize();
loadPeople().then(connect, (e) => console.error('No se han podido cargar los personajes', e)); // los muñecos 3D, antes que nadie
frame();

function fmtLoc(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.0', '') + 'M';
  if (n >= 1e3) return Math.round(n / 1e3) + 'k';
  return String(n);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
window.__rscCity = { sendHome, enterBasement, get renderer() { return renderer; }, get scene() { return scene; }, get city() { return city; }, renderInfo: () => ({ ...renderer.info.render, geometries: renderer.info.memory.geometries, life: city?.life?.count }), whip: () => whip, whipAgent, killAgent, state: () => lastState, enterBuilding, exitBuilding, rotateCamera, buildings, people, openAgent, showProjects, summon, play: () => play, setProjectHidden, openNote: (id) => openNoteModal(currentProject(), id, { demo: DEMO, graph: buildings.get(openId)?.graphData }) };
