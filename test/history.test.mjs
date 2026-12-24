// The chat says the same as the window: every message, and each step with what it ran, answered and changed.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-city-history-'));
Object.assign(process.env, { RSC_CITY_CLAUDE_DIR: path.join(tmp, 'claude'), RSC_CITY_CODEX_DIR: path.join(tmp, 'codex'), RSC_CITY_ANTIGRAVITY_DIR: path.join(tmp, 'gemini'), RSC_CITY_HOME: path.join(tmp, 'home') });
fs.mkdirSync(path.join(tmp, 'claude', 'p'), { recursive: true });
fs.mkdirSync(path.join(tmp, 'codex'));
const { history, detail } = await import('../server/history.mjs');
const { join, stepHtml } = await import('../src/chatlog.js');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let n = 0;
const ts = () => new Date(1_800_000_000_000 + n++ * 1000).toISOString();
const save = (provider, id, rows) => fs.writeFileSync(provider === 'claude' ? path.join(tmp, 'claude', 'p', id + '.jsonl') : path.join(tmp, 'codex', `rollout-${id}.jsonl`), rows.map((r) => (typeof r === 'string' ? r : JSON.stringify({ timestamp: ts(), ...r })) + '\n').join(''));
const you = (content, more) => ({ type: 'user', message: { role: 'user', content }, ...more });
const it = (...content) => ({ type: 'assistant', uuid: `u${n}`, message: { role: 'assistant', content } });
const says = (text) => it({ type: 'text', text });
const uses = (id, name, input) => it({ type: 'tool_use', id, name, input });
const back = (id, content, toolUseResult, is_error) => you([{ type: 'tool_result', tool_use_id: id, content, is_error }], { toolUseResult });
const open = async (provider, id, step) => { const { messages } = await history(provider, id); const s = messages.flatMap((m) => m.steps || []).find((x) => x.id === step); return { s, d: await detail(provider, id, { step, at: s.at }) }; };
const PNG = 'iVBORw0KGgo=';

test('Claude Code: a command with its answer, a change with its lines, and what failed', async () => {
  save('claude', 'c1', [
    you('fix it'),
    uses('t1', 'Bash', { command: 'npm test\nls', description: 'Run the tests' }), back('t1', 'cut…', { stdout: '\u001b[32mok\u001b[0m 3', stderr: 'careful' }),
    uses('t2', 'Edit', { file_path: '/p/a.js', old_string: 'a', new_string: 'b' }),
    back('t2', 'The file has been updated', { filePath: '/p/a.js', structuredPatch: [{ oldStart: 7, newStart: 7, lines: [' x', '-a', '+b', '+c'] }] }),
    uses('t3', 'Write', { file_path: '/p/n.js', content: 'one\ntwo\n' }), back('t3', 'ok', { type: 'create', filePath: '/p/n.js', content: 'one\ntwo\n', structuredPatch: [] }),
    uses('t4', 'Read', { file_path: '/p/no' }), back('t4', '<tool_use_error>no such file</tool_use_error>', 'Error', true),
    uses('t5', 'Bash', { command: 'sleep 9' }),
  ]);
  const { messages } = await history('claude', 'c1');
  assert.deepEqual(messages.map((m) => [m.role, m.count]), [['user', undefined], ['tool', 5]]);
  assert.deepEqual(messages[1].steps.map(({ text, state, plus, minus }) => [text, state, plus, minus]), [
    ['Run the tests', 'ok', undefined, undefined], ['Editing a.js', 'ok', 2, 1], ['Writing n.js', 'ok', 2, 0], ['Reading no', 'error', undefined, undefined], ['Terminal: sleep 9', undefined, undefined, undefined]]);
  const run = (await open('claude', 'c1', 't1')).d;
  assert.deepEqual([run.asked, run.output], [[{ kind: 'command', text: 'npm test\nls' }], [{ text: 'ok 3\ncareful' }]]);
  assert.deepEqual((await open('claude', 'c1', 't2')).d.files, [{ path: '/p/a.js', hunks: [{ old: 7, new: 7, lines: [' x', '-a', '+b', '+c'] }] }]);
  assert.deepEqual((await open('claude', 'c1', 't3')).d.files[0].hunks[0].lines, ['+one', '+two']);
  const bad = (await open('claude', 'c1', 't4')).d;
  assert.deepEqual([bad.error, bad.output], [true, [{ text: 'no such file' }]]);
  assert.equal((await open('claude', 'c1', 't5')).d.done, false, 'it is still at it');
  assert.equal((await detail('claude', 'c1', { step: 't1' })).done, true, 'a step that has just arrived is found without its place');
  assert.equal(await detail('claude', 'c1', { step: 'no' }), null);
  assert.equal(await detail('claude', 'c1', { at: 5 }), null, 'halfway through a line');
});

