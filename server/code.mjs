// Counts the lines of code of a project (they decide the size of its zone).
// Counts all the code in the folder, also what git ignores (except dependencies and build output).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';

const CODE_EXT = new Set([
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'go', 'rs', 'java', 'kt', 'kts', 'swift', 'rb', 'php',
  'c', 'h', 'cc', 'cpp', 'hpp', 'cs', 'scala', 'vue', 'svelte', 'astro', 'css', 'scss', 'sass', 'less',
  'html', 'sql', 'sh', 'bash', 'zsh', 'dart', 'lua', 'ex', 'exs', 'erl', 'clj', 'r', 'm', 'mm', 'zig',
  'sol', 'tf', 'graphql', 'proto', 'ps1', 'jl', 'nim', 'elm', 'hs', 'ml', 'fs',
]);
// Folders that are NOT the project's code: installed dependencies, build output and caches.
// Everything else counts, also what is in .gitignore.
const SKIP_DIR = new Set([
  'node_modules', 'bower_components', 'jspm_packages', 'vendor', 'Pods', 'Carthage', 'DerivedData',
  'dist', 'build', 'out', '.next', '.nuxt', '.output', '.svelte-kit', '.turbo', '.cache', '.parcel-cache',
  'coverage', 'target', '__pycache__', '.venv', 'venv', 'env', '.tox', 'site-packages', '.mypy_cache',
  '.pytest_cache', '.gradle', '.dart_tool', '.git', '.worktrees', '.idea', '.vscode',
  'tmp', 'temp', '.tmp', 'backups', '.backups', 'Library', 'Applications',
]);
const SKIP_FILE = /\.min\.(js|css)$|\.bundle\.js$|(-lock|\.lock)\.?\w*$/;
const MAX_FILE = 512 * 1024;
const MAX_FILES = 80000;
const TTL = 10 * 60_000;

const cache = new Map(); // root → { at, loc, tracked, ignored, files, running }

function run(cmd, args, opts) {
  return new Promise((resolve) => {
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024, timeout: 15000, ...opts }, (err, out) => resolve(err ? null : String(out)));
  });
}

// Walks the whole folder (without looking at .gitignore), skipping only dependencies and build output.
async function walkCode(root) {
  const files = [];
  async function walk(dir, depth) {
    if (depth > 14 || files.length >= MAX_FILES) return;
    let ents = [];
    try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      if (e.isDirectory()) {
        if (SKIP_DIR.has(e.name) || e.name.endsWith('.egg-info')) continue;
        // a nested git repo is another project: it does not count here
        if (depth > 0 && e.name !== '.claude' && fs.existsSync(path.join(dir, e.name, '.git'))) continue;
        await walk(path.join(dir, e.name), depth + 1);
      } else if (e.isFile()) {
        const ext = e.name.split('.').pop().toLowerCase();
        if (CODE_EXT.has(ext) && !SKIP_FILE.test(e.name)) files.push(path.relative(root, path.join(dir, e.name)));
      }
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
  const [files, tracked] = await Promise.all([
    walkCode(root),
    run('git', ['-C', root, 'ls-files', '-z']).then((o) => new Set(o ? o.split('\0').filter(Boolean) : [])),
  ]);
  let loc = 0;
  let inGit = 0;
  const BATCH = 64;
  for (let i = 0; i < files.length; i += BATCH) {
    const slice = files.slice(i, i + BATCH);
    const parts = await Promise.all(slice.map((f) => countLines(path.join(root, f))));
    parts.forEach((n, j) => { loc += n; if (tracked.has(slice[j])) inGit += n; });
  }
  return { loc, tracked: inGit, ignored: loc - inGit, files: files.length };
}

// Returns the last known value and recounts in the background when it is due.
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
