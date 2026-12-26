// Windows over the city: talk to an agent, see every project and read a note from the brain.
import { icon } from './icons.js';
import { markdown } from './markdown.js';
import { logo, PROVIDERS } from './providers.js';
import { askInstall } from './install.js';
import { chatLog, picsLabel } from './chatlog.js';
import { fileShelf, filesIn, remember, forgetAll, takeAll, isMine } from './attach.js';
import { STATUS_LABEL, timeAgo } from './kit.js';
import { agentName } from './ui.js';
import { tagChip, tagField, wireTagField } from './tags.js';
import { say, tn, ts, num, locale } from './i18n.js';

const clipTxt = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = num;

// ---------- calls to the server (with the token the server puts in the page) ----------
// The token changes every time the server starts: if the page is older, it asks for it again and retries.
async function refreshToken() {
  try {
    const html = await (await fetch('/', { cache: 'no-store' })).text();
    const m = html.match(/window\.RSC_TOKEN=("[^"]*")/);
    if (m) { window.RSC_TOKEN = JSON.parse(m[1]); return true; }
  } catch {}
  return false;
}

export async function api(path, body, { retried = false, signal } = {}) {
  const raw = body instanceof Blob; // a file goes as it is
  const res = await fetch(path, {
    signal,
    method: body ? 'POST' : 'GET',
    headers: { 'x-rsc-token': window.RSC_TOKEN || '', ...(body ? { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } : {}) },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 403 && !retried && (await refreshToken())) return api(path, body, { retried: true, signal });
  if (!res.ok) { const why = await res.json().catch(() => ({})); throw Object.assign(new Error(ts(why.error) || res.statusText), { missing: why.missing }); }
  return res;
}

// ---------- common frame ----------
let current = null;
export const modalOpen = () => !!current;
export const chatOf = () => current?.agent?.() || null; // whose chat is open

export function openShell(cls, html, onClose) {
  closeModal();
  const back = document.createElement('div');
  back.className = 'mback';
  back.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(back);
  requestAnimationFrame(() => back.classList.add('in'));
  back.addEventListener('pointerdown', (e) => { if (e.target === back) closeModal(); });
  back.querySelector('.x')?.addEventListener('click', () => closeModal());
  current = { el: back, onClose };
  return back.querySelector('.modal');
}

export function closeModal() {
  if (!current) return false;
  const { el, onClose } = current;
  current = null;
  onClose?.();
  el.classList.remove('in');
  setTimeout(() => el.remove(), 250);
  return true;
}

// ============================================================
// Talk to an agent
// ============================================================
const DEMO_MODELS = {
  claude: [{ id: '', label: 'Session model' }, { id: 'claude-opus-5-5', label: 'Opus 5.5' }, { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' }, { id: 'claude-haiku-5-5', label: 'Haiku 5.5' }],
  codex: [{ id: '', label: 'Session model' }, { id: 'gpt-6.3-astra', label: 'gpt-6.3-astra' }],
  antigravity: [{ id: '', label: 'Session model' }, { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen' }],
};
const DEMO_MODES = {
  claude: [{ id: 'auto', label: 'Auto' }, { id: 'acceptEdits', label: 'Accept edits' }, { id: 'plan', label: 'Plan (touches nothing)' }, { id: 'bypassPermissions', label: 'Bypass (never asks)' }],
  codex: [{ id: 'full-auto', label: 'Auto (workspace-write)' }, { id: 'read-only', label: 'Read only' }, { id: 'bypass', label: 'Bypass (no sandbox)' }],
  antigravity: [{ id: 'auto', label: 'Auto' }, { id: 'accept-edits', label: 'Accept edits' }, { id: 'plan', label: 'Plan (touches nothing)' }, { id: 'bypass', label: 'Bypass (never asks)' }],
};

function demoInfo(agent) {
  return {
    meta: { model: agent.model || { codex: 'gpt-6.3-astra', antigravity: 'gemini-4-hydrogen' }[agent.provider] || 'claude-opus-5-5', mode: agent.provider === 'codex' ? 'full-auto' : 'auto' },
    messages: [
      { role: 'user', text: agent.prompt || agent.title || say('Fix the login') },
      { role: 'tool', at: 1, steps: [
        { id: 'demo-read', text: 'Reading src/auth/login.ts', state: 'ok' }, { id: 'demo-edit', text: 'Editing login.ts', state: 'ok', plus: 2, minus: 1 }, { id: 'demo-test', text: 'Terminal: npm test', state: 'ok' }] },
      { role: 'assistant', text: say('Done. I went over **{a}** and left the changes on the branch `{b}`.\n\n- Tests are green\n- You still have to check the wording of the email', { a: agent.title || say('the task'), b: agent.branch || 'main' }) },
    ],
    skills: ['frontend-design', 'code-review', 'debug', 'verify', 'ship', 'secure-coding', 'remotion-video', 'earshot'].map((name, i) => ({ name, description: say('Sample skill for the demo mode.'), source: i < 3 ? 'project' : 'user' })),
    mcps: [{ name: 'context7', type: 'http', source: 'user' }, { name: 'chrome-devtools', type: 'stdio', source: 'user' }, { name: 'postgres', type: 'stdio', source: 'project (.mcp.json)' }],
    models: DEMO_MODELS[agent.provider], modes: DEMO_MODES[agent.provider],
  };
}

const demoStep = ({ id }) => ({ asked: [], files: [], output: [], done: true, ...({
  'demo-read': { asked: [{ kind: 'input', text: 'src/auth/login.ts' }], output: [{ text: '1\texport function login(user) {\n2\t  return session(user);\n3\t}' }] },
  'demo-edit': { files: [{ path: 'src/auth/login.ts', hunks: [{ old: 1, new: 1, lines: [' export function login(user) {', '-  return session(user);', '+  if (!user) throw new Error("no user");', '+  return session(user);', ' }'] }] }] },
  'demo-test': { asked: [{ kind: 'command', text: 'npm test' }], output: [{ text: '# tests 24\n# pass 24\n# fail 0' }] },
}[id]) });

export function openAgentModal(agent, project, { demo, onSummon, onSendHome, onDeleted, onBusy, onTag, onCreated, toast } = {}) {
  // agent can be null: a new agent in the project
  const isNew = !agent;
  let provider = agent?.provider || 'claude';
  let sessionId = agent?.id || null;
  let fresh = isNew;
  let busy = false;
  let reader = null;
  let uploading = null; // your files are on their way to the city: this stops them
  let sending = false; // a message of yours is on its way
  let stamp = '', shown = ''; // how far its log had got the last time, and what is on screen
  const keep = (html, cls) => log.keep(html, cls); // what the log does not say and you have to go on seeing: an error, what the turn cost
  let owed = false; // its window has your message: when it answers, the voice reads it
  let rid = null; // identifies the request in progress, so it can be stopped even without a session yet
  let info = null;
  let tag = agent?.tag || '';
  const tagHtml = () => (tag ? tagChip(tag) + icon('edit', { size: 12 }) : `${icon('tag', { size: 12 })} ${say('Add a tag')}`);
  let speak = localStorage.getItem('rsc-tts') === '1';
  const name = agent ? agentName(agent.id) : say('New agent');
  const canSummon = agent && ['home', 'idle', 'done'].includes(agent.status);

  const m = openShell('agent', `
    <header class="mhead">
      <img class="mlogo" src="${logo(provider)}" alt="">
      <div class="mtitle">
        <div class="mname"><b>${esc(name)}</b>${agent ? `<button class="tagedit" title="${say('Change what it works on')}">${tagHtml()}</button><span class="pill ${agent.status}">${STATUS_LABEL[agent.status]}</span>` : `
          <span class="seg">${Object.entries(PROVIDERS).map(([k, x]) => `<button data-p="${k}"${k === provider ? ' class="on"' : ''}>${x.name}</button>`).join('')}</span>`}</div>
        <div class="msub">${esc(agent?.title || agent?.prompt || say('Start a new session in this project'))}</div>
        <div class="mpath">${esc(project.name)} · ${esc(agent?.cwd || project.path)}${agent?.branch ? ` · ${icon('branch', { size: 11 })} ${esc(agent.branch)}` : ''}</div>
      </div>
      <div class="mactions">
        ${canSummon ? `<button class="btn summon" title="${say('Bring it back to its desk')}">${icon('call', { size: 14 })} ${say('Call')}</button>` : ''}
        ${agent && ['idle', 'done'].includes(agent.status) && onSendHome ? `<button class="btn sendhome" title="${say('Send it home: it comes back when you write to it or call it')}">${icon('home', { size: 14 })} ${say('Go home')}</button>` : ''}
        ${agent ? `<button class="btn clear" title="${say('Start a new session in the same folder')}">${icon('clear', { size: 14 })} ${say('Clear context')}</button>` : ''}
        ${agent ? `<button class="btn danger del" title="${provider === 'antigravity' ? say('Take it out of the city. In Antigravity the conversation stays') : say('Move the session to the trash')}">${icon('trash', { size: 14 })} ${say('Delete')}</button>` : ''}
        <button class="x" title="${say('Close (Esc)')}">${icon('x', { size: 16 })}</button>
      </div>
    </header>
    <div class="mbody">
      <section class="chat">
        <div class="dropnote">${icon('clip', { size: 26 })} ${say('Drop the files here')}</div>
        ${isNew ? `<div class="newtag"><h5>${icon('tag', { size: 13 })} ${say('What will it work on?')}</h5>${tagField()}</div>` : ''}
        <div class="msgs"><div class="hint">${say('Loading the conversation…')}</div></div>
        <div class="composer">
          <div class="cbar">
            <label>${say('Model')} <select class="model"></select></label>
            <label>${say('Mode')} <select class="mode"></select></label>
            <button class="tts ${speak ? 'on' : ''}" title="${say('Read the answers aloud')}">${icon('voice', { size: 14 })} ${say('Voice')}</button>
            <span class="ctx"></span>
          </div>
          <div class="cwin" hidden></div>
          <div class="cfiles" hidden></div>
          <div class="cin">
            <button class="attach" title="${say('Attach files. You can also drop them here or paste a screenshot')}" aria-label="${say('Attach files')}">${icon('clip', { size: 17 })}</button>
            <input class="chooser" type="file" multiple hidden>
            <textarea rows="2" placeholder="${say('Write to {name}…  (Enter sends · Shift+Enter new line)', { name: esc(name) })}"></textarea>
            <button class="mic" title="${say('Dictate')}">${icon('mic', { size: 17 })}</button>
            <button class="send" title="${say('Send')}">${icon('send', { size: 17 })}</button>
          </div>
          <div class="cwarn"></div>
        </div>
      </section>
      <aside class="caps">
        <div class="tabs"><button data-t="skills" class="on">Skills <span></span></button><button data-t="mcps">MCPs <span></span></button></div>
        <input class="filter" placeholder="${say('Filter…')}">
        <ul class="caplist"></ul>
        <p class="capnote"></p>
      </aside>
    </div>`, () => { reader?.cancel(); stopMic(); speechSynthesis?.cancel(); forgetAll(); });

  current.agent = () => sessionId;
  const $ = (s) => m.querySelector(s);
  const msgs = $('.msgs');
  const input = $('textarea');
  const shelf = fileShelf({ shelf: $('.cfiles'), zone: current.el, input, pick: $('.attach'), chooser: $('.chooser'), warn: (t) => toast?.(t, 'help') });
  const tagInput = isNew ? wireTagField(m.querySelector('.newtag')) : null;
  tagInput?.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); input.focus(); } });
  m.querySelector('.tagedit')?.addEventListener('click', (e) => { const b = e.currentTarget; onTag?.(agent.id, b, (t) => { tag = t; b.innerHTML = tagHtml(); }); });
  let tab = 'skills';

  // indicator while the agent works: logo, spinner and what it is doing now
  const thinking = document.createElement('div');
  thinking.className = 'msg thinking';
  function think(text = say('Thinking')) {
    if (!thinking.firstChild) thinking.innerHTML = `<img alt=""><div class="tpill">${icon('spin', { size: 16, cls: 'spin' })}<span class="t"></span><i class="dots"><b></b><b></b><b></b></i></div>`;
    if (!thinking.firstChild.src.endsWith(logo(provider))) thinking.firstChild.src = logo(provider);
    thinking.querySelector('.t').textContent = text;
    return thinking;
  }

  // one message; the steps are drawn by the log
  function bubble({ role, text, pics, files, at, html, cls = '' }) {
    const d = document.createElement('div');
    d.className = `msg ${role === 'cut' ? 'sys divider' : role} ${cls}`;
    if (role === 'assistant') d.innerHTML = `<img src="${logo(provider)}" alt=""><div class="md">${markdown(text)}</div>`;
    else if (role === 'user') d.innerHTML = `<div class="md">${esc(text).replace(/\n/g, '<br>')}</div>`;
    else if (role === 'cut') d.innerHTML = `<span>${esc(ts(text))}</span>`;
    else d.innerHTML = html;
    if (role === 'user' && html) d.insertAdjacentHTML('beforeend', html);
    if (files) { const down = log.isDown(); d.append(filesIn(files, bringFile, () => { if (down) log.toEnd(); })); }
    if (pics) showPics(d, pics, at);
    return d;
  }
  const bringFile = async ({ id, name: called }) => (await api(`/api/attach?id=${id}&name=${encodeURIComponent(called)}`)).blob();
  // the pictures you sent it travel apart: they can weigh several MB
  async function showPics(d, n, at) {
    const p = document.createElement('div');
    p.className = 'pics';
    p.textContent = picsLabel(n);
    d.append(p);
    try {
      const { pics } = await askStep({ at });
      const down = log.isDown();
      if (pics.length) p.innerHTML = pics.map((x) => `<a href="${esc(x)}" download><img src="${esc(x)}" alt="${say('Image')}"></a>`).join('');
      for (const i of p.querySelectorAll('img')) i.addEventListener('load', () => { if (down) log.toEnd(); });
    } catch { /* it still says how many there are */ }
  }

  // of: the session of what is on screen; for a moment, a new one can be starting
  const where = (of) => `provider=${provider}&id=${encodeURIComponent(of || sessionId)}`;
  const askStep = async ({ id = '', at }, of) => (await api(`/api/agent/step?${where(of)}&step=${encodeURIComponent(id)}${Number.isFinite(at) ? `&at=${at}` : ''}`)).json();
  const log = chatLog(msgs, { root: agent?.cwd || project.path, draw: bubble, step: demo ? demoStep : askStep, older: async (from, of) => (await api(`/api/agent/older?${where(of)}&before=${from}`)).json() });

  function renderCaps() {
    if (!info) return;
    const q = $('.filter').value.trim().toLowerCase();
    const list = (tab === 'skills' ? info.skills : info.mcps).filter((x) => !q || (x.name + ' ' + (x.description || '')).toLowerCase().includes(q));
    m.querySelector('[data-t="skills"] span').textContent = info.skills.length;
    m.querySelector('[data-t="mcps"] span').textContent = info.mcps.length;
    $('.caplist').innerHTML = list.map((x) => tab === 'skills'
      ? `<li><b>/${esc(x.name)}</b><small>${esc(ts(x.source))}</small><p>${esc(x.description)}</p></li>`
      : `<li><b>${esc(x.name)}</b><small>${esc(ts(x.source))} · ${esc(x.type)}${x.status ? ` · <i class="st ${x.status === 'connected' ? 'ok' : 'ko'}">${esc(x.status)}</i>` : ''}</small></li>`).join('')
      || `<li class="none">${say('Nothing here.')}</li>`;
    $('.capnote').textContent = tab === 'mcps' && !info.live ? say('The status of each MCP shows after the first message.') : '';
  }

  function fillSelects() {
    const sel = (el, items, value) => { el.innerHTML = items.map((o) => `<option value="${esc(o.id)}">${esc(ts(o.label))}</option>`).join(''); el.value = items.some((o) => o.id === value) ? value : items[0]?.id || ''; };
    const saved = JSON.parse(localStorage.getItem('rsc-prefs-' + provider) || '{}');
    sel($('.model'), info.models, saved.model ?? '');
    const sessionMode = info.meta?.mode === 'bypassPermissions' || info.meta?.mode === 'acceptEdits' || info.meta?.mode === 'plan' ? info.meta.mode : null;
    sel($('.mode'), info.modes, saved.mode || sessionMode || info.modes[0].id);
    $('.model').options[0].textContent = info.meta?.model ? say('Session model ({m})', { m: info.meta.model }) : say('Default');
    warn();
  }

  // it is halfway through something in a window of its own: working, or waiting for your permission
  const inTheMiddle = () => !!agent && !fresh && sessionId === agent.id && !info?.running && (info?.status ? info.status === 'working' || !!info.asks : agent.status === 'working');

  function warn() {
    const mode = $('.mode').value;
    const w = [], way = fresh || demo ? '' : info?.way;
    const inWindow = way === 'inbox' || way === 'queue'; // it goes with what that window has chosen
    $('.model').disabled = $('.mode').disabled = inWindow;
    const missing = info?.missing; // the program to talk to it
    $('.cwin').hidden = !inWindow && way !== 'deaf' && !missing;
    if (missing) {
      $('.cwin').innerHTML = `${icon('warn', { size: 16 })}<span>${say('To talk to Antigravity you need its terminal program, agy, and it is not on this computer.')}</span><button class="btn how">${say('How to install it')}</button>`;
      $('.how').addEventListener('click', () => install());
    }
    if (updated && (inWindow || way === 'deaf')) $('.cwin').innerHTML = `${icon('ok', { size: 16 })}<span>${say('Plugin updated. Type /reload-plugins in the windows you already had open, or close them and open them again.')}</span>`;
    else if (info?.old && (inWindow || way === 'deaf')) {
      $('.cwin').innerHTML = `${icon('warn', { size: 16 })}<span>${say('Your Claude Code has an old version of the plugin that brings your messages to its windows.')}</span><button class="btn connect">${say('Update')}</button>`;
      $('.connect').addEventListener('click', renew);
    } else if (inWindow) $('.cwin').innerHTML = `${icon('ok', { size: 16 })}<span>${say('You have it open in a window: your message goes there, with the model and the mode of that window.')}</span>`;
    else if (way === 'deaf') {
      $('.cwin').innerHTML = `${icon('warn', { size: 16 })}<span>${info.inbox ? say('That window was open before you connected them. Type /reload-plugins in it, or close it and open it again.') : say('You have it open in a window, and it will not see what you write here. Connecting them installs a small plugin in your Claude Code.')}</span>${info.inbox ? '' : `<button class="btn connect">${say('Connect my windows')}</button>`}`;
      $('.connect')?.addEventListener('click', connect);
    }
    if (inWindow) { $('.cwarn').innerHTML = ''; $('.ctx').textContent = say('session {id}', { id: sessionId.slice(0, 8) }); return; }
    if (/bypass/i.test(mode)) w.push(say('Bypass: the agent can run and write without asking for permission.'));
    if (inTheMiddle()) w.push(provider === 'claude' ? say('It is working in another terminal: your message goes to a copy of the session (fork) so as not to get in its way.') : say('It is working in another terminal: wait for it to finish or clear the context.'));
    if (mode === 'plan') w.push(say('Plan mode: it proposes, it touches no files.'));
    $('.cwarn').innerHTML = w.map((x) => `<div>${icon('warn', { size: 13 })}<span>${esc(x)}</span></div>`).join('');
    $('.ctx').textContent = fresh ? say('Clean context · new session') : sessionId ? say('session {id}', { id: sessionId.slice(0, 8) }) : '';
  }

  // agy is missing: how to install it. When it is there, what you had written goes out
  function install(then) {
    const look = async () => (info.missing = (await (await api(`/api/project/caps?project=${encodeURIComponent(project.path)}&provider=${provider}`)).json()).missing);
    askInstall(info.missing, { look, found: () => { warn(); then?.(); }, toast });
  }

  async function load() {
    try {
      if (demo) info = demoInfo(agent || { provider });
      else if (isNew) info = await (await api(`/api/project/caps?project=${encodeURIComponent(project.path)}&provider=${provider}`)).json();
      else info = await (await api(`/api/agent?provider=${provider}&id=${encodeURIComponent(agent.id)}`)).json();
    } catch (e) {
      msgs.innerHTML = `<div class="hint err">${say('I could not read the agent: {why}', { why: esc(e.message) })}</div>`;
      return;
    }
    stamp = info.stamp || '';
    draw();
    shown = seen();
    fillSelects();
    renderCaps();
    (tagInput || input).focus();
    if (info.running) setBusy(true);
    if (!demo && !watching) { watching = true; watch(); }
  }

  let updated = false;
  // it installs the plugin with which your Claude Code windows take the messages of the city
  async function connect(e) {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = say('Connecting…');
    try {
      await api('/api/inbox/install', {});
      info.inbox = true;
      toast?.(say('Connected. The windows you open from now on already are.'), 'done');
    } catch (err) { toast?.(`${say('Could not connect them:')} ${ts(err.message)}`, 'help'); }
    warn();
  }

  // the city brings a newer plugin than yours. Nobody tells which one an open window is using, so the notice stays
  async function renew(e) {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = say('Updating…');
    try { await api('/api/inbox/update', {}); info.old = false; updated = true; } catch (err) { toast?.(`${say('Could not update it:')} ${ts(err.message)}`, 'help'); }
    warn();
  }

  // The conversation as it is, whoever moves it: you from here, or you from its window.
  let letters = [], lettersOn = '';
  function draw() {
    const first = !shown;
    log.take(isNew && !sessionId ? { messages: [] } : info, sessionId);
    const said = JSON.stringify(info.letters || []);
    if (said !== lettersOn) {
      lettersOn = said;
      letters = (info.letters || []).map((l) => {
        const b = bubble({ role: 'user', text: l.text, files: l.files?.length ? l.files : undefined, cls: l.error ? 'unread err' : 'unread' });
        b.insertAdjacentHTML('beforeend', `<small>${l.error ? `${icon('alert', { size: 15 })} ${esc(ts(l.error))}` : `${icon('spin', { size: 15, cls: 'spin' })} ${say('On its way to the window: it reads it as soon as it can')}`}</small>`);
        return b;
      });
    }
    const after = [...letters], working = info.running || info.status === 'working';
    if (demo) { /* nothing is moving */ } else if (working) after.push(think(info.status === 'working' ? clipTxt(ts(info.activity), 70) : say('Still working')));
    else if (info.status === 'help' && info.asks) after.push(bubble({ role: 'sys', cls: 'asks', html: `<span>${icon('hand', { size: 16 })} ${esc(clipTxt(ts(info.activity), 90))}. ${say('Answer it in its window.')}</span>` }));
    if (log.empty && !after.length) after.push(hint(isNew ? say('Write the first task. A new session will open in the project folder.') : say('No messages to show.')));
    log.draw(after, !demo && !!working);
    if (first) log.toEnd();
  }
  function hint(html) { const d = document.createElement('div'); d.className = 'hint'; d.textContent = html; return d; }
  const seen = () => JSON.stringify([stamp, info.letters, info.running, info.status, ts(info.activity)]);

  let watching = false;
  async function watch() {
    while (current?.el?.contains(m)) {
      await new Promise((r) => setTimeout(r, 2000));
      if (sending || fresh || !sessionId || document.hidden) continue;
      let next;
      try { next = await (await api(`/api/agent?live=1&provider=${provider}&id=${encodeURIComponent(sessionId)}&stamp=${stamp}`)).json(); } catch { continue; } // the city has not read it yet
      if (sending || fresh || !current?.el?.contains(m)) continue;
      if (next.status !== info.status) { const p = m.querySelector('.mname .pill'); if (p && STATUS_LABEL[next.status]) { p.className = `pill ${next.status}`; p.textContent = STATUS_LABEL[next.status]; } }
      const now = () => `${info.way}${info.inbox}${info.old}${info.status}${info.asks}${!!info.missing}`, way = now();
      Object.assign(info, next);
      stamp = next.stamp;
      if (way !== now() && !m.querySelector('.connect:disabled')) warn();
      if (busy !== !!info.running) setBusy(!!info.running);
      if (seen() === shown) continue;
      shown = seen();
      draw();
      const last = info.messages?.at(-1);
      if (owed && !info.letters?.length && info.status !== 'working' && last?.role === 'assistant') { owed = false; read(last.text); }
    }
  }

  // ----- send -----
  async function sendMsg() {
    const text = input.value.trim();
    if ((!text && !shelf.count) || busy) return;
    if (info?.missing) { install(sendMsg); return; }
    input.value = '';
    const mine = { text, files: shelf.take() }; // if it does not get there, it comes back whole
    stopMic();
    const prefs = { model: $('.model').value, mode: $('.mode').value };
    localStorage.setItem('rsc-prefs-' + provider, JSON.stringify(prefs));
    setBusy(true);
    sending = true;
    let given = false, posted = false, reached = false; // reached: the city took the message
    let inWindow = false, failed = false; // it went to a window of yours
    log.add({ role: 'user', ...onScreen(mine) }, [think()]);
    log.toEnd();
    let lastText = '';
    const onEvent = (ev) => {
      if (ev.type === 'window') { inWindow = true; think(say('On its way to the window: it reads it as soon as it can')); }
      else if (ev.type === 'init') {
        if (ev.sessionId && ev.sessionId !== sessionId) {
          sessionId = ev.sessionId;
          if (isNew && m.querySelector('.newtag')) { tag = tagInput.value.trim(); onCreated?.(sessionId, tag); m.querySelector('.newtag').remove(); m.querySelector('.mname > b').innerHTML = `${esc(agentName(sessionId))} ${tagChip(tag)}`; }
          if (fresh) keep(`<span>${say('New session')} <code>${esc(ev.sessionId.slice(0, 8))}</code>${ev.model ? ` · ${esc(ev.model)}` : ''}</span>`, 'divider');
        }
        fresh = false;
        if (ev.mcps?.length && info) { info.live = ev; for (const x of info.mcps) { const s = ev.mcps.find((y) => y.name === x.name); if (s) x.status = s.status; } renderCaps(); }
        warn();
      } else if (ev.type === 'tool') log.add({ role: 'tool', id: ev.id, text: ev.text }, [think(clipTxt(ts(ev.text), 70))]);
      else if (ev.type === 'text') { lastText = ev.text; log.add({ role: 'assistant', text: ev.text }); }
      else if (ev.type === 'error') { failed = true; (inWindow ? (html) => log.add({ role: 'sys', html }) : keep)(`<span class="err">${icon('alert', { size: 13 })} ${esc(ts(ev.text))}</span>`); } // from a window, the message itself carries it
      else if (ev.type === 'done') { if (ev.cost != null) keep(`<span>${icon('ok', { size: 12 })} ${tn(ev.turns || 1, '{n} turn', '{n} turns')} · $${ev.cost.toFixed(3)}</span>`, 'divider'); }
    };
    try {
      if (demo) await demoStream(text || mine.files.map((f) => f.name).join(', '), onEvent);
      else {
        if (mine.files.length) {
          think(say('Attaching the files…'));
          uploading = new AbortController();
          try { await takeAll(mine.files, async (x, signal) => (await api(`/api/attach?name=${encodeURIComponent(x.name)}`, x.file, { signal })).json(), uploading.signal); } finally { uploading = null; }
          for (const x of mine.files) remember(x.id, x.url);
          think();
        }
        rid = Math.random().toString(36).slice(2) + Date.now().toString(36);
        posted = true;
        const res = await api('/api/agent/send', { rid, provider, id: fresh ? (agent?.id || null) : sessionId, project: project.path, cwd: agent?.cwd, text, files: mine.files.map(({ id, name: called }) => ({ id, name: called })), tag: isNew ? tag || tagInput.value.trim() : '', ...prefs, fresh, fork: inTheMiddle() });
        reached = true;
        reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i); buf = buf.slice(i + 1);
            if (line.trim()) onEvent(JSON.parse(line));
          }
        }
      }
    } catch (e) {
      if (e.missing) { info.missing = e.missing; warn(); given = comesBack(mine); install(sendMsg); } else if (current && e.name !== 'AbortError') keep(`<span class="err">${icon('alert', { size: 13 })} ${esc(ts(e.message))}</span>`);
      if (!inWindow) failed = true; // if it was already on its way to the window, it goes on
    }
    log.tail([]);
    reader = null;
    sending = false;
    setBusy(false);
    if (!demo && failed && !reached) { // the agent knows nothing of it
      if (posted) for (const x of mine.files) x.id = ''; // the city may not have them any more: next time they go again
      if (info) draw(); else log.reset(); // the chat may not have loaded
      if (!given) giveBack(mine);
      if (!m.isConnected) toast?.(say('It was not sent'), 'help');
      return;
    }
    if (failed && inWindow) comesBack(mine); // so you do not write it again
    else if (failed && !sessionId) giveBack(mine);
    if (inWindow && !failed) { shown = ''; owed = true; } // the next look draws what its window says
    else if (!demo && !inWindow && sessionId) settle(failed && mine);
    read(lastText);
  }

  // what you have just seen arrive, now as its log tells it: with every step to open
  async function settle(unsent) {
    try {
      const next = await (await api(`/api/agent?live=1&provider=${provider}&id=${encodeURIComponent(sessionId)}&stamp=${stamp}`)).json();
      if (sending) return;
      Object.assign(info, next); stamp = next.stamp;
      draw();
      shown = seen();
      if (unsent && !info.messages?.some((x) => isMine(x, unsent))) giveBack(unsent);
      warn();
    } catch { if (unsent) { if (info) draw(); else log.reset(); giveBack(unsent); } } // the next look will do the rest
  }
  // it did not get to the agent: back to the box or, if you are already writing another one, it stays in sight
  function giveBack(it) {
    if (!comesBack(it)) log.keep(`<small>${icon('alert', { size: 15 })} ${say('It was not sent')}</small>`, 'unread err', { role: 'user', ...onScreen(it) });
  }
  function comesBack({ text, files }) {
    if (input.value || shelf.count) return false;
    input.value = text; shelf.put(files);
    return true;
  }
  const onScreen = ({ text, files }) => ({ text, ...(files.length ? { files: files.map(({ id, name: called, url }) => ({ id, name: called, url })) } : {}) });

  function read(text) {
    if (speak && text && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text.replace(/[#*`_>|[\]()]/g, '').slice(0, 1200));
      u.lang = locale;
      speechSynthesis.speak(u);
    }
  }

  function setBusy(on) {
    busy = on;
    onBusy?.(agent?.id, on);
    $('.send').innerHTML = icon(on ? 'stop' : 'send', { size: 17 });
    $('.send').title = on ? say('Stop') : say('Send');
    $('.send').classList.toggle('stop', on);
  }

  async function demoStream(text, onEvent) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (fresh) onEvent({ type: 'init', sessionId: crypto.randomUUID(), model: $('.model').value || 'claude-opus-5-5' });
    for (const step of [say('Reading the project'), `Searching for “${text.split(' ').slice(0, 3).join(' ')}”`, 'Editing src/app.ts']) { await wait(600); onEvent({ type: 'tool', text: step }); }
    await wait(700);
    onEvent({ type: 'text', text: say('Got it: “{text}”. (Demo mode: on your computer the real agent answers here, with its model and its mode.)', { text }) });
    onEvent({ type: 'done', cost: 0.012, turns: 2 });
  }

  // ----- voice dictation -----
  let rec = null;
  function stopMic() { if (rec) { rec.onend = null; rec.stop(); rec = null; } $('.mic')?.classList.remove('on'); }
  function toggleMic() {
    if (rec) return stopMic();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast?.(say('Your browser does not support dictation. Use Chrome or Edge.'), 'help'); return; }
    rec = new SR();
    rec.lang = locale;
    rec.interimResults = true;
    rec.continuous = true;
    const base = input.value ? input.value.replace(/\s*$/, ' ') : '';
    let finalText = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      input.value = base + finalText + interim;
    };
    rec.onerror = (e) => { if (e.error !== 'no-speech') toast?.(`${say('Microphone:')} ` + e.error, 'help'); stopMic(); };
    rec.onend = () => stopMic();
    rec.start();
    $('.mic').classList.add('on');
  }

  // ----- events -----
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMsg(); }
    if (e.key !== 'Escape') e.stopPropagation(); // Esc closes the window even while you type
  });
  $('.send').addEventListener('click', () => {
    if (!busy) return sendMsg();
    if (uploading) return uploading.abort();
    reader?.cancel();
    if (!demo && (sessionId || rid)) api('/api/agent/stop', { id: sessionId, rid }).catch(() => {});
  });
  $('.mic').addEventListener('click', toggleMic);
  $('.tts').addEventListener('click', (e) => { speak = !speak; localStorage.setItem('rsc-tts', speak ? '1' : '0'); e.currentTarget.classList.toggle('on', speak); if (!speak) speechSynthesis?.cancel(); });
  $('.mode').addEventListener('change', warn);
  $('.filter').addEventListener('input', renderCaps);
  $('.filter').addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  m.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-t]');
    if (!b) return;
    tab = b.dataset.t;
    m.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
    renderCaps();
  });
  m.querySelector('.seg')?.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-p]');
    if (!b || b.dataset.p === provider || busy) return;
    provider = b.dataset.p;
    m.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
    $('.mlogo').src = logo(provider);
    load();
  });
  $('.sendhome')?.addEventListener('click', () => { onSendHome(agent.id); closeModal(); });
  $('.summon')?.addEventListener('click', (e) => {
    onSummon?.(agent.id);
    e.currentTarget.disabled = true;
    e.currentTarget.innerHTML = icon('call', { size: 14 }) + ` ${say('On its way')}`;
    if (!input.value) input.value = say('Can you pick up where you left off? Sum up in two lines what is left.');
    input.focus();
  });
  $('.clear')?.addEventListener('click', () => {
    if (busy) return;
    fresh = true;
    log.keep('<span>' + icon('clear', { size: 12 }) + ` ${say('Clean context: the next message opens a new session in the same folder. It keeps its tag. The previous one leaves the HQ.')}</span>`, 'divider');
    warn();
    input.focus();
  });
  $('.del')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!b.classList.contains('sure')) {
      b.classList.add('sure');
      b.textContent = say('Sure? Press again');
      setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.innerHTML = icon('trash', { size: 14 }) + ` ${say('Delete')}`; } }, 4000);
      return;
    }
    try {
      let trash = null;
      if (!demo) trash = (await (await api('/api/agent/delete', { provider, id: agent.id })).json()).trash;
      closeModal();
      onDeleted?.(agent.id, trash);
    } catch (err) { toast?.(`${say('Could not delete it:')} ` + err.message, 'help'); }
  });

  load();
}

