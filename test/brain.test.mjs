// The brain room: which notes are the last created and the last modified.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { brainGraph, datesOf } from '../server/brain.mjs';
import { lastCreated, lastModified } from '../src/brainlists.js';

test('a note is as old as the oldest thing that knows it', () => {
  assert.equal(datesOf({ born: 500, mtime: 900 }).created, 500);
  assert.equal(datesOf({ born: 900, mtime: 900 }, { first: 300, last: 300, n: 1 }).created, 300, 'saved again: git remembers');
  assert.equal(datesOf({ born: 0, mtime: 900 }).created, 900, 'a disk that does not know');
});

test('a clone or a change of branch is not an edit', () => {
  const now = 9e6, on = (g) => { const d = datesOf({ born: now, mtime: now }, g); return [d.created, d.mtime]; };
  assert.deepEqual(on({ first: 1e6, last: 1e6, n: 1 }), [1e6, 1e6], 'written once');
  assert.deepEqual(on({ first: 1e6, last: 5e6, n: 3 }), [1e6, 5e6], 'its last change is the one of its last commit');
  assert.deepEqual(on({ first: 1e6, last: 5e6, n: 3, dirty: true }), [1e6, now], 'with changes of yours, the disk is right');
  assert.equal(datesOf({ born: 1e6, mtime: 2e6 }, { first: 3e6, last: 3e6, n: 1 }).mtime, 2e6, 'edited, and committed afterwards');
});

test('the last created and the last modified', () => {
  const MIN = 60_000, notes = [{ id: 'old', created: 0, mtime: 90 * MIN }, { id: 'new', created: 80 * MIN, mtime: 80 * MIN }, { id: 'older', created: 0, mtime: 50 * MIN }];
  assert.deepEqual(lastCreated(notes, 1).map((n) => n.id), ['new']);
  assert.deepEqual(lastModified(notes).map((n) => n.id), ['old', 'older'], 'the new one is not modified');
});

test('a note saved again by a program that writes a new file is still old, also with accents in its name', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rsc-city-brain-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const wiki = path.join(root, '02-DOCS', 'wiki', 'decisi\u00f3n');
  fs.mkdirSync(wiki, { recursive: true });
  fs.writeFileSync(path.join(root, '.rsc.json'), '{}');
  const file = path.join(wiki, 'cafe\u0301 \u00f1 "x".md');
  fs.writeFileSync(file, '# One');
  fs.writeFileSync(path.join(wiki, 'once.md'), '# Once');
  const date = '2026-01-02T03:04:05Z', git = (...a) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
  git('init', '-q'); git('add', '.'); git('commit', '-qm', 'x');
  fs.writeFileSync(file + '.tmp', '# Two'); fs.renameSync(file + '.tmp', file);
  fs.writeFileSync(path.join(wiki, 'fresh.md'), '# Fresh');
  const later = new Date(); fs.utimesSync(path.join(wiki, 'once.md'), later, later);
  const { notes } = await brainGraph(root);
  assert.equal(notes.length, 3);
  assert.equal(notes.find((n) => n.title === 'Two').created, Date.parse(date));
  assert.equal(lastCreated(notes)[0].title, 'Fresh');
  assert.deepEqual(lastModified(notes).map((n) => n.title), ['Two']);
});

test('the graph is read again: what was there does not move, and you go on pointing at the same note', async (t) => {
  const el = () => ({ style: {}, remove() {}, setAttribute() {}, addEventListener() {}, classList: { add() {} } });
  const page = { document: { createElement: el, documentElement: {} }, location: { search: '' }, localStorage: { getItem: () => null, setItem() {} } };
  for (const k in page) { const had = Object.getOwnPropertyDescriptor(globalThis, k); Object.defineProperty(globalThis, k, { value: page[k], configurable: true, writable: true }); t.after(() => { if (had) Object.defineProperty(globalThis, k, had); else delete globalThis[k]; }); }
  const { createBasement } = await import('../src/basement.js');
  const note = (i, more = {}) => ({ id: `n${i}`, title: `n${i}`, folder: '', mtime: 1, created: 1, degree: 1, ...more });
  const notes = Array.from({ length: 40 }, (_, i) => note(i)), links = notes.slice(1).map((n, i) => [n.id, `n${i % 5}`]).filter(([a, b]) => a !== b);
  const b = createBasement(14, 40), run = () => { for (let i = 0; i < 200; i++) b.update(0.016, i); };
  b.setGraph({ notes, links }); run();
  const before = b.places();
  b.point('n7');
  b.setGraph({ notes: notes.map((n) => (n.id === 'n3' ? note(3, { mtime: 2 }) : n)), links }); run();
  assert.deepEqual(b.places(), before, 'one modified');
  b.setGraph({ notes: [note(99), ...notes], links: [...links, ['n99', 'n2']] }); run();
  const after = b.places();
  for (const [id, at] of before) assert.deepEqual(after.get(id), at, id);
  assert.ok(Math.hypot(...after.get('n99').map((x, k) => x - after.get('n2')[k])) < 1, 'the new one, next to the one it is linked to');
  assert.equal(b.pointed(), 'n7');
});
