// Personas de RSC City (v5): personajes 3D realistas con esqueleto y animaciones de verdad
// (Quaternius «Ultimate Modular Men/Women», CC0) y una capa procedimental encima: zancada
// ajustada a la velocidad (los pies no patinan), inclinación en curvas y acelerones, respiración,
// mirar alrededor, gestos al esperar, sentarse a teclear, saludar, montar a caballo, empuñar
// espada o pistola, disparar, recibir un tiro, morir y partirse en dos.
//
// Todo lo propio del paquete de modelos vive en people/families.js. Nunca un robot: el agente
// se identifica por el logo (Claude u OpenAI) en el pecho y el color de la ropa.
// Antes de crear la primera persona hay que esperar a `loadPeople()`.
import * as THREE from 'three';
import { COLORS, rng, pick, hash, logoTexture } from './kit.js';
import {
  loadPeople, peopleReady, cloneModel, cloneProp, cloneWeapon, tintedMaterial, assertReady,
  MODELS, MODEL_IDS, ROLE_MODELS, POOLS, AGENT_POOLS, findBone,
} from './people/library.js';

export { loadPeople, peopleReady };

const PI = Math.PI;
const SEAT_Y = 0.455; // altura de la articulación de la cadera sentado (unidades de persona)
const FADE = 0.25; // fundido entre animaciones (s)

// ---------------------------------------------------------------------------------------
// Looks: { model, tint, glasses, bag }
// ---------------------------------------------------------------------------------------
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const num = (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16) || 0);
const TINTS = [0xd97757, 0x10a37f, 0x111827, 0xf4f4f5, 0x1e3a8a, 0x2563eb, 0x38bdf8, 0x0f766e, 0x16a34a, 0x84cc16, 0xfacc15, 0xf97316, 0xdc2626, 0xbe185d, 0xa855f7, 0x5b4636];
const ch = (id, label) => ({ id, label });
export const KIND_LABELS = { office: 'Oficina', citizen: 'Ciudad', worker: 'Trabajo', guard: 'Seguridad', space: 'Espacio', medieval: 'Medieval' };

export const LOOK_OPTIONS = {
  model: { label: 'Personaje', choices: MODEL_IDS.map((id) => ({ ...ch(id, MODELS[id].label), kind: MODELS[id].kind, sex: MODELS[id].family === 'qf' ? 'f' : 'm' })) },
  tint: { label: 'Color de la ropa', colors: TINTS.map(hex), none: 'Original' },
  glasses: { label: 'Gafas', choices: [ch('none', 'Sin gafas'), ch('glasses', 'Gafas'), ch('sun', 'De sol')] },
  bag: { label: 'Maleta', toggle: true },
};

export const DEFAULT_PLAYER_LOOK = Object.freeze({ model: ROLE_MODELS.player, tint: null, glasses: 'none', bag: false });

const currentTheme = () => (typeof document !== 'undefined' && document.body?.dataset.style) || 'urban';
function pickModel(r, weights) {
  const count = {};
  for (const id of MODEL_IDS) count[MODELS[id].kind] = (count[MODELS[id].kind] || 0) + 1;
  let s = 0;
  const w = MODEL_IDS.map((id) => { const x = (weights[MODELS[id].kind] ?? 0) / count[MODELS[id].kind]; s += x; return x; });
  if (s <= 0) return ROLE_MODELS.fallback;
  let x = r() * s;
  for (let i = 0; i < w.length; i++) if ((x -= w[i]) <= 0) return MODEL_IDS[i];
  return MODEL_IDS[MODEL_IDS.length - 1];
}

// look al azar (determinista con la semilla); theme: 'urban' | 'space' | 'mars' | 'medieval'
export function randomLook(seed = Math.random() * 1e9, theme = currentTheme(), { agent = false } = {}) {
  const r = rng(typeof seed === 'number' ? Math.floor(seed) : hash(String(seed)));
  const pools = agent ? AGENT_POOLS : POOLS;
  const model = pickModel(r, pools[theme] || pools.urban);
  return {
    model,
    tint: r() < 0.5 ? null : hex(pick(TINTS, r)),
    glasses: r() < 0.9 ? 'none' : r() < 0.6 ? 'glasses' : 'sun',
    bag: r() < 0.04,
  };
}

