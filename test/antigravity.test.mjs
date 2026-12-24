// Antigravity: who its agents are, what their logs say, and how you write to them. With made-up folders and a fake `agy`.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-city-agy-test-'));
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const project = fs.mkdtempSync(path.join(root, '.test-project-')); // the city ignores the temporary folder
fs.mkdirSync(path.join(project, '.git'));
const gemini = path.join(tmp, 'gemini'), bin = path.join(tmp, 'path');
fs.mkdirSync(bin);
Object.assign(process.env, { RSC_CITY_CLAUDE_DIR: path.join(tmp, 'claude'), RSC_CITY_CODEX_DIR: path.join(tmp, 'codex'), RSC_CITY_ANTIGRAVITY_DIR: gemini, RSC_CITY_HOME: path.join(tmp, 'home') });
const realPath = process.env.PATH;
const { agyState, collect } = await import('../server/collect.mjs');
const { history, detail } = await import('../server/history.mjs');
const { findAgy, missingAgy, requestOf, foldersOf, logOf, summaryOf } = await import('../server/antigravity.mjs');
const { send, remove } = await import('../server/agents.mjs');
after(() => { for (const d of [tmp, project]) fs.rmSync(d, { recursive: true, force: true }); });

let n = 0;
const line = (type, more = {}) => ({ step_index: n++, source: type === 'USER_INPUT' ? 'USER_EXPLICIT' : 'MODEL', type, status: 'DONE', created_at: new Date(Date.now() - 60_000 + n * 1000).toISOString(), ...more });
const you = (t) => line('USER_INPUT', { content: `<USER_REQUEST>\n${t}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\nthe time\n</ADDITIONAL_METADATA>` });
const model = (content, ...calls) => line('PLANNER_RESPONSE', { model: 'gemini-x', content, ...(calls.length ? { tool_calls: calls.map(([name, args]) => ({ name, args: Object.fromEntries(Object.entries(args).map(([k, v]) => [k, JSON.stringify(v)])) })) } : {}) });
const answer = (type, content, more) => line(type, { content, ...more });
const logs = (house, id) => path.join(gemini, house, 'brain', id, '.system_generated', 'logs');
function save(house, id, rows, full = rows) {
  fs.mkdirSync(logs(house, id), { recursive: true });
  for (const [f, r] of [['transcript.jsonl', rows], ['transcript_full.jsonl', full]]) if (r) fs.writeFileSync(path.join(logs(house, id), f), r.map((x) => JSON.stringify(x) + '\n').join(''));
}
const state = (...rows) => { const { status, activity } = agyState(rows); return `${status} · ${activity}`; };

