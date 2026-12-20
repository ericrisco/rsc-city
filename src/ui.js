import { STATUS_LABEL, timeAgo } from './kit.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ORDER = { help: 0, working: 1, done: 2, idle: 3, home: 4 };
const NAMES = ['Ada', 'Alan', 'Grace', 'Linus', 'Margaret', 'Dennis', 'Barbara', 'Ken', 'Radia', 'Guido', 'Frances', 'Edsger', 'Hedy', 'Donald', 'Katherine', 'Tim', 'Joan', 'Bjarne', 'Lynn', 'Brian'];

export function agentName(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return NAMES[h % NAMES.length];
}

export function createUI({ onOpen, onClose, onRotate, onZoom, onHover, demo }) {
  const root = document.getElementById('ui');
  root.innerHTML = `
    <header class="brand card">
      <div class="logo">
        <svg viewBox="0 0 32 32" width="30" height="30"><path d="M4 26V14l7-4v16M13 26V8l8-4v22M23 26V12l5 3v11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/></svg>
      </div>
      <div>
        <h1>Agent City</h1>
        <p><span class="live"></span><span class="livetxt">${demo ? 'Modo demo' : 'En directo desde tu ordenador'}</span></p>
      </div>
    </header>
    <section class="totals card"></section>
    <nav class="projects card"><h2>Proyectos</h2><ul></ul></nav>
    <aside class="panel card"></aside>
    <div class="controls">
      <button data-a="rl" title="Girar (Q)">⟲</button>
      <button data-a="rr" title="Girar (E)">⟳</button>
      <button data-a="zi" title="Acercar">＋</button>
      <button data-a="zo" title="Alejar">－</button>
    </div>
    <div class="legend card">
      <span><i class="dot working"></i>Trabajando</span>
      <span><i class="dot help"></i>Necesita ayuda</span>
      <span><i class="dot done"></i>Ha terminado</span>
      <span><i class="dot idle"></i>En su mesa</span>
      <span><i class="dot home"></i>En casa (+8 h)</span>
    </div>
    <div class="toasts"></div>
    <div class="loading">Levantando la ciudad…</div>
  `;
  const $ = (s) => root.querySelector(s);
  root.querySelector('.controls').addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'rl') onRotate(-1);
    if (a === 'rr') onRotate(1);
    if (a === 'zi') onZoom(1.25);
    if (a === 'zo') onZoom(0.8);
  });
  $('.projects ul').addEventListener('click', (e) => {
    const li = e.target.closest('li[data-id]');
    if (li) onOpen(li.dataset.id);
  });
  const panel = $('.panel');
  panel.addEventListener('click', (e) => { if (e.target.closest('.back')) onClose(); });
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
      $('.totals').innerHTML = ['working', 'help', 'done', 'home']
        .map((s) => `<div class="tot ${s}"><b>${c[s]}</b><span>${STATUS_LABEL[s]}</span></div>`).join('');
      $('.projects ul').innerHTML = state.projects.map((p) => {
        const counts = { working: 0, help: 0, done: 0, idle: 0 };
        for (const a of p.agents) if (a.status in counts) counts[a.status]++;
        const dots = Object.entries(counts).filter(([, v]) => v).sort((a, b) => ORDER[a[0]] - ORDER[b[0]])
          .map(([s, v]) => `<span class="chip ${s}">${v}</span>`).join('');
        return `<li data-id="${esc(p.id)}" class="${p.id === openId ? 'on' : ''}">
          <span class="tier">${'▮'.repeat(p.tier)}</span><span class="pname">${esc(p.name)}</span><span class="chips">${dots}</span></li>`;
      }).join('');
    },
    renderPanel(project, now) {
      if (!project) { panel.classList.remove('show'); return; }
      panel.classList.add('show');
      const agents = [...project.agents].sort((a, b) => ORDER[a.status] - ORDER[b.status] || b.lastActivity - a.lastActivity);
      panel.innerHTML = `
        <button class="back">← Volver a la ciudad <kbd>Esc</kbd></button>
        <h2>${esc(project.name)}</h2>
        <p class="path">${esc(project.path)}</p>
        <div class="meta"><span>${project.sessions} sesiones en 30 días</span><span>Tamaño ${project.tier}/5</span></div>
        <ul class="agents">
          ${agents.map((a) => `
            <li data-agent="${esc(a.id)}" class="${a.status}">
              <img src="/logos/${a.provider === 'codex' ? 'openai.svg' : 'claude.png'}" alt="">
              <div class="ainfo">
                <div class="atop"><b>${esc(agentName(a.id))}</b><span class="pill ${a.status}">${STATUS_LABEL[a.status]}</span></div>
                <div class="atitle">${esc(a.title || a.prompt || 'Sin título')}</div>
                <div class="aact">${esc(a.activity)}</div>
                <div class="afoot">${esc(timeAgo(now - a.lastActivity))}${a.branch ? ` · ${esc(a.branch)}` : ''}${a.model ? ` · ${esc(a.model)}` : ''}${a.subagents?.length ? ` · ${a.subagents.length} subagente${a.subagents.length > 1 ? 's' : ''}` : ''}</div>
                ${(a.subagents || []).map((s) => `<div class="sub" data-agent="${esc(a.id + '/' + s.id)}">↳ ${esc(s.activity)}</div>`).join('')}
              </div>
            </li>`).join('')}
        </ul>`;
    },
    toast(text, kind) {
      const t = document.createElement('div');
      t.className = `toast ${kind}`;
      t.textContent = text;
      const box = $('.toasts');
      box.appendChild(t);
      while (box.children.length > 3) box.firstChild.remove();
      setTimeout(() => t.classList.add('out'), 5000);
      setTimeout(() => t.remove(), 5600);
    },
  };
}
