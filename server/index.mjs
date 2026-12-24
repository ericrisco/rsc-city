#!/usr/bin/env node
// Local server: serves the city (dist/) and the state of the agents.
// Listens only on 127.0.0.1: your sessions do not leave your computer.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { exec, spawn } from 'node:child_process';
import { handleApi, injectToken, admit, plain, failed, hangUp } from './api.mjs';
import { stopAll } from './agents.mjs';
import { leaveState } from './state.mjs';
import { version, onHandOver, stopUpdate } from './update.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', 'dist');
const args = process.argv.slice(2);
const argVal = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const PORT = Number(argVal('--port', process.env.RSC_CITY_PORT || 4317));
const HOST = '127.0.0.1'; // no option to change it: whoever reaches the city can give orders to your agents

if (args.includes('--help') || args.includes('-h')) {
  console.log(`rsc-city — watch your Claude Code, Codex and Antigravity agents at work in a 3D city

Usage: npx rsc-city [--port 4317] [--no-open] [--no-updates]

  --port N     local port (4317 by default)
  --no-open    do not open the browser
  --no-updates never ask npm whether there is a new version
  --version    say which version this is
  --where      say, as JSON, the version and the file it runs from

Reads ~/.claude/projects and ~/.codex/sessions. It only writes when you ask it to
(sending a message to an agent, deleting it to the trash in ~/.rsc-city/trash).
Demo mode without agents: open http://localhost:${PORT}/?demo`);
  process.exit(0);
}

if (args.includes('--version') || args.includes('-v')) {
  console.log(version);
  process.exit(0);
}

if (args.includes('--where')) {
  console.log(JSON.stringify({ version, entry: fileURLToPath(import.meta.url) }));
  process.exit(0);
}

if (args.some((a) => a === '--host' || a.startsWith('--host='))) {
  console.error(`[rsc-city] --host no longer exists: the city only listens on this computer, because it can give orders to your agents.
To see it from another one, open an SSH tunnel from there: ssh -L ${PORT}:localhost:${PORT} user@this-computer`);
  process.exit(1);
}

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('[rsc-city] dist/ is missing. Run this first: npm run build');
  process.exit(1);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };

const server = http.createServer((req, res) => { serve(req, res).catch((err) => failed(res, err)); });

// no other site can put the page inside its own and take your clicks
const ALONE = { 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" };

async function serve(req, res) {
  if (!admit(req, res)) return;
  if (await handleApi(req, res)) return;
  const url = new URL(req.url, 'http://localhost');
  let file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)));
  if (file !== DIST && !file.startsWith(DIST + path.sep)) { plain(res, 403, 'Outside the city'); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  if (file.endsWith('index.html')) {
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store', ...ALONE });
    res.end(injectToken(fs.readFileSync(file, 'utf8')));
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  pipeline(fs.createReadStream(file), res, () => {}); // closes the file even if the download is cut
}

// ---------- changing to a new version ----------
// The first process keeps the terminal, or the session of the agent that started it, so it stays as a guardian: it starts
// the new version and, if that one does not get to open, the one there was. A later change goes through the same guardian.
const guarded = !!process.send && process.env.RSC_CITY_GUARDED === '1'; // is this one already under it?
delete process.env.RSC_CITY_GUARDED; // the agents launched from here do not inherit it
const START_MS = Number(process.env.RSC_CITY_START_MS || 30_000);
let city = null, leaving = false;

function guard(entry, before) {
  let opened = false, next = '', over = false;
  city = spawn(process.execPath, [entry, ...args.filter((a) => a !== '--no-open'), '--no-open'], { env: { ...process.env, RSC_CITY_GUARDED: '1' }, stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
  const late = setTimeout(() => city.kill('SIGKILL'), START_MS);
  city.on('message', (m) => { if (m?.opened) { opened = true; clearTimeout(late); } if (typeof m?.changeTo === 'string') next = m.changeTo; });
  const ended = (code) => {
    if (over) return;
    over = true;
    clearTimeout(late);
    if (leaving) process.exit(0);
    if (next) { guard(next, entry); return; }
    if (!opened && before) { console.error('[rsc-city] the new version did not start: going back to the one there was'); guard(before); return; }
    process.exit(code ?? 1);
  };
  city.on('exit', ended);
  city.on('error', () => ended(1));
}
onHandOver((entry) => {
  leaveState();
  hangUp();
  stopAll();
  if (guarded) { process.send({ changeTo: entry }, () => process.exit(0)); return; }
  server.close();
  server.closeAllConnections?.();
  guard(entry, fileURLToPath(import.meta.url));
});

function leave(signal) {
  leaving = true;
  if (city) { city.kill(signal); return; }
  stopUpdate();
  stopAll();
  process.exit(0);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => leave(s));
if (guarded) process.on('disconnect', () => leave()); // the guardian is gone, and with it the way to close this one

const url = `http://localhost:${PORT}`;
function openBrowser() {
  if (args.includes('--no-open')) return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
  exec(`${cmd} ${url}`);
}

// Starting it twice is normal with npx: if what holds the port is a city, that one is shown.
server.on('error', async (err) => {
  if (guarded) { console.error(`[rsc-city] ${err.message}`); process.exit(1); } // the guardian knows what to do
  if (err.code !== 'EADDRINUSE') { console.error(`[rsc-city] cannot listen on port ${PORT}: ${err.message}`); process.exit(1); }
  const page = await fetch(`http://${HOST}:${PORT}`, { signal: AbortSignal.timeout(3000) }).then((r) => r.text()).catch(() => '');
  if (page.includes('window.RSC_TOKEN=')) {
    console.log(`\n  RSC City is already open at ${url}\n     (to start this version, ${version}, close that one first)\n`);
    openBrowser();
    return;
  }
  console.error(`[rsc-city] Port ${PORT} is taken by another program. Choose another one: --port ${PORT + 1}`);
  process.exitCode = 1;
});

server.listen(PORT, HOST, () => {
  console.log(`\n  🏙️  RSC City ${version} at ${url}\n     (Ctrl+C to close)\n`);
  openBrowser();
  if (guarded) process.send({ opened: true });
});
