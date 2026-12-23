// What your agents tell you, at the top right, as on a Mac: the project, the message and who says it.
// The one that needs you stays until you see to it; the one that has finished leaves by itself, but not while you are not looking.
import { icon } from './icons.js';
import { say, ts } from './i18n.js';
import { timeAgo } from './kit.js';
import './notices.css';

// how many at once, so that they press nothing below them; the rest wait behind a button
export const shown = (playing, height) => 3 - (playing ? 1 : 0) - (height < 800 ? 1 : 0);
const words = (agent) => agent.said || ts(agent.activity || '');
const LIFE = 9000; // how long "finished" stays

// what there is to tell when an agent goes from one state to another; null if nothing
export function noticeOf(agent, was) {
  if (!was || was === agent.status) return null;
  if (agent.status !== 'help' && !(agent.status === 'done' && was === 'working')) return null;
  return { id: agent.id, kind: agent.status, text: words(agent) };
}
// which ones are seen: the ones that need you go first, and then the newest
export function order(list) { return [...list].sort((a, b) => (b.kind === 'help') - (a.kind === 'help') || b.at - a.at); }

// covered(): a window is open over them, so you are not seeing them
export function createNotices({ onOpen, covered = () => false, now = () => Date.now() }) {
  const box = document.createElement('section');
  box.className = 'notices';
  box.setAttribute('aria-label', say('Messages from your agents'));
  box.innerHTML = '<div class="nlist" role="log" aria-live="polite"></div><button class="nmore" hidden></button>';
  document.body.appendChild(box);
  const list = box.firstChild, more = box.lastChild;
  const all = new Map(); // agent → { id, kind, project, who, text, color, at, left, el }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let open = false, over = false, timer = 0;
  box.addEventListener('pointerenter', () => { over = true; });
  box.addEventListener('pointerleave', () => { over = false; });
  box.addEventListener('pointerdown', (e) => e.stopPropagation());
  more.addEventListener('click', () => { open = !open; draw(); });

  function card(n) {
    const el = document.createElement('article');
    el.className = `notice ${n.kind}`;
    if (n.color) el.style.setProperty('--c', n.color);
    el.innerHTML = `<button class="ngo"><span class="nico">${icon(n.kind === 'help' ? 'hand' : 'ok', { size: 22 })}</span><span class="nbody"><span class="ntop"><b></b><time></time></span><span class="ntext"></span><span class="nwho"></span></span></button><button class="nx" aria-label="${say('Close')}" title="${say('Close')}">${icon('x', { size: 15 })}</button>`;
    // what the agent writes goes in as text, never as HTML
    el.querySelector('b').textContent = n.project;
    el.querySelector('.ntext').textContent = n.text;
    el.querySelector('.nwho').textContent = `${n.who} · ${n.kind === 'help' ? say('needs you') : say('has finished')}`;
    el.querySelector('.ngo').title = say('Open its chat');
    el.querySelector('.ngo').addEventListener('click', () => { clear(n.id); onOpen(n.id); });
    el.querySelector('.nx').addEventListener('click', () => clear(n.id));
    return el;
  }
  function draw() {
    const playing = document.body.classList.contains('playing'), sorted = order(all.values()), SHOWN = shown(playing, innerHeight);
    if (sorted.length <= SHOWN || playing) open = false;
    const were = new Map(sorted.filter((n) => n.el.offsetParent).map((n) => [n, n.el.offsetTop]));
    // only the ones that change place are touched: putting one back in the page would make it come in again
    const next = (el) => { while (el?.classList.contains('out')) el = el.nextElementSibling; return el || null; };
    let spot = next(list.firstElementChild);
    sorted.forEach((n, i) => {
      n.el.hidden = !open && i >= SHOWN;
      n.el.querySelector('time').textContent = timeAgo(now() - n.at);
      if (spot === n.el) spot = next(spot.nextElementSibling); else list.insertBefore(n.el, spot);
    });
    // and the ones that were there slide to their new place
    if (!still.matches) for (const [n, top] of were) { const d = top - n.el.offsetTop; if (d && n.el.offsetParent) n.el.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2, .8, .2, 1)' }); }
    const hidden = sorted.length - SHOWN;
    more.hidden = hidden <= 0;
    more.textContent = open ? say('Show fewer') : say('{n} more', { n: hidden });
    box.classList.toggle('open', open);
    if (all.size && !timer) timer = setInterval(tick, 500);
    if (!all.size && timer) { clearInterval(timer); timer = 0; over = false; }
  }
  addEventListener('resize', draw);
  function tick() {
    if (document.hidden || covered()) return; // you have not seen them yet
    let gone = false;
    for (const n of [...all.values()]) if (n.kind === 'done' && !over && !n.el.hidden && (n.left -= 500) <= 0) { drop(n); gone = true; }
    if (gone) draw(); else for (const n of all.values()) { const t = timeAgo(now() - n.at), e = n.el.querySelector('time'); if (e.textContent !== t) e.textContent = t; }
  }
  // it slides out; while it does, it no longer counts
  function drop(n) {
    all.delete(n.id);
    const ghost = n.el;
    ghost.style.top = ghost.offsetTop + 'px';
    ghost.classList.add('out'); ghost.inert = true;
    setTimeout(() => ghost.remove(), 280);
  }
  function clear(id) { const n = all.get(id); if (n) { drop(n); draw(); } }
  function push(n) {
    const was = all.get(n.id);
    if (was) { all.delete(n.id); was.el.remove(); } // one per agent: the latest
    const it = { ...n, at: now(), left: LIFE };
    it.el = card(it);
    all.set(n.id, it);
    draw();
  }
  return {
    push, clear, draw,
    // what no longer needs you goes: you answered it, it went back to work or it is no longer in the HQ. And what stays
    // says the latest: between two reads it may have got your answer and asked something else
    sync(agents) {
      const by = new Map(agents.map((a) => [a.id, a]));
      let gone = false;
      for (const n of [...all.values()]) {
        const a = by.get(n.id);
        if (!a || a.status === 'working' || (n.kind === 'help' && a.status !== 'help')) { drop(n); gone = true; } else if (a.status === n.kind && words(a) !== n.text) { n.text = words(a); n.at = now(); n.left = LIFE; n.el.querySelector('.ntext').textContent = n.text; gone = true; }
      }
      if (gone) draw();
    },
    get size() { return all.size; },
  };
}
