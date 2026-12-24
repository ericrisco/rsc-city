// What the giants cause is not yours: no points, no stars and, above all, never an agent of yours.
// play.js needs a browser, so its own functions are taken out of the file and run with the rest pretended.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';

const nop = () => {}, ctx = new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : /Gradient/.test(k) ? () => ({ addColorStop: nop }) : nop), set: () => true });
const el = () => ({ style: {}, dataset: {}, classList: { add: nop, remove: nop, toggle: nop }, append: nop, appendChild: nop, remove: nop, setAttribute: nop, addEventListener: nop, querySelectorAll: () => [{ style: {} }, { style: {} }], querySelector: el, getContext: () => ctx });
const put = (k, value) => { if (globalThis[k] === undefined) Object.defineProperty(globalThis, k, { value, configurable: true }); };
put('document', { createElement: el, createElementNS: el, documentElement: el(), body: el(), addEventListener: nop }); put('location', { search: '', href: 'http://x/' }); Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => null, setItem: nop }, configurable: true }); put('window', globalThis); put('addEventListener', nop); put('matchMedia', () => ({ matches: false, addEventListener: nop }));
const { createGiants } = await import('../src/play/giants.js'), { createPolice } = await import('../src/play/police.js');

const src = fs.readFileSync(new URL('../src/play.js', import.meta.url), 'utf8');
const cut = (name) => { const i = src.indexOf(`\n  function ${name}(`); assert.ok(i > 0, name); const l = src.slice(i + 1).split('\n'); return l[0].trimEnd().endsWith('}') ? l[0] : l.slice(0, l.indexOf('  }') + 1).join('\n'); };
const code = ['bang', 'foreignly', 'foreignBlast', 'crush', 'blast', 'wave', 'hurtCar', 'hurtFlying', 'crashDown', 'agentDown', 'runOver', 'flying'].map(cut).join('\n');
// you, 6 m from a giant, on foot, in a car or in the air, and an agent of yours 3 m from you
const scene = (how, police = null) => new Function('THREE', 'how', 'police', `
  const V = (x, y, z) => new THREE.Vector3(x, y, z), nop = () => {}, say = (x) => x;
  let foreign = false, byItself = false, felled = false, squashedAt = -10, time = 100, safeT = 0, dead = false, lastGang, lastGangAt, lastHurt, helped = 0;
  const killed = [], shake = nop, letGo = nop, banner = nop, hurt = nop, sideOf = nop, _w = V(), _c = V(), _v = V(), player = { vel: V(), pos: V() };
  let car = how === 'car' ? { hp: 20, mesh: { position: V(6, 0, 0) } } : null;
  const fly = { on: how === 'air', pos: V(6, 4, 0), falling: false, hurt() { this.falling = true; return true; }, wreck: nop };
  const riding = () => !!car || fly.on, me = () => (fly.on ? fly.pos : car ? car.mesh.position : V(6, 0, 0)), indoors = () => false, groundY = () => 0, solids = { rayClear: () => true }, realm = null, raiders = null, giants = { blast() { helped++; } };
  const people = { list: [], scare: nop }, city = { cars: [] }, lifeTargets = () => [], hud = { hurt: nop, hit: nop, flash: nop };
  const agents = { targets: [{ person: { root: { position: V(9, 0, 0) } } }] }, log = { points: 0, heat: 0 };
  agents.kill = (a) => { killed.push(a); a.person.dead = true; return true; };
  const addScore = (n) => { if (!foreign) log.points += n; }, launchPed = (x, v, n) => { x.state = 'down'; addScore(n); return true; }, r = () => 0.5, k = () => false, held = {}, view = { touched: 1e9 }, wrap = (x) => x, aimOk = false, aimAt = null, hitRay = nop, crashCd = 1, _ram = { vel: V() }, overlap = () => null;
  const bodyDist = (m, x, z) => Math.max(0, Math.hypot(m.position.x - x, m.position.z - z) - 1.5), effects = { burst: nop, impact: nop }, sound = { thud: nop, blip: nop, crash: nop };
  // it glides forward while it falls, over whoever is there
  fly.vel = V(0, 0, 20); fly.craft = { g: { position: fly.pos } }; fly.flight = { landed: false, height: 1, onRoof: false, speed: 20 }; fly.update = () => { fly.pos.z += 0.33; return {}; };
  const leaveCar = () => { car = null; }, getOff = () => { fly.on = false; }, wreckCar = (c) => { c.wrecked = true; }, weapons = { explode: (p, R, k) => blast(p, R, k) };
  ${code}
  return { V, city, people, log, fallOver(who) { who.set(6, 0, 3); fly.pos.set(6, 1, 0); for (let i = 0; i < 20; i++) flying(1 / 60, 0, 0, 0); }, agent: agents.targets[0].person.root.position, foreignBlast, crush, blast, bang, land() { fly.pos.set(6, 0, 0); crashDown(); }, get killed() { return killed.length; }, get flags() { return foreign || byItself || felled; }, get helped() { return helped; } };`)(THREE, how, police);

