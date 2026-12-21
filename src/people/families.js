// Familias de personajes: todo lo que depende de un paquete de modelos concreto vive aquí.
// Para cambiar de modelos se añade una familia (archivos, nombres de huesos y de animaciones,
// y su «adaptador» de posturas procedimentales) y se registran sus personajes en MODELS.
//
// Huesos lógicos que usa person.js (los que falten se ignoran):
//   hips (raíz que se mueve) · legL · legR (muslos) · spine (de aquí para arriba = medio cuerpo)
//   chest (logo, respiración) · head · armL · armR · handR (mano para la katana) · grip (arma propia)
// Animaciones lógicas:
//   idle · walk · run · die · hit · attack · shoot · dance · fidgets[] · hold.sword · hold.gun
// Lo que no traen las animaciones (sentarse, montar, teclear) lo dibuja el adaptador apuntando
// huesos en el espacio del modelo (+Z delante, +Y arriba, +X a su izquierda) con aim().

// ---------------------------------------------------------------------------------------
// Quaternius «Ultimate Modular Men / Women» (CC0): proporciones realistas, un esqueleto por
// sexo, animaciones en un archivo aparte por sexo.
// ---------------------------------------------------------------------------------------
const bones = {
  hips: 'Body', legL: 'UpperLeg.L', legR: 'UpperLeg.R', spine: 'Abdomen', chest: 'Chest', head: 'Head',
  armL: 'UpperArm.L', armR: 'UpperArm.R', shoulderR: 'Shoulder.R', handR: 'Wrist.R', grip: 'Middle1.R',
};
// cadenas que el adaptador sabe orientar: [hueso, hijo que marca su dirección]
const chains = {
  thighL: ['UpperLeg.L', 'LowerLeg.L'], thighR: ['UpperLeg.R', 'LowerLeg.R'],
  shinL: ['LowerLeg.L'], shinR: ['LowerLeg.R'],
  uarmL: ['UpperArm.L', 'LowerArm.L'], uarmR: ['UpperArm.R', 'LowerArm.R'],
  farmL: ['LowerArm.L', 'Wrist.L'], farmR: ['LowerArm.R', 'Wrist.R'],
};
// pies con IK: cuelgan de la raíz, no de la espinilla; al sentarse se llevan al final de ella
const ikFeet = [['LowerLeg.L', 'Foot.L'], ['LowerLeg.R', 'Foot.R']];
const clips = {
  idle: 'Idle', walk: 'Walk', run: 'Run', die: 'Death', hit: 'HitRecieve', attack: 'Sword_Slash',
  shoot: 'Idle_Gun_Shoot', dance: 'Wave', wave: 'Wave_Loop', sitBase: 'Idle_Neutral', roll: 'Roll',
  hold: { sword: 'Idle_Sword', gun: 'Idle_Gun_Pointing' },
  fidgets: ['Interact', 'Wave', 'Idle_Neutral'],
};

const adapter = {
  // sentado: muslos hacia delante, espinillas hacia abajo (un poco adelantadas)
  sit(aim, w) {
    aim('thighL', 0.09, -0.06, 1, w); aim('thighR', -0.09, -0.06, 1, w);
    aim('shinL', 0.03, -1, 0.12, w); aim('shinR', -0.03, -1, 0.12, w);
  },
  // manos al teclado: brazos hacia abajo y adelante, antebrazos horizontales, dedos que pican
  typing(aim, w, T) {
    const tl = Math.max(0, Math.sin(T * 13.3 + 1.7)) * 0.16, tr = Math.max(0, Math.sin(T * 15)) * 0.16;
    aim('uarmL', 0.2, -0.88, 0.42, w); aim('uarmR', -0.2, -0.88, 0.42, w);
    aim('farmL', -0.25, -0.22 + tl, 1, w); aim('farmR', 0.25, -0.22 + tr, 1, w);
  },
  // sentado sin hacer nada: manos sobre los muslos
  sitIdle(aim, w) {
    aim('uarmL', 0.12, -0.9, 0.3, w); aim('uarmR', -0.12, -0.9, 0.3, w);
    aim('farmL', -0.05, -0.35, 1, w); aim('farmR', 0.05, -0.35, 1, w);
  },
  // a caballo: piernas abiertas por los flancos, riendas delante
  ride(aim, w, T) {
    const b = Math.sin(T * 7) * 0.04;
    aim('thighL', 0.5, -0.35, 0.8, w); aim('thighR', -0.5, -0.35, 0.8, w);
    aim('shinL', 0.12, -1, -0.12, w); aim('shinR', -0.12, -1, -0.12, w);
    aim('uarmL', 0.18, -0.85, 0.45, w); aim('uarmR', -0.18, -0.85, 0.45, w);
    aim('farmL', -0.15, -0.1 + b, 1, w); aim('farmR', 0.15, -0.1 - b, 1, w);
  },
  // tirando de la maleta con la mano izquierda
  bag(aim, w) {
    aim('uarmL', 0.22, -0.9, -0.3, w); aim('farmL', 0.12, -0.9, -0.45, w);
  },
  // en el aire: piernas recogidas
  air(aim, w) {
    aim('thighL', 0.08, -0.55, 0.8, w); aim('thighR', -0.08, -0.7, 0.6, w);
    aim('shinL', 0, -1, -0.5, w); aim('shinR', 0, -1, -0.35, w);
  },
};

