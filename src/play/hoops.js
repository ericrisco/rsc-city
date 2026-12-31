// You on the court of the HQ: a match against the agents who are resting. The rules are in hq/game.js; here is what your
// hands do, the cameras of the two games (arcade and pro, in hq/modes.js), what you hear and when the screen says something.
import * as THREE from 'three';
import { PERFECT, RIM_Y, THEM, YOU } from '../hq/game.js';
import { MODES, readShot } from '../hq/modes.js';
import { createCourtside, moveName } from './courtside.js';
import { say } from '../i18n.js';

const KEYS = { arcade: 'rsc-court-arcade', pro: 'rsc-court' }, LAST = 'rsc-court-game'; // { won, lost, skill } of each game · the one you played last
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
  let court = null, me = null, trigger = false, zoom = 1, slam = 0, mode = null, close = null, soar = false, roundT = 0;
  const records = Object.fromEntries(Object.entries(KEYS).map(([id, k]) => [id, readRecord(localStorage.getItem(k))]));
  const rest = { x: 0, z: 0, sprint: false, shoot: false, pass: false, steal: false, jump: false, move: false }, input = { ...rest };
  const side = createCourtside(hud, { onPick: play });
  const pickOf = (list) => list[Math.floor(Math.random() * list.length)];
  const world = new THREE.Vector3(), focus = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3();
  const at = (p, y = 0) => world.set(court.origin.x + p.x, court.floor + y, court.origin.z + p.z);
  // a ring under each player: yours is white, your team blue and the others orange
  const ringGeo = new THREE.RingGeometry(0.62, 0.78, 28).rotateX(-Math.PI / 2), wideGeo = new THREE.RingGeometry(0.62, 0.9, 32).rotateX(-Math.PI / 2);
  const paint = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false });
  const mats = { [YOU]: paint(BLUE), [THEM]: paint(ORANGE), me: paint(0xe8ecf4) };
  const rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(ringGeo, mats.me); m.visible = false; m.renderOrder = 2; scene.add(m); return m; });

  // ---------- what happens on the court (also while you only pass by) ----------
  const SKY = [say('SKY HIGH!'), say('WHAT A FLIGHT!'), say('THE RIM IS SHAKING!')];
  function heard(c, what, d) {
    const b = c.game.ball, p = new THREE.Vector3(c.origin.x + b.x, 0, c.origin.z + b.z);
    if (what === 'bounce') sound.bounce(d.v, p);
    if (what === 'miss') sound.rim(p);
    if (what === 'basket') { sound.swish(p); if (d.dunk) sound.rim(p); }
    if (!me || c !== court) return;
    const mine = d?.by === me, ours = d?.by?.team === YOU, jam = mode === 'arcade', over = (who) => at(who, 2.8 + who.jump).clone();
    if (what === 'basket') basket(d, mine, jam);
    if (what === 'miss') c.arena.cheer(0.3);
    if (what === 'shot' && mine && me.release && !d.layup) {
      const s = me.release;
      if (s.perfect) sound.perfect();
      if (!jam) side.read(readShot(s, PERFECT)); else effects.text(at(me, 2.9).clone(), s.perfect ? say('PERFECT!') : `<small>${s.m < PERFECT ? say('Too early') : say('Too late')}</small>`, '');
    }
    if (what === 'takeoff') { if (mine) { slam = 1.4; sound.whoosh(); } if (d.big) { c.arena.cheer(0.7); sound.whoosh(); } }
    if (what === 'swipe' && mine) sound.whoosh();
    if (what === 'steal') { sound.thud(0.3); if (mine) effects.text(at(me, 2.8).clone(), say('STOLEN!'), ''); }
    if (what === 'block') { sound.thud(0.6); onShake(0.2); c.arena.cheer(0.8); if (jam && d.by) side.shout(say('REJECTED!')); if (mine) addScore(100, at(me, 2.8).clone(), say('BLOCK!')); }
    if (what === 'pass' && d.lob) side.shout(say('IN THE AIR!'));
    if (what === 'shove') { sound.thud(0.9); onShake(0.25); c.flames.add('flash', d.on.x, c.floor + 1.1, d.on.z, 8, { burst: 4 }); if (mine) side.shout(say('OUT OF THE WAY!')); }
    if (what === 'ankles') { sound.cheer(1); c.arena.cheer(1); side.shout(say('LEFT ON THE FLOOR!')); }
    if (what === 'move' && mine) { sound.whoosh(); effects.text(over(me), `<small>${moveName(d.kind)}</small>`, ''); }
    if (what === 'heat') { side.shout(say('{name} IS HEATING UP!', { name: d.by.name }), 'hot'); }
    if (what === 'fire') { sound.ignite(); sound.cheer(1); c.arena.cheer(1); onShake(0.4); side.shout(say('{name} IS ON FIRE!', { name: d.by.name }), 'hot'); c.flames.add('fire', d.by.x, c.floor + 1 + d.by.jump, d.by.z, 40, { burst: 5, size: 1.3 }); }
    if (what === 'out' && ours) side.shout(say('The fire is out'));
    if (what === 'violation') { sound.buzzer(); side.shout(say('24 seconds: the ball changes hands')); }
    if (what === 'quarter') { sound.buzzer(); side.shout(d.extra ? say('Level: extra time') : d.ended === 2 ? say('Half time') : say('End of quarter {n}', { n: d.ended })); }
    if (what === 'tick') sound.blip(880, 880, 0.05, 'square', 0.06);
    if (what === 'over') finish(d);
    if (what === 'start') { sound.whistle(); side.box(null); }
  }
  function basket(d, mine, jam) {
    const c = court, ours = d.team === YOU, h = c.game.hoops[d.hoop];
    c.arena.cheer(d.dunk ? 1 : d.pts === 3 ? 0.9 : 0.6);
    if (ours) sound.cheer(mine ? 1 : 0.6);
    if (mine) addScore(d.big ? 300 : d.dunk ? 200 : d.pts === 3 ? 150 : 100, at(me, 2.6).clone(), d.dunk ? say('DUNK!') : d.pts === 3 ? say('THREE!') : '');
    if (d.dunk) onShake(d.big ? 0.8 : mine ? 0.5 : 0.3);
    if (mine && d.dunk) slam = 0.5;
    if (d.big) {
      sound.boom(null, 0.45); side.flash();
      c.flames.add(d.fire ? 'fire' : 'flash', h.x, c.floor + RIM_Y, h.z, d.fire ? 40 : 22, { burst: d.fire ? 7 : 5 });
      if (d.fire || c.game.over) { const g = c.shatter(d.hoop); if (g) { sound.glass(); const q = new THREE.Vector3(c.origin.x + g.x, g.y - 1, c.origin.z + g.z); effects.sparks(q, 1, 40); side.shout(say('THE GLASS IS GONE!'), 'hot'); return; } }
      if (!c.game.over) side.shout(pickOf(SKY), d.fire ? 'hot' : '');
    } else if (jam && d.pts === 3 && d.by) side.shout(say('FROM ANOTHER CITY!'));
    // in the pro game, a glance at whoever has just done it: the others take the ball out meanwhile
    if (!jam && ours && d.by && (d.dunk || d.pts === 3) && !c.game.over) close = { p: d.by, t: 0 };
  }
  function finish(d) {
    const g = court.game, rec = records[mode] = settle(records[mode], d.won);
    sound.buzzer(); g.skill = rec.skill;
    localStorage.setItem(KEYS[mode], JSON.stringify(rec));
    if (d.won) { sound.cheer(1); court.arena.cheer(1); addScore(1000, at(me, 3).clone(), say('MATCH')); }
    const players = [...g.players].sort((a, b) => b.team - a.team || (b === me) - (a === me) || b.stat.pts - a.stat.pts);
    side.box({ won: d.won, score: `${d.score[YOU]} – ${d.score[THEM]}`, players: players.map((p) => ({ name: esc(p.name), mine: p.team === YOU, you: p === me, stat: { ...p.stat } })) });
  }

  // ---------- in and out ----------
  // you step on the court: first you choose the game, while whoever is free walks here
  function enter(c) {
    const crew = getCrew();
    if (!crew) return false;
    crew.you.startMatch();
    if (c.full) { crew.you.stopMatch(); return false; }
    court = c; c.filmed = true; roundT = 0;
    document.body.classList.add('balling');
    hud.court(true);
    choose();
    return true;
  }
  function choose() {
    if (me) { court.leave('you'); court.rate = 1; me = null; }
    mode = null; close = null; trigger = false; side.mode(null); side.legs(null); side.soaring(false); side.box(null); hud.meter(null); hud.actions([]);
    for (const m of rings) m.visible = false;
    getPerson().setPose('stand');
    side.choose(true, { first: localStorage.getItem(LAST) || 'arcade', records });
  }
  function play(id) {
    if (!court || me || !MODES[id]) return;
    const g = court.game;
    g.mode = id;
    me = court.join('you', say('You'), getPerson(), { input });
    if (!me) { g.mode = null; side.shout(say('The court is full: try again in a moment')); return; }
    mode = id; localStorage.setItem(LAST, id);
    g.skill = records[id].skill;
    Object.assign(input, rest);
    trigger = false; slam = 0; zoom = 1; soar = false;
    focus.set(me.x, 0, me.z);
    side.choose(false); side.mode(id);
    court.arena.board(id === 'arcade' ? say('TURBO') : 'RSC CITY');
  }
  function leave() {
    if (!court) return;
    if (me) court.leave('you');
    court.paused = false; court.rate = 1; court.filmed = false;
    document.body.classList.remove('balling');
    getCrew()?.you.stopMatch();
    side.choose(false); side.mode(null); side.legs(null); side.soaring(false); sound.crowd(0);
    me = null; court = null; mode = null; close = null;
    for (const m of rings) m.visible = false;
    hud.court(false);
  }

  // ---------- your hands ----------
  const own = () => court.game.holder === me;
  function act() { if (!me) return; if (own()) trigger = true; else input.steal = true; } // click: shoot with the ball, steal without it
  function up() { trigger = false; }
  function key(code) {
    if (!me) { side.key(code); return; }
    if (code === 'KeyT') { choose(); return; }
    if (code === 'KeyQ') input.move = true;
    if (code === 'Space') { if (own()) trigger = true; else input.jump = true; }
    if (code === 'KeyE') input.pass = true;
  }

  function update(dt, { fwd, side: across, sprint }) {
    side.tick(dt);
    sound.crowd(0.25 + court.arena.mood * 0.75);
    if (!me) { around(dt); return; }
    // the camera looks at the court from the side, always the same one: your rim is on the right
    input.x = -fwd; input.z = -across; input.sprint = sprint; input.shoot = trigger;
    slam = Math.max(0, slam - dt);
    const fly = flying();
    // at the top of a big jump of yours time nearly stops
    const e = fly ? fly.dunk.t / fly.dunk.dur : 0, top = !!fly?.dunk.big && e > 0.3 && e < 0.5;
    if (top && !soar) side.flash();
    soar = top; side.soaring(top);
    court.rate = top ? 0.16 : fly?.dunk.big ? 0.8 : me.dunk ? 0.5 : close ? 0.75 : 1;
    if (close && ((close.t += dt) > 1.5 || own() || court.game.over)) close = null;
    if (mode === 'arcade') sideline(dt, fly); else if (close) portrait(dt); else broadcast(dt);
    const g = court.game;
    g.players.forEach((p, i) => { const m = rings[i]; if (!m) return; m.visible = true; m.geometry = p === me ? wideGeo : ringGeo; m.material = p === me ? mats.me : mats[p.team]; m.position.set(court.origin.x + p.x, court.floor + 0.03, court.origin.z + p.z); });
    for (let i = g.players.length; i < rings.length; i++) rings[i].visible = false;
    const hot = g.players.find((p) => p.fire > 0);
    court.arena.board(hot ? say('ON FIRE') : mode === 'arcade' ? say('TURBO') : 'RSC CITY', !!hot);
    screen(g);
  }
  // whoever of yours is up there: you, or the mate you threw the ball to
  const flying = () => (me.dunk ? me : court.game.players.find((p) => p.team === YOU && p.dunk?.big) || null);
  function lens(fov, dt) { if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix(); } }
  // while you choose: round the court, slowly
  function around(dt) {
    roundT += dt; const O = court.origin, a = 0.5 + Math.sin(roundT * 0.12) * 0.5;
    want.set(O.x + 15 * Math.cos(a), court.floor + 6.5, O.z + 17 * Math.sin(a));
    cam.position.lerp(want, 1 - Math.exp(-dt * 3)); cam.lookAt(look.set(O.x - 2, court.floor + 1.2, O.z)); lens(50, dt);
  }
  // arcade: low, near the line, and it goes up with whoever jumps
  function sideline(dt, fly) {
    const b = court.game.ball, k = 1 - Math.exp(-dt * 5), O = court.origin, up = fly?.dunk.big ? fly.jump : 0, who = fly || me;
    focus.x += (who.x * 0.6 + b.x * 0.4 - focus.x) * k; focus.z += ((fly ? fly.z * 0.85 + b.z * 0.15 : who.z * 0.55 + b.z * 0.45) - focus.z) * k; focus.y += (up - focus.y) * (1 - Math.exp(-dt * 9));
    const near = soar ? 0.52 : slam > 0 ? 0.74 : 1;
    want.set(O.x + focus.x * 0.4 + 12.4 * zoom * near, court.floor + 4.3 * zoom * (soar ? 0.5 : 1) + focus.y * 0.72, O.z + focus.z * 0.94);
    cam.position.lerp(want, 1 - Math.exp(-dt * (soar ? 14 : 6)));
    const c = Math.min(1, focus.y / 2.5); // in the air, right at the body
    cam.lookAt(look.set(O.x + focus.x * (0.6 + c * 0.4) - 0.6 * (1 - c), court.floor + 1.7 + focus.y * 0.95 - c * 0.25, O.z + focus.z)); lens(48, dt);
  }
  // pro: far and high, like on television: you see the whole play
  function broadcast(dt) {
    const b = court.game.ball, k = 1 - Math.exp(-dt * 3), O = court.origin;
    focus.x += (me.x * 0.4 + b.x * 0.3 - focus.x) * k; focus.z += (me.z * 0.45 + b.z * 0.55 - focus.z) * k; focus.y = 0;
    want.set(O.x + 20 * zoom, court.floor + 11.5 * zoom, O.z + focus.z * 0.55);
    cam.position.lerp(want, 1 - Math.exp(-dt * 6));
    cam.lookAt(look.set(O.x + focus.x * 0.5 - 0.8, court.floor + 0.9, O.z + focus.z * 0.9)); lens(34, dt);
  }
  function portrait(dt) {
    const p = close.p, O = court.origin, s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    want.set(O.x + p.x + s * 3.2 + 1.2, court.floor + 1.5 + p.jump, O.z + p.z + c * 3.2);
    cam.position.lerp(want, close.t < dt * 1.5 ? 1 : 1 - Math.exp(-dt * 2)); cam.lookAt(look.set(O.x + p.x, court.floor + 1.55 + p.jump, O.z + p.z)); lens(38, dt * 9);
  }
  const names = (g, team) => g.players.filter((p) => p.team === team).sort((a, b) => (b === me) - (a === me)).map((p) => esc(p.name)).join(' · ');
  const onScreen = (p, y) => { const v = at(p, y).project(cam); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight }; };
  function screen(g) {
    const others = g.players.length - 1, coming = getCrew()?.you.coming || 0, foes = g.players.filter((p) => p.team !== YOU);
    const waiting = others ? '' : coming ? say('Your rivals are on their way') : say('Everybody is working: nobody can play now');
    side.score({
      us: names(g, YOU), them: others ? names(g, THEM) : '–', wait: waiting, a: g.score[YOU], b: g.score[THEM], note: say('First to {n}', { n: MODES.arcade.win }),
      energy: me.energy, winded: me.winded, fire: g.players.some((p) => p.team === YOU && p.fire > 0), foeFire: foes.some((p) => p.fire > 0), foeEnergy: foes.length ? 1 : 0,
      clock: g.clock || { quarter: 1, left: MODES.pro.quarter, shot: MODES.pro.shot },
    });
    side.legs(mode === 'pro' && !close ? { ...onScreen(me, -0.25), energy: me.energy, name: me.name } : null);
    const w = g.good(me);
    hud.meter(me.charge == null ? null : { ...onScreen(me, 3.05 + me.jump), k: me.charge / METER, from: (PERFECT - w) / METER, to: (PERFECT + w) / METER });
    const mate = g.players.some((q) => q !== me && q.team === YOU), h = g.holder, jam = mode === 'arcade';
    const list = own() ? [[say('Click'), say('hold and let go in the green')], ['⇧', jam ? say('turbo: click while running at the rim to take off') : say('sprint: next to the rim, dunk')]] : h && h.team === YOU ? [] : [jam ? [`⇧ ${say('Click')}`, say('shove')] : [say('Click'), say('steal')], [say('Space'), say('jump to block')]];
    if (own() && !jam) list.push(['Q', say('dribble move, where you push')]);
    if (mate && (own() || h?.team === YOU)) list.splice(1, 0, ['E', own() ? say('pass') : say('ask for the ball')]);
    list.push(['T', say('change game')], ['F', say('leave')]);
    hud.actions(close || g.over ? [] : list);
  }

  return {
    enter, leave, update, act, up, key, heard,
    get on() { return !!court; }, get mode() { return mode; }, play, get court() { return court; }, get me() { return me; }, get records() { return records; },
    zoom(k) { zoom = Math.max(0.7, Math.min(1.5, zoom * k)); },
    dispose() { leave(); side.remove(); for (const m of rings) scene.remove(m); ringGeo.dispose(); wideGeo.dispose(); for (const m of Object.values(mats)) m.dispose(); },
  };
}
