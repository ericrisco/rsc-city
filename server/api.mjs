// Endpoints shared by the production server and the development one (Vite).
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream';
import { collect, knownProject } from './collect.mjs';
import { brainGraph, noteDetail } from './brain.mjs';
import { TOKEN, hiddenList, setTag } from './state.mjs';
import { capabilities, stop, isRunning, markStopped, remove, restore, openPath, MODELS, MODES, providerOf, sawModel } from './agents.mjs';
import { history, detail, stampOf } from './history.mjs';
import { missingAgy } from './antigravity.mjs';
import { version, updateInfo, updateAction } from './update.mjs';
import { isWaiting } from './live.mjs';
import { post, wayTo, lettersOf, hasInbox, oldInbox, installInbox, updateInbox, sweep } from './windows.mjs';
import { tasksOf, addTask, editTask, moveTask, deleteTask, startTask, settleTasks, runQueues, joinBoards } from './tasks.mjs';
import { copyOf } from './copies.mjs';
import { save, find, compose, sweepFiles, MAX_FILES } from './attach.mjs';

export { TOKEN };

// Only the browser on this computer: a connection from it (a program on another machine can fake the Host),
// a local Host (prevents DNS rebinding) + the token in index.html (prevents CSRF).
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
export const isLocal = (req) => LOOPBACK.test(req.socket?.remoteAddress || '')
  && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(String(req.headers.host || ''));
const trusted = (req) => isLocal(req) && req.headers['x-rsc-token'] === TOKEN;

// Shared by the production server and the development one.
export function plain(res, code, text) {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}
// First step of every request. The page carries the token, so it is not handed to another computer either. true = may go on
export function admit(req, res) {
  if (!isLocal(req)) { plain(res, 403, 'Only from this computer'); return false; }
  try { decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { plain(res, 400, 'Malformed address'); return false; }
  return true;
}
// A failure while serving a request belongs to that request: it never closes the server, which has agents running.
export function failed(res, err) {
  console.error('[rsc-city] error in a request:', err);
  plain(res, 500, 'Server error');
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function body(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on('end', () => { let v; try { v = JSON.parse(b); } catch { /* empty or broken */ } resolve(v && typeof v === 'object' ? v : {}); });
  });
}

// the agent has to be in the city: its folder comes from there, never from the browser
function findAgent(provider, id) {
  for (const p of last?.projects || []) for (const a of p.agents) if (a.id === id && a.provider === provider) return { agent: a, project: p };
  return null;
}

export function injectToken(html) {
  return html.replace('</head>', `<script>window.RSC_TOKEN=${JSON.stringify(TOKEN)}</script></head>`);
}

const clients = new Set();
let last = null;
let timer = null;
let closed = false;

// the program that is missing to talk to this one; the page tells you how to install it
const lack = (provider) => (provider === 'antigravity' ? { missing: missingAgy() } : {});
const NO_AGY = () => ({ error: 'The Antigravity program, agy, is not installed on this computer', missing: missingAgy() });

function withTasks(state) {
  if (closed) return state; // this read was on its way when a new version took over: its queues are not ours any more
  for (const p of state.projects) for (const a of p.agents) if (a.provider === 'antigravity') sawModel(a.model);
  joinBoards((folder) => copyOf(folder)?.main);
  for (const p of state.projects) { p.agents.forEach(markStopped); settleTasks(p.path, p.agents); runQueues(p.path, p.agents, pushTasks); p.tasks = tasksOf(p.path); }
  state.version = version; // the page reloads if it belongs to another one
  return state;
}
// after touching the board: it shows at once, without waiting for the next read
function pushTasks() {
  if (!last) return;
  for (const p of last.projects) p.tasks = tasksOf(p.path);
  const data = `data: ${JSON.stringify(last)}\n\n`;
  for (const res of clients) res.write(data);
}

let reading = 0;
async function refresh() {
  reading++;
  try {
    last = withTasks(await collect());
    const data = `data: ${JSON.stringify(last)}\n\n`;
    for (const res of clients) res.write(data);
  } catch (err) {
    console.error('[rsc-city] error reading agents:', err.message);
  } finally { reading--; }
}

// before handing over to a new version: nothing is left reading, and the pages reconnect to the other one
export function hangUp() {
  closed = true;
  clearInterval(timer);
  for (const res of clients) res.end();
  clients.clear();
}

function ensureLoop() {
  if (timer) return;
  sweep();
  sweepFiles();
  refresh();
  // on a slow computer, a read can take longer than the wait: the next one does not start on top of it
  timer = setInterval(() => { if (!reading) refresh(); }, Number(process.env.RSC_CITY_INTERVAL_MS || 2000));
}

