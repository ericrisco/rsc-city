// El tablón de cada proyecto: tarjetas que escribes tú y que puedes encargar a un agente.
// Una tarjeta está por hacer ('todo'), en la cola de un agente ocupado ('queued'), en sus manos
// ('doing') o hecha ('done').
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boards, saveState, hiddenInfo } from './state.mjs';
import { send, isRunning, MODELS, MODES } from './agents.mjs';

const MAX_TEXT = 2000, MAX_CARDS = 200, KEEP_DONE = 40;
const QUEUE_PAUSE_MS = 8000; // entre que un agente acaba y coge la siguiente: por si le contestas tú
const GONE_MS = 30_000;      // sin ver a un agente este rato, se da por ido
const clean = (s, n) => String(s ?? '').trim().slice(0, n);
export const tasksOf = (project) => boards()[project] || [];

function find(project, id) { return tasksOf(project).find((t) => t.id === id); }

export function addTask(project, { text, tag }) {
  const t = clean(text, MAX_TEXT);
  if (!t) throw new Error('Escribe la tarea');
  const list = (boards()[project] ||= []);
  if (list.length >= MAX_CARDS) throw new Error('El tablón está lleno: borra alguna tarjeta');
  const card = { id: crypto.randomUUID(), text: t, tag: clean(tag, 28), state: 'todo', createdAt: Date.now() };
  list.push(card);
  saveState();
  return card;
}

export function editTask(project, id, { text, tag }) {
  const c = find(project, id);
  if (!c) throw new Error('Esa tarjeta ya no está');
  if (c.state === 'doing') throw new Error('Ya se la has encargado a un agente: díselo en su chat');
  if (text !== undefined && clean(text, MAX_TEXT)) c.text = clean(text, MAX_TEXT);
  if (tag !== undefined) c.tag = clean(tag, 28);
  saveState();
}

// a mano solo se mueve entre «por hacer» y «hecho»: a «en marcha» se llega encargándola
export function moveTask(project, id, state) {
  const c = find(project, id);
  if (!c || !['todo', 'done'].includes(state)) throw new Error('No se puede mover ahí');
  c.state = state;
  delete c.error; delete c.result; delete c.queuedAt; delete c.held; delete c.model; delete c.mode;
  if (state === 'done') c.doneAt = Date.now(); else { delete c.agentId; delete c.provider; delete c.doneAt; delete c.startedAt; }
  prune(project);
  saveState();
}

export function deleteTask(project, id) {
  boards()[project] = tasksOf(project).filter((t) => t.id !== id);
  saveState();
}

function prune(project) {
  const old = tasksOf(project).filter((t) => t.state === 'done').sort((a, b) => b.doneAt - a.doneAt).slice(KEEP_DONE).map((t) => t.id);
  if (old.length) boards()[project] = tasksOf(project).filter((t) => !old.includes(t.id));
}

const isBusy = (a) => a.status === 'working' || a.status === 'help' || isRunning(a.id);
const queueOf = (project, agentId) => tasksOf(project).filter((t) => t.state === 'queued' && t.agentId === agentId).sort((a, b) => a.queuedAt - b.queuedAt);
const doingOf = (project, agentId) => tasksOf(project).filter((t) => t.state === 'doing' && t.agentId === agentId);
// la cola de un agente no sigue sola: espera a que tú digas «Empezar ya»
function hold(project, agentId, why) { for (const t of queueOf(project, agentId)) t.held = why; }

// encargar la tarjeta: a uno nuevo, a uno libre (sigue su sesión) o a la cola de uno ocupado.
// Si ya estaba en su cola y él está libre, es «Empezar ya»: se salta el turno.
export function startTask(project, id, { agent, provider, model, mode }, onChange) {
  const c = find(project, id);
  if (!c) throw new Error('Esa tarjeta ya no está');
  if (c.state === 'doing') throw new Error('Esa tarjeta ya la tiene un agente');
  provider = agent?.provider || (provider === 'codex' ? 'codex' : 'claude');
  model = MODELS[provider].some((m) => m.id === model) ? model : '';
  mode = MODES[provider].some((m) => m.id === mode) ? mode : '';
  delete c.error; delete c.doneAt; delete c.result; delete c.held;
  if (agent) {
    const own = c.state === 'queued' && c.agentId === agent.id;
    if (own && isBusy(agent)) throw new Error('Está ocupado: empezará en cuanto acabe');
    if (!own && (isBusy(agent) || queueOf(project, agent.id).some((t) => t !== c && !t.held))) {
      Object.assign(c, { state: 'queued', provider, agentId: agent.id, model, mode, queuedAt: Date.now() });
      delete c.startedAt;
      saveState();
      return 'queued';
    }
    // se paró con otra a medias: esa vuelve a «por hacer», que no se dé por hecha con esta
    for (const t of doingOf(project, agent.id)) { t.state = 'todo'; t.error = 'Se quedó a medias'; delete t.agentId; }
  }
  launch(project, c, { agent, provider, model, mode }, onChange);
  onChange();
  return 'doing';
}

