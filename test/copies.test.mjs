// The working copies (git worktrees): which one an agent works in, and where it sits.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { groupsOf, movers, seatPlan } from '../src/copies.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-city-copies-'));
const base = fs.mkdtempSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.test-copies-')); // the city ignores the temporary folder
Object.assign(process.env, { RSC_CITY_CLAUDE_DIR: path.join(tmp, 'claude'), RSC_CITY_CODEX_DIR: path.join(tmp, 'codex'), RSC_CITY_ANTIGRAVITY_DIR: path.join(tmp, 'gemini'), RSC_CITY_HOME: path.join(tmp, 'home') });
after(() => { fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(base, { recursive: true, force: true }); });
const main = path.join(base, 'shop'), inner = path.join(main, '.worktrees', 'cart'), next = path.join(base, 'shop-login');
const git = (...a) => execFileSync('git', ['-C', main, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { stdio: 'pipe' });
fs.mkdirSync(main); git('init', '-q', '-b', 'main'); git('commit', '-q', '--allow-empty', '-m', 'x');
git('worktree', 'add', '-q', '-b', 'feat/cart', inner); git('worktree', 'add', '-q', '-b', 'fix/login', next);
const odd = path.join(base, 'my shop ü'), accent = path.join(base, 'zoë');
git('worktree', 'add', '-q', '-b', 'feat/ü', odd); git('worktree', 'add', '-q', '-b', 'feat/ë', accent);
const { copyOf, workingCopy } = await import('../server/copies.mjs');
const { collect, projectRoot } = await import('../server/collect.mjs');

// when this runs in a copy of the city itself, the first `.worktrees/` of a path is that one
const inRepo = base.includes('/.worktrees/'), own = base.split('/.worktrees/')[0];
const call = (name, input, cwd = main) => ({ type: 'assistant', cwd, timestamp: new Date().toISOString(), message: { role: 'assistant', content: [{ type: 'tool_use', name, input }] } });
const from = (cwd, ...entries) => workingCopy(entries, cwd, main)?.branch ?? 'main copy';
const where = (...entries) => from(main, ...entries);

test('a path knows its copy, also one that is not there yet; a submodule and the main one are not copies', () => {
  assert.deepEqual(copyOf(path.join(inner, 'src', 'new', 'file.js')), { id: inner, name: 'cart', branch: 'feat/cart', main });
  assert.equal(copyOf(path.join(main, 'src')), null);
  const sub = path.join(main, 'sub'); fs.mkdirSync(sub); fs.writeFileSync(path.join(sub, '.git'), 'gitdir: ../.git/modules/sub\n');
  assert.equal(copyOf(path.join(sub, 'a.js')), null);
  fs.rmSync(sub, { recursive: true });
});

test('it works where it writes, even if its session was opened in the main folder', () => {
  assert.equal(where(call('Bash', { command: 'ls' })), 'main copy');
  assert.equal(where(call('Edit', { file_path: `${inner}/a.js` }), call('Read', { file_path: `${main}/a.js` })), 'feat/cart', 'reading elsewhere does not move it');
  assert.equal(where(call('Bash', { command: `git -C ${next} status` })), 'fix/login');
  assert.equal(where(call('Bash', { command: 'npm test' }, inner)), 'feat/cart', 'the folder of the call');
  assert.equal(where(...Array(3).fill(call('Edit', { file_path: `${inner}/a.js` })), ...Array(20).fill(call('Edit', { file_path: `${main}/a.js` }))), 'main copy', 'it came back');
  assert.equal(from(next), 'fix/login');
  assert.equal(workingCopy([call('Edit', { file_path: `${inner}/a.js` })], '/x', '/x'), null, 'the copy of another project');
  const codex = (name, args) => ({ type: 'response_item', payload: { type: 'function_call', name, arguments: args } });
  assert.equal(where(codex('exec_command', JSON.stringify({ cmd: 'ls', workdir: inner }))), 'feat/cart');
  assert.equal(where(codex('apply_patch', `*** Update File: ${next}/x.js`)), 'fix/login');
  assert.equal(where({ type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'write_to_file', args: { TargetFile: JSON.stringify(`${inner}/b.js`) } }] }), 'feat/cart');
  for (const odd of [null, { type: 'assistant', message: {} }, call('Bash', null), codex('x', null), { tool_calls: 'x' }]) assert.equal(where(...(odd ? [odd] : [])), 'main copy');
});

