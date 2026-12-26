// What the logs do not say: which windows are open, who waits for permission, and a message that goes to its window.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-city-live-'));
const project = fs.mkdtempSync(fileURLToPath(new URL('../.test-live-', import.meta.url)));
const dir = (n) => { const d = path.join(tmp, n); fs.mkdirSync(d, { recursive: true }); return d; };
const bin = dir('bin'), box = dir('home/windows'), says = path.join(tmp, 'agents.json'), ran = path.join(tmp, 'ran.txt');
Object.assign(process.env, { RSC_CITY_CLAUDE_DIR: dir('claude'), RSC_CITY_CODEX_DIR: dir('codex'), RSC_CITY_ANTIGRAVITY_DIR: dir('gemini'), RSC_CITY_HOME: dir('home'), CLAUDE_CONFIG_DIR: dir('config'), PATH: bin, RSC_CITY_SPEED: '5' });
const program = (name, text) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
const until = async (f, ms = 6000) => { for (const t = Date.now() + ms; Date.now() < t; await wait(50)) if (await f()) return true; return false; };

let live, windows, collect;
before(async () => {
  fs.mkdirSync(path.join(project, '.git'));
  fs.mkdirSync(path.join(tmp, 'claude', 'p'));
  program('claude', `if [ "$1" = agents ]; then /bin/cat '${says}'; else echo "$@" >> '${ran}'; /bin/cat > /dev/null; fi`);
  live = await import('../server/live.mjs');
  windows = await import('../server/windows.mjs');
  ({ collect } = await import('../server/collect.mjs'));
});
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(project, { recursive: true, force: true }); });

const claudeLog = (id) => path.join(tmp, 'claude', 'p', id + '.jsonl');
const line = (type, content, more = {}) => JSON.stringify({ type, cwd: project, timestamp: new Date().toISOString(), message: { role: type, content, ...more } }) + '\n';
const open = (...list) => fs.writeFileSync(says, JSON.stringify(list));
const statusOf = async (id) => (await collect()).projects.flatMap((p) => p.agents).find((a) => a.id === id);

test('an agent that waits for your permission in its window needs you, and stops needing you when it moves', async () => {
  const id = 'session-perm';
  fs.writeFileSync(claudeLog(id), line('assistant', [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }], { stop_reason: 'tool_use' }));
  open({ sessionId: id, status: 'waiting', waitingFor: 'permission prompt' });
  assert.equal((await statusOf(id)).status, 'working', 'it has just written: it is not asked yet');
  const before = new Date(Date.now() - 5000);
  fs.utimesSync(claudeLog(id), before, before);
  assert.ok(await until(async () => (await statusOf(id)).status === 'help'));
  const a = await statusOf(id);
  assert.equal(a.activity, 'Needs your permission: Terminal: npm test');
  assert.equal(a.file, undefined, 'where the log is does not leave the server');
  fs.appendFileSync(claudeLog(id), line('user', [{ type: 'tool_result', content: 'ok' }]));
  assert.equal((await statusOf(id)).status, 'working');
});

test('without the command, or with an answer it does not understand, everything goes on as before', async () => {
  fs.writeFileSync(says, 'usage: claude …');
  assert.equal((await live.openClaude()).open.size, 0);
  assert.equal(live.pace(3000, 200), 3000);
  assert.equal(live.pace(60_000, 200), 15_000, 'less often if it has been quiet for long');
  assert.equal(live.pace(3000, 30_000), 20_000, 'and if the computer is slow');
});

