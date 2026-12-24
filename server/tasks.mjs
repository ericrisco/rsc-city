// The board of each project: cards you write and can assign to an agent.
// A card is to do ('todo'), in the queue of a busy agent ('queued'), in its hands
// ('doing') or done ('done').
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boards, saveState, hiddenInfo } from './state.mjs';
import { isRunning, MODELS, MODES, providerOf } from './agents.mjs';
import { post, onItsWay } from './windows.mjs';

const MAX_TEXT = 2000, MAX_CARDS = 200, KEEP_DONE = 40;
const QUEUE_PAUSE_MS = 8000; // between an agent finishing and taking the next one: in case you answer it
const GONE_MS = 30_000;      // after this long without seeing an agent, it is taken as gone
const clean = (s, n) => String(s ?? '').trim().slice(0, n);
export const tasksOf = (project) => boards()[project] || [];

// the board of a folder that is now known to be a working copy goes to its project. mainOf(folder): its project, or nothing
export function joinBoards(mainOf) {
  const all = boards();
  let moved = false;
  for (const from of Object.keys(all)) {
    const to = mainOf(from);
    if (!to || to === from) continue;
    all[to] = [...(all[to] || []), ...all[from]]; delete all[from]; moved = true;
  }
  if (moved) saveState();
}

function find(project, id) { return tasksOf(project).find((t) => t.id === id); }

export function addTask(project, { text, tag }) {
  const t = clean(text, MAX_TEXT);
  if (!t) throw new Error('Write the task');
  const list = (boards()[project] ||= []);
  if (list.length >= MAX_CARDS) throw new Error('The board is full: delete a card');
  const card = { id: crypto.randomUUID(), text: t, tag: clean(tag, 28), state: 'todo', createdAt: Date.now() };
  list.push(card);
  saveState();
  return card;
}

export function editTask(project, id, { text, tag }) {
  const c = find(project, id);
  if (!c) throw new Error('That card is no longer there');
  if (c.state === 'doing') throw new Error('You already gave it to an agent: tell it in its chat');
  if (text !== undefined && clean(text, MAX_TEXT)) c.text = clean(text, MAX_TEXT);
  if (tag !== undefined) c.tag = clean(tag, 28);
  saveState();
}

