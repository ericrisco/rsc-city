// Ventanas sobre la ciudad: hablar con un agente, ver todos los proyectos y leer una nota del cerebro.
import { icon } from './icons.js';
import { STATUS_LABEL, timeAgo } from './kit.js';
import { agentName } from './ui.js';
import { tagChip, tagField, wireTagField } from './tags.js';

const clipTxt = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('es-ES');
const logo = (p) => `/logos/${p === 'codex' ? 'openai.svg' : 'claude.png'}`;

// ---------- llamadas al servidor (con el token que el servidor pone en la página) ----------
// El token cambia cada vez que arranca el servidor: si la página es de antes, lo vuelve a pedir y reintenta.
async function refreshToken() {
  try {
    const html = await (await fetch('/', { cache: 'no-store' })).text();
    const m = html.match(/window\.RSC_TOKEN=("[^"]*")/);
    if (m) { window.RSC_TOKEN = JSON.parse(m[1]); return true; }
  } catch {}
  return false;
}

export async function api(path, body, retried = false) {
  const res = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-rsc-token': window.RSC_TOKEN || '', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 403 && !retried && (await refreshToken())) return api(path, body, true);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res;
}

// ---------- markdown mínimo y seguro (se escapa todo antes de dar formato) ----------
export function markdown(src, { wikilink } = {}) {
  const blocks = [];
  let text = String(src || '').replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    blocks.push(`<pre><code>${esc(code.replace(/\n$/, ''))}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  const inline = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>')
    .replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, t, label) => `<a class="wl" data-wl="${esc(t.trim())}">${label || t}</a>`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      if (/^https?:\/\//.test(href.replace(/&amp;/g, '&'))) return `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      if (/\.md(#.*)?$/.test(href)) return `<a class="wl" data-wl="${href.replace(/\.md(#.*)?$/, '')}">${label}</a>`;
      return label;
    });
  const out = [];
  let list = null;
  let table = null;
  let quote = null;
  const flush = () => {
    if (quote) { out.push(`<blockquote>${quote.join(' ')}</blockquote>`); quote = null; }
    if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`); list = null; }
    if (table) {
      const rows = table.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r));
      out.push(`<div class="tbl"><table>${rows.map((r, i) => `<tr>${r.replace(/^\s*\||\|\s*$/g, '').split('|').map((c) => `<${i ? 'td' : 'th'}>${inline(c.trim())}</${i ? 'td' : 'th'}>`).join('')}</tr>`).join('')}</table></div>`);
      table = null;
    }
  };
  for (const line of text.split('\n')) {
    let m;
    if (/^\u0000\d+\u0000$/.test(line.trim())) { flush(); out.push(line.trim()); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) { if (list) flush(); (table ||= []).push(line); continue; }
    if (table) flush();
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) { flush(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); continue; }
    if ((m = line.match(/^\s*[-*]\s+(?:\[( |x)\]\s+)?(.*)$/))) {
      if (!list || list.tag !== 'ul') { flush(); list = { tag: 'ul', items: [] }; }
      list.items.push((m[1] ? (m[1] === 'x' ? icon('task', { size: 13 }) + ' ' : icon('box', { size: 13 }) + ' ') : '') + inline(m[2]));
      continue;
    }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      if (!list || list.tag !== 'ol') { flush(); list = { tag: 'ol', items: [] }; }
      list.items.push(inline(m[1]));
      continue;
    }
    if ((m = line.match(/^>\s?(.*)$/))) { if (list || table) flush(); (quote ||= []).push(m[1].trim() ? inline(m[1]) : '<br>'); continue; }
    flush();
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { out.push('<hr>'); continue; }
    if (line.trim()) out.push(`<p>${inline(line)}</p>`);
  }
  flush();
  return out.join('\n').replace(/\u0000(\d+)\u0000/g, (_, i) => blocks[i]);
}

// ---------- marco común ----------
let current = null;
export const modalOpen = () => !!current;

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
// Hablar con un agente
// ============================================================
const DEMO_MODELS = {
  claude: [{ id: '', label: 'El de la sesión' }, { id: 'claude-opus-5-5', label: 'Opus 5.5' }, { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5' }, { id: 'claude-haiku-5-5', label: 'Haiku 5.5' }],
  codex: [{ id: '', label: 'El de la sesión' }, { id: 'gpt-6.3-astra', label: 'gpt-6.3-astra' }],
};
const DEMO_MODES = {
  claude: [{ id: 'auto', label: 'Auto' }, { id: 'acceptEdits', label: 'Aceptar ediciones' }, { id: 'plan', label: 'Plan (no toca nada)' }, { id: 'bypassPermissions', label: 'Bypass (sin preguntar)' }],
  codex: [{ id: 'full-auto', label: 'Auto (workspace-write)' }, { id: 'read-only', label: 'Solo lectura' }, { id: 'bypass', label: 'Bypass (sin sandbox)' }],
};

function demoInfo(agent) {
  return {
    meta: { model: agent.model || (agent.provider === 'codex' ? 'gpt-6.3-astra' : 'claude-opus-5-5'), mode: agent.provider === 'codex' ? 'full-auto' : 'auto' },
    messages: [
      { role: 'user', text: agent.prompt || agent.title || 'Arregla el login' },
      { role: 'tool', text: 'Leyendo src/auth/login.ts', count: 4 },
      { role: 'assistant', text: `Hecho. He revisado **${agent.title || 'la tarea'}** y he dejado los cambios en la rama \`${agent.branch || 'main'}\`.\n\n- Tests en verde\n- Falta que revises el texto del email` },
    ],
    skills: ['frontend-design', 'code-review', 'debug', 'verify', 'ship', 'secure-coding', 'remotion-video', 'earshot'].map((name, i) => ({ name, description: 'Skill de ejemplo para el modo demo.', source: i < 3 ? 'proyecto' : 'usuario' })),
    mcps: [{ name: 'context7', type: 'http', source: 'usuario' }, { name: 'chrome-devtools', type: 'stdio', source: 'usuario' }, { name: 'postgres', type: 'stdio', source: 'proyecto (.mcp.json)' }],
    models: DEMO_MODELS[agent.provider], modes: DEMO_MODES[agent.provider],
  };
}

