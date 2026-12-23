// The page works without this: here are the copy buttons, the scene, the tour in place, and the movement.
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

for (const b of $$('[data-copy]')) {
  const label = b.textContent;
  b.addEventListener('click', async () => {
    const id = b.dataset.copy, from = id === 'command' && b.parentElement.querySelector('code') || document.getElementById(id);
    try { await navigator.clipboard.writeText(from.textContent.trim()); b.textContent = b.dataset.done; b.classList.add('did'); }
    catch { getSelection().selectAllChildren(from); from.scrollIntoView({ block: 'center' }); return; } // no permission: at least it is selected
    clearTimeout(b.timer); b.timer = setTimeout(() => { b.textContent = label; b.classList.remove('did'); }, 2600);
  });
}

// the scene: the same session in the terminal and in the building. It goes round alone until somebody touches it
const live = $('#live'), states = ['work', 'help', 'done'];
let inView = false, touched = still, timer = 0;
function show(n) {
  live.dataset.state = states[n];
  for (const p of live.querySelectorAll('[data-from]')) p.classList.toggle('on', p.dataset.from <= n);
  for (const b of $$('#steps button')) b.setAttribute('aria-pressed', b.dataset.go === states[n]);
  play();
}
function play() {
  for (const v of live.querySelectorAll('video')) {
    if (inView && !still && v.dataset.state === live.dataset.state) v.play().catch(() => {}); else v.pause();
  }
  clearTimeout(timer);
  if (inView && !touched) timer = setTimeout(() => show((states.indexOf(live.dataset.state) + 1) % 3), 5000);
}
$('#steps').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { touched = true; show(states.indexOf(b.dataset.go)); } });
show(0);
new IntersectionObserver(([e]) => { inView = e.isIntersecting; play(); }).observe(live);

// the tour: the demo of the city itself, loaded only when somebody opens the doors
const open = $('#open'), close = $('#close'), full = $('#full'), poster = $('#poster');
let frame = null;
open.addEventListener('click', (e) => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  frame = document.createElement('iframe');
  frame.title = $('#tour h2').textContent; frame.src = open.href; frame.allow = 'fullscreen';
  $('#stage').append(frame); open.hidden = true; close.hidden = false; frame.focus({ preventScroll: true });
  $('#window').scrollIntoView({ block: 'start' });
});
close.addEventListener('click', () => { frame.remove(); frame = null; close.hidden = true; open.hidden = false; open.focus({ preventScroll: true }); }); // it draws all the time: this stops it
$('#switch').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const style = b.dataset.style;
  for (const x of $$('#switch button')) x.setAttribute('aria-pressed', x === b);
  poster.src = poster.src.replace(/tour-\w+/, `tour-${style}`);
  for (const a of [open, full]) a.href = a.href.replace(/style=\w+/, `style=${style}`);
  if (!frame) return;
  frame.contentWindow.location.replace(open.href); // without a step in the browser history
  if (e.detail) frame.focus({ preventScroll: true }); // with the mouse, so that G works at once; with the keyboard the focus stays
});

// the notes point at their part of the panel
const box = $('#markbox'), notes = $$('.notes li');
const point = (li) => { box.style.top = li.style.getPropertyValue('--y') + '%'; box.style.height = li.style.getPropertyValue('--h') + '%'; notes.forEach((n) => n.classList.toggle('on', n === li)); };
for (const li of notes) for (const ev of ['mouseenter', 'focus', 'click']) li.addEventListener(ev, () => point(li));
point(notes[3]);

if (!still) {
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('seen'); io.unobserve(e.target); } });
  for (const g of ['.pad .eyebrow', '.pad h2 > span', '.lede', '.prompt', '.next li', '.next .win', '.facts div', '#window', '.game .win', '.keys li', '.panel', '.notes li', '.bento li', 'tbody tr', '.agents .win', 'details', '.final h2 > span', '.cmd', '.star-big']) {
    $$(g).forEach((el, i) => { el.classList.add('in'); el.style.setProperty('--i', i % 6); el.addEventListener('transitionend', (e) => { if (e.target === el && e.propertyName === 'transform' && el.classList.contains('seen')) el.classList.remove('in', 'seen'); }); io.observe(el); });
  }
  for (const v of $$('.bento video, .game video')) new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }).observe(v);
}

// behind the page: a city drawn with points. It turns and grows as you go down, and its windows go on and off
const cv = $('#field'), g = cv.getContext('2d'), bar = $('#bar'), line = $('#progress');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const N = 15, dots = [], cars = [];
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
  if (rnd() < 0.2) continue; // a square
  const x = i - N / 2, z = j - N / 2, h = 0.3 + rnd() ** 3 * 3.6, s = 0.62;
  for (let y = 0; y <= h; y += 0.24) for (const [a, b] of [[0, 0], [s, 0], [0, s], [s, s]]) dots.push([x + a, y, z + b, 0, 0]);
  for (let k = 0; k < h * 5; k++) { const side = rnd() < 0.5, u = rnd() * s; dots.push([x + (side ? u : s), rnd() * h, z + (side ? s : u), 1, rnd() * 6.3]); }
}
for (let i = 0; i < 46; i++) cars.push([Math.floor(rnd() * N) - N / 2 - 0.19, rnd() * N, rnd() < 0.5, 0.25 + rnd() * 0.5]);
let W = 0, H = 0, dpr = 1, last = -99, at = -1;
const size = () => { dpr = Math.min(devicePixelRatio || 1, 2); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; last = -99; };
const progress = () => scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
function draw(ms) {
  if (!still) requestAnimationFrame(draw);
  if (ms - last < 33) return; last = ms;
  const p = progress(), t = still ? 0 : ms / 1000;
  at = at < 0 ? p : at + (p - at) * 0.08;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const a = 0.6 + at * 2.2 + t * 0.012, c = Math.cos(a), s = Math.sin(a), k = Math.max(W, 900) / 12, grow = 0.45 + at * 0.9;
  const put = (x, y, z, r, color, alpha) => {
    const u = x * c - z * s, v = x * s + z * c, px = W / 2 + u * k, py = H * 0.62 + v * k * 0.46 - y * grow * k * 0.85;
    if (px < 0 || px > W || py < 0 || py > H) return;
    g.globalAlpha = alpha * Math.max(0, 1 - Math.hypot(u, v) / 9.5); g.fillStyle = color; g.fillRect(px, py, r, r);
  };
  for (const [x, y, z, lit, f] of dots) lit ? put(x, y, z, 3, '#48e08c', 0.16 + 0.5 * Math.max(0, Math.sin(t * 0.5 + f))) : put(x, y, z, 1.8, '#aeb8c8', 0.46);
  for (const [lane, from, way, v] of cars) { const q = ((from + t * v) % N) - N / 2; way ? put(lane, 0, q, 2.6, '#eafff3', 0.8) : put(q, 0, lane, 2.6, '#48e08c', 0.8); }
}
const onScroll = () => { bar.classList.toggle('solid', scrollY > 20); line.style.transform = `scaleX(${progress()})`; if (still) { at = -1; last = -99; draw(0); } };
addEventListener('resize', () => { size(); onScroll(); }); addEventListener('scroll', onScroll, { passive: true });
size(); onScroll(); if (!still) requestAnimationFrame(draw);
