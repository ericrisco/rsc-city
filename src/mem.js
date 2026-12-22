// "Memory" panel: how much the city takes now (JavaScript, graphics card and server) and the
// neighbours selector (few · medium · many), which rebuilds the city with fewer or more people.
import { gpuBytes } from './gpu.js';
import { LIFE_LEVELS, lifeLevel } from './life.js';
import './mem.css';
import { say, locale } from './i18n.js';

const MB = (b) => (b >= 1e9 ? (b / 1073741824).toFixed(1) + ' GB' : Math.round(b / 1048576) + ' MB');
const CHIP = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/></svg>';

export function createMemPanel({ renderer, scene, api, demo, onLife, info }) {
  const el = document.createElement('div');
  el.className = 'card mempanel';
  el.innerHTML = `
    <button class="memhead" aria-expanded="false" title="${say('Memory the city uses')}">${CHIP}<b>${say('Memory')}</b><span class="memtot">…</span></button>
    <div class="membody">
      <div class="memrow"><span>JavaScript</span><b class="m-js">–</b></div>
      <div class="memrow"><span>${say('Graphics (vertices)')}</span><b class="m-geo">–</b></div>
      <div class="memrow"><span>${say('Graphics (textures)')}</span><b class="m-tex">–</b></div>
      <div class="memrow"><span>${say('Server')}</span><b class="m-srv">–</b></div>
      <div class="memrow"><span class="m-lifel">${say('Neighbours')}</span><b class="m-life">–</b></div>
      <div class="memrow dim"><span>${say('Free on this computer')}</span><b class="m-free">–</b></div>
      <div class="memrow dim"><span>${say('Triangles')}</span><b class="m-tri">–</b></div>
      <div class="memlife"><span>${say('Neighbours')}</span><div class="seg" role="radiogroup" aria-label="${say('Neighbours')}">
        ${Object.entries(LIFE_LEVELS).map(([k, v]) => `<button role="radio" data-k="${k}">${v.label}</button>`).join('')}
      </div></div>
      <p class="memnote">${say('More neighbours = more memory. Changing it rebuilds the city.')}</p>
    </div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const head = $('.memhead');
  head.addEventListener('click', () => { const open = !el.classList.contains('open'); el.classList.toggle('open', open); head.setAttribute('aria-expanded', open); tick(true); });
  const paint = () => el.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-checked', b.dataset.k === lifeLevel()));
  el.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.k === lifeLevel()) return;
    localStorage.setItem('rsc-life', b.dataset.k);
    paint();
    onLife?.(b.dataset.k);
    setTimeout(() => tick(true), 800);
  }));
  paint();

  let srv = null, lastSrv = 0;
  async function tick(force) {
    const open = el.classList.contains('open');
    const js = performance.memory?.usedJSHeapSize || 0;
    const g = gpuBytes(scene);
    if (open && !demo && (force || performance.now() - lastSrv > 5000)) {
      lastSrv = performance.now();
      try { srv = await (await api('/api/mem')).json(); } catch { srv = null; }
    }
    const total = js + g.geo + g.tex + (srv?.server || 0);
    $('.memtot').textContent = MB(total);
    if (!open) return;
    $('.m-js').textContent = js ? MB(js) : say('n/a');
    $('.m-geo').textContent = '~' + MB(g.geo);
    $('.m-tex').textContent = '~' + MB(g.tex);
    $('.m-srv').textContent = srv ? MB(srv.server) : demo ? 'demo' : '–';
    $('.m-free').textContent = srv ? say('{a} of {b}', { a: MB(srv.free), b: MB(srv.total) }) : '–';
    const ri = renderer.info.render;
    $('.m-tri').textContent = `${(ri.triangles / 1e6).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} M`;
    const L = info?.();
    if (L) { $('.m-lifel').textContent = say('Neighbours ({n})', { n: L.count }); $('.m-life').textContent = '~' + MB(L.bytes); }
  }
  setInterval(() => tick(false), 2500);
  setTimeout(() => tick(true), 3000);
  return { el, tick };
}
