// The conversation on screen, the same one the window has: messages, and each step with what it ran, answered and changed.
// What has not moved is not drawn again, so an open step stays open and what you had selected stays selected.
import { icon } from './icons.js';
import { say, tn, ts, num } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const make = (cls, html = '', tag = 'div') => { const d = document.createElement(tag); d.className = cls; d.innerHTML = html; return d; };
const LAST = 6; // of a long row of steps, the ones in sight
const LIVE = Infinity; // it has just arrived and its log has not told it yet

// leaves in `box` exactly these nodes, moving only the ones that are out of place
export function arrange(box, nodes) {
  const stay = new Set(nodes);
  for (const n of [...box.childNodes]) if (!stay.has(n)) n.remove();
  nodes.forEach((n, i) => { if (box.childNodes[i] !== n) box.insertBefore(n, box.childNodes[i] || null); });
}

// Joins what was on screen with what the log says now. Between both there can be a hole: then what was there no longer counts.
export function join(old, page) {
  if (!old || old.of !== page.of || page.to < old.to || page.from > old.to) return { ...page };
  const before = old.messages.filter((x) => x.at < page.from);
  return { ...page, messages: before.concat(page.messages), ...(old.from < page.from ? { from: old.from, more: old.more } : {}) };
}

// ---------- an open step ----------
const ASKED = { command: () => say('Command'), prompt: () => say('What it was asked'), input: () => say('What it was given'), code: () => say('Code') };
const cutNote = (n) => (n ? `<p class="scut">${say('It goes on: {n} more characters', { n: num(n) })}</p>` : '');
const box = (label, html, cls = '') => `<div class="sbox ${cls}"><h6>${label}</h6>${html}</div>`;
function hunk(h) {
  let a = h.old, b = h.new;
  return h.lines.map((l) => {
    const sign = l[0], n = h.old == null ? '' : sign === '-' ? a : b;
    if (sign !== '+') a++;
    if (sign !== '-') b++;
    return `<div class="${sign === '+' ? 'add' : sign === '-' ? 'del' : ''}"><i>${n}</i><b>${sign === ' ' ? '' : esc(sign)}</b><span>${esc(l.slice(1)) || ' '}</span></div>`;
  }).join('');
}
export function stepHtml(d, root = '') { // root: its folder, which does not need saying in each path
  const short = (f) => (root && f?.startsWith(root + '/') ? f.slice(root.length + 1) : f);
  const asked = d.asked.map((x) => box(ASKED[x.kind](), `<pre tabindex="0">${esc(x.text)}</pre>${cutNote(x.cut)}`));
  const files = d.files.map((f) => box(esc(short(f.path)), `<div class="sdiff" tabindex="0"><div>${f.hunks.map(hunk).join('<hr>')}</div></div>${f.cut ? `<p class="scut">${say('It goes on: {n} more lines', { n: num(f.cut) })}</p>` : ''}`, 'file'));
  const out = d.output.map((x) => (x.image ? `<img src="${esc(x.image)}" alt="${say('Image')}">` : `<pre tabindex="0">${esc(x.text)}</pre>${cutNote(x.cut)}`)).join('');
  const none = !d.done ? say('It has not finished yet.') : d.files.length ? '' : say('It finished without saying anything.');
  if (out || none) asked.push(...files.splice(0), box(d.error ? say('It failed') : say('Result'), out || `<p>${none}</p>`, d.error ? 'bad' : ''));
  return asked.concat(files).join('');
}

