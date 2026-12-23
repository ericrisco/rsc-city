// What an agent tells you, in a few lines, and which notifications there are.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { gist } from '../server/gist.mjs';

registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
const { noticeOf, order } = await import('../src/notices.js');

test('the summary: the beginning if it has finished, the question if it asks', () => {
  assert.equal(gist('The export works.\n\nMore detail below.\n\nAnd more.', false), 'The export works. More detail below.');
  const first = 'The export to PDF works again, also with invoices of more than one page.';
  assert.equal(gist(`${first}\n\nMore detail below.`), first);
  assert.equal(gist('I looked at both.\n\n1. Stripe\n2. Adyen\n\n**Which one do I use?**', true), 'Which one do I use?');
});

test('the summary has no Markdown, code or tables, and always fits', () => {
  assert.equal(gist('# Ready\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- `npm test` passes, see [the log](http://x/y)'), 'Ready. npm test passes, see the log');
  assert.equal(gist('```\nonly code\n```'), '');
  assert.equal(gist('```\nnever closed'), '');
  for (const empty of ['', null, undefined, '\n\n']) assert.equal(gist(empty), '');
  assert.equal(gist('snake_case and __init__ stay'), 'snake_case and __init__ stay');
  assert.ok(gist('word '.repeat(300)).length <= 260);
  const long = `${'Because of this and that, '.repeat(30)}and so on. Shall I go on?`;
  assert.equal(gist(long, true), 'Shall I go on?');
  assert.ok(gist(`${'x'.repeat(900)}?`, true).length <= 260);
});

test('there is a notification when it finishes or needs you, and with its own words', () => {
  const a = { id: 'a', status: 'done', said: 'It is ready', activity: 'Finished: It is' };
  assert.deepEqual(noticeOf(a, 'working'), { id: 'a', kind: 'done', text: 'It is ready' });
  assert.equal(noticeOf({ ...a, status: 'help', said: '', activity: 'Needs your permission' }, 'working').text, 'Needs your permission');
  assert.equal(noticeOf({ ...a, status: 'help' }, 'idle').kind, 'help');
});

test('and none when it was already so, when it starts working, or when the page has just met it', () => {
  const a = { id: 'a', status: 'done', said: 'x' };
  assert.equal(noticeOf(a, 'done'), null);
  assert.equal(noticeOf(a, undefined), null);
  assert.equal(noticeOf(a, 'help'), null, 'you answered and it had nothing left to do');
  for (const status of ['working', 'idle', 'home']) assert.equal(noticeOf({ ...a, status }, 'done'), null);
});

test('whoever needs you goes first; then, the newest', () => {
  const n = (id, kind, at) => ({ id, kind, at });
  assert.deepEqual(order([n('a', 'done', 1), n('b', 'help', 1), n('c', 'done', 3), n('d', 'help', 2)]).map((x) => x.id), ['d', 'b', 'c', 'a']);
});
