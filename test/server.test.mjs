// Server tests. They start the real one with temporary folders and a fake `claude`:
// they never read or touch your agents. They need dist/ (npm test builds first).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ENTRY = fileURLToPath(new URL('../server/index.mjs', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-city-test-'));
const dir = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); return d; };
// the project goes outside the system's temporary folder: the city ignores what is in there
const project = fs.mkdtempSync(path.join(path.dirname(ENTRY), '..', '.test-proyecto-'));
fs.mkdirSync(path.join(project, '.git')); // so that it counts as a project of yours
const env = {
  ...process.env,
  RSC_CITY_CLAUDE_DIR: dir('claude'), RSC_CITY_CODEX_DIR: dir('codex'), RSC_CITY_HOME: dir('home'),
  PATH: dir('bin'), // nothing else: your claude or your codex is never launched, not even by mistake
};

const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

// a request without going through fetch, which fixes odd addresses before sending them
function ask(port, url, { host = '127.0.0.1', method = 'GET', headers = {}, body } = {}) {
  return new Promise((ok, ko) => {
    const req = http.request({ host, port, path: url, method, headers }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => ok({ status: res.statusCode, text }));
    });
    req.on('error', ko);
    req.end(body);
  });
}

let child, port, token;

const says = path.join(tmp, 'dice.jsonl'); // what the fake `claude` answers
const later = path.join(tmp, 'dice-despues.jsonl'); // and what it adds a moment later
const sibling = fs.mkdtempSync(path.join(path.dirname(ENTRY), '..', 'dist-prueba-'));
Object.assign(process.env, env); // what is imported here does not look at your folders either

