// Paleta de la colonia marciana: regolito oxidado, módulos de composite blanco/beige,
// bandas naranja y gris oscuro, luces cálidas y balizas naranjas.
export const MARS = {
  // terreno
  regolith: 0xb0532e,
  regolithLight: 0xc9713f,
  regolithPale: 0xd99263,
  regolithDark: 0x86391f,
  craterDark: 0x6e2c18,
  strata: [0x9c4628, 0xbb6236, 0x7f3620, 0xa8542f],
  compacted: 0xa65a3a,
  rock: 0x6a2f1d,
  rockDark: 0x4a2014,
  // colonia
  hab: 0xebe5d8,
  habBeige: 0xd8ccb4,
  habOrange: 0xe0622a,
  habDark: 0x3a3c42,
  habMid: 0x6d7077,
  metal: 0x8d8f94,
  metalDark: 0x55585e,
  glassDark: 0x1a1412,
  solar: 0x1b2742,
  // luces
  warm: 0xffb56b,
  beacon: 0xff7424,
  red: 0xff3a24,
  green: 0x5dff8f,
  ice: 0xbfe6ff,
  fog: 0xc98a5c,
  accents: [0xff7a2a, 0x3fd6c8, 0xffc23d, 0x86e36b, 0x6fb0ff, 0xff5c6c, 0xc79bff, 0xf4e3c3],
};

export const METAL = { metalness: 0.45, roughness: 0.5 };
export const MATTE = { metalness: 0.05, roughness: 0.78 };
