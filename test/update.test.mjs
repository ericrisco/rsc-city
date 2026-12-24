// New versions: the notice and the button. A fake registry says which version is the last one, and a fake `npx`
// "downloads" copies of this same city with another number. Nothing here talks to npm or touches your city.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-city-update-')));
const project = fs.mkdtempSync(path.join(REPO, '.test-project-')); // outside the temporary folder: the city ignores what is in there
const NEWS = { en: ['A thing'], es: ['Algo nuevo'] };
const posix = { skip: process.platform === 'win32' && 'the fake npx and the signals are for macOS and Linux' };

let registry, asked = [], last = '9.0.0';
const running = [];

// a copy of the city, where npx would leave it, with the number we want
function copy(version, { folder = '_npx', broken = '' } = {}) {
  const root = path.join(tmp, folder, version + (broken && '-broken'), 'node_modules', 'rsc-city');
  if (fs.existsSync(root)) return path.join(root, 'server', 'index.mjs');
  fs.mkdirSync(root, { recursive: true });
  for (const d of ['server', 'dist']) fs.cpSync(path.join(REPO, d), path.join(root, d), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')), version }));
  const entry = path.join(root, 'server', 'index.mjs');
  if (broken) fs.writeFileSync(entry, `if (process.argv.includes('--where')) { ${fs.existsSync(entry) ? `console.log(JSON.stringify({ version: '${version}', entry: ${JSON.stringify(entry)} })); process.exit(0);` : ''} }\n${broken}\n`);
  return entry;
}

const freePort = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
async function until(what, fn, ms = 15_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { const v = await fn().catch(() => null); if (v) return v; }
  throw new Error(`never happened: ${what}`);
}
function ask(port, url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((ok, ko) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers, agent: false }, (res) => {
      let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => ok({ status: res.statusCode, text }));
    });
    req.on('error', ko); req.end(body);
  });
}

