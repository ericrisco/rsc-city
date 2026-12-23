// The page works without this: here are the copy buttons, the tour in place, and the movement.
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];

for (const b of $$('[data-copy]')) {
  const label = b.textContent;
  b.addEventListener('click', async () => {
    const from = document.getElementById(b.dataset.copy);
    try { await navigator.clipboard.writeText(from.textContent.trim()); b.textContent = b.dataset.done; }
    catch { getSelection().selectAllChildren(from); from.scrollIntoView({ block: 'center' }); return; } // no permission: at least it is selected
    clearTimeout(b.timer); b.timer = setTimeout(() => { b.textContent = label; }, 2600);
  });
}

// the tour: the demo of the city itself, loaded only when somebody opens the doors
const stage = $('#stage'), open = $('#open'), full = $('#full'), poster = $('#poster');
let frame = null;
open.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  frame = document.createElement('iframe');
  frame.title = $('#tour h2').textContent; frame.src = open.href; frame.allow = 'fullscreen';
  stage.append(frame); open.hidden = true; frame.focus();
});
$('#switch').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const style = b.dataset.style;
  for (const x of $$('#switch button')) x.setAttribute('aria-pressed', x === b);
  $('#tour').dataset.style = style;
  poster.src = poster.src.replace(/tour-\w+/, `tour-${style}`);
  for (const a of [open, full]) a.href = a.href.replace(/style=\w+/, `style=${style}`);
  if (frame) frame.src = open.href;
});

// the notes point at their part of the panel
const box = $('#markbox'), notes = $$('.notes li');
const point = (li) => { box.style.top = li.style.getPropertyValue('--y') + '%'; box.style.height = li.style.getPropertyValue('--h') + '%'; notes.forEach((n) => n.classList.toggle('on', n === li)); };
for (const li of notes) for (const ev of ['mouseenter', 'focus', 'click']) li.addEventListener(ev, () => point(li));
point(notes[1]);

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const groups = ['.tour-top > *', '.stage', '.switch button', '.mi-left > *', '.slip', '.ag-left > *', '.agents li', '.desk h2', '.plate', '.notes li', '.rooms h2', '.rooms li', '.faq h2', '.q h3', '.q p', '.ft-top > *', '.big', 'footer .btn', '.ft-end > *'];
if (!still && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); } }, { rootMargin: '0px 0px -8% 0px' });
  for (const g of groups) $$(g).forEach((el, i) => { el.classList.add('in'); el.style.setProperty('--i', i % 6); el.addEventListener('transitionend', (e) => { if (e.target === el && e.propertyName === 'transform' && el.classList.contains('seen')) { el.classList.remove('in', 'seen'); } }); io.observe(el); });
}
for (const v of $$('video')) if (!still) new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }).observe(v);