test('Codex: what it wants to run outside its sandbox, and whether it is already running', () => {
  const code = 'text(await tools.exec_command({cmd:"sleep 9 && say \\"hi\\"",sandbox_permissions:"require_escalated",justification:"May I?"}))';
  assert.equal(live.asksOutside(code), 'sleep 9 && say "hi"');
  assert.equal(live.asksOutside('{"cmd":"npm publish","sandbox_permissions":"require_escalated"}'), 'npm publish');
  assert.equal(live.asksOutside('{"cmd":"ls"}'), '');
  // as `ps` tells it: parent, time alive and order
  const now = Date.now(), asked = (cmd) => ({ cmd, at: now - 10_000 }), under = (row, cmd, pid = 4242) => live.isRunningUnder(`    1 01-02:03:04 /sbin/launchd\n${row}\n`, pid, asked(cmd), now);
  assert.ok(under(' 4242 00:05 /bin/zsh -lc npm publish', 'npm publish'));
  assert.ok(under(' 4242 00:05 sleep 14', 'cd /tmp && FOO=1 sleep "14"'), 'the shell has given way to the order');
  assert.ok(!under(' 4242 00:05 npm publish', 'npm publish', 42), 'that one belongs to another');
  assert.ok(!under(' 4242 01:30:00 node npm-server.js', 'npm publish'), 'it was already there before it asked');
  assert.ok(!under(' 4242 00:05 /opt/codex/node_repl', 'npm publish'), 'and that one is something else');
});

test('`codex exec` is not a window, but a window can talk about exec', () => {
  for (const args of ['codex exec --json resume x -', '/opt/bin/codex -m gpt-6 exec -', 'node /x/bin/codex e hi']) assert.ok(live.isExec(args), args);
  for (const args of ['codex fix the exec path', '/opt/bin/codex', 'codex app-server', 'codex resume exec']) assert.ok(!live.isExec(args), args);
});

async function send(o) { const evs = []; await new Promise((end) => { windows.post({ provider: 'claude', cwd: project, ...o }, (e) => evs.push(e), end); }); return evs; }
const errorOf = (evs) => evs.find((e) => e.type === 'error')?.text;
// a window of Claude Code with the real plugin in it, ten times faster. submit(text) → what Claude Code answers
let modules = 0;
async function openWindow(id, submit, { env = {}, now = () => id } = {}) {
  const file = path.join(tmp, `plugin-${modules++}.mjs`);
  fs.writeFileSync(file, fs.readFileSync(new URL('../server/inbox/city-inbox/hooks/register.js', import.meta.url), 'utf8').replace("'__BOX__'", JSON.stringify(box)));
  let t = null;
  const got = [], asked = [], $ = {
    env: { get: async (k) => env[k] }, session: { id: async () => now() }, clock: { every: (ms, f) => { t = setInterval(f, ms / 10).unref(); } },
    fs: { read: async (p) => fs.readFileSync(p, 'utf8'), write: async (p, text) => fs.writeFileSync(p, text), exists: async (p) => fs.existsSync(p) },
    prompt: { submit: async (o) => { got.push(o.text); asked.push(o); return submit(o.text); } },
  };
  let started;
  (await import(file)).register((_, hook) => { started = hook($, {}, () => {}); });
  await started;
  await until(() => !t || fs.readdirSync(box).some((f) => f.startsWith(id + '.')));
  return { got, asked, close: () => clearInterval(t) };
}
async function session(id, ...plugin) {
  fs.writeFileSync(claudeLog(id), line('assistant', [{ type: 'text', text: 'Ready' }], { stop_reason: 'end_turn' }));
  open({ sessionId: id, status: 'idle' });
  const w = plugin.length ? await openWindow(id, ...plugin) : null;
  await live.openClaude();
  return w;
}
const never = () => new Promise(() => {});

test('a message goes to its window, and nobody else is launched', async () => {
  const id = 'session-open', w = await session(id, (text) => { fs.appendFileSync(claudeLog(id), line('user', text)); return {}; });
  assert.equal(await windows.wayTo('claude', id, 0), 'inbox');
  assert.deepEqual((await send({ id, text: 'Carry on\nplease' })).map((e) => [e.type, e.code]), [['window', undefined], ['end', 0]]);
  assert.deepEqual(w.got, ['Carry on\nplease']);
  assert.deepEqual(windows.lettersOf(id), []);
  assert.ok(!fs.existsSync(ran), 'no other Claude was launched');
  w.close();
});

