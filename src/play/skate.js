// You on the skatepark in front of the HQ: what your keys do, the camera, the two-minute run with its goals and what the
// screen says. How the board moves is in skate/ride.js; what you see, in skate/draw.js.
import * as THREE from 'three';
import { createRide, FULL } from '../skate/ride.js';
import { createSkater, letterMesh, discMesh } from '../skate/draw.js';
import { createRiff } from './riff.js';
import { icon } from '../icons.js';
import { say, num } from '../i18n.js';

const KEY = 'rsc-skate', RUN = 120;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// the names skaters use are the same in every language
const NAMES = {
  kickflip: 'Kickflip', heelflip: 'Heelflip', shove: 'Pop shove-it', impossible: 'Impossible', varialKick: 'Varial kickflip', varialHeel: 'Varial heelflip', tre: '360 flip', hardflip: 'Hardflip',
  indy: 'Indy', melon: 'Melon', nosegrab: 'Nosegrab', tailgrab: 'Tailgrab', japan: 'Japan air', method: 'Method', stalefish: 'Stalefish', benihana: 'Benihana',
  fifty: '50-50', nose: 'Nosegrind', fiveO: '5-0', board: 'Boardslide', lip: 'Lipslide', smith: 'Smith', feeble: 'Feeble', tail: 'Tailslide',
  manual: 'Manual', noseManual: 'Nose manual', ollie: 'Ollie', revert: 'Revert', spin: '',
  nine: say('The 900'), push: say('Force push'), merge: say('Merge conflict'), christ: say('Zero gravity'),
  box: say('Over the box'), stairs: say('Down the stairs'), spine: say('From side to side'), bowl: say('Into the bowl'), out: say('Out of the bowl'),
};
export const nameOf = (x) => `${x.spin ? `${x.spin}${NAMES[x.id] ? ' ' : ''}` : ''}${NAMES[x.id] ?? x.id}`;
export const GOALS = [
  { id: 'high', pts: 10_000 }, { id: 'pro', pts: 40_000 }, { id: 'sick', pts: 120_000 }, { id: 'combo', pts: 15_000 },
  { id: 'letters' }, { id: 'disc' }, { id: 'gaps' },
];
const goalText = (g) => ({ high: () => say('High score: {n}', { n: num(g.pts) }), pro: () => say('Pro score: {n}', { n: num(g.pts) }), sick: () => say('Sick score: {n}', { n: num(g.pts) }), combo: () => say('A combo of {n}', { n: num(g.pts) }), letters: () => say('Collect the letters S-K-A-T-E'), disc: () => say('Reach the golden disc'), gaps: () => say('The five gaps') })[g.id]();

export function readSaved(text) {
  let v = null;
  try { v = JSON.parse(text); } catch { /* the first time there is nothing */ }
  const n = (x) => (Number.isFinite(x) ? Math.max(0, Math.floor(x)) : 0), list = (x, ok) => (Array.isArray(x) ? [...new Set(x)].filter((y) => ok.includes(y)) : []);
  return { best: n(v?.best), combo: n(v?.combo), goals: list(v?.goals, GOALS.map((g) => g.id)), gaps: list(v?.gaps, ['box', 'stairs', 'spine', 'bowl', 'out']) };
}

