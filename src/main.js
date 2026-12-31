import { readOnlyAgent } from './providers.js';
import { icon as ico } from './icons.js';
import { padName } from './fly/names.js';
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { T, THEMES, setTheme } from './theme.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { hangSky } from './sky.js';
import { createCity } from './city.js';
import { createHQ, FRONT, FLOOR_Y } from './hq/index.js';
import { layoutHQ, planOf, layoutKey, campusCells } from './hq/layout.js';
import { tickScreens } from './hq/desks.js';
import { openBoardModal, refreshBoard } from './board.js';
import { drawBoard, boardKey } from './tasks.js';
import { createCrew } from './crew.js';
import { openTagEditor, openNameEditor, closeTagEditor, setUsedTags } from './tags.js';
import { createBasement, basementSize } from './basement.js';
import { loadPeople } from './person.js';
import { frameClock } from './render-clock.js';
import { updateTweens, tweening, tween, ease, rng, hash } from './kit.js';
import { ROAD, P as LOT_STEP } from './city.js';
import { createUI, agentName } from './ui.js';
import { accountShown, fromAnother, hidesNew, inAccount, mayWrite, seeAccounts, showAccount } from './accounts.js';
import { startDemo, held as demoHeld } from './demo.js';
import { createPlay } from './play.js';
import { openRankingModal } from './ranking.js';
import { openAgentModal, openProjectsModal, openNoteModal, closeModal, modalOpen, chatOf, api, wayOf } from './modals.js';
import { gatherResources, disposeResources } from './gpu.js';
import { createWhip } from './whip.js';
import { createKill } from './kill.js';
import { OFFICE } from './office.js';
import { createMemPanel } from './mem.js';
import { createUpdate } from './update.js';
import { createNotices, noticeOf } from './notices.js';
import './style.css';
import { say, tn } from './i18n.js';

const params = new URLSearchParams(location.search);
const DEMO = params.has('demo');

// ---------- scene ----------
const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
let light = localStorage.getItem('rsc-light') === '1';
const pixelRatio = () => Math.min(light ? 1.25 : 2, devicePixelRatio);
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.info.autoReset = false; // reset on every frame (frame): it also counts shadows and bloom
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
// the sky of the style
const backdrop = hangSky(T.backdrop ? T.backdrop() : { group: new THREE.Group(), update() {} }, scene);
document.body.style.setProperty('background', T.css, 'important');
document.body.dataset.style = T.id;
document.body.classList.toggle('office', OFFICE);
backdrop.above(camera);

// bloom: everything neon glows
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), ...(T.bloom || [0.75, 0.55, 0.92]));
composer.addPass(bloom);
composer.addPass(new OutputPass());
const ELEV = Math.atan(1 / Math.SQRT2); // true isometric (35.26°)
let azIndex = 0;
let az = Math.PI / 4;

const controls = new MapControls(camera, labels.domElement);
controls.enableRotate = false;
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.screenSpacePanning = false;
controls.minZoom = 0.3;
controls.maxZoom = 9; // recalculated with the size of the city (frameHome)
controls.zoomToCursor = true;

function resize() {
  const a = innerWidth / innerHeight;
  camera.left = -viewSize * a / 2;
  camera.right = viewSize * a / 2;
  camera.top = viewSize / 2;
  camera.bottom = -viewSize / 2;
  camera.updateProjectionMatrix();
  if (renderer.getPixelRatio() !== pixelRatio()) renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight);
  composer.setPixelRatio(pixelRatio());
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

// lights
// warm starlight + blue bounce from the planet + cyan backlight
const hemi = new THREE.HemisphereLight(...T.lights.hemi);
scene.add(hemi);
const rim = new THREE.DirectionalLight(...T.lights.rim);
rim.position.set(-120, 60, -160);
scene.add(rim);
const sun = new THREE.DirectionalLight(...T.lights.sun);
if (T.fog) scene.fog = new THREE.Fog(...T.fog);
sun.castShadow = true;
function setGraphics() {
  bloom.enabled = !light;
  sun.shadow.mapSize.setScalar(light ? 2048 : 4096);
  sun.shadow.autoUpdate = !light;
  sun.shadow.needsUpdate = true;
}
setGraphics();
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
// the sun, high (100-storey towers do not cover half the city) and far (the tallest one fits)
const SUN_DIR = new THREE.Vector3(0.35, 1.5, 0.55).normalize();
const SUN_DIST = 900;
// the shadow box follows what you look at: from afar, the whole city; up close, sharp ones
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

// ---------- state ----------
let city = null;
let hq = null; // the HQ: every project in one building
const zones = new Map(); // projectId → { zone, tag, basement, graphData }
let crew = null; // the agents: desk, café, court, home
const tagsNow = new Map(); // tags just changed, before the server confirms them
const namesNow = new Map(); // and names of projects
const named = (p) => {
  if (namesNow.get(p.id) === p.name) namesNow.delete(p.id); // confirmed: from here on the server says it
  return namesNow.has(p.id) ? { ...p, name: namesNow.get(p.id) } : p;
};
let lastState = null;
let lastRaw = null;
// what the user has just done, before the session files confirm it
const summoned = new Map(); // agent → until when it is back in the office
// only you send them home: it is remembered here, and they come back when they start working or you call them
const sentHome = new Set(JSON.parse(localStorage.getItem('rsc-sent-home') || '[]'));
const saveSentHome = () => localStorage.setItem('rsc-sent-home', JSON.stringify([...sentHome]));
const talking = new Set(); // agents with a message of yours in progress
const whipped = new Map(); // agent → until when it is seen working after a whip crack
const killing = new Set(); // agents shot down, waiting for you to confirm their removal
const deleted = new Set();
// projects you have taken out of the HQ (kept in the browser)
const hiddenProjects = new Set(JSON.parse(localStorage.getItem('rsc-hidden-projects') || '[]'));
function setProjectHidden(ids, hide) {
  for (const id of [].concat(ids)) { if (hide) hiddenProjects.add(id); else hiddenProjects.delete(id); }
  localStorage.setItem('rsc-hidden-projects', JSON.stringify([...hiddenProjects]));
  if (!lastRaw) return;
  lastState = applyOverrides(lastRaw);
  reconcile({ ...lastState, filterChanged: true }, false);
}
// one Claude account, or all of them (kept in the browser)
function setAccount(key) {
  if (key === accountShown()) return;
  showAccount(key);
  if (!lastRaw) return;
  lastState = applyOverrides(lastRaw);
  reconcile({ ...lastState, filterChanged: true }, false);
}
const onStarted = () => { if (hidesNew()) setAccount(''); };
let openId = null;

