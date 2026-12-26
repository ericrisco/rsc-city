// Write to an agent that you have open in a window of yours (a terminal or VS Code), so that it is that window that moves.
//   Codex: its own `codex queue`. The window takes the message on its own, when it is free.
//   Claude Code: a small plugin (inbox/) that you install from the chat. It takes the messages the city leaves in a folder.
//   A session that is not open anywhere: as always, the city launches it (agents.mjs).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HOME_DIR, rememberSession } from './state.mjs';
import { cleanEnv } from './env.mjs';
import { openClaude, openCodex } from './live.mjs';
import { send, isRunning } from './agents.mjs';
import { history, sessionFile, stampOf } from './history.mjs';
import { apart, foldersOf } from './attach.mjs';
import { newer } from './update.mjs';

const BOX = path.join(HOME_DIR, 'windows');
const SPEED = Number(process.env.RSC_CITY_SPEED || 1); // the tests do not wait as long
const ALIVE_MS = 20_000; // each window says it is listening every 5 s
const ID = /^[\w-]{8,80}$/; // it goes in the name of a file
const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const boxOf = (id, win) => path.join(BOX, `${id}.${win}`);
const stateIn = (id, l) => readJson(boxOf(id, l.win) + '.out')?.states?.[l.id] || '';
// the windows with the plugin that have this session open, the one heard last first
function listening(id) {
  let files = [];
  try { files = fs.readdirSync(BOX); } catch { return []; }
  return files.filter((f) => f.startsWith(id + '.') && f.endsWith('.out'))
    .map((f) => ({ win: f.slice(id.length + 1, -4), at: readJson(path.join(BOX, f))?.at || 0 }))
    .filter((w) => /^\w+$/.test(w.win) && Date.now() - w.at < ALIVE_MS).sort((a, b) => b.at - a.at);
}

// how your message gets to it: 'inbox' or 'queue' (its window takes it), 'deaf' (it is open, but the window will not
// notice) or '' (not open: the city launches it)
export async function wayTo(provider, id, maxAge = 1000) {
  if (!id || !ID.test(id) || isRunning(id) || provider === 'antigravity') return ''; // nobody tells whether Antigravity has it open
  if (provider === 'codex') { const file = await sessionFile('codex', id); return file && await openCodex(file, maxAge) ? 'queue' : ''; }
  const { ok, open } = await openClaude(maxAge), heard = listening(id).length > 0;
  return heard && (open.has(id) || !ok) ? 'inbox' : open.has(id) ? 'deaf' : ''; // if Claude does not answer, the window itself is believed
}

// ---------- letters: what you have written and its window has not read yet ----------
// Each one is followed until it is known what became of it: it is in the session's log, the window says it has read it, the
// window refused it, or the window closed.
const letters = new Map(); // session → [{ id, provider, text, at, win, error, errorAt, settled, finish, done }]
const KEEP_ERROR_MS = 10 * 60_000, LOOK_MS = 500 / SPEED, GONE_EVERY = 5000 / SPEED;
const used = new Set(); // entries of a log that already belong to a letter: two equal messages need two entries
const same = (a, b) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();
const ids = (files) => (files || []).map((f) => f.id).join();
const isIt = (l, m) => m.role === 'user' && Date.parse(m.ts) >= l.at - 2000 && same(m.text, l.says.text) && ids(m.files) === ids(l.says.files);
const pending = (id) => (letters.get(id) || []).filter((l) => !l.settled);
const forget = (id, gone) => { const rest = (letters.get(id) || []).filter((l) => !gone(l)); if (rest.length) letters.set(id, rest); else letters.delete(id); };

export const onItsWay = (id) => pending(id).length > 0;
// what the chat shows; those that did not get in stay for a while, so that you see it even if you had closed the chat
export const lettersOf = (id, messages = []) => (letters.get(id) || []).filter((l) => !messages.some((m) => isIt(l, m))).map(({ says, at, error }) => ({ ...says, at, error }));

function settle(id, l, error = '') {
  if (l.settled) return;
  Object.assign(l, { settled: true, error, errorAt: Date.now() });
  if (!error) forget(id, (x) => x === l);
  l.finish(error);
}

