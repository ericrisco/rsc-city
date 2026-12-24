// Google Antigravity: where the app, its IDE and its terminal program (agy) keep the conversations, what each line of their
// logs says, and how the terminal program is found and started. Read-only: it writes nothing in the folders of Antigravity.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HOME = os.homedir();
const OTHER = process.env.RSC_CITY_ANTIGRAVITY_DIR; // for the tests: nothing of yours is read or started
export const ANTIGRAVITY_DIR = OTHER || path.join(HOME, '.gemini');
const HOUSES = ['antigravity', 'antigravity-ide', 'antigravity-cli'].map((d) => path.join(ANTIGRAVITY_DIR, d));
const ID = /^[\w-]{8,80}$/;

// ---------- its terminal program ----------
export const GUIDE = 'https://antigravity.google/docs/cli/getting-started';
export const INSTALL = process.platform === 'win32' ? 'irm https://antigravity.google/cli/install.ps1 | iex' : 'curl -fsSL https://antigravity.google/cli/install.sh | bash';
// The app leaves it in a folder of its own that is not in the PATH, so it is also looked for there.
export function findAgy(env = process.env) {
  const name = process.platform === 'win32' ? 'agy.exe' : 'agy';
  const dirs = [...String(env.PATH || env.Path || '').split(path.delimiter), path.join(ANTIGRAVITY_DIR, 'bin')];
  if (!OTHER) dirs.push(path.join(HOME, '.local', 'bin'), ...(env.LOCALAPPDATA ? [path.join(env.LOCALAPPDATA, 'agy', 'bin')] : []));
  for (const d of dirs) {
    if (!d || !path.isAbsolute(d)) continue;
    const f = path.join(d, name);
    try { fs.accessSync(f, fs.constants.X_OK); if (fs.statSync(f).isFile()) return f; } catch { /* not here */ }
  }
  return '';
}
// what you type to open it: its name if the terminal finds it, or where it is
export function signIn() { const f = findAgy(), dirs = String(process.env.PATH || '').split(path.delimiter); return !f || dirs.includes(path.dirname(f)) ? 'agy' : /\s/.test(f) ? `"${f}"` : f; }
// what the page needs to tell you how to install it; null if you have it
export const missingAgy = () => (findAgy() ? null : { command: INSTALL, guide: GUIDE });

// ---------- its logs ----------
const logsIn = (house, id) => path.join(house, 'brain', id, '.system_generated', 'logs');
const stat = (f) => { try { return fs.statSync(f); } catch { return null; } };
// the compact one says how it is going; the full one, everything. A conversation can be in two houses: the one that moved last
export function logOf(id, full = false) {
  if (!ID.test(id || '')) return null;
  let best = null;
  for (const house of HOUSES) {
    const f = path.join(logsIn(house, id), 'transcript.jsonl'), st = stat(f);
    if (st && (!best || st.mtimeMs > best.st.mtimeMs)) best = { house, file: f, st };
  }
  if (!best) return null;
  const whole = path.join(logsIn(best.house, id), 'transcript_full.jsonl');
  return full && stat(whole) ? whole : full ? best.file : best;
}
export async function conversations() {
  const ids = new Set();
  for (const house of HOUSES) for (const e of await fsp.readdir(path.join(house, 'brain'), { withFileTypes: true }).catch(() => [])) if (e.isDirectory() && ID.test(e.name)) ids.add(e.name);
  return [...ids].map((id) => ({ id, ...logOf(id) })).filter((x) => x.file);
}

