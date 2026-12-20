// Cuenta las líneas de código de un proyecto (decide la altura del edificio).
// Usa los ficheros que git conoce; si no hay git, recorre la carpeta con límites.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';

const CODE_EXT = new Set([
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'go', 'rs', 'java', 'kt', 'kts', 'swift', 'rb', 'php',
  'c', 'h', 'cc', 'cpp', 'hpp', 'cs', 'scala', 'vue', 'svelte', 'astro', 'css', 'scss', 'sass', 'less',
  'html', 'sql', 'sh', 'bash', 'zsh', 'dart', 'lua', 'ex', 'exs', 'erl', 'clj', 'r', 'm', 'mm', 'zig',
  'sol', 'tf', 'graphql', 'proto', 'ps1', 'jl', 'nim', 'elm', 'hs', 'ml', 'fs',
]);
const SKIP = /(^|\/)(node_modules|dist|build|out|vendor|\.next|\.nuxt|coverage|target|__pycache__|\.venv|venv|\.git|\.worktrees)(\/|$)|\.min\.(js|css)$|(-lock|\.lock)$/;
const MAX_FILE = 512 * 1024;
const TTL = 10 * 60_000;

const cache = new Map(); // root → { at, loc, files, running }

function run(cmd, args, opts) {
  return new Promise((resolve) => {
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, timeout: 15000, ...opts }, (err, out) => resolve(err ? null : String(out)));
  });
}

async function listFiles(root) {
  const out = await run('git', ['-C', root, 'ls-files', '-z']);
  if (out) return out.split('\0').filter(Boolean);
  // sin git: recorrido acotado
  const files = [];
  async function walk(dir, depth) {
    if (depth > 6 || files.length > 20000) return;
    let ents = [];
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const rel = path.relative(root, path.join(dir, e.name));
      if (e.name.startsWith('.') || SKIP.test(rel)) continue;
      if (e.isDirectory()) await walk(path.join(dir, e.name), depth + 1);
      else if (e.isFile()) files.push(rel);
    }
  }
  await walk(root, 0);
  return files;
}

async function countLines(file) {
  try {
    const st = await fsp.stat(file);
    if (!st.isFile() || st.size > MAX_FILE) return 0;
    const buf = await fsp.readFile(file);
    let n = 0;
    for (let i = 0; i < buf.length; i++) if (buf[i] === 10) n++;
    return n + (buf.length && buf[buf.length - 1] !== 10 ? 1 : 0);
  } catch { return 0; }
}

async function measure(root) {
  const files = (await listFiles(root)).filter((f) => {
    const ext = f.split('.').pop().toLowerCase();
    return CODE_EXT.has(ext) && !SKIP.test(f);
  });
  let loc = 0;
  const BATCH = 64;
  for (let i = 0; i < files.length; i += BATCH) {
    const parts = await Promise.all(files.slice(i, i + BATCH).map((f) => countLines(path.join(root, f))));
    for (const p of parts) loc += p;
  }
  return { loc, files: files.length };
}

// Devuelve lo último que se sabe y recalcula en segundo plano si toca.
export function linesOfCode(root) {
  const hit = cache.get(root);
  if (!hit || (!hit.running && Date.now() - hit.at > TTL)) {
    const entry = hit || { at: 0, loc: null, files: 0 };
    entry.running = true;
    cache.set(root, entry);
    measure(root).then((r) => {
      Object.assign(entry, r, { at: Date.now(), running: false });
    }).catch(() => { entry.running = false; entry.at = Date.now(); });
  }
  return cache.get(root);
}
