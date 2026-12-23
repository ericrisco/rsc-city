#!/usr/bin/env node
// Local server: serves the city (dist/) and the state of the agents.
// Listens only on 127.0.0.1: your sessions do not leave your computer.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import { handleApi, injectToken, admit, plain, failed } from './api.mjs';
import { stopAll } from './agents.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', 'dist');
const args = process.argv.slice(2);
const argVal = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const PORT = Number(argVal('--port', process.env.RSC_CITY_PORT || 4317));
const { version } = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8'));
const HOST = '127.0.0.1'; // no option to change it: whoever reaches the city can give orders to your agents

if (args.includes('--help') || args.includes('-h')) {
  console.log(`rsc-city — watch your Claude Code and Codex agents at work in a 3D city

Usage: npx rsc-city [--port 4317] [--no-open]

  --port N     local port (4317 by default)
  --no-open    do not open the browser
  --version    say which version this is

Reads ~/.claude/projects and ~/.codex/sessions. It only writes when you ask it to
(sending a message to an agent, deleting it to the trash in ~/.rsc-city/trash).
Demo mode without agents: open http://localhost:${PORT}/?demo`);
  process.exit(0);
}

if (args.includes('--version') || args.includes('-v')) {
  console.log(version);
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

async function serve(req, res) {
  if (!admit(req, res)) return;
  if (await handleApi(req, res)) return;
  const url = new URL(req.url, 'http://localhost');
  let file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)));
  if (file !== DIST && !file.startsWith(DIST + path.sep)) { plain(res, 403, 'Outside the city'); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  if (file.endsWith('index.html')) {
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' });
    res.end(injectToken(fs.readFileSync(file, 'utf8')));
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  pipeline(fs.createReadStream(file), res, () => {}); // closes the file even if the download is cut
}

for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stopAll(); process.exit(0); });

const url = `http://localhost:${PORT}`;
function openBrowser() {
  if (args.includes('--no-open')) return;
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
  exec(`${cmd} ${url}`);
}

// Starting it twice is normal with npx: if what holds the port is a city, that one is shown.
server.on('error', async (err) => {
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
});
