// Everything play mode writes on the screen: points, stars, life, weapons, speed, notices and the crosshair.
import { icon } from '../icons.js';
import { say, num } from '../i18n.js';
import { GANGS } from './raiders.js';
import { ARMS } from './ammo.js';
import './play.css';

const row = (keys, text) => `<span>${keys.map((k) => `<kbd>${k}</kbd>`).join('')} ${text}</span>`;

export function createHud({ best, onRealm }) {
  const el = document.createElement('div');
  el.className = 'hud';
  el.innerHTML = `
    <div class="hdead"></div>
    <div class="hdamage"></div>
    <div class="hflash"></div>
    <div class="hscore"><small>${say('POINTS')}</small><b class="pts">0</b><span class="combo"></span><em class="best">${say('Best {n}', { n: num(best) })}</em></div>
    <div class="hstatus">
      <div class="hstars">${[0, 1, 2, 3, 4].map(() => `<i>${icon('star', { size: 26, stroke: 2.2 })}</i>`).join('')}</div>
      <div class="hbar hhp">${icon('heart', { size: 16 })}<u><b></b></u></div>
      <div class="hbar harm">${icon('vest', { size: 16 })}<u><b></b></u></div>
      <div class="hbar hcar">${icon('car', { size: 16 })}<u><b></b></u></div>
      <div class="hammo"><span class="hname"></span><b></b><small></small><i class="hload"><u></u></i></div>
    </div>
    <div class="hgangs"><small>${icon('warn', { size: 14 })} ${say('Danger · your kills')}</small>${GANGS.map((g) => `<p style="--c:${g.css}"><i></i><b>${g.name}</b><u><s></s></u><em>0</em></p>`).join('')}<span class="hloot">${icon('tool', { size: 14 })} ${say('Loot <b>0</b>')}</span></div>
    <button class="hrealm"></button>
    <div class="hguns"><span>${icon('zap', { size: 16 })} ${say('Machine gun <kbd>Click</kbd>')}</span><span class="hflame">${icon('flame', { size: 16 })} ${say('Fire <kbd>Click</kbd>')}</span><span class="hcannon">${icon('rocket', { size: 16 })} <span class="hcn">${say('Cannon <kbd>Right click</kbd>')}</span><span class="hfb">${say('Fireball <kbd>Right click</kbd>')}</span><i><u></u></i></span><span class="hsiren">${icon('siren', { size: 16 })} ${say('Siren <kbd>H</kbd>')}</span></div>
    <div class="hmatch"><p><span class="hus"></span><b class="ha">0</b><i>–</i><b class="hb">0</b><span class="hthem"></span></p><small></small></div>
    <div class="hmeter"><s></s><u></u></div>
    <div class="hacts"></div>
    <div class="hbanner"></div>
    <div class="hhint"></div>
    <div class="harms">${ARMS.map((a) => `<span data-arm="${a.id}"><kbd>${a.key}</kbd>${icon(a.id, { size: 34, stroke: 1.7 })}<small>${a.name}</small></span>`).join('')}</div>
    <div class="hspeed"><b>0</b><small>km/h</small><i><u></u></i><em class="hnitro">${icon('zap', { size: 14 })}<i><u></u></i></em><em class="halt">${icon('up', { size: 16 })} <b></b> m</em></div>
    <div class="hkeys"><b class="hkeyst">${say('<kbd>Tab</kbd> Keys')}</b><div>
      ${row(['W', 'A', 'S', 'D'], say('move'))}${row(['⇧'], say('run · turbo in a vehicle'))}${row([say('Space')], say('jump · handbrake'))}
      ${row(['F'], say('get in, steal or get out · sit down · play · fly'))}${row(['1', '–', '5'], say('weapons · <kbd>Q</kbd> the next one'))}${row(['R'], say('reload'))}
      ${row([say('Click')], say('shoot at the pointer'))}${row([say('Right click')], say('aim · in a vehicle, cannon'))}${row(['E'], say('hit'))}
      ${row(['H'], say('horn · siren in a patrol'))}${row(['Enter'], say('talk to an agent · <kbd>L</kbd> whip'))}
      ${row(['C'], say('your character'))}${row(['M'], say('sound'))}${row(['N'], say('Wasteland / city'))}${row(['Esc'], say('leave'))}
    </div></div>
    <canvas class="hmini" width="240" height="240"></canvas>
    <div class="hreticle"><i></i><i></i><i></i><i></i><b></b><s></s></div>
    <div class="hfade"></div>`;
  document.body.appendChild(el);
  const $ = (s) => el.querySelector(s);
  el.querySelector('.hrealm').addEventListener('click', (e) => { e.stopPropagation(); onRealm(); });
  const again = (e, cls) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); };
  // only what changes is written: the page does not have to be measured again on every frame
  const last = new Map();
  const put = (key, v, fn) => { if (last.get(key) !== v) { last.set(key, v); fn(v); } };
  const wide = (sel, v) => put(sel, Math.round(Math.max(0, Math.min(1, v)) * 200), (x) => { $(sel).style.width = x / 2 + '%'; });
  const mini = $('.hmini').getContext('2d');
  let hintText = '', hitT = 0;

  // the keys: open the first times, afterwards with Tab
  let open = localStorage.getItem('rsc-play-keys') !== '0' && innerWidth >= 1300; // in a small window they would cover the notices
  const keys = (v) => { open = v; el.classList.toggle('keys', v); };
  keys(open);

  return {
    el, $, mini,
    get hintText() { return hintText; },
    keys(v = !open) { keys(v); localStorage.setItem('rsc-play-keys', v ? '1' : '0'); },
    foldKeys() { if (open) this.keys(false); },
    hint(html) { if (html === hintText) return; hintText = html; $('.hhint').innerHTML = html; $('.hhint').classList.toggle('on', !!html); },
    flash(color) { const f = $('.hflash'); f.style.background = color; again(f, 'on'); },
    banner(html) { $('.hbanner').innerHTML = html; $('.hbanner').classList.toggle('on', !!html); },
    score(n, top) { $('.pts').textContent = num(n); again($('.pts'), 'pump'); $('.best').textContent = say('Best {n}', { n: num(top) }); },
    combo(x, left) { put('combo', x > 1 && left > 0 ? `${x}` : '', (v) => { $('.combo').innerHTML = v ? `COMBO x${v}<i></i>` : ''; }); if (x > 1 && left > 0) $('.combo i').style.width = left * 100 + '%'; },
    stars(n, searching) {
      put('stars', n, (v) => { el.querySelectorAll('.hstars > i').forEach((i, k) => i.classList.toggle('on', k < v)); $('.hstars').classList.toggle('any', v > 0); if (v) again($('.hstars'), 'pump'); });
      put('search', !!searching, (v) => $('.hstars').classList.toggle('search', v));
    },
    life(hp, armour, car) { // each one 0-1; car null on foot
      wide('.hhp b', hp); wide('.harm b', armour); wide('.hcar b', car ?? 0);
      put('low', hp < 0.3, (v) => el.classList.toggle('low', v));
      put('vest', armour > 0.005, (v) => $('.harm').classList.toggle('on', v));
      put('incar', car != null, (v) => { $('.hcar').classList.toggle('on', v); el.classList.toggle('driving', v); });
    },
    weapon(a, stock, loading) {
      put('arm', a.id, (id) => { el.querySelectorAll('.harms > span').forEach((s) => s.classList.toggle('on', s.dataset.arm === id)); again($('.harms'), 'pump'); $('.hname').textContent = a.name; });
      put('mag', stock ? stock.mag : '', (v) => { $('.hammo b').textContent = v; $('.hammo').classList.toggle('on', stock != null); $('.hammo').classList.toggle('out', stock != null && v / a.mag < 0.25); });
      put('rest', stock ? (Number.isFinite(stock.reserve) ? stock.reserve : '∞') : '', (v) => { $('.hammo small').textContent = v === '' ? '' : `/ ${v}`; });
      put('loading', loading > 0, (v) => $('.hammo').classList.toggle('loading', v));
      if (loading > 0) $('.hload u').style.width = loading * 100 + '%';
    },
    guns(cannon, siren) { wide('.hcannon u', cannon); put('siren', !!siren, (v) => $('.hsiren').classList.toggle('on', v)); },
    speed(kmh, k, nitro, boost) {
      put('kmh', kmh, (v) => { $('.hspeed b').textContent = v ?? 0; $('.hspeed').classList.toggle('on', v != null); });
      if (kmh == null) return;
      wide('.hspeed > i u', k); wide('.hnitro u', nitro); put('boost', !!boost, (v) => $('.hnitro').classList.toggle('on', v));
    },
    mounted(kind) { el.classList.toggle('ondragon', kind === 'dragon'); }, // what your two buttons do
    height(m) { put('height', m, (v) => { $('.halt').classList.toggle('on', v != null); if (v != null) $('.halt b').textContent = v; }); },
    // --- the court and the café: what you can do changes, so the keys are always in sight ---
    court(on) { el.classList.toggle('court', on); if (!on) { this.meter(null); this.actions([]); } },
    seated(on) { el.classList.toggle('seated', on); if (!on) this.actions([]); },
    actions(list) { put('acts', list.map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`).join(''), (v) => { $('.hacts').innerHTML = v; }); },
    match({ us, them, a, b, note }) {
      put('us', us, (v) => { $('.hus').innerHTML = v; }); put('them', them, (v) => { $('.hthem').innerHTML = v; });
      put('ma', a, (v) => { $('.ha').textContent = v; again($('.ha'), 'pump'); });
      put('mb', b, (v) => { $('.hb').textContent = v ?? ''; $('.hmatch').classList.toggle('solo', v == null); again($('.hb'), 'pump'); });
      put('mnote', note, (v) => { $('.hmatch small').textContent = v; });
    },
    meter(m) { // m: { x, y, k: how full, from, to: the good part }, or null
      put('meter', !!m, (v) => $('.hmeter').classList.toggle('on', v));
      if (!m) return;
      const h = $('.hmeter');
      h.style.transform = `translate(${m.x}px, ${m.y}px) translate(-50%, -100%)`;
      $('.hmeter u').style.width = Math.min(1, m.k) * 100 + '%';
      $('.hmeter s').style.left = m.from * 100 + '%'; $('.hmeter s').style.width = (m.to - m.from) * 100 + '%';
      put('good', m.k >= m.from && m.k <= m.to, (v) => h.classList.toggle('good', v));
    },
    // where the crosshair is and how open: the shots fall inside
    aim(x, y, gap) { const h = $('.hreticle'); h.style.transform = `translate(${x}px, ${y}px)`; put('gap', Math.round(gap * 2) / 2, (v) => h.style.setProperty('--gap', v + 'px')); },
    onTarget(v) { put('target', !!v, (on) => $('.hreticle').classList.toggle('foe', on)); },
    hit(kill) { const h = $('.hreticle s'); h.className = ''; void h.offsetWidth; h.className = kill ? 'kill' : 'hit'; hitT = 0.25; },
    // from which side it came: an arc that points there
    hurt(angle, k) { const box = $('.hdamage'); again(box, 'on'); if (angle == null) return; const a = document.createElement('i'); a.style.transform = `rotate(${angle}rad)`; a.style.setProperty('--k', String(Math.min(1, 0.45 + k / 30))); box.appendChild(a); setTimeout(() => a.remove(), 900); while (box.children.length > 5) box.firstChild.remove(); },
    dead(v) { el.classList.toggle('isdead', v); },
    tick(dt) { if (hitT > 0 && (hitT -= dt) <= 0) $('.hreticle s').className = ''; },
    remove() { el.remove(); },
  };
}
