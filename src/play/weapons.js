// Weapons of the vehicle you drive: a turret with a twin machine gun and a cannon.
// The turret aims where the camera looks (drag the mouse to aim sideways).
// Machine gun: instant shots with tracers. Cannon: a shell that explodes and throws everything into the air.
import * as THREE from 'three';
import { neon } from '../kit.js';

const MG_RATE = 0.075, MG_RANGE = 70, MG_SPREAD = 0.025;
const CANNON_CD = 1.1, SHELL_SPEED = 75, BLAST_R = 7;

const steel = new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.7, roughness: 0.35 });
const dark = new THREE.MeshStandardMaterial({ color: 0x15171b, metalness: 0.6, roughness: 0.5 });
const olive = new THREE.MeshStandardMaterial({ color: 0x4b5320, metalness: 0.3, roughness: 0.6 });
const tracerGeo = new THREE.BoxGeometry(0.05, 0.05, 2.6);
const shellGeo = new THREE.SphereGeometry(0.16, 8, 6);
const fireGeo = new THREE.IcosahedronGeometry(1, 1);
const smokeGeo = new THREE.IcosahedronGeometry(1, 0);
const flashGeo = new THREE.ConeGeometry(0.16, 0.6, 6);
const ringGeo = new THREE.RingGeometry(0.78, 1, 40), burnGeo = new THREE.CircleGeometry(1, 9);
const burnMat = new THREE.MeshBasicMaterial({ color: 0x0a0908, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });

function makeTurret() {
  const t = new THREE.Group(); // turns on Y (aiming)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.16, 10), dark);
  t.add(base);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.7), olive);
  body.position.set(0, 0.22, 0);
  t.add(body);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.32, 0.06), olive);
  shield.position.set(0, 0.3, 0.38);
  shield.rotation.x = -0.25;
  t.add(shield);
  // cannon (centre)
  const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1.3, 10), steel);
  cannon.rotation.x = Math.PI / 2;
  cannon.position.set(0, 0.26, 0.95);
  t.add(cannon);
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 8), dark);
  brake.rotation.x = Math.PI / 2;
  brake.position.set(0, 0.26, 1.62);
  t.add(brake);
  // machine guns on the sides
  const mgTips = [];
  for (const s of [-1, 1]) {
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.34), dark);
    box.position.set(s * 0.4, 0.3, 0.3);
    t.add(box);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.75, 6), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(s * 0.4, 0.3, 0.82);
    t.add(barrel);
    const ammo = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.2), olive);
    ammo.position.set(s * 0.52, 0.22, 0.24);
    t.add(ammo);
    const tip = new THREE.Object3D();
    tip.position.set(s * 0.4, 0.3, 1.22);
    t.add(tip);
    const fl = new THREE.Mesh(flashGeo, neon(0xffc861, 4, 0.9));
    fl.rotation.x = Math.PI / 2;
    fl.position.z = 0.25;
    fl.visible = false;
    tip.add(fl);
    mgTips.push({ tip, fl });
  }
  const cTip = new THREE.Object3D();
  cTip.position.set(0, 0.26, 1.75);
  t.add(cTip);
  const cFlash = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.2, 8), neon(0xffa040, 4, 0.9));
  cFlash.rotation.x = Math.PI / 2;
  cFlash.position.z = 0.55;
  cFlash.visible = false;
  cTip.add(cFlash);
  t.traverse((o) => { if (o.isMesh && o.material.toneMapped !== false) o.castShadow = true; });
  return { t, cannon, mgTips, cTip, cFlash };
}