test('what each one is doing', () => {
  const run = ['run_command', { CommandLine: 'npm test', toolSummary: 'Run the tests' }], see = ['view_file', { AbsolutePath: '/p/a.js' }];
  assert.equal(state(you('hi')), 'working · Reading your message');
  assert.equal(state(you('hi'), model('', see, run)), 'working · Reading a.js');
  assert.equal(state(you('hi'), model('', see, run), answer('VIEW_FILE', 'x')), 'working · Run the tests');
  assert.equal(state(you('hi'), model('', run), answer('RUN_COMMAND', '', { status: 'WAITING' })), 'help · Needs your permission: Run the tests');
  const call = model('', run), w = answer('RUN_COMMAND', '', { status: 'WAITING' });
  assert.equal(state(you('hi'), call, w, { ...w, status: 'DONE' }), 'working · Checking the result', 'you said yes: of the same step, the last line counts');
  const ask = ['ask_question', { Question: 'Red or blue?' }], q = [you('hi'), model('', ask)];
  assert.deepEqual([agyState(q).activity, agyState(q).said], ['Is asking you a question', 'Red or blue?']);
  assert.equal(state(...q, answer('ASK_QUESTION', '', { status: 'WAITING' })), 'help · Is asking you a question');
  assert.equal(state(...q, answer('ASK_QUESTION', 'Red')), 'working · Checking the result', 'you have answered it');
  assert.equal(state(you('hi'), model('', run), answer('RUN_COMMAND', '', { status: 'RUNNING' })), 'working · Run the tests');
  assert.equal(state(you('hi'), model('', run), answer('RUN_COMMAND', 'ok')), 'working · Checking the result');
  assert.equal(state(you('hi'), model('', run), answer('RUN_COMMAND', '', { status: 'CANCELED' })), 'idle · Interrupted');
  assert.equal(state(you('hi'), model('All done.')), 'done · Finished: All done.');
  assert.equal(state(you('hi'), model('Created [two.txt](file:///a/two.txt) and [a b](https://x.y).')), 'done · Finished: Created two.txt and a b.', 'links, only their text');
  assert.equal(state(you('hi'), model('All done.'), line('CHECKPOINT', { source: 'SYSTEM' })), 'done · Finished: All done.', 'the notes of the program say nothing');
  assert.equal(state(you('hi'), model('Which one do you want?')), 'help · Asked you a question: Which one do you want?');
  assert.equal(agyState([you('hi'), line('ERROR_MESSAGE', { content: 'no quota' })], 1000).status, 'working', 'it tries again by itself');
  assert.equal(agyState([you('hi'), line('ERROR_MESSAGE', { content: 'no quota' })], 120_000).status, 'help');
  const at = (s) => new Date(1.8e12 + s * 1000).toISOString(), err = (s) => line('ERROR_MESSAGE', { created_at: at(s) });
  assert.equal(agyState([you('hi'), err(0), err(70)], 100).status, 'help', 'it has been failing for a while: one more try does not count as moving on');
  const [ms, r1, end] = [model('', run), answer('RUN_COMMAND', '', { status: 'RUNNING' }), model('All done.')], next = model('', see);
  assert.equal(state(you('hi'), ms, r1, end, { ...r1, status: 'DONE' }), 'done · Finished: All done.', 'what an old step says late changes nothing');
  assert.equal(state(you('hi'), ms, r1, next, { ...r1, status: 'DONE' }), 'working · Reading a.js');
  const two = model('', see, run), [a1, b1] = [answer('VIEW_FILE', '', { status: 'RUNNING' }), answer('RUN_COMMAND', '', { status: 'WAITING' })];
  assert.equal(state(you('hi'), two, a1, b1, a1), 'help · Needs your permission: Run the tests');
  assert.equal(state({ odd: 1 }, {}), 'idle · Waiting for instructions');
});

test('the conversation, with every step and its answer in order', async () => {
  const id = 'aaaaaaaa-chat';
  const rows = [
    you('fix it'),
    { ...model('On it.', ['run_command', { CommandLine: 'npm test', Cwd: project }], ['view_file', { AbsolutePath: '/p/a.js' }], ['replace_file_content', { TargetFile: '/p/a.js', TargetContent: 'a', ReplacementContent: 'b\nc', StartLine: 4 }]), thinking: 'hmm' },
    answer('RUN_COMMAND', '3 pass'), answer('VIEW_FILE', '', { status: 'ERROR', error: 'no such file' }), answer('CODE_ACTION', 'changed'),
    line('SYSTEM_MESSAGE', { source: 'SYSTEM', content: 'note' }),
    model('', ['write_to_file', { TargetFile: '/p/n.js', CodeContent: 'one\ntwo\n' }]), model('Done.'),
  ];
  const base = rows[1].step_index;
  save('antigravity', id, rows.map((r) => ({ ...r, content: String(r.content || '').slice(0, 3) })), rows);
  const { messages, meta } = await history('antigravity', id);
  assert.deepEqual(messages.map((m) => `${m.role} ${m.text}`), ['user fix it', 'tool Thought about it', 'assistant On it.', 'tool Writing n.js', 'assistant Done.']);
  assert.equal(meta.model, 'gemini-x');
  const steps = messages[3].steps;
  assert.deepEqual(steps.map((s) => [s.text, s.state, s.plus, s.minus]), [['Terminal: npm test', 'ok', undefined, undefined], ['Reading a.js', 'error', undefined, undefined], ['Editing a.js', 'ok', 2, 1], ['Writing n.js', undefined, 2, 0]]);
  const see = (k) => detail('antigravity', id, { step: `${base}.${k}`, at: steps[0].at });
  const [run, view, edit, thought] = [await see(0), await see(1), await see(2), await see('t')];
  assert.deepEqual([run.asked, run.output, run.done], [[{ kind: 'command', text: 'npm test' }], [{ text: '3 pass' }], true]);
  assert.deepEqual([view.error, view.output], [true, [{ text: 'no such file' }]]);
  assert.deepEqual(edit.files, [{ path: '/p/a.js', hunks: [{ old: 4, new: 4, lines: ['-a', '+b', '+c'] }] }]);
  assert.deepEqual(thought.output, [{ text: 'hmm' }]);
  assert.equal(await see(7), null);
});

