import { icon as ico } from './icons.js';
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { T, THEMES, setTheme } from './theme.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createCity } from './city.js';
import { createHQ, FRONT, FLOOR_Y } from './hq/index.js';
import { layoutHQ, layoutKey, campusCells } from './hq/layout.js';
import { tickScreens } from './hq/desks.js';
import { openBoardModal, refreshBoard } from './board.js';
import { drawBoard, boardKey } from './tasks.js';
import { createCrew } from './crew.js';
import { openTagEditor, closeTagEditor, setUsedTags } from './tags.js';
import { createBasement, basementSize } from './basement.js';
import { loadPeople } from './person.js';
import { updateTweens, tween, ease, rng, hash } from './kit.js';
import { ROAD, P as LOT_STEP } from './city.js';
import { createUI, agentName } from './ui.js';
import { startDemo } from './demo.js';
import { createPlay } from './play.js';
import { openAgentModal, openProjectsModal, openNoteModal, closeModal, modalOpen, api } from './modals.js';
import { gatherResources, disposeResources } from './gpu.js';
import { createWhip } from './whip.js';
import { createKill } from './kill.js';
import { createMemPanel } from './mem.js';
import './style.css';

const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');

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
controls.minZoom = 0.3;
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
let hq = null; // la sede: todos los proyectos en una nave
const zones = new Map(); // projectId → { zone, tag, basement, graphData }
let crew = null; // los agentes: mesa, café, cancha, casa
const tagsNow = new Map(); // etiquetas recién cambiadas, antes de que las confirme el servidor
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
// proyectos que has quitado de la sede (se guarda en el navegador)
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
  onOpen: (id) => enterZone(id),
  onClose: () => exitZone(),
  onTag: (id, anchor) => editTag(id, anchor),
  onArea: (k) => focusArea(k),
  onBoard: () => openBoard(openId),
  where: (id) => crew?.where(id) || '',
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
  onHide: (id) => { const p = lastState?.projects.find((x) => x.id === id); setProjectHidden(id, true); if (p) ui.toast(`${p.name} fuera de la sede · «Filtrar» para recuperarlo`, 'done'); },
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
  if (openId || underground) { exitZone(); setTimeout(() => play.start({ world: 'wasteland' }), 1200); }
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
    if (openId || underground) exitZone();
    forceRebuild = true;
    reconcile({ ...lastState, filterChanged: true }, false);
    ui.toast('Vecinos cambiados · ciudad rehecha', 'done');
  },
});

function togglePlay() {
  if (!play) return;
  if (!play.active && (openId || underground)) { exitZone(); setTimeout(() => play.start(), 1200); return; }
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
        if (tagsNow.has(a.id)) a = { ...a, tag: tagsNow.get(a.id) };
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
    onTag: (aid, anchor, done) => editTag(aid, anchor, done),
    onDeleted: (aid, trash) => {
      deleted.add(aid);
      ui.toast(`${agentName(aid)} borrado${trash ? ' · está en ~/.rsc-city/papelera' : ''}`, 'done');
      refreshView();
    },
  });
}

// el equipo y el tablón de un proyecto
function openBoard(id) {
  const project = lastState?.projects.find((p) => p.id === id);
  if (!project) return;
  openBoardModal(project, {
    demo: DEMO, toast: (t, k) => ui.toast(t, k), where: (aid) => crew.where(aid),
    onAgent: (aid) => openAgent(aid), onNewAgent: (p) => newAgent(p), onTag: (aid, anchor) => editTag(aid, anchor),
  });
}
// los tablones de las zonas: se repintan solo si ha cambiado algo
function paintBoards(projects) {
  for (const p of projects) {
    const bd = zones.get(p.id)?.zone.board;
    if (!bd) continue;
    const key = boardKey(p);
    if (bd.key !== key) { bd.key = key; drawBoard(bd.canvas, p); bd.tex.needsUpdate = true; }
  }
  refreshBoard(projects);
}