test('what you write in the chat goes into the turn that is running; a card, and a letter from an older city, wait for it to end', async () => {
  const id = 'session-turn', w = await session(id, () => ({}));
  await send({ id, text: 'Not that file' });
  await send({ id, text: 'Another job', lost: () => {} });
  fs.writeFileSync(path.join(box, fs.readdirSync(box).find((f) => f.startsWith(id) && f.endsWith('.out')).replace(/out$/, 'in')), JSON.stringify({ id: 'older', text: 'As before', at: Date.now() }));
  assert.ok(await until(() => w.asked.length === 3));
  assert.deepEqual(w.asked, [{ text: 'Not that file', asUser: true, wait: false }, { text: 'Another job', asUser: true }, { text: 'As before', asUser: true }]);
  w.close();
});

test('a message that went in halfway through the turn is found in the log, and it is yours', async () => {
  const id = 'session-absorbed', w = await session(id, never), sent = send({ id, text: 'Use the other one' });
  assert.ok(await until(() => w.got.length));
  fs.appendFileSync(claudeLog(id), JSON.stringify({ type: 'attachment', cwd: project, timestamp: new Date().toISOString(), attachment: { type: 'queued_command', prompt: 'Use the other one', commandMode: 'prompt', origin: { kind: 'plugin', name: 'city-inbox', asUser: true } } }) + '\n');
  assert.equal((await sent).at(-1).code, 0);
  assert.deepEqual(windows.lettersOf(id), []);
  const { messages } = await (await import('../server/history.mjs')).history('claude', id);
  assert.deepEqual([messages.at(-1).role, messages.at(-1).text], ['user', 'Use the other one']);
  w.close();
});

test('a message with a file goes to its window too, and the chat shows the file while it is on its way', async () => {
  const { compose, DIR } = await import('../server/attach.mjs');
  const kept = path.join(DIR, '0123456789abcdef', 'shot 1.png'), text = compose('claude', 'Look', [kept]), files = [{ id: '0123456789abcdef', name: 'shot 1.png' }];
  let take;
  const id = 'session-files', w = await session(id, (said) => new Promise((ok) => { take = () => { fs.appendFileSync(claudeLog(id), line('user', said)); ok({}); }; }));
  fs.mkdirSync(path.dirname(kept), { recursive: true });
  const sent = send({ id, text, files: [kept] });
  assert.ok(await until(() => take));
  assert.deepEqual(windows.lettersOf(id).map((l) => [l.text, l.files, l.error]), [['Look', files, '']]);
  assert.equal(windows.lettersOf(id, [{ role: 'user', text: 'Look', ts: new Date().toISOString() }]).length, 1, 'the same words without the file are another message');
  take();
  assert.equal((await sent).at(-1).code, 0);
  assert.deepEqual(w.got, [text]);
  assert.deepEqual(windows.lettersOf(id), [], 'it is the one in the log');
  assert.deepEqual((await import('../server/attach.mjs')).foldersOf(id), [path.dirname(kept)], 'and it can read it the day the city launches it');
  w.close();
});

test('while its window is busy, the message is on its way; if it is refused later, it says so and stays to be seen', async () => {
  let refuse;
  const id = 'session-stopped', w = await session(id, () => new Promise((ok) => { refuse = () => ok({ drop: 'the session was stopped and nobody has sent input since' }); }));
  const sent = send({ id, text: 'Hello' });
  assert.ok(await until(() => refuse));
  assert.ok(windows.onItsWay(id));
  assert.equal(windows.lettersOf(id)[0].error, '');
  refuse();
  const evs = await sent;
  assert.match(errorOf(evs), /You stopped it/);
  assert.equal(evs.at(-1).code, 1);
  assert.match(windows.lettersOf(id)[0].error, /You stopped it/, 'also if you had closed the chat');
  assert.ok(!windows.onItsWay(id));
  w.close();
});

test('the same session in two windows: only one takes the message', async () => {
  const id = 'session-twice', a = await session(id, () => ({})), b = await openWindow(id, () => ({}));
  await send({ id, text: 'Deploy' });
  await wait(400);
  assert.equal(a.got.length + b.got.length, 1);
  a.close(); b.close();
});