test('by pages, the steps still know how they ended', async () => {
  const id = 'aaaaaaab-long', rows = [];
  for (let i = 0; i < 90; i++) rows.push(...(i % 3 ? [] : [you(`q${i}`)]), { ...model(`t${i}`, ['run_command', { CommandLine: `echo ${i}` }], ['run_command', { CommandLine: `false ${i}` }]), thinking: `hmm ${i}` }, answer('RUN_COMMAND', `${i}`), answer('RUN_COMMAND', '', { status: 'ERROR', error: 'x' }), model(`a${i}`));
  save('antigravity', id, rows);
  let page = await history('antigravity', id), all = page.messages;
  while (page.more) { page = await history('antigravity', id, { before: page.from }); all = [...page.messages, ...all]; }
  assert.deepEqual(all.filter((m) => m.role === 'user').map((m) => m.text), Array.from({ length: 30 }, (_, i) => `q${i * 3}`));
  const steps = all.flatMap((m) => m.steps || []);
  assert.equal(new Set(steps.map((s) => s.id)).size, 270, 'none is lost between two pages, nor told twice'); assert.equal(steps.length, 270);
  assert.ok(steps.every((s) => s.state === (s.text.includes('false') ? 'error' : 'ok')));
});

test('a step that is told twice, and an edit that failed', async () => {
  const id = 'aaaaaaac-twice', first = { ...answer('RUN_COMMAND', '', { status: 'RUNNING' }) }, calls = model('', ['run_command', { CommandLine: 'one' }], ['run_command', { CommandLine: 'two' }], ['replace_file_content', { TargetFile: '/p/a', TargetContent: 'a', ReplacementContent: 'b' }]);
  save('antigravity', id, [you('go'), calls, first, { ...first, status: 'ERROR', error: 'one failed' }, answer('RUN_COMMAND', 'two ok'), answer('CODE_ACTION', '', { status: 'ERROR', error: 'not found' })]);
  const steps = (await history('antigravity', id)).messages[1].steps;
  assert.deepEqual(steps.map((s) => [s.state, s.plus]), [['error', undefined], ['ok', undefined], ['error', undefined]]);
  const out = await Promise.all(steps.map(async (s) => (await detail('antigravity', id, { step: s.id, at: s.at })).output[0].text));
  assert.deepEqual(out, ['one failed', 'two ok', 'not found']);
  const c = model('', ...['one', 'two', 'three'].map((x) => ['run_command', { CommandLine: x }])), [r1, r2] = [answer('RUN_COMMAND', '…', { status: 'RUNNING' }), answer('RUN_COMMAND', 'two out')];
  save('antigravity', id, [you('go'), c, r1, r2, { ...r1, status: 'DONE', content: 'one out' }, answer('RUN_COMMAND', 'three out')]);
  assert.equal((await detail('antigravity', id, { step: `${c.step_index}.2` })).output[0].text, 'three out');
  const lone = model('', ['run_command', { CommandLine: 'x' }]), r = answer('RUN_COMMAND', 'so far', { status: 'RUNNING' });
  save('antigravity', id, [you('go'), lone, r, model('Meanwhile…'), { ...r, status: 'ERROR', content: '', error: 'it broke' }]);
  const late = await detail('antigravity', id, { step: `${lone.step_index}.0` }); assert.deepEqual([late.error, late.output[0].text], [true, 'it broke']);
});

