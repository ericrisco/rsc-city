// What the server understands from the logs, and what earlier versions left saved.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-city-collect-'));
const project = fs.mkdtempSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.test-project-')); // outside the temporary folder, which the city ignores
fs.mkdirSync(path.join(project, '.git'));
Object.assign(process.env, { RSC_CITY_CLAUDE_DIR: path.join(tmp, 'claude'), RSC_CITY_CODEX_DIR: path.join(tmp, 'codex'), RSC_CITY_ANTIGRAVITY_DIR: path.join(tmp, 'gemini'), RSC_CITY_HOME: path.join(tmp, 'home') });
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(project, { recursive: true, force: true }); });

const timestamp = new Date().toISOString();
const write = (file, lines) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, lines.map((l) => JSON.stringify(l)).join('\n') + '\n'); };
const claude = (id, last) => write(path.join(tmp, 'claude', 'p', `${id}.jsonl`), [{ type: 'assistant', cwd: project, timestamp, message: { role: 'assistant', ...last } }]);
const now = new Date();
const codex = (id, meta, ...lines) => write(path.join(tmp, 'codex', String(now.getFullYear()), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0'), `${id}.jsonl`),
  [{ type: 'session_meta', payload: { id, cwd: project, timestamp, ...meta } }, ...lines]);
const shell = { type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: '{"command":["npm","test"]}' } };

claude('thinking', { content: [] });
write(path.join(tmp, 'claude', 'p', 'thinking', 'subagents', 's.jsonl'), [{ type: 'assistant', cwd: project, timestamp, message: { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/x/a.js' } }] } }]);
codex('asking', {}, { type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', input: 'await tools.request_user_input({})' } });
claude('finished', { stop_reason: 'end_turn', content: [{ type: 'text', text: '## Done\n\nThe **login** works again, see [auth.ts](src/auth.ts).\n\n```js\nsecret()\n```' }] });
claude('question', { stop_reason: 'end_turn', content: [{ type: 'text', text: 'I looked at both.\n\nShall I use `Stripe`?' }] });
claude('form', { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'AskUserQuestion', input: { questions: [{ question: 'Which database?' }] } }] });
codex('wrote', {}, { type: 'event_msg', payload: { type: 'task_complete', last_agent_message: 'All good' } });
codex('parent', {}, { type: 'event_msg', payload: { type: 'task_complete', last_agent_message: 'All good' } });
codex('child', { parent_thread_id: 'parent', agent_nickname: 'Nova' }, shell);
fs.mkdirSync(path.join(tmp, 'home'));
fs.writeFileSync(path.join(tmp, 'home', 'state.json'), JSON.stringify({ tags: { thinking: 'Data' } }));

test('an agent that thinks while its subagent works shows the subagent; a question from Codex needs you; a nickname travels apart', async () => {
  const { projects } = await (await import('../server/collect.mjs')).collect();
  const by = Object.fromEntries(projects.flatMap((p) => p.agents).map((a) => [a.id, a]));
  assert.equal(by.thinking.activity, 'Its subagent: Reading a.js');
  assert.equal(by.thinking.tag, 'Data', 'the tags of earlier versions are still there');
  assert.equal(by.asking.status, 'help');
  assert.equal(by.asking.activity, 'Asked you a question');
  assert.equal(by.parent.status, 'working');
  assert.equal(by.parent.activity, 'Its subagent Nova: Terminal: npm test');
  assert.deepEqual([by.parent.subagents[0].nick, by.parent.subagents[0].activity], ['Nova', 'Terminal: npm test']);
});

test('each agent brings its message, clean, to be read in a notification', async () => {
  const { projects } = await (await import('../server/collect.mjs')).collect();
  const said = Object.fromEntries(projects.flatMap((p) => p.agents).map((a) => [a.id, a.said]));
  assert.deepEqual([said.finished, said.question, said.form, said.wrote, said.thinking], ['Done. The login works again, see auth.ts.', 'Shall I use Stripe?', 'Which database?', 'All good', '']);
});

test('the neighbours chosen with an earlier version, or in an old address, still count', async () => {
  globalThis.location = { search: '' };
  let saved = null;
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => saved }, configurable: true });
  const { lifeLevel } = await import('../src/life.js');
  assert.equal(lifeLevel(), 'medium');
  for (const [was, is] of [['pocos', 'few'], ['medio', 'medium'], ['muchos', 'many'], ['few', 'few'], ['low', 'few']]) {
    saved = was; globalThis.location.search = ''; assert.equal(lifeLevel(), is, was);
    saved = null; globalThis.location.search = `?life=${was}`; assert.equal(lifeLevel(), is, `?life=${was}`);
  }
});

test('the board: the word that says it finished is removed, and what the agent wrote is not cut', async () => {
  const { boardOf } = await import('../src/tasks.js');
  const note = (status, activity) => Object.values(boardOf({ agents: [{ id: 'a', status, activity }], tasks: [] })).flat()[0].note;
  assert.equal(note('done', 'Finished: all green'), 'all green');
  assert.equal(note('done', 'Finished'), '');
  assert.equal(note('working', 'Finished the migration; now the tests'), 'Finished the migration; now the tests');
});

test('the line under a name keeps only the text of the links, and a long one costs nothing', async () => {
  const { firstLine } = await import('../server/collect.mjs');
  assert.equal(firstLine('\nUpdated [page.tsx](file:///p/app/(shop)/page.tsx) and [the docs](https://a.b/c).\nmore'), 'Updated page.tsx and the docs.');
  assert.equal(firstLine('Now arr[i](x) works'), 'Now arr[i](x) works', 'code is not a link');
  assert.equal(firstLine(''), '');
  const t = performance.now(); firstLine('[a](b/'.repeat(20_000)); assert.ok(performance.now() - t < 100);
});
