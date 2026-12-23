// Actions on agents: read the conversation, write to them (Claude Code or Codex),
// see their skills and MCPs, delete them (to the trash) and open projects.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { describeTool, describeCodexCall } from './collect.mjs';
import { hide, unhide, TRASH_DIR, rememberSession, sessionInfo, tagOf, setTag } from './state.mjs';

const HOME = os.homedir();
const CLAUDE_DIR = process.env.RSC_CITY_CLAUDE_DIR || path.join(HOME, '.claude', 'projects');
const CODEX_DIR = process.env.RSC_CITY_CODEX_DIR || path.join(HOME, '.codex', 'sessions');

export const MODELS = {
  claude: [
    { id: '', label: 'Session model' },
    { id: 'claude-fable-5-2', label: 'Fable 5.2' },
    { id: 'claude-opus-5-5', label: 'Opus 5.5' },
    { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' },
    { id: 'claude-haiku-5-5', label: 'Haiku 5.5' },
  ],
  codex: [{ id: '', label: 'Session model' }],
};
try {
  const cache = JSON.parse(fs.readFileSync(path.join(HOME, '.codex', 'models_cache.json'), 'utf8'));
  const list = Array.isArray(cache) ? cache : cache.models || [];
  for (const m of list.slice(0, 12)) { const id = m.slug || m.id; if (id) MODELS.codex.push({ id, label: id }); }
} catch { /* no model cache */ }

export const MODES = {
  claude: [
    { id: 'auto', label: 'Auto' },
    { id: 'acceptEdits', label: 'Accept edits' },
    { id: 'plan', label: 'Plan (touches nothing)' },
    { id: 'bypassPermissions', label: 'Bypass (never asks)' },
    { id: 'dontAsk', label: "Don't ask (denies)" },
  ],
  codex: [
    { id: 'full-auto', label: 'Auto (workspace-write)' },
    { id: 'read-only', label: 'Read only' },
    { id: 'bypass', label: 'Bypass (no sandbox)' },
  ],
};

// ---------- find the session ----------
const fileCache = new Map();
export async function sessionFile(provider, id) {
  const key = provider + ':' + id;
  if (fileCache.has(key) && fs.existsSync(fileCache.get(key))) return fileCache.get(key);
  let found = null;
  if (provider === 'claude') {
    for (const d of await fsp.readdir(CLAUDE_DIR).catch(() => [])) {
      const f = path.join(CLAUDE_DIR, d, id + '.jsonl');
      if (fs.existsSync(f)) { found = f; break; }
    }
  } else {
    const walk = async (dir, depth) => {
      if (found || depth > 3) return;
      for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) await walk(full, depth + 1);
        else if (e.name.includes(id) && e.name.endsWith('.jsonl')) { found = full; return; }
      }
    };
    await walk(CODEX_DIR, 0);
  }
  if (found) fileCache.set(key, found);
  return found;
}

// ---------- conversation ----------
const SYSTEM_TEXT = /^\s*(<(command-|local-command|system-reminder|environment_context|user_instructions|permissions|collaboration_mode|skills_instructions|task-notification|bash-|user-prompt)|# AGENTS\.md instructions)/;

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((c) => ['text', 'input_text', 'output_text'].includes(c.type)).map((c) => c.text).join('\n');
}

export async function history(provider, id, limit = 40) {
  const file = await sessionFile(provider, id);
  if (!file) return { messages: [], meta: {} };
  const raw = await fsp.readFile(file, 'utf8');
  const lines = raw.split('\n');
  const messages = [];
  const meta = {};
  for (const line of lines) {
    if (!line) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (!e) continue;
    if (provider === 'claude') {
      if (e.cwd) meta.cwd = e.cwd;
      if (e.permissionMode) meta.mode = e.permissionMode;
      if (e.type === 'ai-title') meta.title = e.aiTitle;
      if (e.type === 'assistant' && e.message?.model) meta.model = e.message.model;
      if ((e.type === 'user' || e.type === 'assistant') && !e.isMeta && !e.isSidechain) {
        const c = e.message?.content;
        if (Array.isArray(c) && c.some((x) => x.type === 'tool_result')) continue;
        const text = textOf(c).trim();
        if (e.type === 'assistant' && Array.isArray(c)) {
          for (const t of c.filter((x) => x.type === 'tool_use')) messages.push({ role: 'tool', text: describeTool(t.name, t.input), ts: e.timestamp });
        }
        if (!text || SYSTEM_TEXT.test(text)) continue;
        messages.push({ role: e.type, text, ts: e.timestamp });
      }
    } else {
      const p = e.payload || {};
      if (e.type === 'session_meta' && p.cwd) meta.cwd = p.cwd;
      if (e.type === 'turn_context') { if (p.cwd) meta.cwd = p.cwd; if (p.model) meta.model = p.model; if (p.sandbox_policy?.mode) meta.mode = p.sandbox_policy.mode; }
      if (e.type === 'response_item' && p.type === 'message' && (p.role === 'user' || p.role === 'assistant')) {
        const text = textOf(p.content).trim();
        if (!text || SYSTEM_TEXT.test(text)) continue;
        messages.push({ role: p.role, text, ts: e.timestamp });
      }
      if (e.type === 'response_item' && (p.type === 'function_call' || p.type === 'custom_tool_call')) {
        messages.push({ role: 'tool', text: describeCodexCall(p.name, p.arguments ?? p.input), ts: e.timestamp });
      }
    }
  }
  // group consecutive tools so they do not flood the chat
  const compact = [];
  for (const m of messages) {
    const last = compact.at(-1);
    if (m.role === 'tool' && last?.role === 'tool') { last.count = (last.count || 1) + 1; last.text = m.text; }
    else compact.push({ ...m });
  }
  return { messages: compact.slice(-limit), meta };
}