// returns true if it handled the request
export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/') && !isLocal(req)) { json(res, 403, { error: 'Only from this computer' }); return true; }
  if (url.pathname === '/api/state') {
    ensureLoop();
    if (!last) last = withTasks(await collect());
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(last));
    return true;
  }
  if (url.pathname === '/api/brain') {
    const project = url.searchParams.get('project') || '';
    // only projects the city already knows: never arbitrary paths
    const graph = knownProject(project) ? await brainGraph(project) : null;
    res.writeHead(graph ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(graph || { error: 'This project has no RSC brain' }));
    return true;
  }
  if (url.pathname.startsWith('/api/') && !['/api/state', '/api/events', '/api/brain'].includes(url.pathname)) {
    if (!trusted(req)) { json(res, 403, { error: 'Request not authorised' }); return true; }
    // memory: what this server takes and what the computer has left ("Memory" panel)
    if (url.pathname === '/api/mem') {
      const os = await import('node:os');
      let free = os.freemem();
      // on macOS freemem() leaves out the cache the system releases as soon as it is needed: what is available
      // is free + inactive + speculative + purgeable (as in Activity Monitor)
      if (process.platform === 'darwin') {
        try {
          const { execFileSync } = await import('node:child_process');
          const vm = execFileSync('vm_stat', { encoding: 'utf8', timeout: 2000 });
          const page = +(vm.match(/page size of (\d+)/)?.[1] || 4096);
          const n = (k) => +(vm.match(new RegExp(k + ':\\s+(\\d+)'))?.[1] || 0);
          free = (n('Pages free') + n('Pages inactive') + n('Pages speculative') + n('Pages purgeable')) * page;
        } catch { /* we keep freemem */ }
      }
      json(res, 200, { server: process.memoryUsage().rss, free, total: os.totalmem() });
      return true;
    }
    if (url.pathname === '/api/update') {
      if (req.method !== 'POST') { json(res, 200, await updateInfo()); return true; }
      try { json(res, 200, await updateAction((await body(req)).action)); } catch (e) { json(res, 409, { error: e.message }); }
      return true;
    }
    // a file for a message: it comes as it is, not inside JSON
    if (url.pathname === '/api/attach') {
      const name = url.searchParams.get('name') || '';
      if (req.method === 'POST') {
        try { json(res, 200, await save(req, name)); } catch (e) { json(res, 409, { error: e.message }); }
        return true;
      }
      const file = find({ id: url.searchParams.get('id') || '', name });
      if (!file) { json(res, 404, { error: 'That file is no longer there' }); return true; }
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'attachment', 'Cache-Control': 'no-store' });
      pipeline(createReadStream(file), res, () => {}); // if you leave halfway, the file is closed too
      return true;
    }
    if (!last) last = withTasks(await collect());
    const q = (k) => url.searchParams.get(k) || '';
    const isPost = req.method === 'POST';
    const data = isPost ? await body(req) : {};

    if (url.pathname === '/api/note') {
      const project = q('project');
      const note = knownProject(project) ? await noteDetail(project, q('id')) : null;
      json(res, note ? 200 : 404, note || { error: 'Note not found' });
      return true;
    }
    if (url.pathname === '/api/agent' && !isPost) {
      const found = findAgent(q('provider'), q('id'));
      if (!found) { json(res, 404, { error: 'Agent not found' }); return true; }
      const { agent, project } = found;
      // how it is now, whoever is moving it: you from here, or you from its window
      const stamp = await stampOf(agent.provider, agent.id);
      const letters = lettersOf(agent.id), same = !!q('live') && q('stamp') === stamp, h = same ? {} : await history(agent.provider, agent.id);
      const way = await wayTo(agent.provider, agent.id, 10_000);
      const now = { stamp, running: isRunning(agent.id), way, inbox: way === 'deaf' && hasInbox(), old: (way === 'inbox' || way === 'deaf') && oldInbox(), letters: same ? letters : lettersOf(agent.id, h.messages), status: agent.status, activity: agent.activity, asks: isWaiting(agent.id) || (agent.provider === 'antigravity' && agent.status === 'help' && /^Needs your permission/.test(agent.activity)), ...lack(agent.provider) };
      if (q('live')) { json(res, 200, { ...now, ...(same ? {} : h) }); return true; }
      const caps = await capabilities(agent.provider, project.path, agent.id);
      json(res, 200, { ...h, ...caps, ...now, models: MODELS[agent.provider], modes: MODES[agent.provider], cwd: agent.cwd, project: project.path });
      return true;
    }
    // the conversation further back, and what a step ran, answered and changed
    if ((url.pathname === '/api/agent/older' || url.pathname === '/api/agent/step') && !isPost) {
      const found = findAgent(q('provider'), q('id')), point = (k) => (/^\d{1,15}$/.test(q(k)) ? Number(q(k)) : undefined);
      if (!found) { json(res, 404, { error: 'Agent not found' }); return true; }
      const { provider, id } = found.agent;
      if (url.pathname.endsWith('older')) { json(res, 200, await history(provider, id, { before: point('before') })); return true; }
      const d = q('step') || point('at') != null ? await detail(provider, id, { step: q('step'), at: point('at') }) : null;
      json(res, d ? 200 : 404, d || { error: 'That step is no longer in its log' });
      return true;
    }
    if (url.pathname === '/api/project/caps' && !isPost) {
      const project = q('project');
      const provider = providerOf(q('provider'));
      if (!knownProject(project)) { json(res, 404, { error: 'Unknown project' }); return true; }
      json(res, 200, { messages: [], meta: {}, ...lack(provider), ...(await capabilities(provider, project, null)), models: MODELS[provider], modes: MODES[provider], cwd: project, project });
      return true;
    }
    if (url.pathname === '/api/agent/send' && isPost) {
      const provider = providerOf(data.provider);
      let cwd = null;
      if (data.id) cwd = findAgent(provider, data.id)?.agent.cwd;
      // new agent, or a session just created that the city has not read yet
      if (!cwd && knownProject(data.project)) {
        const c = data.cwd ? path.resolve(String(data.cwd)) : '';
        cwd = c && (c === data.project || c.startsWith(data.project + path.sep)) ? c : data.project;
      }
      if (lack(provider).missing) { json(res, 409, NO_AGY()); return true; }
      const given = Array.isArray(data.files) ? data.files : [], files = given.slice(0, MAX_FILES).map((f) => find(f || {}));
      if (!cwd || (!String(data.text || '').trim() && !given.length)) { json(res, 400, { error: 'The agent or the message is missing' }); return true; }
      if (given.length > MAX_FILES) { json(res, 400, { error: 'Ten files at most in each message' }); return true; }
      if (files.includes(null)) { json(res, 409, { error: 'That file is no longer there' }); return true; }
      const model = MODELS[provider].some((m) => m.id === data.model) ? data.model : '';
      const mode = MODES[provider].some((m) => m.id === data.mode) ? data.mode : '';
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
      // If you close the window the agent keeps working: only the stop button stops it.
      const rid = typeof data.rid === 'string' ? data.rid.slice(0, 64) : '';
      post({ provider, id: data.id, cwd, text: compose(provider, String(data.text || ''), files), files, model, mode, fresh: !!data.fresh || !data.id, fork: !!data.fork, rid, tag: typeof data.tag === 'string' ? data.tag : '' },
        (ev) => { if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(ev) + '\n'); },
        () => { if (!res.writableEnded) res.end(); });
      return true;
    }
    if (url.pathname === '/api/inbox/install' && isPost) {
      try { await installInbox(); json(res, 200, { ok: true }); } catch (e) { json(res, 409, { error: e.message }); }
      return true;
    }
    if (url.pathname === '/api/inbox/update' && isPost) {
      try { await updateInbox(); json(res, 200, { ok: true }); } catch (e) { json(res, 409, { error: e.message }); }
      return true;
    }
    if (url.pathname === '/api/agent/stop' && isPost) { json(res, 200, { ok: stop(data.id) || stop(data.rid ? 'rid:' + data.rid : '') }); return true; }
    if (url.pathname === '/api/agent/tag' && isPost) {
      if (!findAgent(data.provider, data.id)) { json(res, 404, { error: 'Agent not found' }); return true; }
      json(res, 200, { ok: true, tag: setTag(data.id, data.tag) });
      refresh();
      return true;
    }
    if (url.pathname === '/api/task' && isPost) {
      const project = data.project;
      if (!knownProject(project)) { json(res, 404, { error: 'Unknown project' }); return true; }
      let state;
      try {
        if (data.action === 'add') addTask(project, data);
        else if (data.action === 'edit') editTask(project, data.id, data);
        else if (data.action === 'move') moveTask(project, data.id, data.state);
        else if (data.action === 'delete') deleteTask(project, data.id);
        else if (data.action === 'start') {
          // the agent, from what the city already knows: it has to belong to this project
          const found = data.agentId ? findAgent(data.provider, data.agentId) : null;
          if (data.agentId && found?.project.path !== project) throw new Error('That agent does not belong to this project');
          if (lack(found?.agent.provider || data.provider).missing) { json(res, 409, NO_AGY()); return true; }
          state = startTask(project, data.id, { ...data, agent: found?.agent }, pushTasks);
        } else throw new Error('Unknown action');
      } catch (e) { json(res, 400, { error: e.message }); return true; }
      json(res, 200, { ok: true, state });
      pushTasks();
      return true;
    }
    if (url.pathname === '/api/agent/delete' && isPost) {
      const found = findAgent(data.provider, data.id);
      if (!found) { json(res, 404, { error: 'Agent not found' }); return true; }
      stop(data.id);
      const moved = await remove(data.provider, data.id);
      json(res, 200, { ok: true, trash: moved?.to || null });
      refresh();
      return true;
    }
    if (url.pathname === '/api/trash') { json(res, 200, hiddenList()); return true; }
    if (url.pathname === '/api/agent/restore' && isPost) { json(res, 200, { ok: !!(await restore(data.id)) }); refresh(); return true; }
    if (url.pathname === '/api/open' && isPost) {
      if (!knownProject(data.project)) { json(res, 404, { error: 'Unknown project' }); return true; }
      openPath(data.project, ['code', 'terminal'].includes(data.app) ? data.app : 'finder');
      json(res, 200, { ok: true });
      return true;
    }
    json(res, 404, { error: 'Not found' });
    return true;
  }
  if (url.pathname === '/api/events') {
    ensureLoop();
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write('retry: 2000\n\n');
    if (!last) last = withTasks(await collect());
    res.write(`data: ${JSON.stringify(last)}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return true;
  }
  return false;
}
