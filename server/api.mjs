// Endpoints compartidos por el servidor de producción y el de desarrollo (Vite).
import path from 'node:path';
import { collect, knownProject } from './collect.mjs';
import { brainGraph, noteDetail } from './brain.mjs';
import { TOKEN, hiddenList, setTag } from './state.mjs';
import { history, capabilities, send, stop, isRunning, markStopped, remove, restore, openPath, MODELS, MODES } from './agents.mjs';

import { tasksOf, addTask, editTask, moveTask, deleteTask, startTask, settleTasks, runQueues } from './tasks.mjs';

export { TOKEN };

// Solo el navegador de este ordenador: conexión desde él (el Host lo puede inventar un programa de otro),
// Host local (evita DNS rebinding) + token del index.html (evita CSRF).
const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
export const isLocal = (req) => LOOPBACK.test(req.socket?.remoteAddress || '')
  && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(String(req.headers.host || ''));
const trusted = (req) => isLocal(req) && req.headers['x-rsc-token'] === TOKEN;

// Lo comparten el servidor de producción y el de desarrollo.
export function plain(res, code, text) {
  if (res.headersSent) { res.destroy(); return; }
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}
// Lo primero de cada petición. La página lleva dentro el token: tampoco ella se entrega a otro ordenador. true = puede pasar
export function admit(req, res) {
  if (!isLocal(req)) { plain(res, 403, 'Solo desde este ordenador'); return false; }
  try { decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { plain(res, 400, 'Dirección mal formada'); return false; }
  return true;
}
// Un fallo al atender una petición es de esa petición: nunca cierra el servidor, que tiene agentes en marcha.
export function failed(res, err) {
  console.error('[rsc-city] error en una petición:', err);
  plain(res, 500, 'Error del servidor');
}

function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function body(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; if (b.length > 1e6) req.destroy(); });
    req.on('end', () => { let v; try { v = JSON.parse(b); } catch { /* vacío o roto */ } resolve(v && typeof v === 'object' ? v : {}); });
  });
}

// el agente tiene que estar en la ciudad: de ahí sale su carpeta, nunca del navegador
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

function withTasks(state) {
  for (const p of state.projects) { p.agents.forEach(markStopped); settleTasks(p.path, p.agents); runQueues(p.path, p.agents, pushTasks); p.tasks = tasksOf(p.path); }
  return state;
}
// tras tocar el tablón: se ve al momento, sin esperar a la siguiente lectura
function pushTasks() {
  if (!last) return;
  for (const p of last.projects) p.tasks = tasksOf(p.path);
  const data = `data: ${JSON.stringify(last)}\n\n`;
  for (const res of clients) res.write(data);
}

async function refresh() {
  try {
    last = withTasks(await collect());
    const data = `data: ${JSON.stringify(last)}\n\n`;
    for (const res of clients) res.write(data);
  } catch (err) {
    console.error('[rsc-city] error leyendo agentes:', err.message);
  }
}

function ensureLoop() {
  if (timer) return;
  refresh();
  timer = setInterval(refresh, Number(process.env.RSC_CITY_INTERVAL_MS || 2000));
}