const ui = createUI({
  onOpen: (id) => enterZone(id),
  onClose: () => exitZone(),
  onTag: (id, anchor) => editTag(id, anchor),
  onName: (id, anchor) => editName(id, anchor),
  onArea: (k) => focusArea(k),
  onAccount: (key) => setAccount(key),
  onBoard: () => openBoard(openId),
  where: (id) => crew?.where(id) || '',
  onRotate: (d) => rotateCamera(d),
  onZoom: (f) => { tween(0.35, (e, k) => {}, {}); camera.zoom = THREE.MathUtils.clamp(camera.zoom * f, controls.minZoom, controls.maxZoom); camera.updateProjectionMatrix(); },
  onHover: (agentId, on) => highlight(agentId, on),
  onBrain: () => enterBasement(),
  onLeaveBrain: () => exitBasement(),
  onDelete: async (id) => { const f = findAgent(id); if (f && await deleteAgent(f.agent)) refreshView(); },
  onNote: (id) => openNoteModal(currentProject(), id, { demo: DEMO, graph: zones.get(openId)?.graphData }),
  onPointNote: (id) => { const note = zones.get(openId)?.basement?.point(id); if (note) { hoveredNote = note; renderBrainPanel(); } },
  onProjects: () => showProjects(),
  onAgent: (id) => openAgent(id),
  onSummon: (id) => summon(id, true),
  onSendHome: (id) => sendHome(id),
  onNewAgent: () => { const p = currentProject(); if (p) newAgent(p); },
  onHide: (id) => { const p = lastState?.projects.find((x) => x.id === id); setProjectHidden(id, true); if (p) ui.toast(say('{p} is out of the HQ · “Filter” brings it back', { p: p.name }), 'done'); },
  onStyle: (id) => { fader.classList.add('on'); if (play?.active) sessionStorage.setItem('rsc-back-to-play', '1'); setTimeout(() => setTheme(id), 380); },
  onPlay: () => togglePlay(),
  themes: THEMES,
  style: T.id,
  demo: DEMO,
  office: OFFICE,
});

const notices = createNotices({ onOpen: (id) => openAgent(id), covered: () => modalOpen() || !!document.querySelector('.killback, .cz-back') });
const update = createUpdate({ button: ui.version, toast: (t, k) => ui.toast(t, k), demo: DEMO });

// ---------- play mode ----------
let play = null; // in office mode it stays like this
// "Wasteland" button: go straight into the world apart
const wastelandBtn = document.createElement('button');
wastelandBtn.className = 'card wastelandbtn';
wastelandBtn.title = say('A world apart: desert, gangs and scrap (in the game, N goes there and back)');
wastelandBtn.innerHTML = `<span><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 20h20"/><path d="M4 20l4-7 3 4 3-6 6 9"/><circle cx="17" cy="5" r="2"/></svg></span><b>${say('Wasteland')}</b><small>N</small>`;
wastelandBtn.addEventListener('click', () => {
  if (!play || play.active) return;
  closeModal();
  if (openId || underground) { exitZone(); setTimeout(() => play.start({ world: 'wasteland' }), 1200); }
  else play.start({ world: 'wasteland' });
});
if (!OFFICE) document.body.appendChild(wastelandBtn);

// "Memory" panel + neighbours selector: changing it rebuilds the city (outside the office and the game)
let forceRebuild = false;
const PER_NEIGHBOR = 0.27 * 1048576; // measured (22/12): each animated neighbour adds ~0.27 MB of JavaScript; the graphics card shares its mesh
createMemPanel({
  renderer, scene, api, demo: DEMO, light,
  onLight: (value) => {
    light = value;
    localStorage.setItem('rsc-light', light ? '1' : '0');
    setGraphics();
    resize();
  },
  info: () => (city?.life ? { count: city.life.count, bytes: city.life.count * PER_NEIGHBOR } : null),
  onLife: () => {
    if (!lastState || play?.active) return;
    if (openId || underground) exitZone();
    forceRebuild = true;
    reconcile({ ...lastState, filterChanged: true }, false);
    ui.toast(say('Neighbours changed · city rebuilt'), 'done');
  },
});

function togglePlay() {
  if (!play) return;
  if (!play.active && (openId || underground)) { exitZone(); setTimeout(() => play.start(), 1200); return; }
  closeModal();
  play.toggle({ at: area });
}

