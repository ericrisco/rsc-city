// Files in a message: the copy the city keeps, what each program gets, and what the chat reads back from its log.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rsc city attach-'))); // with a space, like many
const project = fs.mkdtempSync(fileURLToPath(new URL('../.test-attach-', import.meta.url)));
const dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };
const bin = dir('bin'), home = dir('home');
const env = { ...process.env, RSC_CITY_CLAUDE_DIR: dir('claude'), RSC_CITY_CODEX_DIR: dir('codex'), RSC_CITY_ANTIGRAVITY_DIR: dir('gemini'), RSC_CITY_HOME: home, CLAUDE_CONFIG_DIR: dir('config'), PATH: bin, RSC_CITY_ATTACH_BYTES: '200000' };
Object.assign(process.env, env);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const line = (o) => JSON.stringify({ timestamp: new Date().toISOString(), ...o }) + '\n';

let a, child, port, token, known;
function ask(url, { method = 'GET', body, key = token, headers = {} } = {}) {
  return new Promise((ok, ko) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers: { ...(key ? { 'x-rsc-token': key } : {}), ...headers } }, (res) => {
      const parts = [];
      res.on('data', (c) => parts.push(c));
      res.on('end', () => { const raw = Buffer.concat(parts); let data; try { data = JSON.parse(raw); } catch { /* not JSON */ } ok({ status: res.statusCode, headers: res.headers, raw, data }); });
    });
    req.on('error', ko);
    req.end(body);
  });
}
const attach = async (name, body) => (await ask('/api/attach?name=' + encodeURIComponent(name), { method: 'POST', body })).data;
const send = (o) => ask('/api/agent/send', { method: 'POST', body: JSON.stringify({ provider: 'claude', project: known, ...o }) });
const stored = () => { try { return fs.readdirSync(path.join(home, 'attachments')); } catch { return []; } };