// by hand it only moves between "to do" and "done": you reach "in progress" by assigning it
export function moveTask(project, id, state) {
  const c = find(project, id);
  if (!c || !['todo', 'done'].includes(state)) throw new Error("It can't go there");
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
// an agent's queue does not go on by itself: it waits for you to say "Start now"
function hold(project, agentId, why) { for (const t of queueOf(project, agentId)) t.held = why; }

// assign the card: to a new agent, to a free one (keeps its session) or to the queue of a busy one.
// If it was already in its queue and the agent is free, this is "Start now": it jumps the queue.
export function startTask(project, id, { agent, provider, model, mode }, onChange) {
  const c = find(project, id);
  if (!c) throw new Error('That card is no longer there');
  if (c.state === 'doing') throw new Error('An agent already has that card');
  provider = agent?.provider || providerOf(provider);
  model = MODELS[provider].some((m) => m.id === model) ? model : '';
  mode = MODES[provider].some((m) => m.id === mode) ? mode : '';
  delete c.error; delete c.doneAt; delete c.result; delete c.held;
  if (agent) {
    const own = c.state === 'queued' && c.agentId === agent.id;
    if (own && isBusy(agent)) throw new Error("It's busy: it will start as soon as it finishes");
    if (!own && (isBusy(agent) || queueOf(project, agent.id).some((t) => t !== c && !t.held))) {
      Object.assign(c, { state: 'queued', provider, agentId: agent.id, model, mode, queuedAt: Date.now() });
      delete c.startedAt;
      saveState();
      return 'queued';
    }
    // it stopped halfway through another: that one goes back to "to do", so this one does not mark it as done
    for (const t of doingOf(project, agent.id)) { t.state = 'todo'; t.error = 'Left halfway'; delete t.agentId; }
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
  // it could not do it: back to "to do" with the reason
  const { startedAt } = c;
  const failed = (why) => {
    if (c.state !== 'doing' || c.startedAt !== startedAt) return;
    c.state = 'todo'; c.error = clean(why || 'It stopped before finishing', 200);
    if (c.agentId) hold(project, c.agentId, 'The previous one failed');
    delete c.agentId; saveState(); onChange();
  };
  post({ lost: failed, provider, id: agent?.id, cwd: agent?.cwd || project, text: c.text, model, mode, fresh: !agent, tag: agent ? '' : c.tag }, (ev) => {
    if (ev.type === 'init' && ev.sessionId) {
      if (agent && ev.sessionId !== agent.id) for (const t of queueOf(project, agent.id)) t.agentId = ev.sessionId; // it goes on in another session: the queue goes with it
      c.agentId = ev.sessionId; saveState(); onChange();
    }
    if (ev.type === 'error') error = ev.text;
    if (ev.type === 'end' && ev.code !== 0) failed(error);
  }, () => {});
}

// if two cities are open (the normal one and the development one), only one launches the card.
// → 0 if this one launches it; otherwise, when the other one did
function launchedElsewhere(c) {
  const f = path.join(os.tmpdir(), `rsc-city-${c.id}-${c.queuedAt}`);
  try { fs.closeSync(fs.openSync(f, 'wx')); return 0; } catch (e) { return e.code === 'EEXIST' ? fs.statSync(f).mtimeMs : 0; }
}

// each agent that has finished takes the next one in its queue
const goneSince = new Map(); // agent that does not show up → since when
export function runQueues(project, agents, onChange) {
  let changed = false;
  for (const id of new Set(tasksOf(project).filter((t) => t.state === 'queued').map((t) => t.agentId))) {
    const queue = queueOf(project, id), a = agents.find((x) => x.id === id), hidden = hiddenInfo(id);
    if (hidden?.replacedBy) { for (const t of queue) t.agentId = hidden.replacedBy; changed = true; continue; } // you cleared its context: it is still the same agent
    if (!a) {
      if (!goneSince.has(id)) goneSince.set(id, Date.now());
      if (!hidden && Date.now() - goneSince.get(id) < GONE_MS) continue;
      for (const t of queue) { t.state = 'todo'; t.error = 'Its agent is gone'; delete t.agentId; delete t.queuedAt; delete t.held; }
      goneSince.delete(id); changed = true;
      continue;
    }
    goneSince.delete(id);
    // only if it has really finished: not asking, not interrupted, not halfway through another card
    if (a.status !== 'done' || isRunning(id) || onItsWay(id) || queue[0].held || doingOf(project, id).length || Date.now() - a.lastActivity < QUEUE_PAUSE_MS) continue;
    const c = queue[0], { provider, model, mode } = c;
    const other = launchedElsewhere(c);
    if (!other) launch(project, c, { agent: a, provider, model, mode }, onChange);
    else { Object.assign(c, { state: 'doing', startedAt: other }); delete c.queuedAt; }
    changed = true;
  }
  if (changed) saveState();
}

// those in progress become done when their agent finishes
export function settleTasks(project, agents) {
  let changed = false;
  for (const c of tasksOf(project)) {
    if (c.state !== 'doing' || !c.agentId) {
      // the server restarted before knowing who had it
      if (c.state === 'doing' && Date.now() - c.startedAt > 120_000) { c.state = 'todo'; c.error = 'It never started'; changed = true; }
      continue;
    }
    if (isRunning(c.agentId) || onItsWay(c.agentId)) continue;
    const a = agents.find((x) => x.id === c.agentId);
    if (!a) { if (Date.now() - c.startedAt > 60_000) { c.state = 'todo'; c.error = 'Its agent is gone'; delete c.agentId; changed = true; } continue; }
    if (a.status === 'done' && a.lastActivity >= c.startedAt) { c.state = 'done'; c.doneAt = a.lastActivity; c.result = a.activity.replace(/^Finished(: |$)/, ''); changed = true; for (const t of queueOf(project, a.id)) delete t.held; }
  }
  if (changed) { prune(project); saveState(); }
  return tasksOf(project);
}