// ---------- actions on agents ----------
function applyOverrides(state) {
  const now = Date.now();
  return {
    ...state,
    hiddenCount: state.projects.filter((p) => hiddenProjects.has(p.id)).length,
    projects: state.projects.filter((p) => !hiddenProjects.has(p.id)).map((p) => ({
      ...named(p),
      tasks: p.tasks?.filter((t) => !t.agentId || inAccount(p.agents.find((a) => a.id === t.agentId) || {})),
      agents: p.agents.filter((a) => !deleted.has(a.id) && inAccount(a)).map((a) => {
        if (readOnlyAgent(a, p)) return { ...a, readOnly: true };
        if (tagsNow.has(a.id)) a = { ...a, tag: tagsNow.get(a.id) };
        if (talking.has(a.id)) return { ...a, status: 'working', activity: say('Talking to you'), idleMs: 0 };
        if ((whipped.get(a.id) || 0) > now && a.status !== 'working') return { ...a, status: 'working', activity: say('Back to work after the whip'), idleMs: 0 };
        if ((summoned.get(a.id) || 0) > now && a.status === 'home') return { ...a, status: 'idle', activity: say('You called it: on its way to its desk') };
        if (sentHome.has(a.id)) {
          // it started working (you wrote to it): it comes back. In the demo they work at random, so there it only comes back if you call it
          if (!DEMO && (a.status === 'working' || a.status === 'help')) { sentHome.delete(a.id); saveSentHome(); return a; }
          return { ...a, status: 'home', activity: say('At home: you sent it') };
        }
        if (a.status === 'home') return { ...a, status: 'idle' }; // nobody goes home on their own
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

function writableAgent(id) {
  const found = findAgent(id);
  return found && !found.agent.readOnly ? found : null;
}

function openAgent(id) {
  const f = findAgent(id);
  if (!f) return;
  notices.clear(f.agent.id);
  openAgentModal(f.agent, f.project, {
    demo: DEMO, onStarted,
    toast: (t, k) => ui.toast(t, k),
    onSummon: (aid) => summon(aid, false),
    onSendHome: (aid) => sendHome(aid),
    onBusy: (aid, on) => { if (!aid) return; if (on) talking.add(aid); else talking.delete(aid); refreshView(); },
    onTag: (aid, anchor, done) => editTag(aid, anchor, done),
    onDeleted: (aid, trash) => {
      deleted.add(aid);
      ui.toast(f.agent.provider === 'hermes' ? say('Session hidden') : `${say('{name} deleted', { name: agentName(aid) })}${trash ? ` ${say('· it is in ~/.rsc-city/trash')}` : ''}`, 'done');
      refreshView();
    },
  });
}

// the team and the board of a project
function openBoard(id) {
  const project = lastState?.projects.find((p) => p.id === id);
  if (!project) return;
  openBoardModal(project, {
    demo: DEMO, toast: (t, k) => ui.toast(t, k), where: (aid) => crew.where(aid),
    onAgent: (aid) => openAgent(aid), onNewAgent: (p) => newAgent(p), onTag: (aid, anchor) => editTag(aid, anchor), onStarted,
  });
}
// who has scored the most on the court
const openRanking = () => openRankingModal({ find: findAgent, onAgent: (id) => openAgent(id) });
// the boards in the zones: repainted only if something changed
function paintBoards(projects) {
  for (const p of projects) {
    const bd = zones.get(p.id)?.zone.board;
    if (!bd) continue;
    const key = boardKey(p);
    if (bd.key !== key) { bd.key = key; drawBoard(bd.canvas, p); bd.tex.needsUpdate = true; }
  }
  refreshBoard(projects);
}

// what it does: kept on the server (in the demo, only while the page lasts)
function editTag(id, anchor, done) {
  const f = findAgent(id);
  if (!f || f.agent.readOnly) return;
  openTagEditor(anchor, {
    name: agentName(f.agent.id), value: f.agent.tag || '',
    onSave: async (tag) => {
      const old = f.agent.tag || '';
      if (tag === old || !writableAgent(id)) return;
      tagsNow.set(f.agent.id, tag);
      refreshView(); done?.(tag);
      if (DEMO) return;
      try { await api('/api/agent/tag', { provider: f.agent.provider, id: f.agent.id, tag }); }
      catch (err) { ui.toast(say('I could not save the tag: {why}', { why: err.message || err }), 'help'); tagsNow.set(f.agent.id, old); refreshView(); done?.(old); }
    },
  });
}

// what a project is called: kept on the server too. The sign of its zone is drawn when the HQ is built
function editName(id, anchor) {
  const p = lastState?.projects.find((x) => x.id === id);
  if (!p || p.readOnly) return;
  const folder = p.folder || p.path.split(/[\\/]/).pop();
  const show = (name) => { namesNow.set(id, name); lastState = applyOverrides(lastRaw); reconcile({ ...lastState, filterChanged: true }, false); };
  openNameEditor(anchor, {
    value: p.name, folder,
    onSave: async (name) => {
      if ((name || folder) === p.name) return;
      show(name || folder);
      if (DEMO) return;
      try { await api('/api/project/name', { project: p.path, name }); }
      catch (err) { ui.toast(say('I could not save the name: {why}', { why: err.message || err }), 'help'); show(p.name); }
    },
  });
}

// ---------- whip mode ----------
// With the whip (button or L key), a click on an idle agent
// cracks the whip at it and sends it a real message to go on with its task.
const whip = OFFICE ? null : createWhip({ scene, camera, onToggle: (on) => { if (on) kill?.setOn(false); ui.toast(on ? say('Whip mode: click an idle agent') : say('Whip put away'), 'done'); } });
// gun mode: a shot at an agent kills it and asks whether we really remove it
const kill = OFFICE ? null : createKill({ scene, camera, onToggle: (on) => { if (on) whip.setOn(false); ui.toast(on ? say('Gun mode: click an agent to delete it') : say('Gun put away'), on ? 'help' : 'done'); } });
let whipShown = false;
const WHIP_TEXT = () => localStorage.getItem('rsc-whip-text') || say('Go on with what you were doing until it is finished.');
async function whipAgent(id, { from = null, asked = false } = {}) {
  const f = findAgent(id);
  const rec = crew.people.get(String(id).split('/')[0]);
  if (!f || !rec || !whip) return;
  const { agent, project } = f;
  const name = agentName(agent.id);
  if (readOnlyAgent(agent, project)) { ui.toast(say('{name} can only be watched for now', { name }), 'help'); return; } // the whip never fakes work on an agent the city only watches
  if (agent.status === 'working' || talking.has(agent.id)) {
    whip.lash(rec.person, { from, text: say('Already at it!'), onCrack: () => rec.person.playOnce?.('hit', { upper: true }) });
    ui.toast(say('{name} is already working: no need', { name }), 'done');
    return;
  }
  if (agent.status === 'help') {
    whip.lash(rec.person, { from, text: say('Ouch!'), onCrack: () => rec.person.playOnce?.('hit', { upper: true }) });
    ui.toast(say('{name} is waiting for your answer: open its chat and reply', { name }), 'help');
    return;
  }
  if (agent.status === 'home') return;
  if (!DEMO && !asked && fromAnother(agent)) { // when you have answered, it may be doing something else: it looks again
    if (await mayWrite(agent, { way: () => wayOf(agent) })) whipAgent(id, { from, asked: true });
    return;
  }
  whip.lash(rec.person, {
    from,
    text: say('CRACK!'),
    onCrack: () => {
      if (!writableAgent(id)) return;
      rec.person.playOnce?.('hit', { upper: true });
      whipped.set(agent.id, Date.now() + (DEMO ? 25_000 : 45_000));
      refreshView();
      ui.toast(say('{name} is back to work', { name }), 'done');
      if (!DEMO) sendWhip(agent, project).catch((err) => { whipped.delete(agent.id); refreshView(); ui.toast(say('I could not send it the message: {why}', { why: err.message || err }), 'help'); });
    },
  });
}
async function killAgent(id) {
  const f = writableAgent(id);
  const rec = crew.people.get(String(id).split('/')[0]);
  if (!f || !rec || !kill || killing.has(rec.id) || rec.person.dead) return;
  const { agent } = f;
  killing.add(rec.id);
  kill.shoot(rec.person);
  rec.person.die?.();
  await new Promise((r) => setTimeout(r, 1100)); // let it be seen falling before asking
  const gone = await confirmDelete(agent);
  if (!gone) {
    // spared (or it could not be deleted): it gets up and goes back to its business
    rec.person.restore?.();
    killing.delete(rec.id);
    refreshView();
    return;
  }
  killing.delete(rec.id);
  refreshView();
}

// the "are you sure?" window and, if you say yes, the real deletion. Returns whether it is gone
async function confirmDelete(agent) {
  if (!writableAgent(agent.id)) return false;
  const name = agentName(agent.id);
  const yes = await kill.confirmKill({ name, prompt: agent.prompt || agent.title || '', working: agent.status === 'working' });
  if (!yes) { ui.toast(say('{name} is back from the dead', { name }), 'done'); return false; }
  return deleteAgent(agent);
}
// you have already said yes. Returns whether it is gone
async function deleteAgent(agent) {
  if (!writableAgent(agent.id)) return false;
  const name = agentName(agent.id);
  try {
    let trash = null;
    if (!DEMO) trash = (await (await api('/api/agent/delete', { provider: agent.provider || 'claude', id: agent.id })).json()).trash;
    deleted.add(agent.id);
    ui.toast(`${say('{name} is gone', { name })}${trash ? ` ${say('· its session is in ~/.rsc-city/trash')}` : ''}`, 'done');
    return true;
  } catch (err) {
    ui.toast(say('I could not delete it: {why}', { why: err.message || err }), 'help');
    return false;
  }
}

// the agents as they are in the HQ, for play mode: you talk to them, and they fall if you shoot them
function playAgents() {
  const out = [];
  for (const rec of crew?.people.values() || []) {
    const a = rec.agent;
    if (!rec.person.root.visible || rec.person.dead || deleted.has(a.id) || killing.has(a.id)) continue;
    out.push({ id: a.id, readOnly: !!a.readOnly, provider: a.provider || 'claude', name: agentName(a.id), prompt: a.prompt, title: a.title, status: a.status, person: rec.person });
  }
  return out;
}

// what it can tell you over a coffee: all of it is already on the screen somewhere
function aboutAgent(id) {
  const f = findAgent(id);
  if (!f) return null;
  const { agent: a, project: p } = f;
  return { title: a.title || a.prompt || '', status: a.status, project: p.name, team: p.agents.length, todo: (p.tasks || []).filter((x) => x.state === 'todo').length };
}

// sends the message to its session, as if you had typed it; the answer is left running
async function sendWhip(agent, project) {
  const provider = agent.provider || 'claude';
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('rsc-prefs-' + provider) || '{}'); } catch {}
  const rid = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const res = await api('/api/agent/send', { rid, provider, id: agent.id, project: project.path, cwd: agent.cwd, text: WHIP_TEXT(), ...prefs, fresh: false, fork: false });
  if (!res.ok) throw new Error(res.statusText || 'error');
  const reader = res.body?.getReader();
  if (!reader) return;
  const dec = new TextDecoder(); let buf = ''; // the stream is read, not just drained: an error event says the work never started
  for (;;) {
    const { value, done } = await reader.read(); if (done) break;
    buf += dec.decode(value, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue; const ev = JSON.parse(line);
      if (ev.type === 'error') throw new Error(ev.text || 'error'); }
  }
}

function newAgent(project) {
  if (project.readOnly) return;
  openAgentModal(null, project, {
    demo: DEMO, toast: (t, k) => ui.toast(t, k), onStarted,
    // until the server reads the new session, the tag is already set
    onCreated: (id, tag) => { if (tag) tagsNow.set(id, tag); if (DEMO) window.dispatchEvent(new CustomEvent('rsc-demo-agent', { detail: { project: project.id, id, tag } })); },
  });
}

function sendHome(id) {
  const f = writableAgent(id);
  if (!f || !['idle', 'done'].includes(f.agent.status)) return;
  sentHome.add(f.agent.id); saveSentHome();
  ui.toast(say('{name} is going home', { name: agentName(f.agent.id) }), 'done');
  refreshView();
}

function summon(id, andOpen) {
  const f = writableAgent(id);
  if (!f) return;
  if (sentHome.delete(f.agent.id)) saveSentHome();
  summoned.set(f.agent.id, Date.now() + 10 * 60_000);
  ui.toast(say('{name} is going back to its desk in {p}', { name: agentName(f.agent.id), p: f.project.name }), 'done', 'call');
  if (openId !== f.project.id) enterZone(f.project.id);
  refreshView();
  if (andOpen) setTimeout(() => openAgent(f.agent.id), 300);
}

function showProjects() {
  if (!lastState) return;
  openProjectsModal({ ...lastRaw, projects: lastRaw.projects.map(named) }, { demo: DEMO, hidden: hiddenProjects, onToggle: (ids, hide) => setProjectHidden(ids, hide), onGo: (id) => enterZone(id), onNewAgent: (p) => newAgent(p), toast: (t, k) => ui.toast(t, k) });
}

// what is removed from the city (old towers, props, the whole city when rebuilt) leaves the
// graphics card as soon as it is unused; it waits a moment in case the new things share parts
const retiring = new Set();
let retireT = 0;
function retire(root) {
  if (!root) return;
  gatherResources(root, retiring);
  if (!retireT) retireT = setTimeout(() => { retireT = 0; disposeResources(retiring, gatherResources(scene)); retiring.clear(); }, 0);
}

// ---------- build the city and the HQ ----------
function buildCity(n, m) {
  if (city) { retire(city.group); scene.remove(city.group); }
  city = createCity(n, m);
  scene.add(city.group);
  if (hq) { retire(hq.group); hq.court.dispose(); scene.remove(hq.group); disposeLabels(hq.group); hq = null; }
}

// CSS2DRenderer does not remove from the DOM the labels of objects taken out of the scene
function disposeLabels(obj) {
  obj.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
}

let signTags = [];
const areaTags = {}; // café and court signs
function buildHQ(projects) {
  const before = hq;
  if (hq) { retire(hq.group); hq.court.dispose(); if (hq.staff) { retire(hq.staff); hq.staff.parent?.remove(hq.staff); } scene.remove(hq.group); disposeLabels(hq.group); }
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
  for (const k of ['cafe', 'court', 'skate', 'pad']) {
    const t = areaTags[k] = floatTag('btag area', () => focusArea(k));
    hq.group.add(t);
  }
  signTags = [...zones.values()].map((e) => e.tag).concat(Object.values(areaTags));
  placeTags();
  hq.setCut(azIndex, 0);
  hq.setRoof(!!before && !play?.active, 0);
  if (!before) setTimeout(() => { if (!play?.active) hq.setRoof(true, 2.2); }, 900); // when you go in, the roof opens
  if (openId && zones.has(openId)) zones.get(openId).zone.halo.visible = true;
  applyDaylight();
}

// the sign of each zone, over its back edge (depending on how you turn the camera): it does not cover people
function placeTags() {
  const fx = -Math.sign(Math.sin(Math.PI / 4 + azIndex * Math.PI / 2)), fz = -Math.sign(Math.cos(Math.PI / 4 + azIndex * Math.PI / 2));
  const put = (t, a, y) => t.position.set(a.x - hq.group.position.x + fx * a.w * 0.1, y, a.z - hq.group.position.z + fz * a.d * 0.5);
  put(areaTags.cafe, hq.cafe, 4.6); put(areaTags.court, hq.courtArea, 7); put(areaTags.skate, hq.skate, 5.4); put(areaTags.pad, hq.pad, 5.4);
  for (const { zone: z, tag } of zones.values()) tag.position.set(z.x + fx * z.w * 0.12 - hq.group.position.x, FLOOR_Y + 3.4, z.z + fz * z.d * 0.46 - hq.group.position.z);
}

function floatTag(cls, onClick) {
  const el = document.createElement('button');
  el.className = cls;
  el.addEventListener('pointerdown', (e) => e.stopPropagation()); // so the camera does not keep the click
  el.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  const obj = new CSS2DObject(el);
  obj.center.set(0.5, 1);
  return obj;
}

// the brain room is built the first time you go down (or if the brain has grown a lot)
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

// framing: a rectangle of the floor (with some height) seen in isometric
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
// home framing: the whole campus, in the gap the panels leave
const homeTarget = new THREE.Vector3();
function frameHome(force = false) {
  if (!hq) return;
  const f = frameRect(hq.frame, 5);
  const wide = innerWidth > 900;
  const usableW = innerWidth - (wide ? 290 : 20), usableH = innerHeight - 170;
  viewSize = Math.max((f.h / usableH) * innerHeight, (f.w / usableW) * innerHeight) * 0.94;
  const px = viewSize / innerHeight;
  homeTarget.copy(f.c).addScaledVector(new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), (wide ? -125 : 0) * px);
  homeTarget.addScaledVector(new THREE.Vector3(-Math.sin(az), 0, -Math.cos(az)), (28 * px) / Math.sin(ELEV)); // the totals go at the top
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
    const copies = new Set(p.agents.flatMap((a) => (a.copy ? [a.copy.id] : []))).size;
    const chips = ['help', 'working', 'done', 'idle'].filter((s) => c[s]).map((s) => `<span class="chip ${s}">${c[s]}</span>`).join('');
    const html = `${p.brain ? `<span class="bbrain" title="${say('It has an RSC brain')}">${ico('brain', { size: 12 })}</span>` : ''}<span class="bname">${escapeHtml(p.name)}</span>${p.loc ? `<span class="bloc">${fmtLoc(p.loc)}</span>` : ''}${copies > 0 ? `<span class="bcopies" title="${tn(copies, '{n} working copy besides the main one', '{n} working copies besides the main one')}">${ico('branch', { size: 12 })}${copies}</span>` : ''}${chips}`;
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
  set(areaTags.court, `${ico('ball', { size: 13 })}<span class="bname">${say('Court')}</span><span class="bloc">${escapeHtml(hq.court.text)}</span>`);
  const s = crew.onSkate();
  set(areaTags.skate, `${ico('skate', { size: 14 })}<span class="bname">${say('Skatepark')}</span>${s ? `<span class="chip idle">${s}</span>` : ''}`);
  set(areaTags.pad, `${ico('fly', { size: 14 })}<span class="bname">${padName(T.id)}</span>`);
}

let pendingKey = '', pendingAt = 0;
function reconcile(state, firstLoad) {
  const projects = state.projects;
  // the plan: if it changes (new project, more desks, much more code) the HQ is rebuilt. It waits for
  // the data to settle, and never does it while you are playing inside or in a brain room
  const key = layoutKey(planOf(projects));
  const now = performance.now();
  if (key !== pendingKey) { pendingKey = key; pendingAt = now; }
  // just started, the server is still counting lines: wait for all of them so as not to rebuild every moment
  if (projects.some((p) => p.loc == null) && now < 60_000) pendingAt = now;
  const settled = firstLoad || state.filterChanged || forceRebuild || !hq || now - pendingAt > 1500;
  if (!hq || forceRebuild || (key !== hq.key && settled && !play?.active && !underground)) {
    const cells = campusCells(layoutHQ(planOf(projects)), LOT_STEP, ROAD);
    const fresh = !city || forceRebuild || city.coreN !== cells.n || city.coreM !== cells.m;
    if (fresh) buildCity(cells.n, cells.m);
    forceRebuild = false;
    if (openId && !projects.some((p) => p.id === openId)) { openId = null; document.body.classList.remove('inside'); ui.renderPanel(null); }
    buildHQ(projects);
    crew.resettle();
    frameHome(fresh && !openId);
    if (openId) enterZone(openId);
  }
  // notices: who has just asked for help or finished
  notices.sync(projects.flatMap((p) => p.agents));
  // those of a newly arrived project wait until its zone exists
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

// ---------- camera: going in and out ----------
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

let area = null; // 'cafe' | 'court' | 'skate' | 'pad': looking at a common area
function lookAt(rect, { h = 3, pad = 1.25, panel = false } = {}) {
  const f = frameRect(rect, h);
  const side = panel && innerWidth > 900 ? 380 : 0, left = !panel && innerWidth > 900 ? 290 : 0;
  const usableW = Math.max(300, innerWidth - side - left), usableH = innerHeight - 170;
  const need = Math.max((f.h / usableH) * innerHeight, (f.w / usableW) * innerHeight) * pad;
  const zoom = THREE.MathUtils.clamp(viewSize / need, controls.minZoom, controls.maxZoom);
  const px = viewSize / zoom / innerHeight;
  // centred in the gap the panels leave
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

// the café, the court, the skatepark or the pad up close
function focusArea(k) {
  if (!hq) return;
  if (openId) exitZone(true);
  const fresh = area !== k;
  area = k;
  lookAt({ cafe: hq.cafe, court: hq.courtArea, skate: hq.skate, pad: hq.pad }[k], { pad: 1.1 });
  if (k === 'pad' && fresh && !OFFICE) ui.toast(say('Press G to go down and fly'), 'done');
}

// ---------- basement: the brain ----------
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
  const { basement } = entry;
  let data;
  if (DEMO) data = entry.graphData || demoBrain(project);
  else {
    const res = await fetch(`/api/brain?project=${encodeURIComponent(project.path)}`).catch(() => null);
    if (!res?.ok) return;
    data = await res.json().catch(() => null);
    if (!data) return;
  }
  if (entry.basement !== basement) return; // it was rebuilt meanwhile
  const print = JSON.stringify([data.notes.map((n) => [n.id, n.title, n.mtime, n.created]), data.links]);
  if (print === entry.brainPrint && basement.hasGraph()) return;
  entry.brainPrint = print;
  basement.setGraph(data);
  entry.graphData = data;
  if (underground && zones.get(openId) === entry) renderBrainPanel();
}
// while you are down there, the notes the agents write appear by themselves
setInterval(() => {
  const entry = zones.get(openId), project = currentProject();
  if (underground && !DEMO && !document.hidden && entry?.basement && project) loadGraph(entry, project);
}, 10_000);

function enterBasement() {
  if (!zones.get(openId) || !currentProject()?.brain || underground) return;
  fade(() => {
    const entry = zones.get(openId), project = currentProject(); // now, not before the fade: the HQ may have been rebuilt meanwhile
    if (!entry || !project?.brain) return;
    ensureBasement(entry, project);
    underground = true;
    document.body.classList.add('underground');
    city.group.visible = backdrop.around.visible = false;
    hq.group.visible = false;
    entry.basement.group.visible = true;
    entry.basement.setCut(FRONT[azIndex], 1);
    controls.target.set(entry.zone.x, 0.26 - entry.basement.H * 0.55, entry.zone.z);
    camera.zoom = Math.min(controls.maxZoom, viewSize / (entry.basement.inner * 1.35));
    const pxToWorld = viewSize / camera.zoom / innerHeight;
    controls.target.addScaledVector(new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), (innerWidth > 1100 ? 20 : innerWidth > 900 ? 190 : 0) * pxToWorld);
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
    city.group.visible = backdrop.around.visible = true;
    hq.group.visible = true;
    if (entry?.basement) entry.basement.group.visible = false;
    if (openId && !then) enterZone(openId);
    if (lastState) reconcile(lastState, false);
    then?.();
  });
}

// made-up graph for demo mode
function demoBrain(project) {
  const folders = ['product', 'decisions', 'architecture', 'customers', 'research'];
  const words = [say('Payments'), 'Onboarding', 'API', say('Invoices'), 'Roadmap', 'Stripe', say('Security'), 'Postgres', say('Pricing'), say('Support'), say('Metrics'), 'Login', 'Emails', 'Deploy', 'Tests'];
  const r = rng(hash(project.id));
  const DAYS = 86400000;
  const notes = Array.from({ length: 160 }, (_, i) => ({
    id: 'n' + i, title: `${words[i % words.length]} ${Math.floor(i / words.length) + 1}`,
    folder: folders[Math.floor(r() * folders.length)], mtime: Date.now() - r() * 20 * DAYS,
    excerpt: say("Sample note from the project's brain: decisions, lessons and context the agents read before working."), degree: 0,
  }));
  for (const n of notes) n.created = r() < 0.3 ? n.mtime : n.mtime - r() * 30 * DAYS;
  const links = [];
  for (let i = 1; i < notes.length; i++) {
    links.push(['n' + i, 'n' + Math.floor(r() * Math.min(i, 12))]);
    if (r() < 0.6) links.push(['n' + i, 'n' + Math.floor(r() * i)]);
  }
  for (const [a, b] of links) { notes[+a.slice(1)].degree++; notes[+b.slice(1)].degree++; }
  return { notes, links };
}

// keep: the camera does not go back to the overview (you are going somewhere else)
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
    if (e.key === 'Escape') { if (!closeTagEditor() && !closeModal() && !play.getUp()) play.stop(); } else if ((e.key === 'g' || e.key === 'G') && !modalOpen()) play.stop();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return; // browser shortcuts
  if ((e.key === 'g' || e.key === 'G') && !modalOpen() && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { togglePlay(); return; }
  if (e.key === 'Escape') { if (closeTagEditor() || closeModal()) return; if (underground) exitBasement(); else exitZone(); return; }
  if (modalOpen() || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === 'p' || e.key === 'P') { e.preventDefault(); showProjects(); } // so the letter does not end up in the search box
  if ((e.key === 't' || e.key === 'T') && openId && !underground) openBoard(openId);
  if (e.key === 'q' || e.key === 'Q') rotateCamera(-1);
  if (e.key === 'e' || e.key === 'E') rotateCamera(1);
  if ((e.key === 'l' || e.key === 'L') && whipShown) whip?.setOn(!whip.on);
  if ((e.key === 'k' || e.key === 'K') && whipShown) kill?.setOn(!kill.on);
});

// click: people first, then brains, then the zone of the floor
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
  // one box per person: checking their animated mesh vertex by vertex froze the click
  let who = null, near = Infinity;
  for (const r of crew.people.values()) {
    if (!r.person.root.visible) continue;
    r.person.root.getWorldPosition(_foot);
    _body.min.set(_foot.x - 0.42, _foot.y, _foot.z - 0.42); _body.max.set(_foot.x + 0.42, _foot.y + 2.3, _foot.z + 0.42);
    const hit = ray.ray.intersectBox(_body, _hit);
    if (hit && hit.distanceTo(ray.ray.origin) < near) { near = hit.distanceTo(ray.ray.origin); who = r.id; }
  }
  const holo = [], boards = [], ranks = [];
  hq.group.traverse((o) => { if (o.userData.brainOf) holo.push(o); if (o.userData.boardOf) boards.push(o); if (o.userData.ranking) ranks.push(o); });
  // whoever plays behind the ranking does not take its click
  if (ray.intersectObjects(ranks, false)[0]?.distance < near) { openRanking(); return; }
  if (who) { if (kill?.on) killAgent(who); else if (whip?.on) whipAgent(who); else openAgent(who); return; }
  const wb = ray.intersectObjects(boards, false)[0];
  if (wb) { openBoard(wb.object.userData.boardOf); return; }
  const bh = ray.intersectObjects(holo, false)[0];
  if (bh) { const id = bh.object.userData.brainOf; if (openId === id) enterBasement(); else { enterZone(id); setTimeout(() => { if (openId === id) enterBasement(); }, 1150); } return; }
  const at = floorPoint();
  const zone = at && hq.zoneAt(at.x, at.z);
  if (zone) { if (openId !== zone.id) enterZone(zone.id); return; }
  const inRect = (r) => at && at.x > r.minX && at.x < r.maxX && at.z > r.minZ && at.z < r.maxZ;
  for (const [k, r] of [['cafe', hq.cafe], ['court', hq.courtArea], ['skate', hq.skate], ['pad', hq.pad]]) if (inRect(r)) { if (area !== k) focusArea(k); return; }
  exitZone();
});
// where the mouse ray touches the floor of the HQ
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_Y);
const floorPoint = () => ray.ray.intersectPlane(floorPlane, new THREE.Vector3());