// ============================================================
// All the projects
// ============================================================
export function openProjectsModal(state, { demo, onGo, onNewAgent, toast, hidden = new Set(), onToggle } = {}) {
  const ORDER = ['help', 'working', 'done', 'idle', 'home'];
  let sort = localStorage.getItem('rsc-psort') || 'activity';
  const m = openShell('allprojects', `
    <header class="mhead">
      <div class="mtitle"><div class="mname"><b>${say('Projects')}</b><span class="count"></span></div>
      <div class="msub">${say('Each project has its zone in the HQ, bigger the more code it has. Lines count the whole folder, including what git ignores.')}</div></div>
      <div class="mactions">
        <span class="vis-actions"><button data-v="all" title="${say('Show every zone')}">${say('All')}</button><button data-v="active" title="${say('Only those with agents awake')}">${say('Active only')}</button><button data-v="none" title="${say('Remove every zone')}">${say('None')}</button></span>
        <input class="filter" placeholder="${say('Find a project…')}">
        <select class="sort"><option value="activity">${say('Recent activity')}</option><option value="loc">${say('Lines of code')}</option><option value="agents">${say('Agents')}</option><option value="name">${say('Name')}</option></select>
        <button class="x" title="${say('Close (Esc)')}">${icon('x', { size: 16 })}</button>
      </div>
    </header>
    <div class="pgrid"></div>`);
  const $ = (s) => m.querySelector(s);
  $('.sort').value = sort;

  function render() {
    const q = $('.filter').value.trim().toLowerCase();
    const list = state.projects.filter((p) => !q || (p.name + p.path).toLowerCase().includes(q)).sort((a, b) =>
      sort === 'loc' ? (b.loc || 0) - (a.loc || 0)
        : sort === 'agents' ? b.agents.length - a.agents.length
          : sort === 'name' ? a.name.localeCompare(b.name) : b.lastActivity - a.lastActivity);
    const shown = state.projects.filter((p) => !hidden.has(p.id)).length;
    $('.count').textContent = say('{a} of {b} in the HQ', { a: shown, b: state.projects.length });
    $('.pgrid').innerHTML = list.map((p) => {
      const c = {};
      for (const a of p.agents) c[a.status] = (c[a.status] || 0) + 1;
      const ign = p.locIgnored || 0;
      const pct = p.loc ? Math.round((ign / p.loc) * 100) : 0;
      const off = hidden.has(p.id);
      return `<article class="pcard ${off ? 'off' : ''}" data-id="${esc(p.id)}">
        <div class="ptop"><h3>${esc(p.name)}</h3>${p.brain ? `<span class="tag brain">${icon('brain', { size: 12 })} ${fmt(p.brain.notes)}</span>` : ''}
          <label class="vis" title="${off ? say('Out of the HQ') : say('In the HQ')}"><input type="checkbox" data-a="vis" ${off ? '' : 'checked'}><i></i></label></div>
        <p class="mpath">${esc(p.path)}</p>
        <div class="loc"><b>${p.loc == null ? '…' : fmt(p.loc)}</b> ${say('lines')}
          ${p.loc ? `<div class="bar"><i style="width:${100 - pct}%"></i></div>${p.locTracked || ign ? `<small>${say('{a} in git · {b} not in git ({pct}%)', { a: fmt(p.locTracked), b: fmt(ign), pct })}</small>` : ''}` : ''}</div>
        <div class="pstats"><span>${tn(p.agents.length, '<b>{n}</b> agent', '<b>{n}</b> agents')}</span><span>${tn(p.sessions, '<b>{n}</b> session', '<b>{n}</b> sessions')}</span><span>${tn(p.commits ?? 0, '<b>{n}</b> commit', '<b>{n}</b> commits')}</span></div>
        <div class="pagents">${ORDER.filter((s) => c[s]).map((s) => `<span class="pill ${s}">${c[s]} ${STATUS_LABEL[s].toLowerCase()}</span>`).join('') || `<span class="none">${say('No agents these days')}</span>`}</div>
        <div class="pfoot"><small>${p.lastActivity ? `${say('Active')} ` + esc(timeAgo(state.now - p.lastActivity)) : ''}</small>
          <div class="pbtns">
            ${off ? '' : `<button data-a="go">${say('Go to its zone')}</button>`}
            <button data-a="new" title="${say('Open a new session')}">＋ ${say('Agent')}</button>
            ${demo ? '' : `<button data-a="code" title="${say('Open in VS Code')}">${icon('code', { size: 14 })} Code</button><button data-a="finder" title="${say('Open the folder')}">${icon('folder', { size: 14 })}</button>`}
          </div></div>
      </article>`;
    }).join('') || `<p class="hint">${say('No project matches.')}</p>`;
  }
  $('.filter').addEventListener('input', render);
  $('.filter').addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); });
  $('.sort').addEventListener('change', (e) => { sort = e.target.value; localStorage.setItem('rsc-psort', sort); render(); });
  m.querySelector('.vis-actions').addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (!v) return;
    const all = state.projects.map((p) => p.id);
    if (v === 'all') onToggle?.(all, false);
    if (v === 'none') onToggle?.(all, true);
    if (v === 'active') {
      const awake = (p) => p.agents.some((a) => a.status !== 'home');
      onToggle?.(state.projects.filter(awake).map((p) => p.id), false);
      onToggle?.(state.projects.filter((p) => !awake(p)).map((p) => p.id), true);
    }
    render();
  });
  $('.pgrid').addEventListener('click', async (e) => {
    const card = e.target.closest('.pcard');
    if (!card) return;
    if (e.target.closest('.vis')) {
      if (e.target.matches('input')) { onToggle?.(card.dataset.id, !e.target.checked); render(); }
      return;
    }
    const p = state.projects.find((x) => x.id === card.dataset.id);
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'new') { onNewAgent?.(p); return; }
    if (hidden.has(p.id)) { onToggle?.(p.id, false); render(); toast?.(say('{p} is back in the HQ', { p: p.name }), 'done'); return; }
    if (a === 'code' || a === 'finder') {
      try { await api('/api/open', { project: p.path, app: a }); toast?.(a === 'code' ? say('Opening {p} in VS Code', { p: p.name }) : say('Opening the folder of {p}', { p: p.name }), 'done'); }
      catch (err) { toast?.(err.message, 'help'); }
      return;
    }
    closeModal();
    onGo?.(p.id);
  });
  render();
  $('.filter').focus();
}

