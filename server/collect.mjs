// Lee los registros que Claude Code y Codex escriben en disco y los convierte
// en un estado de ciudad: proyectos (edificios) y agentes (personas).
// Solo lectura. No toca nada de los agentes.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { isHidden } from './state.mjs';
import { linesOfCode } from './code.mjs';
import { brainSummary } from './brain.mjs';

const HOME = os.homedir();
const CLAUDE_DIR = process.env.RSC_CITY_CLAUDE_DIR || path.join(HOME, '.claude', 'projects');
const CODEX_DIR = process.env.RSC_CITY_CODEX_DIR || path.join(HOME, '.codex', 'sessions');

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const RULES = {
  homeAfterMs: 8 * HOUR,        // sin actividad 8 h → se va a casa
  showWindowMs: 3 * DAY,        // agentes visibles: los de los últimos 3 días
  importanceWindowMs: 30 * DAY, // tamaño del edificio: actividad de 30 días
  stalledWorkMs: 20 * MIN,      // "trabajando" sin escribir nada en 20 min → se da por parado
  pendingToolMs: 3 * HOUR,      // pero si espera a que acabe una herramienta (un comando largo, un subagente), aguanta más
  subagentLiveMs: 20 * MIN,     // un subagente cuenta como vivo mientras trabaja (aunque tarde en escribir)
};

const IGNORED_PREFIXES = ['/private/tmp', '/tmp', '/private/var', '/var/folders',
  path.join(HOME, '.claude'), path.join(HOME, '.codex')];

// ---------- utilidades de fichero ----------

async function readTail(file, bytes = 384 * 1024) {
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    await fh.read(buf, 0, buf.length, start);
    let text = buf.toString('utf8');
    if (start > 0) text = text.slice(text.indexOf('\n') + 1);
    return parseLines(text);
  } finally {
    await fh.close();
  }
}

async function readHead(file, bytes = 96 * 1024) {
  const fh = await fsp.open(file, 'r');
  try {
    const buf = Buffer.alloc(bytes);
    const { bytesRead } = await fh.read(buf, 0, bytes, 0);
    let text = buf.subarray(0, bytesRead).toString('utf8');
    const cut = text.lastIndexOf('\n');
    if (bytesRead === bytes && cut > 0) text = text.slice(0, cut);
    return parseLines(text);
  } finally {
    await fh.close();
  }
}

function parseLines(text) {
  const out = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* línea a medias */ }
  }
  return out;
}

