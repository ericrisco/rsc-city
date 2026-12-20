// Una persona low poly. Nunca un robot: el agente se identifica por el logo
// (Claude u OpenAI) en el pecho y por el color de la camiseta.
import * as THREE from 'three';
import { COLORS, mat, box, rng, pick, hash, logoTexture } from './kit.js';

const SEAT_DROP = 0.48; // cuánto baja el cuerpo al sentarse

export function createPerson(id, provider, { small = false, shirt: shirtColor = null, logo = true, cap = null } = {}) {
  const r = rng(hash(id));
  const root = new THREE.Group();
  const body = new THREE.Group(); // lo que sube y baja al sentarse
  root.add(body);

  const skin = mat(pick(COLORS.skin, r));
  const hairCol = pick(COLORS.hair, r);
  const shirt = shirtColor ?? (provider === 'codex' ? COLORS.codex : COLORS.claude);
  const pants = pick(COLORS.pants, r);

  // piernas
  const legs = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(0.1 * sx, 0.88, 0);
    const leg = box(0.15, 0.82, 0.17, pants);
    leg.position.y = -0.41;
    const shoe = box(0.16, 0.08, 0.26, COLORS.dark);
    shoe.position.set(0, -0.84, 0.04);
    hip.add(leg, shoe);
    body.add(hip);
    legs.push(hip);
  }

  // torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.32, 3, 7), mat(shirt));
  torso.scale.set(1, 1, 0.68);
  torso.position.y = 1.2;
  torso.castShadow = true;
  body.add(torso);

  // logo en el pecho y en la espalda
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTexture(provider), transparent: true });
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), logoMat);
  badge.position.set(0, 1.27, 0.141);
  const badgeBack = badge.clone();
  badgeBack.position.z = -0.141;
  badgeBack.rotation.y = Math.PI;
  if (logo) body.add(badge, badgeBack);

  // cabeza
  const headG = new THREE.Group();
  headG.position.y = 1.6;
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), skin);
  head.castShadow = true;
  const hairStyle = Math.floor(r() * 3);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 8, 6, 0, Math.PI * 2, 0, Math.PI * (hairStyle === 2 ? 0.62 : 0.5)),
    mat(hairCol),
  );
  hair.position.set(0, 0.015, -0.01);
  hair.rotation.x = -0.18;
  hair.castShadow = true;
  headG.add(head, hair);
  if (hairStyle === 1) {
    const bun = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 0), mat(hairCol));
    bun.position.set(0, 0.12, -0.13);
    headG.add(bun);
  }
  for (const sx of [-1, 1]) {
    const eye = box(0.028, 0.034, 0.02, 0x1b1b1b);
    eye.castShadow = false;
    eye.position.set(0.055 * sx, 0.01, 0.148);
    headG.add(eye);
  }
  if (cap != null) {
    // gorra (la lleva el jugador, para distinguirlo)
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.178, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(cap));
    crown.position.y = 0.03;
    const visor = box(0.2, 0.025, 0.16, cap);
    visor.position.set(0, 0.04, 0.2);
    headG.add(crown, visor);
    hair.visible = false;
  }
  body.add(headG);

  // brazos (el pivote está en el hombro)
  const arms = [];
  for (const sx of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(0.26 * sx, 1.42, 0);
    const arm = box(0.1, 0.52, 0.11, shirt);
    arm.position.y = -0.24;
    const hand = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), skin);
    hand.position.y = -0.53;
    sh.add(arm, hand);
    body.add(sh);
    arms.push(sh);
  }

  const s = small ? 1.0 : 1.25;
  root.scale.setScalar(s);
  root.traverse((o) => { o.userData.personId = id; });

  const person = {
    id, provider, root, body, legs, arms, headG,
    pose: 'stand', // stand | sit | walk
    action: 'idle', // typing | hand | idle
    handColor: null,
    phase: r() * 10,
    walkSpeed: 1.6 + r() * 0.4,
    path: null,
    onArrive: null,
    setPose(pose, action = 'idle') {
      this.pose = pose;
      this.action = action;
    },
    walkTo(points, onArrive) {
      this.path = points.map((p) => p.clone());
      this.onArrive = onArrive;
      this.setPose('walk');
    },
    update(dt, t) {
      const T = t + this.phase;
      // movimiento por un camino
      if (this.path && this.path.length) {
        const target = this.path[0];
        const pos = this.root.position;
        const dx = target.x - pos.x, dz = target.z - pos.z;
        const dy = target.y - pos.y;
        const dist = Math.hypot(dx, dz);
        const step = this.walkSpeed * dt;
        if (dist <= step) {
          pos.set(target.x, target.y, target.z);
          this.path.shift();
          if (!this.path.length) {
            this.path = null;
            const cb = this.onArrive;
            this.onArrive = null;
            cb?.();
          }
        } else {
          pos.x += (dx / dist) * step;
          pos.z += (dz / dist) * step;
          pos.y += dy * Math.min(1, step / dist);
          const yaw = Math.atan2(dx, dz);
          let d = yaw - this.root.rotation.y;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          this.root.rotation.y += d * Math.min(1, dt * 12);
        }
      }

      const k = Math.min(1, dt * 10);
      const lerp = (o, key, v) => { o[key] += (v - o[key]) * k; };
      let bodyY = 0, legX = [0, 0], armX = [0, 0], armZ = [0, 0], headX = 0, headY = 0;

      if (this.pose === 'walk') {
        const w = Math.sin(T * 9);
        legX = [w * 0.55, -w * 0.55];
        armX = [-w * 0.45, w * 0.45];
        bodyY = Math.abs(Math.cos(T * 9)) * 0.04;
      } else if (this.pose === 'sit') {
        bodyY = -SEAT_DROP;
        legX = [-1.45, -1.45];
        if (this.action === 'typing') {
          armX = [-1.15 + Math.sin(T * 14) * 0.06, -1.15 + Math.cos(T * 15) * 0.06];
          armZ = [-0.12, 0.12];
          headX = 0.12 + Math.sin(T * 0.7) * 0.03;
          headY = Math.sin(T * 0.4) * 0.15;
        } else if (this.action === 'hand') {
          armX = [-0.9, -2.85 + Math.sin(T * 6) * 0.1];
          armZ = [-0.1, 0.25 + Math.sin(T * 6) * 0.2];
          headX = -0.15;
          bodyY += Math.abs(Math.sin(T * 3)) * 0.03;
        } else {
          armX = [-0.55, -0.55];
          armZ = [-0.05, 0.05];
          headX = -0.05;
          headY = Math.sin(T * 0.3) * 0.5;
        }
      } else {
        armZ = [-0.06, 0.06];
        headY = Math.sin(T * 0.5) * 0.3;
      }

      lerp(this.body.position, 'y', bodyY);
      lerp(this.legs[0].rotation, 'x', legX[0]);
      lerp(this.legs[1].rotation, 'x', legX[1]);
      lerp(this.arms[0].rotation, 'x', armX[0]);
      lerp(this.arms[1].rotation, 'x', armX[1]);
      lerp(this.arms[0].rotation, 'z', armZ[0]);
      lerp(this.arms[1].rotation, 'z', armZ[1]);
      lerp(this.headG.rotation, 'x', headX);
      lerp(this.headG.rotation, 'y', headY);
    },
  };
  return person;
}
