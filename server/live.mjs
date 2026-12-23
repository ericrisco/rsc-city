// What the logs do not say: which sessions are open in a window of yours, and which ones are waiting for your permission.
// Claude Code tells it with a command of its own. Codex has none: it is worked out from who holds its log open.
import { execFile } from 'node:child_process';
import { cleanEnv } from './env.mjs';

const run = (cmd, args) => new Promise((ok) => {
  execFile(cmd, args, { timeout: 8000, maxBuffer: 16e6, env: cleanEnv() }, (err, out) => ok(err ? null : String(out))).stdin?.end(); // nobody is going to type anything
});

// ---------- Claude Code ----------
let claude = { at: 0, asked: 0, took: 0, ok: true, open: new Map() }; // the last answer
let asking = null;
export function openClaude(maxAge = 0) {
  if (claude.at && Date.now() - claude.at < maxAge) return Promise.resolve(claude);
  return (asking ||= (async () => {
    const asked = Date.now();
    let list = null;
    try { list = JSON.parse(await run('claude', ['agents', '--json'])); } catch { /* an old version, or not installed */ }
    const ok = Array.isArray(list);
    claude = { at: Date.now(), asked, took: Date.now() - asked, ok, open: new Map((ok ? list : []).filter((x) => x?.sessionId).map((x) => [x.sessionId, x])) };
    asking = null;
    return claude;
  })());
}

// ---------- Codex ----------
// which process has this log open; null if none does, undefined if it could not be known. `codex exec` does its task and leaves: it is not a window
async function holder(file) {
  // lsof ends with 1 when nobody has it; if it does not answer, or is not there, it is not known
  const out = await new Promise((ok) => { execFile('lsof', ['-Fpc', '--', file], { timeout: 8000, env: cleanEnv() }, (err, text) => ok(err && (err.killed || typeof err.code !== 'number') ? undefined : String(text))).stdin?.end(); });
  if (out === undefined) return undefined;
  const pid = out.match(/^p(\d+)\nccodex/m)?.[1];
  if (!pid) return null;
  const args = await run('ps', ['-o', 'args=', '-p', pid]);
  return !args ? undefined : isExec(args) ? null : pid;
}
// its first word that is not an option (nor the value of one): `codex fix the exec path` is a window
export function isExec(args) {
  const words = args.trim().split(/\s+/);
  for (let i = words.findIndex((w) => /codex[^/\\]*$/.test(w)) + 1; i < words.length; i++) {
    if (/^(exec|e)$/.test(words[i])) return true;
    if (!words[i].startsWith('-')) return false;
    if (!words[i].includes('=') && words[i + 1] && !/^(-|exec$|e$)/.test(words[i + 1])) i++;
  }
  return false;
}
const held = new Map(); // log → { at, pid }
export async function openCodex(file, maxAge = 0) {
  const was = held.get(file);
  if (was && Date.now() - was.at < maxAge) return was.pid;
  const pid = file ? await holder(file) : null;
  held.set(file, { at: Date.now(), pid });
  return pid;
}

// The order it wants to run outside its sandbox, from the call it wrote in its log; '' if it did not ask for that
export function asksOutside(input) {
  const s = typeof input === 'string' ? input : JSON.stringify(input || '');
  if (!/sandbox_permissions["']?\s*:\s*["']require_escalated/.test(s)) return '';
  const m = s.match(/["']?\b(?:cmd|command)["']?\s*:\s*("(?:[^"\\]|\\.)*")/);
  try { return JSON.parse(m[1]); } catch { return ''; }
}
// Once you say yes, the order is a child of Codex, born after it asked: while there is none, it is waiting for you. The shell
// often gives way to the order itself, without quotes or variables, so it is enough that they share a word.
const seconds = (etime) => { const [, d, h, m, s] = etime.match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/) || []; return s === undefined ? 0 : (d || 0) * 86400 + (h || 0) * 3600 + m * 60 + +s; };
export function isRunningUnder(table, pid, { cmd, at }, now = Date.now()) {
  const words = cmd.split(/[^\w./-]+/).filter((w) => /[a-z]{2}/i.test(w)).map((w) => w.split('/').at(-1).toLowerCase()).filter(Boolean);
  return table.split('\n').some((l) => {
    const m = l.match(/^\s*(\d+)\s+(\S+)\s+(.*)$/);
    if (!m || m[1] !== String(pid) || now - seconds(m[2]) * 1000 < at - 2000) return false;
    const args = m[3].toLowerCase();
    return !words.length || words.some((w) => args.includes(w));
  });
}

// ---------- who is waiting for you ----------
const QUIET = 3000; // an agent that has just written is not waiting
// how long until the next question: more often if it has just gone quiet, less if it has been so for long or the computer is slow
export const pace = (quiet, took) => Math.min(20_000, Math.max(3000, took * 10, quiet / 4));
const last = { claude: 0, codex: 0 }, waits = new Map(); // session → what it said while waiting, and how far its log had got
let looking = false;
export const isWaiting = (id) => waits.has(id);

const quietFor = (s, now) => [s.ownActivity ?? s.lastActivity, ...s.subagents.map((x) => x.lastActivity)].map((t) => now - t).filter((q) => q >= QUIET);
const wrote = (s) => s.ownActivity ?? s.lastActivity;

// It goes with each read of the logs and does not make it wait: what it finds out is seen in the next one.
export function markWaiting(sessions, now, alive) {
  const busy = sessions.filter((s) => s.rawStatus === 'working' && (alive(s) || waits.has(s.id)) && quietFor(s, now).length);
  for (const id of waits.keys()) if (!busy.some((s) => s.id === id)) waits.delete(id);
  for (const s of busy) {
    const w = waits.get(s.id);
    if (!w) continue;
    if (wrote(s) > w.asked) { waits.delete(s.id); continue; } // it has moved since
    s.rawStatus = 'help';
    s.activity = w.what !== 'permission' ? 'Is waiting for you in its window' : s.subagents.length ? 'Needs your permission' : `Needs your permission: ${s.activity}`;
  }
  const due = (provider, took) => {
    const list = busy.filter((s) => s.provider === provider && (provider === 'claude' || s.asks));
    return list.length && now - last[provider] >= pace(Math.min(...list.flatMap((s) => quietFor(s, now))), took) ? list : null;
  };
  if (looking) return;
  const c = due('claude', claude.ok ? claude.took : 30_000), x = due('codex', 0);
  if (!c && !x) return;
  looking = true;
  Promise.all([c && lookClaude(c), x && lookCodex(x)]).catch(() => {}).finally(() => { looking = false; });
}

async function lookClaude(list) {
  const { open, asked } = await openClaude();
  last.claude = Date.now();
  for (const s of list) {
    const o = open.get(s.id);
    if (o?.status === 'waiting') waits.set(s.id, { asked, what: /permission|sandbox|worker/.test(o.waitingFor || '') ? 'permission' : 'window' });
    else waits.delete(s.id);
  }
}
async function lookCodex(list) {
  const asked = Date.now(), table = await run('ps', ['-axo', 'ppid=,etime=,args=']), then = Date.now(); // the ages are from when it answers
  for (const s of list) {
    const pid = table && await openCodex(s.file, 10_000);
    if (pid && !isRunningUnder(table, pid, s.asks, then)) waits.set(s.id, { asked, what: 'permission' }); else waits.delete(s.id);
  }
  last.codex = Date.now();
}