test('two equal messages need two entries in the log', async () => {
  const id = 'session-equal', w = await session(id, never);
  const one = send({ id, text: 'continue' }), two = send({ id, text: 'continue' });
  assert.ok(await until(() => w.got.length === 2));
  fs.appendFileSync(claudeLog(id), line('user', 'continue'));
  await one;
  assert.equal(windows.lettersOf(id).length, 1);
  await wait(5);
  fs.appendFileSync(claudeLog(id), line('user', 'continue'));
  await two;
  w.close();
});

test('if its window closes with the message halfway, it is known, and the card goes back to the board', async () => {
  const { addTask, startTask, settleTasks } = await import('../server/tasks.mjs');
  const id = 'session-closed', w = await session(id, never), card = addTask(project, { text: 'Tidy up' });
  startTask(project, card.id, { agent: { id, provider: 'claude', cwd: project, status: 'done' } }, () => {});
  assert.ok(await until(() => w.got.length));
  settleTasks(project, [{ id, status: 'done', lastActivity: Date.now() + 1000, activity: 'Finished: the one before' }]);
  assert.equal(card.state, 'doing', 'its window has not read it yet');
  w.close(); open();
  assert.ok(await until(() => card.state === 'todo', 15_000));
  assert.equal(card.error, 'Its window closed before reading it');
});

test('its window closes but the session is open in another one: it is known all the same', async () => {
  const id = 'session-moved', w = await session(id, never);
  send({ id, text: 'Hello' });
  assert.ok(await until(() => w.got.length));
  w.close();
  await wait(400);
  const out = path.join(box, fs.readdirSync(box).find((f) => f.startsWith(id) && f.endsWith('.out')));
  fs.writeFileSync(out, JSON.stringify({ ...JSON.parse(fs.readFileSync(out)), at: Date.now() - 60_000 })); // a minute later
  assert.ok(await until(() => windows.lettersOf(id)[0]?.error === 'Its window closed before reading it'));
});

test('an error stays until you write again or the message gets there; a card does not wipe it', async () => {
  const id = 'session-errors', w = await session(id, () => ({ drop: 'the session was stopped' })), fail = () => send({ id, text: 'Hello' }), errors = () => windows.lettersOf(id).filter((l) => l.error).length;
  await fail();
  await send({ id, text: 'A card', lost: () => {} });
  assert.equal(errors(), 2);
  await fail();
  assert.equal(errors(), 1);
  fs.appendFileSync(claudeLog(id), line('user', 'Hello'));
  assert.ok(await until(() => errors() === 0));
  w.close();
});

test('a window that goes to another session and comes back does not take the same message again', async () => {
  let now = 'session-back';
  const id = now, w = await (async () => { await session(id); return openWindow(id, () => ({}), { now: () => now }); })();
  await send({ id, text: 'Deploy' });
  const file = path.join(box, fs.readdirSync(box).find((f) => f.startsWith(id) && f.endsWith('.out')).replace(/out$/, 'in'));
  assert.ok(!fs.existsSync(file), 'once taken, it is not left there');
  fs.writeFileSync(file, JSON.stringify({ id: 'again', text: 'Once', at: Date.now() }));
  assert.ok(await until(() => w.got.length === 2));
  now = 'session-other'; await wait(300); now = id; await wait(400);
  assert.deepEqual(w.got, ['Deploy', 'Once']);
  w.close();
});

test('a window that takes nothing: it is said, and the message does not come in another day', async () => {
  const id = 'session-silent', w = await session(id, () => ({}));
  w.close();
  const evs = await send({ id, text: 'Hello' });
  assert.equal(evs.at(-1).code, 1);
  assert.deepEqual(fs.readdirSync(box).filter((f) => f.startsWith(id) && f.endsWith('.in')), []);
  assert.equal(windows.lettersOf(id)[0].error, 'Its window did not take the message');
  assert.deepEqual(w.got, []);
});