test('small things: your message without its notes, folders with spaces, and names that are not ids', () => {
  assert.equal(requestOf('plain'), 'plain'); assert.equal(requestOf('<ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>'), '');
  assert.deepEqual(foldersOf(JSON.stringify([pathToFileURL('/tmp/my dir/').href, 'https://x.y'])), ['/tmp/my dir']);
  assert.deepEqual(foldersOf(JSON.stringify(["file:///a/it's%20x,%20y;z"])), ["/a/it's x, y;z"]);
  assert.deepEqual(foldersOf('file:///a/b file:///c'), ['/a/b', '/c']); assert.deepEqual(foldersOf('[{"uri":"file:///a/b"}]'), ['/a/b']);
  assert.deepEqual(foldersOf(''), []); assert.equal(logOf('../../etc'), null); assert.equal(logOf(''), null);
});

const sqlite = await import('node:sqlite').catch(() => null);
const cli = spawnSync('sqlite3', ['-version'], { env: { PATH: realPath } }).status === 0;
test('the city: its folder and its title come from the database, and a subagent is not one more person', { skip: !sqlite && !cli && 'nothing here can write a database' }, async () => {
  const file = path.join(gemini, 'antigravity', 'conversation_summaries.db'), uris = JSON.stringify([pathToFileURL(project).href]);
  const [a, sub, stopped] = ['bbbbbbbb-boss', 'bbbbbbbb-sub1', 'bbbbbbbb-stop'], when = '2020-01-01 10:00:00.123+00:00', later = '2099-01-01 10:00:00+00:00';
  save('antigravity', a, [you('build it'), model('Done.')]); save('antigravity', sub, [you('part'), model('', ['view_file', { AbsolutePath: '/p/z.js' }])]);
  save('antigravity', stopped, [you('go'), model('', ['view_file', { AbsolutePath: '/p/z.js' }])]);
  const old = new Date(Date.now() - 20_000); fs.utimesSync(path.join(logs('antigravity', stopped), 'transcript.jsonl'), old, old);
  const row = (id, title, status, busy, parent, at) => `insert into conversation_summaries values('${id}','${title}','${uris}','CASCADE_RUN_STATUS_${status}',${busy},0,'${parent}','${at}');`;
  const part = 'bbbbbbbb-sub2', lead = 'bbbbbbbb-lead', shut = 'bbbbbbbb-shut';
  save('antigravity', lead, [you('lead'), model('', ['invoke_subagent', { toolSummary: 'part' }])]); save('antigravity', part, [you('part'), model('', ['run_command', { CommandLine: 'rm x' }]), answer('RUN_COMMAND', '', { status: 'WAITING' })]);
  save('antigravity', shut, [you('x'), model('Done.')]); if (process.getuid?.()) fs.chmodSync(path.join(logs('antigravity', shut), 'transcript.jsonl'), 0);
  const sql = `pragma journal_mode=wal; create table conversation_summaries(conversation_id text, title text, workspace_uris text, status text, not_fully_idle numeric, killed numeric, parent_conversation_id text, last_modified_time datetime);
    ${row(a, 'The house', 'IDLE', 0, '', when)}${row(sub, 'x', 'RUNNING', 1, a, when)}${row(stopped, 'Stopped one', 'IDLE', 0, '', later)}${row(lead, 'Lead', 'RUNNING', 1, '', when)}${row(part, 'x', 'RUNNING', 1, lead, when)}`;
  if (sqlite) { const db = new (sqlite.DatabaseSync || sqlite.Database)(file); db.exec(sql); db.close(); } else spawnSync('sqlite3', [file], { input: sql, env: { PATH: realPath } });
  const { projects } = await collect(), by = Object.fromEntries(projects.flatMap((p) => p.agents).map((x) => [x.id, x]));
  assert.deepEqual([by[lead].status, by[lead].activity], ['help', 'Needs your permission'], 'its subagent waits for you');
  assert.deepEqual(Object.keys(by).sort(), ['aaaaaaaa-chat', a, stopped, lead].sort(), 'the first one is known by where it ran its command');
  assert.deepEqual([by[a].provider, by[a].title, by[a].status, by[a].subagents.length, by[a].activity], ['antigravity', 'The house', 'working', 1, 'Its subagent: Reading z.js']);
  assert.equal(by[stopped].status, 'idle', 'its database says it stopped');
  assert.equal((await summaryOf(path.join(gemini, 'antigravity'), 'nobody')), null);
  assert.deepEqual(fs.readdirSync(path.join(gemini, 'antigravity')).sort(), ['brain', 'conversation_summaries.db'], 'nothing is left in its folder');
  assert.equal(await remove('antigravity', a), null); assert.ok(fs.existsSync(path.join(logs('antigravity', a), 'transcript.jsonl')), 'its log is not touched');
  assert.ok(!(await collect()).projects.some((x) => x.agents.some((y) => y.id === a)));
});

