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
const project = fs.mkdtempSync(path.join(path.dirname(ENTRY), '..', '.test-project-'));
fs.mkdirSync(path.join(project, '.git')); // so that it counts as a project of yours
const env = {
  ...process.env,
  RSC_CITY_CLAUDE_DIR: dir('claude'), RSC_CITY_CODEX_DIR: dir('codex'), RSC_CITY_ANTIGRAVITY_DIR: dir('gemini'), RSC_CITY_HOME: dir('home'),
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

const says = path.join(tmp, 'says.jsonl'); // what the fake `claude` answers
const later = path.join(tmp, 'says-later.jsonl'); // and what it adds a moment later
const sibling = fs.mkdtempSync(path.join(path.dirname(ENTRY), '..', 'dist-test-'));
const realPath = process.env.PATH; // where npm is
Object.assign(process.env, env); // what is imported here does not look at your folders either

before(async () => {
  // does not read the message: says its thing and closes
  fs.writeFileSync(path.join(tmp, 'bin', 'claude'), `#!/bin/sh\n[ -f '${says}' ] && /bin/cat '${says}'\n[ -f '${later}' ] && /bin/sleep 0.2 && /bin/cat '${later}'\nexit 1\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(env.RSC_CITY_CLAUDE_DIR, 'p'));
  fs.writeFileSync(path.join(env.RSC_CITY_CLAUDE_DIR, 'p', 'session-1.jsonl'), JSON.stringify({
    type: 'assistant', cwd: project, timestamp: new Date().toISOString(),
    message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Ready' }] },
  }) + '\n');
  port = await freePort();
  child = spawn(process.execPath, [ENTRY, '--port', String(port), '--no-open'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, ko) => { child.stdout.once('data', ok); child.once('exit', () => ko(new Error('the server does not start'))); });
  token = (await ask(port, '/')).text.match(/RSC_TOKEN="(\w+)"/)?.[1];
});

after(() => {
  child?.kill();
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(project, { recursive: true, force: true });
  fs.rmSync(sibling, { recursive: true, force: true });
});

const alive = async () => assert.equal((await ask(port, '/')).status, 200, 'the server is still up');

test('the page arrives with its token', () => assert.match(token || '', /^[0-9a-f]{48}$/));

for (const url of ['/%', '/%E0%A4%A', '//', '/api/%']) {
  test(`a malformed address does not bring the server down: ${url}`, async () => {
    const { status } = await ask(port, url, { headers: { 'x-rsc-token': token } });
    assert.ok(status >= 400 && status < 500, `answers ${status}`);
    await alive();
  });
}

test('does not leave dist/', async () => {
  fs.writeFileSync(path.join(sibling, 'secret.txt'), 'SECRET'); // starts the same as dist
  assert.doesNotMatch((await ask(port, `/..%2f${path.basename(sibling)}%2fsecret.txt`)).text, /SECRET/);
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

test('a failure with the answer already started, or a file that cannot be read, does not bring the server down', async (t) => {
  const known = JSON.parse((await ask(port, '/api/state')).text).projects[0].path;
  const body = JSON.stringify({ provider: 'claude', id: 'a\u0000b', project: known, text: 'hello' });
  await ask(port, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': token }, body }).catch(() => {}); // it is cut off
  await alive();
  if (process.getuid?.() === 0) { t.diagnostic('root can read everything: the unreadable file was not tested'); return; }
  const file = path.join(path.dirname(ENTRY), '..', 'dist', `unreadable-${process.pid}.txt`);
  fs.writeFileSync(file, 'x', { mode: 0o000 });
  try { await ask(port, '/' + path.basename(file)).catch(() => {}); await alive(); } finally { fs.rmSync(file); }
});

test('a log with an odd line and a note with a stray % are read all the same', async () => {
  fs.appendFileSync(path.join(env.RSC_CITY_CLAUDE_DIR, 'p', 'session-1.jsonl'), 'null\n3\n');
  await new Promise((ok) => { setTimeout(ok, 100); });
  const { projects } = await (await import('../server/collect.mjs')).collect();
  assert.equal(projects[0].agents[0].status, 'done');
  const chat = await ask(port, '/api/agent?provider=claude&id=session-1', { headers: { 'x-rsc-token': token } });
  assert.equal(chat.status, 200);
  assert.match(chat.text, /Ready/);
  const { brainGraph } = await import('../server/brain.mjs');
  fs.mkdirSync(path.join(project, '02-DOCS', 'wiki'), { recursive: true });
  fs.writeFileSync(path.join(project, '.rsc.json'), '{}');
  fs.writeFileSync(path.join(project, '02-DOCS', 'wiki', 'a.md'), '# A\n[offer](discount-20%.md)');
  fs.writeFileSync(path.join(project, '02-DOCS', 'wiki', 'discount-20%.md'), '# Offer');
  const graph = await brainGraph(project);
  assert.equal(graph.notes.length, 2);
  assert.equal(graph.links.length, 1);
});

test('a body that is not an object does not bring the server down', async () => {
  for (const body of ['null', '3', '"x"', '{']) {
    assert.equal((await ask(port, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': token }, body })).status, 400);
  }
  await alive();
});

test('an odd answer from the agent, or not being able to save, does not bring the server down', async () => {
  const init = { type: 'system', subtype: 'init', session_id: 'new-session', mcp_servers: [] };
  fs.writeFileSync(says, [null, { type: 'assistant', message: { content: [{ type: 'text' }] } }, { type: 'assistant', message: { content: [null] } },
    { ...init, mcp_servers: [null] }, init, { type: 'assistant', message: { content: [{ type: 'text', text: 'hello' }] } }].map((x) => JSON.stringify(x)).join('\n') + '\n');
  fs.rmSync(env.RSC_CITY_HOME, { recursive: true });
  fs.writeFileSync(env.RSC_CITY_HOME, ''); // a file where the folder should go: it cannot be saved
  try {
    const { text } = await sendTo('hello');
    assert.match(text, /"text":"hello"/, 'what can be understood gets through');
    assert.match(text, /"type":"end"/);
    await alive();
  } finally { fs.rmSync(says); fs.rmSync(env.RSC_CITY_HOME); fs.mkdirSync(env.RSC_CITY_HOME); }
});

test('an agent deleted by an earlier version (its trash was ~/.rsc-city/papelera) can still be restored', async () => {
  const { hide } = await import('../server/state.mjs');
  const { restore } = await import('../server/agents.mjs');
  const to = path.join(env.RSC_CITY_HOME, 'papelera', 'claude', 'old.jsonl'), from = path.join(tmp, 'back', 'old.jsonl');
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, 'x');
  hide('old', { reason: 'borrado', provider: 'claude', file: { from, to } });
  await restore('old');
  assert.equal(fs.readFileSync(from, 'utf8'), 'x');
  assert.equal(fs.existsSync(to), false);
});

test('a card is done when its agent finishes, with what the agent said last', async () => {
  const { boards } = await import('../server/state.mjs');
  const { settleTasks } = await import('../server/tasks.mjs');
  const { collect } = await import('../server/collect.mjs');
  const { path: at, agents } = (await collect()).projects[0];
  boards()[at] = [{ id: 't', text: 'x', state: 'doing', agentId: 'session-1', startedAt: 0 }];
  const [card] = settleTasks(at, agents);
  assert.equal(card.state, 'done');
  assert.equal(card.result, 'Ready');
});

test('if the program is not installed, it says so and goes on', async () => {
  const { text } = await sendTo('hello', 'codex');
  assert.match(text, /Could not start codex/);
  assert.equal(text.match(/"type":"end"/g)?.length, 1);
  await alive();
});

test('the city can be started by an agent: the ones it launches do not believe they are inside that session', async () => {
  const seen = path.join(tmp, 'seen-env');
  const inner = { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', CLAUDE_CODE_ENTRYPOINT: 'cli', CLAUDE_CODE_MESSAGING_TOKEN: 'x', CLAUDE_PID: '1', CLAUDE_JOB_DIR: '/x', CLAUDE_CODE_BRIDGE_SESSION_ID: 'x', AI_AGENT: 'x', CODEX_SANDBOX: 'seatbelt', CODEX_SANDBOX_NETWORK_DISABLED: '1', CODEX_THREAD_ID: 'x', npm_config_local_prefix: '/x', npm_config_prefix: '/x', npm_config_yes: 'true', npm_lifecycle_event: 'npx', npm_command: 'exec', INIT_CWD: '/x' };
  const yours = { CLAUDE_CONFIG_DIR: '/mine', CLAUDE_CODE_RESTRICTED: '1', CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: '1', CLAUDE_CODE_CLIENT_CERT: '/mine', CLAUDE_CODE_EFFORT_LEVEL: 'high', CLAUDE_CODE_SHELL_PREFIX: 'mine', NPM_CONFIG_PREFIX: '/mine', CLAUDE_CODE_USE_BEDROCK: '1', CLAUDE_CODE_OAUTH_TOKEN: 'mine', CODEX_HOME: '/mine', ANTHROPIC_API_KEY: 'mine', npm_config_registry: 'https://mine' };
  const bin = dir('bin-env');
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\n/usr/bin/env > '${seen}'\n`, { mode: 0o755 });
  const p = await freePort();
  const other = spawn(process.execPath, [ENTRY, '--port', String(p), '--no-open'], { env: { ...env, PATH: ['/a/node_modules/.bin', '/b/_npx/1/node_modules/.bin', '/npm/lib/node-gyp-bin', bin, '/mine/node_modules/.bin'].join(':'), ...inner, ...yours }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((ok) => other.stdout.once('data', ok));
    const key = (await ask(p, '/')).text.match(/RSC_TOKEN="(\w+)"/)[1];
    const known = JSON.parse((await ask(p, '/api/state')).text).projects[0].path;
    await ask(p, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': key }, body: JSON.stringify({ provider: 'claude', project: known, text: 'hello' }) });
    const got = Object.fromEntries(fs.readFileSync(seen, 'utf8').split('\n').map((l) => l.split(/=(.*)/s).slice(0, 2)));
    assert.deepEqual(Object.keys(inner).filter((k) => k in got), []);
    assert.equal(got.PATH, `${bin}:/mine/node_modules/.bin`, 'without the folders npx puts in front');
    assert.deepEqual(Object.fromEntries(Object.keys(yours).map((k) => [k, got[k]])), yours);
  } finally { other.kill(); }
});

for (const signal of ['SIGTERM', 'SIGHUP']) test(`closing the city stops the agents it launched: ${signal}`, async () => {
  const bin = dir('bin-' + signal), pid = path.join(tmp, 'pid-' + signal), p = await freePort();
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho $$ > '${pid}'\nexec /bin/sleep 30\n`, { mode: 0o755 });
  const other = spawn(process.execPath, [ENTRY, '--port', String(p), '--no-open'], { env: { ...env, PATH: bin }, stdio: ['ignore', 'pipe', 'inherit'] });
  const running = () => { try { process.kill(Number(fs.readFileSync(pid, 'utf8')), 0); return true; } catch { return false; } };
  const until = async (what) => { for (let i = 0; i < 100 && !what(); i++) await new Promise((ok) => setTimeout(ok, 50)); return what(); };
  try {
    await new Promise((ok) => other.stdout.once('data', ok));
    const key = (await ask(p, '/')).text.match(/RSC_TOKEN="(\w+)"/)[1];
    const known = JSON.parse((await ask(p, '/api/state')).text).projects[0].path;
    ask(p, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': key }, body: JSON.stringify({ provider: 'claude', project: known, text: 'hello' }) }).catch(() => {}); // cut when it closes
    assert.ok(await until(running), 'the agent is working');
    other.kill(signal);
    assert.ok(await until(() => !running()), 'and it stops with the city');
  } finally { other.kill('SIGKILL'); }
});

test('started twice: it says the city is already open, and does not break', () => {
  const r = spawnSync(process.execPath, [ENTRY, '--port', String(port), '--no-open'], { env, encoding: 'utf8', timeout: 8000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, new RegExp(`already open at http://localhost:${port}`));
});

test('with another program on the port, it says how to choose another one', async () => {
  const s = http.createServer((q, a) => a.end('hello, I am something else')).listen(0, '127.0.0.1');
  await new Promise((ok) => s.once('listening', ok));
  const taken = String(s.address().port);
  try {
    const run = spawn(process.execPath, [ENTRY, '--port', taken, '--no-open'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; run.stderr.on('data', (c) => { err += c; });
    assert.equal(await new Promise((ok) => run.once('close', ok)), 1);
    assert.match(err, new RegExp(`Port ${taken} is taken`)); assert.match(err, /--port/); assert.doesNotMatch(err, /at .*node:/);
  } finally { s.close(); }
});

test('a letter split between two chunks arrives whole', async () => {
  const bytes = Buffer.from(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'mañana' }] } }) + '\n');
  const cut = bytes.indexOf(0xc3) + 1; // in the middle of the ñ
  fs.writeFileSync(says, bytes.subarray(0, cut)); fs.writeFileSync(later, bytes.subarray(cut));
  try { assert.match((await sendTo('hello')).text, /mañana/); } finally { fs.rmSync(says); fs.rmSync(later); }
});

