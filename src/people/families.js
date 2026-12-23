// Character families: everything that depends on one specific model pack lives here.
// To change models, add a family (files, names of bones and animations,
// and its "adapter" of procedural poses) and register its characters in MODELS.
//
// Logical bones used by person.js (missing ones are ignored):
//   hips (root that moves) · legL · legR (thighs) · spine (from here up = upper body)
//   chest (logo, breathing) · head · armL · armR · handR (hand for the katana) · grip (own weapon)
// Logical animations:
//   idle · walk · run · die · hit · attack · shoot · dance · fidgets[] · hold.sword · hold.gun
// What the animations do not bring (sitting, riding, typing) is drawn by the adapter, aiming
// bones in model space (+Z forward, +Y up, +X to its left) with aim().
import { say, tc } from '../i18n.js';

// ---------------------------------------------------------------------------------------
// Quaternius "Ultimate Modular Men / Women" (CC0): realistic proportions, one skeleton per
// sex, animations in a separate file per sex.
// ---------------------------------------------------------------------------------------
const bones = {
  hips: 'Body', legL: 'UpperLeg.L', legR: 'UpperLeg.R', spine: 'Abdomen', chest: 'Chest', head: 'Head',
  armL: 'UpperArm.L', armR: 'UpperArm.R', shoulderR: 'Shoulder.R', handR: 'Wrist.R', grip: 'Middle1.R',
};
// chains the adapter knows how to aim: [bone, child that marks its direction]
const chains = {
  thighL: ['UpperLeg.L', 'LowerLeg.L'], thighR: ['UpperLeg.R', 'LowerLeg.R'],
  shinL: ['LowerLeg.L'], shinR: ['LowerLeg.R'],
  uarmL: ['UpperArm.L', 'LowerArm.L'], uarmR: ['UpperArm.R', 'LowerArm.R'],
  farmL: ['LowerArm.L', 'Wrist.L'], farmR: ['LowerArm.R', 'Wrist.R'],
};
// feet with IK: they hang from the root, not from the shin; when sitting they are moved to its end
const ikFeet = [['LowerLeg.L', 'Foot.L'], ['LowerLeg.R', 'Foot.R']];
const clips = {
  idle: 'Idle', walk: 'Walk', run: 'Run', die: 'Death', hit: 'HitRecieve', attack: 'Sword_Slash',
  runBack: 'Run_Back', runLeft: 'Run_Left', runRight: 'Run_Right', punch: 'Punch_Right', punch2: 'Punch_Left', kick: 'Kick_Right',
  shoot: 'Idle_Gun_Shoot', dance: 'Wave', wave: 'Wave_Loop', sitBase: 'Idle_Neutral', roll: 'Roll',
  hold: { sword: 'Idle_Sword', gun: 'Idle_Gun_Pointing', long: 'Idle_Gun_Pointing' },
  fidgets: ['Interact', 'Wave', 'Idle_Neutral'],
};

const adapter = {
  // sitting: thighs forward, shins down (slightly forward)
  sit(aim, w) {
    aim('thighL', 0.09, -0.06, 1, w); aim('thighR', -0.09, -0.06, 1, w);
    aim('shinL', 0.03, -1, 0.12, w); aim('shinR', -0.03, -1, 0.12, w);
  },
  // hands on the keyboard: arms down and forward, forearms level, fingers tapping
  typing(aim, w, T) {
    const tl = Math.max(0, Math.sin(T * 13.3 + 1.7)) * 0.16, tr = Math.max(0, Math.sin(T * 15)) * 0.16;
    aim('uarmL', 0.2, -0.88, 0.42, w); aim('uarmR', -0.2, -0.88, 0.42, w);
    aim('farmL', -0.25, -0.22 + tl, 1, w); aim('farmR', 0.25, -0.22 + tr, 1, w);
  },
  // sitting idle: hands on the thighs
  sitIdle(aim, w) {
    aim('uarmL', 0.12, -0.9, 0.3, w); aim('uarmR', -0.12, -0.9, 0.3, w);
    aim('farmL', -0.05, -0.35, 1, w); aim('farmR', 0.05, -0.35, 1, w);
  },
  // on horseback: legs apart around the flanks, reins in front
  ride(aim, w, T) {
    const b = Math.sin(T * 7) * 0.04;
    aim('thighL', 0.5, -0.35, 0.8, w); aim('thighR', -0.5, -0.35, 0.8, w);
    aim('shinL', 0.12, -1, -0.12, w); aim('shinR', -0.12, -1, -0.12, w);
    aim('uarmL', 0.18, -0.85, 0.45, w); aim('uarmR', -0.18, -0.85, 0.45, w);
    aim('farmL', -0.15, -0.1 + b, 1, w); aim('farmR', 0.15, -0.1 - b, 1, w);
  },
  // pulling the briefcase with the left hand
  bag(aim, w) {
    aim('uarmL', 0.22, -0.9, -0.3, w); aim('farmL', 0.12, -0.9, -0.45, w);
  },
  // in the air: legs tucked in
  air(aim, w) {
    aim('thighL', 0.08, -0.55, 0.8, w); aim('thighR', -0.08, -0.7, 0.6, w);
    aim('shinL', 0, -1, -0.5, w); aim('shinR', 0, -1, -0.35, w);
  },
};