// ---------- writing to it ----------
const talk = (o) => new Promise((ok) => { const evs = []; send({ provider: 'antigravity', cwd: project, text: 'hello', mode: 'auto', ...o }, (e) => evs.push(e), () => ok(evs)); });
const fake = (js) => { const f = path.join(gemini, 'bin', 'agy'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `#!${process.execPath}\nlet t = ''; process.stdin.on('data', (c) => { t += c; }).on('end', () => { const a = process.argv.slice(2), put = (event, d) => console.log(JSON.stringify({ event, [event]: d }));\n${js}\n});`, { mode: 0o755 }); };
const posix = { skip: process.platform === 'win32' && 'the fake one is a script' };

test('without its program the city says so, and finds it as soon as it is there', posix, async () => {
  process.env.PATH = bin;
  assert.equal(findAgy(), '');
  assert.match(missingAgy().command, /antigravity\.google\/cli\/install/);
  const evs = await talk({ fresh: true });
  assert.deepEqual(evs.map((e) => e.type), ['error', 'end']); assert.match(evs[0].text, /not installed/);
  fake(`put('init', { conversation_id: 'cccccccc-new1', cwd: process.cwd(), permission_mode: 'auto' });
    put('step_update', { conversation_id: 'cccccccc-new1', step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Hel' });
    put('step_update', { conversation_id: 'cccccccc-new1', step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: 'lo' });
    for (const state of ['ACTIVE', 'DONE']) put('step_update', { conversation_id: 'cccccccc-new1', step_index: 2, state, step_type: 'tool', tool_name: 'run_command', tool_info: { name: 'run_command', parameters: { CommandLine: 'ls' } } });
    put('step_update', { conversation_id: 'cccccccc-new1', step_index: 3, state: 'DONE', step_type: 'agent_response', text_delta: JSON.stringify([a, JSON.parse(t)]) });
    put('result', { conversation_id: 'cccccccc-new1', status: 'SUCCESS', response: 'x' });`);
  assert.equal(missingAgy(), null, 'also outside the PATH, where the app leaves it');
});

