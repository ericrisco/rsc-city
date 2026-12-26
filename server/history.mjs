// The conversation of a session, read from the log its program writes: in stretches from the end, because a log can weigh
// hundreds of MB, and with what each step ran, answered and changed when somebody opens it.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describeTool, describeCodexCall, describeAgy } from './collect.mjs';
import { logOf, kindOf, callsOf, requestOf, changesOf, askedOf, failedStep, answerOf } from './antigravity.mjs';
import { apart } from './attach.mjs';

const CLAUDE_DIR = process.env.RSC_CITY_CLAUDE_DIR || path.join(os.homedir(), '.claude', 'projects');
const CODEX_DIR = process.env.RSC_CITY_CODEX_DIR || path.join(os.homedir(), '.codex', 'sessions');

// ---------- find the session ----------
const fileCache = new Map();
export const forgetFile = (provider, id) => fileCache.delete(provider + ':' + id);
export async function sessionFile(provider, id) {
  if (provider === 'antigravity') return logOf(id, true);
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

// has anything been written since the last time?
export async function stampOf(provider, id) {
  const file = await sessionFile(provider, id), st = file && await fsp.stat(file).catch(() => null);
  return st ? `${st.size}-${Math.round(st.mtimeMs)}` : '';
}

// ---------- each line, what it says ----------
const SYSTEM_TEXT = /^\s*(<(command-|local-command|system-reminder|environment_context|user_instructions|permissions|collaboration_mode|skills_instructions|task-notification|bash-|user-prompt)|# AGENTS\.md instructions)/;
const list = (x) => (Array.isArray(x) ? x.filter((c) => c && typeof c === 'object') : []);
const PIC_TAG = /^<(image\b[^>]*|\/image)>$/; // Codex puts them around each picture
const textOf = (content) => (typeof content === 'string' ? content
  : list(content).filter((c) => ['text', 'input_text', 'output_text'].includes(c.type) && !PIC_TAG.test(c.text)).map((c) => c.text).join('\n'));
const isPic = (c) => c.type === 'image' || c.type === 'input_image';

function describeOther(isCut) { return isCut ? 'Here the conversation was summarised to make room' : 'Thought about it'; }
const CUT = describeOther(true);
const said = (role, content, ts) => {
  const { text, files } = role === 'user' ? apart(textOf(content).trim()) : { text: textOf(content).trim(), files: [] }, pics = list(content).filter(isPic).length;
  if (SYSTEM_TEXT.test(text) || (!text && !pics && !files.length)) return [];
  return [{ role, text, ts, ...(files.length ? { files } : pics ? { pics } : {}) }]; // the pictures are among the files
};
const step = (id, text, ts) => ({ role: 'tool', text, ts, id });
const thought = (id, text, ts) => (id && String(text || '').trim() ? [{ ...step(id, describeOther(false), ts), state: 'ok' }] : []);
// what came back from a step: whether it failed and how many lines it changed
function changed(files) {
  let plus = 0, minus = 0;
  for (const f of files) for (const h of f.hunks) for (const l of h.lines) { if (l[0] === '+') plus++; else if (l[0] === '-') minus++; }
  return files.length ? { plus, minus } : {};
}

function readClaude(e, meta) {
  if (e.cwd) meta.cwd = e.cwd;
  if (e.permissionMode) meta.mode = e.permissionMode;
  if (e.type === 'ai-title') meta.title = e.aiTitle;
  if (e.type === 'assistant' && e.message?.model) meta.model = e.message.model;
  if (e.isSidechain) return [];
  const ts = e.timestamp;
  if (e.type === 'system' && e.subtype === 'compact_boundary') return [{ role: 'cut', text: CUT, ts }];
  // what you write while it works: it is only kept here
  const a = e.attachment;
  if (e.type === 'attachment' && a?.type === 'queued_command' && a.commandMode === 'prompt' && !a.isMeta && !e.isMeta && a.origin?.kind !== 'peer') return said('user', a.prompt, ts);
  if (e.isMeta || e.isCompactSummary || (e.type !== 'user' && e.type !== 'assistant')) return [];
  const c = e.message?.content;
  if (e.type === 'user') {
    const back = list(c).filter((x) => x.type === 'tool_result');
    if (!back.length) return said('user', c, ts);
    return back.map((x) => ({ back: x.tool_use_id, error: !!x.is_error, ...(x.is_error || back.length > 1 ? {} : changed(claudeFiles('', {}, e.toolUseResult))) }));
  }
  if (typeof c === 'string') return said('assistant', c, ts);
  return list(c).flatMap((x) => (x.type === 'tool_use' ? [step(x.id, describeTool(x.name, x.input || {}), ts)]
    : x.type === 'thinking' ? thought(e.uuid, x.thinking, ts)
      : x.type === 'text' ? said('assistant', [x], ts) : []));
}

const isCall = (p) => p.type === 'function_call' || p.type === 'custom_tool_call';
const isAnswer = (p) => p.type === 'function_call_output' || p.type === 'custom_tool_call_output';
function readCodex(e, meta) {
  const p = e.payload || {}, ts = e.timestamp;
  if (e.type === 'session_meta' && p.cwd) meta.cwd = p.cwd;
  if (e.type === 'turn_context') { if (p.cwd) meta.cwd = p.cwd; if (p.model) meta.model = p.model; if (p.sandbox_policy?.mode) meta.mode = p.sandbox_policy.mode; }
  if (e.type === 'compacted') return [{ role: 'cut', text: CUT, ts }];
  if (e.type === 'event_msg' && p.type === 'item_completed' && p.item?.type === 'FileChange') return [{ files: changed(codexFiles(p.item.changes)) }];
  if (e.type !== 'response_item') return [];
  if (p.type === 'message' && (p.role === 'user' || p.role === 'assistant')) return said(p.role, p.content, ts);
  if (p.type === 'reasoning') return thought(p.id, textOfSummary(p), ts);
  if (isCall(p)) return [step(p.call_id || p.id, describeCodexCall(p.name, p.arguments ?? p.input), ts)];
  if (isAnswer(p)) return [{ back: p.call_id, error: codexAnswer(p.output).error }];
  return [];
}
// Antigravity: what a tool answered has no name of its own. It comes after the step that called it, in the same order (`next`)
function readAgy(e, meta) {
  const ts = e.created_at, kind = kindOf(e), n = e.step_index;
  if (e.model) meta.model = e.model;
  if (kind === 'user') return said('user', requestOf(e.content), ts);
  if (kind === 'error') return said('assistant', e.content || e.error, ts);
  if (kind === 'result') return [{ back: 'next', n, error: failedStep(e), running: /^(RUNNING|PENDING|QUEUED|WAITING|GENERATING)$/.test(e.status) }];
  if (kind !== 'model') return [];
  return [...(e.thinking ? thought(`${n}.t`, e.thinking, ts) : []), ...said('assistant', e.content, ts), ...callsOf(e).map((c, k) => ({ ...step(`${n}.${k}`, describeAgy(c), ts), next: n, ...changed(changesOf(c)) }))];
}
const READ = { claude: readClaude, codex: readCodex, antigravity: readAgy };
const textOfSummary = (p) => list(p.summary).map((s) => s.text || '').join('\n\n');

function readLine(provider, line, at) {
  let e;
  try { e = JSON.parse(line); } catch { return { items: [], meta: {} }; } // half written, or not ours
  const meta = {};
  if (!e || typeof e !== 'object') return { items: [], meta };
  try { return { items: READ[provider](e, meta).map((x) => ({ ...x, at })), meta }; } catch { return { items: [], meta }; } // a shape we do not know
}

// the steps in a row go together, and each one learns how it went
function together(items) {
  const out = [], steps = new Map();
  let lastStep = null, queue = [], turn = null; const told = new Map(); // queue: the steps of Antigravity that wait for their answer
  for (const x of items) {
    if (x.files && !x.role) { if (lastStep && x.files.plus != null) { lastStep.plus = (lastStep.plus || 0) + x.files.plus; lastStep.minus = (lastStep.minus || 0) + x.files.minus; } continue; } // Codex tells the changes between the step and its answer
    if ('back' in x) {
      // the same step can be told twice, first while it runs and then when it ends
      const s = x.back !== 'next' ? steps.get(x.back) : x.n != null && told.has(x.n) ? told.get(x.n) : queue.shift();
      if (x.back === 'next' && s && x.n != null) told.set(x.n, s);
      if (s && !x.running) { s.state = x.error ? 'error' : 'ok'; if (x.error && x.back === 'next') { delete s.plus; delete s.minus; } // it changed nothing
        if (x.plus != null) Object.assign(s, { plus: x.plus, minus: x.minus }); }
      continue;
    }
    if (x.role !== 'tool') { out.push({ ...x }); continue; }
    const s = { id: x.id, at: x.at, text: x.text, ...(x.state ? { state: x.state } : {}), ...(x.plus != null ? { plus: x.plus, minus: x.minus } : {}) };
    if (x.next != null) { if (turn !== x.next) { turn = x.next; queue = []; } queue.push(s); }
    if (!s.state) steps.set(x.id, lastStep = s);
    const g = out.at(-1);
    if (g?.role === 'tool') { g.steps.push(s); g.text = s.text; g.count = g.steps.length; } else out.push({ role: 'tool', text: s.text, ts: x.ts, at: x.at, count: 1, steps: [s] });
  }
  return out;
}

// ---------- by stretches, from the end ----------
const STRETCH = 4 * 1024 * 1024;
const ENOUGH = 10; // with these, a page is worth showing without reading further back
const AT_MOST = 64 * 1024 * 1024;

async function readAt(fh, from, to) {
  const buf = Buffer.alloc(to - from);
  let n = 0;
  while (n < buf.length) { const { bytesRead } = await fh.read(buf, n, buf.length - n, from + n); if (!bytesRead) break; n += bytesRead; }
  return buf.subarray(0, n);
}

// The last messages, or the last ones before a point. `from` is where the first one starts: with it you ask for the ones before,
// and `to` is how far it has read: a later page that starts beyond it has left something in the middle.
export async function history(provider, id, { limit = 40, before } = {}) {
  const none = { messages: [], meta: {}, from: 0, to: 0, more: false };
  const file = await sessionFile(provider, id), fh = file && await fsp.open(file, 'r').catch(() => null);
  if (!fh) return none;
  try {
    const { size } = await fh.stat(), to = before > 0 ? Math.min(before, size) : size;
    let start = to, rest = [], items = [], meta = {}, page = [];
    // how the last steps of an earlier page ended can be said a little further on
    if (to < size) for (const l of (await readAt(fh, to, Math.min(size, to + STRETCH / 8))).toString('utf8').split('\n')) {
      const more = l ? readLine(provider, l, to).items : [];
      if (provider === 'antigravity' && more.some((x) => !('back' in x))) break; // the answers from here on belong to other steps
      items.push(...more.filter((x) => 'back' in x));
    }
    while (start > 0) {
      const next = Math.max(0, start - STRETCH);
      const buf = Buffer.concat([await readAt(fh, next, start), ...rest]);
      start = next;
      const cut = start ? buf.indexOf(10) : -1; // the first line comes cut: it waits for the next stretch
      if (start && cut < 0) { rest = [buf]; continue; }
      rest = start ? [buf.subarray(0, cut + 1)] : [];
      const found = [];
      let older = {};
      for (let i = cut + 1; i < buf.length;) {
        let end = buf.indexOf(10, i);
        if (end < 0) end = buf.length;
        if (end > i) { const r = readLine(provider, buf.toString('utf8', i, end), start + i); found.push(...r.items); older = { ...older, ...r.meta }; }
        i = end + 1;
      }
      items = found.concat(items);
      meta = { ...older, ...meta };
      page = together(items);
      if (page.length > Math.min(limit, ENOUGH) || (to - start > AT_MOST && page.length > 1)) break;
    }
    // the first one can be a group of steps that comes from before: it stays for the next page, unless this is the beginning
    let first = start > 0 ? 1 : 0;
    if (page.length - first > limit) first = page.length - limit;
    const joined = (i) => page[i].at === (page[i - 1].steps?.at(-1).at ?? page[i - 1].at); // one line can say several things, the first of them in the group before
    while (first > 0 && first < page.length && joined(first)) first--;
    if (first === 0 && start > 0) first = Math.max(0, page.findIndex((x, i) => i > 0 && !joined(i)));
    const messages = page.slice(first), from = messages.length ? messages[0].at : 0;
    return { messages, meta, from, to, more: first > 0 };
  } finally { await fh.close(); }
}

// ---------- a step, opened ----------
const LONG = 100_000, LINES = 2000;
// notes of the program to the agent, inside what a tool answered. By hand and not with a pattern: with thousands of them left open, it would take minutes
function unnoted(s) {
  const A = '<system-reminder>', B = '</system-reminder>';
  let out = '', i = 0;
  for (;;) {
    const a = s.indexOf(A, i), b = a < 0 ? -1 : s.indexOf(B, a);
    if (b < 0) return out + s.slice(i);
    out += s.slice(i, a); i = b + B.length;
  }
}
const clean = (s) => unnoted(s.replace(/\x1b\[[0-9;?]{0,20}[A-Za-z]/g, '')).replace(/<\/?tool_use_error>/g, '').trimEnd();
function clip(s) {
  s = String(s ?? '');
  const text = clean(s.slice(0, LONG * 2)), cut = Math.max(0, text.length - LONG) + Math.max(0, s.length - LONG * 2);
  return cut ? { text: text.slice(0, LONG), cut } : { text };
}
const PIC = /^image\/(png|jpeg|gif|webp)$/;
const picture = (type, data) => (PIC.test(type) && /^[A-Za-z0-9+/=\s]+$/.test(data || '') ? [{ image: `data:${type};base64,${data}` }] : []);
function pieces(content, cut = clip) {
  if (typeof content === 'string') return content.trim() ? [cut(content)] : [];
  return list(content).flatMap((c) => {
    if (c.type === 'image') return picture(c.source?.media_type, c.source?.data);
    if (c.type === 'input_image') { const m = String(c.image_url || '').match(/^data:([^;]+);base64,(.*)$/s); return m ? picture(m[1], m[2]) : []; }
    if (c.type === 'tool_reference') return [{ text: String(c.tool_name) }];
    return typeof c.text === 'string' && c.text.trim() ? [cut(c.text)] : [];
  });
}

const split = (s, sign) => { const l = String(s ?? '').split('\n'); if (l.length > 1 && l.at(-1) === '') l.pop(); return l.map((x) => sign + x); };
const whole = (text, sign) => (text ? [{ old: 1, new: 1, lines: split(text, sign) }] : []);
function claudeFiles(name, input, r) {
  if (Array.isArray(r?.structuredPatch) && typeof r.filePath === 'string') {
    const hunks = list(r.structuredPatch).map((h) => ({ old: h.oldStart, new: h.newStart, lines: strings(h.lines) }));
    return [{ path: r.filePath, hunks: hunks.length || r.type !== 'create' ? hunks : whole(r.content, '+') }];
  }
  const swap = (x) => [...split(x.old_string, '-').filter((l) => l !== '-' || x.old_string), ...split(x.new_string, '+').filter((l) => l !== '+' || x.new_string)];
  if (name === 'Edit') return [{ path: input.file_path, hunks: [{ lines: swap(input) }] }];
  if (name === 'MultiEdit') return [{ path: input.file_path, hunks: list(input.edits).map((x) => ({ lines: swap(x) })) }];
  if (name === 'Write') return [{ path: input.file_path, hunks: whole(input.content, '+') }];
  return [];
}
const strings = (x) => (Array.isArray(x) ? x.map(String) : []);
function codexFiles(changes) {
  return Object.entries(changes && typeof changes === 'object' ? changes : {}).map(([file, c]) => ({
    path: c?.move_path || file,
    hunks: c?.type === 'add' ? whole(c.content, '+') : c?.type === 'delete' ? whole(c.content, '-') : unified(c?.unified_diff),
  }));
}
function unified(diff) {
  const hunks = [];
  for (const l of String(diff || '').split('\n')) {
    const m = l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (m) hunks.push({ old: +m[1], new: +m[2], lines: [] });
    else if (hunks.length && /^[ +-]/.test(l)) hunks.at(-1).lines.push(l);
  }
  return hunks;
}
function fewer(files) { // a file of 50,000 lines is not for reading here
  let left = LINES;
  return files.map((f) => {
    let cut = 0;
    const hunks = f.hunks.map((h) => { const lines = h.lines.slice(0, left).map((l) => (l.length > 1000 ? l.slice(0, 1000) + '…' : l)); cut += h.lines.length - lines.length; left -= lines.length; return { ...h, lines }; }).filter((h) => h.lines.length);
    return { ...f, hunks, ...(cut ? { cut } : {}) };
  });
}

const pretty = (x) => { if (typeof x === 'string') return x; const e = Object.entries(x || {}); return e.length === 1 && typeof e[0][1] === 'string' ? e[0][1] : e.length ? JSON.stringify(x, null, 2) : ''; };
const asked = (kind, text) => (text ? [{ kind, ...clip(text) }] : []);
function claudeAsked(name, i = {}) {
  if (name === 'Bash' || name === 'PowerShell') return asked('command', i.command);
  if (name === 'Agent' || name === 'Task') return asked('prompt', i.prompt);
  if (['Edit', 'MultiEdit', 'Write'].includes(name)) return []; // the changes already say it
  return asked('input', pretty(i));
}
// Codex writes a little program that calls its tools: what matters is the order inside
const STRING = /["']?\b(?:cmd|command)["']?\s*:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)/g;
const unquote = (s) => { try { return JSON.parse(s); } catch { return s.slice(1, -1).replace(/\\n/g, '\n').replace(/\\(["'`\\])/g, '$1'); } };
function codexAsked(name, raw) {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '');
  let a = null;
  try { a = JSON.parse(text); } catch { /* a program, not a list of values */ }
  if (a && typeof a === 'object') { const cmd = a.command || a.cmd; return cmd ? asked('command', Array.isArray(cmd) ? cmd.join(' ') : cmd) : asked('input', pretty(a)); }
  const orders = name === 'exec' ? [...text.slice(0, LONG).matchAll(STRING)].map((m) => unquote(m[1])) : [];
  return orders.length ? asked('command', orders.join('\n')) : asked('code', text);
}
function codexAnswer(output) {
  let error = false;
  // it is read whole and cut afterwards: the code it ended with can come after a very long text
  const parts = pieces(output, (text) => ({ text })).flatMap((p) => {
    if (!p.text) return [p];
    if (/^Script (completed|failed|running)[^\n]*\n(Wall time|Script)/.test(p.text)) { if (p.text.startsWith('Script failed')) error = true; const body = p.text.split(/\nOutput:\n?/).slice(1).join('\nOutput:\n'); return body.trim() ? [clip(body)] : []; }
    let r = null;
    if (p.text[0] === '{') try { r = JSON.parse(p.text); } catch { /* it only looks like it */ }
    if (!r || typeof r.output !== 'string') { if (/^(?:Process exited with code|Exit code:?) [1-9]/m.test(p.text.slice(0, 500))) error = true; return [clip(p.text)]; }
    const code = r.exit_code ?? r.metadata?.exit_code;
    if (code) error = true;
    return r.output.trim() ? [clip(r.output)] : [];
  });
  return { parts, error };
}

// a step or a picture, from the line where it starts. Without that point (it has just arrived), it is looked for near the end
export async function detail(provider, id, { step: want = '', at } = {}) {
  const file = await sessionFile(provider, id), fh = file && await fsp.open(file, 'r').catch(() => null);
  if (!fh) return null;
  try {
    const { size } = await fh.stat();
    let pos = at >= 0 ? at : Math.max(0, size - STRETCH), rest = Buffer.alloc(0), out = null;
    const until = Math.min(size, pos + AT_MOST);
    while (pos < until) {
      const buf = Buffer.concat([rest, await readAt(fh, pos, Math.min(until, pos + STRETCH / 4))]);
      pos = Math.min(until, pos + STRETCH / 4);
      let i = 0;
      for (let end; (end = buf.indexOf(10, i)) >= 0; i = end + 1) {
        const line = buf.subarray(i, end);
        if (!want) return { pics: picsOf(JSON.parse(line.toString())) };
        if (provider !== 'antigravity' && !line.includes(want) && !(out && line.includes('"FileChange"'))) continue;
        let e;
        try { e = JSON.parse(line.toString()); } catch { continue; }
        try { out = DETAIL[provider](e, want, out) || out; } catch { continue; } // a shape we do not know
        if (out?.done) return tidy(out);
      }
      rest = buf.subarray(i);
    }
    return out && tidy(out);
  } catch (e) {
    if (e instanceof SyntaxError) return null; // that point is not the start of a line
    throw e;
  } finally { await fh.close(); }
}
const picsOf = (e) => pieces(e?.message?.content || e?.attachment?.prompt || e?.payload?.content).filter((p) => p.image).map((p) => p.image);
const tidy = ({ name, given, left, seen, mine, ...d }) => ({ ...d, files: fewer(d.files) });

function claudeDetail(e, want, out) {
  if (!out && e.type === 'assistant') {
    if (e.uuid === want) return { asked: [], files: [], output: list(e.message?.content).filter((x) => x.type === 'thinking').map((x) => clip(x.thinking)), done: true };
    const t = list(e.message?.content).find((x) => x.type === 'tool_use' && x.id === want);
    return t && { name: t.name, given: t.input || {}, asked: claudeAsked(t.name, t.input), files: claudeFiles(t.name, t.input || {}), output: [], done: false };
  }
  const back = out && e.type === 'user' && list(e.message?.content).find((x) => x.type === 'tool_result' && x.tool_use_id === want);
  if (!back) return null;
  const r = e.toolUseResult, files = back.is_error ? out.files : claudeFiles(out.name, out.given, r);
  const plain = typeof r?.stdout === 'string' && !back.is_error && !r.isImage ? [r.stdout, r.stderr].filter(Boolean).join('\n') : ''; // whole, when what the agent got was cut
  return { ...out, files, output: files.length && !back.is_error ? [] : plain.trim() ? [clip(plain)] : pieces(back.content), error: !!back.is_error, done: true };
}
function codexDetail(e, want, out) {
  const p = e.payload || {};
  if (!out) {
    if (e.type === 'response_item' && p.type === 'reasoning' && p.id === want) return { asked: [], files: [], output: [clip(textOfSummary(p))], done: true };
    return e.type === 'response_item' && isCall(p) && (p.call_id || p.id) === want ? { asked: codexAsked(p.name, p.arguments ?? p.input), files: [], output: [], done: false } : null;
  }
  if (e.type === 'event_msg' && p.item?.type === 'FileChange') return { ...out, files: [...out.files, ...codexFiles(p.item.changes)] };
  if (e.type !== 'response_item' || !isAnswer(p) || p.call_id !== want) return null;
  const { parts, error } = codexAnswer(p.output);
  return { ...out, output: parts, error, done: true };
}
function agyDetail(e, want, out) {
  const kind = kindOf(e), [n, k] = want.split('.');
  if (!out) {
    if (kind !== 'model' || String(e.step_index) !== n) return null;
    if (k === 't') return { asked: [], files: [], output: [clip(e.thinking)], done: true };
    const c = callsOf(e)[k];
    if (!c) return null;
    const files = changesOf(c);
    return { asked: files.length ? [] : asked(...askedOf(c)), files, output: [], left: +k, seen: [], done: false };
  }
  const n2 = e.step_index, mine = out.mine != null; // mine: its answer had begun, and it is told again when it ends
  if (kind === 'model' || kind === 'user') return mine ? null : { ...out, done: true }; // it went on without an answer
  if (kind !== 'result' || (mine ? n2 !== out.mine : out.seen.includes(n2))) return null;
  if (!mine && out.left > 0) return { ...out, left: out.left - 1, seen: n2 == null ? out.seen : [...out.seen, n2] };
  const error = failedStep(e), answer = answerOf(e);
  if (/^(RUNNING|PENDING|QUEUED|WAITING|GENERATING)$/.test(e.status)) return { ...out, mine: n2 ?? -1, output: answer.trim() ? [clip(answer)] : [] };
  return { ...out, output: answer.trim() ? (error || !out.files.length ? [clip(answer)] : []) : out.files.length ? [] : out.output, error, done: true };
}
const DETAIL = { claude: claudeDetail, codex: codexDetail, antigravity: agyDetail };