// ---------- skills and MCPs ----------
function frontmatter(file) {
  try {
    const t = fs.readFileSync(file, 'utf8').slice(0, 3000);
    const name = t.match(/^name:\s*["']?(.+?)["']?\s*$/m)?.[1];
    const desc = t.match(/^description:\s*["']?([\s\S]+?)["']?\s*\n[a-z_-]+:/m)?.[1] || t.match(/^description:\s*(.+)$/m)?.[1] || '';
    return { name, description: desc.replace(/\s+/g, ' ').trim().slice(0, 180) };
  } catch { return null; }
}

function skillsIn(dir, source, out, depth = 0) {
  if (depth > 1) return;
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    if (!e.isDirectory() && !e.isSymbolicLink()) continue;
    const f = path.join(dir, e.name, 'SKILL.md');
    if (fs.existsSync(f)) {
      const fm = frontmatter(f);
      out.push({ name: fm?.name || e.name, description: fm?.description || '', source });
    } else if (e.name === '.system') skillsIn(path.join(dir, e.name), source + ' · system', out, depth + 1);
  }
}

function tomlMcpNames(file) {
  try {
    const t = fs.readFileSync(file, 'utf8');
    return [...new Set([...t.matchAll(/^\[mcp_servers\.([^.\]]+)\]/gm)].map((m) => m[1]))];
  } catch { return []; }
}

export async function capabilities(provider, cwd, sessionId) {
  const skills = [];
  const mcps = [];
  const root = cwd || '';
  if (provider === 'claude') {
    skillsIn(path.join(root, '.claude', 'skills'), 'project', skills);
    skillsIn(path.join(HOME, '.claude', 'skills'), 'user', skills);
    try {
      const inst = JSON.parse(fs.readFileSync(path.join(HOME, '.claude', 'plugins', 'installed_plugins.json'), 'utf8'));
      for (const [name, arr] of Object.entries(inst.plugins || {})) {
        const p = arr?.[0]?.installPath;
        if (p) skillsIn(path.join(p, 'skills'), 'plugin ' + name.split('@')[0], skills);
      }
    } catch { /* no plugins */ }
    try {
      const cfg = JSON.parse(fs.readFileSync(path.join(HOME, '.claude.json'), 'utf8'));
      for (const [n, v] of Object.entries(cfg.mcpServers || {})) mcps.push({ name: n, type: v.type || (v.command ? 'stdio' : 'http'), source: 'user' });
      for (const [n, v] of Object.entries(cfg.projects?.[root]?.mcpServers || {})) mcps.push({ name: n, type: v.type || (v.command ? 'stdio' : 'http'), source: 'project (local)' });
    } catch { /* no config */ }
    try {
      const pj = JSON.parse(fs.readFileSync(path.join(root, '.mcp.json'), 'utf8'));
      for (const [n, v] of Object.entries(pj.mcpServers || {})) mcps.push({ name: n, type: v.type || (v.command ? 'stdio' : 'http'), source: 'project (.mcp.json)' });
    } catch { /* no .mcp.json */ }
  } else {
    skillsIn(path.join(root, '.agents', 'skills'), 'project', skills);
    skillsIn(path.join(root, '.codex', 'skills'), 'project', skills);
    skillsIn(path.join(HOME, '.codex', 'skills'), 'user', skills);
    skillsIn(path.join(HOME, '.agents', 'skills'), 'user', skills);
    for (const n of tomlMcpNames(path.join(HOME, '.codex', 'config.toml'))) mcps.push({ name: n, type: 'stdio', source: 'user' });
    for (const n of tomlMcpNames(path.join(root, '.codex', 'config.toml'))) mcps.push({ name: n, type: 'stdio', source: 'project' });
  }
  // once we have talked to it, we know the real status of each MCP
  const live = sessionId ? sessionInfo(sessionId) : null;
  if (live?.mcps) for (const m of mcps) { const s = live.mcps.find((x) => x.name === m.name); if (s) m.status = s.status; }
  const seen = new Set();
  return {
    skills: skills.filter((s) => (seen.has(s.name) ? false : seen.add(s.name))).sort((a, b) => a.name.localeCompare(b.name)),
    mcps,
    live,
  };
}

// ---------- write to an agent ----------
const running = new Map(); // session → process

// did the city launch it, and is it still running? (even if you closed the window)
export function isRunning(id) { return !!id && running.has(id); }

// how many of the agents launched from here are working
export const workingNow = () => new Set(running.values()).size;

// if it fails or you stop it, its log stays at "working": this is where we know it ended
const endedAt = new Map(); // session → when its process closed
export function markStopped(a) {
  if (a.status === 'working' && !isRunning(a.id) && a.lastActivity <= endedAt.get(a.id)) { a.status = 'idle'; a.activity = 'Stopped'; a.subagents = []; }
}

export function stop(id) {
  const p = id && running.get(id);
  if (!p) return false;
  p.kill('SIGINT');
  for (const [k, v] of running) if (v === p) running.delete(k);
  return true;
}

// The city may have been started by an agent, or by npx: what those left in the environment is about them, and the agents
// launched from here would believe they are inside that session. Only what is known to be theirs is taken out, by name:
// anything else may be a setting or a protection of yours.
const OF_THE_SESSION = /^(CLAUDECODE|CLAUDE_(PID|EFFORT|JOB_DIR|AGENT_SDK_VERSION)|CLAUDE_CODE_(ENTRYPOINT|BRIDGE_SESSION_ID|EXECPATH|SSE_PORT|EMIT_STARTUP_TIMING|STARTUP_FAILURE_RESULTS|(SESSION|CHILD|MESSAGING|HOST|STARTER)_.*)|AI_AGENT|CODEX_(SANDBOX.*|THREAD_ID|INTERNAL_.*|MANAGED_.*))$/;
const OF_NPM = /^(npm_(lifecycle|package)_.*|npm_(command|execpath|node_execpath)|npm_config_(prefix|local_prefix|global_prefix|globalconfig|yes|init_module|node_gyp|noproxy|npm_version|user_agent)|INIT_CWD)$/;
const NPM_BIN = /(node_modules[\\/]\.bin|node-gyp-bin)[\\/]?$/; // folders it puts at the front of the PATH
export function cleanEnv(env = process.env) {
  const byNpm = 'npm_command' in env || 'npm_lifecycle_event' in env;
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => !OF_THE_SESSION.test(k) && !(byNpm && OF_NPM.test(k))));
  const key = Object.keys(out).find((k) => k.toUpperCase() === 'PATH');
  if (byNpm && key) {
    const dirs = out[key].split(path.delimiter);
    while (dirs.length > 1 && NPM_BIN.test(dirs[0])) dirs.shift();
    out[key] = dirs.join(path.delimiter);
  }
  return out;
}

