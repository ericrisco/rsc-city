// The two giants in the city. With five stars for two minutes the ground shakes, Brinehulk comes out of it,
// Overtime comes down on its parachute and they fight. You can help one of them, or run.
import * as THREE from 'three';
import { say } from '../i18n.js';
import { CALM, MOVES, createAlarm, createDuel, pickArena } from '../giants/duel.js';
import { createBrinehulk } from '../giants/brinehulk.js';
import { createOvertime } from '../giants/overtime.js';
import { smooth } from '../giants/rig.js';

const S = 3.2; // metres for each unit of the models
const WARN = 18; // seconds before: the ground starts to shake
export const NAMES = { hulk: 'Brinehulk', crane: 'Overtime' };
export const COLORS = { hulk: '#ff7a55', crane: '#ffb02e' };
// where a bullet can hit them: [height, radius], in units of the model
const BODY = { hulk: [[5.4, 2.9]], crane: [[2, 1.5], [5.7, 2], [8, 1.1]] };

// boom(p, R, power): an explosion that is not yours · crush(p, R, dmg): it hits you if you are there
export function createGiants({ scene, r, hud, sound, effects, smoke, boom, crush, shake, hint, banner, reward, getYou, getCity, getHQ, getBoxes, groundY }) {
  const alarm = createAlarm(), dir = new THREE.Vector3(), mid = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Vector3();
  const water = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x8ff0e2).multiplyScalar(1.3), transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.7, 1, 12, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), water); jet.visible = false; jet.frustumCulled = false; scene.add(jet);
  const panel = document.createElement('div');
  panel.className = 'hduel'; panel.hidden = true;
  panel.innerHTML = ['hulk', 'crane'].map((id) => `<p style="--c:${COLORS[id]}"><b>${NAMES[id]}</b><i><s></s></i></p>`).join('<em>VS</em>');
  hud.el.append(panel);
  const bars = [...panel.querySelectorAll('s')];
  let models = null, duel = null, clock = 0, tremor = 0, puff = 0, dealt = { hulk: 0, crane: 0 };

  // they are heard from far: as if they were four times nearer
  const ear = (p) => { const you = getYou(); return _q.set(you.x + (p.x - you.x) / 4, p.y, you.z + (p.z - you.z) / 4); };
  const quake = (p, k) => { const you = getYou(); shake(k / (1 + (Math.hypot(p.x - you.x, p.z - you.z) / 45) ** 2)); };
  const roar = (id, p) => { const at = ear(p); if (id === 'hulk') { sound.blip(150, 42, 1.5, 'sawtooth', 0.6, at); sound.noise(1.6, 0.55, 700, { to: 160, at, q: 1.4 }); } else { sound.blip(233, 220, 0.9, 'square', 0.32, at); sound.blip(311, 294, 0.9, 'square', 0.26, at); sound.noise(1.2, 0.3, 2600, { to: 1200, at }); } };
  const foot = (id, out = new THREE.Vector3()) => { out.copy(mid).addScaledVector(dir, duel[id].at); out.y = groundY(out.x, out.z); return out; };
  const chest = (id, out = new THREE.Vector3()) => models[id].chest.getWorldPosition(out);
  const dust = (p, n = 3, size = 3) => { for (let i = 0; i < n; i++) smoke(_a.set(p.x + (r() - 0.5) * 14, p.y + 1 + r() * 2, p.z + (r() - 0.5) * 14), size, 2); };

  function prepare() {
    models = { hulk: createBrinehulk(), crane: createOvertime() };
    for (const m of Object.values(models)) { m.g.scale.setScalar(S); m.g.visible = false; scene.add(m.g); }
    hint(say('The ground is shaking. Something <b>very big</b> is coming.'), 6, true);
  }
  function arena() {
    const city = getCity(), crossings = [];
    for (let a = 0; a <= city.n; a++) for (let b = 0; b <= city.m; b++) crossings.push([city.roadX(a), city.roadZ(b)]);
    const boxes = getBoxes().filter((b) => !b.circle && !b.edge && !b.hq).map((b) => ({ ...b, h: b.h ?? 12 }));
    return pickArena({ crossings, boxes, you: getYou(), avoid: getHQ()?.campus, limit: { x: city.W / 2 + 60, z: city.D / 2 + 60 } });
  }
  function come() {
    const at = arena();
    if (!at) { alarm.reset(); clear(); return; }
    mid.set(at.x, 0, at.z); dir.set(at.yaw ? 1 : 0, 0, at.yaw ? 0 : 1); dealt = { hulk: 0, crane: 0 };
    duel = createDuel({ r, on: happens });
    const turn = Math.atan2(dir.x, dir.z); models.hulk.g.rotation.y = turn; models.crane.g.rotation.y = turn + Math.PI;
    panel.hidden = false;
    banner(`<b>${NAMES.hulk} <small>VS</small> ${NAMES.crane}</b><small>${say('They have not come for you, but do not stay under them')}</small>`, 5);
  }
  function clear() {
    for (const m of Object.values(models || {})) { scene.remove(m.g); m.dispose(); }
    models = null; duel = null; jet.visible = false; panel.hidden = true;
  }

  function happens(what, e) {
    const p = e.who ? foot(e.who) : mid;
    if (what === 'land') { quake(p, 1.1); boom(p.clone().setY(p.y + 1), 9, 0.8); dust(p, 6, 4); roar(e.who, p); }
    if (what === 'step') { quake(p, 0.4); sound.thud(0.9, ear(p)); dust(p, 1); crush(p, 7, 30); }
    if (what === 'start') { if (r() < 0.4 || e.move === 'spout') roar(e.who, p); if (e.move === 'steam') sound.noise(2.4, 0.5, 5200, { to: 2600, at: ear(p) }); if (e.move === 'wreck') sound.noise(1, 0.35, 3000, { to: 900, at: ear(p), q: 4 }); }
    if (what === 'hit') {
      const on = chest(e.on), under = foot(e.on), mover = foot(e.who);
      quake(under, 0.7); sound.crash(0.95, ear(under)); effects.sparks(on, 0, 24); smoke(on, 2.4, 5);
      if (e.move === 'slam' || e.move === 'stomp') { boom(mover.lerp(under, 0.45).setY(under.y + 1), 9, 0.7); crush(under, 11, 45); }
      if (e.move === 'ram' || e.move === 'wreck') { boom(under.clone().addScaledVector(dir, duel[e.on].side * 8).setY(under.y + 1), 8, 0.7); }
      if (e.move === 'spout' || e.move === 'steam') dust(under, 4, 4);
    }
    if (what === 'down') { quake(p, 1.2); roar(e.who, p); }
    if (what === 'win') {
      roar(e.who, p);
      const loser = e.who === 'hulk' ? 'crane' : 'hulk';
      banner(`<b>${say('{name} wins', { name: NAMES[e.who] })}</b>`, 4);
      if (dealt[loser] > 3 && dealt[loser] > dealt[e.who]) reward(3000, foot(e.who).setY(9), say('YOU HELPED THE WINNER'));
    }
    if (what === 'leave') for (const id of ['hulk', 'crane']) dust(foot(id), 6, 4);
  }

  // how high it is: it comes out of the ground or down from the sky, and goes back
  function height(id) {
    const f = duel[id];
    if (f.does === 'arrive' && !f.landed) return id === 'hulk' ? -30 * (1 - smooth(f.t / 4.4)) : 95 * (1 - Math.min(1, f.t / 3.6));
    if (f.does === 'gone' || (f.does === 'leave' && id === 'hulk')) return -32 * smooth(f.t / 4.6);
    return f.does === 'leave' ? 110 * smooth(f.t / 5) : 0;
  }
  function update(dt, t, stars) {
    if (!duel) {
      const due = alarm.step(dt, stars);
      if (!models) { if (alarm.t > CALM - WARN && stars >= 5) { if (arena()) prepare(); else alarm.reset(); } return; }
      if (!stars) { clear(); return; }
      if ((tremor -= dt) <= 0) { tremor = 2.4 - Math.min(1.6, (alarm.t - CALM + WARN) / 11); shake(0.28); sound.noise(1.1, 0.4, 130, { to: 45, type: 'lowpass' }); }
      if (due) come();
      return;
    }
    duel.step(dt);
    if (duel.phase === 'over') { clear(); alarm.reset(); return; }
    clock += dt;
    const gap = duel.gap / S;
    for (const id of ['hulk', 'crane']) {
      const f = duel[id], m = models[id], move = MOVES[id][f.does], h = height(id);
      foot(id, m.g.position).y += h; m.g.visible = true;
      m.update(dt, t, f, move ? Math.min(1, f.t / move.time) : 0, { reach: gap, chuted: id === 'crane' && ((f.does === 'arrive' && !f.landed) || f.does === 'leave') });
      bars[id === 'hulk' ? 0 : 1].style.width = f.hp + '%';
      if (h < -2 && (puff -= dt) <= 0) { puff = 0.12; dust(foot(id), 1, 3.5); quake(mid, 0.25); }
    }
    // the salt water, from the spouts to the other one
    const f = duel.hulk, k = f.does === 'spout' ? f.t / MOVES.hulk.spout.time : 0;
    jet.visible = k > 0.44 && k < 0.84;
    if (jet.visible) {
      models.hulk.mouth.getWorldPosition(_a); chest('crane', _b); jet.position.copy(_a); jet.lookAt(_b);
      const w = 1 + Math.sin(clock * 45) * 0.12; jet.scale.set(w, w, _a.distanceTo(_b) * smooth((k - 0.44) / 0.06));
      if (r() < dt * 25) { effects.sparks(_b, 0, 5); sound.noise(0.2, 0.35, 1800, { to: 900, at: ear(_b) }); }
    }
    const c = duel.crane, s = c.does === 'steam' ? c.t / MOVES.crane.steam.time : 0;
    if (s > 0.38 && s < 0.84 && r() < dt * 30) for (const v of models.crane.vents) smoke(v.getWorldPosition(_a).addScaledVector(dir, -(4 + r() * duel.gap * 0.6)).setY(_a.y - r() * 6), 2.2, 2);
  }

  const spheres = (id) => BODY[id].map(([y, rad]) => [models[id].g.position.clone().setY(models[id].g.position.y + y * S), rad * S]);
  function hurt(id, n) { if (duel?.phase !== 'fight') return; dealt[id] += Math.min(n, duel[id].hp); duel.hurt(id, n); }
  return {
    update,
    // the nearest one a bullet touches: hit(sphere, radius) says at what distance
    ray(hit) { if (!duel) return null; let best = null; for (const id of ['hulk', 'crane']) for (const [p, rad] of spheres(id)) { const d = hit(p, rad); if (d != null && (!best || d < best.d)) best = { d, id }; } return best; },
    shot(id, dmg) { hurt(id, dmg * 0.015); },
    // your rockets and grenades
    blast(p, R, power) { if (duel) for (const id of ['hulk', 'crane']) if (spheres(id).some(([q, rad]) => q.distanceTo(p) < rad + R)) hurt(id, 5 * power); },
    clear() { clear(); alarm.reset(); },
    dispose() { clear(); scene.remove(jet); jet.geometry.dispose(); water.dispose(); panel.remove(); },
    get on() { return !!duel; }, get duel() { return duel; }, get alarm() { return alarm; }, get models() { return models; }, get mid() { return mid; },
    get dots() { return duel ? ['hulk', 'crane'].map((id) => ({ x: models[id].g.position.x, z: models[id].g.position.z, color: COLORS[id] })) : []; },
  };
}