test('a new one, one that goes on, and what goes wrong', posix, async () => {
  const evs = await talk({ fresh: true, model: 'gemini-x', text: '/not a command' });
  assert.deepEqual(evs.map((e) => e.type), ['start', 'init', 'text', 'tool', 'text', 'done', 'end']);
  assert.deepEqual([evs[1].sessionId, evs[2].text, evs[3].text], ['cccccccc-new1', 'Hello', 'Terminal: ls']);
  const [args, sent] = JSON.parse(evs[4].text);
  assert.deepEqual(sent, { event: 'user', message: { content: '/not a command' } });
  assert.ok(!args.includes('--conversation') && args.join(' ').includes('--model gemini-x --mode auto'));
  assert.ok(!evs[0].cmd.includes('/not a command'), 'your message does not travel in the command');
  const on = JSON.parse((await talk({ id: 'cccccccc-new1', mode: 'bypass' }))[4].text)[0].join(' ');
  assert.ok(on.includes('--conversation cccccccc-new1') && on.includes('--dangerously-skip-permissions'));
  fake(`console.error('warning: conversation "cccccccc-gone" not found'); setTimeout(() => put('init', { conversation_id: 'dddddddd-other' }), 3000);`);
  const gone = await talk({ id: 'cccccccc-gone' });
  assert.deepEqual(gone.map((e) => e.type), ['start', 'error', 'end'], 'it does not go on with one that knows nothing'); assert.match(gone[1].text, /cannot find/);
  fake(`put('init', { conversation_id: 'cccccccc-new1' }); console.error('warning: conversation "other" not found'); put('step_update', { conversation_id: 'a-subagent', step_index: 1, step_type: 'agent_response', state: 'DONE', text_delta: 'ok' }); put('result', { conversation_id: 'cccccccc-new1', status: 'SUCCESS' });`);
  assert.deepEqual((await talk({ id: 'cccccccc-new1' })).map((e) => e.type), ['start', 'init', 'text', 'done', 'end'], 'its subagents have other names, and that is fine');
  for (const code of [0, 1]) { // it says who it is before the warning, and it does not listen
    fake(`process.on('SIGINT', () => {}); put('init', { conversation_id: 'dddddddd-other' }); console.error('warning: conversation "cccccccc-gone" not found'); put('result', { conversation_id: 'dddddddd-other', status: 'SUCCESS' }); process.exitCode = ${code};`);
    const evs2 = await talk({ id: 'cccccccc-gone' });
    assert.deepEqual(evs2.map((e) => e.type), ['start', 'error', 'end']); assert.deepEqual([evs2[2].code, evs2[2].sessionId], [1, null]);
  }
  fake(`put('init', { conversation_id: 'cccccccc-new1' }); put('result', { conversation_id: 'cccccccc-new1', status: 'ERROR', error: 'cannot find src/login.ts' });`);
  const bad = await talk({ fresh: true }); assert.deepEqual([bad[2].text, bad.at(-1).code], ['cannot find src/login.ts', 1], 'its own reason, and a card would go back');
  fake(`console.error('interrupted'); put('result', { conversation_id: '', status: 'CANCELED' }); process.exitCode = 1;`);
  assert.deepEqual((await talk({ fresh: true })).map((e) => e.type), ['start', 'end'], 'you stopped it');
  fake(`put('init', { conversation_id: 'cccccccc-new1' }); console.error('error: interrupted'); put('result', { conversation_id: 'cccccccc-new1', status: 'ERROR', error: 'interrupted' }); process.exitCode = 1;`);
  assert.deepEqual((await talk({ fresh: true })).map((e) => e.type), ['start', 'init', 'end'], 'agy 1.6 says it this way');
  fake(`console.error('Error: authentication required.'); put('result', { conversation_id: '', status: 'ERROR', error: 'authentication failed or timed out' }); process.exitCode = 1;`);
  const out = await talk({ fresh: true });
  assert.deepEqual(out.map((e) => e.type), ['start', 'error', 'end']); assert.ok(out[1].text.includes('not signed in') && out[1].text.endsWith(path.join(gemini, 'bin', 'agy')), 'with the place where it is, because the terminal does not find it');
});