test('what you write while it works, your pictures, its thoughts and the summaries also show; what other agents and the system say does not', async () => {
  const queued = (prompt, more) => ({ type: 'attachment', attachment: { type: 'queued_command', prompt, commandMode: 'prompt', origin: { kind: 'human' }, ...more } });
  save('claude', 'c2', [
    you([{ type: 'text', text: 'look' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: PNG } }]),
    it({ type: 'thinking', thinking: 'hmm' }, { type: 'text', text: 'first' }, { type: 'tool_use', id: 'x', name: 'Glob', input: { pattern: '*' } }),
    queued([{ type: 'text', text: 'and this too' }]), queued('from another agent', { origin: { kind: 'peer' } }), queued('<task-notification>x', { commandMode: 'task-notification' }),
    { type: 'system', subtype: 'compact_boundary' }, you('This session is being continued…', { isCompactSummary: true }), says('done'),
    '{"half": ',
  ]);
  const { messages } = await history('claude', 'c2');
  assert.deepEqual(messages.map((m) => m.role + ' ' + m.text), ['user look', 'tool Thought about it', 'assistant first', 'tool Looking for files *', 'user and this too', 'cut Here the conversation was summarised to make room', 'assistant done']);
  assert.equal(messages[0].pics, 1);
  assert.deepEqual(await detail('claude', 'c2', { at: messages[0].at }), { pics: [`data:image/png;base64,${PNG}`] });
  assert.deepEqual((await detail('claude', 'c2', { step: messages[1].steps[0].id, at: messages[1].at })).output, [{ text: 'hmm' }]);
});

test('Codex: the order inside its program, what it answered and the files it changed', async () => {
  const item = (payload) => ({ type: 'response_item', payload }), call = (id, input) => item({ type: 'custom_tool_call', call_id: id, name: 'exec', input });
  const answer = (id, head, text) => item({ type: 'custom_tool_call_output', call_id: id, output: [{ type: 'input_text', text: `${head}\nWall time 0.1 seconds\nOutput:\n` }, { type: 'input_text', text }] });
  save('codex', 'x1', [
    item({ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'go' }] }),
    call('a', 'text(await tools.exec_command({cmd:"ls \\"my dir\\""}))'), answer('a', 'Script completed', '{"exit_code":0,"output":"one\\ntwo\\n"}'),
    call('b', 'text(await tools.exec_command({cmd:"false"}))'), answer('b', 'Script completed', '{"exit_code":1,"output":""}'),
    call('c', 'await tools.apply_patch("*** Update File: a.js")'),
    { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'FileChange', changes: { '/p/a.js': { type: 'update', unified_diff: '@@ -3,2 +3,2 @@\n x\n-a\n+b\n' }, '/p/b.js': { type: 'add', content: 'n\n' } } } } }, answer('c', 'Script completed', 'done'),
  ]);
  const { messages } = await history('codex', 'x1');
  assert.deepEqual(messages[1].steps.map((s) => [s.state, s.plus, s.minus]), [['ok', undefined, undefined], ['error', undefined, undefined], ['ok', 2, 1]]);
  const a = (await open('codex', 'x1', 'a')).d;
  assert.deepEqual([a.asked, a.output], [[{ kind: 'command', text: 'ls "my dir"' }], [{ text: 'one\ntwo' }]]);
  assert.deepEqual((await open('codex', 'x1', 'c')).d.files, [{ path: '/p/a.js', hunks: [{ old: 3, new: 3, lines: [' x', '-a', '+b'] }] }, { path: '/p/b.js', hunks: [{ old: 1, new: 1, lines: ['+n'] }] }]);
});

test('the whole conversation, page by page: in order, nothing missing and nothing twice', async () => {
  const rows = [], filler = 'é'.repeat(120_000);
  for (let i = 0; i < 130; i++) rows.push(you(`q${i}`), uses(`s${i}`, 'Bash', { command: `c${i}` }), back(`s${i}`, filler), uses(`r${i}`, 'Bash', { command: 'x' }), back(`r${i}`, 'ok'), says(`a${i}`));
  save('claude', 'long', rows);
  let p = await history('claude', 'long'), all = p.messages, pages = 1;
  assert.ok(p.more && all.at(-1).text === 'a129');
  while (p.more) { p = await history('claude', 'long', { before: p.from }); all = p.messages.concat(all); pages++; }
  assert.ok(pages > 3, `${pages} pages`);
  assert.deepEqual(all.map((m) => m.text), Array.from({ length: 130 }, (_, i) => [`q${i}`, 'Terminal: x', `a${i}`]).flat());
  assert.ok(all.filter((m) => m.role === 'tool').every((m) => m.count === 2), 'no group comes cut in two');
});