async function safeReaddir(dir) {
  try { return await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
}

async function safeStat(p) {
  try { return await fsp.stat(p); } catch { return null; }
}

// ---------- carpeta → proyecto ----------

const rootCache = new Map();

function projectRoot(cwd) {
  if (!cwd) return null;
  if (rootCache.has(cwd)) return rootCache.get(cwd);
  let p = cwd;
  for (const marker of ['/.worktrees/', '/.claude/worktrees/', '/.git/']) {
    const i = p.indexOf(marker);
    if (i > 0) p = p.slice(0, i);
  }
  let root = p;
  let cur = p;
  while (cur && cur !== '/' && cur !== HOME) {
    if (fs.existsSync(path.join(cur, '.git'))) { root = cur; break; }
    cur = path.dirname(cur);
  }
  rootCache.set(cwd, root);
  return root;
}

function ignoredCwd(cwd) {
  if (!cwd) return true;
  if (cwd === HOME || cwd === '/') return true;
  return IGNORED_PREFIXES.some((p) => cwd.startsWith(p));
}

// ---------- descripción de lo que hace ----------

const base = (p) => (p ? path.basename(String(p)) : '');
const clip = (s, n = 70) => {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

export function describeTool(name, input = {}) {
  switch (name) {
    case 'Read': return `Leyendo ${base(input.file_path)}`;
    case 'Edit': case 'MultiEdit': return `Editando ${base(input.file_path)}`;
    case 'Write': return `Escribiendo ${base(input.file_path)}`;
    case 'NotebookEdit': return `Editando ${base(input.notebook_path)}`;
    case 'Bash': return input.description ? clip(input.description, 60) : `Terminal: ${clip(input.command, 50)}`;
    case 'Grep': return `Buscando «${clip(input.pattern, 30)}»`;
    case 'Glob': return `Buscando ficheros ${clip(input.pattern, 30)}`;
    case 'WebSearch': return `Buscando en internet: ${clip(input.query, 40)}`;
    case 'WebFetch': return 'Leyendo una web';
    case 'Agent': case 'Task': return `Delegando: ${clip(input.description, 45)}`;
    case 'TodoWrite': return 'Organizando tareas';
    case 'Skill': return `Usando la skill ${clip(input.skill, 30)}`;
    case 'AskUserQuestion': return 'Te está haciendo una pregunta';
    case 'ExitPlanMode': return 'Espera que apruebes su plan';
    default:
      if (name?.startsWith('mcp__')) return `Usando ${name.split('__')[1]}`;
      return name ? `Usando ${name}` : 'Trabajando';
  }
}

export function describeCodexCall(name, args) {
  // Codex reciente: una sola herramienta «exec» que ejecuta código y llama a tools.X(...)
  if (name === 'exec' && typeof args === 'string' && /tools\./.test(args)) return describeCodexCode(args);
  let a = {};
  try { a = typeof args === 'string' ? JSON.parse(args) : args || {}; } catch { a = {}; }
  if (name === 'shell' || name === 'exec_command' || name === 'shell_command') {
    const cmd = Array.isArray(a.command) ? a.command.join(' ') : a.command || a.cmd;
    return `Terminal: ${clip(cmd, 50)}`;
  }
  if (name === 'apply_patch') return 'Editando código';
  if (name === 'update_plan') return 'Organizando tareas';
  if (name === 'web_search') return 'Buscando en internet';
  return name ? `Usando ${name}` : 'Trabajando';
}

function describeCodexCode(code) {
  const calls = [...code.matchAll(/tools\.([A-Za-z0-9_]+)\s*\(/g)].map((m) => m[1]);
  const first = calls.find((c) => !/^(clock__|ts$|test$)/.test(c)) || calls[0] || '';
  if (/request_user_input|send_user_message_question/.test(first)) return 'Te ha hecho una pregunta';
  if (first === 'apply_patch') {
    const f = code.match(/\*\*\* (?:Update|Add|Delete) File: ([^\n\\]+)/);
    return f ? `Editando ${clip(path.basename(f[1].trim()), 40)}` : 'Editando código';
  }
  if (first === 'exec_command' || first === 'shell') {
    const c = code.match(/(?:cmd|command)\s*:\s*(?:\[\s*)?(["'`])((?:\\.|(?!\1).)*)\1/);
    return `Terminal: ${clip(c ? c[2].replace(/\\n/g, ' ') : '', 50)}`;
  }
  if (first === 'write_stdin') return 'Escribiendo en la terminal';
  if (first === 'update_plan') return 'Organizando tareas';
  if (first === 'web_search' || first === 'search') return 'Buscando en internet';
  if (first === 'view_image') return 'Mirando una imagen';
  if (first.startsWith('mcp__')) { const [, srv, tool] = first.split('__'); return `Usando ${tool || srv} (${srv})`; }
  return first ? `Usando ${first}` : 'Ejecutando código';
}

const ASKS_USER = new Set(['AskUserQuestion', 'ExitPlanMode']);

function lastText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const t = content.filter((c) => c.type === 'text' || c.type === 'output_text' || c.type === 'input_text').map((c) => c.text);
  return t.join('\n');
}

// Un mensaje que acaba preguntando algo = está esperando a la persona.
function endsAsking(text) {
  const lines = String(text || '').trim().split('\n').map((l) => l.trim()).filter(Boolean);
  const last = lines.at(-1) || '';
  return /[?？]\s*\**\s*$/.test(last);
}

// ---------- Claude Code ----------

function claudeState(entries) {
  let title = '', prompt = '', cwd = '', branch = '', model = '';
  for (const e of entries) {
    if (e.type === 'ai-title' && e.aiTitle) title = e.aiTitle;
    if (e.type === 'last-prompt' && e.lastPrompt) prompt = e.lastPrompt;
    if (e.cwd) cwd = e.cwd;
    if (e.gitBranch) branch = e.gitBranch;
    if (e.type === 'assistant' && e.message?.model) model = e.message.model;
  }
  let status = 'idle', activity = 'Esperando instrucciones', pending = false;
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.type !== 'assistant' && e.type !== 'user') continue;
    if (e.isMeta) continue;
    const m = e.message || {};
    if (e.type === 'assistant') {
      const content = Array.isArray(m.content) ? m.content : [];
      const tool = [...content].reverse().find((c) => c.type === 'tool_use');
      if (m.stop_reason === 'tool_use' || (tool && !m.stop_reason)) {
        if (tool && ASKS_USER.has(tool.name)) { status = 'help'; activity = describeTool(tool.name, tool.input); }
        else { status = 'working'; activity = tool ? describeTool(tool.name, tool.input) : 'Pensando…'; pending = !!tool; }
      } else if (m.stop_reason === 'end_turn' || m.stop_reason === 'stop_sequence') {
        const text = lastText(content);
        if (endsAsking(text)) { status = 'help'; activity = 'Te ha hecho una pregunta'; }
        else { status = 'done'; activity = 'Ha terminado'; }
        if (text) activity += ': ' + clip(text.split('\n').find((l) => l.trim()) || '', 60);
      } else if (m.stop_reason === 'max_tokens' || m.stop_reason === 'refusal') {
        status = 'help'; activity = 'Se ha quedado a medias';
      } else {
        // fragmento de un mensaje en curso (thinking o texto)
        status = 'working'; activity = 'Pensando…';
      }
    } else {
      const c = m.content;
      const text = typeof c === 'string' ? c : lastText(c);
      if (/\[Request interrupted by user/.test(text)) { status = 'idle'; activity = 'Interrumpido'; }
      else if (Array.isArray(c) && c.some((x) => x.type === 'tool_result')) { status = 'working'; activity = 'Revisando el resultado'; }
      else { status = 'working'; activity = 'Leyendo tu mensaje'; }
    }
    break;
  }
  return { title, prompt, cwd, branch, model, status, activity, pending };
}

async function scanClaude(now, fileCache) {
  const sessions = [];
  const projectsActivity = [];
  for (const dir of await safeReaddir(CLAUDE_DIR)) {
    if (!dir.isDirectory()) continue;
    const full = path.join(CLAUDE_DIR, dir.name);
    for (const f of await safeReaddir(full)) {
      if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
      const file = path.join(full, f.name);
      const st = await safeStat(file);
      if (!st || now - st.mtimeMs > RULES.importanceWindowMs) continue;
      let cached = fileCache.get(file);
      if (!cached) {
        const head = await readHead(file);
        const cwd = head.find((e) => e.cwd)?.cwd || '';
        const firstTs = Date.parse(head.find((e) => e.timestamp)?.timestamp || '') || st.birthtimeMs;
        cached = { cwd, firstTs };
        fileCache.set(file, cached);
      }
      const sessionId = f.name.replace(/\.jsonl$/, '');
      projectsActivity.push({ cwd: cached.cwd, bytes: st.size, firstTs: cached.firstTs, lastTs: st.mtimeMs });
      if (now - st.mtimeMs > RULES.showWindowMs) continue;
      const s = claudeState(await readTail(file));
      const cwd = s.cwd || cached.cwd;
      const subagents = [];
      const subdir = path.join(full, sessionId, 'subagents');
      for (const sf of await safeReaddir(subdir)) {
        if (!sf.name.endsWith('.jsonl')) continue;
        const sfile = path.join(subdir, sf.name);
        const sst = await safeStat(sfile);
        if (!sst || now - sst.mtimeMs > RULES.subagentLiveMs) continue;
        const ss = claudeState(await readTail(sfile, 96 * 1024));
        if (ss.status !== 'working') continue;
        subagents.push({ id: sf.name.replace(/\.jsonl$/, ''), activity: ss.activity, lastActivity: sst.mtimeMs });
      }
      // si un subagente suyo trabaja, el agente también: nunca sale como libre
      let rawStatus = s.status, activity = s.activity;
      const subLast = Math.max(0, ...subagents.map((x) => x.lastActivity));
      if (subagents.length && rawStatus !== 'help') {
        rawStatus = 'working';
        if (s.status !== 'working' || /^Pensando/.test(activity)) {
          activity = subagents.length === 1 ? `Su subagente: ${subagents[0].activity}` : `${subagents.length} subagentes trabajando`;
        }
      }
      sessions.push({
        id: sessionId, provider: 'claude', cwd, title: s.title, prompt: clip(s.prompt, 120),
        branch: s.branch, model: s.model, rawStatus, activity, pending: s.pending || subagents.length > 0,
        startedAt: cached.firstTs, lastActivity: Math.max(st.mtimeMs, subLast), ownActivity: st.mtimeMs, subagents,
      });
    }
  }
  return { sessions, projectsActivity };
}

// ---------- Codex ----------

function codexState(entries) {
  let status = 'idle', activity = 'Esperando instrucciones', cwd = '', model = '', title = '', pending = false;
  for (const e of entries) {
    const p = e.payload || {};
    if (e.type === 'session_meta' && p.cwd) cwd = p.cwd;
    if (e.type === 'turn_context') { if (p.cwd) cwd = p.cwd; if (p.model) model = p.model; }
    if (e.type === 'event_msg' && p.type === 'user_message' && p.message) title = clip(p.message, 80);
    if (!title && e.type === 'response_item' && p.type === 'message' && p.role === 'user') {
      const t = lastText(p.content);
      if (t.trim() && !/^\s*(<|# AGENTS\.md)/.test(t)) title = clip(t.split('\n').find((l) => l.trim()), 80);
    }
  }
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const p = e.payload || {};
    const t = p.type || '';
    if (e.type === 'event_msg') {
      if (t === 'task_complete') {
        const text = p.last_agent_message || '';
        if (endsAsking(text)) { status = 'help'; activity = 'Te ha hecho una pregunta'; }
        else { status = 'done'; activity = 'Ha terminado'; }
        if (text) activity += ': ' + clip(text.split('\n').find((l) => l.trim()) || '', 60);
        break;
      }
      if (t === 'turn_aborted') { status = 'idle'; activity = 'Interrumpido'; break; }
      if (/approval_request/.test(t)) { status = 'help'; activity = 'Necesita tu permiso'; break; }
      if (t === 'task_started') { status = 'working'; activity = 'Pensando…'; break; }
      if (t === 'user_message') { status = 'working'; activity = 'Leyendo tu mensaje'; break; }
      continue;
    }
    if (e.type === 'response_item') {
      if (t === 'message' && p.role === 'user') {
        const text = lastText(p.content);
        if (!text.trim() || /^\s*(<(?!send_user_message_question_reply)|# AGENTS\.md)/.test(text)) continue; // contexto del sistema
        status = 'working'; activity = /send_user_message_question_reply/.test(text) ? 'Leyendo tu respuesta' : 'Leyendo tu mensaje'; break;
      }
      if (t === 'message' && p.role === 'assistant') {
        const text = lastText(p.content).split('\n').find((l) => l.trim()) || '';
        status = 'working'; activity = text ? clip(text, 60) : 'Pensando…'; break;
      }
      if (t === 'function_call' || t === 'custom_tool_call') {
        const d = describeCodexCall(p.name, p.arguments ?? p.input);
        if (d === 'Te ha hecho una pregunta') { status = 'help'; activity = d; break; }
        status = 'working'; activity = d; pending = true; break;
      }
      if (t === 'function_call_output' || t === 'custom_tool_call_output') { status = 'working'; activity = 'Revisando el resultado'; break; }
      if (t === 'reasoning') { status = 'working'; activity = 'Pensando…'; break; }
    }
  }
  return { status, activity, cwd, model, title, pending };
}

async function listCodexFiles(now) {
  const files = [];
  const days = Math.ceil(RULES.importanceWindowMs / DAY) + 1;
  for (let d = 0; d <= days; d++) {
    const dt = new Date(now - d * DAY);
    const dir = path.join(CODEX_DIR, String(dt.getFullYear()),
      String(dt.getMonth() + 1).padStart(2, '0'), String(dt.getDate()).padStart(2, '0'));
    for (const f of await safeReaddir(dir)) {
      if (f.isFile() && f.name.endsWith('.jsonl')) files.push(path.join(dir, f.name));
    }
  }
  return files;
}

// cabecera de una sesión de Codex. La primera línea lleva todas las instrucciones del sistema y
// puede ser enorme: se leen los campos con expresiones regulares si el JSON llega cortado.
async function codexMeta(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const buf = Buffer.alloc(512 * 1024);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const nl = text.indexOf('\n');
    const line = nl >= 0 ? text.slice(0, nl) : text;
    let p = null;
    try { p = JSON.parse(line).payload; } catch { /* cortada */ }
    const head = line.slice(0, 6000);
    const field = (k) => head.match(new RegExp(`"${k}":"([^"]*)"`))?.[1];
    const meta = p ? {
      id: p.id, cwd: p.cwd, timestamp: p.timestamp,
      parent: p.parent_thread_id || p.source?.subagent?.thread_spawn?.parent_thread_id,
      nick: p.agent_nickname || p.source?.subagent?.thread_spawn?.agent_nickname,
    } : { id: field('id'), cwd: field('cwd'), timestamp: field('timestamp'), parent: field('parent_thread_id'), nick: field('agent_nickname') };
    // título: el primer mensaje real de la persona
    for (const l of text.slice(nl + 1).split('\n')) {
      if (!l.includes('"role":"user"') && !l.includes('"user_message"')) continue;
      let e; try { e = JSON.parse(l); } catch { continue; }
      const q = e.payload || {};
      const t = q.type === 'user_message' ? q.message : lastText(q.content);
      if (t && t.trim() && !/^\s*(<|# AGENTS\.md)/.test(t)) { meta.title = clip(t.split('\n').find((x) => x.trim()), 80); break; }
    }
    return meta;
  } finally {
    await fh.close();
  }
}

async function scanCodex(now, fileCache) {
  const subs = [];
  const sessions = [];
  const projectsActivity = [];
  for (const file of await listCodexFiles(now)) {
    const st = await safeStat(file);
    if (!st || now - st.mtimeMs > RULES.importanceWindowMs) continue;
    let cached = fileCache.get(file);
    if (!cached) {
      const meta = await codexMeta(file);
      cached = { cwd: meta.cwd || '', firstTs: Date.parse(meta.timestamp || '') || st.birthtimeMs, id: meta.id, parent: meta.parent, nick: meta.nick, title: meta.title };
      fileCache.set(file, cached);
    }
    projectsActivity.push({ cwd: cached.cwd, bytes: st.size, firstTs: cached.firstTs, lastTs: st.mtimeMs });
    if (now - st.mtimeMs > RULES.showWindowMs) continue;
    const s = codexState(await readTail(file));
    const id = cached.id || path.basename(file, '.jsonl').slice(-36);
    if (cached.parent) {
      // subagente: no es un agente más, es una pantalla en la mesa de su padre
      if (now - st.mtimeMs <= RULES.subagentLiveMs && s.status === 'working') subs.push({ parent: cached.parent, id, activity: `${cached.nick ? cached.nick + ': ' : ''}${s.activity}`, lastActivity: st.mtimeMs });
      continue;
    }
    const title = s.title || cached.title;
    sessions.push({
      id, provider: 'codex', cwd: s.cwd || cached.cwd,
      title, prompt: title, branch: '', model: s.model, rawStatus: s.status, pending: s.pending,
      activity: s.activity, startedAt: cached.firstTs, lastActivity: st.mtimeMs, subagents: [],
    });
  }
  // si un subagente suyo trabaja, el agente también
  for (const sub of subs) {
    const p = sessions.find((x) => x.id === sub.parent);
    if (!p) continue;
    p.subagents.push({ id: sub.id, activity: sub.activity, lastActivity: sub.lastActivity });
    p.lastActivity = Math.max(p.lastActivity, sub.lastActivity);
    p.pending = true;
    if (p.rawStatus !== 'help') {
      if (p.rawStatus !== 'working') p.activity = p.subagents.length === 1 ? `Su subagente: ${sub.activity}` : `${p.subagents.length} subagentes trabajando`;
      p.rawStatus = 'working';
    }
  }
  return { sessions, projectsActivity };
}

// ---------- commits (opcional, con caché) ----------

const commitCache = new Map();
function commitsLast30d(root) {
  const hit = commitCache.get(root);
  if (hit && Date.now() - hit.at < 10 * MIN) return hit.n;
  commitCache.set(root, { at: Date.now(), n: hit?.n ?? 0 });
  execFile('git', ['-C', root, 'rev-list', '--count', '--since=30.days', 'HEAD'], { timeout: 4000 }, (err, out) => {
    commitCache.set(root, { at: Date.now(), n: err ? 0 : Number(String(out).trim()) || 0 });
  });
  return hit?.n ?? 0;
}

// ---------- estado final ----------

function finalStatus(raw, age, pending) {
  if (raw === 'working') {
    // trabajando (él o un subagente suyo): nunca sale como libre mientras siga vivo
    if (age <= (pending ? RULES.pendingToolMs : RULES.stalledWorkMs)) return 'working';
    return age > RULES.homeAfterMs ? 'home' : 'idle';
  }
  if (age > RULES.homeAfterMs) return 'home';
  return raw;
}

const fileCache = new Map();
let lastProjects = new Set();
export const knownProject = (p) => lastProjects.has(p);

export async function collect() {
  const now = Date.now();
  const [c, x] = await Promise.all([scanClaude(now, fileCache), scanCodex(now, fileCache)]);
  const projects = new Map();
  const touch = (cwd) => {
    if (ignoredCwd(cwd)) return null;
    const root = projectRoot(cwd);
    if (!root || ignoredCwd(root)) return null;
    if (!projects.has(root)) {
      projects.set(root, { id: root, name: path.basename(root), path: root, bytes: 0, sessions: 0, lastActivity: 0, agents: [] });
    }
    return projects.get(root);
  };
  for (const a of [...c.projectsActivity, ...x.projectsActivity]) {
    const p = touch(a.cwd);
    if (!p) continue;
    p.bytes += a.bytes; p.sessions += 1; p.lastActivity = Math.max(p.lastActivity, a.lastTs);
  }
  for (const s of [...c.sessions, ...x.sessions]) {
    if (isHidden(s.id)) continue; // borrado o sustituido al limpiar contexto
    const p = touch(s.cwd);
    if (!p) continue;
    const age = now - s.lastActivity;
    p.agents.push({ ...s, project: p.id, status: finalStatus(s.rawStatus, age, s.pending), idleMs: age });
  }
  const list = [...projects.values()].map((p) => {
    p.commits = commitsLast30d(p.path);
    const code = linesOfCode(p.path);
    p.loc = code.loc; // null mientras se cuenta la primera vez
    p.locTracked = code.tracked;
    p.locIgnored = code.ignored;
    p.codeFiles = code.files;
    p.brain = brainSummary(p.path); // null si no es un proyecto RSC
    // plantas = una por cada 10.000 líneas de código (encima va siempre la oficina)
    p.floors = p.loc ? Math.floor(p.loc / 10_000) : 0;
    // el solar sigue la escala logarítmica de antes (0,5k → 0 · 64k → 7 · 1M → 11), para que los gigantes no se coman la ciudad
    p.logFloors = p.loc ? Math.max(0, Math.min(11, Math.ceil(Math.log2(p.loc / 500)))) : 0;
    p.score = (p.loc || 0) + p.sessions;
    p.agents.sort((a, b) => a.startedAt - b.startedAt);
    delete p.bytes;
    return p;
  }).sort((a, b) => b.score - a.score || b.sessions - a.sessions);
  for (const p of list) p.tier = Math.max(1, Math.min(5, Math.ceil((p.logFloors + 1) / 2.4)));
  lastProjects = new Set(list.map((p) => p.path));
  return { now, rules: RULES, projects: list.slice(0, 24) };
}