let timer = null, looking = false;
function follow() { timer ||= setInterval(() => { if (looking) return; looking = true; look().catch(() => {}).finally(() => { looking = false; }); }, LOOK_MS).unref(); }
async function look() {
  for (const id of [...letters.keys()]) {
    forget(id, (l) => l.error && Date.now() - l.errorAt > KEEP_ERROR_MS);
    const list = letters.get(id) || [];
    if (!list.length) continue;
    const { provider } = list[0], stamp = await stampOf(provider, id);
    if (list.some((l) => l.stamp !== stamp)) {
      const { messages } = await history(provider, id, { limit: Infinity });
      forget(id, (l) => l.error && messages.some((m) => isIt(l, m))); // it did get there in the end, or you sent it again
      for (const l of list) {
        l.stamp = stamp;
        if (l.settled) continue;
        const m = messages.find((x) => isIt(l, x) && !used.has(`${id} ${x.ts}`));
        if (!m) continue;
        used.add(`${id} ${m.ts}`);
        if (used.size > 500) used.delete(used.values().next().value);
        settle(id, l);
      }
    }
    for (const l of pending(id)) {
      if (!l.left) continue;
      const state = l.win ? stateIn(id, l) : '';
      if (state === 'read') settle(id, l);
      else if (state.startsWith('refused')) settle(id, l, /stopped|removed from the queue/.test(state) ? 'You stopped it in its window: write something there first, and it will take messages again' : 'Its window did not take the message');
      else if (Date.now() - l.seenOpen > GONE_EVERY) {
        l.seenOpen = Date.now();
        let open = true;
        if (provider === 'codex') open = await openCodex(await sessionFile(provider, id), 1000) !== null; // not knowing is not that it closed
        else if (Date.now() - (readJson(boxOf(id, l.win) + '.out')?.at || 0) > ALIVE_MS) open = false; // the session may be open in another one
        else { const c = await openClaude(1000 / SPEED); open = !c.ok || c.open.has(id); }
        l.misses = open ? 0 : (l.misses || 0) + 1;
        if (l.misses > 1) settle(id, l, 'Its window closed before reading it'); // twice in a row: once can be a hiccup
      }
    }
  }
  if (!letters.size) { clearInterval(timer); timer = null; }
}

// ---------- handing it over ----------
// 'left', 'failed' or 'none' (this Codex does not have that command)
const queued = (id, text) => new Promise((ok) => {
  const over = (err, out, errOut) => ok(!err || err.killed ? 'left' // it did not answer in time: it may be there already, so it is not sent again
    : err.code === 'ENOENT' || /unrecognized subcommand|unexpected argument/i.test(errOut) ? 'none' : 'failed');
  try { execFile('codex', ['queue', `--thread=${id}`, `--message=${text}`], { env: cleanEnv(), timeout: 20_000 }, over).stdin?.end(); } catch { ok('failed'); } // too long to be an argument
});

async function inbox(id, l) {
  for (const { win } of listening(id).slice(0, 3)) {
    const file = boxOf(id, win) + '.in', said = async (ms) => { for (const until = Date.now() + ms; Date.now() < until; await wait(200 / SPEED)) if (stateIn(id, l)) return true; return false; };
    l.win = win;
    try {
      fs.writeFileSync(file + '.new', JSON.stringify({ id: l.id, text: l.text, at: Date.now(), ...(l.now ? { now: true } : {}) }), { mode: 0o600 });
      fs.renameSync(file + '.new', file); // whole or not at all: the window may be reading it
      if (await said(6000 / SPEED)) { fs.rmSync(file, { force: true }); return 'left'; }
      fs.rmSync(file, { force: true }); // nobody took it: it must not come in by surprise another day
      if (await said(1500 / SPEED)) return 'left'; // it was just reading it
    } catch { /* the disk */ }
  }
  l.win = '';
  return 'failed';
}
const lines = new Map(); // session → the last hand-over: one at a time, so that none is written on top of another
function inLine(id, f) {
  const mine = (lines.get(id) || Promise.resolve()).then(f, f);
  lines.set(id, mine);
  mine.catch(() => {}).finally(() => { if (lines.get(id) === mine) lines.delete(id); });
  return mine;
}
const CONFIRM_MS = 20_000; // after this long the request ends and the letter stays on its way

