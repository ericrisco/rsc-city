// Armas del vehículo que conduces: torreta con ametralladora doble y cañón.
// La torreta apunta hacia donde mira la cámara (arrastra el ratón para apuntar a los lados).
// Ametralladora: disparos instantáneos con trazadoras. Cañón: proyectil que explota y lo lanza todo por los aires.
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

function makeTurret() {
  const t = new THREE.Group(); // gira en Y (apuntar)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.16, 10), dark);
  t.add(base);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.3, 0.7), olive);
  body.position.set(0, 0.22, 0);
  t.add(body);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.32, 0.06), olive);
  shield.position.set(0, 0.3, 0.38);
  shield.rotation.x = -0.25;
  t.add(shield);
  // cañón (centro)
  const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 1.3, 10), steel);
  cannon.rotation.x = Math.PI / 2;
  cannon.position.set(0, 0.26, 0.95);
  t.add(cannon);
  const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.18, 8), dark);
  brake.rotation.x = Math.PI / 2;
  brake.position.set(0, 0.26, 1.62);
  t.add(brake);
  // ametralladoras a los lados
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

export function createWeapons({ scene, r, sfx, onShake, hitRay, solidAt, blast }) {
  let turret = null, host = null;
  let mgCd = 0, cannonCd = 0, recoil = 0, side = 0;
  const vfx = []; // trazadoras, proyectiles, fuego, humo
  const _o = new THREE.Vector3(), _d = new THREE.Vector3();

  function mount(mesh) {
    unmount();
    host = mesh;
    turret = makeTurret();
    const at = mesh.userData.mount;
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

  // apunta la torreta (yaw del mundo)
  function aim(worldYaw, dt) {
    if (!turret || !host) return;
    const parentYaw = host.rotation.y;
    let want = worldYaw - parentYaw;
    let cur = turret.t.rotation.y;
    let d = Math.atan2(Math.sin(want - cur), Math.cos(want - cur));
    turret.t.rotation.y = cur + d * Math.min(1, dt * 10);
  }
  function muzzle(obj, out) { obj.getWorldPosition(out); return out; }
  // si hay punto de mira (el puntero del ratón), se dispara justo hacia él
  let aimPoint = null;
  const _tp = new THREE.Vector3();
  // con punto de mira, la dirección es 3D (también hacia abajo) y aimDist dice dónde acaba el disparo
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
    // dispersión pequeña (y menor cuanto más cerca apuntas): las balas acaban en el puntero
    const spread = aimed ? Math.min(MG_SPREAD, 0.35 / Math.max(aimDist, 1)) : MG_SPREAD;
    _d.x += (r() - 0.5) * spread * 2; _d.z += (r() - 0.5) * spread * 2;
    if (!aimed) _d.y = (r() - 0.5) * 0.02;
    _d.normalize();
    const range = aimed ? aimDist + 0.2 : MG_RANGE;
    const hit = hitRay(_o, _d, range);
    const dist = hit ? hit.dist : range;
    // trazadora
    const tr = new THREE.Mesh(tracerGeo, neon(0xffd27a, 3.2));
    tr.position.copy(_o).addScaledVector(_d, 1.3);
    tr.lookAt(tr.position.clone().add(_d));
    scene.add(tr);
    vfx.push({ kind: 'tracer', m: tr, dir: _d.clone(), left: dist, life: 0.4 });
    m.fl.visible = true; m.fl.rotation.z = r() * 6; m.fl.scale.setScalar(0.7 + r() * 0.6);
    vfx.push({ kind: 'flash', m: m.fl, life: 0.04 });
    if (hit) hit.apply(_d.clone());
    if (hit || aimed) spark(_o.clone().addScaledVector(_d, dist)); // impacto donde acaba: algo tocado o el suelo del puntero
    sfx.noise(0.06, 0.16, 1500 + r() * 600);
  }

  function fireCannon() {
    muzzle(turret.cTip, _o);
    forward(_d, _o);
    const s = new THREE.Mesh(shellGeo, neon(0xffb347, 3));
    s.position.copy(_o);
    scene.add(s);
    if (aimDist > 0) {
      // recto hasta el puntero y estalla justo allí (o antes si choca con algo)
      vfx.push({ kind: 'shell', m: s, v: _d.clone().multiplyScalar(SHELL_SPEED), life: 3, left: aimDist, target: aimPoint.clone() });
    } else vfx.push({ kind: 'shell', m: s, v: _d.clone().multiplyScalar(SHELL_SPEED).add(new THREE.Vector3(0, 2.5, 0)), life: 2.4 });
    turret.cFlash.visible = true;
    vfx.push({ kind: 'flash', m: turret.cFlash, life: 0.08 });
    recoil = 1;
    onShake(0.35);
    sfx.blip(160, 40, 0.45, 'sawtooth', 0.3);
    sfx.noise(0.35, 0.5, 300);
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
  function smoke(p, size, n) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(smokeGeo, new THREE.MeshStandardMaterial({ color: 0x5b5f66, transparent: true, opacity: 0.7, roughness: 1, flatShading: true, depthWrite: false }));
      m.position.copy(p).add(new THREE.Vector3((r() - 0.5) * size * 2, r() * size, (r() - 0.5) * size * 2));
      m.scale.setScalar(size * (0.6 + r() * 0.5));
      scene.add(m);
      vfx.push({ kind: 'smoke', m, v: new THREE.Vector3((r() - 0.5) * 1.2, 1.4 + r() * 1.5, (r() - 0.5) * 1.2), life: 1.6 + r() * 1.2, max: 2.8, grow: size * 1.4 });
    }
  }

  // explosión: bola de fuego, núcleo, humo, metralla, destello de luz y onda que lo lanza todo
  // luces de explosión: un grupo fijo que vive siempre en la escena (intensidad 0 en reposo).
  // Añadir/quitar luces cambia el número de luces y obliga a recompilar todos los
  // materiales: eso era el tirón de las explosiones en cadena.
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
    for (let j = vfx.length - 1; j >= 0; j--) if (vfx[j].m === light) vfx.splice(j, 1); // la luz reutilizada deja su efecto anterior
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
    sfx.blip(110, 28, 0.9, 'sawtooth', 0.35 * power);
    sfx.noise(1.1, 0.6 * power, 180);
    blast(p, R, power);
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
      if (cannon && cannonCd <= 0) { cannonCd = CANNON_CD; fireCannon(); }
      recoil = Math.max(0, recoil - dt * 5);
      turret.cannon.position.z = 0.95 - recoil * 0.25;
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
          // proyectil apuntado: va recto y estalla al llegar al punto del puntero
          const step = Math.min(f.left, f.v.length() * dt);
          _d.copy(f.v).normalize();
          const hit = hitRay(f.m.position, _d, step + 0.6);
          if (hit && hit.dist <= step + 0.6) { f.m.position.addScaledVector(_d, Math.min(step, hit.dist)); f.life = 0; explode(f.m.position.clone()); }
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
        f.m.material.opacity = 0.7 * Math.min(1, f.life / 0.8);
      } else if (f.kind === 'fire') {
        const k = 1 - f.life / f.max;
        f.m.scale.setScalar(f.size * (0.3 + Math.sqrt(k) * 1.1));
        f.m.material.opacity = Math.max(0, 1 - k * 1.1);
        f.m.rotation.y += dt * 2;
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
  }

  return {
    mount, unmount, update, explode, smoke, dispose,
    get mounted() { return !!turret; },
    get cannonReady() { return Math.max(0, 1 - cannonCd / CANNON_CD); },
  };
}
