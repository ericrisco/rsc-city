// What the screen says while you play basketball: choosing the game, the two scoreboards, your legs, the reading of each
// shot, the shouts and the numbers at the end. What happens on the court is in hoops.js.
import { icon } from '../icons.js';
import { say } from '../i18n.js';
import { clockText } from '../hq/modes.js';

const BALL = '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2v20M2 12h20M5 5c4 4 4 10 0 14M19 5c-4 4-4 10 0 14"/></svg>';
export const ORDER = ['arcade', 'pro'];
const info = {
  arcade: { icon: 'flame', name: say('Arcade'), line: say('Dunks from the clouds. Three in a row and you catch fire.'), list: [say('Take off from far away, with turbo'), say('Shoves are allowed'), say('First to 21')] },
  pro: { icon: 'basketball', name: say('Pro'), line: say('A real match: legs, clock and timing.'), list: [say('Crossover, spin and step back'), say('24 seconds to shoot'), say('Four quarters of one minute')] },
};
const TIMING = { perfect: say('Perfect'), 'bit-early': say('A bit early'), 'bit-late': say('A bit late'), early: say('Too early'), late: say('Too late') };
const MOVE = { hesitation: say('Hesitation'), crossover: say('Crossover'), spin: say('Spin'), stepback: say('Step back') };
export const moveName = (kind) => MOVE[kind];

