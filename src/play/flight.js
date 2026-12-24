// You at the controls of what stands on the pad: getting in and out, its weapons, the damage, the fall and the screen.
// How it moves is in fly/flight.js; what it looks like, in fly/craft.js and fly/dragon.js.
import * as THREE from 'three';
import { createFlight } from '../fly/flight.js';
import { say } from '../i18n.js';

const REACH = 2.4; // metres from its side to get in
const BACK = 9; // seconds until there is a new one on the pad
const FLAMES = 110;

export function createFlying({ scene, hud, sound, effects, getPerson, size, onShake, hint }) {
  let port = null, craft = null, spec = null, flight = null, on = false, solids = null, block = null;
  let hp = 0, falling = 0, gone = 0, settle = false, nitro = 1, boost = false, roarT = 0, burnT = 0;
  const pos = new THREE.Vector3(), vel = new THREE.Vector3(), mouth = new THREE.Vector3(), aim = new THREE.Vector3(), _v = new THREE.Vector3();

  // ---------- the pad of this world ----------
  // boxes: everything that has a roof, with its real height
  function setup(p, world) {
    port = p; craft = p?.craft || null; spec = p?.spec || null; solids = world?.solids || null;
    if (!port) return;
    const { hq, city, groundY } = world, rounds = [], boxes = [{ minX: hq.bounds.minX - 0.6, maxX: hq.bounds.maxX + 0.6, minZ: hq.bounds.minZ - 0.6, maxZ: hq.bounds.maxZ + 0.6, h: hq.H + 0.3 }];
    const box = new THREE.Box3();
    for (const h of city.houses) { box.setFromObject(h.group); boxes.push({ minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z, h: box.max.y }); }
    for (const c of solids.list) { if (c.circle) rounds.push({ x: c.x, z: c.z, r: c.r, h: c.top ?? c.h ?? 4 }); else if (!c.edge && c.h != null) boxes.push(c); }
    if (city.life?.viaduct) boxes.push(city.life.viaduct);
    flight = createFlight(spec, { ground: groundY, boxes, rounds, limit: { x: city.sw / 2 - 3, z: city.sd / 2 - 3 } });
    if (craft.mouth) craft.flap = (k) => { if (on) { sound.noise(0.34, 0.32 * k, 520, { to: 130, type: 'lowpass' }); sound.noise(0.2, 0.09 * k, 1500, { to: 500 }); } };
    hp = spec.hp; gone = 0; falling = 0;
    home();
  }
  function home() {
    if (!port) return;
    port.home(); gone = 0; falling = 0; hp = spec.hp; settle = false;
    flight.place(port.x, port.y, port.z, port.yaw); pos.set(port.x, port.y, port.z);
    stand();
  }
  // standing still it is an obstacle for whoever walks or drives
  function stand() { clear(); block = { circle: true, x: pos.x, z: pos.z, r: 1.5, h: pos.y + spec.h }; solids?.list.push(block); }
  function clear() { const i = block ? solids?.list.indexOf(block) ?? -1 : -1; if (i >= 0) solids.list.splice(i, 1); block = null; }
  const near = (p) => !!port && !on && !gone && Math.abs(p.y - pos.y) < 2.5 && Math.hypot(p.x - pos.x, p.z - pos.z) < 1.5 + REACH;

  // ---------- in and out ----------
  function enter(weapons) {
    const g = craft.g, pr = getPerson().root;
    on = true; settle = false; falling = 0; nitro = 1; craft.live = true;
    clear();
    scene.add(g); g.position.copy(pos); g.rotation.set(0, flight.yaw, 0, 'YXZ');
    getPerson().setAir?.(false);
    if (craft.seat) { pr.scale.setScalar(0.92); pr.position.set(0, -(getPerson().seatDrop ?? 0.48) * 0.92, 0); pr.rotation.set(0, 0, 0); craft.seat.add(pr); getPerson().setPose('ride'); } else pr.visible = false;
    weapons.mount(g, craft.mouth ? { hidden: craft.mouth } : undefined);
    sound.thud(0.35); if (craft.mouth) roar(); else sound.blip(70, 240, 0.9, 'sawtooth', 0.1);
    hud.el.classList.add('flying'); hud.mounted(craft.mouth ? 'dragon' : 'guns');
    hud.actions([[say('Space'), say('up')], ['C', say('down')], ['W A S D', say('fly and turn')], ['Q E', say('sideways')], ['⇧', say('go faster')], ['F', say('land and get out')]]);
  }
  // takes you off it. Returns where it is; the one who calls puts you on the ground
  function leave(weapons) {
    if (!on) return null;
    const pr = getPerson().root;
    on = false; settle = false; boost = false;
    if (craft.seat) { pr.parent?.remove(pr); scene.add(pr); getPerson().setPose('stand'); }
    pr.visible = true; pr.scale.setScalar(size); pr.position.copy(pos); pr.rotation.set(0, flight.yaw, 0);
    weapons?.unmount(); sound.hover(null); stopFire();
    hud.el.classList.remove('flying'); hud.mounted('guns'); hud.actions([]); hud.speed(null); hud.height(null);
    flight.power = 0; Object.assign(flight.v, { x: 0, y: 0, z: 0 });
    craft.g.rotation.set(0, flight.yaw, 0, 'YXZ'); craft.live = false;
    if (!gone) stand();
    return pos;
  }
  const canLeave = () => flight.landed && !flight.onRoof && !falling;
  function roar() { roarT = 0.9; sound.blip(150, 52, 1.1, 'sawtooth', 0.3); sound.blip(97, 38, 1.2, 'square', 0.16); sound.noise(1.1, 0.4, 700, { to: 160, type: 'lowpass' }); }

  // ---------- the fire of the dragon ----------
  let fire = null;
  const flames = [], _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();
  function makeFire() {
    const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), FLAMES);
    m.frustumCulled = false; m.count = 0; m.setColorAt(0, _c.set(0xffffff)); scene.add(m);
    return m;
  }
  let hiss = 0;
  // to: the point you aim at · hitRay: what the breath finds on its way
  function breathe(dt, blowing, to, hitRay) {
    if (!craft.mouth) return;
    if (blowing) {
      fire ||= makeFire();
      craft.mouth.getWorldPosition(mouth);
      aim.copy(to).sub(mouth); const reach = Math.min(30, aim.length()); aim.normalize();
      for (let i = 0; i < 3 && flames.length < FLAMES; i++) flames.push({ p: mouth.clone().addScaledVector(aim, Math.random() * 0.9), v: aim.clone().multiplyScalar(34 + Math.random() * 9).add(_v.set(Math.random() - 0.5, Math.random() - 0.4, Math.random() - 0.5).multiplyScalar(4.5)).add(vel), t: 0, life: Math.min(0.85, reach / 36 + 0.12) * (0.75 + Math.random() * 0.35) });
      if ((hiss -= dt) <= 0) { hiss = 0.13; sound.noise(0.32, 0.42, 900, { to: 260, type: 'lowpass' }); }
      // it burns whatever is in the way, a little wide
      if ((burnT -= dt) <= 0) {
        burnT = 0.1;
        for (const k of [-0.05, 0, 0.05]) { const d = aim.clone(); d.x += aim.z * k; d.z -= aim.x * k; d.normalize(); const h = hitRay(mouth, d, 30); if (!h) continue; h.apply?.(d, 13); if (!k) effects.impact(mouth.clone().addScaledVector(d, h.dist), 'dust'); }
      }
    }
    if (!fire) return;
    for (let i = flames.length - 1; i >= 0; i--) { const f = flames[i]; if ((f.t += dt) > f.life) { flames.splice(i, 1); continue; } f.v.multiplyScalar(Math.exp(-1.1 * dt)); f.v.y += dt * 5; f.p.addScaledVector(f.v, dt); }
    flames.forEach((f, i) => { const k = f.t / f.life; fire.setMatrixAt(i, _m.compose(f.p, _q, _s.setScalar(0.16 + k * 1.15))); fire.setColorAt(i, _c.setRGB(1.35 * (1 - k * 0.8), 0.5 * (1 - k) ** 1.4, 0.1 * (1 - k) ** 4)); });
    fire.count = flames.length; fire.instanceMatrix.needsUpdate = true; if (fire.instanceColor) fire.instanceColor.needsUpdate = true;
  }
  function stopFire() { flames.length = 0; if (fire) { scene.remove(fire); fire.geometry.dispose(); fire.material.dispose(); fire.dispose(); fire = null; } }

  // ---------- each frame ----------
  // keys: { fwd, turn, side, up, turbo } · trigger: you hold the fire · at: where you aim · smoke, hitRay: from the game
  // Returns { crash: how hard it has run into something, out: it has landed and you get out, down: it has hit the ground after falling }
  function update(dt, t, keys, { trigger, at, smoke, hitRay }) {
    const res = { crash: 0, out: false, down: false };
    if (settle && (keys.fwd || keys.turn || keys.side || keys.up)) { settle = false; hint(''); } // you have changed your mind
    boost = keys.turbo && keys.fwd > 0 && nitro > 0.02 && !falling;
    nitro = boost ? Math.max(0, nitro - dt * 0.2) : Math.min(1, nitro + dt * 0.12);
    const was = flight.landed;
    flight.step(dt, falling ? { dead: true } : settle ? { up: -1 } : { ...keys, turbo: boost });
    pos.set(flight.p.x, flight.p.y, flight.p.z); vel.set(flight.v.x, flight.v.y, flight.v.z);
    if (!was && flight.landed && !falling) sound.thud(0.4);
    if (flight.hit > 7) res.crash = flight.hit;
    if (falling) {
      falling += dt; if (Math.random() < dt * 34) smoke(_v.copy(pos).setY(pos.y + 1.6), 0.8, 1);
      if (flight.landed || falling > 9) res.down = true;
    } else if (settle && flight.landed) { settle = false; if (canLeave()) res.out = true; else warn(); }
    // on the pad it is mended
    if (!falling && flight.landed && hp < spec.hp && Math.hypot(pos.x - port.x, pos.z - port.z) < port.r) hp = Math.min(spec.hp, hp + dt * 45);
    if (!falling && hp / spec.hp < 0.35 && Math.random() < dt * 14) smoke(_v.copy(pos).setY(pos.y + 2), 0.4, 1);
    // the wind it raises near the ground
    const low = flight.height < 7 && !flight.onRoof;
    if (low && !flight.landed && Math.random() < dt * 11 * (1 - flight.height / 7)) { const a = Math.random() * 6.28, d = 2 + Math.random() * 2.5; smoke(_v.set(pos.x + Math.sin(a) * d, flight.floor + 0.2, pos.z + Math.cos(a) * d), 0.3, 1, 0xd9d2c4, 0.28); }

    const blowing = !!craft.mouth && trigger && !falling;
    breathe(dt, blowing, at, hitRay);
    roarT = Math.max(0, roarT - dt);
    const s = Math.sin(flight.yaw), c = Math.cos(flight.yaw), along = vel.x * s + vel.z * c;
    let gaze = null;
    if (blowing) { const dx = at.x - pos.x, dy = at.y - pos.y - 2.4, dz = at.z - pos.z, a = Math.atan2(dx, dz) - flight.yaw; gaze = [Math.atan2(Math.sin(a), Math.cos(a)), Math.atan2(dy, Math.hypot(dx, dz))]; }
    craft.g.position.copy(pos); craft.g.rotation.set(flight.pitch, flight.yaw, flight.roll, 'YXZ');
    if (!craft.mouth && !flight.landed) craft.g.position.y += Math.sin(t * 1.9) * 0.05;
    craft.update(dt, t, { power: flight.power, landed: flight.landed, low: flight.height < 4, go: along / spec.top, climb: vel.y / spec.climb, turn: flight.spin / spec.turn, side: keys.side || 0, fire: blowing, gaze, roar: roarT > 0, turbo: boost, dead: falling > 0 });
    if (craft.seat) getPerson().update(dt, t);
    sound.hover(craft.kind, flight.power, Math.min(1.4, flight.speed / spec.top + Math.max(0, vel.y / spec.climb) * 0.4));
    if (boost && Math.random() < dt * 30) onShake(0.05);
    hud.speed(Math.round(flight.speed * 3.6), flight.speed / (spec.top * 1.4), nitro, boost);
    hud.height(Math.max(0, Math.round(flight.height)));
    return res;
  }
  // F in the air: it comes down on its own
  function land() { if (falling) return; if (flight.landed && !flight.onRoof) return; if (flight.landed) { warn(); return; } settle = true; hint(say('Landing… press any key to go on flying'), 4); }
  function warn() { hint(say('You can only get out on the ground: take off and land somewhere else'), 4); }

  // returns true when it has just been shot down
  function hurt(n) {
    if (!on || falling) return false;
    hp = Math.max(0, hp - n);
    if (hp > 0) return false;
    falling = 0.01; sound.blip(700, 90, 1.6, 'sawtooth', 0.16); if (craft.mouth) roar();
    return true;
  }
  // it is gone: there will be a new one on the pad
  function wreck() { gone = BACK; clear(); craft.g.visible = false; craft.live = false; }
  // also while you do not fly: the new one, and the one you left far away. seen(p): is it on the screen?
  function tick(dt, you, seen) {
    if (!port || on) return;
    if (gone > 0) { if ((gone -= dt) <= 0) home(); return; }
    if (hp < spec.hp && Math.hypot(pos.x - port.x, pos.z - port.z) < port.r) hp = Math.min(spec.hp, hp + dt * 45);
    if (Math.hypot(pos.x - port.x, pos.z - port.z) > 3 && pos.distanceTo(you) > 90 && !seen(pos)) home();
  }

  return {
    setup, enter, leave, update, tick, land, hurt, wreck, roar, near, canLeave,
    // the game ends or you travel: everything goes back to its place
    teardown() { if (!port) return; clear(); stopFire(); solids = null; home(); block = null; port = null; },
    quiet() { sound.hover(null); },
    get on() { return on; }, get pos() { return pos; }, get vel() { return vel; }, get flight() { return flight; }, get craft() { return craft; }, get spec() { return spec; }, get port() { return port; },
    get hp() { return hp; }, set hp(v) { hp = v; }, get life() { return spec ? hp / spec.hp : 1; }, get falling() { return falling > 0; }, get gone() { return gone > 0; }, get landing() { return settle; },
  };
}
