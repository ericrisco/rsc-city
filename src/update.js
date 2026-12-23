// New version: a card in the corner says what it brings and changes to it with one button (server/update.mjs does the work).
// It shows by itself once per version; afterwards, and to turn the notice off, it opens from the number in the title.
import pkg from '../package.json' with { type: 'json' };
import { icon } from './icons.js';
import { api } from './modals.js';
import { say, tn, ts, lang } from './i18n.js';
import './update.css';

const RELEASES = 'https://github.com/ericrisco/rsc-city/releases';
const LATER = 'rsc-update-later', DONE = 'rsc-updated';
const HOUR = 3600e3, GIVE_UP = 75_000;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function createUpdate({ button, toast, demo }) {
  const el = document.createElement('section');
  el.className = 'card updcard';
  el.setAttribute('aria-label', say('City version'));
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  document.body.appendChild(el);

  let info = null;
  let opened = false; // by you, from the title
  let going = null; // { to, started }: the change you asked for
  let lostAt = 0; // since when nobody answers while changing
  let problem = '';
  let shown = '', timer = 0;

  const changing = () => ['downloading', 'waiting'].includes(info?.phase);
  const command = () => (info?.kind === 'clone' ? 'git pull && npm ci && npm run build' : 'npx rsc-city@latest');
  const later = () => localStorage.getItem(LATER) === info?.latest;
  const btn = (act, text, cls = '') => `<button class="btn ${cls}" data-do="${act}">${text}</button>`;
  const byHand = (text) => `<p>${text}</p><div class="updcmd"><code>${command()}</code>${btn('copy', say('Copy'))}</div>`;

  function content() {
    const v = info?.latest || going?.to;
    if (lostAt) {
      if (Date.now() - lostAt > GIVE_UP) return { title: say('The city does not answer'), body: byHand(say('Open it again from a terminal:')), buttons: '' };
      return { title: say('Starting version {v}…', { v: esc(v) }), spin: true, body: `<p>${say('This page will reload by itself.')}</p>`, buttons: '' };
    }
    if (info?.phase === 'downloading') return { title: say('Downloading version {v}…', { v: esc(v) }), spin: true, body: `<p>${say('The city stays open meanwhile.')}</p>`, buttons: btn('cancel', say('Cancel')) };
    if (info?.phase === 'waiting') return {
      title: tn(info.working, 'Waiting for {n} agent to finish', 'Waiting for {n} agents to finish'), spin: true,
      body: `<p>${say('The city will update as soon as nobody is working.')}</p>`,
      buttons: btn('cancel', say('Cancel')) + btn('now', tn(info.working, 'Stop it and update now', 'Stop them and update now'), 'danger'),
    };
    if (problem) return { title: say('The city was not updated'), body: `<p>${esc(problem)}</p>${byHand(say('To do it yourself, close the city and run:'))}`, buttons: info?.newer && info.kind === 'npx' ? btn('start', say('Try again'), 'main') : '' };
    const mine = `<p class="updmine">${say('You have version {v}', { v: esc(pkg.version) })}</p>`;
    if (info?.newer) {
      const news = info.news?.[lang] || info.news?.en || [];
      const list = news.length ? `<ul>${news.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
      const title = say('Version {v} is out', { v: esc(v) });
      if (info.kind !== 'npx') return { title, body: mine + list + byHand(say('To update this copy, close the city and run:')), buttons: btn('later', say('Not now')) };
      const busy = info.working ? `<p class="updnote">${tn(info.working, '{n} agent is working: the city will wait for it to finish.', '{n} agents are working: the city will wait for them to finish.')}</p>` : '';
      return { title, body: mine + list + busy, buttons: btn('start', say('Update'), 'main') + btn('later', say('Not now')) };
    }
    const title = say('Version {v}', { v: esc(pkg.version) });
    if (demo || !info) return { title, body: '', buttons: '' };
    if (!info.on) return { title, body: `<p>${info.locked ? say('It was started with --no-updates: it does not look for new versions.') : say('It is not looking for new versions.')}</p>`, buttons: '' };
    return { title, body: `<p>${info.latest ? say('It is the latest one.') : say('I could not ask npm whether there is a newer one.')}</p>`, buttons: '' };
  }

  function paint() {
    const busy = lostAt || changing();
    const show = opened || busy || !!problem || (!!info?.newer && !later());
    el.hidden = !show;
    button.setAttribute('aria-expanded', show);
    button.classList.toggle('new', !!info?.newer);
    button.title = info?.newer ? say('Version {v} is out', { v: info.latest }) : say('City version');
    if (!show) { shown = ''; el.innerHTML = ''; return; }
    const c = content();
    const ask = demo || !info || info.locked || busy ? '' : `<label class="updask"><input type="checkbox" ${info.on ? 'checked' : ''}><span>${say('Tell me when there is a new version')}<small>${say('The city asks npm which one is the latest when it starts and once a day. It sends nothing about you or your agents.')}</small></span></label>`;
    const html = `
      <header>${icon(c.spin ? 'spin' : 'update', { size: 20, cls: c.spin ? 'spin' : '' })}<h2>${c.title}</h2>${busy ? '' : `<button class="x" data-do="close" aria-label="${say('Close')}">${icon('x', { size: 18 })}</button>`}</header>
      ${c.body}
      ${c.buttons ? `<div class="updbtns">${c.buttons}</div>` : ''}
      ${busy ? '' : `<a href="${RELEASES}" target="_blank" rel="noopener noreferrer">${say('What each version brings')} ${icon('open', { size: 14 })}</a>`}
      ${ask}`;
    if (html === shown) return; // so the focus stays where it is
    const had = el.contains(document.activeElement) && document.activeElement.dataset.do;
    shown = html;
    el.innerHTML = html;
    if (had) (el.querySelector(`[data-do="${had}"]`) || el.querySelector('button'))?.focus();
  }

  // the page has to be the one of the version that answers
  function reload(version, done) {
    if (version === pkg.version) { sessionStorage.removeItem('rsc-reloaded'); return false; }
    if (sessionStorage.getItem('rsc-reloaded') === version) return false; // once: a page built from another version would never end
    sessionStorage.setItem('rsc-reloaded', version);
    if (done) sessionStorage.setItem(DONE, version);
    location.reload();
    return true;
  }

  async function look(action) {
    clearTimeout(timer);
    try {
      info = await (await api('/api/update', action && { action })).json();
      if (reload(info.version, !!going)) return;
      if (going?.to === info.version) going = null;
      if (going && info.started !== going.started) { problem = say('Version {v} did not start, so you are back in {old}.', { v: going.to, old: info.version }); going = null; }
      if (going && info.phase === 'idle') { problem = ts(info.error); going = null; }
      lostAt = 0;
    } catch (err) {
      if (action) { problem = err.message; going = null; } else if (going || changing()) lostAt ||= Date.now();
    }
    paint();
    timer = setTimeout(look, going || lostAt || changing() ? 700 : el.hidden ? HOUR : 5000);
  }

  button.addEventListener('click', () => {
    if (!el.hidden && !going) { close(); return; }
    opened = true; paint();
    if (!demo) look();
  });
  function close() {
    opened = false; problem = '';
    if (info?.newer) localStorage.setItem(LATER, info.latest);
    paint();
    button.focus();
  }
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const act = b.dataset.do;
    if (act === 'close' || act === 'later') close();
    if (act === 'copy') { try { await navigator.clipboard.writeText(command()); b.textContent = say('Copied'); } catch { getSelection().selectAllChildren(b.previousElementSibling); } }
    if (act === 'cancel') { going = null; look('cancel'); }
    if (act === 'start' || act === 'now') {
      b.disabled = true; problem = '';
      going = { to: info.latest, started: info.started };
      look(act);
    }
  });
  el.addEventListener('change', (e) => { if (e.target.type === 'checkbox') { opened = true; look(e.target.checked ? 'on' : 'off'); } });
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !going) { e.stopPropagation(); close(); } });

  if (!demo) look();
  return {
    seen(version) {
      if (sessionStorage.getItem(DONE) === pkg.version) toast(say('The city is now version {v}', { v: pkg.version }), 'done');
      sessionStorage.removeItem(DONE);
      if (version && !going) reload(version, false);
    },
  };
}
