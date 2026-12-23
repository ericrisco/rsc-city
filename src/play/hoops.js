// You on the court of the HQ: a match against the agents who are resting. The rules are in hq/game.js; here is what your
// hands do, the camera at the side of the court, what you hear and what the screen says.
import * as THREE from 'three';
import { PERFECT, THEM, WIN, YOU, window_ } from '../hq/game.js';
import { say } from '../i18n.js';

const KEY = 'rsc-court'; // { won, lost, skill }
const METER = 1.18; // the length of the meter
const BLUE = 0x38bdf8, ORANGE = 0xff8a3d;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
// what a finished match does to your record and to your rivals: a win makes them better, a defeat lets them loosen up
export function settle(rec, won) { return { won: rec.won + (won ? 1 : 0), lost: rec.lost + (won ? 0 : 1), skill: Math.max(0, Math.min(5, rec.skill + (won ? 1 : -1))) }; }
export function readRecord(text) {
  let v = null;
  try { v = JSON.parse(text); } catch { /* the first time there is nothing */ }
  const n = (x, max = 1e6) => (Number.isFinite(x) ? Math.max(0, Math.min(max, Math.floor(x))) : 0);
  return { won: n(v?.won), lost: n(v?.lost), skill: n(v?.skill, 5) };
}

export function createHoops({ scene, cam, hud, sound, effects, addScore, banner, onShake, getPerson, getCrew }) {
  let court = null, me = null, trigger = false, zoom = 1, slam = 0, rec = readRecord(localStorage.getItem(KEY));
  const input = { x: 0, z: 0, sprint: false, shoot: false, pass: false, steal: false, jump: false };
  const world = new THREE.Vector3(), focus = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3();
  const at = (p, y = 0) => world.set(court.origin.x + p.x, court.floor + y, court.origin.z + p.z);
  // a ring under each player: yours is white, your team blue and the others orange
  const ringGeo = new THREE.RingGeometry(0.62, 0.78, 28).rotateX(-Math.PI / 2), wideGeo = new THREE.RingGeometry(0.62, 0.9, 32).rotateX(-Math.PI / 2);
  const paint = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false });
  const mats = { [YOU]: paint(BLUE), [THEM]: paint(ORANGE), me: paint(0xe8ecf4) };
  const rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(ringGeo, mats.me); m.visible = false; m.renderOrder = 2; scene.add(m); return m; });

  // ---------- what happens on the court (also while you only pass by) ----------
  function heard(c, what, d) {
    const b = c.game.ball, p = new THREE.Vector3(c.origin.x + b.x, 0, c.origin.z + b.z);
    if (what === 'bounce') sound.bounce(d.v, p);
    if (what === 'miss') sound.rim(p);
    if (what === 'basket') { sound.swish(p); if (d.dunk) sound.rim(p); }
    if (!me || c !== court) return;
    const mine = d?.by === me;
    if (what === 'basket') {
      if (d.team === YOU) sound.cheer(d.by === me ? 1 : 0.6);
      if (mine) addScore(d.dunk ? 200 : d.pts === 3 ? 150 : 100, at(me, 2.6).clone(), d.dunk ? say('DUNK!') : d.pts === 3 ? say('THREE!') : '');
      if (d.dunk) onShake(mine ? 0.5 : 0.3);
      if (mine && d.dunk) slam = 0.5;
    }
    if (what === 'shot' && mine) { const s = me.release; if (s?.perfect) { effects.text(at(me, 2.9).clone(), say('PERFECT!'), ''); sound.perfect(); } else effects.text(at(me, 2.9).clone(), `<small>${s.m < PERFECT ? say('Too early') : say('Too late')}</small>`, ''); }
    if (what === 'takeoff' && mine) { slam = 1.4; sound.whoosh(); }
    if (what === 'swipe' && mine) sound.whoosh();
    if (what === 'steal') { sound.thud(0.3); if (mine) effects.text(at(me, 2.8).clone(), say('STOLEN!'), ''); }
    if (what === 'block') { sound.thud(0.6); onShake(0.2); if (mine) addScore(100, at(me, 2.8).clone(), say('BLOCK!')); }
    if (what === 'over') {
      sound.whistle();
      rec = settle(rec, d.won); court.game.skill = rec.skill;
      localStorage.setItem(KEY, JSON.stringify(rec));
      if (d.won) { sound.cheer(1); addScore(1000, at(me, 3).clone(), say('MATCH')); }
      banner(`<b class="${d.won ? '' : 'ko'}">${d.won ? say('YOU WIN') : say('YOU LOSE')}</b><small>${d.score[YOU]} – ${d.score[THEM]} · ${say('Won {a} · Lost {b}', { a: rec.won, b: rec.lost })}</small>`, 5);
    }
    if (what === 'start') sound.whistle();
  }

  // ---------- in and out ----------
  function enter(c) {
    const crew = getCrew();
    if (!crew) return false;
    crew.you.startMatch();
    me = c.join('you', say('You'), getPerson(), { input });
    if (!me) { crew.you.stopMatch(); return false; }
    court = c;
    c.game.skill = rec.skill;
    Object.assign(input, { x: 0, z: 0, sprint: false, shoot: false, pass: false, steal: false, jump: false });
    trigger = false; slam = 0; zoom = 1;
    focus.set(me.x, 0, me.z);
    c.filmed = true;
    document.body.classList.add('balling');
    hud.court(true);
    return true;
  }
  function leave() {
    if (!me) return;
    court.leave('you'); court.paused = false; court.rate = 1; court.filmed = false;
    document.body.classList.remove('balling');
    getCrew()?.you.stopMatch();
    me = null; court = null;
    for (const m of rings) m.visible = false;
    hud.court(false);
  }

  // ---------- your hands ----------
  const own = () => court.game.holder === me;
  function act() { if (own()) trigger = true; else input.steal = true; } // click: shoot with the ball, steal without it
  function up() { trigger = false; }
  function key(code) {
    if (code === 'Space') { if (own()) trigger = true; else input.jump = true; }
    if (code === 'KeyE') input.pass = true;
  }

  function update(dt, { fwd, side, sprint }) {
    // the camera looks at the court from the side, always the same one: your rim is on the right
    input.x = -fwd; input.z = -side; input.sprint = sprint; input.shoot = trigger;
    slam = Math.max(0, slam - dt);
    court.rate = me.dunk ? 0.5 : 1;
    camera(dt);
    const g = court.game;
    g.players.forEach((p, i) => { const m = rings[i]; if (!m) return; m.visible = true; m.geometry = p === me ? wideGeo : ringGeo; m.material = p === me ? mats.me : mats[p.team]; m.position.set(court.origin.x + p.x, court.floor + 0.03, court.origin.z + p.z); });
    for (let i = g.players.length; i < rings.length; i++) rings[i].visible = false;
    screen(g);
  }
  function camera(dt) {
    const b = court.game.ball, k = 1 - Math.exp(-dt * 4), O = court.origin;
    const x = me.x * 0.6 + b.x * 0.4, z = me.z * 0.6 + b.z * 0.4;
    focus.x += (x - focus.x) * k; focus.z += (z - focus.z) * k;
    const near = slam > 0 ? 0.62 : 1;
    want.set(O.x + 6 + focus.x * 0.35 + 5.5 * zoom * near, court.floor + 7.4 * zoom * near, O.z + focus.z * (slam > 0 ? 1 : 0.92));
    cam.position.lerp(want, 1 - Math.exp(-dt * (slam > 0 ? 7 : 5)));
    look.set(O.x + focus.x * 0.6 - 0.6, court.floor + (slam > 0 ? 2.6 : 1.3), O.z + focus.z * 0.97);
    cam.lookAt(look);
    if (Math.abs(cam.fov - 52) > 0.05) { cam.fov += (52 - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); }
  }
  const names = (g, team) => g.players.filter((p) => p.team === team).sort((a, b) => (b === me) - (a === me)).map((p) => esc(p.name)).join(' · ');
  function screen(g) {
    const rest = g.players.length - 1, coming = getCrew()?.you.coming || 0, d = Math.hypot(me.x - g.target(me).x, me.z - g.target(me).z);
    hud.match(rest
      ? { us: names(g, YOU), them: names(g, THEM), a: g.score[YOU], b: g.score[THEM], note: `${say('First to {n}', { n: WIN })}${rec.won + rec.lost ? ` · ${say('Won {a} · Lost {b}', { a: rec.won, b: rec.lost })}` : ''}` }
      : { us: say('Baskets'), them: '', a: g.score[YOU], b: null, note: coming ? say('Your rivals are on their way') : say('Everybody is working: nobody can play now') });
    const c = g.contest(me);
    const p = at(me, 3.05 + me.jump).project(cam);
    hud.meter(me.charge == null ? null : { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight, k: me.charge / METER, from: (PERFECT - window_(d, c)) / METER, to: (PERFECT + window_(d, c)) / METER });
    const mate = g.players.some((q) => q !== me && q.team === YOU), h = g.holder;
    const list = own() ? [[say('Click'), say('hold and let go in the green')], ['⇧', say('run: next to the rim, dunk')]] : h && h.team === YOU ? [] : [[say('Click'), say('steal')], [say('Space'), say('jump to block')]];
    if (mate && (own() || h?.team === YOU)) list.splice(1, 0, ['E', own() ? say('pass') : say('ask for the ball')]);
    list.push(['F', say('leave')]);
    hud.actions(list);
  }

  return {
    enter, leave, update, act, up, key, heard,
    get on() { return !!me; }, get court() { return court; }, get me() { return me; }, get record() { return rec; },
    zoom(k) { zoom = Math.max(0.7, Math.min(1.5, zoom * k)); },
    dispose() { leave(); for (const m of rings) scene.remove(m); ringGeo.dispose(); wideGeo.dispose(); for (const m of Object.values(mats)) m.dispose(); },
  };
}