// the city is closing: the agents launched from it stop too
export function stopAll() { for (const child of new Set(running.values())) child.kill('SIGINT'); running.clear(); }

export function send({ provider, id, cwd, text, model, mode, fresh, fork, rid, tag }, write, end) {
  if (!cwd || !fs.existsSync(cwd)) { write({ type: 'error', text: "I can't find the agent's folder." }); return end(); }
  let cmd, args;
  if (provider === 'claude') {
    cmd = 'claude';
    args = ['-p', '--output-format', 'stream-json', '--verbose'];
    if (!fresh && id) args.push('--resume', id);
    if (!fresh && id && fork) args.push('--fork-session'); // the session is still alive in another terminal
    if (model) args.push('--model', model);
    if (mode) args.push('--permission-mode', mode);
  } else {
    cmd = 'codex';
    args = ['exec', '--json', '--skip-git-repo-check'];
    if (model) args.push('-m', model);
    if (mode === 'bypass') args.push('--dangerously-bypass-approvals-and-sandbox');
    else if (mode === 'read-only') args.push('-s', 'read-only');
    else args.push('-s', 'workspace-write');
    if (!fresh && id) args.push('resume', id);
    args.push('-');
  }
  const child = spawn(cmd, args, { cwd, env: cleanEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
  const key = id || 'new:' + Date.now();
  running.set(key, child);
  if (rid) running.set('rid:' + rid, child);
  child.on('error', (e) => {
    write({ type: 'error', text: `Could not start ${cmd}: ${e.message}` });
    if (child.stdout) return; // "close" ends the request
    for (const [k, v] of running) if (v === child) running.delete(k);
    write({ type: 'end', code: 1, sessionId: null });
    end();
  });
  if (!child.stdout) return child; // the system cannot fit another process: the notice arrives in "error"
  child.stdin.on('error', () => {}); // if it exits without reading the message, the reason comes through stderr and 'close'
  child.stdin.end(text);
  write({ type: 'start', cmd: [cmd, ...args].join(' ') });
  let buf = '';
  let newId = null;
  child.stdout.setEncoding('utf8'); // so a character split between two chunks does not break
  child.stdout.on('data', (chunk) => {
    buf += chunk.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      let evs;
      try { evs = translate(provider, e); } catch { continue; } // a line with a shape we do not know
      for (const ev of evs) {
        if (ev.type === 'init') {
          newId = ev.sessionId;
          if (newId) running.set(newId, child);
          rememberSession(ev.sessionId, { model: ev.model, mode: ev.mode, mcps: ev.mcps, tools: ev.tools, skills: ev.skills });
          // the tag: the one you gave it when creating it, or the one of the session this one comes from
          const label = tag || (id && id !== newId ? tagOf(id) : '');
          if (newId && label) setTag(newId, label);
          if (fresh && id && newId !== id) hide(id, { reason: 'context cleared', replacedBy: newId, provider, cwd });
        }
        write(ev);
      }
    }
  });
  let err = '';
  child.stderr.on('data', (c) => { err += c.toString(); });
  child.on('close', (code) => {
    for (const [k, v] of running) if (v === child) running.delete(k);
    for (const k of [id, newId]) if (k) endedAt.set(k, Date.now());
    if (code && err.trim()) write({ type: 'error', text: err.trim().split('\n').slice(-3).join(' ') });
    write({ type: 'end', code, sessionId: newId });
    end();
  });
  return child;
}

function translate(provider, e) {
  const out = [];
  if (provider === 'claude') {
    if (e.type === 'system' && e.subtype === 'init') {
      out.push({ type: 'init', sessionId: e.session_id, model: e.model, mode: e.permissionMode,
        mcps: (e.mcp_servers || []).map((m) => ({ name: m.name, status: m.status })), tools: e.tools?.length || 0, skills: e.skills || [] });
    } else if (e.type === 'assistant') {
      for (const c of e.message?.content || []) {
        if (c.type === 'text' && c.text.trim()) out.push({ type: 'text', text: c.text });
        if (c.type === 'tool_use') out.push({ type: 'tool', text: describeTool(c.name, c.input) });
      }
    } else if (e.type === 'result') {
      out.push({ type: 'done', ok: e.subtype === 'success', cost: e.total_cost_usd, turns: e.num_turns });
    }
  } else {
    const it = e.item || {};
    if (e.type === 'thread.started') out.push({ type: 'init', sessionId: e.thread_id });
    else if (e.type === 'item.completed' && it.type === 'agent_message') out.push({ type: 'text', text: it.text });
    else if (e.type === 'item.started' && it.type === 'command_execution') out.push({ type: 'tool', text: 'Terminal: ' + String(it.command).slice(0, 60) });
    else if (e.type === 'item.completed' && it.type === 'file_change') out.push({ type: 'tool', text: 'Editing code' });
    else if (e.type === 'turn.completed') out.push({ type: 'done', ok: true });
    else if (e.type === 'error' || e.type === 'turn.failed') out.push({ type: 'error', text: e.message || e.error?.message || 'Error' });
  }
  return out;
}

// ---------- delete (to the trash, recoverable) ----------
export async function remove(provider, id) {
  const file = await sessionFile(provider, id);
  let moved = null;
  if (file) {
    const dest = path.join(TRASH_DIR, provider, path.basename(file));
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.rename(file, dest).catch(async () => { await fsp.copyFile(file, dest); await fsp.unlink(file); });
    moved = { from: file, to: dest };
    fileCache.delete(provider + ':' + id);
  }
  hide(id, { reason: 'deleted', provider, file: moved });
  return moved;
}

export async function restore(id) {
  const info = unhide(id);
  if (info?.file?.to && fs.existsSync(info.file.to)) {
    await fsp.mkdir(path.dirname(info.file.from), { recursive: true });
    await fsp.rename(info.file.to, info.file.from);
  }
  return info;
}

// ---------- open a project ----------
export function openPath(p, app) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
  if (app === 'code') return execFile('code', [p], () => {});
  if (app === 'terminal' && process.platform === 'darwin') return execFile('open', ['-a', 'Terminal', p], () => {});
  return execFile(cmd, [p], () => {});
}