// normaliza un look (y migra los de versiones anteriores: otro modelo, peinado, camiseta…)
export function normLook(look, seed = 'x') {
  const l = { ...DEFAULT_PLAYER_LOOK };
  if (!look || typeof look !== 'object') return l;
  if (MODELS[look.model]) l.model = look.model;
  else {
    const fem = ['bob', 'long', 'ponytail', 'bun'].includes(look.hair) || String(look.model || '').startsWith('female');
    const list = MODEL_IDS.filter((id) => ['citizen', 'office'].includes(MODELS[id].kind) && MODELS[id].family === (fem ? 'qf' : 'qm'));
    l.model = list.length ? list[hash(JSON.stringify(look) + seed) % list.length] : ROLE_MODELS.player;
    if (look.topColor && look.tint === undefined) look = { ...look, tint: look.topColor };
    if (look.backpack && look.bag === undefined) look = { ...look, bag: true };
  }
  l.tint = look.tint == null || look.tint === '' ? null : hex(num(look.tint));
  l.glasses = ['none', 'glasses', 'sun'].includes(look.glasses) ? look.glasses : 'none';
  l.bag = !!look.bag;
  return l;
}

// ---------------------------------------------------------------------------------------
// Velocidad natural de cada animación de paso (para que los pies no patinen)
// ---------------------------------------------------------------------------------------
const natCache = new Map();
function naturalSpeed(clip, legName, hipPerson) {
  const key = clip.uuid + legName;
  let a = natCache.get(key);
  if (a == null) {
    // ángulo total que barre el muslo (de delante a atrás) a lo largo del ciclo
    a = 0.6;
    const tr = clip.tracks.find((t) => t.name === legName + '.quaternion');
    if (tr) {
      const v = tr.values, q = new THREE.Quaternion(), p = new THREE.Quaternion();
      let lo = 0;
      for (let i = 0; i < v.length; i += 4) {
        q.set(v[i], v[i + 1], v[i + 2], v[i + 3]);
        for (let j = 0; j < i; j += 8) lo = Math.max(lo, q.angleTo(p.set(v[j], v[j + 1], v[j + 2], v[j + 3])));
      }
      a = lo;
    }
    natCache.set(key, a);
  }
  // V = 4·L·sin(a/2)/T: en medio ciclo, el pie apoyado recorre 2·L·sin(a/2)
  return (4 * hipPerson * Math.sin(Math.min(a / 2, 1.0))) / clip.duration || 1.5;
}

// ---------------------------------------------------------------------------------------
// Sin reservar memoria en cada fotograma
// ---------------------------------------------------------------------------------------
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _wp = new THREE.Vector3(), _ws = new THREE.Vector3();
const _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _e = new THREE.Euler();
const damp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const isUnder = (o, top) => { for (let p = o; p; p = p.parent) if (p === top) return true; return false; };
const addRot = (bone, x, y, z) => { if (bone) bone.quaternion.multiply(_q.setFromEuler(_e.set(x, y, z))); };

