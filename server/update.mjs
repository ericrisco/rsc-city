// New versions: asks npm which one is the last, and changes to it only when you press the button.
// It can be turned off, in the page or with --no-updates.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HOME_DIR, asksForUpdates, askForUpdates } from './state.mjs';
import { workingNow } from './agents.mjs';
import { cleanEnv } from './env.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const REGISTRY = (process.env.RSC_CITY_REGISTRY || 'https://registry.npmjs.org').replace(/\/+$/, '');
const NEVER = process.argv.includes('--no-updates');
const HOUR = 3600e3, DAY = 24 * HOUR;
const started = Date.now();

// only what npx downloaded can be changed from here: a copy of yours may have your changes
const kind = /[\\/]_npx[\\/]/.test(ROOT) ? 'npx' : fs.existsSync(path.join(ROOT, '.git')) ? 'clone' : 'installed';

const NUMBER = /^\d+\.\d+\.\d+$/;
export function newer(a, b) {
  if (!NUMBER.test(a) || !NUMBER.test(b)) return false;
  const [x, y] = [a, b].map((v) => v.split('.').map(Number));
  const i = x.findIndex((n, k) => n !== y[k]);
  return i >= 0 && x[i] > y[i];
}

// ---------- asking ----------
let latest = null, next = 0, asking = null;
const on = () => !NEVER && asksForUpdates();

function ask() {
  if (!on() || Date.now() < next) return asking;
  next = Date.now() + HOUR; // if it fails, not before an hour
  asking = fetch(`${REGISTRY}/rsc-city/latest`, { signal: AbortSignal.timeout(5000) })
    .then((r) => (r.ok ? r.json() : null))
    .then((p) => { if (NUMBER.test(p?.version)) { latest = { version: p.version, news: texts(p.news) }; next = Date.now() + DAY; } })
    .catch(() => { /* no connection: it will ask again */ })
    .finally(() => { asking = null; });
  return asking;
}
// what the new version brings, in each language: a few short lines, whatever arrives
function texts(news) {
  const out = {};
  for (const l of ['en', 'es']) if (Array.isArray(news?.[l])) out[l] = news[l].filter((t) => typeof t === 'string').slice(0, 6).map((t) => t.slice(0, 200));
  return out;
}

const available = () => on() && !!latest && newer(latest.version, version);
export async function updateInfo() {
  await ask();
  return { version, started, kind, on: on(), locked: NEVER, latest: (on() && latest?.version) || '', newer: available(), news: latest?.news || {}, phase, error, working: workingNow() };
}

// ---------- changing ----------
let phase = 'idle'; // → downloading → waiting (for the agents launched from here) → the other version
let error = '', now = false, timer = null, turn = 0, npx = null;
let handOver = null;
export const onHandOver = (fn) => { handOver = fn; }; // index.mjs knows how to close and start the other one

export function stopUpdate() {
  turn++; // whatever was going on is left behind
  clearInterval(timer);
  phase = 'idle'; now = false;
  if (!npx) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(npx.pid), '/T', '/F'], { stdio: 'ignore' }).on('error', () => {});
  else npx.kill();
  npx = null;
}

export async function updateAction(action) {
  error = '';
  if (action === 'on') { askForUpdates(true); next = 0; }
  if (action === 'off') askForUpdates(false);
  if (action === 'off' || action === 'cancel') stopUpdate();
  if (action === 'start' || action === 'now') {
    if (!available()) throw new Error('There is no newer version');
    if (kind !== 'npx' || !handOver) throw new Error('This copy is not updated from here');
    now = action === 'now';
    if (phase === 'idle') change(latest.version);
  }
  return updateInfo();
}

async function change(to) {
  const mine = ++turn; // cancelling, or starting again, leaves this one behind
  let entry;
  phase = 'downloading';
  try { entry = await download(to); } catch (err) {
    if (mine !== turn) return;
    console.error(`[rsc-city] could not download version ${to}: ${err.message}`);
    phase = 'idle'; error = 'Could not download it. Nothing has changed.';
    return;
  }
  if (mine !== turn) return;
  phase = 'waiting';
  const go = () => {
    if (workingNow() && !now) return;
    clearInterval(timer);
    // updated with the city open: from here nothing could be started, neither the new one nor this one
    if (!fs.existsSync(process.execPath)) { phase = 'idle'; error = 'Node.js is no longer where it was. Close the city and open it again.'; return; }
    handOver(entry);
  };
  timer = setInterval(go, 500);
  go();
}

// It is downloaded, and run once, with this city still open: if anything fails, nothing has been lost.
function download(to) {
  return new Promise((ok, ko) => {
    fs.mkdirSync(HOME_DIR, { recursive: true }); // from a folder of its own: a project may have its own npm settings
    const args = ['-y', '--ignore-scripts', '--no-audit', '--no-update-notifier', `--registry=${REGISTRY}`, `rsc-city@${to}`, '--where'];
    const child = spawn('npx', args, { cwd: HOME_DIR, env: cleanEnv(), stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32', timeout: 180_000 });
    npx = child;
    let out = '';
    child.stdout?.on('data', (c) => { out += c; });
    child.on('error', ko);
    child.on('close', (code) => {
      if (npx === child) npx = null;
      try {
        if (code) throw new Error(`npx ended with code ${code}`);
        const it = JSON.parse(out.trim().split('\n').at(-1));
        if (it.version !== to || !path.isAbsolute(it.entry) || !fs.existsSync(it.entry)) throw new Error('npx brought another version');
        ok(it.entry);
      } catch (err) { ko(err); }
    });
  });
}