const base = {
  base: 'models/humans/', file: (id) => `${id}.glb`, height: 1.78, bones, chains, ikFeet, clips, adapter,
  subclips: { Wave_Loop: ['Wave', 0.57, 1.63] }, // the wave with the hand already up (left hand)
  seatBack: 0.13, // the hips go a bit behind the centre of the chair
  hideNodes: /^(Pistol|Sword)$/, // loose weapons of the pack: used as separate objects
  // weapons of the pack itself: taken from these files with their grip in the hand
  weapons: { sword: { file: 'f-medieval.glb', node: 'Sword' }, gun: { file: 'f-scifi.glb', node: 'Pistol' } },
  badge: { size: 0.1 }, // logo on the chest (person units)
};
export const FAMILIES = {
  qm: { ...base, id: 'qm', animFile: 'anims-m.glb' },
  qf: { ...base, id: 'qf', animFile: 'anims-f.glb', height: 1.68 },
};

// characters: id → family + visible name + type (to choose by the style of the city)
// shirt: colour (hex) of the top garment in the model's palette, if the automatic one fails
const M = (label, kind, extra) => ({ family: 'qm', label, kind, ...extra });
const F = (label, kind, extra) => ({ family: 'qf', label, kind, ...extra });
export const MODELS = {
  'm-suit': M(say('Suit'), 'office'),
  'f-suit': F(say('Suit'), 'office'),
  'f-formal': F('Formal', 'office'),
  'm-casual-2': M('Casual', 'citizen'),
  'm-casual-hoodie': M(say('Hoodie'), 'citizen'),
  'f-casual': F('Casual', 'citizen'),
  'm-punk': M('Punk', 'citizen'),
  'f-punk': F('Punk', 'citizen'),
  'm-beach': M(say('Beach'), 'citizen'),
  'm-worker': M(say('Worker'), 'worker'),
  'f-worker': F(tc('f', 'Worker'), 'worker'),
  'm-swat': M(say('Police'), 'guard'),
  'f-soldier': F(say('Soldier'), 'guard'),
  'f-scifi': F(say('Sci-fi'), 'space'),
  'm-king': M(say('King'), 'medieval'),
  'f-medieval': F('Medieval', 'medieval'),
  'f-witch': F(say('Witch'), 'medieval'),
  'm-farmer': M(say('Farmer'), 'medieval'),
  'm-adventurer': M(say('Adventurer'), 'medieval'),
  'f-adventurer': F(tc('f', 'Adventurer'), 'medieval'),
};
// roles: police (at random from the list), fallback, default player
export const ROLE_MODELS = { police: ['m-swat', 'f-soldier'], fallback: 'm-casual-2', player: 'm-casual-hoodie' };
// what each city style dresses with (weights per type) and who sits in the offices
export const POOLS = {
  urban: { citizen: 1, office: 0.45, worker: 0.25, guard: 0.04, space: 0.03, medieval: 0.02 },
  space: { citizen: 1, office: 0.4, worker: 0.2, guard: 0.05, space: 0.9, medieval: 0 },
  mars: { citizen: 0.8, office: 0.3, worker: 0.4, guard: 0.05, space: 1.2, medieval: 0 },
  medieval: { citizen: 0.15, office: 0, worker: 0.2, guard: 0, space: 0, medieval: 1.6 },
  // wasteland: a world apart (not a city style); scavengers and raiders
  wasteland: { citizen: 0.9, office: 0, worker: 0.9, guard: 0.3, space: 0, medieval: 0.45 },
};
export const AGENT_POOLS = {
  urban: { office: 1, citizen: 0.6 },
  space: { office: 1, citizen: 0.4, space: 0.6 },
  mars: { office: 1, citizen: 0.4, space: 0.8 },
  medieval: { medieval: 1 },
  wasteland: { worker: 0.6, citizen: 0.6, office: 0.3 },
};
// loose objects from other packs (in person units)
export const PROPS = {
  glasses: { file: 'models/props/aid-glasses.glb' },
  sun: { file: 'models/props/aid-sunglasses.glb' },
  bag: { file: 'models/props/item-luggage.glb' },
};
