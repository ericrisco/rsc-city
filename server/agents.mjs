// Actions on agents: write to them (Claude Code, Codex or Antigravity),
// see their skills and MCPs, delete them (to the trash) and open projects.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { cleanEnv, LAUNCHED } from './env.mjs';
import { describeTool, describeAgy } from './collect.mjs';
import { sessionFile, forgetFile } from './history.mjs';
import { ANTIGRAVITY_DIR, findAgy, signIn } from './antigravity.mjs';
import { isPicture, foldersOf } from './attach.mjs';
import { hide, unhide, TRASH_DIR, rememberSession, sessionInfo, tagOf, setTag } from './state.mjs';

const HOME = os.homedir();

export const MODELS = {
  claude: [
    { id: '', label: 'Session model' },
    { id: 'claude-fable-5-2', label: 'Fable 5.2' },
    { id: 'claude-opus-5-5', label: 'Opus 5.5' },
    { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' },
    { id: 'claude-haiku-5-5', label: 'Haiku 5.5' },
  ],
  codex: [{ id: '', label: 'Session model' }],
  antigravity: [{ id: '', label: 'Session model' }], // and the ones seen in your conversations: its own list needs the network
};
export const providerOf = (p) => (Object.hasOwn(MODELS, p) ? p : 'claude');
export function sawModel(m) { const l = MODELS.antigravity; if (m && /^[\w.:/-]{2,80}$/.test(m) && l.length < 12 && !l.some((x) => x.id === m)) l.push({ id: m, label: m }); }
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
  antigravity: [
    { id: 'auto', label: 'Auto' },
    { id: 'accept-edits', label: 'Accept edits' },
    { id: 'plan', label: 'Plan (touches nothing)' },
    { id: 'bypass', label: 'Bypass (never asks)' },
  ],
};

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
  } else if (provider === 'antigravity') {
    skillsIn(path.join(root, '.agents', 'skills'), 'project', skills);
    for (const d of ['config', 'antigravity', 'antigravity-ide', 'antigravity-cli']) skillsIn(path.join(ANTIGRAVITY_DIR, d, 'skills'), 'user', skills);
    try {
      const cfg = JSON.parse(fs.readFileSync(path.join(ANTIGRAVITY_DIR, 'config', 'mcp_config.json'), 'utf8'));
      for (const [n, v] of Object.entries(cfg.mcpServers || {})) mcps.push({ name: n, type: v.command ? 'stdio' : 'http', source: 'user' });
    } catch { /* no config */ }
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
    live: live?.cwd ? live : null,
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

// the city is closing: the agents launched from it stop too
export function stopAll() { for (const child of new Set(running.values())) child.kill('SIGINT'); running.clear(); }

export function send({ provider, id, cwd, text, model, mode, fresh, fork, rid, tag, files = [] }, write, end) {
  if (!cwd || !fs.existsSync(cwd)) { write({ type: 'error', text: "I can't find the agent's folder." }); return end(); }
  let cmd, args, input = text;
  const theirs = foldersOf(fresh ? '' : id, files);
  if (provider === 'claude') {
    cmd = 'claude';
    args = ['-p', '--output-format', 'stream-json', '--verbose'];
    if (!fresh && id) args.push('--resume', id);
    if (!fresh && id && fork) args.push('--fork-session'); // the session is still alive in another terminal
    if (model) args.push('--model', model);
    if (mode) args.push('--permission-mode', mode);
    if (theirs.length) args.push('--add-dir', ...theirs);
  } else if (provider === 'antigravity') {
    cmd = findAgy();
    if (!cmd) { write({ type: 'error', text: 'The Antigravity program, agy, is not installed on this computer' }); write({ type: 'end', code: 1, sessionId: null }); return end(); }
    args = ['--input-format', 'stream-json', '--output-format', 'stream-json', '--disable-slash-commands'];
    if (!fresh && id) args.push('--conversation', id);
    if (model) args.push('--model', model);
    if (mode === 'bypass') args.push('--dangerously-skip-permissions'); else if (mode) args.push('--mode', mode);
    for (const d of theirs) args.push('--add-dir', d);
    input = JSON.stringify({ event: 'user', message: { content: text } }) + '\n';
  } else {
    cmd = 'codex';
    args = ['exec', '--json', '--skip-git-repo-check'];
    if (model) args.push('-m', model);
    if (mode === 'bypass') args.push('--dangerously-bypass-approvals-and-sandbox');
    else if (mode === 'read-only') args.push('-s', 'read-only');
    else args.push('-s', 'workspace-write');
    const pics = files.filter((f) => !f.includes(',') && isPicture(f)).map((f) => `--image=${f}`); // a comma would split the path in two
    if (!fresh && id) args.push('resume', ...pics, id); else args.unshift(args.shift(), ...pics);
    args.push('-');
  }
  const child = spawn(cmd, args, { cwd, env: { ...cleanEnv(), [LAUNCHED]: '1' }, stdio: ['pipe', 'pipe', 'pipe'] });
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
  child.stdin.end(input);
  write({ type: 'start', cmd: [cmd, ...args].join(' ') });
  let buf = '';
  let newId = null, told = false; // told: the page already knows what went wrong
  const agy = provider === 'antigravity' ? agyReader() : null;
  // it would go on with a new conversation that knows nothing of this one: it is stopped, and nothing else it says counts
  let cut = false;
  const lost = () => { if (cut) return; cut = told = true; child.kill('SIGINT'); write({ type: 'error', text: 'Antigravity cannot find this conversation any more' }); };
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
      try { evs = agy ? agy(e) : translate(provider, e); } catch { continue; } // a line with a shape we do not know
      for (const ev of evs) {
        if (agy && !fresh && id && ev.type === 'init' && ev.sessionId !== id) lost();
        if (cut) break;
        if (ev.type === 'stopped') { told = true; continue; }
        if (ev.type === 'init') {
          newId = ev.sessionId;
          if (newId) running.set(newId, child);
          if (newId) rememberSession(newId, { cwd, model: ev.model, mode: ev.mode, mcps: ev.mcps, tools: ev.tools, skills: ev.skills, attached: theirs });
          // the tag: the one you gave it when creating it, or the one of the session this one comes from
          const label = tag || (id && id !== newId ? tagOf(id) : '');
          if (newId && label) setTag(newId, label);
          if (fresh && id && newId !== id) hide(id, { reason: 'context cleared', replacedBy: newId, provider, cwd });
        }
        if (ev.type === 'error') told = true;
        write(ev);
      }
    }
  });
  let err = '';
  child.stderr.on('data', (c) => {
    err = (err + c).slice(-20_000);
    if (agy && !fresh && id && err.includes(`conversation "${id}" not found`)) lost();
  });
  child.on('close', (code) => {
    for (const [k, v] of running) if (v === child) running.delete(k);
    for (const k of [id, newId]) if (k) endedAt.set(k, Date.now());
    if (code && err.trim() && !(agy && told)) write({ type: 'error', text: err.trim().split('\n').slice(-3).join(' ') });
    write({ type: 'end', code: agy && told ? code || 1 : code, sessionId: newId });
    end();
  });
  return child;
}