const logoMats = {};
const logoMat = (p) => (logoMats[p] ||= new THREE.MeshBasicMaterial({ map: logoTexture(p), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
const badgeGeos = new Map();

// cuelga `obj` de un hueso para que quede en `pos` (unidades del archivo del modelo) mirando
// hacia +Z del modelo, con la escala `scale` respecto al modelo
function attachAt(bone, model, obj, pos, scale = 1, rotY = 0) {
  model.updateMatrixWorld(true);
  _m.compose(pos, _q3.setFromEuler(_e.set(0, rotY, 0)), _ws.set(scale, scale, scale));
  _m2.copy(model.matrixWorld).multiply(_m);
  _m.copy(bone.matrixWorld).invert().multiply(_m2);
  _m.decompose(obj.position, obj.quaternion, obj.scale);
  bone.add(obj);
  return obj;
}

// ---------------------------------------------------------------------------------------
// Persona
// ---------------------------------------------------------------------------------------
// dónde y cómo coge la espada del paquete la mano: la empuñadura en el origen y la hoja hacia +Y
// (en el modelo la hoja va por +Z local de la malla y su punto más cercano al hueso es el pomo)
let _grip;
function swordGrip() {
  if (_grip !== undefined) return _grip;
  const w = cloneWeapon('sword');
  if (!w) return (_grip = null);
  const o = w.obj;
  const inv = o.quaternion.clone().invert();
  const local = o.position.clone().negate().applyQuaternion(inv).divideScalar(o.scale.z || 1); // el hueso, en coordenadas de la espada
  const hilt = new THREE.Vector3(0, 0, local.z).multiplyScalar(o.scale.z).applyQuaternion(o.quaternion).add(o.position);
  const dir = Math.sign(-local.z) || 1; // la hoja sale hacia el lado contrario del pomo
  const q = o.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dir * Math.PI / 2));
  return (_grip = { parent: w.parent, position: hilt, quaternion: q });
}

export function createPerson(id, provider, { small = false, shirt: shirtColor = null, logo = true, cap = null, look = null } = {}) {
  assertReady();
  const r = rng(hash(String(id)) ^ 0x5bd1e995);

  // look: el que nos dan, o uno al azar; los agentes visten el color de su proveedor
  let L;
  if (look) L = normLook(look, id);
  else if (cap != null) { // policía
    const list = ROLE_MODELS.police;
    L = { model: list[Math.floor(r() * list.length)], tint: null, glasses: 'none', bag: false };
  } else if (shirtColor != null) { // peatón
    L = randomLook(id);
    if (r() < 0.6) L.tint = hex(num(shirtColor));
  } else { // agente
    L = randomLook(id, currentTheme(), { agent: true });
    L.tint = hex(provider === 'codex' ? COLORS.codex : COLORS.claude);
    L.bag = false;
  }

  const rig = cloneModel(L.model);
  const fam = rig.fam, A = fam.adapter || {}, meta = rig.meta;
  const height = look || cap != null ? 1 : 0.96 + r() * 0.08;
  const K = (fam.height / meta.height) * height; // unidades del archivo → unidades de persona
  const hipStand = meta.hip * K;

  const root = new THREE.Group();
  const body = new THREE.Group(); // capa procedimental: altura e inclinación
  root.add(body);
  const model = rig.scene;
  model.scale.setScalar(K);
  model.position.y = -meta.floor * K;
  body.add(model);
  for (const m of rig.meshes) {
    m.material = Array.isArray(m.material) ? m.material.map((x) => tintedMaterial(L.model, x, L.tint)) : tintedMaterial(L.model, m.material, L.tint);
  }
  const B = rig.bones;
  const bones = rig.allBones;
  const bind = bones.map((b) => ({ q: b.quaternion.clone(), p: b.position.clone() }));
  // three solo escribe un hueso si su valor ha cambiado desde el fotograma anterior. Como aquí cada
  // fotograma se retocan los huesos (capas, posturas), antes de cada mezclador se deja lo que él pintó
  // la última vez: así, en los tramos quietos de un clip (la caída al morir) no vuelve la postura de reposo
  const pose0 = () => bind.map((b) => ({ q: b.q.clone(), p: b.p.clone() }));
  const runMixer = (mx, last, step) => {
    for (let i = 0; i < bones.length; i++) { bones[i].quaternion.copy(last[i].q); bones[i].position.copy(last[i].p); }
    mx.update(step);
    for (let i = 0; i < bones.length; i++) { last[i].q.copy(bones[i].quaternion); last[i].p.copy(bones[i].position); }
  };
  const baseOut = pose0(), layerOut = pose0(), overOut = pose0();
  const upperMask = bones.map((b) => !!B.spine && isUnder(b, B.spine));
  const allMask = bones.map(() => true);
  const armRMask = bones.map((b) => !!(B.shoulderR || B.armR) && isUnder(b, B.shoulderR || B.armR));
  const legIdx = [bones.indexOf(B.legR), bones.indexOf(B.legL)];
  const lowerLegIdx = [bones.indexOf(rig.chains.shinR?.[0]), bones.indexOf(rig.chains.shinL?.[0])];

  // --- logo del proveedor en el pecho y la espalda ---
  if (logo && B.chest && fam.badge && isFinite(meta.chest.z)) {
    const sz = fam.badge.size;
    if (!badgeGeos.has(sz)) badgeGeos.set(sz, new THREE.PlaneGeometry(1, 1));
    const lm = logoMat(provider);
    const c = meta.chest, s = sz / K;
    attachAt(B.chest, model, new THREE.Mesh(badgeGeos.get(sz), lm), _v.set(c.x * 0.38, c.y + meta.floor, c.z + 0.004), s);
    attachAt(B.chest, model, new THREE.Mesh(badgeGeos.get(sz), lm), _v.set(0, c.y + meta.floor + 0.02, c.back - 0.004), s * 1.3, PI);
  }
  // --- gafas (de otro paquete: se escalan al ancho de la cara) ---
  if (L.glasses !== 'none' && B.head && isFinite(meta.face.z)) {
    const g = cloneProp(L.glasses === 'sun' ? 'sun' : 'glasses');
    if (g) attachAt(B.head, model, g, _v.set(0, meta.face.y + meta.floor - meta.face.w * 0.1, meta.face.z - meta.face.w * 0.28), (meta.face.w * 1.02) / 0.33);
  }
  // --- maleta con ruedas detrás, a la izquierda (tira de ella con la mano izquierda) ---
  let bag = null;
  if (L.bag) {
    bag = cloneProp('bag');
    if (bag) {
      bag.scale.setScalar(2.6);
      bag.position.set(0.32, 0, -0.42);
      bag.rotation.set(-0.35, 0, 0);
      root.add(bag);
    }
  }
  // mano derecha: un grupo en unidades de persona, +Y del arma a lo largo de la hoja (katana)
  const handR = new THREE.Group();
  const gripBone = B.grip || B.handR;
  if (gripBone) {
    model.updateMatrixWorld(true);
    gripBone.getWorldScale(_ws);
    handR.scale.setScalar(1 / (_ws.x || 1));
    // misma orientación que la espada del paquete en la mano, con la hoja hacia +Y
    const g = swordGrip();
    if (g && g.parent === gripBone.name) { handR.position.copy(g.position); handR.quaternion.copy(g.quaternion); }
    gripBone.add(handR);
  }

  const s = small ? 1.0 : 1.25;
  root.scale.setScalar(s);
  root.traverse((o) => { o.userData.personId = id; });

  // --- animación ---
  const C = fam.clips;
  const clipOf = (logical) => (typeof C[logical] === 'string' ? rig.clips[C[logical]] : null) || rig.clips[logical] || null;
  const mixer = new THREE.AnimationMixer(model);
  const acts = new Map();
  const act = (mx, clip, once) => {
    const key = clip.uuid + (mx === mixer ? 'b' : 'l');
    let a = acts.get(key);
    if (!a) {
      a = mx.clipAction(clip);
      if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      acts.set(key, a);
    }
    return a;
  };
  let base = null, baseKey = '';
  function playBase(logical, fade = FADE, ts = 1) {
    if (baseKey === logical) return;
    const clip = clipOf(logical) || clipOf('idle');
    if (!clip) return;
    const once = logical === 'die';
    const next = act(mixer, clip, once);
    baseKey = logical;
    if (next === base) { next.timeScale = ts; return; }
    next.reset();
    next.timeScale = ts;
    next.setEffectiveWeight(1);
    if (!once) next.time = r() * clip.duration; // nadie va al paso del de al lado
    next.play();
    if (base && fade > 0) base.crossFadeTo(next, fade, false);
    else if (base) base.stop();
    base = next;
  }
  // capas que se funden por huesos: armas (brazo), saludo (medio cuerpo) y gestos sueltos
  const saved = bones.map(() => ({ q: new THREE.Quaternion(), p: new THREE.Vector3() }));
  const save = () => { for (let i = 0; i < bones.length; i++) { saved[i].q.copy(bones[i].quaternion); saved[i].p.copy(bones[i].position); } };
  const blend = (mask, e) => {
    for (let i = 0; i < bones.length; i++) {
      if (!mask[i] || e <= 0) { bones[i].quaternion.copy(saved[i].q); bones[i].position.copy(saved[i].p); continue; }
      if (e >= 1) continue;
      bones[i].quaternion.copy(_q2.copy(saved[i].q).slerp(bones[i].quaternion, e));
      bones[i].position.lerpVectors(saved[i].p, bones[i].position, e);
    }
  };
  // capa continua (en bucle): una por persona, se crea al usarla
  let layerMx = null, layerAct = null, layerName = '';
  function layer(name, mask, w, step) {
    if (!name || w <= 0.001) return;
    const clip = rig.clips[name];
    if (!clip) return;
    layerMx ||= new THREE.AnimationMixer(model);
    if (layerName !== name) {
      layerAct?.stop();
      layerAct = act(layerMx, clip, false);
      layerAct.reset().play();
      layerName = name;
    }
    save();
    runMixer(layerMx, layerOut, step);
    blend(mask, w);
  }
  // capa de una sola vez (ataque, disparo, tiro recibido, gesto)
  let mixer2 = null, over = null;
  function playOver(clip, { mask = allMask, ts = 1, fadeIn = 0.08, fadeOut = 0.18, kind = 'once' } = {}) {
    if (!clip) return 0;
    mixer2 ||= new THREE.AnimationMixer(model);
    if (over) over.action.stop();
    const a = mixer2.clipAction(clip);
    a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.timeScale = ts; a.play();
    over = { action: a, t: 0, dur: clip.duration / ts, fadeIn, fadeOut, mask, kind };
    return over.dur;
  }

  // apuntar un hueso (cadena del adaptador) hacia una dirección del modelo, con un peso
  const modelQ = new THREE.Quaternion();
  function aim(name, x, y, z, w) {
    const c = rig.chains[name];
    if (!c || w <= 0.001) return;
    const [bone, child] = c;
    bone.updateWorldMatrix(true, false);
    bone.matrixWorld.decompose(_wp, _wq, _ws);
    // dirección actual (mundo): hacia el hijo o, si no hay, el eje +Y del hueso (convención de Blender)
    if (child) _v.copy(child.position).multiply(_ws); else _v.set(0, 1, 0);
    _v.applyQuaternion(_wq).normalize();
    _v2.set(x, y, z).normalize().applyQuaternion(modelQ); // dirección pedida (mundo)
    _q.setFromUnitVectors(_v, _v2);
    _q2.identity().slerp(_q, Math.min(1, w));
    _q3.copy(_q2).multiply(_wq); // nueva orientación en el mundo
    bone.parent.getWorldQuaternion(_pq).invert();
    bone.quaternion.copy(_pq.multiply(_q3));
  }

  const seatDrop = Math.max(0.02, hipStand - SEAT_Y); // cuánto baja la cadera al sentarse (unidades locales)
  const natWalk = clipOf('walk') ? naturalSpeed(clipOf('walk'), B.legL?.name, hipStand) : 1.5;
  const natRun = clipOf('run') ? naturalSpeed(clipOf('run'), B.legL?.name, hipStand) : 4;
  let attacking = false, splitParts = null, dead = false, deadUntil = 0, air = false, now = 0, lastPoseCall = 0;
  let fidgetT = 4 + r() * 8, lookT = 0, lookYaw = 0, lookPitch = 0, headYaw = 0, headPitch = 0;
  let typeW = 0, handW = 0, holdW = 0, rideW = 0, sitW = 0, airW = 0, bagW = 0;
  let speed = 0, lastYaw = 0, yawRate = 0, accel = 0, lean = 0, bank = 0;
  const lastPos = new THREE.Vector3();
  let hasLast = false, seen = true, lazyT = 0;
  for (const m of rig.meshes) m.onBeforeRender = () => { seen = true; };
  let heldKind = null, heldObj = null;

  const person = {
    id, provider, root, body, handR, look: L, model: L.model,
    legs: [B.legR, B.legL], arms: [B.armR, B.armL], headG: B.head,
    seatDrop, // cuánto baja la cadera al sentarse o montar (en unidades locales; multiplicar por root.scale)
    pose: 'stand', // stand | walk | run | sit | ride
    action: 'idle', // typing | hand | idle
    handColor: null,
    phase: r() * 10,
    walkSpeed: 1.6 + r() * 0.4,
    speed: 0, // velocidad medida sobre el suelo (unidades del padre por segundo)
    path: null,
    onArrive: null,
    isSplit: false,
    lookTarget: null, // THREE.Vector3 del mundo: si lo pones, la cabeza lo sigue
    get attacking() { return attacking; },
    get dead() { return dead; },
    get holding() { return heldKind; },
    setPose(pose, action = 'idle') {
      // levantarse de la muerte: un setPose suelto (el de reaparecer) tras la caída. Las llamadas de
      // cada fotograma de un bucle que siga corriendo no lo levantan; restore() o revive() siempre
      const t = performance.now() / 1000;
      if (dead && now >= deadUntil && t - lastPoseCall > 0.3) { dead = false; baseKey = ''; }
      lastPoseCall = t;
      this.pose = pose;
      this.action = action;
    },
    walkTo(points, onArrive) {
      this.path = points.map((p) => p.clone());
      this.onArrive = onArrive;
      this.setPose('walk');
    },
    // animación suelta encima de la actual (nombre lógico — 'attack', 'shoot', 'hit', 'wave'… — o del clip)
    playOnce(name, { speed: ts = 1, upper } = {}) {
      const moving = this.pose === 'walk' || this.pose === 'run';
      const up = upper ?? (moving || this.pose === 'sit' || this.pose === 'ride');
      return playOver(clipOf(name) || rig.clips[name], { mask: up ? upperMask : allMask, ts });
    },
    setAir(on) { air = !!on; },
    // empuñar: 'sword' | 'gun' | null (handR sigue libre para objetos propios, p. ej. la katana)
    hold(kind) {
      if (heldObj) { heldObj.parent?.remove(heldObj); heldObj = null; }
      heldKind = kind || null;
      if (!kind) return;
      const w = cloneWeapon(kind);
      const bone = w && findBone(model, w.parent);
      if (bone) { heldObj = w.obj; bone.add(heldObj); }
    },
    attack() {
      if (attacking && over && over.t < over.dur * 0.6) return false;
      const moving = this.pose === 'walk' || this.pose === 'run';
      if (!playOver(clipOf('attack'), { mask: moving ? upperMask : allMask, ts: 1.6, fadeIn: 0.05, fadeOut: 0.15, kind: 'attack' })) return false;
      attacking = true;
      return true;
    },
    shoot() {
      const moving = this.pose === 'walk' || this.pose === 'run';
      return playOver(clipOf('shoot'), { mask: moving ? armRMask : upperMask, ts: 1.4, fadeIn: 0.03, fadeOut: 0.1, kind: 'shoot' }) > 0;
    },
    // le alcanza un disparo o un golpe: devuelve lo que dura la reacción (s)
    hit() {
      if (dead) return 0;
      const moving = this.pose === 'walk' || this.pose === 'run';
      return playOver(clipOf('hit'), { mask: moving ? upperMask : allMask, ts: 1.3, fadeIn: 0.04, fadeOut: 0.15, kind: 'hit' });
    },
    // cae muerto; devuelve lo que dura la caída (s). Después restore()/revive() (o un setPose suelto) lo levantan
    die() {
      if (dead) return 0;
      if (over) { over.action.stop(); over = null; }
      attacking = false; air = false;
      dead = true;
      this.path = null;
      baseKey = '';
      playBase('die', 0.1, 1);
      const clip = clipOf('die');
      const d = clip ? clip.duration : 0.8;
      deadUntil = now + d;
      return d;
    },
    revive() { dead = false; baseKey = ''; },
    // corte de dibujos animados: dos mitades sueltas en el padre de root, con la misma posición en el mundo
    split() {
      const parent = root.parent;
      if (!parent || this.isSplit) return null;
      root.updateWorldMatrix(true, true);
      parent.getWorldQuaternion(_pq).invert();
      const half = (keepUpper) => {
        const c = cloneModel(L.model);
        c.meshes.forEach((m, i) => { m.material = rig.meshes[i].material; });
        c.allBones.forEach((b, i) => { b.quaternion.copy(bones[i].quaternion); b.position.copy(bones[i].position); });
        // la mitad que no toca se encoge hasta desaparecer (piernas fuera o tronco fuera)
        if (keepUpper) { c.bones.legL?.scale.setScalar(1e-4); c.bones.legR?.scale.setScalar(1e-4); for (const [, f] of c.feet) f.scale.setScalar(1e-4); }
        else c.bones.spine?.scale.setScalar(1e-4);
        // el grupo pivota en la cintura para que gire como antes
        const g = new THREE.Group();
        (B.spine || model).getWorldPosition(_wp);
        parent.worldToLocal(g.position.copy(_wp));
        model.getWorldQuaternion(_wq);
        g.quaternion.copy(_pq).multiply(_wq);
        parent.add(g);
        g.updateMatrixWorld(true);
        _m.copy(g.matrixWorld).invert().multiply(model.matrixWorld);
        _m.decompose(c.scene.position, c.scene.quaternion, c.scene.scale);
        g.add(c.scene);
        g.traverse((o) => { o.userData.personId = id; });
        return g;
      };
      const upper = half(true), lower = half(false);
      root.visible = false;
      this.isSplit = true;
      splitParts = { upper, lower };
      return splitParts;
    },
    restore() {
      if (this.isSplit) {
        for (const g of [splitParts.upper, splitParts.lower]) g.parent?.remove(g);
        splitParts = null;
        this.isSplit = false;
      }
      if (over) { over.action.stop(); over = null; }
      attacking = false; dead = false; air = false;
      root.visible = true;
      baseKey = '';
    },
    update(dt, t) {
      now = t;
      // movimiento por un camino
      if (this.path && this.path.length) {
        const target = this.path[0];
        const pos = root.position;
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
          const d = wrap(Math.atan2(dx, dz) - root.rotation.y);
          root.rotation.y += d * Math.min(1, dt * 10);
        }
      }
      if (this.isSplit || dt <= 0) return;

      // velocidad y giro medidos (vale igual si nos mueve play.js o el camino)
      const p = root.position;
      if (hasLast) {
        const d = Math.hypot(p.x - lastPos.x, p.z - lastPos.z);
        const inst = d > 3 ? speed : d / dt; // un salto de sitio no es correr
        const prev = speed;
        speed = damp(speed, inst, Math.min(1, dt * 8));
        accel = damp(accel, (speed - prev) / dt, Math.min(1, dt * 4));
        yawRate = damp(yawRate, wrap(root.rotation.y - lastYaw) / dt, Math.min(1, dt * 6));
      }
      lastPos.copy(p); lastYaw = root.rotation.y; hasLast = true;
      this.speed = speed;

      // fuera de cámara: se anima a saltos (4 veces por segundo)
      const vis = seen; seen = false;
      lazyT += dt;
      if (!vis && lazyT < 0.25) return;
      const step = vis ? dt : lazyT;
      lazyT = 0;
      const k = Math.min(1, step * 8);
      const T = t + this.phase;

      // --- animación base según la postura ---
      const sc = root.scale.x || 1;
      const v = speed / sc; // en unidades de persona
      const pose = dead ? 'dead' : this.pose;
      const moving = pose === 'walk' || pose === 'run';
      const sitting = pose === 'sit', riding = pose === 'ride';
      let amp = 1;
      if (moving) {
        const run = pose === 'run';
        playBase(run ? 'run' : 'walk');
        const nat = run ? natRun : natWalk;
        const vv = v < 0.05 ? this.walkSpeed * (run ? 2.2 : 1) : v; // le han dicho que ande y no se mueve
        const ratio = vv / nat;
        amp = Math.min(1, Math.max(0.5, Math.sqrt(ratio)));
        if (base) base.timeScale = Math.min(2.2, Math.max(0.5, ratio / amp));
      } else if (sitting || riding) playBase('sitBase');
      else if (pose !== 'dead') {
        playBase('idle');
        if (base) base.timeScale = 0.85 + ((this.phase * 13) % 1) * 0.3;
      }

      // los huesos vuelven a reposo y el mezclador pinta encima
      runMixer(mixer, baseOut, step);
      // andar despacio = zancadas más cortas (muslo y rodilla hacia la postura de reposo)
      if (amp < 0.999) {
        for (const i of legIdx) if (i >= 0) bones[i].quaternion.slerp(bind[i].q, (1 - amp) * 0.6);
        for (const i of lowerLegIdx) if (i >= 0) bones[i].quaternion.slerp(bind[i].q, (1 - amp) * 0.3);
      }

      // --- capas: arma en la mano y saludo ---
      const alive = pose !== 'dead';
      const holdsSomething = !!heldKind || handR.children.length > 0;
      holdW = damp(holdW, holdsSomething && alive && !sitting && !riding ? 1 : 0, Math.min(1, step * 8));
      handW = damp(handW, alive && (sitting || pose === 'stand') && this.action === 'hand' ? 1 : 0, Math.min(1, step * 5));
      if (holdW > 0.001) layer(fam.clips.hold?.[heldKind || 'sword'], moving ? armRMask : upperMask, holdW, step);
      else if (handW > 0.001) layer(clipOf('wave')?.name, upperMask, handW, step);

      // --- capa de una sola vez ---
      if (over) {
        over.t += step;
        save();
        runMixer(mixer2, overOut, step);
        const e = over.t < over.fadeIn ? over.t / over.fadeIn : over.t > over.dur - over.fadeOut ? Math.max(0, (over.dur - over.t) / over.fadeOut) : 1;
        blend(over.mask, e);
        if (over.t >= over.dur) { over.action.stop(); if (over.kind === 'attack') attacking = false; over = null; }
      } else attacking = false;

      // --- posturas dibujadas: sentarse, teclear, montar, saltar, tirar de la maleta ---
      sitW = damp(sitW, sitting ? 1 : 0, k);
      rideW = damp(rideW, riding ? 1 : 0, k);
      airW = damp(airW, air && alive && !riding ? 1 : 0, Math.min(1, step * 10));
      typeW = damp(typeW, sitting && this.action === 'typing' ? 1 : 0, Math.min(1, step * 6));
      bagW = damp(bagW, bag && alive && !sitting && !riding && !holdsSomething ? 1 : 0, k);
      if (bag) bag.visible = !sitting && !riding;
      if (sitW > 0.001 || rideW > 0.001 || airW > 0.001 || typeW > 0.001 || bagW > 0.001) {
        model.getWorldQuaternion(modelQ);
        if (sitW > 0.001) A.sit?.(aim, sitW, T);
        if (typeW > 0.001) A.typing?.(aim, typeW, T);
        else if (sitW > 0.001 && handW < 0.5) A.sitIdle?.(aim, sitW * (1 - handW), T);
        if (rideW > 0.001) A.ride?.(aim, rideW, T);
        if (airW > 0.001) A.air?.(aim, airW, T);
        if (bagW > 0.001 && !over) A.bag?.(aim, bagW, T);
        // pies con IK (cuelgan de la raíz): al final de la espinilla doblada
        const fw = Math.max(sitW, rideW, airW);
        if (fw > 0.001) model.getWorldScale(_v2);
        const msc = _v2.x;
        if (fw > 0.001) for (const [shin, foot, len] of rig.feet) {
          shin.updateWorldMatrix(true, false);
          shin.matrixWorld.decompose(_wp, _wq, _ws);
          _v.set(0, 1, 0).applyQuaternion(_wq).multiplyScalar(len * msc).add(_wp);
          foot.parent.updateWorldMatrix(true, false);
          foot.parent.worldToLocal(_v);
          foot.position.lerp(_v, Math.min(1, fw));
        }
      }

      // mirar alrededor: un objetivo nuevo cada pocos segundos (o lo que le digan que mire)
      lookT -= step;
      if (lookT <= 0) {
        const range = pose === 'stand' ? 0.7 : pose === 'walk' ? 0.35 : sitting ? (this.action === 'typing' ? 0.15 : 0.55) : 0.2;
        lookYaw = r() < 0.35 ? 0 : (r() * 2 - 1) * range;
        lookPitch = sitting && this.action === 'typing' ? 0.18 + r() * 0.06 : (r() - 0.5) * 0.15;
        lookT = 1.4 + r() * 3.5;
      }
      let ly = lookYaw, lp = lookPitch;
      if (this.lookTarget) {
        root.getWorldPosition(_v);
        _wp.copy(this.lookTarget).sub(_v);
        root.getWorldQuaternion(_wq);
        ly = Math.max(-1.1, Math.min(1.1, wrap(Math.atan2(_wp.x, _wp.z) - 2 * Math.atan2(_wq.y, _wq.w))));
        lp = 0;
      }
      if (this.action === 'hand' && (sitting || pose === 'stand')) { ly = 0; lp = -0.12; }
      if (pose === 'run' || !alive || attacking) { ly *= 0.2; lp = 0; }
      headYaw = damp(headYaw, ly, Math.min(1, step * 4));
      headPitch = damp(headPitch, lp, Math.min(1, step * 4));
      if (alive) {
        addRot(B.head, headPitch, headYaw, 0);
        addRot(B.chest, Math.sin(T * (pose === 'run' ? 5 : 1.6)) * (pose === 'stand' || sitting ? 0.02 : 0.01), 0, 0);
      }

      // --- cuerpo: altura sentado/montado e inclinación en curvas y acelerones ---
      let bodyY = 0;
      if ((sitting || riding) && B.legL) {
        // dónde queda la cadera con esta animación → el cuerpo sube o baja hasta el asiento
        B.legL.updateWorldMatrix(true, false);
        _v.setFromMatrixPosition(B.legL.matrixWorld);
        body.worldToLocal(_v);
        bodyY = (riding ? seatDrop + 0.04 : SEAT_Y) - _v.y;
      } else if (airW > 0.01) bodyY = 0.12 * airW;
      body.position.z = damp(body.position.z, sitting ? -(fam.seatBack || 0) : 0, Math.min(1, step * 10));
      body.position.y = sitting || riding ? (Math.abs(body.position.y - bodyY) > 0.3 ? bodyY : damp(body.position.y, bodyY, Math.min(1, step * 12))) : damp(body.position.y, bodyY, Math.min(1, step * 12));
      const tLean = moving ? Math.max(-0.1, Math.min(0.18, (pose === 'run' ? 0.06 : 0.015) + accel * 0.012)) : 0;
      const tBank = moving ? Math.max(-0.25, Math.min(0.25, -yawRate * Math.min(v, 6) * 0.022)) : 0;
      lean = damp(lean, tLean, Math.min(1, step * 5));
      bank = damp(bank, tBank, Math.min(1, step * 5));
      body.rotation.x = lean;
      body.rotation.z = bank;

      // de pie y sin nada que hacer: de vez en cuando un gesto
      if (pose === 'stand' && !over && this.action !== 'hand' && !holdsSomething && C.fidgets?.length) {
        fidgetT -= step;
        if (fidgetT <= 0) {
          fidgetT = 7 + r() * 12;
          const name = C.fidgets[Math.floor(r() * C.fidgets.length)];
          playOver(rig.clips[name], { mask: upperMask, ts: 0.9, fadeIn: 0.35, fadeOut: 0.45 });
        }
      }
    },
  };
  return person;
}