export function openAgentModal(agent, project, { demo, onSummon, onSendHome, onDeleted, onBusy, onTag, onCreated, toast } = {}) {
  // agent puede ser null: agente nuevo en el proyecto
  const isNew = !agent;
  let provider = agent?.provider || 'claude';
  let sessionId = agent?.id || null;
  let fresh = isNew;
  let busy = false;
  let reader = null;
  let following = false; // sigue un envío que lanzaste y dejaste al cerrar la ventana
  let rid = null; // identifica el envío en curso, para poder pararlo aunque aún no haya sesión
  let info = null;
  let tag = agent?.tag || '';
  const tagHtml = () => (tag ? tagChip(tag) + icon('edit', { size: 12 }) : `${icon('tag', { size: 12 })} Poner etiqueta`);
  let speak = localStorage.getItem('rsc-tts') === '1';
  const name = agent ? agentName(agent.id) : 'Agente nuevo';
  const canSummon = agent && ['home', 'idle', 'done'].includes(agent.status);

  const m = openShell('agent', `
    <header class="mhead">
      <img class="mlogo" src="${logo(provider)}" alt="">
      <div class="mtitle">
        <div class="mname"><b>${esc(name)}</b>${agent ? `<button class="tagedit" title="Cambiar a qué se dedica">${tagHtml()}</button><span class="pill ${agent.status}">${STATUS_LABEL[agent.status]}</span>` : `
          <span class="seg"><button data-p="claude" class="on">Claude Code</button><button data-p="codex">Codex</button></span>`}</div>
        <div class="msub">${esc(agent?.title || agent?.prompt || 'Empieza una sesión nueva en este proyecto')}</div>
        <div class="mpath">${esc(project.name)} · ${esc(agent?.cwd || project.path)}${agent?.branch ? ` · ${icon('branch', { size: 11 })} ${esc(agent.branch)}` : ''}</div>
      </div>
      <div class="mactions">
        ${canSummon ? `<button class="btn summon" title="Que vuelva a su mesa">${icon('call', { size: 14 })} Llamar</button>` : ''}
        ${agent && ['idle', 'done'].includes(agent.status) && onSendHome ? `<button class="btn sendhome" title="Mandarlo a casa: vuelve cuando le escribas o le llames">${icon('home', { size: 14 })} A casa</button>` : ''}
        ${agent ? `<button class="btn clear" title="Empezar una sesión nueva en la misma carpeta">${icon('clear', { size: 14 })} Limpiar contexto</button>` : ''}
        ${agent ? `<button class="btn danger del" title="Mover la sesión a la papelera">${icon('trash', { size: 14 })} Borrar</button>` : ''}
        <button class="x" title="Cerrar (Esc)">${icon('x', { size: 16 })}</button>
      </div>
    </header>
    <div class="mbody">
      <section class="chat">
        ${isNew ? `<div class="newtag"><h5>${icon('tag', { size: 13 })} ¿A qué se va a dedicar?</h5>${tagField()}</div>` : ''}
        <div class="msgs"><div class="hint">Cargando la conversación…</div></div>
        <div class="composer">
          <div class="cbar">
            <label>Modelo <select class="model"></select></label>
            <label>Modo <select class="mode"></select></label>
            <button class="tts ${speak ? 'on' : ''}" title="Leer en voz alta las respuestas">${icon('voice', { size: 14 })} Voz</button>
            <span class="ctx"></span>
          </div>
          <div class="cin">
            <textarea rows="2" placeholder="Escribe a ${esc(name)}…  (Enter envía · Mayús+Enter salto de línea)"></textarea>
            <button class="mic" title="Dictar por voz">${icon('mic', { size: 17 })}</button>
            <button class="send" title="Enviar">${icon('send', { size: 17 })}</button>
          </div>
          <div class="cwarn"></div>
        </div>
      </section>
      <aside class="caps">
        <div class="tabs"><button data-t="skills" class="on">Skills <span></span></button><button data-t="mcps">MCPs <span></span></button></div>
        <input class="filter" placeholder="Filtrar…">
        <ul class="caplist"></ul>
        <p class="capnote"></p>
      </aside>
    </div>`, () => { reader?.cancel(); stopMic(); speechSynthesis?.cancel(); });

  const $ = (s) => m.querySelector(s);
  const msgs = $('.msgs');
  const input = $('textarea');
  const tagInput = isNew ? wireTagField(m.querySelector('.newtag')) : null;
  tagInput?.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); input.focus(); } });
  m.querySelector('.tagedit')?.addEventListener('click', (e) => { const b = e.currentTarget; onTag?.(agent.id, b, (t) => { tag = t; b.innerHTML = tagHtml(); }); });
  let tab = 'skills';

  // indicador mientras el agente trabaja: logo, spinner y lo que está haciendo ahora
  function thinkingEl() {
    const d = document.createElement('div');
    d.className = 'msg thinking';
    d.innerHTML = `<img src="${logo(provider)}" alt=""><div class="tpill">${icon('spin', { size: 14, cls: 'spin' })}<span class="t">Pensando</span><i class="dots"><b></b><b></b><b></b></i></div>`;
    msgs.appendChild(d);
    msgs.scrollTop = msgs.scrollHeight;
    return d;
  }

  function bubble(role, text, extra = '') {
    const d = document.createElement('div');
    d.className = `msg ${role} ${extra}`;
    if (role === 'tool') d.innerHTML = `${icon('tool', { size: 13 })}<span class="t">${esc(text)}</span>`;
    else if (role === 'assistant') d.innerHTML = `<img src="${logo(provider)}" alt=""><div class="md">${markdown(text)}</div>`;
    else if (role === 'user') d.innerHTML = `<div class="md">${esc(text).replace(/\n/g, '<br>')}</div>`;
    else d.innerHTML = text;
    msgs.appendChild(d);
    msgs.scrollTop = msgs.scrollHeight;
    return d;
  }

  function renderHistory(list) {
    msgs.innerHTML = '';
    if (!list.length) msgs.innerHTML = `<div class="hint">${isNew ? 'Escribe el primer encargo. Se abrirá una sesión nueva en la carpeta del proyecto.' : 'Sin mensajes que mostrar.'}</div>`;
    for (const x of list) {
      if (x.role === 'tool') bubble('tool', x.count > 1 ? `${x.text}  ·  ${x.count} pasos` : x.text);
      else bubble(x.role, x.text);
    }
  }

  function renderCaps() {
    if (!info) return;
    const q = $('.filter').value.trim().toLowerCase();
    const list = (tab === 'skills' ? info.skills : info.mcps).filter((x) => !q || (x.name + ' ' + (x.description || '')).toLowerCase().includes(q));
    m.querySelector('[data-t="skills"] span').textContent = info.skills.length;
    m.querySelector('[data-t="mcps"] span').textContent = info.mcps.length;
    $('.caplist').innerHTML = list.map((x) => tab === 'skills'
      ? `<li><b>/${esc(x.name)}</b><small>${esc(x.source)}</small><p>${esc(x.description)}</p></li>`
      : `<li><b>${esc(x.name)}</b><small>${esc(x.source)} · ${esc(x.type)}${x.status ? ` · <i class="st ${x.status === 'connected' ? 'ok' : 'ko'}">${esc(x.status)}</i>` : ''}</small></li>`).join('')
      || '<li class="none">Nada por aquí.</li>';
    $('.capnote').textContent = tab === 'mcps' && !info.live ? 'El estado de cada MCP aparece después del primer mensaje.' : '';
  }

  function fillSelects() {
    const sel = (el, items, value) => { el.innerHTML = items.map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join(''); el.value = items.some((o) => o.id === value) ? value : items[0]?.id || ''; };
    const saved = JSON.parse(localStorage.getItem('rsc-prefs-' + provider) || '{}');
    sel($('.model'), info.models, saved.model ?? '');
    const sessionMode = info.meta?.mode === 'bypassPermissions' || info.meta?.mode === 'acceptEdits' || info.meta?.mode === 'plan' ? info.meta.mode : null;
    sel($('.mode'), info.modes, saved.mode || sessionMode || info.modes[0].id);
    $('.model').options[0].textContent = info.meta?.model ? `El de la sesión (${info.meta.model})` : 'Por defecto';
    warn();
  }

  function warn() {
    const mode = $('.mode').value;
    const w = [];
    if (/bypass/i.test(mode)) w.push('Bypass: el agente puede ejecutar y escribir sin pedir permiso.');
    if (agent?.status === 'working' && !fresh && sessionId === agent.id && !following) w.push(provider === 'claude' ? 'Está trabajando en otra terminal: tu mensaje irá a una copia de la sesión (fork) para no pisarle.' : 'Está trabajando en otra terminal: espera a que termine o limpia el contexto.');
    if (mode === 'plan') w.push('Modo plan: propone, no toca ficheros.');
    $('.cwarn').innerHTML = w.map((x) => `<div>${icon('warn', { size: 13 })}<span>${esc(x)}</span></div>`).join('');
    $('.ctx').textContent = fresh ? 'Contexto limpio · sesión nueva' : sessionId ? `sesión ${sessionId.slice(0, 8)}` : '';
  }

  async function load() {
    try {
      if (demo) info = demoInfo(agent || { provider });
      else if (isNew) info = await (await api(`/api/project/caps?project=${encodeURIComponent(project.path)}&provider=${provider}`)).json();
      else info = await (await api(`/api/agent?provider=${provider}&id=${encodeURIComponent(agent.id)}`)).json();
    } catch (e) {
      msgs.innerHTML = `<div class="hint err">No he podido leer al agente: ${esc(e.message)}</div>`;
      return;
    }
    following = !!info.running;
    renderHistory(isNew ? [] : info.messages);
    fillSelects();
    renderCaps();
    (tagInput || input).focus();
    if (following) follow();
  }

  // Lo lanzaste tú desde la ciudad y cerraste la ventana: sigue trabajando.
  // Al volver a abrirla, se ve en directo hasta que termina.
  async function follow() {
    setBusy(true);
    let thinking = thinkingEl();
    thinking.querySelector('.t').textContent = 'Sigue trabajando';
    let seen = info.messages.length;
    while (following && current?.el?.contains(m)) {
      await new Promise((r) => setTimeout(r, 2000));
      let next;
      try { next = await (await api(`/api/agent?provider=${provider}&id=${encodeURIComponent(agent.id)}`)).json(); } catch { continue; }
      if (next.messages.length !== seen) {
        seen = next.messages.length;
        renderHistory(next.messages);
        const last = [...next.messages].reverse().find((x) => x.role === 'tool');
        thinking = thinkingEl();
        thinking.querySelector('.t').textContent = last ? clipTxt(last.text, 70) : 'Sigue trabajando';
      }
      if (!next.running) following = false;
    }
    thinking.remove();
    following = false;
    if (current?.el?.contains(m)) { setBusy(false); warn(); }
  }

  // ----- enviar -----
  async function sendMsg() {
    const text = input.value.trim();
    if (!text || busy) return;
    input.value = '';
    stopMic();
    if (msgs.querySelector('.hint')) msgs.innerHTML = '';
    bubble('user', text);
    const prefs = { model: $('.model').value, mode: $('.mode').value };
    localStorage.setItem('rsc-prefs-' + provider, JSON.stringify(prefs));
    setBusy(true);
    const thinking = thinkingEl();
    let lastText = '';
    const onEvent = (ev) => {
      if (ev.type === 'init') {
        if (ev.sessionId && ev.sessionId !== sessionId) {
          sessionId = ev.sessionId;
          if (isNew && m.querySelector('.newtag')) { tag = tagInput.value.trim(); onCreated?.(sessionId, tag); m.querySelector('.newtag').remove(); m.querySelector('.mname > b').innerHTML = `${esc(agentName(sessionId))} ${tagChip(tag)}`; }
          if (fresh) bubble('sys', `<span>Sesión nueva <code>${esc(ev.sessionId.slice(0, 8))}</code>${ev.model ? ` · ${esc(ev.model)}` : ''}</span>`, 'divider');
        }
        fresh = false;
        if (ev.mcps?.length && info) { info.live = ev; for (const x of info.mcps) { const s = ev.mcps.find((y) => y.name === x.name); if (s) x.status = s.status; } renderCaps(); }
        warn();
      } else if (ev.type === 'tool') { bubble('tool', ev.text); thinking.querySelector('.t').textContent = clipTxt(ev.text, 70); msgs.appendChild(thinking); msgs.scrollTop = msgs.scrollHeight; }
      else if (ev.type === 'text') { lastText = ev.text; msgs.insertBefore(bubbleEl('assistant', ev.text), thinking); msgs.scrollTop = msgs.scrollHeight; }
      else if (ev.type === 'error') bubble('sys', `<span class="err">${icon('alert', { size: 13 })} ${esc(ev.text)}</span>`);
      else if (ev.type === 'done') { if (ev.cost != null) bubble('sys', `<span>${icon('ok', { size: 12 })} ${ev.turns || 1} turno${ev.turns > 1 ? 's' : ''} · ${ev.cost.toFixed(3)} $</span>`, 'divider'); }
    };
    try {
      if (demo) await demoStream(text, onEvent);
      else {
        rid = Math.random().toString(36).slice(2) + Date.now().toString(36);
        const res = await api('/api/agent/send', { rid, provider, id: fresh ? (agent?.id || null) : sessionId, project: project.path, cwd: agent?.cwd, text, tag: isNew ? tag || tagInput.value.trim() : '', ...prefs, fresh, fork: agent?.status === 'working' && sessionId === agent.id });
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
      if (current) bubble('sys', `<span class="err">${icon('alert', { size: 13 })} ${esc(e.message)}</span>`);
    }
    thinking.remove();
    reader = null;
    setBusy(false);
    if (speak && lastText && 'speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(lastText.replace(/[#*`_>|[\]()]/g, '').slice(0, 1200));
      u.lang = 'es-ES';
      speechSynthesis.speak(u);
    }
  }

  function bubbleEl(role, text) { const d = bubble(role, text); d.remove(); return d; }

  function setBusy(on) {
    busy = on;
    onBusy?.(agent?.id, on);
    $('.send').innerHTML = icon(on ? 'stop' : 'send', { size: 17 });
    $('.send').title = on ? 'Parar' : 'Enviar';
    $('.send').classList.toggle('stop', on);
  }

  async function demoStream(text, onEvent) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (fresh) onEvent({ type: 'init', sessionId: crypto.randomUUID(), model: $('.model').value || 'claude-opus-5-5' });
    for (const t of ['Leyendo el proyecto', 'Buscando: ' + text.split(' ').slice(0, 3).join(' '), 'Editando src/app.ts']) { await wait(600); onEvent({ type: 'tool', text: t }); }
    await wait(700);
    onEvent({ type: 'text', text: `Entendido: «${text}». (Modo demo: en tu ordenador aquí responde el agente de verdad, con su modelo y su modo.)` });
    onEvent({ type: 'done', cost: 0.012, turns: 2 });
  }

  // ----- dictado por voz -----
  let rec = null;
  function stopMic() { if (rec) { rec.onend = null; rec.stop(); rec = null; } $('.mic')?.classList.remove('on'); }
  function toggleMic() {
    if (rec) return stopMic();
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast?.('Tu navegador no permite dictar. Usa Chrome o Edge.', 'help'); return; }
    rec = new SR();
    rec.lang = 'es-ES';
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
    rec.onerror = (e) => { if (e.error !== 'no-speech') toast?.('Micrófono: ' + e.error, 'help'); stopMic(); };
    rec.onend = () => stopMic();
    rec.start();
    $('.mic').classList.add('on');
  }

  // ----- eventos -----
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendMsg(); }
    if (e.key !== 'Escape') e.stopPropagation(); // Esc cierra la ventana aunque estés escribiendo
  });
  $('.send').addEventListener('click', () => {
    if (!busy) return sendMsg();
    following = false;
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
    if (!b || b.dataset.p === provider) return;
    provider = b.dataset.p;
    m.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
    $('.mlogo').src = logo(provider);
    load();
  });
  $('.sendhome')?.addEventListener('click', () => { onSendHome(agent.id); closeModal(); });
  $('.summon')?.addEventListener('click', (e) => {
    onSummon?.(agent.id);
    e.currentTarget.disabled = true;
    e.currentTarget.innerHTML = icon('call', { size: 14 }) + ' Viene de camino';
    if (!input.value) input.value = '¿Puedes retomar donde lo dejaste? Resume en dos líneas qué falta.';
    input.focus();
  });
  $('.clear')?.addEventListener('click', () => {
    if (busy) return;
    fresh = true;
    bubble('sys', '<span>' + icon('clear', { size: 12 }) + ' Contexto limpio: el siguiente mensaje abre una sesión nueva en la misma carpeta. Conserva su etiqueta. La anterior desaparece de la sede.</span>', 'divider');
    warn();
    input.focus();
  });
  $('.del')?.addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!b.classList.contains('sure')) {
      b.classList.add('sure');
      b.textContent = '¿Seguro? Pulsa otra vez';
      setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.innerHTML = icon('trash', { size: 14 }) + ' Borrar'; } }, 4000);
      return;
    }
    try {
      let trash = null;
      if (!demo) trash = (await (await api('/api/agent/delete', { provider, id: agent.id })).json()).trash;
      closeModal();
      onDeleted?.(agent.id, trash);
    } catch (err) { toast?.('No se pudo borrar: ' + err.message, 'help'); }
  });

  load();
}

