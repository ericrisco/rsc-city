import { logo } from './providers.js';
import { icon } from './icons.js';
import { T } from './theme.js';
import { padName } from './fly/names.js';
import { STATUS_LABEL, timeAgo } from './kit.js';
import { tagChip } from './tags.js';
import { groupsOf, nameOf } from './copies.js';
import { COLUMNS, boardOf } from './tasks.js';
import { say, tn, ts, num, lang, LANGS, setLang } from './i18n.js';
import pkg from '../package.json' with { type: 'json' };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ORDER = { help: 0, working: 1, done: 2, idle: 3, home: 4 };
const NAMES = ['Ada', 'Alan', 'Grace', 'Linus', 'Margaret', 'Dennis', 'Barbara', 'Ken', 'Radia', 'Guido', 'Frances', 'Edsger', 'Hedy', 'Donald', 'Katherine', 'Tim', 'Joan', 'Bjarne', 'Lynn', 'Brian'];

const fmt = num;

export function agentName(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return NAMES[h % NAMES.length];
}

export function createUI({ onOpen, onClose, onRotate, onZoom, onHover, onBrain, onLeaveBrain, onNote, onPointNote, onDelete, onProjects, onAgent, onSummon, onSendHome, onNewAgent, onHide, onTag, onBoard, onArea, where = () => '', onStyle, onPlay, themes = [], style, demo }) {
  const root = document.getElementById('ui');
  root.innerHTML = `
    <header class="brand card">
      <div class="logo">
        <svg viewBox="0 0 32 32" width="28" height="28"><circle cx="16" cy="16" r="6" fill="none" stroke="currentColor" stroke-width="2.2"/><ellipse cx="16" cy="16" rx="14" ry="5" fill="none" stroke="currentColor" stroke-width="1.8" transform="rotate(-20 16 16)"/><circle cx="27" cy="11" r="1.8" fill="currentColor"/></svg>
      </div>
      <div>
        <h1>RSC City <button class="ver" aria-expanded="false" title="${say('City version')}">v${pkg.version}</button></h1>
        <p><span class="live"></span><span class="livetxt">${demo ? say('Demo mode') : say('Live')}</span></p>
      </div>
      <div class="langs" role="group" aria-label="${say('Language')}">${LANGS.map((l) => `<button data-l="${l.id}" lang="${l.id}" class="${l.id === lang ? 'on' : ''}" aria-pressed="${l.id === lang}" title="${l.name}" aria-label="${l.name}">${l.id.toUpperCase()}</button>`).join('')}</div>
    </header>
    <div class="styles card">${themes.map((t) => `<button data-s="${t.id}" class="${t.id === style ? 'on' : ''}" title="${t.name}"><span>${icon(t.icon, { size: 15 })}</span><em>${t.name}</em></button>`).join('')}</div>
    <button class="play card" title="${say('Walk into the HQ yourself and move around the city (G key)')}"><span>${icon('play', { size: 18 })}</span><b>${say('Play')}</b><small>G</small></button>
    <section class="totals card"></section>
    <nav class="projects card"><h2>${say('Projects')} <button class="allp" title="${say('See every project and choose which ones show (P)')}">${icon('filter', { size: 12 })} ${say('Filter')}</button></h2><ul></ul><div class="hiddenp"></div></nav>
    <aside class="newest card"></aside>
    <aside class="panel card"></aside>
    <div class="controls">
      <button data-a="rl" title="${say('Rotate (Q)')}">⟲</button>
      <button data-a="rr" title="${say('Rotate (E)')}">⟳</button>
      <button data-a="zi" title="${say('Zoom in')}">＋</button>
      <button data-a="zo" title="${say('Zoom out')}">－</button>
    </div>
    <div class="areas card">
      <button data-k="cafe" title="${say('See who is in the café')}">${icon('coffee', { size: 15 })} Café</button>
      <button data-k="court" title="${say('Watch the game')}">${icon('ball', { size: 15 })} ${say('Court')}</button>
      <button data-k="skate" title="${say('See who is skating')}">${icon('skate', { size: 17 })} ${say('Skatepark')}</button>
      <button data-k="pad" title="${say('See what you can fly')}">${icon('fly', { size: 16 })} ${padName(T.id)}</button>
    </div>
    <div class="legend card">
      <span><i class="dot working"></i>${say('Working')}</span>
      <span><i class="dot help"></i>${say('Needs help')}</span>
      <span><i class="dot done"></i>${say('Finished')}</span>
      <span><i class="dot idle"></i>${say('Free: café, court or skatepark')}</span>
      <span><i class="dot home"></i>${say('At home (you send them)')}</span>
    </div>
    <div class="toasts"></div>
    <div class="loading">${say('Opening the HQ…')}</div>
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
  $('.langs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && b.dataset.l !== lang) setLang(b.dataset.l); });
  $('.areas').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) onArea(b.dataset.k); });
  $('.play').addEventListener('click', () => onPlay());
  $('.projects ul').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bye]');
    if (b) {
      const { bye, id } = b.dataset;
      asking = bye === 'ask' ? id : null;
      if (bye === 'yes') { leaving.add(id); Promise.resolve(onDelete(id)).catch(() => {}).finally(() => { leaving.delete(id); again(); }); }
      again();
      if (bye === 'ask') $('.projects .bye-ask [data-bye="no"]')?.focus();
      if (bye === 'no') backToBin(id);
      return;
    }
    if (e.target.closest('.bye-ask')) return;
    const who = e.target.closest('[data-agent]');
    if (who) { onAgent(who.dataset.agent); return; }
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    if (e.target.closest('.hide')) { e.stopPropagation(); onHide(li.dataset.id); return; }
    onOpen(li.dataset.id);
  });
  const backToBin = (id) => [...root.querySelectorAll('.projects .bin')].find((x) => x.dataset.id === id)?.focus();
  $('.projects ul').addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !e.target.closest('.bye-ask')) return;
    e.stopPropagation(); // it says no, and does not leave the zone
    const id = asking;
    asking = null; again(); backToBin(id);
  });
  $('.projects ul').addEventListener('mouseover', (e) => { const r = e.target.closest('[data-agent]'); if (r) onHover(r.dataset.agent, true); });
  $('.projects ul').addEventListener('mouseout', (e) => { const r = e.target.closest('[data-agent]'); if (r) onHover(r.dataset.agent, false); });
  const panel = $('.panel'), newest = $('.newest');
  // each agent on the left, with its bin; it asks right there, in its row
  let asking = null, drawn = null; // who it is asking about · the last thing drawn
  const leaving = new Set(); // you have said yes and it is not gone yet
  const again = () => { if (drawn) api.render(...drawn); };
  const crewRow = (a) => (leaving.has(a.id) ? `<div class="who leaving">${say('Deleting {name}…', { name: esc(agentName(a.id)) })}</div>` : asking === a.id
    ? `<div class="who bye-ask" role="alertdialog" aria-label="${say('Delete {name}?', { name: esc(agentName(a.id)) })}"><span>${say('Delete {name}?', { name: `<b>${esc(agentName(a.id))}</b>` })}</span><button data-bye="yes" data-id="${esc(a.id)}">${say('Yes')}</button><button data-bye="no" data-id="${esc(a.id)}">${say('No')}</button></div>`
    : `<div class="who"><button data-agent="${esc(a.id)}" title="${say('Open its chat · {a}', { a: esc(a.title || ts(a.activity)) })}"><i class="dot ${a.status}"></i><b>${esc(agentName(a.id))}</b>${tagChip(a.tag)}</button><button class="bin" data-bye="ask" data-id="${esc(a.id)}" title="${say('Delete {name}: its session goes to the trash', { name: esc(agentName(a.id)) })}" aria-label="${say('Delete {name}?', { name: esc(agentName(a.id)) })}">${icon('trash', { size: 15 })}</button></div>`);
  // the agents of a project, with a line per working copy when there is more than one
  const copyLine = (g) => (g.copy ? `<span class="cpy" style="--k:${g.color}" title="${esc(g.copy.id)}">${icon('branch', { size: 14 })} ${esc(nameOf(g.copy))}</span>` : `<span class="cpy main">${icon('folder', { size: 14 })} ${say('Main copy')}</span>`);
  const inCopies = (agents, order, row, tag = 'div') => {
    const groups = groupsOf([...agents].sort(order));
    return groups.some((g) => g.copy) ? groups.map((g) => `<${tag} class="cpg"${g.copy ? ` style="--k:${g.color}"` : ''}>${copyLine(g)}</${tag}>${g.agents.map(row).join('')}`).join('') : agents.length ? groups[0].agents.map(row).join('') : '';
  };
  const painted = new WeakMap();
  // what: what is being painted there; if it is still the same, it stays scrolled as it was
  function paint(el, html, what = '') {
    const was = painted.get(el);
    if (was?.html === html && el.childElementCount) return;
    const at = was?.what === what ? el.scrollTop : 0, on = el.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
    el.innerHTML = html; painted.set(el, { html, what });
    el.scrollTop = at;
    // the one that had the focus has it again (a note can be twice, and one of them hidden)
    if (on && Object.keys(on).length) [...el.querySelectorAll('button')].find((b) => b.offsetParent && Object.keys(on).every((k) => b.dataset[k] === on[k]))?.focus({ preventScroll: true });
  }
  for (const el of [panel, newest]) {
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-note]'); if (b) onNote(b.dataset.note); });
    for (const [on, id] of [['mouseover', true], ['focusin', true], ['mouseout', false], ['focusout', false]]) el.addEventListener(on, (e) => { const b = e.target.closest('[data-note]'); if (b) onPointNote(id ? b.dataset.note : null); });
  }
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

  const api = {
    ready() { $('.loading').remove(); },
    version: $('.ver'),
    offline(off) {
      root.querySelector('.live').classList.toggle('off', off);
      root.querySelector('.livetxt').textContent = off ? say('No connection to the server…') : say('Live from your computer');
    },
    render(state, openId) {
      const c = { working: 0, help: 0, done: 0, idle: 0, home: 0 };
      for (const p of state.projects) for (const a of p.agents) c[a.status]++;
      $('.totals').innerHTML = ['working', 'help', 'done', 'idle']
        .map((s) => `<div class="tot ${s}"><b>${c[s]}</b><span>${STATUS_LABEL[s]}</span></div>`).join('');
      drawn = [state, openId];
      paint($('.projects ul'), state.projects.map((p) => {
        const counts = { working: 0, help: 0, done: 0, idle: 0 };
        for (const a of p.agents) if (a.status in counts) counts[a.status]++;
        const dots = Object.entries(counts).filter(([, v]) => v).sort((a, b) => ORDER[a[0]] - ORDER[b[0]])
          .map(([s, v]) => `<span class="chip ${s}">${v}</span>`).join('');
        return `<li data-id="${esc(p.id)}" class="${p.id === openId ? 'on' : ''}">
          <span class="tier">${'▮'.repeat(p.tier)}</span><span class="pname">${esc(p.name)}</span><span class="chips">${dots}</span><button class="hide" title="${say('Remove from the HQ')}">${icon('eyeOff', { size: 13 })}</button>
          ${p.agents.length ? `<div class="crew">${inCopies(p.agents, (a, b) => ORDER[a.status] - ORDER[b.status], crewRow)}</div>` : ''}</li>`;
      }).join(''));
      $('.hiddenp').textContent = state.hiddenCount ? say('{n} out of the HQ · manage', { n: state.hiddenCount }) : '';
    },
    renderPanel(project, now) {
      if (!project) { panel.classList.remove('show'); return; }
      panel.classList.add('show');
      paint(panel, `
        <button class="back">${icon('back', { size: 14 })} ${say('See the whole HQ')} <kbd>Esc</kbd></button>
        <h2>${esc(project.name)}</h2>
        <p class="path">${esc(project.path)}</p>
        <div class="meta">
          <span title="${project.loc == null ? '' : say('{a} in git · {b} not in git', { a: fmt(project.locTracked || 0), b: fmt(project.locIgnored || 0) })}"><b>${project.loc == null ? '…' : fmt(project.loc)}</b> ${say('lines')}${project.locIgnored ? ` <i class="ign">${say('({a} not in git)', { a: fmt(project.locIgnored) })}</i>` : ''}</span>
          <span>${tn(project.agents.length, '<b>{n}</b> agent', '<b>{n}</b> agents')}</span>
          <span><b>${project.sessions}</b> ${say('sessions (30 d)')}</span>
        </div>
        <button class="board-btn"><span>${icon('board', { size: 22, stroke: 1.6 })}</span><div><b>${say('Team and board')}</b><small>${COLUMNS.map((c) => `<i style="--k:${c.color}" title="${c.label}">${boardOf(project)[c.id].length}</i>`).join('')}</small></div><kbd>T</kbd></button>
        ${project.brain ? `<button class="brain-btn"><span>${icon('brain', { size: 22, stroke: 1.6 })}</span><div><b>${say('Go down to the brain')}</b><small>${say('{n} notes · Obsidian graph', { n: fmt(project.brain.notes) })}</small></div><kbd>${icon('down', { size: 12 })}</kbd></button>` : ''}
        <div class="aheader"><h4>${say('Agents')}</h4><button class="mini" data-act="new">＋ ${say('New agent')}</button></div>
        <ul class="agents">
          ${inCopies(project.agents, (a, b) => ORDER[a.status] - ORDER[b.status] || b.lastActivity - a.lastActivity, (a) => `
            <li data-agent="${esc(a.id)}" class="${a.status}">
              <img src="${logo(a.provider)}" alt="">
              <div class="ainfo">
                <div class="atop"><b title="${say('Open its chat')}">${esc(agentName(a.id))}</b><span class="pill ${a.status}">${STATUS_LABEL[a.status]}</span></div>
                <button class="tagedit" data-act="tag" data-id="${esc(a.id)}" title="${say('Change what it works on')}">${a.tag ? tagChip(a.tag) + icon('edit', { size: 11 }) : `${icon('tag', { size: 11 })} ${say('Add a tag')}`}</button>
                <div class="arow">
                  <button class="mini" data-act="chat" data-id="${esc(a.id)}" title="${say('Write to it')}">${icon('chat', { size: 13 })} ${say('Talk')}</button>
                  ${['home', 'idle', 'done'].includes(a.status) ? `<button class="mini call" data-act="call" data-id="${esc(a.id)}" title="${say('Bring it back to its desk')}">${icon('call', { size: 13 })} ${say('Call')}</button>` : ''}
                  ${['idle', 'done'].includes(a.status) ? `<button class="mini home" data-act="home" data-id="${esc(a.id)}" title="${say('Send it home (it comes back when you write to it or call it)')}">${icon('home', { size: 13 })} ${say('Go home')}</button>` : ''}
                </div>
                <div class="atitle">${esc(a.title || a.prompt || say('Untitled'))}</div>
                <div class="aact">${esc(['idle', 'done'].includes(a.status) ? where(a.id) || ts(a.activity) : ts(a.activity))}</div>
                <div class="afoot">${esc(timeAgo(now - a.lastActivity))}${a.branch ? ` · ${esc(a.branch)}` : ''}${a.model ? ` · ${esc(a.model)}` : ''}${a.subagents?.length ? ` · ${tn(a.subagents.length, '{n} subagent', '{n} subagents')}` : ''}</div>
                ${(a.subagents || []).map((s) => `<div class="sub" data-agent="${esc(a.id + '/' + s.id)}">${icon('screen', { size: 12 })} ${s.nick ? `${esc(s.nick)}: ` : ''}${esc(ts(s.activity))}</div>`).join('')}
              </div>
            </li>`, 'li') || `<li class="none">${say('Nobody around these days. Create an agent and it will sit at its desk.')}</li>`}
        </ul>`, 'zone ' + project.id);
    },
    renderBrain(project, stats, note) {
      if (!project) return;
      panel.classList.add('show');
      const row = (n, at) => `<li><button data-note="${esc(n.id)}" title="${esc(n.title)}"><b>${esc(n.title)}</b><small>${esc(n.folder || say('root'))} · ${esc(timeAgo(Date.now() - at))}</small></button></li>`;
      const list = (title, notes, key, none) => `<h4>${title}</h4>${notes.length ? `<ul class="lastnotes">${notes.map((n) => row(n, n[key])).join('')}</ul>` : `<p class="hint">${none}</p>`}`;
      const created = stats ? list(say('Last notes created'), stats.created, 'created', say('No notes yet.')) : '';
      // written again only when something changes, so that a list is not redrawn under your mouse
      paint(newest, created);
      paint(panel, `
        <button class="back up-btn">${icon('up', { size: 14 })} ${say('Back to the HQ')} <kbd>Esc</kbd></button>
        <h2>${icon('brain', { size: 18 })} ${say('Brain of {p}', { p: esc(project.name) })}</h2>
        <p class="path">${esc(project.path)}/02-DOCS</p>
        ${stats ? `
        <div class="bstats">
          <div><b>${fmt(stats.notes)}</b><span>${say('notes')}</span></div>
          <div><b>${fmt(stats.links)}</b><span>${say('links')}</span></div>
          <div><b>${stats.fresh}</b><span>${say('edited today')}</span></div>
        </div>
        <div class="note"></div>
        <div class="narrow">${created}</div>
        ${list(say('Last notes modified'), stats.modified, 'mtime', say('No note has been modified since it was created.'))}
        <h4>${say('The most connected notes')}</h4>
        <ol class="topnotes">${stats.top.map((t) => `<li><button data-note="${esc(t.id)}"><span>${esc(t.title)}</span><b>${t.degree}</b></button></li>`).join('')}</ol>
        <p class="hint">${say('The white pulsing notes were edited in the last 24 h.')}</p>`
        : `<p class="hint">${say('Reading the brain…')}</p>`}`, 'brain ' + project.id);
      const box = panel.querySelector('.note');
      if (!box) return;
      box.classList.toggle('empty', !note);
      box.innerHTML = note ? `<small>${esc(note.folder || say('root'))}</small><h3>${esc(note.title)}</h3><p>${esc(note.excerpt || say('No text.'))}</p><div class="afoot">${say('{n} links · edited {ago} · click to open the note', { n: note.links, ago: esc(timeAgo(Date.now() - note.mtime)) })}</div>`
        : say('Hover over a note in the graph to read it. Click to open it.');
    },
    toast(text, kind, ico, onClick) {
      const t = document.createElement('div');
      t.className = `toast ${kind}`;
      t.innerHTML = icon(ico || { help: 'hand', done: 'ok' }[kind] || 'alert', { size: 15 });
      const s = document.createElement('span');
      s.textContent = text;
      t.appendChild(s);
      if (onClick) { t.classList.add('go'); t.title = say('Open its chat'); t.addEventListener('click', () => { t.remove(); onClick(); }); }
      const box = $('.toasts');
      box.appendChild(t);
      while (box.children.length > 3) box.firstChild.remove();
      setTimeout(() => t.classList.add('out'), 5000);
      setTimeout(() => t.remove(), 5600);
    },
  };
  return api;
}
