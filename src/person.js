// RSC City people (v5): realistic 3D characters with a skeleton and real animations
// (Quaternius "Ultimate Modular Men/Women", CC0) and a procedural layer on top: stride
// adjusted to the speed (feet do not slide), leaning in turns and bursts, breathing,
// looking around, gestures while waiting, sitting down to type, waving, riding, holding
// a sword or a gun, shooting, getting shot, dying and being cut in two.
//
// Everything specific to the model pack lives in people/families.js. Never a robot: the agent
// is identified by the logo (Claude or OpenAI) on the chest and the colour of the clothes.
// Wait for `loadPeople()` before creating the first person.
import * as THREE from 'three';
import { COLORS, rng, pick, hash, logoTexture } from './kit.js';
import {
  loadPeople, peopleReady, cloneModel, cloneProp, cloneWeapon, tintedMaterial, assertReady,
  MODELS, MODEL_IDS, ROLE_MODELS, POOLS, AGENT_POOLS, findBone,
} from './people/library.js';
import { makeCrown } from './people/crown.js';
import { say } from './i18n.js';
import { providerOf } from './providers.js';

export { loadPeople, peopleReady };

const PI = Math.PI;
const SEAT_Y = 0.455; // height of the hip joint when sitting (person units)
const FADE = 0.25; // crossfade between animations (s)

// ---------------------------------------------------------------------------------------
// Looks: { model, tint, glasses, bag }
// ---------------------------------------------------------------------------------------
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const num = (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16) || 0);
const TINTS = [0xd97757, 0x10a37f, 0x111827, 0xf4f4f5, 0x1e3a8a, 0x2563eb, 0x38bdf8, 0x0f766e, 0x16a34a, 0x84cc16, 0xfacc15, 0xf97316, 0xdc2626, 0xbe185d, 0xa855f7, 0x5b4636];
const ch = (id, label) => ({ id, label });
export const KIND_LABELS = { office: say('Office'), citizen: say('City'), worker: say('Work'), guard: say('Security'), space: say('Space'), medieval: 'Medieval' };

export const LOOK_OPTIONS = {
  model: { label: say('Character'), choices: MODEL_IDS.map((id) => ({ ...ch(id, MODELS[id].label), kind: MODELS[id].kind, sex: MODELS[id].family === 'qf' ? 'f' : 'm' })) },
  tint: { label: say('Colour of the clothes'), colors: TINTS.map(hex), none: 'Original' },
  glasses: { label: say('Glasses'), choices: [ch('none', say('No glasses')), ch('glasses', say('Glasses')), ch('sun', say('Sunglasses'))] },
  bag: { label: say('Wheeled case'), toggle: true },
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

// random look (deterministic with the seed); theme: 'urban' | 'space' | 'mars' | 'medieval'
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

// normalises a look (and migrates those from earlier versions: another model, hairstyle, shirt…)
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
// Natural speed of each step animation (so the feet do not slide)
// ---------------------------------------------------------------------------------------
const natCache = new Map();
function naturalSpeed(clip, legName, hipPerson) {
  const key = clip.uuid + legName;
  let a = natCache.get(key);
  if (a == null) {
    // total angle the thigh sweeps (from front to back) along the cycle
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
  // V = 4·L·sin(a/2)/T: in half a cycle, the planted foot covers 2·L·sin(a/2)
  return (4 * hipPerson * Math.sin(Math.min(a / 2, 1.0))) / clip.duration || 1.5;
}

// ---------------------------------------------------------------------------------------
// No memory allocation on each frame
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

// hangs `obj` from a bone so that it ends up at `pos` (units of the model file) facing
// the model's +Z, with the scale `scale` relative to the model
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
// Person
// ---------------------------------------------------------------------------------------
// where and how the hand holds the pack's sword: the hilt at the origin and the blade towards +Y
// (in the model the blade runs along the mesh's local +Z and its point nearest to the bone is the pommel)
let _grip;
function swordGrip() {
  if (_grip !== undefined) return _grip;
  const w = cloneWeapon('sword');
  if (!w) return (_grip = null);
  const o = w.obj;
  const inv = o.quaternion.clone().invert();
  const local = o.position.clone().negate().applyQuaternion(inv).divideScalar(o.scale.z || 1); // the bone, in sword coordinates
  const hilt = new THREE.Vector3(0, 0, local.z).multiplyScalar(o.scale.z).applyQuaternion(o.quaternion).add(o.position);
  const dir = Math.sign(-local.z) || 1; // the blade goes out on the opposite side from the pommel
  const q = o.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dir * Math.PI / 2));
  return (_grip = { parent: w.parent, position: hilt, quaternion: q });
}