test('open without the plugin, or not open: the city launches it as always, and to a copy if it is halfway through something', async () => {
  const id = 'session-deaf', launched = () => { const x = fs.existsSync(ran) ? fs.readFileSync(ran, 'utf8') : ''; fs.rmSync(ran, { force: true }); return x; };
  await session(id);
  await openWindow(id, () => ({}), { env: { RSC_CITY_LAUNCHED: '1' } }); // what the city launches also carries the plugin, but it is not a window
  assert.equal(await windows.wayTo('claude', id, 0), 'deaf');
  await send({ id, text: 'Hello' });
  let x = launched();
  assert.match(x, new RegExp(`--resume ${id}`));
  assert.doesNotMatch(x, /--fork-session/);
  open({ sessionId: id, status: 'waiting', waitingFor: 'permission prompt' });
  await live.openClaude();
  await send({ id, text: 'Hello' });
  assert.match(launched(), /--fork-session/);
  open();
  assert.equal(await windows.wayTo('claude', id, 0), '');
  assert.equal(await windows.wayTo('claude', '../../state', 0), '', 'a name that would leave the folder');
});

test('Codex: its window is recognised by its log, and the message goes with its own command', async () => {
  const id = '01a2a4b4-1512-75e2-8821-3cfd577b4ef5', now = new Date();
  const day = path.join(tmp, 'codex', String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0'));
  fs.mkdirSync(day, { recursive: true });
  const log = path.join(day, `rollout-${id}.jsonl`);
  const say = (text) => JSON.stringify({ type: 'response_item', timestamp: new Date().toISOString(), payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } }) + '\n';
  fs.writeFileSync(log, say('First'));
  program('lsof', 'printf "p77\\nccodex\\nf41\\n"');
  program('ps', 'echo "codex app-server"');
  program('codex', `echo "$1|$2|$3" >> '${ran}'; /bin/cat '${path.join(tmp, 'next')}' >> '${log}'`);
  fs.writeFileSync(path.join(tmp, 'next'), say('--resume me').replace(/"timestamp":"[^"]+"/, `"timestamp":"${new Date(Date.now() + 1000).toISOString()}"`));
  const evs = await send({ provider: 'codex', id, text: '--resume me' });
  assert.deepEqual(evs.map((e) => e.type), ['window', 'end']);
  assert.match(fs.readFileSync(ran, 'utf8'), new RegExp(`queue\\|--thread=${id}\\|--message=--resume me`));
  // if it fails or does not answer, it may be there already: it is not sent again
  program('codex', `echo "$1" >> '${ran}'; exit 1`);
  fs.rmSync(ran, { force: true });
  assert.equal(errorOf(await send({ provider: 'codex', id, text: 'Deploy' })), 'Its window did not take the message');
  assert.equal(errorOf(await send({ provider: 'codex', id, text: 'x'.repeat(3e6) })), 'Its window did not take the message', 'too long to be an argument');
  assert.equal(fs.readFileSync(ran, 'utf8'), 'queue\n');
  // an old Codex, without that command: as always
  program('codex', `if [ "$1" = queue ]; then echo "error: unexpected argument '--thread' found" >&2; exit 2; fi; echo "$1" >> '${ran}'; /bin/cat > /dev/null`);
  await send({ provider: 'codex', id, text: 'Deploy' });
  assert.equal(fs.readFileSync(ran, 'utf8'), 'queue\nexec\n');
  // nobody has it open, or it is not known
  program('lsof', 'exit 1');
  assert.equal(await live.openCodex(log), null);
  program('lsof', 'kill -9 $$');
  assert.equal(await live.openCodex(log), undefined);
  program('lsof', 'printf "p77\\nccodex\\nf41\\n"');
  program('ps', 'echo "codex exec --json resume"');
  assert.equal(await windows.wayTo('codex', id, 0), '', 'a `codex exec` is not a window');
});

test('the plugin is installed from a folder that stays, and knows where the messages are', async () => {
  fs.rmSync(ran, { force: true });
  await windows.installInbox();
  const root = path.join(tmp, 'home', 'claude-plugin');
  const js = fs.readFileSync(path.join(root, 'city-inbox', 'hooks', 'register.js'), 'utf8');
  assert.ok(js.includes(`const BOX = ${JSON.stringify(box)}`));
  assert.deepEqual(fs.readFileSync(ran, 'utf8').trim().split('\n'), [`plugin marketplace add ${root}`, 'plugin install city-inbox@rsc-city --scope user']);
});

const versions = (list) => {
  fs.mkdirSync(path.join(tmp, 'config', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'config', 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: list ? { 'city-inbox@rsc-city': list } : {} }));
};
const BROUGHT = JSON.parse(fs.readFileSync(new URL('../server/inbox/city-inbox/.claude-plugin/plugin.json', import.meta.url), 'utf8')).version;