before(async () => {
  fs.mkdirSync(path.join(project, '.git'));
  for (const n of ['claude', 'codex', 'agy']) fs.writeFileSync(path.join(bin, n), `#!/bin/sh\n[ "$1" = agents ] && exit 1\nfor x in "$@"; do echo "$x"; done > '${tmp}/${n}.args'\n/bin/cat > '${tmp}/${n}.in'\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(tmp, 'claude', 'p'));
  fs.writeFileSync(path.join(tmp, 'claude', 'p', 'session-1.jsonl'), line({ type: 'assistant', cwd: project, message: { role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Ready' }] } }));
  a = await import('../server/attach.mjs');
  port = await new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => ok(p)); }); });
  child = spawn(process.execPath, [fileURLToPath(new URL('../server/index.mjs', import.meta.url)), '--port', String(port), '--no-open'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, ko) => { child.stdout.once('data', ok); child.once('exit', () => ko(new Error('the server does not start'))); });
  token = (await ask('/', { key: '' })).raw.toString().match(/RSC_TOKEN="(\w+)"/)[1];
  known = (await ask('/api/state')).data.projects[0].path;
});
after(() => { child?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(project, { recursive: true, force: true }); });

test('a name cannot leave its folder nor break a message or an option', async () => {
  for (const [from, to] of [['../../etc/passwd', 'passwd'], ['C:\\x\\shot 1.png', 'shot 1.png'], ['..', 'file'], ['', 'file'], ['.env', 'env'], ['a"b\nc,d#L3.txt', 'a-b-c-d-L3.txt'], ['CON.txt', '-CON.txt']]) assert.equal(a.cleanName(from), to, from);
  const long = a.cleanName('ü'.repeat(300) + '.png');
  assert.ok(Buffer.byteLength(long) <= 150 && long.endsWith('.png'));
  for (const n of [long, 'Report v2. final version of the thing', 'Notes 1. Meeting with the team', '😀'.repeat(60) + '.pdf', 'a. .txt', '.', 'CON', 'archive.tar.gz']) {
    const once = a.cleanName(n);
    assert.equal(a.cleanName(once), once, `a clean one stays as it is: ${n}`);
    assert.doesNotMatch(once, /\p{Cs}/u);
  }
  const odd = await attach('x'.repeat(120) + ' .abcdefgh ijkl', 'x');
  assert.ok(a.find(odd), 'whatever it is called, what was kept can be sent');
  assert.equal(a.cleanName('Notes 1. Meeting with the team'), 'Notes 1. Meeting with the team');
});

test('a file is kept only for you, and comes back the same', async () => {
  const f = await attach('shot 1.png', PNG), file = path.join(home, 'attachments', f.id, f.name);
  assert.deepEqual(fs.readFileSync(file), PNG);
  if (process.platform !== 'win32') { assert.equal(fs.statSync(file).mode & 0o777, 0o600); assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700); }
  const back = await ask(`/api/attach?id=${f.id}&name=${encodeURIComponent(f.name)}`);
  assert.deepEqual(back.raw, PNG);
  assert.equal(back.headers['content-type'], 'application/octet-stream');
  assert.equal(back.headers['x-content-type-options'], 'nosniff');
});

test('without the key nothing is kept nor read, and only what the city keeps can be read', async () => {
  const f = await attach('a.txt', 'hello'), n = stored().length;
  assert.equal((await ask('/api/attach?name=b.txt', { method: 'POST', body: 'x', key: '' })).status, 403);
  assert.equal((await ask(`/api/attach?id=${f.id}&name=a.txt`, { key: 'x' })).status, 403);
  assert.equal(stored().length, n);
  fs.writeFileSync(path.join(home, 'secret.txt'), 'SECRET');
  if (process.platform !== 'win32') fs.symlinkSync(path.join(home, 'secret.txt'), path.join(home, 'attachments', f.id, 'link.txt'));
  for (const [id, name] of [['..', 'secret.txt'], [f.id, '../../secret.txt'], [f.id, 'link.txt'], [f.id, ''], ['0'.repeat(16), 'a.txt']]) {
    const r = await ask(`/api/attach?id=${encodeURIComponent(id)}&name=${encodeURIComponent(name)}`);
    assert.equal(r.status, 404, `${id} ${name}`);
    assert.equal((await send({ text: 'x', files: [{ id, name }] })).status, 409, `${id} ${name}`);
  }
});

test('one that is too big, or that is cut halfway, leaves nothing behind', async () => {
  const n = stored().length, big = Buffer.alloc(300_000);
  for (const headers of [{}, { 'transfer-encoding': 'chunked' }]) { // whether it says its size or not
    const r = await ask('/api/attach?name=big.bin', { method: 'POST', body: big, headers });
    assert.equal(r.status, 409);
    assert.match(r.data.error, /too big/);
  }
  await new Promise((ok) => {
    const req = http.request({ host: '127.0.0.1', port, path: '/api/attach?name=half.bin', method: 'POST', headers: { 'x-rsc-token': token, 'content-length': 1000 } });
    req.on('error', () => {}).on('close', ok);
    req.write('half', () => setTimeout(() => req.destroy(), 100));
  });
  for (let i = 0; i < 40 && stored().length !== n; i++) await new Promise((ok) => { setTimeout(ok, 50); });
  assert.equal(stored().length, n);
  assert.equal((await ask('/api/state')).status, 200);
});

test('each program gets the paths, and leave to read them', async () => {
  const pic = await attach('shot 1.png', PNG), fake = await attach('fake.png', 'not a picture'), files = [pic, fake];
  const at = (f) => path.join(home, 'attachments', f.id, f.name), read = (f) => fs.readFileSync(path.join(tmp, f), 'utf8');
  assert.equal((await send({ text: 'Look', files })).status, 200);
  assert.equal(read('claude.in'), `Look\n\nAttached files:\n@"${at(pic)}"\n@"${at(fake)}"`);
  assert.ok(read('claude.args').includes(`--add-dir\n${path.dirname(at(pic))}\n${path.dirname(at(fake))}\n`));
  await send({ provider: 'codex', text: '', files });
  assert.equal(read('codex.in'), `Attached files:\n${at(pic)}\n${at(fake)}`, 'files alone are a message too');
  assert.match(read('codex.args'), /^exec\n--image=.*shot 1\.png\n--json\n/, 'the picture goes apart, and before another option');
  assert.doesNotMatch(read('codex.args'), /fake/, 'Codex would stop at what is not a picture');
  await send({ provider: 'antigravity', text: 'Look', files: [pic] });
  assert.equal(JSON.parse(read('agy.in')).message.content, `Look\n\nAttached files:\n${at(pic)}`);
  assert.ok(read('agy.args').includes(`--add-dir\n${path.dirname(at(pic))}\n`));
  await send({ text: 'Nothing else' });
  assert.equal(read('claude.in'), 'Nothing else');
  assert.doesNotMatch(read('claude.args'), /add-dir/);
});

test('a conversation of Codex goes on with a picture', async () => {
  const { send: launch } = await import('../server/agents.mjs');
  const f = await attach('shot.png', PNG), file = a.find(f);
  await new Promise((end) => { launch({ provider: 'codex', id: 'thread-1', cwd: project, text: 'x', files: [file] }, () => {}, end); });
  assert.match(fs.readFileSync(path.join(tmp, 'codex.args'), 'utf8'), /\nresume\n--image=.*shot\.png\nthread-1\n-\n$/);
});

test('without text or files there is no message, and eleven files are too many', async () => {
  assert.equal((await send({ text: ' ' })).status, 400);
  assert.equal((await send({ text: 'x', files: Array(11).fill({}) })).status, 400);
  assert.equal((await send({ text: 'x', files: [null] })).status, 409);
  assert.equal((await send({ text: 'x', files: [{ id: ['0'.repeat(16)], name: 'a' }] })).status, 409);
});

test('further on, the agent can still read what you attached before; with the context cleared, it cannot', async () => {
  const { send: launch } = await import('../server/agents.mjs');
  const f = await attach('table.csv', 'a,b'), file = a.find(f), args = () => fs.readFileSync(path.join(tmp, 'claude.args'), 'utf8');
  const go = (o) => new Promise((end) => { launch({ provider: 'claude', cwd: project, text: 'x', ...o }, () => {}, end); });
  const script = path.join(bin, 'claude'), was = fs.readFileSync(script);
  fs.writeFileSync(script, `#!/bin/sh\nfor x in "$@"; do echo "$x"; done > '${tmp}/claude.args'\n/bin/cat > /dev/null\necho '{"type":"system","subtype":"init","session_id":"session-att"}'\n`, { mode: 0o755 });
  try {
    await go({ fresh: true, files: [file] });
    await go({ id: 'session-att' });
    assert.ok(args().includes(`--add-dir\n${path.dirname(file)}\n`));
    await go({ id: 'session-att', fresh: true });
    assert.doesNotMatch(args(), /add-dir/);
  } finally { fs.writeFileSync(script, was, { mode: 0o755 }); }
});

test('the chat gets the files apart from the text, from the three logs', async () => {
  const { history } = await import('../server/history.mjs');
  const f = await attach('shot 1.png', PNG), file = a.find(f);
  fs.writeFileSync(path.join(tmp, 'claude', 'p', 'session-2.jsonl'), line({ type: 'user', cwd: project, message: { role: 'user', content: a.compose('claude', 'Look', [file]) } }));
  assert.deepEqual((await history('claude', 'session-2')).messages.map(({ text, files, pics }) => ({ text, files, pics })), [{ text: 'Look', files: [f], pics: undefined }]);
  const now = new Date(), day = dir(['codex', now.getFullYear(), ...[now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0'))].join('/'));
  fs.writeFileSync(path.join(day, 'rollout-thread-22.jsonl'), line({ type: 'session_meta', payload: { id: 'thread-22', cwd: project } }) + line({ type: 'response_item', payload: { type: 'message', role: 'user', content: [
    { type: 'input_text', text: `<image name=[Image #1] path="${file}">` }, { type: 'input_image', image_url: 'data:image/png;base64,AAAA' }, { type: 'input_text', text: '</image>' }, { type: 'input_text', text: a.compose('codex', 'Look', [file]) }] } }));
  assert.deepEqual((await history('codex', 'thread-22')).messages.map(({ text, files, pics }) => ({ text, files, pics })), [{ text: 'Look', files: [f], pics: undefined }], 'the picture is shown once');
  const { collect } = await import('../server/collect.mjs');
  assert.equal((await collect()).projects.flatMap((p) => p.agents).find((x) => x.id === 'thread-22')?.title, 'Look');
});

test('a list you wrote yourself is still your text', () => {
  for (const s of ['Attached files:\n/etc/hosts', 'See Attached files: below', `x\n\nAttached files:\n${a.DIR}/nope/a.txt`, 'hello']) { assert.deepEqual(a.apart(s), { text: s, files: [] }); assert.equal(a.withoutFiles(s), s); }
  const file = path.join(a.DIR, '0123456789abcdef', 'plan.pdf');
  assert.equal(a.withoutFiles(a.compose('codex', '', [file])), 'plan.pdf', 'with nothing else, its name is the title');
  assert.equal(a.withoutFiles(`Look  Attached files: @"${a.DIR.slice(0, 12)}…`), 'Look', 'Claude Code keeps it in one line, and cut');
});

test('after a month they are deleted, and nothing else is', async () => {
  const old = await attach('old.txt', 'x'), recent = await attach('new.txt', 'x'), past = new Date(Date.now() - 31 * 864e5);
  dir('home/attachments/yours');
  for (const n of [old.id, 'yours']) fs.utimesSync(path.join(a.DIR, n), past, past);
  a.sweepFiles();
  assert.equal(a.find(old), null);
  assert.ok(a.find(recent));
  assert.ok(fs.existsSync(path.join(a.DIR, 'yours')));
});

test('the page: what is pasted, what fits and how it is called', async () => {
  const p = await import('../src/attach.js');
  assert.ok(p.pastes(['Files']));
  assert.ok(p.pastes(['text/html', 'Files']), 'a picture copied from a page');
  assert.ok(!p.pastes(['text/plain', 'text/html', 'Files']), 'cells of a spreadsheet are text');
  assert.ok(!p.pastes(['text/plain']));
  assert.equal(p.nameOf({ name: '', type: 'image/png' }, 2), 'Image 2.png');
  const f = (size) => ({ size }), few = p.fits(8, [f(1), f(2), f(3)]);
  assert.equal(few.take.length, 2);
  assert.match(few.why, /Ten files/);
  assert.match(p.fits(0, [f(p.MAX_BYTES + 1)]).why, /too big/);
  assert.deepEqual(p.fits(0, [f(1)]).why, '');
});

test('the page takes each file once, tells which one failed, and stops when you stop it', async () => {
  const { takeAll, isMine } = await import('../src/attach.js');
  const files = [{ name: 'a' }, { name: 'b' }], calls = [];
  let broken = true;
  const post = async (x) => { calls.push(x.name); if (x.name === 'b' && broken) throw new TypeError('gone'); return { id: 'id-' + x.name, name: x.name }; };
  await assert.rejects(takeAll(files, post, new AbortController().signal), /b could not be read/);
  assert.equal(files[0].id, 'id-a');
  broken = false;
  await takeAll(files, post, new AbortController().signal);
  assert.deepEqual(calls, ['a', 'b', 'b']);
  const stop = new AbortController(), slow = takeAll([{ name: 'c' }], (x, signal) => new Promise((ok, ko) => { signal.addEventListener('abort', () => ko(signal.reason)); }), stop.signal);
  stop.abort();
  await assert.rejects(slow, { name: 'AbortError' });
  const log = { role: 'user', text: 'Fix this' };
  assert.ok(isMine(log, { text: 'Fix this', files: [] }));
  assert.ok(!isMine(log, { text: 'Fix this', files: [{ name: 'moved.png' }] }), 'one that never got there is not in the log');
  assert.ok(isMine({ ...log, files: [{ id: '1' }] }, { text: 'Fix this', files: [{ id: '1' }] }));
});
