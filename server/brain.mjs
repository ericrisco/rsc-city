// El «cerebro» de un proyecto RSC: el vault de Obsidian en 02-DOCS.
// Devuelve las notas de la wiki y sus enlaces para dibujar el grafo.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const MAX_NOTES = 700;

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
    if (depth > 6 || out.length >= MAX_NOTES) return;
    let ents = [];
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.name.startsWith('.')) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) await walk(full, depth + 1);
      else if (e.name.endsWith('.md') && out.length < MAX_NOTES) out.push(full);
    }
  }
  await walk(dir, 0);
  return out;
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
  const files = await listMd(dir);
  const notes = [];
  const byBase = new Map();
  const byRel = new Map();
  for (const file of files) {
    const rel = path.relative(dir, file).replace(/\.md$/, '');
    let text = '';
    let mtime = 0;
    try {
      text = await fsp.readFile(file, 'utf8');
      mtime = (await fsp.stat(file)).mtimeMs;
    } catch { continue; }
    const fm = text.match(/^---[\s\S]*?\ntitle:\s*["']?(.+?)["']?\s*\n[\s\S]*?---/);
    const h1 = text.match(/^#\s+(.+)$/m);
    const title = (fm?.[1] || h1?.[1] || path.basename(rel)).trim();
    const note = { id: rel, title, folder: rel.includes('/') ? rel.split('/')[0] : '', mtime, excerpt: excerpt(text), text, links: [] };
    notes.push(note);
    byRel.set(rel.toLowerCase(), note);
    const b = path.basename(rel).toLowerCase();
    if (!byBase.has(b)) byBase.set(b, note);
  }
  const edges = new Set();
  for (const n of notes) {
    const targets = new Set();
    for (const m of n.text.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) targets.add(m[1].trim());
    for (const m of n.text.matchAll(/\]\(([^)\s]+?\.md)(?:#[^)]*)?\)/g)) {
      const t = decodeURIComponent(m[1]);
      if (/^https?:/.test(t)) continue;
      targets.add(path.normalize(path.join(path.dirname(n.id), t)).replace(/\.md$/, ''));
    }
    for (const t of targets) {
      const key = t.replace(/\.md$/, '').toLowerCase();
      const target = byRel.get(key) || byBase.get(path.basename(key));
      if (!target || target === n) continue;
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
  return { dir, notes, links };
}