// ---------- what its database adds: the folder, the title and whether it is still at it ----------
const COLUMNS = 'conversation_id, title, workspace_uris, status, not_fully_idle, killed, parent_conversation_id, last_modified_time';
let Sqlite; // Node has it from 22.13 on; undefined: not looked at yet
async function sqlite() {
  if (Sqlite !== undefined) return Sqlite;
  const warn = process.emitWarning;
  process.emitWarning = (w, ...a) => { if (!/SQLite/i.test(String(w?.message || w))) warn.call(process, w, ...a); }; // "it is experimental": not for you
  try { const m = await import('node:sqlite'); Sqlite = m.DatabaseSync || m.Database || null; } catch { Sqlite = null; }
  setImmediate(() => { process.emitWarning = warn; });
  return Sqlite;
}
// It opens for reading without leaving anything next to it? With a log of its own (WAL) and nobody using it, SQLite would create two files
async function quiet(file) {
  const fh = await fsp.open(file, 'r'), b = Buffer.alloc(20);
  try { await fh.read(b, 0, 20, 0); } finally { await fh.close(); }
  return b[18] !== 2 || (!!stat(file + '-wal') && !!stat(file + '-shm'));
}
async function query(file, ours = false) { // ours: a copy, which can be written
  const sql = `select ${COLUMNS} from conversation_summaries`, Db = await sqlite();
  if (Db) { const db = new Db(file, { readOnly: true }); try { return db.prepare(sql).all(); } finally { db.close(); } }
  const out = await new Promise((ok, ko) => { execFile('sqlite3', [...(ours ? [] : ['-readonly']), '-json', file, sql], { timeout: 4000, maxBuffer: 32e6 }, (e, o) => (e ? ko(e) : ok(o))).stdin?.end(); });
  return out.trim() ? JSON.parse(out) : [];
}
export function foldersOf(uris) {
  let l = null;
  try { l = [JSON.parse(uris)].flat().filter((u) => typeof u === 'string' && u.startsWith('file://')); } catch { /* loose, with something in between */ }
  return [...new Set((l?.length ? l : String(uris || '').match(/file:\/\/[^\s"',;\]]+/g) || []).flatMap((u) => { try { return [fileURLToPath(u).replace(/(.)[\\/]+$/, '$1')]; } catch { return []; } }))];
}
const read = new Map(); // database → { stamp, rows }
async function rowsOf(house) {
  const file = path.join(house, 'conversation_summaries.db'), st = stat(file);
  if (!st) return new Map();
  const wal = stat(file + '-wal'), stamp = `${st.mtimeMs}-${st.size}-${wal?.mtimeMs}-${wal?.size}`, had = read.get(house);
  if (had?.stamp === stamp) return had.rows;
  let list = null;
  try { if (await quiet(file)) list = await query(file); } catch { /* the copy, then */ }
  if (!list) {
    const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'rsc-city-agy-')).catch(() => null);
    if (tmp) try {
      const copy = path.join(tmp, 'c.db');
      await fsp.copyFile(file, copy);
      if (wal) await fsp.copyFile(file + '-wal', copy + '-wal');
      if (Sqlite) { const db = new Sqlite(copy); try { list = db.prepare(`select ${COLUMNS} from conversation_summaries`).all(); } finally { db.close(); } } else list = await query(copy, true);
    } catch { /* no way to read it: the logs still say something */ } finally { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); }
  }
  const rows = list ? new Map(list.map((r) => [r.conversation_id, {
    title: String(r.title || ''), folders: foldersOf(r.workspace_uris), parent: r.parent_conversation_id || '', killed: !!Number(r.killed),
    idle: /_IDLE$/.test(r.status) && !Number(r.not_fully_idle), at: Date.parse(String(r.last_modified_time).replace(' ', 'T')) || 0,
  }])) : had?.rows || new Map();
  read.set(house, { stamp, rows });
  return rows;
}
export const summaryOf = async (house, id) => (await rowsOf(house)).get(id) || null;

// ---------- what each line says ----------
// A step of the model carries the tools it calls; what they answered comes in the lines after it, in the same order.
const unquote = (v) => { if (typeof v !== 'string') return v; const s = v.trim(); if (!/^["[{]/.test(s)) return v; try { return JSON.parse(s); } catch { return v; } };
export const callsOf = (e) => (Array.isArray(e.tool_calls) ? e.tool_calls : []).filter((c) => c && typeof c === 'object')
  .map((c) => ({ name: String(c.name || ''), args: Object.fromEntries(Object.entries(c.args && typeof c.args === 'object' ? c.args : {}).map(([k, v]) => [k, unquote(v)])) }));
const NOTES = /^(SYSTEM_MESSAGE|EPHEMERAL_MESSAGE|CHECKPOINT|CONVERSATION_HISTORY|KNOWLEDGE_\w+|KI_INSERTION|DIRECTORY_RULES|RETRIEVE_MEMORY|SUGGESTED_RESPONSES|USER_SETTINGS\w*)$/;
export const kindOf = (e) => (e.type === 'USER_INPUT' ? (e.source === 'USER_IMPLICIT' ? 'note' : 'user') : e.type === 'PLANNER_RESPONSE' ? 'model' : e.type === 'ERROR_MESSAGE' ? 'error'
  : !e.type || NOTES.test(e.type) || /^SYSTEM/.test(e.source || '') ? 'note' : 'result');
// your message comes with notes of the program around it
export function requestOf(content) {
  const s = String(content || ''), a = s.indexOf('<USER_REQUEST>'), b = s.lastIndexOf('</USER_REQUEST>');
  if (a >= 0 && b > a) return s.slice(a + 14, b).trim();
  return /^\s*<[A-Z_]+>/.test(s) ? '' : s.trim();
}
const text = (x) => (typeof x === 'string' ? x : x == null ? '' : JSON.stringify(x));

// with the names Claude Code gives them, so that the city says the same of everybody
export function asClaude({ name, args: a }) {
  const file = a.AbsolutePath || a.TargetFile || a.Path || a.File || '';
  switch (name) {
    case 'view_file': case 'read_file': case 'view_file_outline': case 'view_code_item': return ['Read', { file_path: file }];
    case 'edit_file': case 'replace_file_content': case 'multi_replace_file_content': return ['Edit', { file_path: file }];
    case 'write_to_file': case 'write_file': return ['Write', { file_path: file }];
    case 'run_command': return ['Bash', { description: text(a.toolSummary), command: text(a.CommandLine) }];
    case 'grep_search': case 'code_search': return ['Grep', { pattern: text(a.Query) }];
    case 'find_by_name': return ['Glob', { pattern: text(a.Pattern) }];
    case 'list_dir': return ['Glob', { pattern: path.basename(text(a.DirectoryPath || a.Path)) }];
    case 'search_web': return ['WebSearch', { query: text(a.query || a.Query) }];
    case 'read_url_content': return ['WebFetch', {}];
    case 'invoke_subagent': case 'browser_subagent': return ['Agent', { description: text(a.toolSummary || a.TaskName || a.Task || a.Prompt) }];
    case 'ask_question': case 'ask_user': case 'notify_user': return ['AskUserQuestion', {}];
    default: return [name, {}];
  }
}
export const asksYou = (c) => asClaude(c)[0] === 'AskUserQuestion';
const lines = (s, sign) => { const l = String(s ?? '').split('\n'); if (l.at(-1) === '') l.pop(); return l.map((x) => sign + x); };
// the files a call changes, from what it asks for
export function changesOf({ name, args: a }) {
  const file = text(a.TargetFile || a.Path || a.AbsolutePath);
  if (name === 'write_to_file' || name === 'write_file') return [{ path: file, hunks: [{ old: 1, new: 1, lines: lines(a.CodeContent ?? a.Content, '+') }] }];
  const parts = Array.isArray(a.ReplacementChunks) ? a.ReplacementChunks.filter((x) => x && typeof x === 'object') : a.TargetContent != null || a.ReplacementContent != null ? [a] : [];
  return parts.length ? [{ path: file, hunks: parts.map((x) => ({ ...(x.StartLine > 0 ? { old: +x.StartLine, new: +x.StartLine } : {}), lines: [...lines(x.TargetContent, '-'), ...lines(x.ReplacementContent, '+')] })) }] : [];
}
export function askedOf({ name, args }) {
  if (name === 'run_command') return ['command', text(args.CommandLine)];
  const { toolSummary, toolAction, ...rest } = args, e = Object.entries(rest); // those two are a label for people
  return ['input', e.length === 1 ? text(e[0][1]) : e.length ? JSON.stringify(rest, null, 2) : ''];
}
export const failedStep = (e) => e.status === 'ERROR' || !!e.error;
export const answerOf = (e) => text(e.content) || text(e.error);
