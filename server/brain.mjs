// The "brain" of an RSC project: the Obsidian vault in 02-DOCS.
// Returns the wiki notes and their links to draw the graph.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';

const MAX_NOTES = 700, MAX_FILES = 5000;

export function brainDir(root) {
  const isRsc = fs.existsSync(path.join(root, '.rsc')) || fs.existsSync(path.join(root, '.rsc.json'));
  if (!isRsc) return null;
  const wiki = path.join(root, '02-DOCS', 'wiki');
  if (fs.existsSync(wiki)) return wiki;
  const docs = path.join(root, '02-DOCS');
  return fs.existsSync(docs) ? docs : null;
}

const countCache = new Map();
export function brainSummary(root) {
  const dir = brainDir(root);
  if (!dir) return null;
  const hit = countCache.get(dir);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.v;
  const v = { notes: countMd(dir) };
  countCache.set(dir, { at: Date.now(), v });
  return v;
}

function countMd(dir, depth = 0) {
  if (depth > 6) return 0;
  let n = 0;
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  for (const e of ents) {
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) n += countMd(path.join(dir, e.name), depth + 1);
    else if (e.name.endsWith('.md')) n++;
  }
  return n;
}

async function listMd(dir) {
  const out = [];
  async function walk(d, depth) {
    if (depth > 6 || out.length >= MAX_FILES) return;
    let ents = [];
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full, depth + 1);
      else if (e.name.endsWith('.md') && out.length < MAX_FILES) out.push(full);
    }
  }
  await walk(dir, 0);
  const files = (await Promise.all(out.map(async (file) => { const st = await fsp.stat(file).catch(() => null); return st && { file, mtime: st.mtimeMs, born: st.birthtimeMs }; }))).filter(Boolean);
  if (files.length <= MAX_NOTES) return files;
  // they do not all fit: the ones touched last stay
  const last = new Set([...files].sort((a, b) => b.mtime - a.mtime).slice(0, MAX_NOTES));
  return files.filter((f) => last.has(f));
}

const git = (dir, args) => new Promise((ok) => { execFile('git', ['-C', dir, ...args], { timeout: 5000, maxBuffer: 32e6 }, (err, out) => ok(err ? '' : String(out))); });
const sameName = (p) => p.normalize('NFC'); // on a Mac, the disk and git may write the accents in two ways
// What git knows of each note, by its path inside `dir`: its first and last commit, how many, and whether it has changes since.
async function gitDates(dir) {
  const [log, changed] = await Promise.all([
    git(dir, ['log', '-z', '--no-renames', '--relative', '--name-only', '--format=%x01%ct', '--', '.']),
    git(dir, ['diff', '-z', '--name-only', '--relative', 'HEAD', '--', '.']),
  ]);
  const known = new Map();
  let at = 0;
  for (const raw of log.split('\0')) {
    const t = raw.replace(/^\n/, '');
    if (t[0] === '\x01') { at = t.slice(1) * 1000; continue; }
    if (!t) continue;
    const k = known.get(sameName(t));
    if (k) { k.first = at; k.n++; } else known.set(sameName(t), { first: at, last: at, n: 1 }); // the newest comes first
  }
  for (const p of changed.split('\0')) { const k = known.get(sameName(p)); if (k) k.dirty = true; }
  return known;
}
// When a note was created and when it was last modified, with what the disk and git say.
//   Created: many programs save by writing the file again, and then the disk says it has just been born; some disks do not
//   know (0). Whichever says it is older is right.
//   Modified: a clone or a change of branch also writes the file. If it is as in its last commit but was written later, that
//   is what happened, and the date is that of the commit.
export function datesOf({ born, mtime }, g) {
  const created = Math.min(mtime, born || mtime, g?.first || Infinity);
  const byGit = g && !g.dirty && mtime > g.last + 2000;
  return { created, mtime: !byGit ? mtime : g.n > 1 ? g.last : created };
}

function excerpt(text) {
  const body = text.replace(/^---[\s\S]*?\n---\n?/, '');
  const lines = body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') && !l.startsWith('|') && !l.startsWith('```'));
  const s = lines.slice(0, 3).join(' ').replace(/\[\[([^\]|]+)\|?([^\]]*)\]\]/g, (_, a, b) => b || a).replace(/[*_`>]/g, '');
  return s.length > 220 ? s.slice(0, 219) + '…' : s;
}