// Like send(), but if it is open in a window of yours, it goes there. o.lost(why): it did not get in, and the request had already ended
export function post(o, write, end) {
  return deliver(o, write, end).catch((err) => { write({ type: 'error', text: err.message }); write({ type: 'end', code: 1, sessionId: null }); end(); });
}
async function deliver(o, write, end) {
  if (!o.lost) forget(o.id, (l) => l.error); // you are writing again: you have seen it. A card is not you
  let way = '';
  try { if (!o.fresh) way = await wayTo(o.provider, o.id); } catch { /* as always, then */ }
  if (way === 'deaf') { const s = (await openClaude(5000)).open.get(o.id)?.status; if (s && s !== 'idle') return send({ ...o, fork: true }, write, end); } // it is in the middle of something: to a copy
  if (way !== 'inbox' && way !== 'queue') return send(o, write, end);
  // now: what you write in the chat goes into the turn that is running. A card is another job: it waits for this one to end
  const l = { id: crypto.randomUUID(), provider: o.provider, text: o.text, says: apart(o.text), now: !o.lost, at: Date.now(), win: '', error: '', settled: false, left: false, seenOpen: Date.now() };
  l.done = new Promise((ok) => { l.finish = ok; });
  letters.set(o.id, [...(letters.get(o.id) || []), l]);
  follow();
  write({ type: 'window' });
  const how = await inLine(o.id, () => (way === 'queue' ? queued(o.id, l.text) : inbox(o.id, l)));
  if (how === 'none' && !l.settled) { forget(o.id, (x) => x === l); return send(o, write, end); }
  if (how === 'failed') settle(o.id, l, 'Its window did not take the message');
  else if (o.files?.length) rememberSession(o.id, { attached: foldersOf(o.id, o.files) }); // the day the city launches it, it can still read them
  l.left = true; l.seenOpen = Date.now();
  let late;
  await Promise.race([l.done, new Promise((ok) => { late = setTimeout(ok, CONFIRM_MS); })]);
  clearTimeout(late);
  if (l.error) write({ type: 'error', text: l.error });
  write({ type: 'end', code: l.error ? 1 : 0, sessionId: null });
  end();
  if (!l.settled) l.done.then((error) => { if (error) o.lost?.(error); });
}

// ---------- the plugin for Claude Code ----------
const PLUGIN = 'city-inbox@rsc-city';
const CONFIG = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const SOURCE = fileURLToPath(new URL('./inbox', import.meta.url));
const installed = () => readJson(path.join(CONFIG, 'plugins', 'installed_plugins.json'))?.plugins?.[PLUGIN];
export const hasInbox = () => !!installed();
// the one you have is older than the one this city brings
export function oldInbox() {
  const list = installed(), mine = Array.isArray(list) ? list.find((x) => x?.scope === 'user')?.version : '';
  return newer(readJson(path.join(SOURCE, 'city-inbox', '.claude-plugin', 'plugin.json'))?.version, mine);
}

const claude = (args) => new Promise((ok, ko) => {
  execFile('claude', args, { cwd: HOME_DIR, env: cleanEnv(), timeout: 60_000 }, (err, out, errOut) => (err ? ko(new Error(String(errOut || out || err.message).trim().split('\n').slice(-2).join(' ').slice(0, 200))) : ok(out))).stdin?.end();
});
// From a folder of its own: with npx, the one of this version may be gone tomorrow.
function copyInbox() {
  const to = path.join(HOME_DIR, 'claude-plugin');
  fs.mkdirSync(BOX, { recursive: true, mode: 0o700 });
  fs.cpSync(SOURCE, to, { recursive: true });
  const js = path.join(to, 'city-inbox', 'hooks', 'register.js');
  fs.writeFileSync(js, fs.readFileSync(js, 'utf8').replace("'__BOX__'", JSON.stringify(BOX)));
  return to;
}
export async function installInbox() {
  await claude(['plugin', 'marketplace', 'add', copyInbox()]);
  await claude(['plugin', 'install', PLUGIN, '--scope', 'user']);
}
// Installing it again does not change the one you have. The windows already open keep theirs until /reload-plugins.
export async function updateInbox() {
  copyInbox();
  await claude(['plugin', 'update', PLUGIN, '--scope', 'user']);
  if (oldInbox()) throw new Error('Claude Code still has the old one');
}
// what old sessions left
export function sweep() {
  try {
    for (const f of fs.readdirSync(BOX)) { const p = path.join(BOX, f); if (Date.now() - fs.statSync(p).mtimeMs > 3 * 864e5) fs.rmSync(p); }
  } catch { /* no folder yet */ }
}