export function createCourtside(hud, { onPick }) {
  const el = document.createElement('div');
  el.className = 'cs';
  el.innerHTML = `
    <div class="cs-lines"></div><div class="cs-white"></div>
    <div class="cs-pick" role="dialog" aria-label="${say('Choose the game')}"><h2>${say('How do you want to play?')}</h2><div>${ORDER.map((id, i) => `
      <button data-game="${id}"><span class="cs-ico">${info[id].icon === 'basketball' ? BALL : icon(info[id].icon, { size: 40 })}</span><b>${info[id].name}</b><p>${info[id].line}</p><ul>${info[id].list.map((t) => `<li>${t}</li>`).join('')}</ul><em></em><kbd>${i + 1}</kbd></button>`).join('')}</div>
      <small><kbd>←</kbd><kbd>→</kbd> ${say('choose')} · <kbd>Enter</kbd> ${say('play')} · <kbd>F</kbd> ${say('leave')}</small></div>
    <div class="cs-jam"><div class="cs-side us"><span></span><i><u></u></i></div><p><b class="a">0</b><small></small><b class="b">0</b></p><div class="cs-side them"><span></span><i><u></u></i></div></div>
    <div class="cs-bug"><span class="cs-team us"></span><b class="a">0</b><span class="cs-team them"></span><b class="b">0</b><span class="cs-q"></span><span class="cs-clock"></span><span class="cs-shot"></span></div>
    <div class="cs-legs"><i><u></u></i><span></span></div>
    <div class="cs-wait"></div>
    <div class="cs-read"></div>
    <div class="cs-shout"></div>
    <div class="cs-box"></div>`;
  hud.el.appendChild(el);
  const $ = (s) => el.querySelector(s), last = new Map();
  const put = (key, v, fn) => { if (last.get(key) !== v) { last.set(key, v); fn(v); } };
  const again = (e, cls) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); };
  let chosen = 0, readT = 0, shoutT = 0;
  const cards = [...el.querySelectorAll('[data-game]')];
  const mark = (i) => { chosen = (i + ORDER.length) % ORDER.length; cards.forEach((c, k) => c.classList.toggle('on', k === chosen)); };
  cards.forEach((c, i) => { c.addEventListener('click', (e) => { e.stopPropagation(); onPick(ORDER[i]); }); c.addEventListener('pointerenter', () => mark(i)); });

  return {
    el,
    // the choice: `records` says how you have done in each game
    choose(on, { first = 'arcade', records = {} } = {}) {
      el.classList.toggle('picking', on);
      if (!on) return;
      mark(ORDER.indexOf(first));
      cards.forEach((c, i) => { const r = records[ORDER[i]]; c.querySelector('em').textContent = r && r.won + r.lost ? say('Won {a} · Lost {b}', { a: r.won, b: r.lost }) : ''; });
    },
    key(code) {
      if (code === 'Digit1' || code === 'Numpad1') onPick(ORDER[0]);
      else if (code === 'Digit2' || code === 'Numpad2') onPick(ORDER[1]);
      else if (code === 'ArrowLeft' || code === 'KeyA') mark(chosen - 1);
      else if (code === 'ArrowRight' || code === 'KeyD') mark(chosen + 1);
      else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') onPick(ORDER[chosen]);
    },
    mode(id) { el.dataset.mode = id || ''; if (id) return; this.box(null); this.soaring(false); put('wait', '', () => $('.cs-wait').classList.remove('on')); readT = shoutT = 0; for (const s of ['.cs-read', '.cs-shout']) $(s).classList.remove('on'); },
    // names already safe to write; energy 0-1; fire: whether somebody of that team is burning
    score({ us, them, a, b, note, wait, energy, winded, fire, foeFire, foeEnergy, clock }) {
      const jam = el.dataset.mode === 'arcade', box = jam ? $('.cs-jam') : $('.cs-bug');
      const key = el.dataset.mode;
      put('wait', wait, (v) => { $('.cs-wait').textContent = v; $('.cs-wait').classList.toggle('on', !!v); });
      put(key + 'us', us, (v) => { box.querySelector('.us' + (jam ? ' span' : '')).innerHTML = v; });
      put(key + 'them', them, (v) => { box.querySelector('.them' + (jam ? ' span' : '')).innerHTML = v; });
      put(key + 'a', a, (v) => { const n = box.querySelector('.a'); n.textContent = v; again(n, 'pump'); });
      put(key + 'b', b, (v) => { const n = box.querySelector('.b'); n.textContent = v; again(n, 'pump'); });
      if (jam) {
        put('note', note, (v) => { $('.cs-jam small').textContent = v; });
        put('e', Math.round(energy * 100), (v) => { $('.cs-jam .us u').style.width = v + '%'; });
        put('fe', Math.round(foeEnergy * 100), (v) => { $('.cs-jam .them u').style.width = v + '%'; });
        put('fire', !!fire, (v) => $('.cs-jam .us').classList.toggle('fire', v)); put('ffire', !!foeFire, (v) => $('.cs-jam .them').classList.toggle('fire', v));
        put('wind', !!winded, (v) => $('.cs-jam .us').classList.toggle('winded', v));
      } else if (clock) {
        put('q', clock.extra ? 'x' : clock.quarter, (v) => { $('.cs-q').textContent = v === 'x' ? say('Extra') : say('Q{n}', { n: v }); });
        put('clock', clockText(clock.left), (v) => { $('.cs-clock').textContent = v; });
        put('low', clock.left < 10, (v) => $('.cs-clock').classList.toggle('low', v));
        put('shot', Math.ceil(clock.shot), (v) => { $('.cs-shot').textContent = v; $('.cs-shot').classList.toggle('low', v <= 5); });
      }
    },
    // under your feet: your name and how much is left in your legs
    legs(p) {
      put('legs', !!p, (v) => $('.cs-legs').classList.toggle('on', v));
      if (!p) return;
      $('.cs-legs').style.transform = `translate(${p.x}px, ${p.y}px) translateX(-50%)`;
      put('legsw', Math.round(p.energy * 100), (v) => { $('.cs-legs u').style.width = v + '%'; });
      put('legsl', p.energy < 0.25, (v) => $('.cs-legs').classList.toggle('low', v));
      put('legsn', p.name, (v) => { $('.cs-legs span').textContent = v; });
    },
    read(r) {
      const good = r.timing === 'perfect', guard = r.open ? 'good' : r.cover > 50 ? 'bad' : 'fair';
      $('.cs-read').innerHTML = `<span class="${good ? 'good' : r.timing.startsWith('bit') ? 'fair' : 'bad'}"><small>${say('Release')}</small><b>${TIMING[r.timing]}</b></span><span class="${guard}"><small>${say('Defence')}</small><b>${r.open ? say('Wide open') : say('{n} % covered', { n: r.cover })}</b></span><span><small>${say('Distance')}</small><b>${r.metres} m</b></span>`;
      again($('.cs-read'), 'on'); readT = 2.6;
    },
    shout(text, cls = '') { const s = $('.cs-shout'); s.textContent = text; s.className = `cs-shout ${cls}`; again(s, 'on'); shoutT = 1.5; },
    flash() { again($('.cs-white'), 'on'); },
    soaring(on) { put('soar', !!on, (v) => el.classList.toggle('soaring', v)); },
    // the numbers of the match: { won, score, players: [{ name, mine, you, stat }] }
    box(m) {
      const b = $('.cs-box'); b.classList.toggle('on', !!m);
      if (!m) return;
      const top = [...m.players].sort((x, y) => worth(y.stat) - worth(x.stat))[0];
      b.innerHTML = `<h2 class="${m.won ? 'won' : 'lost'}">${m.won ? say('YOU WIN') : say('YOU LOSE')} <span>${m.score}</span></h2><p>${say('Player of the match: {name}', { name: `<b>${top.name}</b>` })}</p>
        <table><thead><tr><th></th><th>${say('Points')}</th><th>${say('Rebounds')}</th><th>${say('Assists')}</th><th>${say('Steals')}</th><th>${say('Blocks')}</th><th>${say('Dunks')}</th></tr></thead><tbody>${m.players.map((p) => `<tr class="${p.mine ? 'us' : 'them'}${p.you ? ' you' : ''}"><th>${p.name}</th>${['pts', 'reb', 'ast', 'stl', 'blk', 'dunk'].map((k) => `<td>${p.stat[k]}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    },
    tick(dt) {
      if (readT > 0 && (readT -= dt) <= 0) $('.cs-read').classList.remove('on');
      if (shoutT > 0 && (shoutT -= dt) <= 0) $('.cs-shout').classList.remove('on');
    },
    remove() { el.remove(); },
  };
}
export const worth = (s) => s.pts + s.reb * 1.2 + s.ast * 1.5 + s.stl * 2 + s.blk * 2;