test('no agent of yours falls because of the giants: not by the blow, nor by your car or your craft blowing up', () => {
  for (const how of ['foot', 'car', 'air']) for (const blow of ['crush', 'foreignBlast']) {
    const s = scene(how); s[blow](s.V(how === 'foot' ? 0 : 5, 0, 0), 11, 45);
    if (how === 'air') s.land();
    assert.equal(s.killed, 0, `${how}, ${blow}`); assert.equal(s.flags, false);
    assert.equal(s.helped, 0, 'and it does not count as your help');
  }
  // the same harness does see an agent fall when the shot is yours
  const mine = scene('foot'); mine.blast(mine.V(6, 1, 0), 9, 0.8); assert.equal(mine.killed, 1); assert.equal(mine.helped, 1);
  const alone = scene('foot'); alone.bang(alone.V(60, 1, 0), 9, 0.8); assert.equal(alone.helped, 0, 'what blows up by itself is not your help');
});

test('a craft they bring down runs over nobody of yours while it falls; one that you fly low does', () => {
  for (const blow of ['crush', 'foreignBlast', null]) {
    const s = scene('air'), ped = { state: 'walk', person: { root: { position: s.V(6, 0, 5) } } };
    if (blow) s[blow](s.V(5, 0, 0), 11, 45);
    s.people.list.push(ped); s.fallOver(s.agent);
    assert.equal(ped.state, 'down', 'it does pass over them');
    assert.deepEqual([s.killed, s.log.points > 0], blow ? [0, false] : [1, true], String(blow));
  }
});

test('they step on the cars in the street', () => {
  const s = scene('foot'), at = (x) => ({ mesh: { position: s.V(x, 0, 0) } }); s.city.cars.push(at(2), at(30)); s.crush(s.V(0, 0, 0), 7, 30);
  assert.deepEqual(s.city.cars.map((c) => !!c.wrecked), [true, false]);
});

test('patrols that blow up one inside another because of them give no stars; yours do', () => {
  const police = () => { let x; const p = createPolice({ scene: new THREE.Scene(), T: { patrol: () => new THREE.Group() }, r: () => 0.5, getCity: () => ({ cars: [], n: 1, m: 1, roadX: () => 0, roadZ: () => 0, addCar: nop, placeCar: nop, removeCar: nop, releaseCar: nop }), collide: () => null, getTarget: () => ({ pos: new THREE.Vector3() }), rayClear: () => false, roofAt: () => 0, fire: nop, sound: new Proxy({}, { get: () => nop }), burst: nop, addScore: nop, floatText: nop, explode: (at, R, k) => x(at, R, k), smoke: nop, groundY: () => 0, carY: () => 0, onDrop: nop });
    for (let i = 0; i < 3; i++) { const mesh = new THREE.Group(); mesh.userData.police = { lights: nop }; mesh.position.set(i * 5, 0, 20); p.units.push({ mesh, hp: 60, mode: 'parked' }); }
    const s = scene('foot', p); x = s.bang; return [p, s]; };
  for (const [blow, stars] of [['foreignBlast', false], ['blast', true]]) {
    const [p, s] = police(); s[blow](s.V(5, 1, 20), 12, 0.8);
    assert.equal(p.units.filter((u) => u.mode === 'wreck').length, 3); assert.equal(p.stars > 0, stars, blow);
  }
});

const city = { n: 8, m: 8, roadX: (k) => (k - 4) * 34, roadZ: (k) => (k - 4) * 34, W: 272, D: 272 };
function play(campus) {
  const root = new THREE.Scene(), log = { hints: 0 }, sound = new Proxy({}, { get: () => nop });
  const g = createGiants({ scene: root, r: Math.random, hud: { el: el() }, sound, effects: { sparks: nop }, smoke: nop, boom: nop, crush: nop, shake: nop, hint: () => log.hints++, banner: nop, reward: nop, getYou: () => new THREE.Vector3(200, 0, 0), getCity: () => city, getHQ: () => ({ campus }), getBoxes: () => [], groundY: () => 0 });
  let t = 0; const run = (secs) => { for (let i = 0; i < secs * 30; i++) g.update(1 / 30, t += 1 / 30, 5); };
  return { g, run, log, root };
}
test('both can be hit from the feet to the head, and nothing of them stays when they go', () => {
  const { g, run, root } = play({ minX: -30, maxX: 30, minZ: -30, maxZ: 30 }), clean = root.children.length;
  run(130); assert.equal(g.duel.phase, 'fight');
  const heights = new Set(); g.ray((p, rad) => { heights.add(Math.round(p.y)); return null; }); assert.equal(heights.size, 4, [...heights].join());
  for (const id of ['hulk', 'crane']) { const hp = g.duel[id].hp; g.blast(g.models[id].g.position.clone().setY(1), 7.5, 1.15); assert.ok(g.duel[id].hp < hp, `a rocket at the feet of ${id}`); }
  while (g.on) run(1); assert.equal(root.children.length, clean);
  g.dispose(); assert.equal(root.children.length, clean - 1);
});

test('with no room for them, nobody announces them', () => {
  const { g, run, log } = play({ minX: -999, maxX: 999, minZ: -999, maxZ: 999 }); run(260); assert.equal(log.hints, 0); assert.equal(g.on, false);
});