// ---------- the whole conversation ----------
// draw(entry) gives the node of a message; step({ id, at }) and older(from) ask the server
export function chatLog(msgs, { draw, step, older, root }) {
  let page = null, live = [], working = false, tail = [], loading = false, failed = false;
  const kept = []; // what the log does not say and you have to go on seeing
  let nodes = new Map(); // what is drawn, by what it says
  const rows = new Map(), groups = new Map();
  let top = null, topSays = ''; // the button for the ones before: always the same one, so that the keyboard does not lose it
  let count = 0; // of the steps that arrive without a name
  const isDown = () => msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 60;

  function row(s, running) {
    let r = rows.get(s.id);
    if (!r) {
      r = { el: make('step', '<button type="button" class="sline" aria-expanded="false"></button><div class="sbody" hidden></div>') };
      const [line, body] = r.el.children;
      const fill = async () => {
        if (!body.childNodes.length) body.innerHTML = `<p>${icon('spin', { size: 15, cls: 'spin' })} ${say('Opening…')}</p>`;
        const turn = r.turn = (r.turn || 0) + 1;
        let html;
        r.done = null;
        try { const d = await step(r.s, page?.of); html = stepHtml(d, root); if (turn === r.turn) r.done = !!d.done; } catch (e) { html = `<p class="err">${icon('alert', { size: 15 })} ${esc(ts(e.message))}</p>`; }
        if (turn === r.turn) body.innerHTML = html;
      };
      r.fill = () => { if (!body.hidden) fill(); };
      line.addEventListener('click', () => { body.hidden = !body.hidden; line.setAttribute('aria-expanded', String(!body.hidden)); r.el.classList.toggle('open', !body.hidden); r.fill(); });
      rows.set(s.id, r);
    }
    r.s = s;
    const spin = running && !s.state && !s.gone, look = JSON.stringify([s, spin]);
    if (look !== r.look) {
      const again = r.look && (s.state !== r.state || r.done === false);
      r.el.firstChild.disabled = !!s.nameless; // its log will say what it is
      r.look = look; r.state = s.state;
      const how = spin ? icon('spin', { size: 15, cls: 'spin' }) : s.state === 'error' ? icon('alert', { size: 15 }) : s.state === 'ok' ? icon('check', { size: 15 }) : icon('tool', { size: 15 });
      r.el.firstChild.innerHTML = `${how}<span class="t">${esc(ts(s.text))}</span>${s.state === 'error' ? `<em>${say('It failed')}</em>` : ''}${s.plus ? `<ins>+${num(s.plus)}</ins>` : ''}${s.minus ? `<del>−${num(s.minus)}</del>` : ''}<u></u>`;
      r.el.classList.toggle('bad', s.state === 'error');
      if (again) r.fill();
    }
    return r.el;
  }

  function group(x, last) {
    const key = x.at === LIVE ? `live ${x.steps[0].id}` : `${x.at} ${x.steps[0].id}`; // one line can give two groups
    let g = groups.get(key);
    if (!g) {
      g = { el: make('msg steps'), all: false, more: make('smore', '', 'button') };
      g.more.type = 'button';
      g.more.addEventListener('click', () => { g.all = !g.all; paint(); });
      groups.set(key, g);
    }
    // the last ones and the ones you have open
    const few = x.steps.filter((s, i) => i >= x.steps.length - LAST || rows.get(s.id)?.el.classList.contains('open')), hidden = x.steps.length - few.length, show = g.all || hidden < 2 ? x.steps : few;
    if (hidden >= 2) g.more.textContent = g.all ? say('Show fewer steps') : say('See {n} earlier steps', { n: num(hidden) });
    arrange(g.el, [...(hidden >= 2 ? [g.more] : []), ...show.map((s) => row(s, last && working))]);
    return g.el;
  }

  function paint() {
    const down = isDown(), next = new Map(), out = [], entries = [...(page?.messages || []), ...live];
    const node = (key, build) => { while (next.has(key)) key += '+'; const n = nodes.get(key) || build(); next.set(key, n); out.push(n); };
    if (page?.more) {
      if (!top) { top = make('smore top', '', 'button'); top.type = 'button'; top.addEventListener('click', () => back()); }
      const now = loading ? `${icon('spin', { size: 15, cls: 'spin' })} ${say('Loading the conversation…')}` : failed ? say('It could not be loaded. Try again') : say('Earlier messages');
      if (now !== topSays) top.innerHTML = topSays = now;
      out.push(top);
    }
    else if (page && entries.length) node('top', () => make('msg sys divider', `<span>${say('Start of the conversation')}</span>`));
    let k = 0;
    const upTo = (at) => { for (; k < kept.length && kept[k].at < at; k++) { const x = kept[k]; node(`kept ${k}`, () => draw(x)); } };
    entries.forEach((x, i) => {
      upTo(Date.parse(x.ts) || 0);
      if (x.role === 'tool') out.push(group(x, i === entries.length - 1));
      else node(JSON.stringify(x), () => draw(x));
    });
    upTo(Infinity);
    out.push(...tail);
    nodes = next;
    arrange(msgs, out);
    if (down) msgs.scrollTop = msgs.scrollHeight;
  }

  // further back: what you were reading does not move
  async function back() {
    if (loading || !page?.more) return;
    const { of, from } = page;
    loading = true; failed = false; paint();
    let got = null;
    try { got = await older(from, of); } catch { failed = true; }
    loading = false;
    if (got && page.of === of && page.from === from) page = { ...page, messages: got.messages.concat(page.messages), from: got.from, more: got.more };
    const h = msgs.scrollHeight, t = msgs.scrollTop;
    paint();
    msgs.scrollTop = t + msgs.scrollHeight - h;
    look();
  }
  const look = () => { if (msgs.scrollTop < 300 && !failed && msgs.isConnected) back(); };
  msgs.addEventListener('scroll', look, { passive: true });

  return {
    // what its log says now; without messages, nothing new
    take(next, of) { if (next.messages) page = join(page, { of, messages: next.messages, from: next.from || 0, to: next.to || 0, more: !!next.more }); },
    // what goes after the conversation: what it is doing, or a message of yours on its way
    draw(after, isWorking) { live = []; tail = after; working = isWorking; paint(); look(); },
    // it is arriving from here, before its log tells it
    add(x, after = tail) {
      const last = live.at(-1), item = { ts: new Date().toISOString(), at: LIVE, ...x };
      if (x.role === 'tool') {
        const s = { id: x.id || `live-${++count}`, text: x.text, ...(x.id ? {} : { nameless: true }) };
        for (const y of live) for (const z of y.steps || []) z.gone = true; // it is on another one now; how this one ended, its log says
        if (last?.role === 'tool') last.steps.push(s); else live.push({ ...item, steps: [s] });
      } else live.push(item);
      tail = after; working = true;
      paint();
    },
    keep(html, cls = '', more = {}) { kept.push({ role: 'sys', at: Date.now(), html, cls, ...more }); paint(); },
    tail(after) { tail = after; paint(); },
    reset() { page = null; live = []; tail = []; paint(); },
    get empty() { return !page?.messages.length && !live.length; },
    toEnd() { msgs.scrollTop = msgs.scrollHeight; },
    isDown,
  };
}
export const picsLabel = (n) => tn(n, '{n} image', '{n} images');