export function createPerson(id, provider, { small = false, shirt: shirtColor = null, logo = true, cap = null, look = null } = {}) {
  assertReady();
  const r = rng(hash(String(id)) ^ 0x5bd1e995);

  // look: the one given, or a random one; agents wear the colour of their provider
  let L;
  if (look) L = normLook(look, id);
  else if (cap != null) { // police
    const list = ROLE_MODELS.police;
    L = { model: list[Math.floor(r() * list.length)], tint: null, glasses: 'none', bag: false };
  } else if (shirtColor != null) { // pedestrian
    L = randomLook(id);
    if (r() < 0.6) L.tint = hex(num(shirtColor));
  } else { // agent
    L = randomLook(id, currentTheme(), { agent: true });
    L.tint = hex(providerOf(provider).color);
    L.bag = false;
  }

  const rig = cloneModel(L.model);
  const fam = rig.fam, A = fam.adapter || {}, meta = rig.meta;
  const height = look || cap != null ? 1 : 0.96 + r() * 0.08;
  const K = (fam.height / meta.height) * height; // file units → person units
  const hipStand = meta.hip * K;

  const root = new THREE.Group();
  const body = new THREE.Group(); // procedural layer: height and leaning
  root.add(body);
  const model = rig.scene;
  model.scale.setScalar(K);
  model.position.y = -meta.floor * K;
  body.add(model);
  const plain = rig.meshes.map((m) => m.material);
  const dye = (color) => rig.meshes.forEach((m, i) => { m.material = Array.isArray(plain[i]) ? plain[i].map((x) => tintedMaterial(L.model, x, color)) : tintedMaterial(L.model, plain[i], color); });
  dye(L.tint);
  const B = rig.bones;
  const bones = rig.allBones;
  const bind = bones.map((b) => ({ q: b.quaternion.clone(), p: b.position.clone() }));
  // three only writes a bone if its value changed since the previous frame. As the bones are retouched here on every
  // frame (layers, poses), before each mixer we leave what it painted
  // the last time: that way, in the still stretches of a clip (the fall when dying) the rest pose does not come back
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

  // --- provider logo on the chest and the back ---
  if (logo && B.chest && fam.badge && isFinite(meta.chest.z)) {
    const sz = fam.badge.size;
    if (!badgeGeos.has(sz)) badgeGeos.set(sz, new THREE.PlaneGeometry(1, 1));
    const lm = logoMat(provider);
    const c = meta.chest, s = sz / K;
    attachAt(B.chest, model, new THREE.Mesh(badgeGeos.get(sz), lm), _v.set(c.x * 0.38, c.y + meta.floor, c.z + 0.004), s);
    attachAt(B.chest, model, new THREE.Mesh(badgeGeos.get(sz), lm), _v.set(0, c.y + meta.floor + 0.02, c.back - 0.004), s * 1.3, PI);
  }
  // --- glasses (from another pack: scaled to the width of the face) ---
  if (L.glasses !== 'none' && B.head && isFinite(meta.face.z)) {
    const g = cloneProp(L.glasses === 'sun' ? 'sun' : 'glasses');
    if (g) attachAt(B.head, model, g, _v.set(0, meta.face.y + meta.floor - meta.face.w * 0.1, meta.face.z - meta.face.w * 0.28), (meta.face.w * 1.02) / 0.33);
  }
  // --- where a crown goes: on top of the head, or of what it wears (placed now, while the head is straight) ---
  const crownAt = new THREE.Group();
  if (B.head) attachAt(B.head, model, crownAt, _v.set(meta.head.x, meta.head.top + meta.floor - 0.035 / K, meta.head.z), 1 / K);
  // --- wheeled case behind, on the left (pulled with the left hand) ---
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
  // right hand: a group in person units, weapon's +Y along the blade (katana)
  const handR = new THREE.Group();
  const gripBone = B.grip || B.handR;
  if (gripBone) {
    model.updateMatrixWorld(true);
    gripBone.getWorldScale(_ws);
    handR.scale.setScalar(1 / (_ws.x || 1));
    // same orientation as the pack's sword in the hand, with the blade towards +Y
    const g = swordGrip();
    if (g && g.parent === gripBone.name) { handR.position.copy(g.position); handR.quaternion.copy(g.quaternion); }
    gripBone.add(handR);
  }

  const s = small ? 1.0 : 1.25;
  root.scale.setScalar(s);
  root.traverse((o) => { o.userData.personId = id; });

  // --- animation ---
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
    if (!once) next.time = r() * clip.duration; // nobody walks in step with the one next to them
    next.play();
    if (base && fade > 0) base.crossFadeTo(next, fade, false);
    else if (base) base.stop();
    base = next;
  }
  // layers blended by bones: weapons (arm), wave (upper body) and single gestures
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
  // continuous layer (looping): one per person, created on first use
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
  // one-shot layer (attack, shot, being hit, gesture)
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

  // aim a bone (chain of the adapter) in a direction of the model, with a weight
  const modelQ = new THREE.Quaternion();
  function aim(name, x, y, z, w) {
    const c = rig.chains[name];
    if (!c || w <= 0.001) return;
    const [bone, child] = c;
    bone.updateWorldMatrix(true, false);
    bone.matrixWorld.decompose(_wp, _wq, _ws);
    // current direction (world): towards the child or, if there is none, the bone's +Y axis (Blender convention)
    if (child) _v.copy(child.position).multiply(_ws); else _v.set(0, 1, 0);
    _v.applyQuaternion(_wq).normalize();
    _v2.set(x, y, z).normalize().applyQuaternion(modelQ); // requested direction (world)
    _q.setFromUnitVectors(_v, _v2);
    _q2.identity().slerp(_q, Math.min(1, w));
    _q3.copy(_q2).multiply(_wq); // new orientation in the world
    bone.parent.getWorldQuaternion(_pq).invert();
    bone.quaternion.copy(_pq.multiply(_q3));
  }

  // the same, with a direction of the world
  const _aw = new THREE.Vector3(), _aq = new THREE.Quaternion();
  function aimWorld(name, dir, w) { _aw.copy(dir).applyQuaternion(_aq.copy(modelQ).invert()); aim(name, _aw.x, _aw.y, _aw.z, w); }
  // an arm (upper arm + forearm) that puts the wrist on a point of the world, with the elbow down and out
  const _sh = new THREE.Vector3(), _el = new THREE.Vector3(), _wr = new THREE.Vector3(), _to = new THREE.Vector3(), _n = new THREE.Vector3(), _pole = new THREE.Vector3();
  function reach(side, point, w) {
    const up = rig.chains['uarm' + side], fo = rig.chains['farm' + side];
    if (!up?.[1] || !fo?.[1]) return;
    up[0].updateWorldMatrix(true, false); up[1].updateWorldMatrix(false, false); fo[1].updateWorldMatrix(false, false);
    _sh.setFromMatrixPosition(up[0].matrixWorld); _el.setFromMatrixPosition(up[1].matrixWorld); _wr.setFromMatrixPosition(fo[1].matrixWorld);
    const a = _sh.distanceTo(_el), b = _el.distanceTo(_wr);
    _n.copy(point).sub(_sh);
    const d = Math.min(Math.max(_n.length(), Math.abs(a - b) + 0.01), (a + b) * 0.995);
    _n.normalize();
    const c = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
    _pole.set(side === 'L' ? 0.5 : -0.75, -1, -0.1).applyQuaternion(modelQ);
    _pole.addScaledVector(_n, -_pole.dot(_n)).normalize();
    _to.copy(_n).multiplyScalar(a * c).addScaledVector(_pole, a * Math.sqrt(1 - c * c)); // from the shoulder to the elbow
    aimWorld('uarm' + side, _el.copy(_to).normalize(), w);
    aimWorld('farm' + side, _wr.copy(_n).multiplyScalar(d).sub(_to).normalize(), w);
  }

  // a leg (thigh + shin) that puts the ankle on a point of the world, with the knee forward
  const _hip = new THREE.Vector3(), _kn = new THREE.Vector3();
  function step_(side, point, w) {
    const th = rig.chains['thigh' + side], sh = rig.chains['shin' + side], ft = rig.feet.find((q) => q[0] === sh?.[0]);
    if (!th?.[1] || !ft) return;
    th[0].updateWorldMatrix(true, false); th[1].updateWorldMatrix(false, false);
    _hip.setFromMatrixPosition(th[0].matrixWorld); _kn.setFromMatrixPosition(th[1].matrixWorld);
    model.getWorldScale(_ws);
    const a = _hip.distanceTo(_kn), b = ft[2] * _ws.x;
    _n.copy(point).sub(_hip);
    const d = Math.min(Math.max(_n.length(), Math.abs(a - b) + 0.01), (a + b) * 0.998);
    _n.normalize();
    const c = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
    _pole.set(side === 'L' ? 0.45 : -0.45, 0.1, 1).applyQuaternion(modelQ);
    _pole.addScaledVector(_n, -_pole.dot(_n)).normalize();
    _to.copy(_n).multiplyScalar(a * c).addScaledVector(_pole, a * Math.sqrt(1 - c * c));
    aimWorld('thigh' + side, _el.copy(_to).normalize(), w);
    aimWorld('shin' + side, _wr.copy(_n).multiplyScalar(d).sub(_to).normalize(), w);
    ft[1].parent.updateWorldMatrix(true, false);
    ft[1].position.lerp(ft[1].parent.worldToLocal(_wr.copy(point)), w); // the feet hang from the root
  }

  const seatDrop = Math.max(0.02, hipStand - SEAT_Y); // how far the hips go down when sitting (local units)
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
  let long = null, longW = 0, aimW = 0, pitch = 0, kick = 0; // two-handed weapon: rifle or launcher
  const _grip3 = new THREE.Vector3();
  const handAt = { R: new THREE.Vector3(), L: new THREE.Vector3() }, handOn = { R: 0, L: 0 };

  const person = {
    id, provider, root, body, handR, look: L, model: L.model,
    legs: [B.legR, B.legL], arms: [B.armR, B.armL], headG: B.head,
    seatDrop, // how far the hips go down when sitting or riding (in local units; multiply by root.scale)
    pose: 'stand', // stand | walk | run | sit | ride
    action: 'idle', // typing | hand | idle
    handColor: null,
    phase: r() * 10,
    walkSpeed: 1.6 + r() * 0.4,
    speed: 0, // speed measured over the ground (parent units per second)
    path: null,
    onArrive: null,
    isSplit: false,
    moveYaw: null, // where it walks (world yaw) when that is not where it looks: it goes sideways or backwards
    aiming: false, // with a long weapon: at the shoulder (true) or across the chest
    aimPitch: 0, // and how far up it points (radians)
    airPose: null, // (aim, weight, T): the legs in the air, instead of the ones of any jump
    hands: null, // { R, L }: points of the world where each hand goes (null: that hand does as it likes)
    // on a skateboard: { L, R: where each ankle goes (world), low: how far the hips go down, lean, twist: how the back bends
    // and turns, look: where the head turns, arms(aim, T) }. Whoever sets it also places and tilts `root`
    board: null,
    lookTarget: null, // THREE.Vector3 in the world: if you set it, the head follows it
    get attacking() { return attacking; },
    get dead() { return dead; },
    get holding() { return heldKind; },
    setPose(pose, action = 'idle') {
      // getting up from death: a single setPose (the respawn one) after the fall. The calls made on
      // every frame by a loop that is still running do not lift it; restore() or revive() always do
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
    // single animation on top of the current one (logical name — 'attack', 'shoot', 'hit', 'wave'… — or of the clip)
    playOnce(name, { speed: ts = 1, upper } = {}) {
      const moving = this.pose === 'walk' || this.pose === 'run';
      const up = upper ?? (moving || this.pose === 'sit' || this.pose === 'ride');
      return playOver(clipOf(name) || rig.clips[name], { mask: up ? upperMask : allMask, ts });
    },
    setAir(on) { air = !!on; },
    // hold: 'sword' | 'gun' | null (handR stays free for our own objects, e.g. the katana)
    // two-handed weapon of ours: `obj` points to +Z and brings in userData where each hand goes (gripR, gripL),
    // where it rests from the right shoulder (rest) and how it is carried without aiming (low)
    carry(obj) {
      this.hold(null);
      if (!obj) return;
      long = obj; heldKind = 'long'; longW = 0;
      body.add(obj);
    },
    recoil(k) { kick = Math.max(kick, k); },
    hold(kind) {
      if (long) { body.remove(long); long = null; }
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
    // a punch or a kick, in turns
    punch() {
      if (over && over.t < over.dur * 0.55) return false;
      const name = ['punch', 'punch2', 'kick'][this._blow = ((this._blow ?? -1) + 1) % 3];
      const moving = this.pose === 'walk' || this.pose === 'run';
      return playOver(clipOf(name), { mask: moving && name !== 'kick' ? upperMask : allMask, ts: 1.7, fadeIn: 0.04, fadeOut: 0.12, kind: 'punch' }) > 0;
    },
    // hit by a shot or a blow: returns how long the reaction lasts (s)
    hit() {
      if (dead) return 0;
      const moving = this.pose === 'walk' || this.pose === 'run';
      return playOver(clipOf('hit'), { mask: moving ? upperMask : allMask, ts: 1.3, fadeIn: 0.04, fadeOut: 0.15, kind: 'hit' });
    },
    // falls dead; returns how long the fall lasts (s). Then restore()/revive() (or a single setPose) lift it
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
    // the shirt of a team, or null for its own
    wear(color) { dye(color ?? L.tint); },
    // the crown of whoever leads the ranking of the court
    setCrown(on) {
      crownAt.clear();
      if (!on) return;
      const c = makeCrown();
      c.userData.personId = id;
      crownAt.add(c);
    },
    // cartoon cut: two loose halves in root's parent, at the same position in the world
    split() {
      const parent = root.parent;
      if (!parent || this.isSplit) return null;
      root.updateWorldMatrix(true, true);
      parent.getWorldQuaternion(_pq).invert();
      const half = (keepUpper) => {
        const c = cloneModel(L.model);
        c.meshes.forEach((m, i) => { m.material = rig.meshes[i].material; });
        c.allBones.forEach((b, i) => { b.quaternion.copy(bones[i].quaternion); b.position.copy(bones[i].position); });
        // the half that is not wanted shrinks until it disappears (legs off or torso off)
        if (keepUpper) { c.bones.legL?.scale.setScalar(1e-4); c.bones.legR?.scale.setScalar(1e-4); for (const [, f] of c.feet) f.scale.setScalar(1e-4); }
        else c.bones.spine?.scale.setScalar(1e-4);
        // the group pivots at the waist so it spins as before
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
      attacking = false; dead = false; air = false; this.hands = null;
      root.visible = true;
      baseKey = '';
    },
    update(dt, t) {
      now = t;
      // movement along a path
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

      // measured speed and turn (it works the same whether play.js or the path moves us)
      const p = root.position;
      if (hasLast) {
        const d = Math.hypot(p.x - lastPos.x, p.z - lastPos.z);
        const inst = d > 3 ? speed : d / dt; // jumping to another place is not running
        const prev = speed;
        speed = damp(speed, inst, Math.min(1, dt * 8));
        accel = damp(accel, (speed - prev) / dt, Math.min(1, dt * 4));
        yawRate = damp(yawRate, wrap(root.rotation.y - lastYaw) / dt, Math.min(1, dt * 6));
      }
      lastPos.copy(p); lastYaw = root.rotation.y; hasLast = true;
      this.speed = speed;

      // off camera: animated in steps (4 times per second)
      const vis = seen; seen = false;
      lazyT += dt;
      if (!vis && lazyT < 0.25) return;
      const step = vis ? dt : lazyT;
      lazyT = 0;
      const k = Math.min(1, step * 8);
      const T = t + this.phase;

      // --- base animation by pose ---
      const sc = root.scale.x || 1;
      const v = speed / sc; // in person units
      const pose = dead ? 'dead' : this.pose;
      const moving = pose === 'walk' || pose === 'run';
      const sitting = pose === 'sit', riding = pose === 'ride';
      let amp = 1;
      if (moving) {
        const run = pose === 'run';
        // sideways or backwards: the pack brings those steps
        const off = this.moveYaw == null ? 0 : wrap(this.moveYaw - root.rotation.y);
        const back = Math.abs(off) > 2.2, across = !back && Math.abs(off) > 0.95;
        playBase(back ? 'runBack' : across ? (off > 0 ? 'runLeft' : 'runRight') : run ? 'run' : 'walk', across || back ? 0.15 : FADE);
        const nat = run || back || across ? natRun : natWalk;
        const vv = v < 0.05 ? this.walkSpeed * (run ? 2.2 : 1) : v; // told to walk, and it is not moving
        const ratio = vv / nat;
        amp = Math.min(1, Math.max(0.5, Math.sqrt(ratio)));
        if (base) base.timeScale = Math.min(2.2, Math.max(0.5, ratio / amp));
      } else if (sitting || riding) playBase('sitBase');
      else if (pose !== 'dead') {
        playBase('idle');
        if (base) base.timeScale = 0.85 + ((this.phase * 13) % 1) * 0.3;
      }

      // the bones go back to rest and the mixer paints on top
      runMixer(mixer, baseOut, step);
      // walking slowly = shorter strides (thigh and knee towards the rest pose)
      if (amp < 0.999) {
        for (const i of legIdx) if (i >= 0) bones[i].quaternion.slerp(bind[i].q, (1 - amp) * 0.6);
        for (const i of lowerLegIdx) if (i >= 0) bones[i].quaternion.slerp(bind[i].q, (1 - amp) * 0.3);
      }

      // --- layers: weapon in the hand and wave ---
      const alive = pose !== 'dead';
      const holdsSomething = !!heldKind || handR.children.length > 0;
      holdW = damp(holdW, holdsSomething && alive && !sitting && !riding ? 1 : 0, Math.min(1, step * 8));
      handW = damp(handW, alive && (sitting || pose === 'stand') && this.action === 'hand' ? 1 : 0, Math.min(1, step * 5));
      if (holdW > 0.001) layer(fam.clips.hold?.[heldKind || 'sword'], moving ? armRMask : upperMask, holdW, step);
      else if (handW > 0.001) layer(clipOf('wave')?.name, upperMask, handW, step);

      // --- one-shot layer ---
      if (over) {
        over.t += step;
        save();
        runMixer(mixer2, overOut, step);
        const e = over.t < over.fadeIn ? over.t / over.fadeIn : over.t > over.dur - over.fadeOut ? Math.max(0, (over.dur - over.t) / over.fadeOut) : 1;
        blend(over.mask, e);
        if (over.t >= over.dur) { over.action.stop(); if (over.kind === 'attack') attacking = false; over = null; }
      } else attacking = false;

      // --- long weapon: it goes where it aims, and the arms go to it ---
      if (long) {
        const usable = alive && !sitting && !riding;
        longW = damp(longW, usable ? 1 : 0, Math.min(1, step * 14));
        aimW = damp(aimW, this.aiming ? 1 : 0, Math.min(1, step * 14));
        pitch = damp(pitch, this.aimPitch, Math.min(1, step * 18));
        kick = Math.max(0, kick - step * 9 * Math.max(0.25, kick));
        long.visible = usable && longW > 0.2;
        if (long.visible && rig.chains.uarmR) {
          model.getWorldQuaternion(modelQ);
          const u = long.userData;
          rig.chains.uarmR[0].updateWorldMatrix(true, false);
          body.worldToLocal(_v.setFromMatrixPosition(rig.chains.uarmR[0].matrixWorld)); // the right shoulder
          long.position.set(_v.x + u.low[0] + (u.rest[0] - u.low[0]) * aimW, _v.y + u.low[1] + (u.rest[1] - u.low[1]) * aimW, _v.z + u.low[2] + (u.rest[2] - u.low[2]) * aimW);
          long.rotation.set(u.lowTurn[0] * (1 - aimW) - (pitch + body.rotation.x) * aimW, u.lowTurn[1] * (1 - aimW), 0, 'YXZ');
          long.translateZ(-0.09 * kick);
          long.rotateX(-0.07 * kick);
          long.updateWorldMatrix(true, false);
          reach('R', _grip3.copy(u.gripR).applyMatrix4(long.matrixWorld), longW);
          reach('L', _grip3.copy(u.gripL).applyMatrix4(long.matrixWorld), longW);
        }
      }

      // --- drawn poses: sitting, typing, riding, jumping, pulling the case ---
      sitW = damp(sitW, sitting ? 1 : 0, k);
      rideW = damp(rideW, riding ? 1 : 0, k);
      airW = damp(airW, air && alive && !riding ? 1 : 0, Math.min(1, step * 10));
      typeW = damp(typeW, sitting && this.action === 'typing' ? 1 : 0, Math.min(1, step * 6));
      bagW = damp(bagW, bag && alive && !sitting && !riding && !holdsSomething ? 1 : 0, k);
      if (bag) bag.visible = !sitting && !riding;
      const deck = alive ? this.board : null;
      if (deck) {
        body.position.set(0, -deck.low, 0); body.rotation.set(0, 0, 0);
        addRot(B.spine, deck.lean * 0.6, deck.twist * 0.5, 0); addRot(B.chest, deck.lean * 0.4, deck.twist * 0.5, 0);
        root.updateMatrixWorld(true);
        model.getWorldQuaternion(modelQ);
        deck.arms(aim, T);
        step_('L', deck.L, 1); step_('R', deck.R, 1);
      }
      if (sitW > 0.001 || rideW > 0.001 || airW > 0.001 || typeW > 0.001 || bagW > 0.001) {
        model.getWorldQuaternion(modelQ);
        if (sitW > 0.001) A.sit?.(aim, sitW, T);
        if (typeW > 0.001) A.typing?.(aim, typeW, T);
        else if (sitW > 0.001 && handW < 0.5) A.sitIdle?.(aim, sitW * (1 - handW), T);
        if (rideW > 0.001) A.ride?.(aim, rideW, T);
        if (airW > 0.001) (this.airPose || A.air)?.(aim, airW, T);
        if (bagW > 0.001 && !over) A.bag?.(aim, bagW, T);
        // feet with IK (they hang from the root): at the end of the bent shin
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

      // --- hands on something: a ball, a cup ---
      for (const side of ['R', 'L']) {
        const to = alive ? this.hands?.[side] : null;
        if (to) handAt[side].copy(to);
        handOn[side] = damp(handOn[side], to ? 1 : 0, Math.min(1, step * 16));
        if (handOn[side] > 0.01) { model.getWorldQuaternion(modelQ); reach(side, handAt[side], handOn[side]); }
      }

      // looking around: a new target every few seconds (or whatever it is told to look at)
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
      if (deck) addRot(B.head, -deck.lean * 0.7, deck.look, 0);
      else if (alive) {
        addRot(B.head, headPitch, headYaw, 0);
        addRot(B.chest, Math.sin(T * (pose === 'run' ? 5 : 1.6)) * (pose === 'stand' || sitting ? 0.02 : 0.01), 0, 0);
      }

      // --- body: height when sitting/riding and leaning in turns and bursts ---
      if (deck) return;
      let bodyY = 0;
      if ((sitting || riding) && B.legL) {
        // where the hips end up with this animation → the body goes up or down to the seat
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

      // standing with nothing to do: a gesture now and then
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