export function createSkate({ scene, cam, hud, sound, effects, onShake, getPerson, getHQ }) {
  let spot = null, ride = null, body = null, person = null, going = false, saved = readSaved(localStorage.getItem(KEY));
  let run = null; // { left, got: letters, over }
  let riff = null, music = localStorage.getItem('rsc-riff') !== '0';
  const things = []; // letters and disc in the air
  const held = new Set();
  let lastW = -9, lastS = -9, clock = 0, sparkT = 0, showT = 0, shown = null;
  const save = () => localStorage.setItem(KEY, JSON.stringify(saved));
  const pos = new THREE.Vector3(), eye = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3(), to = new THREE.Vector3(0, 0, -1), aim = new THREE.Vector3();
  const at = (y = 0) => pos.set(spot.x + ride.p.x, spot.y + ride.p.y + y, spot.z + ride.p.z);

  // ---------- the screen ----------
  const el = document.createElement('div');
  el.className = 'hskate';
  el.innerHTML = `<div class="sktop"><div class="skscore"><small>${say('POINTS')}</small><b>0</b><em></em></div><div class="sktime"></div>
      <div class="skspecial"><u></u><span>${say('SPECIAL')}</span></div><div class="skword">${[...'SKATE'].map((c) => `<i>${c}</i>`).join('')}</div></div>
    <div class="skside"><ul class="skgoals"></ul><ul class="skhelp">${[[['W', 'S'], say('one after the other: manual, and the combo goes on')], [['⇧'], say('on landing: revert · at the lip: over to the other side')], [['J', 'K'], say('at once, with the bar full: special')], [['B'], say('music')]].map(([k, t]) => `<li>${k.map((x) => `<kbd>${x}</kbd>`).join('')} ${t}</li>`).join('')}</ul></div><div class="skbal"><i></i><u></u></div>
    <div class="skcombo"><p></p><b></b></div>`;
  const $ = (s) => el.querySelector(s);
  const last = new Map(), put = (k, v, fn) => { if (last.get(k) !== v) { last.set(k, v); fn(v); } };
  const again = (e, cls) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); };
  const goals = () => { $('.skgoals').innerHTML = GOALS.map((g) => `<li class="${saved.goals.includes(g.id) ? 'on' : ''}">${icon(saved.goals.includes(g.id) ? 'check' : 'box', { size: 16 })} ${esc(goalText(g))}${g.id === 'gaps' && !saved.goals.includes('gaps') ? ` · ${saved.gaps.length}/5` : ''}</li>`).join(''); };
  function reach(id) {
    if (saved.goals.includes(id)) return;
    saved.goals.push(id); save(); goals();
    sound.cheer(1); effects.burst(at(1), 40);
    hud.banner(`<b>${say('GOAL!')}</b><small>${esc(goalText(GOALS.find((g) => g.id === id)))}</small>`); showT = clock + 3;
  }

  // ---------- what happens on the board ----------
  function on(what, d) {
    if (!ride) return;
    const p = at().clone();
    if (what === 'pop') { sound.noise(0.05, 0.5, 2600, { to: 700, type: 'lowpass' }); sound.blip(240, 90, 0.06, 'triangle', 0.35); }
    if (what === 'land') { sound.thud(Math.min(0.6, 0.14 + d.hit * 0.035)); sound.noise(0.09, 0.22, 1500, { to: 500 }); if (d.hit > 7) onShake(Math.min(0.35, d.hit * 0.02)); for (let i = 0; i < 2; i++) effects.impact(p, 'dust'); }
    if (what === 'bump' && d.speed > 3) sound.thud(0.25);
    if (what === 'flip') sound.whoosh();
    if (what === 'special') { sound.whoosh(); sound.blip(300, 1300, 0.5, 'sawtooth', 0.12); effects.sparks(p, 1, 26); }
    if (what === 'grab') sound.noise(0.07, 0.16, 1400);
    if (what === 'grind') { sound.blip(820, 760, 0.12, 'square', 0.09); sound.noise(0.1, 0.4, 3600, { q: 3 }); }
    if (what === 'revert') sound.noise(0.2, 0.3, 1500, { to: 700, q: 3 });
    if (what === 'hot') { sound.perfect(); sound.cheer(0.5); }
    if (what === 'bail') { sound.thud(0.7); sound.noise(0.4, 0.4, 900, { to: 200, type: 'lowpass' }); onShake(0.45); riff?.hush(true); shown = { text: say('BAIL!'), bad: true, until: clock + 1.5 }; }
    if (what === 'up') riff?.hush(false);
    if (what === 'trick' && d.gap) { sound.pickup(); effects.text(at(1.2).clone(), esc(nameOf(d)), 'loot'); if (!saved.gaps.includes(d.id)) { saved.gaps.push(d.id); save(); goals(); if (saved.gaps.length === 5) reach('gaps'); } }
    if (what === 'bank') {
      shown = { text: d.items.map(nameOf).join(' + '), pts: d.pts, until: clock + 1.8 };
      if (d.pts > saved.combo) { saved.combo = d.pts; save(); }
      if (d.pts >= GOALS.find((g) => g.id === 'combo').pts) reach('combo');
      if (d.pts >= 3000) { sound.cheer(Math.min(1, d.pts / 20_000)); sound.perfect(); effects.burst(p, 24); }
      if (run) for (const g of GOALS) if (g.pts && g.id !== 'combo' && ride.score.total >= g.pts) reach(g.id);
    }
  }

  // ---------- the run ----------
  const keep = () => { const top = ride.score.total > saved.best; if (top) { saved.best = ride.score.total; save(); } return top; };
  function startRun() {
    if (run) keep(); // starting again does not throw away a record
    ride.score.reset(); shown = null;
    run = { left: RUN, got: new Set(), closing: false };
    for (const x of things) x.mesh.visible = x.id !== 'disc' || !saved.goals.includes('disc');
    ride.place(spot.park.start.x, spot.park.start.z, spot.park.start.yaw); going = true; to.set(Math.sin(spot.park.start.yaw), 0, Math.cos(spot.park.start.yaw)); snap();
    sound.whistle(); riff?.stop(); if (music) riff.start();
    hud.banner(`<b>${say('2 MINUTES')}</b><small>${say('Link tricks: they multiply. If you fall, you lose them')}</small>`); showT = clock + 2.6;
    word();
  }
  function endRun() {
    const pts = ride.score.total, top = keep();
    run = null; riff.stop(); sound.whistle(); if (top && pts) sound.cheer(1);
    for (const x of things) x.mesh.visible = false;
    hud.banner(`<b>${num(pts)}</b><small>${top && pts ? say('NEW RECORD') : say('Your record: {n}', { n: num(saved.best) })} · ${say('Best combo {n}', { n: num(ride.score.best) })} · ${say('<kbd>R</kbd> another run')}</small>`); showT = clock + 9;
  }
  const word = () => el.querySelectorAll('.skword i').forEach((i, k) => i.classList.toggle('on', !!run?.got.has('SKATE'[k])));
  function collect(dt) {
    for (const x of things) {
      if (!x.mesh.visible) continue;
      if (x.id === 'disc') x.mesh.rotation.y += dt * 2.4; else x.mesh.rotation.y = Math.atan2(cam.position.x - x.mesh.position.x, cam.position.z - x.mesh.position.z) + Math.sin(clock * 2 + x.k) * 0.35;
      x.mesh.position.y = x.y + Math.sin(clock * 2.4 + x.k) * 0.12;
      const p = ride.p;
      if (Math.hypot(p.x - x.p.x, p.y + 0.9 - x.p.y, p.z - x.p.z) > 1.55) continue;
      x.mesh.visible = false; sound.pickup(); effects.sparks(x.mesh.position, 0, 20);
      if (x.id === 'disc') { reach('disc'); continue; }
      run?.got.add(x.id); word();
      if (run?.got.size === 5) reach('letters');
    }
  }

  // ---------- in and out ----------
  function enter(s, from) {
    spot = s; person = getPerson();
    ride = createRide(s.park, { on, power: FULL });
    body = createSkater(person, { floor: s.y, ox: s.x, oz: s.z, look: 0 });
    scene.add(body.board);
    const x = Math.max(-20, Math.min(20, from.x - s.x)), z = Math.max(-13, Math.min(13, from.z - s.z)), g = s.park.ground(x, z);
    if (g.lip || g.gx || g.gz) ride.place(s.park.start.x, s.park.start.z, s.park.start.yaw); else ride.place(x, z, Math.atan2(-x || -1, -z));
    to.set(ride.f.x, 0, ride.f.z); going = false; clock = 0; held.clear(); run = null; shown = null; last.clear(); lastW = lastS = -9;
    riff ||= createRiff(sound);
    const colors = ['#ff3d5a', '#ffb627', '#19d3c5', '#2f9bff', '#c9a7ff'];
    [...s.park.letters, s.park.disc].forEach((p, k) => { const mesh = p.id === 'disc' ? discMesh() : letterMesh(p.id, colors[k]), y = s.y + p.y; mesh.position.set(s.x + p.x, y, s.z + p.z); mesh.visible = false; scene.add(mesh); things.push({ id: p.id, p, mesh, y, k }); });
    hud.el.append(el); hud.el.classList.add('skating'); document.body.classList.add('balling');
    goals(); word(); snap();
    hud.actions([['W', say('go')], [say('Space'), say('hold and let go: ollie')], ['J', say('flip')], ['K', say('grab')], ['L', say('grind')], ['R', say('2-minute run')], ['F', say('leave')]]);
    return true;
  }
  function leave() {
    if (!ride) return;
    if (run) keep();
    riff?.stop(); sound.roll(0); sound.scrape(0);
    body.off(); person.setPose('stand');
    for (const x of things) { scene.remove(x.mesh); x.mesh.traverse((o) => { o.geometry?.dispose(); if (o.material?.map) o.material.map.dispose(); }); }
    things.length = 0;
    el.remove(); hud.el.classList.remove('skating'); document.body.classList.remove('balling'); hud.actions([]); hud.banner('');
    ride = null; body = null; spot = null; run = null;
  }

  // ---------- your keys ----------
  const has = (...c) => c.some((x) => held.has(x));
  const arrows = () => (has('KeyW', 'ArrowUp') ? 'U' : has('KeyS', 'ArrowDown') ? 'D' : '') + (has('KeyA', 'ArrowLeft') ? 'L' : has('KeyD', 'ArrowRight') ? 'R' : '');
  function key(code) {
    held.add(code);
    if (code === 'KeyR') { startRun(); return; }
    if (code === 'KeyB') { music = !music; localStorage.setItem('rsc-riff', music ? '1' : '0'); if (!music) riff.stop(); else if (run) riff.start(); return; }
    if (code === 'KeyW' || code === 'ArrowUp') { going = true; lastW = clock; if (clock - lastS < 0.32) { ride.wantManual(-1); lastS = -9; } }
    if (code === 'KeyS' || code === 'ArrowDown') { lastS = clock; if (clock - lastW < 0.32) { ride.wantManual(1); lastW = -9; } }
    if (code === 'KeyJ') { if (has('KeyK')) ride.special(arrows()) || ride.flip(arrows()); else ride.flip(arrows()); }
    if (code === 'KeyK') { if (has('KeyJ')) ride.special(arrows()) || ride.hold(arrows()); else ride.hold(arrows()); }
    if (code === 'ShiftLeft' || code === 'ShiftRight') ride.revert();
  }
  const input = () => {
    const back = has('KeyS', 'ArrowDown'), fwd = has('KeyW', 'ArrowUp');
    return { turn: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0), push: going && !back, brake: back && !ride.manual && !ride.score.open, jump: has('Space'), grab: has('KeyK'), grind: has('KeyL'), over: has('ShiftLeft', 'ShiftRight'), dir: arrows(), lean: (fwd ? 1 : 0) - (back ? 1 : 0) };
  };

  // ---------- each frame ----------
  function update(dt, t) {
    clock += dt; riff.pause(false);
    const c = input();
    if (c.brake && ride.speed < 0.3) going = false;
    ride.step(dt, c);
    ride.pushing = c.push && ride.speed < FULL.push - 0.5 && !c.jump;
    body.update(ride, dt, t);
    collect(dt);
    const ground = ride.mode === 'ground', g = ride.grind;
    sound.roll(ground ? Math.min(1, ride.speed / 12) : 0, ride.tag === 'stairs'); sound.scrape(g ? 1 : 0);
    if (g && (sparkT -= dt) <= 0) { sparkT = 0.045; effects.impact(at(0.1), 'metal'); }
    if (run) {
      run.left = Math.max(0, run.left - dt);
      if (run.left <= 0 && !run.closing) { run.closing = true; sound.horn(); }
      if (run.closing && (ride.mode === 'bail' || (ground && !ride.score.open))) endRun();
    }
    camera(dt); screen();
  }
  function snap() { to.normalize(); camera(1, true); }
  function camera(dt, now = false) {
    const f = ride.f, v = ride.v, flat = Math.hypot(v.x, v.z);
    // behind you; flying over a ramp, from the inside, looking at the wall
    if (ride.vert) { const q = ride.vert.lip.of(ride.p.x, ride.p.z); aim.set(q.ox, 0, q.oz); } else if (flat > 1.6) aim.set(v.x / flat, 0, v.z / flat); else aim.set(f.x, 0, f.z);
    if (aim.lengthSq() > 0.05) {
      aim.normalize();
      const a = Math.atan2(to.x, to.z), b = Math.atan2(aim.x, aim.z), d = Math.atan2(Math.sin(b - a), Math.cos(b - a)), n = a + (now ? d : d * (1 - Math.exp(-dt * (Math.abs(d) > 1.9 ? 2.6 : 4.2))));
      to.set(Math.sin(n), 0, Math.cos(n));
    }
    const p = at(), up = ride.p.y - spot.park.height(ride.p.x - to.x * 4, ride.p.z - to.z * 4), far = 5.1 + Math.min(1.6, ride.speed * 0.09) + (ride.vert ? 0.3 : 0);
    want.set(p.x - to.x * far, p.y + 2.35 - Math.min(1.5, Math.max(0, up) * 0.26), p.z - to.z * far);
    // neither inside the building nor under a ramp
    const hq = getHQ(); for (let i = 0; i < 6 && hq?.inside(want.x, want.z - 1); i++) want.lerp(p, 0.16).setY(want.y + 0.35);
    const h = spot.height(want.x, want.z); if (h != null) want.y = Math.max(want.y, h + 0.7);
    if (now) eye.copy(want); else eye.lerp(want, 1 - Math.exp(-dt * 9));
    cam.position.copy(eye);
    look.set(p.x + v.x * 0.1, p.y + 0.95 + Math.max(-0.6, v.y * 0.05), p.z + v.z * 0.1);
    cam.lookAt(look);
    const fov = 60 + Math.min(24, ride.speed * 1.25);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix(); }
  }
  function screen() {
    const s = ride.score;
    put('pts', s.total, (v) => { $('.skscore b').textContent = num(v); again($('.skscore b'), 'pump'); });
    put('best', saved.best, (v) => { $('.skscore em').textContent = v ? say('Your record: {n}', { n: num(v) }) : ''; });
    put('time', run ? Math.ceil(run.left) : -1, (v) => { const e = $('.sktime'); e.innerHTML = v < 0 ? say('<kbd>R</kbd> 2-minute run') : `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; e.classList.toggle('free', v < 0); e.classList.toggle('few', v >= 0 && v <= 10); if (v > 0 && v <= 5) sound.blip(880, 880, 0.07, 'square', 0.08); });
    put('sp', Math.round(s.meter * 100), (v) => { $('.skspecial u').style.width = v + '%'; }); put('hot', s.hot, (v) => $('.skspecial').classList.toggle('hot', v));
    if (s.open) {
      const list = s.items.slice(-7).map((x) => esc(nameOf(x))).join(' <i>+</i> ');
      put('line', (s.items.length > 7 ? '… ' : '') + list, (v) => { $('.skcombo p').innerHTML = v; again($('.skcombo'), 'pump'); }); put('sum', `${num(s.base)} <i>×</i> ${s.times}`, (v) => { $('.skcombo b').innerHTML = v; }); put('how', 'live', (v) => { $('.skcombo').dataset.how = v; });
    } else if (shown && clock < shown.until) { put('line', esc(shown.bad ? '' : shown.text), (v) => { $('.skcombo p').innerHTML = v; }); put('sum', shown.bad ? esc(shown.text) : `+${num(shown.pts)}`, (v) => { $('.skcombo b').innerHTML = v; }); put('how', shown.bad ? 'bad' : 'good', (v) => { $('.skcombo').dataset.how = v; again($('.skcombo'), 'pump'); }); } else put('how', '', (v) => { $('.skcombo').dataset.how = v; });
    const b = ride.grind || ride.manual;
    put('bal', ride.grind ? 'grind' : ride.manual ? 'manual' : '', (v) => { $('.skbal').dataset.how = v; });
    if (b) { const p = at(2.6).project(cam); $('.skbal').style.transform = `translate(${(p.x * 0.5 + 0.5) * innerWidth}px, ${(-p.y * 0.5 + 0.5) * innerHeight}px)`; $('.skbal u').style.setProperty('--b', String(Math.max(-1, Math.min(1, b.bal)))); $('.skbal').classList.toggle('risk', Math.abs(b.bal) > 0.62); }
    if (showT && clock > showT) { showT = 0; hud.banner(''); }
  }

  return {
    enter, leave, update, key,
    quiet() { if (!ride) return; sound.roll(0); sound.scrape(0); riff.pause(true); }, // a window is open: the game waits
    up(code) { if (code) held.delete(code); else held.clear(); },
    get on() { return !!ride; }, get ride() { return ride; }, get run() { return run; }, get saved() { return saved; }, startRun,
    dispose() { leave(); riff?.stop(); },
  };
}