test('a path from outside the project says nothing, and names with spaces and accents are read', () => {
  const codex = (name, args) => ({ type: 'response_item', payload: { type: 'function_call', name, arguments: args } });
  for (const cmd of ['grep -rn foo src 2>/dev/null', '/opt/homebrew/bin/node x.js', 'cat /tmp/a/b', 'curl http://localhost/api/users']) assert.equal(from(inner, call('Bash', { command: cmd }, inner)), 'feat/cart', cmd);
  assert.equal(from(inner, codex('exec_command', JSON.stringify({ cmd: 'rg x 2>/dev/null' }))), 'feat/cart');
  assert.equal(from(inner, codex('apply_patch', "*** Update File: src/r.js\n+ get('/api/users')")), 'feat/cart');
  assert.equal(where(call('Bash', { command: `git -C "${odd}" status` })), 'feat/ü');
  assert.equal(where(call('Bash', { command: `cat ${accent}/a/b.js` })), 'feat/ë');
  assert.equal(where(codex('exec_command', JSON.stringify({ cmd: 'ls', workdir: odd }))), 'feat/ü');
  assert.equal(copyOf(`${main}/../shop-login/a`).id, next, 'one name for each copy');
});

test('what is relative starts at the folder of the call, and `cd` and `git -C` count', () => {
  const codex = (args) => ({ type: 'response_item', payload: { type: 'function_call', name: 'x', arguments: args } }), agy = (args) => ({ tool_calls: [{ name: 'x', args: Object.fromEntries(Object.entries(args).map(([k, v]) => [k, JSON.stringify(v)])) }] });
  assert.equal(where(codex('*** Update File: .worktrees/cart/src/a.js\n+x')), 'feat/cart');
  assert.equal(where(codex('*** Update File: ../shop-login/a.js\n+x')), 'fix/login');
  assert.equal(where(codex(JSON.stringify({ cmd: `cd ${inner} && apply_patch <<'P'\n*** Update File: src/a.js\n+x\nP` }))), 'feat/cart');
  assert.equal(where(codex(JSON.stringify({ cmd: 'ls', workdir: '.worktrees/cart' }))), 'feat/cart');
  assert.equal(where(call('Bash', { command: 'git -C .worktrees/cart commit -m x' })), 'feat/cart');
  assert.equal(where(call('Bash', { command: 'git status && ls src' })), 'main copy');
  assert.equal(where(codex('tools.exec_command({cmd:"cd .worktrees/cart && ls"})')), 'feat/cart');
  for (const line of [' cd ..', '+spawn(a, { cwd: "../.." })']) assert.equal(from(inner, codex(`*** Begin Patch\n*** Update File: d.js\n${line}\n*** End Patch`)), 'feat/cart', line);
  for (const k of ['DirectoryPath', 'SearchPath', 'SearchDirectory']) assert.equal(where(agy({ [k]: `${inner}/src`, Query: '/api/users' })), 'feat/cart', k);
  assert.equal(where(agy({ TargetFile: `${main}/a.js`, CodeContent: `${inner}/b.js` })), 'main copy');
});

test('taking a change from one copy to another does not send anybody back and forth; moving for good does', () => {
  const edit = (d) => call('Edit', { file_path: `${d}/a.js` }), log = [], seen = [];
  let was = '';
  for (let i = 0; i < 30; i++) { log.push(edit(i % 2 ? inner : main)); was = workingCopy(log, main, main, was)?.id || ''; seen.push(was); }
  assert.ok(new Set(seen.slice(4)).size === 1, seen.join());
  let calls = 0; const to = seen.at(-1) ? main : inner;
  while (was !== (to === main ? '' : inner) && calls < 40) { log.push(edit(to)); calls++; was = workingCopy(log, main, main, was)?.id || ''; }
  assert.ok(calls <= 6, `it takes ${calls}`);
});

test('the board of a copy goes to its project', async () => {
  const { joinBoards, tasksOf } = await import('../server/tasks.mjs'), { boards } = await import('../server/state.mjs');
  Object.assign(boards(), { [next]: [{ id: 'n', state: 'todo' }], [main]: [{ id: 'm', state: 'todo' }], '/gone': [{ id: 'g' }] });
  joinBoards((f) => copyOf(f)?.main);
  assert.deepEqual([tasksOf(main).map((t) => t.id), tasksOf(next), tasksOf('/gone').length], [['m', 'n'], [], 1]);
  delete boards()[main]; delete boards()['/gone'];
});

