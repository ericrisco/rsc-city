#!/usr/bin/env node
// Servidor local: sirve la ciudad (dist/) y el estado de los agentes.
// Solo escucha en 127.0.0.1: tus sesiones no salen de tu ordenador.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';
import { handleApi, injectToken } from './api.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(here, '..', 'dist');
const args = process.argv.slice(2);
const argVal = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const PORT = Number(argVal('--port', process.env.RSC_CITY_PORT || 4317));
const HOST = argVal('--host', '127.0.0.1');

if (args.includes('--help') || args.includes('-h')) {
  console.log(`rsc-city — ve a tus agentes de Claude Code y Codex trabajando en una ciudad 3D

Uso: npx rsc-city [--port 4317] [--no-open]

  --port N     puerto local (por defecto 4317)
  --no-open    no abrir el navegador
  --host H     dirección en la que escuchar (por defecto 127.0.0.1)

Lee ~/.claude/projects y ~/.codex/sessions. Solo escribe cuando tú lo pides
(mandar un mensaje a un agente, borrarlo a la papelera ~/.rsc-city/papelera).
Modo demo sin agentes: abre http://localhost:${PORT}/?demo`);
  process.exit(0);
}

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('[rsc-city] Falta dist/. Ejecuta antes: npm run build');
  process.exit(1);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };

const server = http.createServer(async (req, res) => {
  if (await handleApi(req, res)) return;
  const url = new URL(req.url, 'http://localhost');
  let file = path.normalize(path.join(DIST, decodeURIComponent(url.pathname)));
  if (!file.startsWith(DIST)) { res.writeHead(403); res.end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html');
  if (file.endsWith('index.html')) {
    res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' });
    res.end(injectToken(fs.readFileSync(file, 'utf8')));
    return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`\n  🏙️  RSC City en ${url}\n     (Ctrl+C para cerrar)\n`);
  if (!args.includes('--no-open')) {
    const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start ""' : 'xdg-open';
    exec(`${cmd} ${url}`);
  }
});
