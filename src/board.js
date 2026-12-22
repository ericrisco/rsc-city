// Ventana de un proyecto: a la izquierda el equipo (quién es quién y qué hace ahora), a la derecha
// el tablón. Una tarjeta se encarga con su botón o arrastrándola encima de un trabajador.
import { icon } from './icons.js';
import { STATUS_LABEL, timeAgo } from './kit.js';
import { agentName } from './ui.js';
import { tagChip } from './tags.js';
import { openShell, api } from './modals.js';
import { COLUMNS, boardOf, queueOf } from './tasks.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ORDER = { help: 0, working: 1, done: 2, idle: 3, home: 4 };
const logo = (p) => `/logos/${p === 'codex' ? 'openai.svg' : 'claude.png'}`;
const free = (a) => ['done', 'idle', 'home'].includes(a.status);
const prefs = (p) => { try { return JSON.parse(localStorage.getItem('rsc-prefs-' + p) || '{}'); } catch { return {}; } };

let live = null; // { id, render }
export function refreshBoard(projects) {
  if (!live) return;
  const p = projects.find((x) => x.id === live.id);
  if (p) live.render(p);
}

export function openBoardModal(project, { demo, where, onAgent, onNewAgent, onTag, toast }) {
  const m = openShell('board', `
    <header class="mhead">
      <div class="mtitle"><div class="mname"><b>${esc(project.name)}</b><span class="count"></span></div>
      <div class="msub">Lo que hace cada agente aparece solo. Escribe tareas y encárgalas: arrástralas encima de alguien o pulsa «Encargar». Si está ocupado, esperan en su cola.</div></div>
      <div class="mactions"><button class="x" title="Cerrar (Esc)">${icon('x', { size: 16 })}</button></div>
    </header>
    <div class="bbody">
      <aside class="team"><h4>Equipo <button class="mini" data-a="newagent">${icon('plus', { size: 12 })} Agente</button></h4><ul></ul></aside>
      <section class="bcols">${COLUMNS.map((c) => `<div class="bcol" data-col="${c.id}" style="--k:${c.color}"><h4>${c.label}<span></span></h4>
        ${c.id === 'todo' ? `<form class="badd"><textarea rows="2" maxlength="2000" placeholder="Nueva tarea…" aria-label="Nueva tarea"></textarea><div><input maxlength="28" placeholder="Etiqueta" aria-label="Etiqueta"><button class="mini ok">${icon('plus', { size: 12 })} Añadir</button></div></form>` : ''}
        <div class="cards"></div></div>`).join('')}</section>
    </div>`, () => { live = null; closePicker(); });
  const $ = (s) => m.querySelector(s);
  let p = project, drag = null, picker = null, last = '', editing = false;

  async function act(action, data = {}) {
    try {
      if (demo) dispatchEvent(new CustomEvent('rsc-demo-task', { detail: { project: p.id, action, ...data } }));
      else return await api('/api/task', { project: p.path, action, ...data });
      return { ok: true };
    } catch (e) { toast(e.message, 'help'); return false; }
  }
  async function give(id, agent, provider = 'claude') {
    closePicker();
    const r = await act('start', { id, agentId: agent?.id, provider: agent?.provider || provider, mode: 'auto', ...prefs(agent?.provider || provider) });
    if (r) toast(!agent ? 'Llega un agente nuevo para esta tarea' : (r.state || (free(agent) ? 'doing' : 'queued')) === 'queued' ? `A la cola de ${agentName(agent.id)}: empieza cuando acabe` : `${agentName(agent.id)} se pone con ello`, 'done');
  }

  const waiting = (a) => { const q = queueOf(p, a.id); return q.length ? `<p class="wait" title="${esc(q.map((t, i) => `${i + 1}. ${t.text}`).join('\n'))}">${icon('queue', { size: 12 })} <b>${q.length} en cola</b> ${esc(q[0].text)}</p>` : ''; };

  function render(next) {
    p = next;
    if (drag || editing) return; // no se mueve nada bajo el ratón ni mientras escribes
    const cols = boardOf(p);
    const team = [...p.agents].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.lastActivity - a.lastActivity);
    const teamHtml = team.map((a) => `<li data-agent="${esc(a.id)}" class="${a.status}${free(a) ? ' free' : ''}" tabindex="0" title="Abrir su chat">
        <img src="${logo(a.provider)}" alt=""><div>
        <p><b>${esc(agentName(a.id))}</b><button class="tagedit" data-a="tag">${a.tag ? tagChip(a.tag) : `${icon('tag', { size: 11 })} Etiqueta`}</button><span class="pill ${a.status}">${STATUS_LABEL[a.status]}</span></p>
        <p class="now">${esc(free(a) ? where(a.id) || a.activity : a.activity)}</p>
        <p class="what">${esc(a.title || a.prompt || '')}</p>
        ${a.subagents?.length ? `<p class="subs">${icon('screen', { size: 11 })} ${a.subagents.length} subagente${a.subagents.length > 1 ? 's' : ''}</p>` : ''}
        ${waiting(a)}
        <small>${esc(timeAgo(Date.now() - a.lastActivity))}</small></div></li>`).join('') || '<li class="none">Nadie todavía. Encarga una tarea o crea un agente.</li>';
    const colHtml = COLUMNS.map((c) => cols[c.id].map((k) => `<article class="bcard ${k.auto ? 'auto' : ''}" data-id="${esc(k.id)}" ${k.agent ? `data-agent="${esc(k.agent.id)}"` : ''} ${k.auto || c.id === 'doing' || c.id === 'help' ? '' : 'draggable="true"'}>
        <p class="t">${esc(k.text)}</p>
        ${k.error ? `<p class="err">${icon('warn', { size: 11 })} ${esc(k.error)}</p>` : ''}
        ${k.queue ? `<p class="q">${icon('queue', { size: 12 })} En cola · ${k.queue}.ª</p>` : ''}
        ${k.note ? `<p class="n">${esc(k.note)}</p>` : ''}
        <footer>${k.agent ? `<button class="who" data-a="chat" title="Abrir su chat"><img src="${logo(k.agent.provider)}" alt=""> ${esc(agentName(k.agent.id))}</button>` : ''}${tagChip(k.agent?.tag || k.tag)}
          <span class="acts">${c.id === 'todo' ? `${!k.queue ? '<button class="mini ok" data-a="give">Encargar</button>' : k.ready ? '<button class="mini ok" data-a="now">Empezar ya</button>' : ''}${k.queue ? `<button data-a="todo" title="Quitar de la cola">${icon('back', { size: 12 })}</button>` : ''}<button data-a="edit" title="Editar">${icon('edit', { size: 12 })}</button>` : ''}
          ${!k.auto && c.id === 'todo' ? `<button data-a="done" title="Marcar como hecha">${icon('check', { size: 13 })}</button>` : ''}
          ${!k.auto && c.id === 'done' ? `<button data-a="todo" title="Volver a «Por hacer»">${icon('back', { size: 12 })}</button>` : ''}
          ${k.auto || c.id === 'doing' || c.id === 'help' ? '' : `<button data-a="del" title="Borrar la tarjeta">${icon('trash', { size: 12 })}</button>`}</span></footer>
      </article>`).join('') || `<p class="empty">${{ todo: 'Nada pendiente', doing: 'Nadie trabajando', help: 'Nadie te espera', done: 'Aún nada' }[c.id]}</p>`);
    const key = teamHtml + colHtml.join('');
    if (key === last) return;
    last = key;
    $('.team ul').innerHTML = teamHtml;
    COLUMNS.forEach((c, i) => { const el = $(`[data-col="${c.id}"]`); el.querySelector('.cards').innerHTML = colHtml[i]; el.querySelector('h4 span').textContent = cols[c.id].length; });
    $('.count').textContent = `${p.agents.length} agente${p.agents.length === 1 ? '' : 's'}`;
  }

  // ---------- a quién se la encargo ----------
  const turn = (a) => { const n = queueOf(p, a.id).filter((t) => !t.held).length; return free(a) && !n ? where(a.id) || 'Libre' : `A su cola (${n + 1}.ª)`; };
  function closePicker() { picker?.remove(); picker = null; }
  function pick(id, anchor) {
    closePicker();
    const ok = [...p.agents].sort((a, b) => free(b) - free(a) || queueOf(p, a.id).length - queueOf(p, b.id).length), r = anchor.getBoundingClientRect();
    picker = document.createElement('div');
    picker.className = 'tagpop bpick';
    picker.innerHTML = `<h5>¿A quién se la encargas?</h5>
      <button data-new="claude"><img src="${logo('claude')}" alt=""><b>Agente nuevo</b><small>Claude Code</small></button>
      <button data-new="codex"><img src="${logo('codex')}" alt=""><b>Agente nuevo</b><small>Codex</small></button>
      ${ok.map((a) => `<button data-who="${esc(a.id)}"><img src="${logo(a.provider)}" alt=""><b>${esc(agentName(a.id))}</b>${tagChip(a.tag)}<small>${esc(turn(a))}</small></button>`).join('')}
      <p>Quien está libre empieza en cuanto elijas. Quien está ocupado la coge al acabar, en su misma conversación.</p>`;
    m.appendChild(picker);
    picker.style.left = Math.min(innerWidth - 312, r.left) + 'px';
    const box = m.getBoundingClientRect(); // la ventana tiene transform: lo fijo cuelga de ella
    picker.style.top = Math.max(box.top + 12, Math.min(box.bottom - picker.offsetHeight - 12, r.bottom + 6)) + 'px';
    picker.style.left = parseFloat(picker.style.left) - box.left + 'px'; picker.style.top = parseFloat(picker.style.top) - box.top + 'px'; picker.style.position = 'absolute';
    picker.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) give(id, b.dataset.who ? p.agents.find((a) => a.id === b.dataset.who) : null, b.dataset.new); });
    picker.querySelector('button').focus();
  }

  // ---------- eventos ----------
  const form = $('.badd'), text = form.querySelector('textarea'), tag = form.querySelector('input');
  form.addEventListener('keydown', (e) => { if (e.key !== 'Escape') e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = text.value.trim();
    if (v && await act('add', { text: v, tag: tag.value })) { text.value = ''; tag.value = ''; }
    text.focus();
  });
  m.addEventListener('click', (e) => {
    if (picker && !picker.contains(e.target)) closePicker();
    const a = e.target.closest('[data-a]')?.dataset.a, card = e.target.closest('.bcard'), who = e.target.closest('[data-agent]')?.dataset.agent;
    if (a === 'newagent') return onNewAgent(p);
    if (a === 'tag') return onTag(who, e.target.closest('[data-a]'));
    if (a === 'give') return pick(card.dataset.id, e.target);
    if (a === 'now') return give(card.dataset.id, p.agents.find((x) => x.id === who));
    if (a === 'edit') return edit(card);
    if (a === 'done' || a === 'todo') return act('move', { id: card.dataset.id, state: a });
    if (a === 'del') return act('delete', { id: card.dataset.id });
    if (who && !editing) onAgent(who);
  });
  m.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.team li[data-agent]')) onAgent(e.target.dataset.agent); });
  function edit(card) {
    const t = card.querySelector('.t'), old = p.tasks.find((x) => x.id === card.dataset.id).text, box = document.createElement('textarea');
    editing = true; card.draggable = false; box.value = old; box.maxLength = 2000; box.rows = 4; t.replaceWith(box); box.focus();
    let over = false;
    const end = (save) => { if (over) return; over = true; editing = false; last = ''; if (save && box.value.trim() && box.value.trim() !== old) act('edit', { id: card.dataset.id, text: box.value }); render(p); };
    box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); end(true); } if (e.key === 'Escape') end(false); });
    box.addEventListener('blur', () => end(true));
  }
  m.addEventListener('dragstart', (e) => { const c = e.target.closest?.('.bcard'); if (!c) return; drag = c.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', drag); m.classList.add('dragging'); });
  const spot = (e) => e.target.closest?.('.team li[data-agent], [data-col="todo"], [data-col="doing"], [data-col="done"]');
  m.addEventListener('dragover', (e) => { const s = drag && spot(e); m.querySelectorAll('.over').forEach((x) => x !== s && x.classList.remove('over')); if (s) { e.preventDefault(); s.classList.add('over'); } });
  const dropped = () => { drag = null; m.classList.remove('dragging'); m.querySelectorAll('.over').forEach((x) => x.classList.remove('over')); };
  m.addEventListener('dragend', () => { dropped(); render(p); });
  m.addEventListener('drop', (e) => {
    const s = drag && spot(e), id = drag;
    if (!s) return;
    e.preventDefault(); dropped(); // sin esperar a dragend: si la tarjeta se repinta antes, no llega
    if (s.dataset.agent) give(id, p.agents.find((a) => a.id === s.dataset.agent));
    else if (s.dataset.col === 'doing') pick(id, s.querySelector('h4'));
    else if ((p.tasks.find((t) => t.id === id)?.state || '').replace('queued', 'todo') !== s.dataset.col) act('move', { id, state: s.dataset.col });
  });

  live = { id: project.id, render };
  render(project);
}
