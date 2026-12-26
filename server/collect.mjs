// Reads the logs Claude Code, Codex and Antigravity write to disk and turns them
// into the state of the city: projects (zones of the HQ) and agents (people).
// Read-only. It touches nothing of the agents.
import { gist } from './gist.mjs';
import { withoutFiles } from './attach.mjs';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { isHidden, tagOf, sessionInfo } from './state.mjs';
import { linesOfCode } from './code.mjs';
import { brainSummary } from './brain.mjs';
import { copyOf, workingCopy } from './copies.mjs';
import { asksOutside, markWaiting } from './live.mjs';
import { ANTIGRAVITY_DIR, conversations, summaryOf, kindOf, callsOf, asClaude, asksYou, requestOf, failedStep } from './antigravity.mjs';

const HOME = os.homedir();
const CLAUDE_DIR = process.env.RSC_CITY_CLAUDE_DIR || path.join(HOME, '.claude', 'projects');
const CODEX_DIR = process.env.RSC_CITY_CODEX_DIR || path.join(HOME, '.codex', 'sessions');

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const RULES = {
  // only you send them home ("Send home" button): the server no longer does it for inactivity
  showWindowMs: 3 * DAY,        // visible agents: those of the last 3 days
  importanceWindowMs: 30 * DAY, // projects shown: those with activity in the last 30 days
  stalledWorkMs: 20 * MIN,      // "working" without writing anything for 20 min → taken as stopped
  pendingToolMs: 3 * HOUR,      // but if it is waiting for a tool to finish (a long command, a subagent), it holds longer
  subagentLiveMs: 20 * MIN,     // a subagent counts as alive while it works (even if it is slow to write)
};

const IGNORED_PREFIXES = ['/private/tmp', '/tmp', '/private/var', '/var/folders',
  path.join(HOME, '.claude'), path.join(HOME, '.codex'), ANTIGRAVITY_DIR];

// ---------- file helpers ----------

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
    try { const e = JSON.parse(line); if (e && typeof e === 'object') out.push(e); } catch { /* half-written line */ }
  }
  return out;
}

async function safeReaddir(dir) {
  try { return await fsp.readdir(dir, { withFileTypes: true }); } catch { return []; }
}

async function safeStat(p) {
  try { return await fsp.stat(p); } catch { return null; }
}

// ---------- folder → project ----------

const rootCache = new Map();

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
// a folder that is not there may come back as something else: that one is not remembered
const keepRoot = (cwd, root) => { if (fs.existsSync(cwd)) rootCache.set(cwd, root); return root; };
// a project opened through a link keeps the name it was opened with
function asOpened(cwd, main) {
  for (let p = path.dirname(cwd); p !== '/' && p !== HOME && p !== path.dirname(p); p = path.dirname(p)) { try { if (fs.realpathSync(p) === main) return p; } catch { /* not there */ } }
  return main;
}
export function projectRoot(cwd) {
  if (!cwd) return null;
  if (rootCache.has(cwd)) return rootCache.get(cwd);
  const own = copyOf(cwd)?.main; // a working copy, wherever it is, belongs to its repository
  if (own) return keepRoot(cwd, asOpened(cwd, own));
  let root = null;
  for (let cur = cwd; cur && cur !== '/' && cur !== HOME; cur = path.dirname(cur)) {
    if (fs.existsSync(path.join(cur, '.git'))) { root = cur; break; }
  }
  // no repository there any more, or one of another kind (a submodule, the copy of a bare one): the name of the folder says whose it is
  if (!root || !isDir(path.join(root, '.git'))) {
    let p = cwd;
    for (const marker of ['/.worktrees/', '/.claude/worktrees/', '/.git/']) {
      const i = p.indexOf(marker);
      if (i > 0) p = p.slice(0, i);
    }
    if (!root || p !== cwd) root = p;
  }
  return keepRoot(cwd, root);
}