test('the city says it, and a copy next to the project is not another project', async () => {
  const save = (id, cwd, ...rest) => { const d = path.join(tmp, 'claude', id); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, `${id}.jsonl`), [{ type: 'user', cwd, timestamp: new Date().toISOString(), message: { role: 'user', content: 'hi' } }, ...rest].map((e) => JSON.stringify(e)).join('\n') + '\n'); };
  save('aaaa', next, call('Edit', { file_path: `${main}/a.js` })); save('bbbb', main, call('Write', { file_path: `${inner}/a.js` })); save('cccc', next);
  const { projects } = await collect();
  assert.deepEqual(projects.map((p) => p.path), [main]);
  const by = Object.fromEntries(projects[0].agents.map((a) => [a.id, a]));
  assert.deepEqual([by.aaaa.copy, by.bbbb.copy, by.cccc.copy], [null, { id: inner, name: 'cart', branch: 'feat/cart' }, { id: next, name: 'shop-login', branch: 'fix/login' }]);
  assert.equal(by.bbbb.branch, 'feat/cart');
});

test('a submodule in a copy, the copies of a bare one and a project opened through a link stay together', async () => {
  const bare = path.join(base, 'bare'), sub = path.join(inner, 'sub'), link = path.join(base, 'link');
  for (const d of ['one', 'two']) { fs.mkdirSync(path.join(bare, '.worktrees', d), { recursive: true }); fs.writeFileSync(path.join(bare, '.worktrees', d, '.git'), `gitdir: ${bare}/.bare/worktrees/${d}\n`); }
  fs.mkdirSync(sub); fs.writeFileSync(path.join(sub, '.git'), `gitdir: ${main}/.git/worktrees/cart/modules/sub\n`); fs.symlinkSync(main, link);
  assert.deepEqual([sub, `${bare}/.worktrees/one`, `${bare}/.worktrees/two`, link, `${link}/.worktrees/cart`].map(projectRoot), inRepo ? [main, own, own, link, link] : [main, bare, bare, link, link]);
  assert.equal(from(sub), 'feat/cart', 'a submodule is in the copy that has it');
  fs.unlinkSync(link); fs.rmSync(sub, { recursive: true });
});

test('nobody leaves their desk for one that is not going to be free', () => {
  assert.deepEqual(movers([['a', 'b'], ['b', 'c']]), [], 'c does not move');
  assert.deepEqual(movers([['a', 'b'], ['b', 'a'], ['d', null], ['e', 'z']]), ['a', 'b', 'd']);
});

const who = (id, k) => ({ id, copy: k ? { id: k, name: k, branch: k } : null });
test('each copy has its colour, and those of one copy sit together', () => {
  const team = [who('a'), who('b', 'x'), who('c', 'y'), who('d', 'x'), who('e'), who('f', 'x')];
  const groups = groupsOf(team);
  assert.deepEqual(groups.map((g) => [g.copy?.id ?? '', g.agents.length]), [['', 2], ['x', 3], ['y', 1]]);
  assert.equal(new Set(groups.map((g) => g.color)).size, 3);
  const plan = seatPlan(12, team), pairs = (k) => team.filter((a) => (a.copy?.id || '') === k).map((a) => plan.get(a.id).desk >> 1);
  for (const [k, room] of [['', 1], ['x', 2], ['y', 1]]) { const p = pairs(k); assert.ok(Math.max(...p) - Math.min(...p) < room, `${k}: ${p}`); }
  for (const p of pairs('x')) assert.ok(!pairs('y').includes(p) && !pairs('').includes(p), 'no desk facing another copy when there is room');
});

test('nobody moves unless they change copy; with no room to spare everybody still sits, once each', () => {
  let team = [who('a'), who('b', 'x'), who('c', 'x'), who('d')], plan = seatPlan(8, team);
  const again = seatPlan(8, [...team, who('e', 'y')], plan);
  for (const a of team) assert.equal(again.get(a.id).desk, plan.get(a.id).desk);
  const moved = seatPlan(8, [who('a', 'x'), ...team.slice(1)], again);
  assert.notEqual(moved.get('a').desk, again.get('a').desk); assert.equal(moved.get('b').desk, again.get('b').desk);
  for (let n = 1; n <= 9; n++) { team = Array.from({ length: n }, (_, i) => who(`p${i}`, ['', 'x', 'y', 'z'][i % 4])); plan = seatPlan(8, team); assert.equal(new Set([...plan.values()].map((s) => s.desk)).size, Math.min(8, n)); }
  assert.equal(seatPlan(4, [who('a')], new Map([['a', { desk: 9, copy: '' }]])).get('a').desk < 4, true, 'the zone is smaller now');
});
