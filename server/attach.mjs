// The files you attach to a message. The browser does not say where a file is on your disk, so the city keeps a copy in its own
// folder and gives the agent the path: it is the one thing Claude Code, Codex and Antigravity all understand, also in a window.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { HOME_DIR, sessionInfo } from './state.mjs';

export const DIR = path.join(HOME_DIR, 'attachments');
export const MAX_BYTES = Number(process.env.RSC_CITY_ATTACH_BYTES || 50 * 1024 * 1024);
export const MAX_FILES = 10;
const KEEP_MS = 30 * 864e5;
const ID = /^[0-9a-f]{16}$/;
const MARK = 'Attached files:';

// a name that is safe on any system, inside quotes and in the options of a program
export function cleanName(name) {
  const s = String(name ?? '').normalize('NFC').split(/[\\/]/).pop().replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}"<>:|?*#,`$%]/gu, '-').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '');
  const ext = s.match(/\.[A-Za-z0-9]{1,15}$/)?.[0] || '';
  let stem = [...s.slice(0, s.length - ext.length)];
  while (Buffer.byteLength(stem.join('')) > 130) stem.pop();
  stem = stem.join('').replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem.split('.')[0].trim())) stem = '-' + stem; // Windows keeps these for itself
  return stem + ext || 'file';
}

// the browser always says how much a file weighs, and Node does not let more than that through
export async function save(req, name) {
  const size = Number(req.headers['content-length'] ?? NaN);
  if (!(size <= MAX_BYTES)) { req.resume(); throw new Error('That file is too big: 50 MB at most'); }
  const id = crypto.randomBytes(8).toString('hex'), clean = cleanName(name), dir = path.join(DIR, id);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    await pipeline(req, fs.createWriteStream(path.join(dir, clean), { flags: 'wx', mode: 0o600 }));
  } catch {
    fs.rmSync(dir, { recursive: true, force: true }); // whole or not at all
    throw new Error('The file could not be saved');
  }
  return { id, name: clean };
}

// where it is, if it is one of ours and still there
export function find({ id, name } = {}) {
  if (typeof id !== 'string' || !ID.test(id) || typeof name !== 'string' || !name || /^\.+$|[\\/:\p{Cc}]/u.test(name)) return null;
  const file = path.join(DIR, id, name);
  try { return fs.lstatSync(file).isFile() ? file : null; } catch { return null; }
}

// The folders of what you attached in a session, with the new ones: it needs leave to read them, also when you ask about them further on
export function foldersOf(id, files = []) {
  const before = (id && sessionInfo(id)?.attached) || [];
  return [...new Set([...before.filter((d) => fs.existsSync(d)), ...files.map((f) => path.dirname(f))])].slice(-30);
}

// ---------- what the agent reads ----------
// Claude Code opens by itself what goes with @; the others open the path when they need it
export function compose(provider, text, files) {
  if (!files.length) return text;
  return [text.trimEnd(), [MARK, ...files.map((f) => (provider === 'claude' ? `@"${f}"` : f))].join('\n')].filter(Boolean).join('\n\n');
}
// and the other way round: a message of a log, without that list
export function apart(text) {
  const s = String(text ?? ''), at = s.lastIndexOf(MARK);
  if (at < 0 || (at > 0 && s[at - 1] !== '\n')) return { text: s, files: [] };
  const files = [];
  for (const l of s.slice(at + MARK.length).split('\n').map((x) => x.trim()).filter(Boolean)) {
    const p = l.replace(/^@?"(.*)"$/, '$1'), [id, name, ...more] = p.startsWith(DIR + path.sep) ? p.slice(DIR.length + 1).split(path.sep) : [];
    if (!ID.test(id || '') || !name || more.length) return { text: s, files: [] }; // you wrote that yourself
    files.push({ id, name });
  }
  return files.length ? { text: s.slice(0, at).trimEnd(), files } : { text: s, files };
}
// for a title. There it can come in a single line, and cut
export function withoutFiles(text) {
  const s = String(text ?? ''), at = s.lastIndexOf(MARK);
  if (at < 0) return s;
  const rest = s.slice(at + MARK.length).trim().replace(/^@?"?/, '');
  const ours = rest.startsWith(DIR + path.sep) && /^[0-9a-f]{16}[\\/]/.test(rest.slice(DIR.length + 1));
  return ours || (rest.endsWith('…') && (DIR + path.sep).startsWith(rest.slice(0, DIR.length + 1).replace(/…$/, ''))) ? s.slice(0, at).trimEnd() || apart(s).files.map((f) => f.name).join(', ') : s;
}

// Codex takes pictures apart, and stops if one is not what it says it is
const MAGIC = [[0x89, 0x50, 0x4e, 0x47], [0xff, 0xd8, 0xff], [0x47, 0x49, 0x46, 0x38]];
export function isPicture(file) {
  const b = Buffer.alloc(12);
  try { const fd = fs.openSync(file, 'r'); try { fs.readSync(fd, b, 0, 12, 0); } finally { fs.closeSync(fd); } } catch { return false; }
  return MAGIC.some((m) => m.every((x, i) => b[i] === x)) || (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP');
}

export function sweepFiles(now = Date.now()) {
  let ids = [];
  try { ids = fs.readdirSync(DIR); } catch { return; } // no folder yet
  for (const id of ids) {
    if (!ID.test(id)) continue;
    const dir = path.join(DIR, id);
    try { if (now - fs.lstatSync(dir).mtimeMs > KEEP_MS) fs.rmSync(dir, { recursive: true, force: true }); } catch { /* another day */ }
  }
}