// The events of agy. The text comes in pieces: it is told whole, when its step ends
function agyReader() {
  let said = '', from = null, id = '';
  const steps = new Set();
  const flush = () => { const t = said.trim(); said = ''; return t ? [{ type: 'text', text: t }] : []; };
  return (e) => {
    const d = e[e.event] || {}, out = [];
    // only the first thing it says is about itself: later on, its subagents have a name of their own
    const seen = e.event === 'init' || !id ? e.conversation_id || d.conversation_id || '' : '';
    if (seen && seen !== id) { id = seen; out.push({ type: 'init', sessionId: id, model: d.model, mode: d.permission_mode }); }
    if (e.event === 'step_update') {
      if (d.step_index !== from) { out.push(...flush()); from = d.step_index; }
      if (d.step_type === 'agent_response' && typeof d.text_delta === 'string') said += d.text_delta;
      if (d.step_type === 'tool' && !steps.has(d.step_index)) {
        const name = d.tool_name || d.tool_info?.name;
        if (name) { steps.add(d.step_index); out.push({ type: 'tool', text: describeAgy({ name, args: d.tool_info?.parameters && typeof d.tool_info.parameters === 'object' ? d.tool_info.parameters : {} }) }); }
      }
      if (d.state === 'DONE') out.push(...flush());
    } else if (e.event === 'result') {
      out.push(...flush());
      if (d.status === 'SUCCESS') out.push({ type: 'done', ok: true });
      else if (/^(CANCELED|INTERRUPTED)$/.test(d.status) || /^interrupted$/i.test(d.error || '')) out.push({ type: 'stopped' }); // by you: not an error
      else if (/authentication (failed|required|timed)|not (logged|signed) in|please (log|sign) in/i.test(d.error || '')) out.push({ type: 'error', text: `Antigravity is not signed in. Open a terminal, run this, sign in and try again: ${signIn()}` });
      else out.push({ type: 'error', text: d.error || 'It stopped before finishing' });
    }
    return out;
  };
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
        if (c.type === 'tool_use') out.push({ type: 'tool', id: c.id, text: describeTool(c.name, c.input) });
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
  const file = provider === 'antigravity' ? null : await sessionFile(provider, id); // that log belongs to an app that is open: the agent leaves the city and nothing else
  let moved = null;
  if (file) {
    const dest = path.join(TRASH_DIR, provider, path.basename(file));
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.rename(file, dest).catch(async () => { await fsp.copyFile(file, dest); await fsp.unlink(file); });
    moved = { from: file, to: dest };
    forgetFile(provider, id);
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