// devuelve true si ha atendido la petición
export async function handleApi(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/') && !isLocal(req)) { json(res, 403, { error: 'Solo desde este ordenador' }); return true; }
  if (url.pathname === '/api/state') {
    ensureLoop();
    if (!last) last = withTasks(await collect());
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(last));
    return true;
  }
  if (url.pathname === '/api/brain') {
    const project = url.searchParams.get('project') || '';
    // solo proyectos que la ciudad ya conoce: nunca rutas arbitrarias
    const graph = knownProject(project) ? await brainGraph(project) : null;
    res.writeHead(graph ? 200 : 404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(graph || { error: 'Este proyecto no tiene cerebro RSC' }));
    return true;
  }
  if (url.pathname.startsWith('/api/') && !['/api/state', '/api/events', '/api/brain'].includes(url.pathname)) {
    if (!trusted(req)) { json(res, 403, { error: 'Petición no autorizada' }); return true; }
    // memoria: lo que ocupa este servidor y lo que le queda libre al ordenador (panel «Memoria»)
    if (url.pathname === '/api/mem') {
      const os = await import('node:os');
      let free = os.freemem();
      // en macOS freemem() no cuenta la caché que el sistema suelta en cuanto hace falta: lo disponible
      // es libre + inactiva + especulativa + purgable (como «Memoria disponible» del Monitor de Actividad)
      if (process.platform === 'darwin') {
        try {
          const { execFileSync } = await import('node:child_process');
          const vm = execFileSync('vm_stat', { encoding: 'utf8', timeout: 2000 });
          const page = +(vm.match(/page size of (\d+)/)?.[1] || 4096);
          const n = (k) => +(vm.match(new RegExp(k + ':\\s+(\\d+)'))?.[1] || 0);
          free = (n('Pages free') + n('Pages inactive') + n('Pages speculative') + n('Pages purgeable')) * page;
        } catch { /* nos quedamos con freemem */ }
      }
      json(res, 200, { server: process.memoryUsage().rss, free, total: os.totalmem() });
      return true;
    }
    if (!last) last = withTasks(await collect());
    const q = (k) => url.searchParams.get(k) || '';
    const isPost = req.method === 'POST';
    const data = isPost ? await body(req) : {};

    if (url.pathname === '/api/note') {
      const project = q('project');
      const note = knownProject(project) ? await noteDetail(project, q('id')) : null;
      json(res, note ? 200 : 404, note || { error: 'Nota no encontrada' });
      return true;
    }
    if (url.pathname === '/api/agent' && !isPost) {
      const found = findAgent(q('provider'), q('id'));
      if (!found) { json(res, 404, { error: 'Agente no encontrado' }); return true; }
      const { agent, project } = found;
      const [h, caps] = await Promise.all([history(agent.provider, agent.id), capabilities(agent.provider, project.path, agent.id)]);
      json(res, 200, { ...h, ...caps, running: isRunning(agent.id), models: MODELS[agent.provider], modes: MODES[agent.provider], cwd: agent.cwd, project: project.path });
      return true;
    }
    if (url.pathname === '/api/project/caps' && !isPost) {
      const project = q('project');
      const provider = q('provider') === 'codex' ? 'codex' : 'claude';
      if (!knownProject(project)) { json(res, 404, { error: 'Proyecto desconocido' }); return true; }
      json(res, 200, { messages: [], meta: {}, ...(await capabilities(provider, project, null)), models: MODELS[provider], modes: MODES[provider], cwd: project, project });
      return true;
    }
    if (url.pathname === '/api/agent/send' && isPost) {
      const provider = data.provider === 'codex' ? 'codex' : 'claude';
      let cwd = null;
      if (data.id) cwd = findAgent(provider, data.id)?.agent.cwd;
      // agente nuevo, o sesión recién creada que la ciudad aún no ha leído
      if (!cwd && knownProject(data.project)) {
        const c = data.cwd ? path.resolve(String(data.cwd)) : '';
        cwd = c && (c === data.project || c.startsWith(data.project + path.sep)) ? c : data.project;
      }
      if (!cwd || !String(data.text || '').trim()) { json(res, 400, { error: 'Falta el agente o el mensaje' }); return true; }
      const model = MODELS[provider].some((m) => m.id === data.model) ? data.model : '';
      const mode = MODES[provider].some((m) => m.id === data.mode) ? data.mode : '';
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' });
      // Si cierras la ventana, el agente sigue trabajando: solo se para con el botón de parar.
      const rid = typeof data.rid === 'string' ? data.rid.slice(0, 64) : '';
      send({ provider, id: data.id, cwd, text: String(data.text), model, mode, fresh: !!data.fresh || !data.id, fork: !!data.fork, rid, tag: typeof data.tag === 'string' ? data.tag : '' },
        (ev) => { if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(ev) + '\n'); },
        () => { if (!res.writableEnded) res.end(); });
      return true;
    }
    if (url.pathname === '/api/agent/stop' && isPost) { json(res, 200, { ok: stop(data.id) || stop(data.rid ? 'rid:' + data.rid : '') }); return true; }
    if (url.pathname === '/api/agent/tag' && isPost) {
      if (!findAgent(data.provider, data.id)) { json(res, 404, { error: 'Agente no encontrado' }); return true; }
      json(res, 200, { ok: true, tag: setTag(data.id, data.tag) });
      refresh();
      return true;
    }
    if (url.pathname === '/api/task' && isPost) {
      const project = data.project;
      if (!knownProject(project)) { json(res, 404, { error: 'Proyecto desconocido' }); return true; }
      let state;
      try {
        if (data.action === 'add') addTask(project, data);
        else if (data.action === 'edit') editTask(project, data.id, data);
        else if (data.action === 'move') moveTask(project, data.id, data.state);
        else if (data.action === 'delete') deleteTask(project, data.id);
        else if (data.action === 'start') {
          // el agente, de lo que la ciudad ya sabe: tiene que ser de este proyecto
          const found = data.agentId ? findAgent(data.provider, data.agentId) : null;
          if (data.agentId && found?.project.path !== project) throw new Error('Ese agente no es de este proyecto');
          state = startTask(project, data.id, { ...data, agent: found?.agent }, pushTasks);
        } else throw new Error('Acción desconocida');
      } catch (e) { json(res, 400, { error: e.message }); return true; }
      json(res, 200, { ok: true, state });
      pushTasks();
      return true;
    }
    if (url.pathname === '/api/agent/delete' && isPost) {
      const found = findAgent(data.provider, data.id);
      if (!found) { json(res, 404, { error: 'Agente no encontrado' }); return true; }
      stop(data.id);
      const moved = await remove(data.provider, data.id);
      json(res, 200, { ok: true, trash: moved?.to || null });
      refresh();
      return true;
    }
    if (url.pathname === '/api/trash') { json(res, 200, hiddenList()); return true; }
    if (url.pathname === '/api/agent/restore' && isPost) { json(res, 200, { ok: !!(await restore(data.id)) }); refresh(); return true; }
    if (url.pathname === '/api/open' && isPost) {
      if (!knownProject(data.project)) { json(res, 404, { error: 'Proyecto desconocido' }); return true; }
      openPath(data.project, ['code', 'terminal'].includes(data.app) ? data.app : 'finder');
      json(res, 200, { ok: true });
      return true;
    }
    json(res, 404, { error: 'No existe' });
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