// brain notes under the mouse
labels.domElement.addEventListener('pointermove', (e) => {
  if (!underground) return;
  const entry = zones.get(openId);
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const note = entry?.basement?.pick(ray);
  labels.domElement.style.cursor = note ? 'pointer' : '';
  if (note && note.id !== hoveredNote?.id) { hoveredNote = note; renderBrainPanel(); }
});

// ---------- day and night ----------
function hourNow() {
  if (params.has('hour')) return Number(params.get('hour'));
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
}

// at night: less sun, dark sky and lit windows (the HQ, the blocks and the houses). In space and
// in the neon grid the light is constant. ?hour=22 forces an hour.
let nightGlow = 0; // 0 = day, 1 = deep night
const baseLights = { sun: sun.intensity, hemi: hemi.intensity, rim: rim.intensity };
function applyDaylight() {
  if (T.id === 'space' || T.id === 'neon') return;
  const h = hourNow();
  // dawn from 6 to 8, dusk from 19 to 21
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

// ---------- loop ----------
const timer = new THREE.Timer();
const clock = frameClock();
const wake = () => clock.touch(performance.now());
for (const event of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'focus', 'resize']) {
  window.addEventListener(event, wake, { passive: true, capture: true });
}
let skipShadow = false;
function frame(now = performance.now()) {
  requestAnimationFrame(frame); // first of all: if something fails in a frame, the page goes on
  if (!clock.draw(now, { hidden: document.hidden, focused: document.hasFocus(), play: play?.active, tween: tweening() })) return;
  document.body.classList.toggle('resting', clock.resting);
  if (light) {
    sun.shadow.needsUpdate ||= !skipShadow;
    skipShadow = !skipShadow;
  }
  renderer.info.reset();
  timer.update();
  const dt = Math.min(play?.active ? 0.05 : 0.1, timer.getDelta());
  const t = timer.getElapsed();
  updateTweens(dt);
  if (play?.active) play.update(dt, t); else controls.update();
  if (city) {
    city.updateCars(dt);
    city.life?.update(dt, t, { zoom: camera.zoom, playing: !!play?.active, cam: play?.active ? play.camera.position : null });
  }
  // shadows: they follow what you look at (in play mode, play.js moves them)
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
  if (!play?.active) backdrop.update(dt, camera.zoom, viewSize / 2, city?.size);
  whip?.update(dt);
  kill?.update(dt);
  const whipShow = !!hq && !OFFICE && !currentProject()?.readOnly && !underground && !play?.active;
  if (whipShow !== whipShown) { whipShown = whipShow; whip?.shown(whipShow); kill?.shown(whipShow); }
  composer.render();
  labels.render(scene, play?.active ? play.camera : camera);
}

