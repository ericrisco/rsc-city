// Your weapons on foot: which one is in your hands, when it fires and what flies out of it. The rules of the
// ammunition are in ammo.js, the models in guns.js, and who gets hurt is decided by play.js (hitRay, explode).
import * as THREE from 'three';
import { neon } from '../kit.js';
import { createAmmo } from './ammo.js';
import { makeAK, makeBazooka, makeRocket } from './guns.js';

const TRACERS = 48, SHELLS = 28;
const tracerGeo = new THREE.BoxGeometry(0.035, 0.035, 1);
const shellGeo = new THREE.CylinderGeometry(0.012, 0.014, 0.05, 6);
const brass = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.8, roughness: 0.3 });

export function createArsenal({ scene, r, sound, hitRay, explode, smoke, impact, onShake, onHeat, onKick, groundY }) {
  const ammo = createAmmo();
  const models = { ak: makeAK(), bazooka: makeBazooka() };
  const rockets = [];
  let owner = null; // the person that holds them
  let flashT = 0;
  const _d = new THREE.Vector3(), _o = new THREE.Vector3(), _u = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Vector3();

  // tracers and shells: a fixed number of them, so that a burst creates nothing
  const tracers = Array.from({ length: TRACERS }, () => { const m = new THREE.Mesh(tracerGeo, neon(0xffd27a, 3)); m.visible = false; m.frustumCulled = false; scene.add(m); return { m, dir: new THREE.Vector3(), left: 0 }; });
  const shells = Array.from({ length: SHELLS }, () => { const m = new THREE.Mesh(shellGeo, brass); m.visible = false; scene.add(m); return { m, v: new THREE.Vector3(), life: 0, floor: 0 }; });
  let ti = 0, si = 0;
  function tracer(from, dir, len, mat) {
    const t = tracers[ti = (ti + 1) % TRACERS];
    t.m.material = mat || neon(0xffd27a, 3);
    t.m.position.copy(from).addScaledVector(dir, Math.min(0.6, len / 2));
    t.m.lookAt(_u.copy(t.m.position).add(dir));
    t.m.scale.z = Math.min(2.4, Math.max(0.2, len));
    t.dir.copy(dir); t.left = len; t.m.visible = true;
  }
  function shell(at, right) {
    const s = shells[si = (si + 1) % SHELLS];
    s.m.position.copy(at); s.m.visible = true; s.life = 1.6;
    s.floor = groundY(at.x, at.z) + 0.02;
    s.v.copy(right).multiplyScalar(1.6 + r()).setY(2 + r() * 1.2);
  }

  // puts the current weapon in the hands of the person (also after changing the person)
  function hold(person) {
    owner = person;
    if (!person) return;
    const id = ammo.now.id;
    if (models[id]) person.carry(models[id]); else person.hold(id === 'pistol' ? 'gun' : null);
  }
  function drop() { owner?.hold(null); owner = null; }

  // spread around a direction
  function scatter(dir, a) {
    if (a <= 0) return dir;
    _u.set(-dir.z, 0, dir.x).normalize(); _s.crossVectors(_u, dir);
    const ang = r() * Math.PI * 2, k = Math.sqrt(r()) * a;
    return dir.addScaledVector(_u, Math.cos(ang) * k).addScaledVector(_s, Math.sin(ang) * k).normalize();
  }

  // eye: where the shot starts for the walls (your chest); at: the point under the crosshair
  function shoot(eye, at, { steady = 1 } = {}) {
    const a = ammo.now, g = models[a.id];
    _d.copy(at).sub(eye);
    const want = _d.length();
    _d.normalize();
    scatter(_d, ammo.spread * steady);
    if (g) g.userData.muzzle.getWorldPosition(_o); else _o.copy(eye).addScaledVector(_d, 0.7);
    if (a.rocket) {
      const m = makeRocket();
      m.position.copy(eye).addScaledVector(_d, 0.9);
      m.lookAt(_u.copy(m.position).add(_d));
      scene.add(m);
      rockets.push({ m, dir: _d.clone(), left: Math.min(want, a.range), speed: 34, far: want >= a.range - 1 });
      smoke(_m.copy(_o).addScaledVector(_d, -1.3), 0.26, 4, 0xd3d6db, 0.5); // the blast out of the back
      sound.launch(); onShake(0.3);
    } else {
      // to the pointer and no further: that is where the bullet ends, unless something is in the way
      const range = Math.min(want + 0.4, a.range);
      const hit = hitRay(eye, _d, range);
      const L = hit ? hit.dist : range;
      _m.copy(eye).addScaledVector(_d, L); // where it ends
      const line = _u.copy(_m).sub(_o), len = line.length();
      if (len > 0.5) { _s.copy(line).divideScalar(len); tracer(_o.clone(), _s.clone(), len); }
      hit?.apply?.(_d.clone(), a.dmg);
      impact(_m, hit?.kind);
      _s.set(-_d.z, 0, _d.x);
      shell(_o.addScaledVector(_d, -0.55), _s);
      sound.shot(a.id); onShake(a.id === 'ak' ? 0.05 : 0.07);
    }
    if (g) { g.userData.flash.visible = true; g.userData.flash.rotation.z = r() * 3; flashT = 0.045; owner?.recoil(a.rocket ? 1.6 : 0.6); } else owner?.shoot?.();
    if (g?.userData.head) g.userData.head.visible = false;
    onKick(a.id === 'ak' ? 0.006 : a.rocket ? 0.05 : 0.012);
    onHeat(a.heat);
  }

  function update(dt, { trigger, eye, at, steady }) {
    const ev = ammo.step(dt, !!trigger && !!at);
    if (ev === 'shot') shoot(eye, at, { steady });
    else if (ev === 'empty') sound.click();
    else if (ev === 'reload') sound.reload(ammo.now.reload);
    else if (ev === 'loaded' && models.bazooka.userData.head) models.bazooka.userData.head.visible = ammo.now.id !== 'bazooka' || ammo.stock.mag > 0;
    if (flashT > 0 && (flashT -= dt) <= 0) for (const g of Object.values(models)) g.userData.flash.visible = false;
    for (const t of tracers) {
      if (!t.m.visible) continue;
      const step = 230 * dt;
      if (step >= t.left) { t.m.visible = false; continue; }
      t.m.position.addScaledVector(t.dir, step); t.left -= step;
    }
    for (const s of shells) {
      if (!s.m.visible) continue;
      s.life -= dt; s.v.y -= 14 * dt;
      s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += dt * 14; s.m.rotation.z += dt * 9;
      if (s.m.position.y < s.floor) { s.m.position.y = s.floor; s.v.y = Math.abs(s.v.y) * 0.3; s.v.x *= 0.5; s.v.z *= 0.5; }
      if (s.life <= 0) s.m.visible = false;
    }
    for (let i = rockets.length - 1; i >= 0; i--) {
      const k = rockets[i];
      k.speed = Math.min(95, k.speed + 170 * dt);
      let step = Math.min(k.left, k.speed * dt);
      const hit = hitRay(k.m.position, k.dir, step + 0.3);
      const boom = !!hit || (k.left <= step && !k.far) || k.left <= 0.01;
      if (hit) step = Math.max(0, Math.min(step, hit.dist - 0.4)); // on this side of the wall
      k.m.position.addScaledVector(k.dir, step); k.left -= step;
      k.m.rotateZ(dt * 9);
      k.m.userData.fire.scale.y = 0.7 + r() * 0.7;
      if (r() < dt * 70) smoke(_m.copy(k.m.position).addScaledVector(k.dir, -0.9), 0.15, 1, 0xc4c8ce, 0.55);
      if (boom) { scene.remove(k.m); rockets.splice(i, 1); explode(k.m.position.clone(), 7.5, 1.15); }
    }
  }
  function reload() { if (ammo.reload()) { sound.reload(ammo.now.reload); return true; } return false; }
  function select(id) { if (!ammo.select(id)) return false; sound.draw(); hold(owner); return true; }
  function next(d) { ammo.next(d); sound.draw(); hold(owner); }
  function clear() { for (const k of rockets) scene.remove(k.m); rockets.length = 0; for (const x of [...tracers, ...shells]) x.m.visible = false; }
  function dispose() {
    drop(); clear();
    for (const t of tracers) scene.remove(t.m);
    for (const s of shells) scene.remove(s.m);
  }
  return { ammo, models, hold, drop, update, reload, select, next, tracer, clear, dispose, get rockets() { return rockets; }, refill() { ammo.refill(); models.bazooka.userData.head.visible = true; } };
}
