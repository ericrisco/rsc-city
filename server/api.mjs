// Endpoints compartidos por el servidor de producción y el de desarrollo (Vite).
import { collect, knownProject } from './collect.mjs';
import { brainGraph } from './brain.mjs';

const clients = new Set();
let last = null;
let timer = null;

async function refresh() {
  try {
    last = await collect();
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
  if (url.pathname === '/api/state') {
    ensureLoop();
    if (!last) last = await collect();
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
  if (url.pathname === '/api/events') {
    ensureLoop();
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write('retry: 2000\n\n');
    if (!last) last = await collect();
    res.write(`data: ${JSON.stringify(last)}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return true;
  }
  return false;
}
