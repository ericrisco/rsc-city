// The working copies of a project (git worktrees): which one a path belongs to, and in which one an agent works.
// A session is often opened in the main folder and works in another copy, so what counts is what it touches.
import fs from 'node:fs';
import path from 'node:path';
import { callsOf } from './antigravity.mjs';

const TTL = 5000; // a copy is created, renamed or deleted while the city is open
const seen = new Map(); // folder → its copy, or null
let cleanAt = 0;

// the copy whose `.git` is a file that points to another repository: { id, name, branch, main }. null if it is not one
function linked(dir) {
  try {
    const file = path.join(dir, '.git');
    if (!fs.statSync(file).isFile()) return null;
    const to = /^gitdir:\s*(.+?)\s*$/m.exec(fs.readFileSync(file, 'utf8'))?.[1];
    if (!to) return null;
    const own = path.resolve(dir, to), home = path.dirname(path.dirname(own)); // …/main/.git/worktrees/name
    if (path.basename(path.dirname(own)) !== 'worktrees' || path.basename(home) !== '.git') return null; // a submodule, or a repository without a main copy
    return { id: dir, name: path.basename(dir), branch: /^ref: refs\/heads\/(.+?)\s*$/.exec(fs.readFileSync(path.join(own, 'HEAD'), 'utf8'))?.[1] || '', main: path.dirname(home) };
  } catch { return null; }
}
const isSubmodule = (dir) => { try { return /^gitdir:.*[\\/]modules[\\/]/m.test(fs.readFileSync(path.join(dir, '.git'), 'utf8')); } catch { return false; } };
export function copyOf(where) {
  where = path.normalize(where);
  const now = Date.now();
  if (now > cleanAt) { seen.clear(); cleanAt = now + TTL; }
  const walked = [];
  let out = null;
  for (let dir = where; dir && dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (seen.has(dir)) { out = seen.get(dir); break; }
    walked.push(dir);
    if (fs.existsSync(path.join(dir, '.git'))) { out = linked(dir); if (out || !isSubmodule(dir)) break; } // a submodule is where the repository that has it is
  }
  for (const d of walked) seen.set(d, out);
  return out;
}

const CALLS = 40, WRITES = 3, FADE = 0.93; // how far back it looks · a file it writes says more than one it reads · and what it did last, more than before
const CLEAR = 1.4; // to change copy, the new one has to win clearly: whoever takes a change from one to another does not walk back and forth
const QUOTED = /(["'`])(\/(?:(?!\1)[^\\\n])+)\1/g, LOOSE = /(?<![\p{L}\p{N}_.:/~-])\/[\p{L}\p{N}_.@+-]+(?:\/[\p{L}\p{N}_.@+()[\]-]+)+/gu;
const pathsIn = (s) => { const t = String(s || '').slice(0, 4000); return [...[...t.matchAll(QUOTED)].map((m) => m[2]), ...(t.match(LOOSE) || [])].slice(0, 24); };
const parse = (s) => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : null; } catch { return null; } };

const text = (s) => (typeof s === 'string' ? s : '');
// the folder a command goes to before it does anything: `cd X && …`, `git -C X …`
const GOES = /(?:^|&&|;|\n|["'`])\s*(?:cd|git\s+-C)\s+(?:(["'])(.+?)\1|([^\s;&|"']+))/;
const goesTo = (cmd) => { const m = GOES.exec(text(cmd).slice(0, 4000)); return m ? m[2] || m[3] : ''; };
const PATCH = /\*\*\* (?:Begin Patch|(?:Update|Add|Delete) File:)/;
const FREE = /content|query|pattern|prompt|instruction|description|summary|replacement|target_?content|commandline/i; // of Antigravity: what it writes or looks for, not where

// what each line of the log touches: [{ paths, cwd, write }]. What is relative starts at the folder of the call
function touched(e, home) {
  const from = (base, p) => (text(p) ? path.resolve(base || home || '/', p) : base || home || '');
  if (e.type === 'assistant' && Array.isArray(e.message?.content)) {
    return e.message.content.filter((c) => c?.type === 'tool_use').map(({ name, input }) => {
      const file = text(input?.file_path || input?.notebook_path), cwd = from(e.cwd, goesTo(input?.command));
      return { paths: file ? [from(e.cwd, file)] : pathsIn(input?.command || input?.path), cwd, write: /^(Edit|MultiEdit|Write|NotebookEdit)$/.test(name) };
    });
  }
  const p = e.payload;
  if (p && /^(function_call|custom_tool_call)$/.test(p.type)) {
    const raw = p.arguments ?? p.input, args = typeof raw === 'string' ? parse(raw) : raw, all = typeof raw === 'string' ? raw : JSON.stringify(raw) || '';
    const cmd = args?.cmd ?? args?.command, line = Array.isArray(cmd) ? cmd.join(' ') : text(cmd) || all;
    const order = all.split(PATCH)[0]; // the code of a patch says nothing about where it goes
    const dir = text(args?.workdir || args?.cwd) || /\b(?:workdir|cwd)["']?\s*:\s*(["'`])((?:(?!\1).)+)\1/.exec(order)?.[2];
    const cwd = from(from('', dir), goesTo(args ? line.split(PATCH)[0] : order)), files = [...line.matchAll(/\*\*\* (?:Update|Add|Delete) File: (.+?)(?:\\n|\n|$)/g)].map((m) => from(cwd, m[1].trim()));
    return [{ paths: files.length ? files : pathsIn(line), cwd, write: files.length > 0 }];
  }
  if (Array.isArray(e.tool_calls)) return callsOf(e).map(({ args: a }) => {
    const base = from('', a.Cwd), file = text(a.TargetFile);
    const named = Object.entries(a).filter(([k, v]) => k !== 'Cwd' && !FREE.test(k) && path.isAbsolute(text(v)) && !v.includes('\n')).map(([, v]) => v);
    return { paths: file ? [from(base, file)] : named.length ? named : pathsIn(a.CommandLine), cwd: from(base, goesTo(a.CommandLine)), write: !!file };
  });
  return [];
}

// In which copy it works: { id, name, branch }, or null if it is the main one.
// root: the folder of its project · was: the id of the copy it was in the time before ('' is the main one)
export function workingCopy(entries, cwd, root, was = null) {
  const inside = (p) => p === root || p.startsWith(root + path.sep);
  // a copy of the project, or of a repository inside it: the copy · its main folder: '' · somewhere else: undefined
  const place = (p) => { if (typeof p !== 'string' || !path.isAbsolute(p)) return undefined; const c = copyOf(p); return c ? (inside(c.main) || inside(c.id) ? c : undefined) : inside(path.normalize(p)) ? '' : undefined; };
  const score = new Map(), home = place(cwd);
  let k = 0;
  for (let i = entries.length - 1; i >= 0 && k < CALLS; i--) {
    for (const t of touched(entries[i], cwd).reverse()) {
      if (k >= CALLS) break;
      const at = t.paths.map(place).filter((x) => x !== undefined), c = at.find(Boolean) ?? (at.length ? '' : place(t.cwd || cwd));
      if (c === undefined) continue;
      const id = c ? c.id : '', s = score.get(id) || { c, n: 0 };
      s.n += (t.write ? WRITES : 1) * FADE ** k++; score.set(id, s);
    }
  }
  let best = { c: home || '', n: 0 };
  for (const s of score.values()) if (s.n > best.n) best = s;
  const old = was != null && score.get(was);
  if (old && old !== best && best.n < old.n * CLEAR) best = old;
  return best.c ? { id: best.c.id, name: best.c.name, branch: best.c.branch } : null;
}