function launch(project, c, { agent, provider, model, mode }, onChange) {
  Object.assign(c, { state: 'doing', provider, agentId: agent?.id || null, startedAt: Date.now() });
  delete c.queuedAt; delete c.held; delete c.model; delete c.mode;
  saveState();
  let error = '';
  send({ provider, id: agent?.id, cwd: agent?.cwd || project, text: c.text, model, mode, fresh: !agent, tag: agent ? '' : c.tag }, (ev) => {
    if (ev.type === 'init' && ev.sessionId) {
      if (agent && ev.sessionId !== agent.id) for (const t of queueOf(project, agent.id)) t.agentId = ev.sessionId; // sigue en otra sesión: la cola va con él
      c.agentId = ev.sessionId; saveState(); onChange();
    }
    if (ev.type === 'error') error = ev.text;
    // no ha podido con ella: vuelve a «por hacer» con el motivo
    if (ev.type === 'end' && c.state === 'doing' && ev.code !== 0) {
      c.state = 'todo'; c.error = clean(error || 'Se ha parado antes de acabar', 200);
      if (c.agentId) hold(project, c.agentId, 'Falló la anterior');
      delete c.agentId; saveState(); onChange();
    }
  }, () => {});
}

// si hay dos ciudades abiertas (la normal y la de desarrollo), solo una lanza la tarjeta.
// → 0 si la lanza esta; si no, cuándo la lanzó la otra
function launchedElsewhere(c) {
  const f = path.join(os.tmpdir(), `rsc-city-${c.id}-${c.queuedAt}`);
  try { fs.closeSync(fs.openSync(f, 'wx')); return 0; } catch (e) { return e.code === 'EEXIST' ? fs.statSync(f).mtimeMs : 0; }
}

// cada agente que ha acabado coge la siguiente de su cola
const goneSince = new Map(); // agente que no aparece → desde cuándo
export function runQueues(project, agents, onChange) {
  let changed = false;
  for (const id of new Set(tasksOf(project).filter((t) => t.state === 'queued').map((t) => t.agentId))) {
    const queue = queueOf(project, id), a = agents.find((x) => x.id === id), hidden = hiddenInfo(id);
    if (hidden?.replacedBy) { for (const t of queue) t.agentId = hidden.replacedBy; changed = true; continue; } // le limpiaste el contexto: sigue siendo él
    if (!a) {
      if (!goneSince.has(id)) goneSince.set(id, Date.now());
      if (!hidden && Date.now() - goneSince.get(id) < GONE_MS) continue;
      for (const t of queue) { t.state = 'todo'; t.error = 'Su agente ya no está'; delete t.agentId; delete t.queuedAt; delete t.held; }
      goneSince.delete(id); changed = true;
      continue;
    }
    goneSince.delete(id);
    // solo si ha terminado de verdad: ni preguntando, ni interrumpido, ni con otra tarjeta a medias
    if (a.status !== 'done' || isRunning(id) || queue[0].held || doingOf(project, id).length || Date.now() - a.lastActivity < QUEUE_PAUSE_MS) continue;
    const c = queue[0], { provider, model, mode } = c;
    const other = launchedElsewhere(c);
    if (!other) launch(project, c, { agent: a, provider, model, mode }, onChange);
    else { Object.assign(c, { state: 'doing', startedAt: other }); delete c.queuedAt; }
    changed = true;
  }
  if (changed) saveState();
}

// las que están en marcha pasan a hechas cuando su agente termina
export function settleTasks(project, agents) {
  let changed = false;
  for (const c of tasksOf(project)) {
    if (c.state !== 'doing' || !c.agentId) {
      // el servidor se reinició antes de saber quién la llevaba
      if (c.state === 'doing' && Date.now() - c.startedAt > 120_000) { c.state = 'todo'; c.error = 'No llegó a empezar'; changed = true; }
      continue;
    }
    if (isRunning(c.agentId)) continue;
    const a = agents.find((x) => x.id === c.agentId);
    if (!a) { if (Date.now() - c.startedAt > 60_000) { c.state = 'todo'; c.error = 'Su agente ya no está'; delete c.agentId; changed = true; } continue; }
    if (a.status === 'done' && a.lastActivity >= c.startedAt) { c.state = 'done'; c.doneAt = a.lastActivity; c.result = a.activity.replace(/^Ha terminado:?\s*/, ''); changed = true; for (const t of queueOf(project, a.id)) delete t.held; }
  }
  if (changed) { prune(project); saveState(); }
  return tasksOf(project);
}