test('an agent that exits without reading the message does not bring the server down', async () => {
  const { status, text } = await sendTo('x'.repeat(900_000));
  assert.equal(status, 200);
  assert.match(text, /"type":"end"/);
  await alive();
});

test('no other site can put the page inside its own, to steal a click', async () => {
  const page = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(page.headers.get('x-frame-options'), 'DENY');
  assert.equal(page.headers.get('content-security-policy'), "frame-ancestors 'none'");
});

test('with another Host neither the page nor the API is served', async () => {
  for (const host of ['evil.example', 'localhost.evil.example', 'x-localhost', '127.0.0.1.evil.example:4317']) {
    const page = await ask(port, '/', { headers: { host } });
    assert.equal(page.status, 403, host);
    assert.doesNotMatch(page.text, /RSC_TOKEN/);
  }
  assert.equal((await ask(port, '/api/state', { headers: { host: 'evil.example' } })).status, 403);
});

test('actions need the token', async () => {
  assert.equal((await ask(port, '/api/mem')).status, 403);
  assert.equal((await ask(port, '/api/mem', { headers: { 'x-rsc-token': token } })).status, 200);
});

test('it cannot be opened to the network', () => {
  for (const flag of [['--host', '0.0.0.0'], ['--host=0.0.0.0']]) {
    const r = spawnSync(process.execPath, [ENTRY, ...flag, '--port', '1', '--no-open'], { env, encoding: 'utf8', timeout: 5000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /only listens on this computer/);
  }
});

const ip = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal)?.address;
test("it does not answer on this computer's network address", async (t) => {
  if (!ip) { t.skip('no network'); return; }
  const open = await new Promise((ok) => { const s = net.connect({ host: ip, port, timeout: 2000 }); s.on('connect', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); s.on('timeout', () => { s.destroy(); ok(false); }); });
  assert.equal(open, false);
});