// a qué se dedica: se guarda en el servidor (en la demo, solo mientras dure la página)
function editTag(id, anchor, done) {
  const f = findAgent(id);
  if (!f) return;
  openTagEditor(anchor, {
    name: agentName(f.agent.id), value: f.agent.tag || '',
    onSave: async (tag) => {
      const old = f.agent.tag || '';
      if (tag === old) return;
      tagsNow.set(f.agent.id, tag);
      refreshView(); done?.(tag);
      if (DEMO) return;
      try { await api('/api/agent/tag', { provider: f.agent.provider, id: f.agent.id, tag }); }
      catch (err) { ui.toast(`No he podido guardar la etiqueta: ${err.message || err}`, 'help'); tagsNow.set(f.agent.id, old); refreshView(); done?.(old); }
    },
  });
}

// ---------- modo látigo ----------
// Con el látigo (botón o tecla L), un clic en un agente parado
// le da un latigazo y le manda un mensaje de verdad para que siga con su tarea.
const whip = createWhip({ scene, camera, onToggle: (on) => { if (on) kill?.setOn(false); ui.toast(on ? 'Modo látigo: haz clic en un agente parado' : 'Látigo guardado', 'done'); } });
// modo pistola: un disparo a un agente lo mata y pregunta si lo eliminamos de verdad
const kill = createKill({ scene, camera, onToggle: (on) => { if (on) whip.setOn(false); ui.toast(on ? 'Modo pistola: haz clic en un agente para eliminarlo' : 'Pistola guardada', on ? 'help' : 'done'); } });
let whipShown = false;
const WHIP_TEXT = () => localStorage.getItem('rsc-whip-text') || 'Continúa con lo que estabas haciendo hasta terminarlo.';
function whipAgent(id, { from = null } = {}) {
  const f = findAgent(id);
  const rec = crew.people.get(String(id).split('/')[0]);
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
  const rec = crew.people.get(String(id).split('/')[0]);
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

// los agentes tal como están en la sede, para el modo juego: con ellos hablas, y caen si les disparas
function playAgents() {
  const out = [];
  for (const rec of crew?.people.values() || []) {
    const a = rec.agent;
    if (!rec.person.root.visible || rec.person.dead || deleted.has(a.id) || killing.has(a.id)) continue;
    out.push({ id: a.id, provider: a.provider || 'claude', name: agentName(a.id), prompt: a.prompt, title: a.title, status: a.status, person: rec.person });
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
  openAgentModal(null, project, {
    demo: DEMO, toast: (t, k) => ui.toast(t, k),
    // hasta que el servidor lea la sesión nueva, la etiqueta ya está puesta
    onCreated: (id, tag) => { if (tag) tagsNow.set(id, tag); if (DEMO) window.dispatchEvent(new CustomEvent('rsc-demo-agent', { detail: { project: project.id, id, tag } })); },
  });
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
  ui.toast(`${agentName(f.agent.id)} vuelve a su mesa de ${f.project.name}`, 'done', 'call');
  if (openId !== f.project.id) enterZone(f.project.id);
  refreshView();
  if (andOpen) setTimeout(() => openAgent(f.agent.id), 300);
}

function showProjects() {
  if (!lastState) return;
  openProjectsModal(lastRaw, { demo: DEMO, hidden: hiddenProjects, onToggle: (ids, hide) => setProjectHidden(ids, hide), onGo: (id) => enterZone(id), onNewAgent: (p) => newAgent(p), toast: (t, k) => ui.toast(t, k) });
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

// ---------- levantar la ciudad y la sede ----------
function buildCity(n, m) {
  if (city) { retire(city.group); scene.remove(city.group); }
  city = createCity(n, m);
  scene.add(city.group);
  if (hq) { retire(hq.group); hq.court.dispose?.(); scene.remove(hq.group); disposeLabels(hq.group); hq = null; }
}

// CSS2DRenderer no borra del DOM las etiquetas de objetos quitados de la escena
function disposeLabels(obj) {
  obj.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
}

let signTags = [];
const areaTags = {}; // carteles del café y de la cancha
function buildHQ(projects) {
  const before = hq;
  if (hq) { retire(hq.group); if (hq.staff) { retire(hq.staff); hq.staff.parent?.remove(hq.staff); } scene.remove(hq.group); disposeLabels(hq.group); }
  for (const e of zones.values()) { if (e.basement) { scene.remove(e.basement.group); retire(e.basement.group); e.basement.dispose(); } }
  zones.clear();
  hq = createHQ(projects, city);
  scene.add(hq.group);
  for (const p of projects) {
    const zone = hq.zones.get(p.id);
    const tag = floatTag('btag', () => enterZone(p.id));
    hq.group.add(tag);
    zones.set(p.id, { zone, tag, basement: null, graphData: null });
  }
  for (const k of ['cafe', 'court']) {
    const t = areaTags[k] = floatTag('btag area', () => focusArea(k));
    hq.group.add(t);
  }
  signTags = [...zones.values()].map((e) => e.tag).concat(Object.values(areaTags));
  placeTags();
  hq.setCut(azIndex, 0);
  hq.setRoof(!!before && !play?.active, 0);
  if (!before) setTimeout(() => { if (!play?.active) hq.setRoof(true, 2.2); }, 900); // al entrar, el techo se abre
  if (openId && zones.has(openId)) zones.get(openId).zone.halo.visible = true;
  applyDaylight();
}

// el cartel de cada zona, sobre su borde del fondo (según cómo gires la cámara): no tapa a la gente
function placeTags() {
  const fx = -Math.sign(Math.sin(Math.PI / 4 + azIndex * Math.PI / 2)), fz = -Math.sign(Math.cos(Math.PI / 4 + azIndex * Math.PI / 2));
  const put = (t, a, y) => t.position.set(a.x - hq.group.position.x + fx * a.w * 0.1, y, a.z - hq.group.position.z + fz * a.d * 0.5);
  put(areaTags.cafe, hq.cafe, 4.6); put(areaTags.court, hq.courtArea, 7);
  for (const { zone: z, tag } of zones.values()) tag.position.set(z.x + fx * z.w * 0.12 - hq.group.position.x, FLOOR_Y + 3.4, z.z + fz * z.d * 0.46 - hq.group.position.z);
}

function floatTag(cls, onClick) {
  const el = document.createElement('button');
  el.className = cls;
  el.addEventListener('pointerdown', (e) => e.stopPropagation()); // que la cámara no se quede con el clic
  el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  const obj = new CSS2DObject(el);
  obj.center.set(0.5, 1);
  return obj;
}

// la sala del cerebro se levanta la primera vez que bajas (o si el cerebro ha crecido mucho)
function ensureBasement(entry, project) {
  const W = 14, notes = project.brain.notes || 0;
  if (entry.basement && Math.abs(basementSize(W, notes) - entry.basement.inner) > 4) {
    scene.remove(entry.basement.group); entry.basement.dispose(); retire(entry.basement.group);
    entry.basement = null; entry.graphData = null;
  }
  if (!entry.basement) {
    entry.basement = createBasement(W, notes);
    entry.basement.group.position.set(entry.zone.x, 0.26, entry.zone.z);
    entry.basement.group.visible = false;
    scene.add(entry.basement.group);
  }
  return entry.basement;
}

// encuadre: un rectángulo del suelo (con algo de altura) visto en isométrico
function frameRect({ minX, maxX, minZ, maxZ }, h = 4) {
  const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
  const view = new THREE.Vector3(Math.sin(az) * Math.cos(ELEV), Math.sin(ELEV), Math.cos(az) * Math.cos(ELEV));
  const up = new THREE.Vector3().crossVectors(view, right).normalize();
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const x of [minX, maxX]) for (const z of [minZ, maxZ]) for (const y of [0, h]) {
    const p = new THREE.Vector3(x, y, z), a = p.dot(right), b = p.dot(up);
    x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b);
  }
  const c = right.multiplyScalar((x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
  c.addScaledVector(view, (1 - c.y) / view.y);
  return { c, w: x1 - x0, h: y1 - y0 };
}
// encuadre de inicio: el campus entero, en el hueco que dejan los paneles
const homeTarget = new THREE.Vector3();
function frameHome(force = false) {
  if (!hq) return;
  const f = frameRect(hq.frame, 5);
  const wide = innerWidth > 900;
  const usableW = innerWidth - (wide ? 290 : 20), usableH = innerHeight - 170;
  viewSize = Math.max((f.h / usableH) * innerHeight, (f.w / usableW) * innerHeight) * 0.94;
  const px = viewSize / innerHeight;
  homeTarget.copy(f.c).addScaledVector(new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), (wide ? -125 : 0) * px);
  homeTarget.addScaledVector(new THREE.Vector3(-Math.sin(az), 0, -Math.cos(az)), (28 * px) / Math.sin(ELEV)); // arriba van los totales
  controls.maxZoom = Math.max(9, viewSize / 6);
  if (force || (!openId && !area && !underground && !play?.active)) {
    controls.target.copy(homeTarget);
    camera.zoom = 1;
  }
  resize();
  placeCamera();
}

function updateTags(projects) {
  for (const p of projects) {
    const e = zones.get(p.id);
    if (!e) continue;
    e.zone.project = p;
    const c = { working: 0, help: 0, done: 0, idle: 0 };
    for (const a of p.agents) if (a.status in c) c[a.status]++;
    const chips = ['help', 'working', 'done', 'idle'].filter((s) => c[s]).map((s) => `<span class="chip ${s}">${c[s]}</span>`).join('');
    const html = `${p.brain ? `<span class="bbrain" title="Tiene cerebro RSC">${ico('brain', { size: 12 })}</span>` : ''}<span class="bname">${escapeHtml(p.name)}</span>${p.loc ? `<span class="bloc">${fmtLoc(p.loc)}</span>` : ''}${chips}`;
    if (e.html !== html) { e.html = html; e.tag.element.innerHTML = html; }
    e.tag.element.style.setProperty('--c', '#' + new THREE.Color(e.zone.accent).getHexString());
    e.tag.element.classList.toggle('alert', c.help > 0);
    e.tag.visible = !openId && !play?.active;
  }
}
let areaT = 0;
function updateAreaTags(dt) {
  if ((areaT -= dt) > 0 || !hq) return;
  areaT = 0.5;
  const show = !openId && !play?.active;
  const set = (t, html) => { t.visible = show; if (t.html !== html) { t.html = html; t.element.innerHTML = html; } };
  const n = crew.inCafe();
  set(areaTags.cafe, `${ico('coffee', { size: 13 })}<span class="bname">Café</span>${n ? `<span class="chip idle">${n}</span>` : ''}`);
  set(areaTags.court, `${ico('ball', { size: 13 })}<span class="bname">Cancha</span><span class="bloc">${escapeHtml(hq.court.text)}</span>`);
}

let pendingKey = '', pendingAt = 0;
function reconcile(state, firstLoad) {
  const projects = state.projects;
  // el plano: si cambia (proyecto nuevo, más mesas, mucho más código) se rehace la sede. Se espera a que
  // los datos se asienten, y nunca mientras estás jugando dentro o en la sala de un cerebro
  const key = layoutKey(projects.map((p) => ({ id: p.id, loc: p.loc, agents: p.agents.length, brain: !!p.brain })));
  const now = performance.now();
  if (key !== pendingKey) { pendingKey = key; pendingAt = now; }
  // recién arrancado, el servidor aún cuenta líneas: se espera a tenerlas todas para no rehacer a cada rato
  if (projects.some((p) => p.loc == null) && now < 60_000) pendingAt = now;
  const settled = firstLoad || state.filterChanged || forceRebuild || !hq || now - pendingAt > 1500;
  if (!hq || forceRebuild || (key !== hq.key && settled && !play?.active && !underground)) {
    const cells = campusCells(layoutHQ(projects.map((p) => ({ id: p.id, loc: p.loc, agents: p.agents.length, brain: !!p.brain }))), LOT_STEP, ROAD);
    const fresh = !city || forceRebuild || city.coreN !== cells.n || city.coreM !== cells.m;
    if (fresh) buildCity(cells.n, cells.m);
    forceRebuild = false;
    if (openId && !projects.some((p) => p.id === openId)) { openId = null; document.body.classList.remove('inside'); ui.renderPanel(null); }
    buildHQ(projects);
    crew.resettle();
    frameHome(fresh && !openId);
    if (openId) enterZone(openId);
  }
  // avisos: quién acaba de pedir ayuda o de terminar
  for (const p of projects) for (const a of p.agents) {
    const was = crew.people.get(a.id)?.agent.status;
    if (firstLoad || !was || was === a.status) continue;
    const who = `${agentName(a.id)}${a.tag ? ` (${a.tag})` : ''} · ${p.name}`;
    if (a.status === 'help') ui.toast(`${who}: necesita ayuda`, 'help', null, () => openAgent(a.id));
    else if (a.status === 'done' && was === 'working') ui.toast(`${who}: ha terminado`, 'done', null, () => openAgent(a.id));
  }
  // los de un proyecto recién llegado esperan a que su zona exista
  crew.sync(projects.filter((p) => zones.has(p.id)), { first: firstLoad, frozen: killing });
  setUsedTags(projects.flatMap((p) => p.agents.map((a) => a.tag)));
  updateTags(projects);
  paintBoards(projects);
  for (const h of city.houses) h.winMat.emissiveIntensity = h.residents.size ? 1.4 : nightGlow * 0.5;
  ui.render(state, openId);
  if (underground) renderBrainPanel();
  else if (openId) ui.renderPanel(projects.find((p) => p.id === openId), state.now);
  document.title = (projects.some((p) => p.agents.some((a) => a.status === 'help')) ? '(!) ' : '') + 'RSC City';
}

let hoverId = null;
function highlight(agentId, on) {
  const rec = crew.people.get(String(agentId).split('/')[0]);
  hoverId = on && rec ? rec.id : null;
  if (rec) rec.person.root.scale.setScalar(1.25 * (on ? 1.2 : 1));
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

let area = null; // 'cafe' | 'court': mirando una zona común
function lookAt(rect, { h = 3, pad = 1.25, panel = false } = {}) {
  const f = frameRect(rect, h);
  const side = panel && innerWidth > 900 ? 380 : 0, left = !panel && innerWidth > 900 ? 290 : 0;
  const usableW = Math.max(300, innerWidth - side - left), usableH = innerHeight - 170;
  const need = Math.max((f.h / usableH) * innerHeight, (f.w / usableW) * innerHeight) * pad;
  const zoom = THREE.MathUtils.clamp(viewSize / need, controls.minZoom, controls.maxZoom);
  const px = viewSize / zoom / innerHeight;
  // centrado en el hueco que dejan los paneles
  f.c.addScaledVector(new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), ((side - left) / 2) * px);
  moveCamera(f.c, zoom);
}

function enterZone(id) {
  const entry = zones.get(id);
  if (!entry) return;
  if (openId && openId !== id) { const o = zones.get(openId); if (o) o.zone.halo.visible = false; }
  openId = id; area = null;
  entry.zone.halo.visible = true;
  lookAt(entry.zone, { panel: true });
  document.body.classList.add('inside');
  if (lastState) { updateTags(lastState.projects); ui.render(lastState, openId); ui.renderPanel(currentProject(), lastState.now); }
}

// el café o la cancha de cerca
function focusArea(k) {
  if (!hq) return;
  if (openId) exitZone(true);
  area = k;
  lookAt(k === 'cafe' ? hq.cafe : hq.courtArea, { pad: 1.1 });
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
  const entry = zones.get(openId);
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
  const entry = zones.get(openId), project = currentProject();
  if (!entry || !project?.brain || underground) return;
  ensureBasement(entry, project);
  fade(() => {
    underground = true;
    document.body.classList.add('underground');
    city.group.visible = false;
    hq.group.visible = false;
    entry.basement.group.visible = true;
    entry.basement.setCut(FRONT[azIndex], 1);
    controls.target.set(entry.zone.x, 0.26 - entry.basement.H * 0.55, entry.zone.z);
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
  const entry = zones.get(openId);
  fade(() => {
    underground = false;
    hoveredNote = null;
    document.body.classList.remove('underground');
    city.group.visible = true;
    hq.group.visible = true;
    if (entry?.basement) entry.basement.group.visible = false;
    if (openId && !then) enterZone(openId);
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

// keep: la cámara no vuelve a la vista general (vas a otra parte)
function exitZone(keep = false) {
  if (!openId && !area) return;
  if (underground) return exitBasement(() => exitZone(keep));
  const entry = zones.get(openId);
  if (entry) entry.zone.halo.visible = false;
  openId = null; area = null;
  if (!keep) moveCamera(homeTarget.clone(), 1, 1.0);
  document.body.classList.remove('inside');
  ui.renderPanel(null);
  if (lastState) { updateTags(lastState.projects); ui.render(lastState, null); }
}

function rotateCamera(dir) {
  azIndex = (azIndex + dir + 4) % 4;
  const from = az;
  const to = Math.PI / 4 + azIndex * (Math.PI / 2);
  let delta = to - from;
  delta = Math.atan2(Math.sin(delta), Math.cos(delta));
  hq?.setCut(azIndex);
  if (hq) placeTags();
  if (underground) zones.get(openId)?.basement?.setCut(FRONT[azIndex], 1);
  tween(0.7, (e) => { az = from + delta * e; placeCamera(); }, {
    easing: ease.inOut,
    onDone: () => { if (underground) return; if (openId) enterZone(openId); else if (area) focusArea(area); else if (Math.abs(camera.zoom - 1) < 0.02) frameHome(true); else frameHome(); },
  });
}

addEventListener('keydown', (e) => {
  if (play?.active) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.key !== 'Escape') return;
    if (e.key === 'Escape') { if (!closeTagEditor() && !closeModal()) play.stop(); } else if ((e.key === 'g' || e.key === 'G') && !modalOpen()) play.stop();
    return;
  }
  if ((e.key === 'g' || e.key === 'G') && !modalOpen() && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { togglePlay(); return; }
  if (e.key === 'Escape') { if (closeTagEditor() || closeModal()) return; if (underground) exitBasement(); else exitZone(); return; }
  if (modalOpen() || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return; // atajos del navegador
  if (e.key === 'p' || e.key === 'P') { e.preventDefault(); showProjects(); } // que la letra no acabe en el buscador
  if ((e.key === 't' || e.key === 'T') && openId && !underground) openBoard(openId);
  if (e.key === 'q' || e.key === 'Q') rotateCamera(-1);
  if (e.key === 'e' || e.key === 'E') rotateCamera(1);
  if ((e.key === 'l' || e.key === 'L') && !underground) whip.setOn(!whip.on);
  if ((e.key === 'k' || e.key === 'K') && !underground) kill.setOn(!kill.on);
});

// clic: primero la gente, luego los cerebros, luego la zona del suelo
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const _foot = new THREE.Vector3(), _hit = new THREE.Vector3(), _body = new THREE.Box3();
let downAt = null;
labels.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
labels.domElement.addEventListener('pointerup', (e) => {
  if (play?.active) return;
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  downAt = null;
  if (e.target.closest?.('.aanchor, .btag')) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (underground) {
    const entry = zones.get(openId);
    const note = entry?.basement?.pick(ray);
    if (note) openNoteModal(currentProject(), note.id, { demo: DEMO, graph: entry.graphData });
    return;
  }
  if (!hq) return;
  // una caja por persona: mirar su malla animada vértice a vértice congelaba el clic
  let who = null, near = Infinity;
  for (const r of crew.people.values()) {
    if (!r.person.root.visible) continue;
    r.person.root.getWorldPosition(_foot);
    _body.min.set(_foot.x - 0.42, _foot.y, _foot.z - 0.42); _body.max.set(_foot.x + 0.42, _foot.y + 2.3, _foot.z + 0.42);
    const hit = ray.ray.intersectBox(_body, _hit);
    if (hit && hit.distanceTo(ray.ray.origin) < near) { near = hit.distanceTo(ray.ray.origin); who = r.id; }
  }
  if (who) { if (kill.on) killAgent(who); else if (whip.on) whipAgent(who); else openAgent(who); return; }
  const holo = [], boards = [];
  hq.group.traverse((o) => { if (o.userData.brainOf) holo.push(o); if (o.userData.boardOf) boards.push(o); });
  const wb = ray.intersectObjects(boards, false)[0];
  if (wb) { openBoard(wb.object.userData.boardOf); return; }
  const bh = ray.intersectObjects(holo, false)[0];
  if (bh) { const id = bh.object.userData.brainOf; if (openId === id) enterBasement(); else { enterZone(id); setTimeout(() => { if (openId === id) enterBasement(); }, 1150); } return; }
  const at = floorPoint();
  const zone = at && hq.zoneAt(at.x, at.z);
  if (zone) { if (openId !== zone.id) enterZone(zone.id); return; }
  const inRect = (r) => at && at.x > r.minX && at.x < r.maxX && at.z > r.minZ && at.z < r.maxZ;
  for (const [k, r] of [['cafe', hq.cafe], ['court', hq.courtArea]]) if (inRect(r)) { if (area !== k) focusArea(k); return; }
  exitZone();
});
// dónde toca el suelo de la sede el rayo del ratón
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_Y);
const floorPoint = () => ray.ray.intersectPlane(floorPlane, new THREE.Vector3());

// notas del cerebro bajo el ratón
labels.domElement.addEventListener('pointermove', (e) => {
  if (!underground) return;
  const entry = zones.get(openId);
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

// de noche: menos sol, cielo oscuro y ventanas encendidas (la sede, los bloques y las casas). En el espacio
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
  if (hq) { lit.add(hq.glassMat); hq.setNight(k); }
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
  if (hq) {
    crew.update(dt, t, killing);
    const spots = crew.spots;
    if (play?.active && play.position) spots.push(play.position);
    hq.update(dt, t, spots);
    updateAreaTags(dt);
    crew.updateLabels(dt, { camera: play?.active ? play.camera : camera, open: play?.active ? null : openId, hidden: underground || !!play?.away, eye: play?.active ? play.camera.position : null, hover: hoverId, tags: !!play?.active || !!openId || camera.zoom > 1.45, signs: signTags });
  }
  if (underground) zones.get(openId)?.basement?.update(dt, t);
  if (!play?.active) backdrop.update(dt, camera.zoom, viewSize / 2);
  whip.update(dt);
  kill.update(dt);
  const whipShow = !!hq && !underground && !play?.active;
  if (whipShow !== whipShown) { whipShown = whipShow; whip.shown(whipShow); kill.shown(whipShow); }
  composer.render();
  labels.render(scene, play?.active ? play.camera : camera);
  requestAnimationFrame(frame);
}

// ---------- datos ----------
let first = true;
function onState(state) {
  lastRaw = state;
  for (const [id, until] of summoned) if (until < Date.now()) summoned.delete(id);
  state = applyOverrides(state);
  lastState = state;
  reconcile(state, first);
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

crew = createCrew({ scene, getHQ: () => hq, getCity: () => city, onAgent: (id) => openAgent(id), called: (id) => (summoned.get(id) || 0) > Date.now(), demo: DEMO });
play = createPlay({
  scene, renderPass, labels: labels.domElement, backdrop, orthoCamera: camera, T,
  renderer, bloom, hemi, rim, sun, // el Páramo cambia exposición, bloom y luces (y las devuelve al volver)
  getCity: () => city, getHQ: () => hq, isBlocked: () => modalOpen() || !!document.querySelector('.tagpop'),
  onStart: () => { controls.enabled = false; city?.life?.setPlay(true); hq?.setCut(null); hq?.setRoof(false); if (lastState) updateTags(lastState.projects); },
  onStop: () => { controls.enabled = true; city?.life?.setPlay(false); hq?.setCut(azIndex); hq?.setRoof(true); placeCamera(); if (lastState) updateTags(lastState.projects); },
  getAgents: playAgents,
  onTalk: (id) => openAgent(id),
  onBoard: (id) => openBoard(id),
  onWhipAgent: (id, hand) => whipAgent(id, { from: hand }),
  onKillAgent: async (a) => {
    const f = findAgent(a.id);
    if (!f || killing.has(a.id)) return false;
    killing.add(a.id);
    const gone = await confirmDelete(f.agent);
    if (!gone) a.person.restore?.();
    killing.delete(a.id);
    refreshView();
    return gone;
  },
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
window.__rscCity = { sendHome, enterBasement, get renderer() { return renderer; }, get scene() { return scene; }, get city() { return city; }, renderInfo: () => ({ ...renderer.info.render, geometries: renderer.info.memory.geometries, life: city?.life?.count }), whip: () => whip, whipAgent, killAgent, state: () => lastState, enterZone, exitZone, focusArea, openBoard, rotateCamera, zones, get hq() { return hq; }, get crew() { return crew; }, camera, controls, openAgent, showProjects, summon, play: () => play, setProjectHidden, openNote: (id) => openNoteModal(currentProject(), id, { demo: DEMO, graph: zones.get(openId)?.graphData }) };
