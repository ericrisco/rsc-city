// El tablón de cada proyecto: tarjetas que escribes tú y que puedes encargar a un agente.
// Una tarjeta está por hacer ('todo'), en manos de un agente ('doing') o hecha ('done').
import crypto from 'node:crypto';
import { boards, saveState } from './state.mjs';
import { send, isRunning, MODELS, MODES } from './agents.mjs';

const MAX_TEXT = 2000, MAX_CARDS = 200, KEEP_DONE = 40;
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
  delete c.error; delete c.result;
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

// encargar la tarjeta: a un agente que está libre (sigue su sesión) o a uno nuevo
export function startTask(project, id, { agent, provider, model, mode }, onChange) {
  const c = find(project, id);
  if (!c) throw new Error('Esa tarjeta ya no está');
  if (c.state === 'doing') throw new Error('Esa tarjeta ya la tiene un agente');
  if (agent && (agent.status === 'working' || agent.status === 'help' || isRunning(agent.id))) throw new Error('Ese agente está ocupado');
  provider = agent?.provider || (provider === 'codex' ? 'codex' : 'claude');
  model = MODELS[provider].some((m) => m.id === model) ? model : '';
  mode = MODES[provider].some((m) => m.id === mode) ? mode : '';
  Object.assign(c, { state: 'doing', provider, agentId: agent?.id || null, startedAt: Date.now() });
  delete c.error; delete c.doneAt; delete c.result;
  saveState();
  let error = '';
  send({ provider, id: agent?.id, cwd: agent?.cwd || project, text: c.text, model, mode, fresh: !agent, tag: agent ? '' : c.tag }, (ev) => {
    if (ev.type === 'init' && ev.sessionId) { c.agentId = ev.sessionId; saveState(); onChange(); }
    if (ev.type === 'error') error = ev.text;
    // no ha podido con ella: vuelve a «por hacer» con el motivo
    if (ev.type === 'end' && c.state === 'doing' && ev.code !== 0) {
      c.state = 'todo'; c.error = clean(error || 'Se ha parado antes de acabar', 200);
      delete c.agentId; saveState(); onChange();
    }
  }, () => {});
  onChange();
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
    if (a.status === 'done' && a.lastActivity >= c.startedAt) { c.state = 'done'; c.doneAt = a.lastActivity; c.result = a.activity.replace(/^Ha terminado:?\s*/, ''); changed = true; }
  }
  if (changed) { prune(project); saveState(); }
  return tasksOf(project);
}