test('what arrives joins what you had already loaded; with a hole in between, it starts again', () => {
  const page = (from, to, ...at) => ({ of: 'a', from, to, more: true, messages: at.map((x) => ({ at: x })) });
  const old = { ...page(0, 100, 0, 20, 40, 60, 80), more: false }, at = (p) => p.messages.map((m) => m.at);
  const next = join(old, page(60, 130, 60, 80, 110));
  assert.deepEqual([at(next), next.from, next.more, next.to], [[0, 20, 40, 60, 80, 110], 0, false, 130]);
  assert.deepEqual(at(join(old, page(120, 300, 120, 200))), [120, 200], 'too much came at once');
  assert.deepEqual(at(join(old, { ...page(0, 50, 0), of: 'b' })), [0], 'another session');
  assert.deepEqual(at(join(old, page(0, 50, 0))), [0], 'its log was written again');
});

test('nothing an agent runs or prints becomes part of the page', () => {
  const evil = '<img src=x onerror=alert(1)>"\'';
  const html = stepHtml({ asked: [{ kind: 'command', text: evil }], files: [{ path: evil, hunks: [{ old: 1, new: 1, lines: ['+' + evil] }] }], output: [{ text: evil }, { image: `data:image/png;base64,x" onerror="alert(1)` }], done: true });
  assert.doesNotMatch(html, /<img src=x|" onerror="/);
  assert.equal(html.match(/&lt;img src=x/g).length, 4);
});

test('a picture that is not a picture does not get through', async () => {
  save('claude', 'c3', [uses('p', 'Read', { file_path: 'a.svg' }), back('p', [{ type: 'image', source: { type: 'base64', media_type: 'image/svg+xml', data: 'PHN2Zz4=' } }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: '"><b>' } }, { type: 'text', text: 'x'.repeat(100_010) }])]);
  const { output } = (await open('claude', 'c3', 'p')).d;
  assert.deepEqual([output.length, output[0].text.length, output[0].cut], [1, 100_000, 10]);
});

test('an answer full of notes left open does not stop the server, and the ones that close are removed', async () => {
  save('claude', 'c4', [uses('n', 'Bash', { command: 'x' }), back('n', '<system-reminder>'.repeat(60_000)), uses('m', 'Bash', { command: 'x' }), back('m', 'a<system-reminder>secret</system-reminder>b')]);
  const t = Date.now();
  await open('claude', 'c4', 'n');
  assert.ok(Date.now() - t < 1500, `${Date.now() - t} ms`);
  assert.deepEqual((await open('claude', 'c4', 'm')).d.output, [{ text: 'ab' }]);
});

test('Codex: how it ended is known although its answer is very long, or plain text', async () => {
  const item = (payload) => ({ type: 'response_item', payload }), call = (id) => item({ type: 'function_call', call_id: id, name: 'shell', arguments: '{"command":["ls","-l"]}' });
  save('codex', 'x2', [call('a'), item({ type: 'function_call_output', call_id: 'a', output: JSON.stringify({ output: 'y'.repeat(120_000), exit_code: 1 }) }),
    call('b'), item({ type: 'function_call_output', call_id: 'b', output: 'Process exited with code 2\nno' }), call('c'), item({ type: 'function_call_output', call_id: 'c', output: 'Process exited with code 0\nyes' })]);
  const { messages } = await history('codex', 'x2');
  assert.deepEqual(messages[0].steps.map((s) => s.state), ['error', 'error', 'ok']);
  const { output } = (await open('codex', 'x2', 'a')).d;
  assert.deepEqual([output[0].text.slice(0, 2), output[0].cut], ['yy', 20_000]);
});

test('lines of a shape nobody expects: the step opens with what there is', async () => {
  save('claude', 'c5', [uses('o', 'Edit', { file_path: 'a', old_string: 'x', new_string: 'y' }), back('o', 'ok', { filePath: 'a', structuredPatch: [null, 3, { lines: 'no' }] }), uses('q', 'Edit', null), back('q', [null, 3])]);
  for (const id of ['o', 'q']) assert.ok((await open('claude', 'c5', id)).d.done, id);
});

test('a page that ends between a step and its answer knows how it ended', async () => {
  const rows = [];
  for (let i = 0; i < 60; i++) rows.push(you(`q${i}`), uses(`k${i}`, 'Bash', { command: 'x' }), { type: 'attachment', attachment: { type: 'queued_command', prompt: `w${i}`, commandMode: 'prompt' } }, back(`k${i}`, 'no', 'Error', true), says(`a${i}`));
  save('claude', 'c6', rows);
  let p = await history('claude', 'c6', { limit: 10 }), all = p.messages;
  while (p.more) { p = await history('claude', 'c6', { limit: 10, before: p.from }); all = p.messages.concat(all); }
  const steps = all.flatMap((m) => m.steps || []);
  assert.deepEqual([steps.length, steps.filter((s) => s.state === 'error').length], [60, 60]);
});