export function createWeapons({ scene, r, sfx, onShake, hitRay, solidAt, blast, groundY }) {
  let turret = null, host = null;
  let mgCd = 0, cannonCd = 0, recoil = 0, side = 0;
  const vfx = []; // tracers, shells, fire, smoke
  const _o = new THREE.Vector3(), _d = new THREE.Vector3();

  // hidden: the shots leave from there and there is no gun to be seen (the mouth of a dragon)
  function mount(mesh, { hidden = null } = {}) {
    unmount();
    host = mesh;
    turret = makeTurret();
    const at = hidden || mesh.userData.mount;
    turret.t.visible = !hidden;
    if (at) at.add(turret.t);
    else {
      const box = new THREE.Box3().setFromObject(mesh);
      turret.t.position.set(0, box.max.y - mesh.position.y - 0.02, -0.1);
      mesh.add(turret.t);
    }
    turret.t.scale.setScalar(at ? 0.85 : 1);
    sfx.blip(300, 900, 0.18, 'square', 0.12);
  }
  function unmount() {
    turret?.t.parent?.remove(turret.t);
    turret = null; host = null;
  }

  // aims the turret (world yaw)
  function aim(worldYaw, dt) {
    if (!turret || !host) return;
    const parentYaw = host.rotation.y;
    let want = worldYaw - parentYaw;
    let cur = turret.t.rotation.y;
    let d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
    turret.t.rotation.y = cur + d * Math.min(1, dt * 10);
  }
  function muzzle(obj, out) { obj.getWorldPosition(out); return out; }
  // if there is a crosshair (the mouse pointer), it shoots right at it
  let aimPoint = null;
  const _tp = new THREE.Vector3();
  // with a crosshair, the direction is 3D (downwards too) and aimDist says where the shot ends
  let aimDist = 0;
  function forward(out, from) {
    if (aimPoint && from) {
      out.copy(aimPoint).sub(from);
      aimDist = out.length();
      if (aimDist > 0.5) return out.divideScalar(aimDist);
    }
    aimDist = 0;
    turret.t.getWorldDirection(out); out.y = 0; return out.normalize();
  }

  function fireMG() {
    const m = turret.mgTips[side]; side = 1 - side;
    muzzle(m.tip, _o);
    forward(_d, _o);
    const aimed = aimDist > 0;
    // small spread (smaller the closer you aim): bullets end at the pointer
    const spread = aimed ? Math.min(MG_SPREAD, 0.35 / Math.max(aimDist, 1)) : MG_SPREAD;
    _d.x += (r() - 0.5) * spread * 2; _d.z += (r() - 0.5) * spread * 2;
    if (!aimed) _d.y = (r() - 0.5) * 0.02;
    _d.normalize();
    const range = aimed ? aimDist + 0.2 : MG_RANGE;
    const hit = hitRay(_o, _d, range);
    const dist = hit ? hit.dist : range;
    // tracer
    const tr = new THREE.Mesh(tracerGeo, neon(0xffd27a, 3.2));
    tr.position.copy(_o).addScaledVector(_d, 1.3);
    tr.lookAt(tr.position.clone().add(_d));
    scene.add(tr);
    vfx.push({ kind: 'tracer', m: tr, dir: _d.clone(), left: dist, life: 0.4 });
    m.fl.visible = true; m.fl.rotation.z = r() * 6; m.fl.scale.setScalar(0.7 + r() * 0.6);
    vfx.push({ kind: 'flash', m: m.fl, life: 0.04 });
    hit?.apply?.(_d.clone(), 9);
    if (hit || aimed) spark(_o.clone().addScaledVector(_d, dist)); // impact where it ends: something hit or the ground at the pointer
    sfx.shot('mg');
  }

  function fireCannon() {
    muzzle(turret.cTip, _o);
    forward(_d, _o);
    const s = new THREE.Mesh(shellGeo, neon(0xffb347, 3));
    s.position.copy(_o);
    scene.add(s);
    if (aimDist > 0) {
      // straight to the pointer and it bursts right there (or earlier if it hits something)
      vfx.push({ kind: 'shell', m: s, v: _d.clone().multiplyScalar(SHELL_SPEED), life: 3, left: aimDist, target: aimPoint.clone() });
    } else vfx.push({ kind: 'shell', m: s, v: _d.clone().multiplyScalar(SHELL_SPEED).add(new THREE.Vector3(0, 2.5, 0)), life: 2.4 });
    turret.cFlash.visible = true;
    vfx.push({ kind: 'flash', m: turret.cFlash, life: 0.08 });
    recoil = 1;
    onShake(0.35);
    sfx.launch();
    smoke(_o, 0.5, 3);
  }

  function spark(p) {
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(smokeGeo, neon(0xffe08a, 3));
      m.scale.setScalar(0.06);
      m.position.copy(p);
      scene.add(m);
      vfx.push({ kind: 'bit', m, v: new THREE.Vector3((r() - 0.5) * 8, 2 + r() * 5, (r() - 0.5) * 8), life: 0.25 + r() * 0.2 });
    }
  }
  function smoke(p, size, n, color = 0x5b5f66, thick = 0.7) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(smokeGeo, new THREE.MeshStandardMaterial({ color, transparent: true, opacity: thick, roughness: 1, flatShading: true, depthWrite: false }));
      m.position.copy(p).add(new THREE.Vector3((r() - 0.5) * size * 2, r() * size, (r() - 0.5) * size * 2));
      m.scale.setScalar(size * (0.6 + r() * 0.5));
      scene.add(m);
      vfx.push({ kind: 'smoke', m, v: new THREE.Vector3((r() - 0.5) * 1.2, 1.4 + r() * 1.5, (r() - 0.5) * 1.2), life: 1.6 + r() * 1.2, max: 2.8, grow: size * 1.4, thick });
    }
  }

  // explosion: fireball, core, smoke, shrapnel, flash of light and a wave that throws everything
  // explosion lights: a fixed group that always lives in the scene (intensity 0 at rest).
  // Adding/removing lights changes the number of lights and forces recompiling all the
  // materials: that was the stutter of chained explosions.
  const blastLights = Array.from({ length: 4 }, () => {
    const l = new THREE.PointLight(0xff9a40, 0, 1, 2);
    scene.add(l);
    return { l, busy: 0 };
  });
  let nextLight = 0;
  function explode(p, R = BLAST_R, power = 1) {
    const ball = new THREE.Mesh(fireGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff7a1a).multiplyScalar(3), transparent: true, opacity: 1, toneMapped: false }));
    ball.position.copy(p); ball.position.y = Math.max(p.y, 0.8);
    scene.add(ball);
    vfx.push({ kind: 'fire', m: ball, life: 0.5, max: 0.5, size: R * 0.42 });
    const core = new THREE.Mesh(fireGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1a8).multiplyScalar(4), transparent: true, toneMapped: false }));
    core.position.copy(ball.position);
    scene.add(core);
    vfx.push({ kind: 'fire', m: core, life: 0.3, max: 0.3, size: R * 0.32 });
    const slot = blastLights[nextLight++ % blastLights.length];
    const light = slot.l;
    light.distance = R * 5;
    light.position.copy(ball.position).add(new THREE.Vector3(0, 1.5, 0));
    light.intensity = 80 * power;
    for (let j = vfx.length - 1; j >= 0; j--) if (vfx[j].m === light) vfx.splice(j, 1); // the reused light drops its previous effect
    vfx.push({ kind: 'light', m: light, life: 0.5, max: 0.5, base: 80 * power });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(smokeGeo, neon(pick2(r), 2.5));
      m.scale.setScalar(0.12 + r() * 0.1);
      m.position.copy(ball.position);
      scene.add(m);
      vfx.push({ kind: 'bit', m, v: new THREE.Vector3((r() - 0.5) * 22, 6 + r() * 12, (r() - 0.5) * 22), life: 0.8 + r() * 0.6, grav: true });
    }
    smoke(ball.position, R * 0.22, 9);
    onShake(Math.min(1.2, 0.6 * power + 0.3));
    sfx.boom(p, Math.min(1.2, power));
    wave(p, R);
    blast(p, R, power);
  }
  // the ring of the shock wave and the burnt circle it leaves on the ground (the oldest one is used again)
  const burns = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(burnGeo, burnMat); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m; });
  let burnI = 0;
  function wave(p, R) {
    const y = groundY(p.x, p.z);
    if (p.y - y > R * 0.8) return; // it burst in the air
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd9a0).multiplyScalar(1.6), transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, y + 0.12, p.z);
    scene.add(m);
    vfx.push({ kind: 'wave', m, life: 0.4, max: 0.4, size: R * 1.25 });
    const b = burns[burnI = (burnI + 1) % burns.length];
    b.position.set(p.x, y + 0.03, p.z); b.rotation.z = r() * 6; b.scale.setScalar(R * (0.42 + r() * 0.12)); b.visible = true;
  }
  const pick2 = (rr) => (rr() < 0.5 ? 0xff8a2a : 0xffd166);

  function update(dt, { mg, cannon, aimYaw, aimAt }) {
    mgCd -= dt; cannonCd -= dt;
    aimPoint = aimAt || null;
    if (turret) {
      if (aimPoint) {
        turret.t.getWorldPosition(_tp);
        aimYaw = Math.atan2(aimPoint.x - _tp.x, aimPoint.z - _tp.z);
      }
      aim(aimYaw, dt);
      if (mg && mgCd <= 0) { mgCd = MG_RATE; fireMG(); }
      // what you have just shot may have blown up your own vehicle, with the turret on it
      if (turret && cannon && cannonCd <= 0) { cannonCd = CANNON_CD; fireCannon(); }
      recoil = Math.max(0, recoil - dt * 5);
      if (turret) turret.cannon.position.z = 0.95 - recoil * 0.25;
    }
    for (let i = vfx.length - 1; i >= 0; i--) {
      const f = vfx[i];
      f.life -= dt;
      if (f.kind === 'tracer') {
        const step = Math.min(f.left, 240 * dt);
        f.m.position.addScaledVector(f.dir, step);
        f.left -= step;
        if (f.left <= 0) f.life = 0;
      } else if (f.kind === 'shell') {
        if (f.target) {
          // aimed shell: it goes straight and bursts on reaching the pointer's spot
          const step = Math.min(f.left, f.v.length() * dt);
          _d.copy(f.v).normalize();
          const hit = hitRay(f.m.position, _d, step + 0.6);
          if (hit && hit.dist <= step + 0.6) { f.m.position.addScaledVector(_d, Math.max(0, Math.min(step, hit.dist - 0.4))); f.life = 0; explode(f.m.position.clone()); }
          else {
            f.m.position.addScaledVector(_d, step);
            f.left -= step;
            if (r() < 0.6) smoke(f.m.position, 0.12, 1);
            if (f.left <= 0.01) { f.life = 0; explode(f.target.clone()); }
            else if (solidAt(f.m.position) || f.life <= 0) { f.life = 0; explode(f.m.position.clone()); }
          }
        } else {
          f.v.y -= 6 * dt;
          const step = f.v.length() * dt;
          _d.copy(f.v).normalize();
          const hit = hitRay(f.m.position, _d, step + 0.6);
          f.m.position.addScaledVector(f.v, dt);
          if (r() < 0.6) smoke(f.m.position, 0.12, 1);
          if (hit || f.m.position.y < 0.3 || solidAt(f.m.position) || f.life <= 0) {
            f.life = 0;
            explode(f.m.position.clone());
          }
        }
      } else if (f.kind === 'bit') {
        if (f.grav !== false) f.v.y -= 20 * dt;
        f.m.position.addScaledVector(f.v, dt);
      } else if (f.kind === 'smoke') {
        f.m.position.addScaledVector(f.v, dt);
        f.v.multiplyScalar(Math.exp(-0.6 * dt));
        const k = 1 - f.life / f.max;
        f.m.scale.setScalar(f.grow * (0.5 + k * 1.4));
        f.m.material.opacity = f.thick * Math.min(1, f.life / 0.8);
      } else if (f.kind === 'fire') {
        const k = 1 - f.life / f.max;
        f.m.scale.setScalar(f.size * (0.3 + Math.sqrt(k) * 1.1));
        f.m.material.opacity = Math.max(0, 1 - k * 1.1);
        f.m.rotation.y += dt * 2;
      } else if (f.kind === 'wave') {
        const k = 1 - f.life / f.max;
        f.m.scale.setScalar(f.size * (0.15 + Math.sqrt(k)));
        f.m.material.opacity = 0.7 * (1 - k);
      } else if (f.kind === 'light') {
        f.m.intensity = f.base * Math.max(0, f.life / f.max);
      }
      if (f.life <= 0) {
        if (f.kind === 'flash') f.m.visible = false;
        else if (f.kind === 'light') f.m.intensity = 0;
        else {
          scene.remove(f.m);
          if (f.kind !== 'light' && f.m.material && f.kind !== 'tracer' && f.kind !== 'bit') f.m.material.dispose();
        }
        vfx.splice(i, 1);
      }
    }
  }

  function dispose() {
    unmount();
    for (const f of vfx) { if (f.kind === 'flash') f.m.visible = false; else if (f.kind !== 'light') scene.remove(f.m); }
    vfx.length = 0;
    for (const b of blastLights) scene.remove(b.l);
    for (const b of burns) scene.remove(b);
  }

  return {
    mount, unmount, update, explode, smoke, dispose,
    get mounted() { return !!turret; },
    get cannonReady() { return Math.max(0, 1 - cannonCd / CANNON_CD); },
  };
}