// ============================================================
// Todos los proyectos
// ============================================================
export function openProjectsModal(state, { demo, onGo, onNewAgent, toast, hidden = new Set(), onToggle } = {}) {
  const ORDER = ['help', 'working', 'done', 'idle', 'home'];
  let sort = localStorage.getItem('rsc-psort') || 'activity';
  const m = openShell('allprojects', `
    <header class="mhead">
      <div class="mtitle"><div class="mname"><b>Proyectos</b><span class="count"></span></div>
      <div class="msub">Cada proyecto tiene su zona en la sede, más grande cuanto más código. Las líneas cuentan toda la carpeta, también lo que git ignora.</div></div>
      <div class="mactions">
        <span class="vis-actions"><button data-v="all" title="Poner todas las zonas">Todos</button><button data-v="active" title="Solo los que tienen agentes despiertos">Solo activos</button><button data-v="none" title="Quitar todas las zonas">Ninguno</button></span>
        <input class="filter" placeholder="Buscar proyecto…">
        <select class="sort"><option value="activity">Actividad reciente</option><option value="loc">Líneas de código</option><option value="agents">Agentes</option><option value="name">Nombre</option></select>
        <button class="x" title="Cerrar (Esc)">${icon('x', { size: 16 })}</button>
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
    $('.count').textContent = `${shown} de ${state.projects.length} en la sede`;
    $('.pgrid').innerHTML = list.map((p) => {
      const c = {};
      for (const a of p.agents) c[a.status] = (c[a.status] || 0) + 1;
      const ign = p.locIgnored || 0;
      const pct = p.loc ? Math.round((ign / p.loc) * 100) : 0;
      const off = hidden.has(p.id);
      return `<article class="pcard ${off ? 'off' : ''}" data-id="${esc(p.id)}">
        <div class="ptop"><h3>${esc(p.name)}</h3>${p.brain ? `<span class="tag brain">${icon('brain', { size: 12 })} ${fmt(p.brain.notes)}</span>` : ''}
          <label class="vis" title="${off ? 'Fuera de la sede' : 'En la sede'}"><input type="checkbox" data-a="vis" ${off ? '' : 'checked'}><i></i></label></div>
        <p class="mpath">${esc(p.path)}</p>
        <div class="loc"><b>${p.loc == null ? '…' : fmt(p.loc)}</b> líneas
          ${p.loc ? `<div class="bar"><i style="width:${100 - pct}%"></i></div>${p.locTracked || ign ? `<small>${fmt(p.locTracked)} en git · ${fmt(ign)} fuera de git (${pct} %)</small>` : ''}` : ''}</div>
        <div class="pstats"><span><b>${p.agents.length}</b> agentes</span><span><b>${p.sessions}</b> sesiones</span><span><b>${p.commits ?? 0}</b> commits</span></div>
        <div class="pagents">${ORDER.filter((s) => c[s]).map((s) => `<span class="pill ${s}">${c[s]} ${STATUS_LABEL[s].toLowerCase()}</span>`).join('') || '<span class="none">Sin agentes estos días</span>'}</div>
        <div class="pfoot"><small>${p.lastActivity ? 'Activo ' + esc(timeAgo(state.now - p.lastActivity)) : ''}</small>
          <div class="pbtns">
            ${off ? '' : '<button data-a="go">Ir a su zona</button>'}
            <button data-a="new" title="Abrir una sesión nueva">＋ Agente</button>
            ${demo ? '' : `<button data-a="code" title="Abrir en VS Code">${icon('code', { size: 14 })} Code</button><button data-a="finder" title="Abrir la carpeta">${icon('folder', { size: 14 })}</button>`}
          </div></div>
      </article>`;
    }).join('') || '<p class="hint">Ningún proyecto coincide.</p>';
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
    if (hidden.has(p.id)) { onToggle?.(p.id, false); render(); toast?.(`${p.name} vuelve a la sede`, 'done'); return; }
    if (a === 'code' || a === 'finder') {
      try { await api('/api/open', { project: p.path, app: a }); toast?.(a === 'code' ? `Abriendo ${p.name} en VS Code` : `Abriendo la carpeta de ${p.name}`, 'done'); }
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
// Ficha de una nota del cerebro
// ============================================================
export async function openNoteModal(project, noteId, { demo, graph, onFocus } = {}) {
  const m = openShell('note', `<div class="hint">Abriendo la nota…</div>`);
  let note;
  try {
    if (demo) {
      const n = graph.notes.find((x) => x.id === noteId);
      const nb = (id) => { const x = graph.notes.find((y) => y.id === id); return { id: x.id, title: x.title, folder: x.folder }; };
      note = {
        ...n, props: { status: 'active', type: n.folder }, words: 180,
        body: `# ${n.title}\n\n${n.excerpt}\n\n## Decisión\n\n- Usamos **Postgres** para todo lo transaccional\n- Ver también [[${graph.notes[0].title}]]\n\n> Nota de ejemplo del modo demo.`,
        outgoing: graph.links.filter(([a]) => a === noteId).map(([, b]) => nb(b)),
        backlinks: graph.links.filter(([, b]) => b === noteId).map(([a]) => nb(a)),
      };
    } else note = await (await api(`/api/note?project=${encodeURIComponent(project.path)}&id=${encodeURIComponent(noteId)}`)).json();
  } catch (e) {
    m.innerHTML = `<div class="hint err">No he podido abrir la nota: ${esc(e.message)}</div><button class="x">${icon('x', { size: 16 })}</button>`;
    m.querySelector('.x').onclick = () => closeModal();
    return;
  }
  onFocus?.(noteId);
  const linkList = (arr) => arr.length ? arr.map((x) => `<li><a class="wl" data-id="${esc(x.id)}">${esc(x.title)}</a><small>${esc(x.folder || 'raíz')}</small></li>`).join('') : '<li class="none">Ninguna</li>';
  const props = Object.entries(note.props || {}).filter(([k]) => k !== 'title').slice(0, 8);
  m.innerHTML = `
    <header class="mhead">
      <div class="mtitle">
        <div class="crumb">${icon('brain', { size: 12 })} ${esc(project.name)} / ${esc(note.folder || 'raíz')}</div>
        <div class="mname"><b>${esc(note.title)}</b></div>
        <div class="msub">${fmt(note.words)} palabras · editada ${esc(timeAgo(Date.now() - note.mtime))} · ${note.outgoing.length} enlaces salen · ${note.backlinks.length} entran</div>
        ${props.length ? `<div class="props">${props.map(([k, v]) => `<span><i>${esc(k)}</i>${esc(String(v).slice(0, 60))}</span>`).join('')}</div>` : ''}
      </div>
      <div class="mactions">
        ${note.obsidian ? `<a class="btn" href="${esc(note.obsidian)}">Abrir en Obsidian ${icon('open', { size: 12 })}</a>` : ''}
        <button class="x" title="Cerrar (Esc)">${icon('x', { size: 16 })}</button>
      </div>
    </header>
    <div class="mbody">
      <article class="md doc">${markdown(note.body)}</article>
      <aside class="links">
        <h4>Enlaza a</h4><ul>${linkList(note.outgoing)}</ul>
        <h4>La enlazan</h4><ul>${linkList(note.backlinks)}</ul>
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