test('the plugin you have is old only if the city brings a newer one', () => {
  const old = (list) => { versions(list); return windows.oldInbox(); };
  assert.equal(old(null), false, 'not installed: it is connected, not updated');
  assert.equal(old([{ scope: 'user', version: '1.0.0' }]), true);
  assert.equal(old([{ scope: 'user', version: BROUGHT }]), false);
  assert.equal(old([{ scope: 'user', version: '1.10.0' }]), false, 'numbers, not letters');
  assert.equal(old([{ scope: 'user', version: 'unknown' }]), false);
  assert.equal(old([{ scope: 'project', version: '1.0.0' }]), false, 'the city only touches the one for all your projects');
  assert.equal(old({ odd: true }), false);
});

test('updating the plugin: the folder that stays is refreshed and Claude Code is told; if it goes wrong, it is said', async () => {
  const root = path.join(tmp, 'home', 'claude-plugin'), js = path.join(root, 'city-inbox', 'hooks', 'register.js'), about = path.join(root, 'city-inbox', '.claude-plugin', 'plugin.json');
  const list = path.join(tmp, 'config', 'plugins', 'installed_plugins.json'), before = fs.readFileSync(path.join(bin, 'claude'), 'utf8');
  fs.mkdirSync(path.dirname(js), { recursive: true }); fs.mkdirSync(path.dirname(about), { recursive: true });
  fs.writeFileSync(js, 'old'); fs.writeFileSync(about, '{"version":"1.0.0"}');
  versions([{ scope: 'user', version: '1.0.0' }]);
  try {
    fs.rmSync(ran, { force: true });
    await assert.rejects(windows.updateInbox(), /still has the old one/, 'it says it went well, but nothing changed');
    program('claude', 'echo "no network" >&2; exit 1');
    await assert.rejects(windows.updateInbox(), /no network/);
    assert.equal(windows.oldInbox(), true, 'the button is still there');
    fs.rmSync(ran, { force: true });
    program('claude', `echo "$@" >> '${ran}'; echo '${JSON.stringify({ plugins: { 'city-inbox@rsc-city': [{ scope: 'user', version: BROUGHT }] } })}' > '${list}'`);
    await windows.updateInbox();
    assert.equal(fs.readFileSync(ran, 'utf8'), 'plugin update city-inbox@rsc-city --scope user\n');
    assert.ok(fs.readFileSync(js, 'utf8').includes(`const BOX = ${JSON.stringify(box)}`));
    assert.equal(JSON.parse(fs.readFileSync(about, 'utf8')).version, BROUGHT);
    assert.equal(windows.oldInbox(), false);
  } finally { fs.writeFileSync(path.join(bin, 'claude'), before, { mode: 0o755 }); versions(null); }
});

test('a long log: only its end is read, and the conversation is the same', async () => {
  const { history } = await import('../server/history.mjs');
  const id = 'session-long', many = Array.from({ length: 60 }, (_, i) => line(i % 2 ? 'assistant' : 'user', `message ${i}`)).join('');
  fs.writeFileSync(claudeLog(id), line('user', [{ type: 'tool_result', content: 'x'.repeat(5 * 1024 * 1024) }]) + many);
  const { messages } = await history('claude', id);
  assert.deepEqual([messages.length, messages[0].text, messages.at(-1).text], [40, 'message 20', 'message 59']);
});