// ============================================================
// Card of a brain note
// ============================================================
export async function openNoteModal(project, noteId, { demo, graph, onFocus } = {}) {
  const m = openShell('note', `<div class="hint">${say('Opening the note…')}</div>`);
  let note;
  try {
    if (demo) {
      const n = graph.notes.find((x) => x.id === noteId);
      const nb = (id) => { const x = graph.notes.find((y) => y.id === id); return { id: x.id, title: x.title, folder: x.folder }; };
      note = {
        ...n, props: { status: 'active', type: n.folder }, words: 180,
        body: `# ${n.title}\n\n${n.excerpt}${say('\n\n## Decision\n\n- We use **Postgres** for everything transactional\n- See also [[{n}]]\n\n> Sample note of the demo mode.', { n: graph.notes[0].title })}`,
        outgoing: graph.links.filter(([a]) => a === noteId).map(([, b]) => nb(b)),
        backlinks: graph.links.filter(([, b]) => b === noteId).map(([a]) => nb(a)),
      };
    } else note = await (await api(`/api/note?project=${encodeURIComponent(project.path)}&id=${encodeURIComponent(noteId)}`)).json();
  } catch (e) {
    m.innerHTML = `<div class="hint err">${say('I could not open the note: {why}', { why: esc(e.message) })}</div><button class="x">${icon('x', { size: 16 })}</button>`;
    m.querySelector('.x').onclick = () => closeModal();
    return;
  }
  onFocus?.(noteId);
  const linkList = (arr) => arr.length ? arr.map((x) => `<li><a class="wl" data-id="${esc(x.id)}">${esc(x.title)}</a><small>${esc(x.folder || say('root'))}</small></li>`).join('') : `<li class="none">${say('None yet')}</li>`;
  const props = Object.entries(note.props || {}).filter(([k]) => k !== 'title').slice(0, 8);
  m.innerHTML = `
    <header class="mhead">
      <div class="mtitle">
        <div class="crumb">${icon('brain', { size: 12 })} ${esc(project.name)} / ${esc(note.folder || say('root'))}</div>
        <div class="mname"><b>${esc(note.title)}</b></div>
        <div class="msub">${say('{n} words · edited {ago} · {o} links out · {i} in', { n: fmt(note.words), ago: esc(timeAgo(Date.now() - note.mtime)), o: note.outgoing.length, i: note.backlinks.length })}</div>
        ${props.length ? `<div class="props">${props.map(([k, v]) => `<span><i>${esc(k)}</i>${esc(String(v).slice(0, 60))}</span>`).join('')}</div>` : ''}
      </div>
      <div class="mactions">
        ${note.obsidian ? `<a class="btn" href="${esc(note.obsidian)}">${say('Open in Obsidian')} ${icon('open', { size: 12 })}</a>` : ''}
        <button class="x" title="${say('Close (Esc)')}">${icon('x', { size: 16 })}</button>
      </div>
    </header>
    <div class="mbody">
      <article class="md doc">${markdown(note.body)}</article>
      <aside class="links">
        <h4>${say('Links to')}</h4><ul>${linkList(note.outgoing)}</ul>
        <h4>${say('Linked from')}</h4><ul>${linkList(note.backlinks)}</ul>
      </aside>
    </div>`;
  m.querySelector('.x').onclick = () => closeModal();
  const all = [...note.outgoing, ...note.backlinks];
  m.addEventListener('click', (e) => {
    const a = e.target.closest('a.wl');
    if (!a) return;
    e.preventDefault();
    let id = a.dataset.id;
    if (!id && a.dataset.wl) {
      const key = a.dataset.wl.toLowerCase().split('/').pop();
      id = all.find((x) => x.id.toLowerCase().split('/').pop() === key || x.title.toLowerCase() === key)?.id;
    }
    if (id) openNoteModal(project, id, { demo, graph, onFocus });
  });
}