test('the API and the page turn down another computer even if it claims to be localhost and has the token', async () => {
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
  assert.equal(status, 403, "someone else's IPv6");
  for (const own of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) { await handleApi(req(own), res); assert.equal(status, 200, own); }
});

test('in development (npm run dev) the same protections apply', async () => {
  const { createServer } = await import('vite');
  const root = path.join(path.dirname(ENTRY), '..');
  const dev = await createServer({ root, configFile: path.join(root, 'vite.config.js'), logLevel: 'silent', server: { host: '0.0.0.0', port: await freePort(), strictPort: true } });
  try {
    await dev.listen();
    const at = dev.config.server.port;
    const page = await fetch(`http://127.0.0.1:${at}/`, { headers: { origin: 'http://localhost:3000' } });
    const devToken = (await page.text()).match(/RSC_TOKEN="(\w+)"/)?.[1];
    assert.ok(devToken);
    assert.equal(page.headers.get('access-control-allow-origin'), null, 'another local site cannot read the page');
    assert.equal((await ask(at, '//')).status, 400);
    assert.equal((await ask(at, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': devToken }, body: 'null' })).status, 400);
    assert.equal((await ask(at, '/', { headers: { host: 'evil.example' } })).status, 403);
    if (ip) assert.equal((await ask(at, '/', { host: ip, headers: { host: 'localhost' } })).status, 403, 'the page is not served even when opened to the network');
    assert.equal((await ask(at, '/')).status, 200);
    const live = (host) => new Promise((ok) => { // live reload
      const req = http.request({ host, port: at, headers: { host: 'localhost', connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'AAAAAAAAAAAAAAAAAAAAAA==', 'sec-websocket-protocol': 'vite-hmr' } });
      req.on('upgrade', (res, socket) => { socket.destroy(); ok('open'); });
      req.on('response', (res) => { res.resume(); ok('refused'); });
      req.on('error', () => ok('refused'));
      req.end();
    });
    assert.equal(await live('127.0.0.1'), 'open');
    if (ip) assert.equal(await live(ip), 'refused');
  } finally { await dev.close(); }
});

// What gets published to npm: `npx rsc-city` has to work with only this. Here and not in its own file: files run at the same
// time, and a test above leaves an unreadable file in dist/ for a moment.
const root = path.join(path.dirname(ENTRY), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
test('the package carries the server and the built page, and installs nothing else', () => {
  const r = spawnSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: root, encoding: 'utf8', env: { ...env, PATH: realPath }, shell: process.platform === 'win32' });
  const files = JSON.parse(r.stdout)[0].files.map((f) => f.path);
  const needed = [...fs.readdirSync(`${root}/server`, { recursive: true }).filter((f) => fs.statSync(`${root}/server/${f}`).isFile()).map((f) => `server/${f.replaceAll('\\', '/')}`), 'dist/index.html', 'dist/licenses.md', 'LICENSE', pkg.bin['rsc-city']];
  assert.deepEqual(needed.filter((f) => !files.includes(f)), []);
  assert.ok(files.some((f) => /^dist\/models\/humans\/.+\.glb$/.test(f)));
  assert.deepEqual(files.filter((f) => /^(site|test|src|docs|\.)/.test(f)), [], 'nothing more');
  assert.deepEqual([pkg.dependencies, pkg.optionalDependencies, pkg.peerDependencies], [undefined, undefined, undefined]);
  assert.match(pkg.scripts.prepack, /vite build/); // publishing never carries an old page
});