// the working copy it is in, if it is not the main one
const lastCopy = new Map(); // session → the copy it was in
const copyFor = (id, entries, cwd) => { const root = projectRoot(cwd), c = root ? workingCopy(entries, cwd, root, lastCopy.get(id)) : null; lastCopy.set(id, c?.id || ''); return c; };

function ignoredCwd(cwd) {
  if (!cwd) return true;
  if (cwd === HOME || cwd === '/') return true;
  return IGNORED_PREFIXES.some((p) => cwd.startsWith(p));
}

// ---------- description of what it is doing ----------

const base = (p) => (p ? path.basename(String(p)) : '');
const clip = (s, n = 70) => {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

// for the line under the name: the links keep only their text
export const firstLine = (text) => (text.split('\n').find((l) => l.trim()) || '').trim().slice(0, 1000).replace(/\[([^\][]+)\]\((?=[^()\s]*[/.#])(?:[^()\s]|\([^()\s]*\))+\)/g, '$1');

export function describeTool(name, input = {}) {
  switch (name) {
    case 'Read': return `Reading ${base(input.file_path)}`;
    case 'Edit': case 'MultiEdit': return `Editing ${base(input.file_path)}`;
    case 'Write': return `Writing ${base(input.file_path)}`;
    case 'NotebookEdit': return `Editing ${base(input.notebook_path)}`;
    case 'Bash': return input.description ? clip(input.description, 60) : `Terminal: ${clip(input.command, 50)}`;
    case 'Grep': return `Searching for “${clip(input.pattern, 30)}”`;
    case 'Glob': return `Looking for files ${clip(input.pattern, 30)}`;
    case 'WebSearch': return `Searching the web: ${clip(input.query, 40)}`;
    case 'WebFetch': return 'Reading a web page';
    case 'Agent': case 'Task': return `Delegating: ${clip(input.description, 45)}`;
    case 'TodoWrite': return 'Organising tasks';
    case 'Skill': return `Using the skill ${clip(input.skill, 30)}`;
    case 'AskUserQuestion': return 'Is asking you a question';
    case 'ExitPlanMode': return 'Waiting for you to approve its plan';
    default:
      if (name?.startsWith('mcp__')) return `Using ${name.split('__')[1]}`;
      return name ? `Using ${name}` : 'Working';
  }
}

export function describeCodexCall(name, args) {
  // Recent Codex: a single "exec" tool that runs code and calls tools.X(...)
  if (name === 'exec' && typeof args === 'string' && /tools\./.test(args)) return describeCodexCode(args);
  let a = {};
  try { a = typeof args === 'string' ? JSON.parse(args) : args || {}; } catch { a = {}; }
  if (name === 'shell' || name === 'exec_command' || name === 'shell_command') {
    const cmd = Array.isArray(a.command) ? a.command.join(' ') : a.command || a.cmd;
    return `Terminal: ${clip(cmd, 50)}`;
  }
  if (name === 'apply_patch') return 'Editing code';
  if (name === 'update_plan') return 'Organising tasks';
  if (name === 'web_search') return 'Searching the web';
  return name ? `Using ${name}` : 'Working';
}

function describeCodexCode(code) {
  const calls = [...code.matchAll(/tools\.([A-Za-z0-9_]+)\s*\(/g)].map((m) => m[1]);
  const first = calls.find((c) => !/^(clock__|ts$|test$)/.test(c)) || calls[0] || '';
  if (/request_user_input|send_user_message_question/.test(first)) return 'Asked you a question';
  if (first === 'apply_patch') {
    const f = code.match(/\*\*\* (?:Update|Add|Delete) File: ([^\n\\]+)/);
    return f ? `Editing ${clip(path.basename(f[1].trim()), 40)}` : 'Editing code';
  }
  if (first === 'exec_command' || first === 'shell') {
    const c = code.match(/(?:cmd|command)\s*:\s*(?:\[\s*)?(["'`])((?:\\.|(?!\1).)*)\1/);
    return `Terminal: ${clip(c ? c[2].replace(/\\n/g, ' ') : '', 50)}`;
  }
  if (first === 'write_stdin') return 'Typing in the terminal';
  if (first === 'update_plan') return 'Organising tasks';
  if (first === 'web_search' || first === 'search') return 'Searching the web';
  if (first === 'view_image') return 'Looking at an image';
  if (first.startsWith('mcp__')) { const [, srv, tool] = first.split('__'); return `Using ${tool || srv} (${srv})`; }
  return first ? `Using ${first}` : 'Running code';
}

const ASKS_USER = new Set(['AskUserQuestion', 'ExitPlanMode']);

function lastText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const t = content.filter((c) => c.type === 'text' || c.type === 'output_text' || c.type === 'input_text').map((c) => c.text);
  return t.join('\n');
}

// what you wrote to it, without the pictures and the files that go with it
const yours = (content) => withoutFiles(lastText(content).replace(/^(<image\b[^>]*>\n<\/image>\n?)+/, ''));

// A message that ends with a question = it is waiting for the person.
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
    if (e.type === 'last-prompt' && e.lastPrompt) prompt = withoutFiles(e.lastPrompt);
    if (e.cwd) cwd = e.cwd;
    if (e.gitBranch) branch = e.gitBranch;
    if (e.type === 'assistant' && e.message?.model) model = e.message.model;
  }
  let status = 'idle', activity = 'Waiting for instructions', pending = false, said = ''; // said: its message, when it has finished or asks you something
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (e.type !== 'assistant' && e.type !== 'user') continue;
    if (e.isMeta) continue;
    const m = e.message || {};
    if (e.type === 'assistant') {
      const content = Array.isArray(m.content) ? m.content : [];
      const tool = [...content].reverse().find((c) => c.type === 'tool_use');
      if (m.stop_reason === 'tool_use' || (tool && !m.stop_reason)) {
        if (tool && ASKS_USER.has(tool.name)) { status = 'help'; activity = describeTool(tool.name, tool.input); said = gist(tool.input?.questions?.[0]?.question, true); }
        else { status = 'working'; activity = tool ? describeTool(tool.name, tool.input) : 'Thinking…'; pending = !!tool; }
      } else if (m.stop_reason === 'end_turn' || m.stop_reason === 'stop_sequence') {
        const text = lastText(content);
        if (endsAsking(text)) { status = 'help'; activity = 'Asked you a question'; }
        else { status = 'done'; activity = 'Finished'; }
        if (text) activity += ': ' + clip(firstLine(text), 60);
        said = gist(text, status === 'help');
      } else if (m.stop_reason === 'max_tokens' || m.stop_reason === 'refusal') {
        status = 'help'; activity = 'Stopped halfway';
      } else {
        // piece of a message in progress (thinking or text)
        status = 'working'; activity = 'Thinking…';
      }
    } else {
      const c = m.content;
      const text = typeof c === 'string' ? c : lastText(c);
      if (/\[Request interrupted by user/.test(text)) { status = 'idle'; activity = 'Interrupted'; }
      else if (Array.isArray(c) && c.some((x) => x.type === 'tool_result')) { status = 'working'; activity = 'Checking the result'; }
      else { status = 'working'; activity = 'Reading your message'; }
    }
    break;
  }
  return { title, prompt, cwd, branch, model, status, activity, pending, said };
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
      const tail = await readTail(file), s = claudeState(tail);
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
      // if one of its subagents works, so does the agent: it never shows as free
      let rawStatus = s.status, activity = s.activity;
      const subLast = Math.max(0, ...subagents.map((x) => x.lastActivity));
      if (subagents.length && rawStatus !== 'help') {
        rawStatus = 'working';
        if (s.status !== 'working' || /^Thinking/.test(activity)) {
          activity = subagents.length === 1 ? `Its subagent: ${subagents[0].activity}` : `${subagents.length} subagents working`;
        }
      }
      sessions.push({
        id: sessionId, provider: 'claude', cwd, title: s.title, prompt: clip(s.prompt, 120),
        branch: s.branch, copy: copyFor(sessionId, tail, cwd), model: s.model, rawStatus, activity, said: s.said, pending: s.pending || subagents.length > 0,
        startedAt: cached.firstTs, lastActivity: Math.max(st.mtimeMs, subLast), ownActivity: st.mtimeMs, subagents,
      });
    }
  }
  return { sessions, projectsActivity };
}

// ---------- Codex ----------

function codexState(entries) {
  let status = 'idle', activity = 'Waiting for instructions', cwd = '', model = '', title = '', pending = false, said = '', asks = null, policy = '';
  for (const e of entries) {
    const p = e.payload || {};
    if (e.type === 'turn_context') policy = p.approval_policy === 'never' || (p.approvals_reviewer && p.approvals_reviewer !== 'user') ? 'alone' : '';
    if (e.type === 'session_meta' && p.cwd) cwd = p.cwd;
    if (e.type === 'turn_context') { if (p.cwd) cwd = p.cwd; if (p.model) model = p.model; }
    if (e.type === 'event_msg' && p.type === 'user_message' && p.message) title = clip(withoutFiles(p.message), 80);
    if (!title && e.type === 'response_item' && p.type === 'message' && p.role === 'user') {
      const t = yours(p.content);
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
        if (endsAsking(text)) { status = 'help'; activity = 'Asked you a question'; }
        else { status = 'done'; activity = 'Finished'; }
        if (text) activity += ': ' + clip(firstLine(text), 60);
        said = gist(text, status === 'help');
        break;
      }
      if (t === 'turn_aborted') { status = 'idle'; activity = 'Interrupted'; break; }
      if (/approval_request/.test(t)) { status = 'help'; activity = 'Needs your permission'; break; }
      if (t === 'task_started') { status = 'working'; activity = 'Thinking…'; break; }
      if (t === 'user_message') { status = 'working'; activity = 'Reading your message'; break; }
      continue;
    }
    if (e.type === 'response_item') {
      if (t === 'message' && p.role === 'user') {
        const text = lastText(p.content);
        if (!text.trim() || /^\s*(<(?!send_user_message_question_reply)|# AGENTS\.md)/.test(text)) continue; // system context
        status = 'working'; activity = /send_user_message_question_reply/.test(text) ? 'Reading your answer' : 'Reading your message'; break;
      }
      if (t === 'message' && p.role === 'assistant') {
        const text = lastText(p.content).split('\n').find((l) => l.trim()) || '';
        status = 'working'; activity = text ? clip(text, 60) : 'Thinking…'; break;
      }
      if (t === 'function_call' || t === 'custom_tool_call') {
        const d = describeCodexCall(p.name, p.arguments ?? p.input);
        if (d === 'Asked you a question') { status = 'help'; activity = d; break; }
        status = 'working'; activity = d; pending = true; { const cmd = policy ? '' : asksOutside(p.arguments ?? p.input); if (cmd) asks = { cmd, at: Date.parse(e.timestamp) || 0 }; } break;
      }
      if (t === 'function_call_output' || t === 'custom_tool_call_output') { status = 'working'; activity = 'Checking the result'; break; }
      if (t === 'reasoning') { status = 'working'; activity = 'Thinking…'; break; }
    }
  }
  return { status, activity, cwd, model, title, pending, said, asks }; // asks: the order it wants to run outside its sandbox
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

// header of a Codex session. The first line carries all the system instructions and
// can be huge: if the JSON arrives cut, the fields are read with regular expressions.
async function codexMeta(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const buf = Buffer.alloc(512 * 1024);
    const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
    const text = buf.subarray(0, bytesRead).toString('utf8');
    const nl = text.indexOf('\n');
    const line = nl >= 0 ? text.slice(0, nl) : text;
    let p = null;
    try { p = JSON.parse(line).payload; } catch { /* cut */ }
    const head = line.slice(0, 6000);
    const field = (k) => head.match(new RegExp(`"${k}":"([^"]*)"`))?.[1];
    const meta = p ? {
      id: p.id, cwd: p.cwd, timestamp: p.timestamp,
      parent: p.parent_thread_id || p.source?.subagent?.thread_spawn?.parent_thread_id,
      nick: p.agent_nickname || p.source?.subagent?.thread_spawn?.agent_nickname,
    } : { id: field('id'), cwd: field('cwd'), timestamp: field('timestamp'), parent: field('parent_thread_id'), nick: field('agent_nickname') };
    // title: the first real message from the person
    for (const l of text.slice(nl + 1).split('\n')) {
      if (!l.includes('"role":"user"') && !l.includes('"user_message"')) continue;
      let e; try { e = JSON.parse(l); } catch { continue; }
      const q = e.payload || {};
      const t = yours(q.type === 'user_message' ? q.message : q.content);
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
    const tail = await readTail(file), s = codexState(tail);
    const id = cached.id || path.basename(file, '.jsonl').slice(-36);
    if (cached.parent) {
      // subagent: not one more agent, but a screen on its parent's desk
      if (now - st.mtimeMs <= RULES.subagentLiveMs && s.status === 'working') subs.push({ parent: cached.parent, id, nick: cached.nick || '', activity: s.activity, lastActivity: st.mtimeMs });
      continue;
    }
    const title = s.title || cached.title;
    sessions.push({
      id, provider: 'codex', cwd: s.cwd || cached.cwd,
      title, prompt: title, branch: '', copy: copyFor(id, tail, s.cwd || cached.cwd), model: s.model, rawStatus: s.status, pending: s.pending, asks: s.asks, file,
      activity: s.activity, said: s.said, startedAt: cached.firstTs, lastActivity: st.mtimeMs, subagents: [],
    });
  }
  joinSubs(sessions, subs);
  return { sessions, projectsActivity };
}
// if one of its subagents works, so does the agent
function joinSubs(sessions, subs) {
  for (const sub of subs) {
    const p = sessions.find((x) => x.id === sub.parent);
    if (!p) continue;
    p.subagents.push({ id: sub.id, nick: sub.nick, activity: sub.activity, lastActivity: sub.lastActivity });
    p.lastActivity = Math.max(p.lastActivity, sub.lastActivity);
    p.pending = true;
    if (sub.waits) { if (p.rawStatus !== 'help') { p.rawStatus = 'help'; p.activity = 'Needs your permission'; p.said = ''; } continue; }
    if (p.rawStatus !== 'help') {
      if (p.rawStatus !== 'working') p.activity = p.subagents.length === 1 ? (sub.nick ? `Its subagent ${sub.nick}: ${sub.activity}` : `Its subagent: ${sub.activity}`) : `${p.subagents.length} subagents working`;
      p.rawStatus = 'working';
    }
  }
}

// ---------- Antigravity ----------

export const describeAgy = (call) => describeTool(...asClaude(call));
const ERROR_MS = 60_000; // after an error the program tries again by itself: if it is still there after this long, it has stopped
export function agyState(entries, quiet = 0) {
  let status = 'idle', activity = 'Waiting for instructions', pending = false, said = '', model = '', prompt = '', cwd = '';
  for (const e of entries) {
    if (e.model) model = e.model;
    if (kindOf(e) === 'user') prompt = withoutFiles(requestOf(e.content)) || prompt;
    for (const c of callsOf(e)) if (typeof c.args.Cwd === 'string' && path.isAbsolute(c.args.Cwd)) cwd ||= c.args.Cwd;
  }
  const results = new Map(); // answers seen after the step that called the tools, the newest first; of each one, the last thing it said
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i], kind = kindOf(e);
    if (kind === 'note') continue;
    if (kind === 'result') { const k = e.step_index ?? `line ${i}`; if (!results.has(k)) results.set(k, e); status = 'working'; activity = 'Checking the result'; continue; }
    if (kind === 'error') {
      if (results.size) continue;
      let first = i; // the program tries again and again: what counts is how long it has been without moving on
      for (let j = i - 1; j >= 0 && ['error', 'note'].includes(kindOf(entries[j])); j--) if (kindOf(entries[j]) === 'error') first = j;
      if (quiet + (Date.parse(e.created_at) - Date.parse(entries[first].created_at) || 0) > ERROR_MS) { status = 'help'; activity = 'Stopped halfway'; said = gist(e.content || e.error, true); } else { status = 'working'; activity = 'Thinking…'; } break; }
    // what an older step says late is not an answer to this one
    const answers = [...results.values()].reverse().filter((x) => !(x.step_index < e.step_index)).sort((a, b) => a.step_index - b.step_index || 0), gone = (x) => /^(CANCELED|INTERRUPTED|HALTED)$/.test(x.status);
    if (gone(e) || (answers.length && gone(answers.at(-1)))) { status = 'idle'; activity = 'Interrupted'; break; }
    if (kind === 'user') { status = 'working'; activity = answers.length ? 'Checking the result' : 'Reading your message'; break; }
    const calls = callsOf(e), alive = (x) => !x || /^(RUNNING|PENDING|QUEUED|GENERATING|WAITING)$/.test(x.status);
    if (calls.length) {
      const ask = calls.find((c, k) => asksYou(c) && alive(answers[k])), wait = answers.findIndex((x) => x.status === 'WAITING'), open = calls.findIndex((c, k) => alive(answers[k]));
      if (ask) { status = 'help'; activity = 'Is asking you a question'; said = gist(questionOf(ask) || e.content, true); }
      else if (wait >= 0) { status = 'help'; activity = calls[wait] ? `Needs your permission: ${describeAgy(calls[wait])}` : 'Needs your permission'; }
      else { status = 'working'; activity = open < 0 ? 'Checking the result' : describeAgy(calls[open]); pending = open >= 0; }
      break;
    }
    if (answers.length || (e.status && e.status !== 'DONE' && !failedStep(e))) { status = 'working'; activity = 'Thinking…'; break; }
    const text = String(e.content || '');
    if (failedStep(e)) { status = 'help'; activity = 'Stopped halfway'; } else if (endsAsking(text)) { status = 'help'; activity = 'Asked you a question'; } else { status = 'done'; activity = 'Finished'; }
    if (text) activity += ': ' + clip(firstLine(text), 60);
    said = gist(text, status === 'help');
    break;
  }
  if (status !== 'working') pending = false;
  return { status, activity, pending, said, model, prompt, cwd };
}
function questionOf({ args: a }) {
  const q = a.Questions ?? a.questions ?? a.Question ?? a.question ?? a.Message ?? a.message, one = Array.isArray(q) ? q[0] : q;
  return typeof one === 'string' ? one : one?.question || one?.Question || '';
}

async function scanAgy(now, fileCache) {
  const subs = [], sessions = [], projectsActivity = [];
  for (const c of await conversations()) try { await one(c); } catch { /* gone or closed to us: the others are still there */ }
  async function one({ id, house, file, st }) {
    if (now - st.mtimeMs > RULES.importanceWindowMs) return;
    const row = await summaryOf(house, id);
    let cached = fileCache.get(file);
    if (!cached) {
      const head = await readHead(file), first = agyState(head);
      const you = head.find((e) => kindOf(e) === 'user' && requestOf(e.content));
      cached = { cwd: first.cwd, title: you ? clip(withoutFiles(requestOf(you.content)), 80) : '', firstTs: Date.parse(head[0]?.created_at || '') || st.birthtimeMs };
      if (head.length) fileCache.set(file, cached);
    }
    // the folder: what its database says, the one you gave it when creating it from here, or where it ran its first command
    const known = row?.folders[0] || sessionInfo(id)?.cwd || cached.cwd;
    projectsActivity.push({ cwd: known, bytes: st.size, firstTs: cached.firstTs, lastTs: st.mtimeMs });
    if (now - st.mtimeMs > RULES.showWindowMs) return;
    const tail = await readTail(file), s = agyState(tail, now - st.mtimeMs), cwd = known || s.cwd;
    if (!known && s.cwd) cached.cwd = s.cwd;
    // its database knows that it stopped, when the log does not say so
    if (row?.killed && /^Needs your permission/.test(s.activity)) s.status = 'working';
    if (s.status === 'working' && (row?.killed || (row?.idle && row.at >= st.mtimeMs - 1000 && now - st.mtimeMs > 5000))) Object.assign(s, { status: 'idle', activity: 'Interrupted', pending: false });
    if (row?.parent) {
      const waits = s.status === 'help' && /^Needs your permission/.test(s.activity) && !row.idle;
      if (waits ? now - st.mtimeMs <= RULES.pendingToolMs : now - st.mtimeMs <= RULES.subagentLiveMs && s.status === 'working') subs.push({ parent: row.parent, id, nick: '', activity: s.activity, lastActivity: st.mtimeMs, waits });
      return;
    }
    sessions.push({
      id, provider: 'antigravity', cwd, title: clip(row?.title, 80) || cached.title, prompt: clip(s.prompt, 120), branch: '', copy: copyFor(id, tail, cwd), model: s.model, rawStatus: s.status, pending: s.pending,
      activity: s.activity, said: s.said, startedAt: cached.firstTs, lastActivity: st.mtimeMs, subagents: [],
    });
  }
  joinSubs(sessions, subs);
  return { sessions, projectsActivity };
}

// ---------- commits (optional, cached) ----------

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

// ---------- final state ----------

function finalStatus(raw, age, pending) {
  if (raw === 'working') {
    // working (it or one of its subagents): it never shows as free while still alive
    if (age <= (pending ? RULES.pendingToolMs : RULES.stalledWorkMs)) return 'working';
    return 'idle';
  }
  return raw;
}

const fileCache = new Map();
let lastProjects = new Set();
export const knownProject = (p) => lastProjects.has(p);

export async function collect() {
  const now = Date.now();
  const none = { sessions: [], projectsActivity: [] };
  const [c, x, g] = await Promise.all([scanClaude(now, fileCache), scanCodex(now, fileCache), scanAgy(now, fileCache).catch(() => none)]);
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
  for (const a of [...c.projectsActivity, ...x.projectsActivity, ...g.projectsActivity]) {
    const p = touch(a.cwd);
    if (!p) continue;
    p.bytes += a.bytes; p.sessions += 1; p.lastActivity = Math.max(p.lastActivity, a.lastTs);
  }
  const sessions = [...c.sessions, ...x.sessions, ...g.sessions];
  markWaiting(sessions, now, (s) => finalStatus(s.rawStatus, now - s.lastActivity, s.pending) === 'working');
  for (const { file, asks, ...s } of sessions) {
    if (isHidden(s.id)) continue; // deleted, or replaced when the context was cleared
    const p = touch(s.cwd);
    if (!p) continue;
    const age = now - s.lastActivity;
    p.agents.push({ ...s, branch: s.copy?.branch || s.branch, tag: tagOf(s.id), project: p.id, status: finalStatus(s.rawStatus, age, s.pending), idleMs: age });
  }
  const list = [...projects.values()].map((p) => {
    p.commits = commitsLast30d(p.path);
    const code = linesOfCode(p.path);
    p.loc = code.loc; // null while it is being counted for the first time
    p.locTracked = code.tracked;
    p.locIgnored = code.ignored;
    p.codeFiles = code.files;
    p.brain = brainSummary(p.path); // null if it is not an RSC project
    p.score = (p.loc || 0) + p.sessions;
    p.agents.sort((a, b) => a.startedAt - b.startedAt);
    delete p.bytes;
    return p;
  }).sort((a, b) => b.score - a.score || b.sessions - a.sessions);
  // size from 1 to 5 for the list (log scale: 0.5k → 1 · 64k → 4 · 500k → 5). src/hq/layout.js works out the zone
  for (const p of list) p.tier = p.loc ? Math.max(1, Math.min(5, Math.ceil((Math.log2(p.loc / 500) + 1) / 2.4))) : 1;
  lastProjects = new Set(list.map((p) => p.path));
  return { now, rules: RULES, projects: list.slice(0, 24) };
}