export async function brainGraph(root) {
  const dir = brainDir(root);
  if (!dir) return null;
  const [files, known] = await Promise.all([listMd(dir), gitDates(dir)]);
  const notes = [];
  const byBase = new Map();
  const byRel = new Map();
  for (const { file, mtime: written, born } of files) {
    const rel = path.relative(dir, file).replace(/\.md$/, '');
    let text = '';
    try { text = await fsp.readFile(file, 'utf8'); } catch { continue; }
    const { created, mtime } = datesOf({ born, mtime: written }, known.get(sameName(path.relative(dir, file).split(path.sep).join('/'))));
    const fm = text.match(/^---[\s\S]*?\ntitle:\s*["']?(.+?)["']?\s*\n[\s\S]*?---/);
    const h1 = text.match(/^#\s+(.+)$/m);
    const title = (fm?.[1] || h1?.[1] || path.basename(rel)).trim();
    const note = { id: rel, title, folder: rel.includes('/') ? rel.split('/')[0] : '', mtime, created, excerpt: excerpt(text), text, links: [] };
    notes.push(note);
    byRel.set(rel.toLowerCase(), note);
    const b = path.basename(rel).toLowerCase();
    if (!byBase.has(b)) byBase.set(b, note);
  }
  const edges = new Set();
  const out = new Map();
  for (const n of notes) {
    const targets = new Set();
    const mine = new Set();
    out.set(n.id, mine);
    for (const m of n.text.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) targets.add(m[1].trim());
    for (const m of n.text.matchAll(/\]\(([^)\s]+?\.md)(?:#[^)]*)?\)/g)) {
      let t = m[1];
      try { t = decodeURIComponent(t); } catch { /* a stray % in the name: use it as it is */ }
      if (/^https?:/.test(t)) continue;
      targets.add(path.normalize(path.join(path.dirname(n.id), t)).replace(/\.md$/, ''));
    }
    for (const t of targets) {
      const key = t.replace(/\.md$/, '').toLowerCase();
      const target = byRel.get(key) || byBase.get(path.basename(key));
      if (!target || target === n) continue;
      mine.add(target.id);
      const a = n.id < target.id ? n.id : target.id;
      const b = n.id < target.id ? target.id : n.id;
      edges.add(a + '\u0000' + b);
    }
    delete n.text;
  }
  const links = [...edges].map((e) => e.split('\u0000'));
  const degree = new Map();
  for (const [a, b] of links) { degree.set(a, (degree.get(a) || 0) + 1); degree.set(b, (degree.get(b) || 0) + 1); }
  for (const n of notes) n.degree = degree.get(n.id) || 0;
  graphs.set(root, { at: Date.now(), dir, notes, out });
  return { dir, notes, links };
}

const graphs = new Map(); // root → last graph read (for the card of each note)

// Full card of a note: only notes that are in the graph (never arbitrary paths).
export async function noteDetail(root, id) {
  let g = graphs.get(root);
  if (!g || Date.now() - g.at > 60_000) { await brainGraph(root); g = graphs.get(root); }
  if (!g) return null;
  const note = g.notes.find((n) => n.id === id);
  if (!note) return null;
  const file = path.join(g.dir, id + '.md');
  if (!file.startsWith(g.dir + path.sep)) return null;
  let text = '';
  try { text = await fsp.readFile(file, 'utf8'); } catch { return null; }
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?/);
  const props = {};
  if (fm) for (const line of fm[1].split('\n')) { const m = line.match(/^([\w-]+):\s*(.*)$/); if (m && m[2]) props[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
  const byId = new Map(g.notes.map((n) => [n.id, n]));
  const brief = (nid) => { const n = byId.get(nid); return n ? { id: n.id, title: n.title, folder: n.folder } : null; };
  const outgoing = [...(g.out.get(id) || [])].map(brief).filter(Boolean);
  const backlinks = [];
  for (const [from, set] of g.out) if (set.has(id)) backlinks.push(brief(from));
  return {
    id, title: note.title, folder: note.folder, mtime: note.mtime, props,
    body: fm ? text.slice(fm[0].length) : text,
    words: text.split(/\s+/).filter(Boolean).length,
    file, obsidian: 'obsidian://open?path=' + encodeURIComponent(file),
    outgoing, backlinks: backlinks.filter(Boolean),
  };
}