const base = {
  base: '/models/humans/', file: (id) => `${id}.glb`, height: 1.78, bones, chains, ikFeet, clips, adapter,
  subclips: { Wave_Loop: ['Wave', 0.57, 1.63] }, // el saludo con la mano ya arriba (mano izquierda)
  seatBack: 0.13, // la cadera va un poco detrás del centro de la silla
  hideNodes: /^(Pistol|Sword)$/, // armas sueltas del paquete: se usan como objetos aparte
  // armas del propio paquete: se sacan de estos archivos con su agarre en la mano
  weapons: { sword: { file: 'f-medieval.glb', node: 'Sword' }, gun: { file: 'f-scifi.glb', node: 'Pistol' } },
  badge: { size: 0.1 }, // logo en el pecho (unidades de persona)
};
export const FAMILIES = {
  qm: { ...base, id: 'qm', animFile: 'anims-m.glb' },
  qf: { ...base, id: 'qf', animFile: 'anims-f.glb', height: 1.68 },
};

// personajes: id → familia + nombre visible + tipo (para elegir según el estilo de la ciudad)
// shirt: color (hex) de la prenda de arriba en la paleta del modelo, si el automático falla
const M = (label, kind, extra) => ({ family: 'qm', label, kind, ...extra });
const F = (label, kind, extra) => ({ family: 'qf', label, kind, ...extra });
export const MODELS = {
  'm-suit': M('Traje', 'office'),
  'f-suit': F('Traje', 'office'),
  'f-formal': F('Formal', 'office'),
  'm-casual-2': M('Casual', 'citizen'),
  'm-casual-hoodie': M('Sudadera', 'citizen'),
  'f-casual': F('Casual', 'citizen'),
  'm-punk': M('Punk', 'citizen'),
  'f-punk': F('Punk', 'citizen'),
  'm-beach': M('Playa', 'citizen'),
  'm-worker': M('Obrero', 'worker'),
  'f-worker': F('Obrera', 'worker'),
  'm-swat': M('Policía', 'guard'),
  'f-soldier': F('Soldado', 'guard'),
  'f-scifi': F('Ciencia ficción', 'space'),
  'm-king': M('Rey', 'medieval'),
  'f-medieval': F('Medieval', 'medieval'),
  'f-witch': F('Bruja', 'medieval'),
  'm-farmer': M('Granjero', 'medieval'),
  'm-adventurer': M('Aventurero', 'medieval'),
  'f-adventurer': F('Aventurera', 'medieval'),
};
// papeles: policía (al azar entre la lista), reserva, jugador por defecto
export const ROLE_MODELS = { police: ['m-swat', 'f-soldier'], fallback: 'm-casual-2', player: 'm-casual-hoodie' };
// con qué se viste cada estilo de ciudad (pesos por tipo) y quién se sienta en las torres
export const POOLS = {
  urban: { citizen: 1, office: 0.45, worker: 0.25, guard: 0.04, space: 0.03, medieval: 0.02 },
  space: { citizen: 1, office: 0.4, worker: 0.2, guard: 0.05, space: 0.9, medieval: 0 },
  mars: { citizen: 0.8, office: 0.3, worker: 0.4, guard: 0.05, space: 1.2, medieval: 0 },
  medieval: { citizen: 0.15, office: 0, worker: 0.2, guard: 0, space: 0, medieval: 1.6 },
  // páramo: mundo aparte (no es estilo de ciudad); chatarreros y saqueadores
  wasteland: { citizen: 0.9, office: 0, worker: 0.9, guard: 0.3, space: 0, medieval: 0.45 },
};
export const AGENT_POOLS = {
  urban: { office: 1, citizen: 0.6 },
  space: { office: 1, citizen: 0.4, space: 0.6 },
  mars: { office: 1, citizen: 0.4, space: 0.8 },
  medieval: { medieval: 1 },
  wasteland: { worker: 0.6, citizen: 0.6, office: 0.3 },
};
// objetos sueltos de otros paquetes (en unidades de persona)
export const PROPS = {
  glasses: { file: '/models/props/aid-glasses.glb' },
  sun: { file: '/models/props/aid-sunglasses.glb' },
  bag: { file: '/models/props/item-luggage.glb' },
};