// ---------- data ----------
let first = true;
// who has just asked for help or finished. It compares what the server says with what it said before, and not with what is
// seen in the HQ: that also carries what you have just done, and an old message would look new
const lastStatus = new Map();
function tell(state) {
  for (const p of state.projects) for (const a of p.agents) {
    const n = noticeOf(a, lastStatus.get(a.id));
    lastStatus.set(a.id, a.status);
    if (!n || chatOf() === a.id || hiddenProjects.has(p.id) || deleted.has(a.id) || !inAccount(a)) continue; // with its chat open, you are already reading it
    const zone = zones.get(p.id)?.zone;
    notices.push({ ...n, project: p.name, who: `${agentName(a.id)}${a.tag ? ` (${a.tag})` : ''}`, color: zone ? '#' + new THREE.Color(zone.accent).getHexString() : '' });
  }
}
function onState(state) {
  update.seen(state.version);
  lastRaw = state;
  seeAccounts(state.accounts);
  for (const [id, until] of summoned) if (until < Date.now()) summoned.delete(id);
  state = applyOverrides(state);
  lastState = state;
  tell(lastRaw);
  reconcile(state, first);
  if (first) {
    setInterval(applyDaylight, 60_000);
    ui.ready();
    // you changed the city while playing: you go on playing in the new one
    if (play && sessionStorage.getItem('rsc-back-to-play')) { sessionStorage.removeItem('rsc-back-to-play'); setTimeout(() => { if (!play.active) play.start(); }, 600); }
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

crew = createCrew({ scene, getHQ: () => hq, getCity: () => city, onAgent: (id) => openAgent(id), called: (id) => (summoned.get(id) || 0) > Date.now(), demo: DEMO, held: demoHeld });
if (!OFFICE) play = createPlay({
  scene, renderPass, labels: labels.domElement, backdrop, orthoCamera: camera, T,
  renderer, bloom, hemi, rim, sun, // the Wasteland changes exposure, bloom and lights (and gives them back on return)
  getCity: () => city, getHQ: () => hq, isBlocked: () => modalOpen() || !!document.querySelector('.tagpop, dialog[open]'),
  onStart: () => { controls.enabled = false; queueMicrotask(() => notices.draw()); city?.life?.setPlay(true); hq?.setCut(null); hq?.setRoof(false); if (lastState) updateTags(lastState.projects); },
  onStop: () => { controls.enabled = true; notices.draw(); city?.life?.setPlay(false); hq?.setCut(azIndex); hq?.setRoof(true); placeCamera(); if (lastState) updateTags(lastState.projects); },
  getAgents: playAgents, getCrew: () => crew, aboutAgent,
  onTalk: (id) => openAgent(id),
  onBoard: (id) => openBoard(id),
  onWhipAgent: (id, hand) => whipAgent(id, { from: hand }),
  onKillAgent: async (a) => {
    const f = writableAgent(a.id);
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
loadPeople().then(connect, (e) => console.error('Could not load the characters', e)); // the 3D characters, before anyone else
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