before(async () => {
  // does not read the message: says its thing and closes
  fs.writeFileSync(path.join(tmp, 'bin', 'claude'), `#!/bin/sh\n[ -f '${says}' ] && /bin/cat '${says}'\n[ -f '${later}' ] && /bin/sleep 0.2 && /bin/cat '${later}'\nexit 1\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(env.RSC_CITY_CLAUDE_DIR, 'p'));
  fs.writeFileSync(path.join(env.RSC_CITY_CLAUDE_DIR, 'p', 'sesion-1.jsonl'), JSON.stringify({
    type: 'assistant', cwd: project, timestamp: new Date().toISOString(),
    message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Listo' }] },
  }) + '\n');
  port = await freePort();
  child = spawn(process.execPath, [ENTRY, '--port', String(port), '--no-open'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, ko) => { child.stdout.once('data', ok); child.once('exit', () => ko(new Error('el servidor no arranca'))); });
  token = (await ask(port, '/')).text.match(/RSC_TOKEN="(\w+)"/)?.[1];
});

after(() => {
  child?.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(project, { recursive: true, force: true });
  fs.rmSync(sibling, { recursive: true, force: true });
});

const alive = async () => assert.equal((await ask(port, '/')).status, 200, 'el servidor sigue en pie');

test('la página llega con su token', () => assert.match(token || '', /^[0-9a-f]{48}$/));

for (const url of ['/%', '/%E0%A4%A', '//', '/api/%']) {
  test(`una dirección mal formada no tumba el servidor: ${url}`, async () => {
    const { status } = await ask(port, url, { headers: { 'x-rsc-token': token } });
    assert.ok(status >= 400 && status < 500, `responde ${status}`);
    await alive();
  });
}

test('no se sale de dist/', async () => {
  fs.writeFileSync(path.join(sibling, 'secreto.txt'), 'SECRETO'); // starts the same as dist
  assert.doesNotMatch((await ask(port, `/..%2f${path.basename(sibling)}%2fsecreto.txt`)).text, /SECRETO/);
  for (const url of ['/..%2fpackage.json', '/..%2fserver%2findex.mjs']) {
    assert.doesNotMatch((await ask(port, url)).text, /rsc-city"|createServer/);
  }
});

async function sendTo(text, provider = 'claude') {
  // the folder the city sees: inside a worktree, the project is the repo it hangs from
  const known = JSON.parse((await ask(port, '/api/state')).text).projects[0].path;
  const body = JSON.stringify({ provider, project: known, text });
  return ask(port, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': token }, body });
}

test('un fallo con la respuesta ya empezada, o un fichero que no se puede leer, no tumban el servidor', async (t) => {
  const known = JSON.parse((await ask(port, '/api/state')).text).projects[0].path;
  const body = JSON.stringify({ provider: 'claude', id: 'a\u0000b', project: known, text: 'hola' });
  await ask(port, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': token }, body }).catch(() => {}); // it is cut off
  await alive();
  if (process.getuid?.() === 0) { t.diagnostic('root lo lee todo: sin probar el fichero ilegible'); return; }
  const file = path.join(path.dirname(ENTRY), '..', 'dist', `ilegible-${process.pid}.txt`);
  fs.writeFileSync(file, 'x', { mode: 0o000 });
  try { await ask(port, '/' + path.basename(file)).catch(() => {}); await alive(); } finally { fs.rmSync(file); }
});

test('un registro con una línea rara y una nota con un % suelto se leen igual', async () => {
  fs.appendFileSync(path.join(env.RSC_CITY_CLAUDE_DIR, 'p', 'sesion-1.jsonl'), 'null\n3\n');
  await new Promise((ok) => { setTimeout(ok, 100); });
  const { projects } = await (await import('../server/collect.mjs')).collect();
  assert.equal(projects[0].agents[0].status, 'done');
  const chat = await ask(port, '/api/agent?provider=claude&id=sesion-1', { headers: { 'x-rsc-token': token } });
  assert.equal(chat.status, 200);
  assert.match(chat.text, /Listo/);
  const { brainGraph } = await import('../server/brain.mjs');
  fs.mkdirSync(path.join(project, '02-DOCS', 'wiki'), { recursive: true });
  fs.writeFileSync(path.join(project, '.rsc.json'), '{}');
  fs.writeFileSync(path.join(project, '02-DOCS', 'wiki', 'a.md'), '# A\n[oferta](descuento-20%.md)');
  fs.writeFileSync(path.join(project, '02-DOCS', 'wiki', 'descuento-20%.md'), '# Oferta');
  const graph = await brainGraph(project);
  assert.equal(graph.notes.length, 2);
  assert.equal(graph.links.length, 1);
});

test('un cuerpo que no es un objeto no tumba el servidor', async () => {
  for (const body of ['null', '3', '"x"', '{']) {
    assert.equal((await ask(port, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': token }, body })).status, 400);
  }
  await alive();
});

test('una respuesta rara del agente, o no poder guardar, no tumban el servidor', async () => {
  const init = { type: 'system', subtype: 'init', session_id: 'nueva', mcp_servers: [] };
  fs.writeFileSync(says, [null, { type: 'assistant', message: { content: [{ type: 'text' }] } }, { type: 'assistant', message: { content: [null] } },
    { ...init, mcp_servers: [null] }, init, { type: 'assistant', message: { content: [{ type: 'text', text: 'hola' }] } }].map((x) => JSON.stringify(x)).join('\n') + '\n');
  fs.rmSync(env.RSC_CITY_HOME, { recursive: true });
  fs.writeFileSync(env.RSC_CITY_HOME, ''); // a file where the folder should go: it cannot be saved
  try {
    const { text } = await sendTo('hola');
    assert.match(text, /"text":"hola"/, 'lo que sí se entiende, llega');
    assert.match(text, /"type":"end"/);
    await alive();
  } finally { fs.rmSync(says); fs.rmSync(env.RSC_CITY_HOME); fs.mkdirSync(env.RSC_CITY_HOME); }
});

test('si el programa no está instalado, lo dice y sigue', async () => {
  const { text } = await sendTo('hola', 'codex');
  assert.match(text, /No se pudo lanzar codex/);
  assert.equal(text.match(/"type":"end"/g)?.length, 1);
  await alive();
});

test('una letra partida entre dos trozos llega entera', async () => {
  const bytes = Buffer.from(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'mañana' }] } }) + '\n');
  const cut = bytes.indexOf(0xc3) + 1; // in the middle of the ñ
  fs.writeFileSync(says, bytes.subarray(0, cut)); fs.writeFileSync(later, bytes.subarray(cut));
  try { assert.match((await sendTo('hola')).text, /mañana/); } finally { fs.rmSync(says); fs.rmSync(later); }
});

test('un agente que se cierra sin leer el mensaje no tumba el servidor', async () => {
  const { status, text } = await sendTo('x'.repeat(900_000));
  assert.equal(status, 200);
  assert.match(text, /"type":"end"/);
  await alive();
});

test('con otro Host no se entrega ni la página ni la API', async () => {
  for (const host of ['evil.example', 'localhost.evil.example', 'x-localhost', '127.0.0.1.evil.example:4317']) {
    const page = await ask(port, '/', { headers: { host } });
    assert.equal(page.status, 403, host);
    assert.doesNotMatch(page.text, /RSC_TOKEN/);
  }
  assert.equal((await ask(port, '/api/state', { headers: { host: 'evil.example' } })).status, 403);
});

test('las acciones piden token', async () => {
  assert.equal((await ask(port, '/api/mem')).status, 403);
  assert.equal((await ask(port, '/api/mem', { headers: { 'x-rsc-token': token } })).status, 200);
});

test('no se puede abrir a la red', () => {
  for (const flag of [['--host', '0.0.0.0'], ['--host=0.0.0.0']]) {
    const r = spawnSync(process.execPath, [ENTRY, ...flag, '--port', '1', '--no-open'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /solo escucha en este ordenador/);
  }
});

const ip = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address;
test('no contesta en la dirección de red de este ordenador', async (t) => {
  if (!ip) { t.skip('sin red'); return; }
  const open = await new Promise((ok) => { const s = net.connect({ host: ip, port, timeout: 2000 }); s.on('connect', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); s.on('timeout', () => { s.destroy(); ok(false); }); });
  assert.equal(open, false);
});

test('la API y la página rechazan otro ordenador aunque diga ser localhost y tenga el token', async () => {
  const { handleApi, admit, TOKEN } = await import('../server/api.mjs');
  let status;
  const res = { writeHead: (s) => { status = s; }, end() {} };
  const req = (remoteAddress) => ({ url: '/api/mem', method: 'GET', headers: { host: 'localhost:4317', 'x-rsc-token': TOKEN }, socket: { remoteAddress } });
  await handleApi(req('192.168.1.20'), res);
  assert.equal(status, 403);
  status = 0;
  assert.equal(admit(req('192.168.1.20'), res), false);
  assert.equal(status, 403);
  await handleApi(req('2001:db8::1'), res);
  assert.equal(status, 403, 'IPv6 de otro');
  for (const own of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) { await handleApi(req(own), res); assert.equal(status, 200, own); }
});

test('en desarrollo (npm run dev) valen las mismas protecciones', async () => {
  const { createServer } = await import('vite');
  const root = path.join(path.dirname(ENTRY), '..');
  const dev = await createServer({ root, configFile: path.join(root, 'vite.config.js'), logLevel: 'silent', server: { host: '0.0.0.0', port: await freePort(), strictPort: true } });
  try {
    await dev.listen();
    const at = dev.config.server.port;
    const page = await fetch(`http://127.0.0.1:${at}/`, { headers: { origin: 'http://localhost:3000' } });
    const devToken = (await page.text()).match(/RSC_TOKEN="(\w+)"/)?.[1];
    assert.ok(devToken);
    assert.equal(page.headers.get('access-control-allow-origin'), null, 'otra web local no puede leer la página');
    assert.equal((await ask(at, '//')).status, 400);
    assert.equal((await ask(at, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': devToken }, body: 'null' })).status, 400);
    assert.equal((await ask(at, '/', { headers: { host: 'evil.example' } })).status, 403);
    if (ip) assert.equal((await ask(at, '/', { host: ip, headers: { host: 'localhost' } })).status, 403, 'ni abriéndolo a la red se entrega la página');
    assert.equal((await ask(at, '/')).status, 200);
    const live = (host) => new Promise((ok) => { // live reload
      const req = http.request({ host, port: at, headers: { host: 'localhost', connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'AAAAAAAAAAAAAAAAAAAAAA==', 'sec-websocket-protocol': 'vite-hmr' } });
      req.on('upgrade', (res, socket) => { socket.destroy(); ok('abierta'); });
      req.on('response', (res) => { res.resume(); ok('rechazada'); });
      req.on('error', () => ok('rechazada'));
      req.end();
    });
    assert.equal(await live('127.0.0.1'), 'abierta');
    if (ip) assert.equal(await live(ip), 'rechazada');
  } finally { await dev.close(); }
});
