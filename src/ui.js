import { icon } from './icons.js';
import { STATUS_LABEL, timeAgo } from './kit.js';
import { tagChip } from './tags.js';
import { COLUMNS, boardOf } from './tasks.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ORDER = { help: 0, working: 1, done: 2, idle: 3, home: 4 };
const NAMES = ['Ada', 'Alan', 'Grace', 'Linus', 'Margaret', 'Dennis', 'Barbara', 'Ken', 'Radia', 'Guido', 'Frances', 'Edsger', 'Hedy', 'Donald', 'Katherine', 'Tim', 'Joan', 'Bjarne', 'Lynn', 'Brian'];

const fmt = (n) => Number(n).toLocaleString('es-ES');

export function agentName(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return NAMES[h % NAMES.length];
}

export function createUI({ onOpen, onClose, onRotate, onZoom, onHover, onBrain, onLeaveBrain, onProjects, onAgent, onSummon, onSendHome, onNewAgent, onHide, onTag, onBoard, onArea, where = () => '', onStyle, onPlay, themes = [], style, demo }) {
  const root = document.getElementById('ui');
  root.innerHTML = `
    <header class="brand card">
      <div class="logo">
        <svg viewBox="0 0 32 32" width="28" height="28"><circle cx="16" cy="16" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="currentColor" stroke-width="1.8" transform="rotate(-20 16 16)"/><circle cx="27" cy="11" r="1.8" fill="currentColor"/></svg>
      </div>
      <div>
        <h1>RSC City</h1>
        <p><span class="live"></span><span class="livetxt">${demo ? 'Modo demo' : 'En directo'}</span></p>
      </div>
    </header>
    <div class="styles card">${themes.map((t) => `<button data-s="${t.id}" class="${t.id === style ? 'on' : ''}" title="${t.name}"><span>${icon(t.icon, { size: 15 })}</span><em>${t.name}</em></button>`).join('')}</div>
    <button class="play card" title="Entrar tú en la sede y moverte por la ciudad (tecla G)"><span>${icon('play', { size: 18 })}</span><b>Jugar</b><small>G</small></button>
    <section class="totals card"></section>
    <nav class="projects card"><h2>Proyectos <button class="allp" title="Ver todos los proyectos y elegir cuáles salen (P)">${icon('filter', { size: 12 })} Filtrar</button></h2><ul></ul><div class="hiddenp"></div></nav>
    <aside class="panel card"></aside>
    <div class="controls">
      <button data-a="rl" title="Girar (Q)">⟲</button>
      <button data-a="rr" title="Girar (E)">⟳</button>
      <button data-a="zi" title="Acercar">＋</button>
      <button data-a="zo" title="Alejar">－</button>
    </div>
    <div class="areas card">
      <button data-k="cafe" title="Ver quién está en el café">${icon('coffee', { size: 15 })} Café</button>
      <button data-k="court" title="Ver el partido">${icon('ball', { size: 15 })} Cancha</button>
    </div>
    <div class="legend card">
      <span><i class="dot working"></i>Trabajando</span>
      <span><i class="dot help"></i>Necesita ayuda</span>
      <span><i class="dot done"></i>Ha terminado</span>
      <span><i class="dot idle"></i>Libre: café o cancha</span>
      <span><i class="dot home"></i>En casa (los mandas tú)</span>
    </div>
    <div class="toasts"></div>
    <div class="loading">Abriendo la sede…</div>
  `;
  const $ = (s) => root.querySelector(s);
  root.querySelector('.controls').addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'rl') onRotate(-1);
    if (a === 'rr') onRotate(1);
    if (a === 'zi') onZoom(1.25);
    if (a === 'zo') onZoom(0.8);
  });
  $('.allp').addEventListener('click', () => onProjects());
  $('.hiddenp').addEventListener('click', () => onProjects());
  $('.styles').addEventListener('click', (e) => { const b = e.target.closest('button[data-s]'); if (b && !b.classList.contains('on')) onStyle(b.dataset.s); });
  $('.areas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) onArea(b.dataset.k); });
  $('.play').addEventListener('click', () => onPlay());
  $('.projects ul').addEventListener('click', (e) => {
    const who = e.target.closest('[data-agent]');
    if (who) { onAgent(who.dataset.agent); return; }
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    if (e.target.closest('.hide')) { e.stopPropagation(); onHide(li.dataset.id); return; }
    onOpen(li.dataset.id);
  });
  $('.projects ul').addEventListener('mouseover', (e) => { const r = e.target.closest('[data-agent]'); if (r) onHover(r.dataset.agent, true); });
  $('.projects ul').addEventListener('mouseout', (e) => { const r = e.target.closest('[data-agent]'); if (r) onHover(r.dataset.agent, false); });
  const panel = $('.panel');
  panel.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) { e.stopPropagation(); if (act.dataset.act === 'call') onSummon(act.dataset.id); else if (act.dataset.act === 'home') onSendHome?.(act.dataset.id); else if (act.dataset.act === 'new') onNewAgent(); else if (act.dataset.act === 'tag') onTag(act.dataset.id, act); else onAgent(act.dataset.id); return; }
    if (e.target.closest('.board-btn')) onBoard();
    else if (e.target.closest('.brain-btn')) onBrain();
    else if (e.target.closest('.up-btn')) onLeaveBrain();
    else if (e.target.closest('.back')) onClose();
    else { const row = e.target.closest('li[data-agent]'); if (row) onAgent(row.dataset.agent); }
  });
  panel.addEventListener('mouseover', (e) => { const r = e.target.closest('[data-agent]'); if (r) onHover(r.dataset.agent, true); });
  panel.addEventListener('mouseout', (e) => { const r = e.target.closest('[data-agent]'); if (r) onHover(r.dataset.agent, false); });

  return {
    ready() { $('.loading').remove(); },
    offline(off) {
      root.querySelector('.live').classList.toggle('off', off);
      root.querySelector('.livetxt').textContent = off ? 'Sin conexión con el servidor…' : 'En directo desde tu ordenador';
    },
    render(state, openId) {
      const c = { working: 0, help: 0, done: 0, idle: 0, home: 0 };
      for (const p of state.projects) for (const a of p.agents) c[a.status]++;
      $('.totals').innerHTML = ['working', 'help', 'done', 'idle']
        .map((s) => `<div class="tot ${s}"><b>${c[s]}</b><span>${STATUS_LABEL[s]}</span></div>`).join('');
      $('.projects ul').innerHTML = state.projects.map((p) => {
        const counts = { working: 0, help: 0, done: 0, idle: 0 };
        for (const a of p.agents) if (a.status in counts) counts[a.status]++;
        const dots = Object.entries(counts).filter(([, v]) => v).sort((a, b) => ORDER[a[0]] - ORDER[b[0]])
          .map(([s, v]) => `<span class="chip ${s}">${v}</span>`).join('');
        return `<li data-id="${esc(p.id)}" class="${p.id === openId ? 'on' : ''}">
          <span class="tier">${'▮'.repeat(p.tier)}</span><span class="pname">${esc(p.name)}</span><span class="chips">${dots}</span><button class="hide" title="Quitar de la sede">${icon('eyeOff', { size: 13 })}</button>
          ${p.agents.length ? `<div class="crew">${[...p.agents].sort((a, b) => ORDER[a.status] - ORDER[b.status]).map((a) => `<button data-agent="${esc(a.id)}" title="Abrir su chat · ${esc(a.title || a.activity)}"><i class="dot ${a.status}"></i><b>${esc(agentName(a.id))}</b>${tagChip(a.tag)}</button>`).join('')}</div>` : ''}</li>`;
      }).join('');
      $('.hiddenp').textContent = state.hiddenCount ? `${state.hiddenCount} fuera de la sede · gestionar` : '';
    },
    renderPanel(project, now) {
      if (!project) { panel.classList.remove('show'); return; }
      panel.classList.add('show');
      const agents = [...project.agents].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.lastActivity - a.lastActivity);
      panel.innerHTML = `
        <button class="back">${icon('back', { size: 14 })} Ver toda la sede <kbd>Esc</kbd></button>
        <h2>${esc(project.name)}</h2>
        <p class="path">${esc(project.path)}</p>
        <div class="meta">
          <span title="${project.loc == null ? '' : `${fmt(project.locTracked || 0)} en git · ${fmt(project.locIgnored || 0)} fuera de git`}"><b>${project.loc == null ? '…' : fmt(project.loc)}</b> líneas${project.locIgnored ? ` <i class="ign">(${fmt(project.locIgnored)} fuera de git)</i>` : ''}</span>
          <span><b>${project.agents.length}</b> agente${project.agents.length === 1 ? '' : 's'}</span>
          <span><b>${project.sessions}</b> sesiones (30 d)</span>
        </div>
        <button class="board-btn"><span>${icon('board', { size: 22, stroke: 1.6 })}</span><div><b>Equipo y tablón</b><small>${COLUMNS.map((c) => `<i style="--k:${c.color}" title="${c.label}">${boardOf(project)[c.id].length}</i>`).join('')}</small></div><kbd>T</kbd></button>
        ${project.brain ? `<button class="brain-btn"><span>${icon('brain', { size: 22, stroke: 1.6 })}</span><div><b>Bajar al cerebro</b><small>${fmt(project.brain.notes)} notas · grafo de Obsidian</small></div><kbd>${icon('down', { size: 12 })}</kbd></button>` : ''}
        <div class="aheader"><h4>Agentes</h4><button class="mini" data-act="new">＋ Nuevo agente</button></div>
        <ul class="agents">
          ${agents.map((a) => `
            <li data-agent="${esc(a.id)}" class="${a.status}">
              <img src="/logos/${a.provider === 'codex' ? 'openai.svg' : 'claude.png'}" alt="">
              <div class="ainfo">
                <div class="atop"><b title="Abrir su chat">${esc(agentName(a.id))}</b><span class="pill ${a.status}">${STATUS_LABEL[a.status]}</span></div>
                <button class="tagedit" data-act="tag" data-id="${esc(a.id)}" title="Cambiar a qué se dedica">${a.tag ? tagChip(a.tag) + icon('edit', { size: 11 }) : `${icon('tag', { size: 11 })} Poner etiqueta`}</button>
                <div class="arow">
                  <button class="mini" data-act="chat" data-id="${esc(a.id)}" title="Escribirle">${icon('chat', { size: 13 })} Hablar</button>
                  ${['home', 'idle', 'done'].includes(a.status) ? `<button class="mini call" data-act="call" data-id="${esc(a.id)}" title="Que vuelva a su mesa">${icon('call', { size: 13 })} Llamar</button>` : ''}
                  ${['idle', 'done'].includes(a.status) ? `<button class="mini home" data-act="home" data-id="${esc(a.id)}" title="Mandarlo a casa (vuelve cuando le escribas o le llames)">${icon('home', { size: 13 })} A casa</button>` : ''}
                </div>
                <div class="atitle">${esc(a.title || a.prompt || 'Sin título')}</div>
                <div class="aact">${esc(['idle', 'done'].includes(a.status) ? where(a.id) || a.activity : a.activity)}</div>
                <div class="afoot">${esc(timeAgo(now - a.lastActivity))}${a.branch ? ` · ${esc(a.branch)}` : ''}${a.model ? ` · ${esc(a.model)}` : ''}${a.subagents?.length ? ` · ${a.subagents.length} subagente${a.subagents.length > 1 ? 's' : ''}` : ''}</div>
                ${(a.subagents || []).map((s) => `<div class="sub" data-agent="${esc(a.id + '/' + s.id)}">${icon('screen', { size: 12 })} ${esc(s.activity)}</div>`).join('')}
              </div>
            </li>`).join('') || '<li class="none">Nadie por aquí estos días. Crea un agente y se sentará en su mesa.</li>'}
        </ul>`;
    },
    renderBrain(project, stats, note) {
      if (!project) return;
      panel.classList.add('show');
      panel.innerHTML = `
        <button class="back up-btn">${icon('up', { size: 14 })} Volver a la sede <kbd>Esc</kbd></button>
        <h2>${icon('brain', { size: 18 })} Cerebro de ${esc(project.name)}</h2>
        <p class="path">${esc(project.path)}/02-DOCS</p>
        ${stats ? `
        <div class="bstats">
          <div><b>${fmt(stats.notes)}</b><span>notas</span></div>
          <div><b>${fmt(stats.links)}</b><span>enlaces</span></div>
          <div><b>${stats.fresh}</b><span>tocadas hoy</span></div>
        </div>
        <div class="note ${note ? '' : 'empty'}">
          ${note ? `<small>${esc(note.folder || 'raíz')}</small><h3>${esc(note.title)}</h3><p>${esc(note.excerpt || 'Sin texto.')}</p><div class="afoot">${note.links} enlaces · editada ${esc(timeAgo(Date.now() - note.mtime))} · clic para abrir la ficha</div>`
            : 'Pasa el ratón por una nota del grafo para leerla. Haz clic para abrir su ficha.'}
        </div>
        <h4>Las notas más conectadas</h4>
        <ol class="topnotes">${stats.top.map((t) => `<li><span>${esc(t.title)}</span><b>${t.degree}</b></li>`).join('')}</ol>
        <p class="hint">Las notas blancas que laten se han editado en las últimas 24 h.</p>`
        : '<p class="hint">Leyendo el cerebro…</p>'}`;
    },
    toast(text, kind, ico, onClick) {
      const t = document.createElement('div');
      t.className = `toast ${kind}`;
      t.innerHTML = icon(ico || { help: 'hand', done: 'ok' }[kind] || 'alert', { size: 15 });
      const s = document.createElement('span');
      s.textContent = text;
      t.appendChild(s);
      if (onClick) { t.classList.add('go'); t.title = 'Abrir su chat'; t.addEventListener('click', () => { t.remove(); onClick(); }); }
      const box = $('.toasts');
      box.appendChild(t);
      while (box.children.length > 3) box.firstChild.remove();
      setTimeout(() => t.classList.add('out'), 5000);
      setTimeout(() => t.remove(), 5600);
    },
  };
}
