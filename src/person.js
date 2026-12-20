// Una persona low poly. Nunca un robot: el agente se identifica por el logo
// (Claude u OpenAI) en el pecho y por el color de la ropa.
// Cada persona sale distinta de su id: piel, peinado, barba, gafas, cascos, ropa y calzado.
import * as THREE from 'three';
import { COLORS, mat, rng, pick, hash, logoTexture } from './kit.js';

const SEAT_DROP = 0.48; // cuánto baja el cuerpo al sentarse

// geometrías compartidas por todas las personas
const G = {};
const geo = (k, make) => (G[k] ||= make());
const cyl = (rt, rb, h, seg = 7) => geo(`c${rt}${rb}${h}${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const bx = (w, h, d) => geo(`b${w}${h}${d}`, () => new THREE.BoxGeometry(w, h, d));
const ico = (r, d = 0) => geo(`i${r}${d}`, () => new THREE.IcosahedronGeometry(r, d));
const sph = (r, ws, hs, t0, t1) => geo(`s${r}${ws}${hs}${t0}${t1}`, () => new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, t0, t1));

const SHOES = [0xf4f4f5, 0x1f2937, 0x7c2d12, 0x334155, 0xe11d48, 0x0f766e];
const JACKETS = [0x1f2937, 0x374151, 0x3f3a52, 0x2c3e50, 0x5b4636];
const HOODIES = [0x374151, 0x1e293b, 0x6b7280, 0x3f3a52];
const FRAMES = [0x111111, 0x3b2a20, 0x6b7280];
const PHONES = [0x111827, 0xf4f4f5, 0x2563eb];

function part(g, color, { shadow = true, opts } = {}) {
  const m = new THREE.Mesh(g, typeof color === 'object' ? color : mat(color, opts));
  m.castShadow = shadow;
  return m;
}
const put = (parent, m, x, y, z) => { m.position.set(x, y, z); parent.add(m); return m; };

export function createPerson(id, provider, { small = false, shirt: shirtColor = null, logo = true, cap = null } = {}) {
  const r = rng(hash(id));
  const root = new THREE.Group();
  const body = new THREE.Group(); // lo que sube y baja al sentarse
  root.add(body);

  const skinC = pick(COLORS.skin, r);
  const skin = mat(skinC);
  const hairCol = pick(COLORS.hair, r);
  const shirt = shirtColor ?? (provider === 'codex' ? COLORS.codex : COLORS.claude);
  const pants = pick(COLORS.pants, r);
  const shoeC = pick(SHOES, r);
  // ropa: camiseta, sudadera o chaqueta abierta (la camiseta de dentro lleva el color del agente)
  const outfit = shirtColor != null ? (r() < 0.5 ? 'tee' : 'hoodie') : pick(['tee', 'tee', 'hoodie', 'jacket'], r);
  const top = outfit === 'jacket' ? pick(JACKETS, r) : outfit === 'hoodie' && shirtColor == null && r() < 0.35 ? pick(HOODIES, r) : shirt;
  const sleeve = top;

  // --- cadera y piernas (pivote en la cadera, rodilla y pie) ---
  put(body, part(bx(0.36, 0.17, 0.21), pants), 0, 0.92, 0);
  put(body, part(bx(0.37, 0.04, 0.22), 0x1f2937, { shadow: false }), 0, 1.0, 0); // cinturón
  const legs = [], knees = [];
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(0.095 * sx, 0.9, 0);
    put(hip, part(cyl(0.085, 0.07, 0.44), pants), 0, -0.22, 0);
    const knee = new THREE.Group();
    knee.position.y = -0.44;
    put(knee, part(cyl(0.068, 0.056, 0.38), pants), 0, -0.19, 0);
    // zapatilla: suela, empeine y puntera
    put(knee, part(bx(0.14, 0.035, 0.27), 0xf8fafc), 0, -0.42, 0.045);
    put(knee, part(bx(0.13, 0.075, 0.2), shoeC), 0, -0.37, 0.02);
    put(knee, part(bx(0.12, 0.05, 0.08), shoeC), 0, -0.385, 0.15);
    hip.add(knee);
    body.add(hip);
    legs.push(hip);
    knees.push(knee);
  }

  // --- torso ---
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.3, 3, 8), mat(top));
  torso.scale.set(1, 1, 0.66);
  torso.position.y = 1.22;
  torso.castShadow = true;
  body.add(torso);
  if (outfit === 'jacket') {
    // camiseta del agente asomando por delante, solapas y cremallera abierta
    put(body, part(bx(0.15, 0.4, 0.02), shirt, { shadow: false }), 0, 1.22, 0.128);
    for (const sx of [-1, 1]) {
      const lapel = put(body, part(bx(0.05, 0.2, 0.02), top, { shadow: false }), 0.085 * sx, 1.38, 0.13);
      lapel.rotation.z = 0.35 * sx;
    }
  } else if (outfit === 'hoodie') {
    // capucha a la espalda, cordones y bolsillo canguro
    const hood = put(body, part(geo('hood', () => new THREE.TorusGeometry(0.13, 0.055, 5, 10, Math.PI)), top), 0, 1.47, -0.07);
    hood.rotation.set(-0.5, 0, Math.PI);
    for (const sx of [-1, 1]) put(body, part(bx(0.012, 0.07, 0.012), 0xf1f5f9, { shadow: false }), 0.035 * sx, 1.41, 0.135);
    put(body, part(bx(0.24, 0.1, 0.02), top), 0, 1.06, 0.122);
  } else {
    // cuello redondo
    const collar = put(body, part(geo('collar', () => new THREE.TorusGeometry(0.075, 0.018, 4, 12)), top, { shadow: false }), 0, 1.48, 0.02);
    collar.rotation.x = Math.PI / 2;
  }

  // logo en el pecho y en la espalda
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTexture(provider), transparent: true });
  const badge = new THREE.Mesh(geo('badge', () => new THREE.PlaneGeometry(0.15, 0.15)), logoMat);
  badge.position.set(0, 1.27, 0.141);
  const badgeBack = badge.clone();
  badgeBack.position.z = -0.141;
  badgeBack.rotation.y = Math.PI;
  if (logo) body.add(badge, badgeBack);

  // --- cuello y cabeza ---
  put(body, part(cyl(0.055, 0.065, 0.12), skin), 0, 1.5, 0);
  const headG = new THREE.Group();
  headG.position.y = 1.63;
  const head = part(sph(0.155, 14, 11, 0, Math.PI), skin);
  head.scale.set(1, 1.1, 1.02);
  headG.add(head);
  for (const sx of [-1, 1]) {
    put(headG, part(ico(0.035), skin), 0.152 * sx, 0, -0.005).scale.set(0.6, 1, 0.9); // orejas
    put(headG, part(bx(0.03, 0.036, 0.02), 0x1b1b1b, { shadow: false }), 0.055 * sx, 0.02, 0.15); // ojos
    put(headG, part(bx(0.012, 0.012, 0.01), 0xffffff, { shadow: false }), 0.062 * sx, 0.03, 0.161); // brillo
    const brow = put(headG, part(bx(0.05, 0.012, 0.015), hairCol, { shadow: false }), 0.056 * sx, 0.068, 0.148);
    brow.rotation.z = -0.12 * sx;
  }
  put(headG, part(bx(0.032, 0.05, 0.04), skin, { shadow: false }), 0, -0.012, 0.162); // nariz
  put(headG, part(bx(0.055, 0.012, 0.01), 0x8a3b3b, { shadow: false }), 0, -0.07, 0.15); // boca

  // peinado
  const hm = mat(hairCol);
  const style = cap != null ? -1 : Math.floor(r() * 6);
  const capHair = (k = 0.52) => { const h = put(headG, part(sph(0.168, 14, 7, 0, Math.PI * k), hm), 0, 0.02, -0.012); h.rotation.x = -0.22; h.scale.set(1, 1.08, 1.02); return h; };
  if (style === 0) { capHair(); put(headG, part(bx(0.29, 0.14, 0.08), hm), 0, -0.02, -0.12); }
  else if (style === 1) { capHair(); const f = put(headG, part(bx(0.2, 0.05, 0.07), hm), 0.04, 0.12, 0.12); f.rotation.set(0.5, 0, -0.25); }
  else if (style === 2) { capHair(0.56); put(headG, part(bx(0.3, 0.36, 0.08), hm), 0, -0.1, -0.12); for (const sx of [-1, 1]) put(headG, part(bx(0.05, 0.28, 0.16), hm), 0.15 * sx, -0.05, -0.04); }
  else if (style === 3) { capHair(); put(headG, part(ico(0.075), hm), 0, 0.12, -0.15); }
  else if (style === 4) { for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; put(headG, part(ico(0.075), hm), Math.cos(a) * 0.12, 0.1 + (i % 2) * 0.03, Math.sin(a) * 0.1 - 0.03); } put(headG, part(ico(0.09), hm), 0, 0.17, -0.02); }
  else if (style === 5) { const b = capHair(0.48); b.scale.set(0.96, 1.02, 0.98); }
  // barba
  if (style !== 2 && cap == null && r() < 0.3) {
    const beard = put(headG, part(sph(0.158, 10, 5, Math.PI * 0.55, Math.PI * 0.45), hm), 0, -0.01, 0.01);
    beard.scale.set(1, 1.1, 1.05);
  }
  // gafas
  if (r() < 0.3) {
    const fm = pick(FRAMES, r);
    for (const sx of [-1, 1]) put(headG, part(bx(0.07, 0.05, 0.012), mat(0x0b1020, { transparent: true, opacity: 0.55 }), { shadow: false }), 0.058 * sx, 0.02, 0.166);
    put(headG, part(bx(0.2, 0.014, 0.014), fm, { shadow: false }), 0, 0.045, 0.168);
    put(headG, part(bx(0.04, 0.01, 0.01), fm, { shadow: false }), 0, 0.025, 0.17);
  }
  // cascos
  if (cap == null && r() < 0.22) {
    const pc = pick(PHONES, r);
    const band = put(headG, part(geo('band', () => new THREE.TorusGeometry(0.17, 0.016, 4, 14, Math.PI)), pc, { shadow: false }), 0, 0.02, 0);
    band.rotation.y = Math.PI / 2;
    for (const sx of [-1, 1]) put(headG, part(cyl(0.055, 0.055, 0.04, 10), pc), 0.165 * sx, 0, 0).rotation.z = Math.PI / 2;
  }
  if (cap != null) {
    // gorra (la lleva el jugador, para distinguirlo)
    put(headG, part(sph(0.178, 12, 6, 0, Math.PI / 2), cap), 0, 0.035, 0);
    put(headG, part(bx(0.2, 0.025, 0.16), cap), 0, 0.045, 0.2);
    put(headG, part(bx(0.29, 0.09, 0.08), hairCol), 0, -0.04, -0.12);
  }
  body.add(headG);

  // --- brazos: pivote en el hombro, codo y mano ---
  const arms = [], elbows = [];
  for (const sx of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(0.255 * sx, 1.42, 0);
    put(sh, part(sph(0.064, 8, 6, 0, Math.PI), sleeve), 0, -0.03, 0); // hombro redondeado
    put(sh, part(cyl(0.06, 0.054, 0.28), sleeve), 0, -0.14, 0);
    const el = new THREE.Group();
    el.position.y = -0.28;
    put(el, part(cyl(0.05, 0.044, 0.24), outfit === 'tee' ? skin : sleeve), 0, -0.12, 0);
    if (outfit !== 'tee') put(el, part(cyl(0.052, 0.052, 0.04), outfit === 'jacket' ? 0x111827 : sleeve), 0, -0.22, 0);
    put(el, part(ico(0.052), skin), 0, -0.28, 0.01).scale.set(0.9, 1.1, 0.8);
    sh.add(el);
    body.add(sh);
    arms.push(sh);
    elbows.push(el);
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
      let bodyY = 0, legX = [0, 0], kneeX = [0, 0], armX = [0, 0], armZ = [0.06, -0.06], elbowX = [-0.15, -0.15], headX = 0, headY = 0, lean = 0;

      if (this.pose === 'walk') {
        const w = Math.sin(T * 9);
        legX = [w * 0.6, -w * 0.6];
        kneeX = [Math.max(0, -Math.cos(T * 9)) * 0.9, Math.max(0, Math.cos(T * 9)) * 0.9];
        armX = [-w * 0.5, w * 0.5];
        elbowX = [-0.35 - Math.max(0, w) * 0.4, -0.35 - Math.max(0, -w) * 0.4];
        bodyY = Math.abs(Math.cos(T * 9)) * 0.045;
        lean = 0.05;
        headY = Math.sin(T * 4.5) * 0.05;
      } else if (this.pose === 'sit') {
        bodyY = -SEAT_DROP;
        legX = [-1.5, -1.5];
        kneeX = [1.45, 1.45];
        if (this.action === 'typing') {
          armX = [-0.55 + Math.sin(T * 14) * 0.04, -0.55 + Math.cos(T * 15) * 0.04];
          elbowX = [-1.05 + Math.sin(T * 17) * 0.08, -1.05 + Math.cos(T * 16) * 0.08];
          armZ = [-0.12, 0.12];
          headX = 0.14 + Math.sin(T * 0.7) * 0.03;
          headY = Math.sin(T * 0.4) * 0.15;
          lean = 0.08;
        } else if (this.action === 'hand') {
          armX = [-0.45, -2.9 + Math.sin(T * 6) * 0.1];
          elbowX = [-1.0, -0.15 + Math.sin(T * 6) * 0.25];
          armZ = [-0.1, 0.2 + Math.sin(T * 6) * 0.2];
          headX = -0.18;
          bodyY += Math.abs(Math.sin(T * 3)) * 0.03;
        } else {
          armX = [-0.3, -0.3];
          elbowX = [-0.95, -0.95];
          armZ = [-0.05, 0.05];
          headX = -0.05;
          headY = Math.sin(T * 0.3) * 0.5;
          lean = -0.06;
        }
      } else {
        // de pie: respira y mira alrededor
        bodyY = Math.sin(T * 1.6) * 0.006;
        armZ = [0.08 + Math.sin(T * 1.6) * 0.01, -0.08 - Math.sin(T * 1.6) * 0.01];
        elbowX = [-0.18, -0.18];
        headY = Math.sin(T * 0.5) * 0.3;
      }

      lerp(this.body.position, 'y', bodyY);
      lerp(this.body.rotation, 'x', lean);
      for (let i = 0; i < 2; i++) {
        lerp(this.legs[i].rotation, 'x', legX[i]);
        lerp(knees[i].rotation, 'x', kneeX[i]);
        lerp(this.arms[i].rotation, 'x', armX[i]);
        lerp(this.arms[i].rotation, 'z', armZ[i]);
        lerp(elbows[i].rotation, 'x', elbowX[i]);
      }
      lerp(this.headG.rotation, 'x', headX);
      lerp(this.headG.rotation, 'y', headY);
    },
  };
  return person;
}