// `npx` answers what the script says; `claude` works until it is stopped
async function open(entry, { npx = 'exit 1', claude = 'exec /bin/sleep 60', env = {}, args = [], name = String(running.length) } = {}) {
  const dir = (d) => { const p = path.join(tmp, name, d); fs.mkdirSync(p, { recursive: true }); return p; };
  const bin = dir('bin');
  fs.writeFileSync(path.join(bin, 'npx'), `#!/bin/sh\necho "$@" >> '${tmp}/${name}/npx.log'\n${npx}\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\n${claude}\n`, { mode: 0o755 });
  const logs = path.join(dir('claude'), 'p'); fs.mkdirSync(logs, { recursive: true });
  fs.writeFileSync(path.join(logs, 's.jsonl'), JSON.stringify({ type: 'assistant', cwd: project, timestamp: new Date().toISOString(), message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Ready' }] } }) + '\n');
  const port = await freePort();
  const child = spawn(process.execPath, [entry, '--port', String(port), '--no-open', ...args], {
    env: { ...process.env, ...env, PATH: bin, RSC_CITY_CLAUDE_DIR: path.join(tmp, name, 'claude'), RSC_CITY_CODEX_DIR: dir('codex'), RSC_CITY_ANTIGRAVITY_DIR: dir('gemini'), RSC_CITY_HOME: dir('home'), RSC_CITY_REGISTRY: `http://127.0.0.1:${registry.address().port}` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  running.push(child);
  let out = ''; child.stdout.on('data', (c) => { out += c; }); child.stderr.on('data', (c) => { out += c; });
  const token = async () => (await ask(port, '/')).text.match(/RSC_TOKEN="(\w+)"/)?.[1];
  const api = async (url, body) => JSON.parse((await ask(port, url, { method: body ? 'POST' : 'GET', headers: { 'x-rsc-token': await token() }, body: body && JSON.stringify(body) })).text);
  await until('the city opens', token);
  return { port, child, api, home: dir('home'), out: () => out, info: () => api('/api/update'), act: (action) => api('/api/update', { action }), npxLog: () => { try { return fs.readFileSync(`${tmp}/${name}/npx.log`, 'utf8'); } catch { return ''; } } };
}
const is = (city, version) => until(`version ${version} answers`, async () => (await city.info()).version === version);
// an agent launched from the city, until it ends or is cut off
const work = async (city, folder, rid) => ask(city.port, '/api/agent/send', { method: 'POST', headers: { 'x-rsc-token': (await ask(city.port, '/')).text.match(/RSC_TOKEN="(\w+)"/)[1] }, body: JSON.stringify({ provider: 'claude', project: folder, text: 'work', rid }) }).catch(() => {});
const where = (entry) => `exec '${process.execPath}' '${entry}' --where`;
const cities = (entry) => spawnSync('/bin/ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).stdout.split('\n').filter((l) => l.includes(`--port ${entry.port} `) || l.endsWith(`--port ${entry.port}`)).length;

before(async () => {
  registry = http.createServer((req, res) => {
    asked.push(req.url);
    if (!last) { res.writeHead(500).end(); return; }
    res.end(JSON.stringify({ name: 'rsc-city', version: last, news: NEWS }));
  });
  await new Promise((ok) => { registry.listen(0, '127.0.0.1', ok); });
});
after(async () => {
  for (const c of running) if (c.exitCode === null && c.signalCode === null) { const gone = new Promise((ok) => { c.once('exit', ok); }); c.kill(); await gone; }
  registry.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(project, { recursive: true, force: true });
});

test('which version is newer', async () => {
  const { newer } = await import('../server/update.mjs');
  for (const [a, b] of [['0.4.1', '0.4.0'], ['0.10.0', '0.9.9'], ['1.0.0', '0.99.99']]) { assert.ok(newer(a, b)); assert.ok(!newer(b, a)); }
  for (const a of ['0.4.0', '0.4.0-beta.1', '', undefined, '1.0', '1.0.0; rm -rf ~']) assert.ok(!newer(a, '0.4.0'), a);
});

test('--where says the version and the file, and starts nothing', () => {
  const r = spawnSync(process.execPath, [path.join(REPO, 'server/index.mjs'), '--where'], { encoding: 'utf8', timeout: 5000 });
  const { version } = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  assert.deepEqual([r.status, JSON.parse(r.stdout)], [0, { version, entry: path.join(REPO, 'server', 'index.mjs') }]);
});

test('says there is a new version, with its news, and nothing when there is not', posix, async () => {
  last = '9.0.0'; asked = [];
  const old = await open(copy('8.0.0'));
  const i = await old.info();
  assert.deepEqual([i.version, i.latest, i.newer, i.news, i.kind, i.phase], ['8.0.0', '9.0.0', true, NEWS, 'npx', 'idle']);
  assert.deepEqual(asked, ['/rsc-city/latest'], 'it only asks for the last version, once');
  await old.info(); assert.equal(asked.length, 1);
  const now = await open(copy('9.0.0'));
  assert.equal((await now.info()).newer, false);
  assert.match((await now.act('start')).error, /no newer version/);
});

test('without the token of the page nobody updates anything', posix, async () => {
  const city = await open(copy('8.0.0'), { npx: where(copy('9.0.0')) });
  await city.info();
  for (const headers of [{}, { 'x-rsc-token': 'no' }]) assert.equal((await ask(city.port, '/api/update', { method: 'POST', headers, body: '{"action":"start"}' })).status, 403);
  await sleep(300);
  assert.equal(city.npxLog(), '');
  assert.equal((await city.info()).version, '8.0.0');
});

test('turned off, or with --no-updates, it asks npm nothing', posix, async () => {
  const city = await open(copy('8.0.0'), { name: 'off' });
  asked = [];
  fs.chmodSync(city.home, 0o500); // it cannot be written: it is off all the same
  let i = await city.act('off');
  assert.equal(i.on, false);
  assert.ok(!fs.existsSync(path.join(city.home, 'no-updates')));
  fs.chmodSync(city.home, 0o700);
  i = await city.act('off');
  assert.deepEqual([i.on, i.newer], [false, false]);
  await city.info();
  city.child.kill(); await until('it closes', async () => city.child.exitCode !== null);
  const again = await open(copy('8.0.0'), { name: 'off' }); // it is remembered
  i = await again.info();
  assert.deepEqual([i.on, asked], [false, []]);
  i = await again.act('on');
  assert.deepEqual([i.on, i.newer, asked.length], [true, true, 1]);
  asked = [];
  const never = await open(copy('8.0.0'), { args: ['--no-updates'] });
  i = await never.act('on');
  assert.deepEqual([i.on, i.locked, asked], [false, true, []]);
  assert.match((await never.act('start')).error, /no newer version/);
});

test('a copy that npx did not start is not touched: it gets the command', posix, async () => {
  const city = await open(copy('8.0.0', { folder: 'mine' }), { npx: where(copy('9.0.0')) });
  const i = await city.info();
  assert.deepEqual([i.kind, i.newer], ['installed', true]);
  assert.match((await city.act('start')).error, /not updated from here/);
  assert.equal(city.npxLog(), '');
});

test('one press: the new version answers in the same address, twice, and closing it closes everything', posix, async () => {
  last = '9.0.0';
  const city = await open(copy('8.0.0'), { npx: `case "$*" in *@9.0.0*) ${where(copy('9.0.0'))};; *) ${where(copy('9.1.0'))};; esac` });
  await city.info();
  await city.act('start');
  await is(city, '9.0.0');
  assert.match(city.npxLog(), /^-y --ignore-scripts --no-audit --no-update-notifier --registry=http:\/\/127\.0\.0\.1:\d+ rsc-city@9\.0\.0 --where\n$/);
  assert.equal(cities(city), 2, 'the first one stays as the guardian of the terminal');
  last = '9.1.0';
  // the new one asked when it opened: it gets the news with the button that turns the notice off and on
  await city.act('off'); await city.act('on');
  await city.act('start');
  await is(city, '9.1.0');
  assert.equal(cities(city), 2, 'processes do not pile up');
  assert.equal(city.child.exitCode, null);
  city.child.kill('SIGTERM');
  await until('nobody is left', async () => cities(city) === 0);
  await until('its ending arrives', async () => city.child.exitCode !== null || city.child.signalCode);
  assert.deepEqual([city.child.exitCode, city.child.signalCode], [0, null]);
});

test('if it cannot be downloaded, nothing changes', posix, async () => {
  last = '9.0.0';
  for (const npx of ['exit 1', 'echo not json', where(copy('8.0.0'))]) {
    const city = await open(copy('8.0.0'), { npx });
    await city.info();
    await city.act('start');
    const i = await until('it gives up', async () => { const x = await city.info(); return x.phase === 'idle' && x; });
    assert.match(i.error, /^Could not download it/);
    assert.equal(i.version, '8.0.0');
  }
});

test('if the new one does not start, the one there was comes back', posix, async () => {
  last = '9.0.0';
  for (const broken of ['process.exit(3);', 'throw new Error("broken");']) {
    const city = await open(copy('8.0.0'), { npx: where(copy('9.0.0', { broken, folder: `_npx/${broken.length}` })) });
    const { started } = await city.info();
    await city.act('start');
    await until('the old one is back', async () => { const x = await city.info(); return x.version === '8.0.0' && x.started !== started; });
    assert.match(city.out(), /did not start/);
  }
});

test('one that hangs comes back to the version before it, not to the first, and one that opens is left alone', posix, async () => {
  last = '9.0.0';
  const hung = copy('9.1.0', { broken: 'setInterval(() => {}, 1000);' });
  const city = await open(copy('8.0.0'), { env: { RSC_CITY_START_MS: '1500' }, npx: `case "$*" in *@9.0.0*) ${where(copy('9.0.0'))};; *) ${where(hung)};; esac` });
  await city.info();
  await city.act('start');
  await city.act('start'); // pressed twice, it goes once
  await is(city, '9.0.0');
  assert.equal(city.npxLog().split('\n').length, 2);
  const { started } = await city.info();
  await sleep(1800); // longer than it has to open
  assert.equal((await city.info()).started, started);
  last = '9.1.0';
  await city.act('on');
  await city.act('start');
  await until('9.0.0 is back', async () => { const x = await city.info(); return x.version === '9.0.0' && x.started !== started; });
  assert.equal(cities(city), 2);
  city.child.kill('SIGKILL'); // without the first one nobody could close the other
  await until('nobody is left', async () => cities(city) === 0);
});

test('without its Node.js it says so and stays open', posix, async () => {
  last = '9.0.0';
  const gone = path.join(tmp, 'gone.cjs'); // as after updating Node with the city open
  fs.writeFileSync(gone, "process.execPath = '/not/here/node';");
  const city = await open(copy('8.0.0'), { env: { NODE_OPTIONS: `--require ${gone}` }, npx: where(copy('9.0.0')) });
  await city.info();
  await city.act('start');
  await until('it says so', async () => /no longer where it was/.test((await city.info()).error));
  assert.equal((await city.info()).phase, 'idle');
  assert.equal((await city.info()).version, '8.0.0');
});

test('with an agent working it waits, unless you say otherwise', posix, async () => {
  last = '9.0.0';
  const city = await open(copy('8.0.0'), { npx: where(copy('9.0.0')) });
  await city.info();
  const { projects, version } = await city.api('/api/state');
  assert.equal(version, '8.0.0', 'the page knows which version it is talking to');
  const send = work(city, projects[0].path, 'r1');
  await until('it works', async () => (await city.info()).working === 1);
  await city.act('start');
  await until('it waits', async () => (await city.info()).phase === 'waiting');
  await sleep(1500);
  assert.equal((await city.info()).version, '8.0.0');
  assert.equal((await city.act('cancel')).phase, 'idle');
  await city.api('/api/agent/stop', { rid: 'r1' }); // it finishes, and cancelled is cancelled
  await send;
  await sleep(1200);
  assert.equal((await city.info()).version, '8.0.0');
  const again = work(city, projects[0].path, 'r2');
  await until('it works', async () => (await city.info()).working === 1);
  await city.act('start');
  await until('it waits again', async () => (await city.info()).phase === 'waiting');
  await city.api('/api/agent/stop', { rid: 'r2' });
  await is(city, '9.0.0');
  await again;
  const other = await open(copy('8.0.0'), { npx: where(copy('9.0.0')) });
  await other.info();
  work(other, projects[0].path, 'r3');
  await until('it works', async () => (await other.info()).working === 1);
  await other.act('now');
  await is(other, '9.0.0');
});

test('cancelling, turning the notice off or closing the city stops the download', posix, async () => {
  last = '9.0.0';
  for (const stop of ['cancel', 'off', 'close']) {
    const name = `stop-${stop}`, pid = path.join(tmp, name, 'npx.pid');
    const city = await open(copy('8.0.0'), { name, npx: `echo $$ > '${pid}'; exec /bin/sleep 60` });
    await city.info();
    await city.act('start');
    const npx = Number(await until('npx runs', async () => fs.readFileSync(pid, 'utf8').trim()));
    if (stop === 'close') city.child.kill('SIGTERM'); else assert.equal((await city.act(stop)).phase, 'idle');
    await until(`npx is stopped (${stop})`, async () => { try { process.kill(npx, 0); return false; } catch { return true; } });
  }
});

test('the process that stays does not write over what the new version saves', posix, async () => {
  last = '9.0.0';
  // told to stop, it takes a while and then speaks: the old city would note it down
  const claude = `trap '/bin/sleep 1.2; echo "{\\"type\\":\\"system\\",\\"subtype\\":\\"init\\",\\"session_id\\":\\"late\\",\\"model\\":\\"m\\"}"; echo x > "${tmp}/ended"; exit 0' INT\n/bin/sleep 60 &\nwait`;
  const city = await open(copy('8.0.0'), { claude, npx: where(copy('9.0.0')) });
  await city.info();
  const { projects } = await city.api('/api/state');
  work(city, projects[0].path, 'r4');
  await until('it works', async () => (await city.info()).working === 1);
  await sleep(300);
  await city.act('now');
  await is(city, '9.0.0');
  await city.api('/api/agent/tag', { provider: 'claude', id: projects[0].agents[0].id, tag: 'new tag' });
  await until('the agent ends', async () => fs.existsSync(path.join(tmp, 'ended')));
  await sleep(300);
  const saved = path.join(city.home, 'state.json');
  assert.match(fs.readFileSync(saved, 'utf8'), /new tag/);
  assert.equal(fs.statSync(saved).mode & 0o777, 0o600, 'only for you');
});

test('npm does not answer: no notice and no error', posix, async () => {
  last = '';
  const city = await open(copy('8.0.0'));
  const i = await city.info();
  assert.deepEqual([i.newer, i.latest, i.error], [false, '', '']);
});
