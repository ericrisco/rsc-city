// Aspecto de la sede (suelo, muebles, cancha) en cada estilo de la ciudad.
import * as THREE from 'three';
import { T } from '../theme.js';
import { rng } from '../kit.js';

const STYLES = {
  urban: {
    glow: false, floor: ['#d9bf98', '#cdb088', '#e2cba8'], floorKind: 'planks', hall: 0xe9e4da, base: 0xb7b1a6, facade: 0xf1ece2, trim: 0x2e333c,
    desk: 0xf6f3ec, leg: 0x3a3f48, chair: 0x343b47, soft: [0x3d5a80, 0xd98c5f, 0x5f8f7a], wood: 0xb98556, woodDark: 0x7a5233, metal: 0xc3c8ce, dark: 0x2e333c,
    pot: 0xf4f1e8, leaf: [0x5fb36a, 0x4fa35e, 0x3f9455], counter: 0xf4f1ea, carpet: 0.42, carpetTo: 0xf2ede2,
    roof: 0xd8d3c7, roofTrim: 0x8f969e, sky: 0x9fc8de, pave: 0xe4ddcf, paveB: 0xcfc6b5, lawn: 0x8cc46a,
    court: 0xd9774a, courtB: 0x2f7f86, line: 0xd9d6cd, lamp: 0xffe2a8, text: '#2e333c',
  },
  space: {
    glow: true, floor: ['#303846', '#2b323f', '#353e4d'], floorKind: 'deck', hall: 0x3a4454, base: 0x2b313d, facade: 0xe3e7ee, trim: 0x2b313d,
    desk: 0x2f3746, leg: 0xe3e7ee, chair: 0x4a5568, soft: [0x3b4a6b, 0x5b4a8a, 0x2f6f7a], wood: 0xe3e7ee, woodDark: 0x6b7484, metal: 0x9aa3b2, dark: 0x1a1f29,
    pot: 0xe3e7ee, leaf: [0x2dd4bf, 0x34d399, 0x5fb36a], counter: 0xe3e7ee, carpet: 0.72, carpetTo: 0x232b3a,
    roof: 0x3a4252, roofTrim: 0x6b7484, sky: 0x38e1ff, pave: 0x3a4250, paveB: 0x2b313d, lawn: 0x2f4a4a,
    court: 0x1b2333, courtB: 0x2a2350, line: 0x38e1ff, lamp: 0x9fe8ff, text: '#dff8ff',
  },
  medieval: {
    glow: false, floor: ['#a57a4c', '#94693e', '#b3885a'], floorKind: 'planks', hall: 0xb9ae9c, base: 0x7d7366, facade: 0xf0e4c8, trim: 0x5a3b24,
    desk: 0x9a6a3e, leg: 0x5a3b24, chair: 0x6b4a2e, soft: [0xb3392f, 0x2f5f9e, 0x3f7f4a], wood: 0x8a5a34, woodDark: 0x5a3b24, metal: 0x3a3632, dark: 0x3a3632,
    pot: 0xa8553a, leaf: [0x5f8f3e, 0x6e9e45, 0x557f38], counter: 0x8a5a34, carpet: 0.3, carpetTo: 0xc9a97a,
    roof: 0x9a4b33, roofTrim: 0x5a3b24, sky: 0xd9b46a, pave: 0xc6bba6, paveB: 0xa89e8c, lawn: 0x8fb35a,
    court: 0xb98c58, courtB: 0xa57846, line: 0xf0e4c8, lamp: 0xffb35c, text: '#3a2617',
  },
  mars: {
    glow: true, floor: ['#d9cdb8', '#cfc2ab', '#e2d7c4'], floorKind: 'deck', hall: 0xc9b9a0, base: 0x55585e, facade: 0xebe5d8, trim: 0x3a3c42,
    desk: 0xf1ece0, leg: 0x55585e, chair: 0x3a3c42, soft: [0xe0622a, 0x3f8f88, 0x6d7077], wood: 0xd8ccb4, woodDark: 0x8d8f94, metal: 0x8d8f94, dark: 0x3a3c42,
    pot: 0xebe5d8, leaf: [0x86e36b, 0x5fb36a, 0x4fa35e], counter: 0xebe5d8, carpet: 0.45, carpetTo: 0xd9cdb8,
    roof: 0xebe5d8, roofTrim: 0xe0622a, sky: 0xffd0a0, pave: 0xc9a88c, paveB: 0xb08a6c, lawn: 0x9a5a3a,
    court: 0x9a4526, courtB: 0x7a3a20, line: 0xffe2c0, lamp: 0xffe2c0, text: '#3a2a20',
  },
};

export const hqStyle = () => STYLES[T.id] || STYLES.urban;

// suelo de la nave: tarima (madera) o planchas (metal), una textura que se repite cada 6 m
export function floorMaterial(w, d) {
  const S = hqStyle();
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d'), r = rng(77);
  const pick = () => S.floor[Math.floor(r() * S.floor.length)];
  if (S.floorKind === 'planks') {
    for (let y = 0; y < 16; y++) {
      const off = Math.floor(r() * 256);
      for (let k = -1; k < 3; k++) { g.fillStyle = pick(); g.fillRect(off + k * 256, y * 32, 254, 31); }
    }
    g.fillStyle = 'rgba(60, 35, 15, .28)';
    for (let y = 0; y < 16; y++) g.fillRect(0, y * 32 + 31, 512, 1);
  } else {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = pick(); g.fillRect(x * 128, y * 128, 128, 128); }
    g.strokeStyle = 'rgba(0, 0, 0, .22)'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 512); g.moveTo(0, i * 128); g.lineTo(512, i * 128); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 6, d / 6);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, metalness: 0.05 });
}

// rótulo: texto sobre un lienzo → { mat, ratio }. fg/bg son CSS; bg null = transparente (texto en el suelo)
export function textMaterial(text, { fg = '#fff', bg = null, bar = null, px = 96, pad = 40, max = 1400, weight = 800 } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = (s) => `${weight} ${s}px Inter, system-ui, -apple-system, sans-serif`;
  g.font = font(px);
  const w = Math.min(max, Math.ceil(g.measureText(text).width) + pad * 2 + (bar ? 24 : 0));
  c.width = w; c.height = Math.round(px * 1.5);
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
  if (bar) { g.fillStyle = bar; g.fillRect(0, 0, 20, c.height); }
  let s = px;
  g.font = font(s);
  while (g.measureText(text).width > w - pad * 2 && s > 30) { s -= 4; g.font = font(s); }
  g.fillStyle = fg; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillText(text, w / 2 + (bar ? 10 : 0), c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return { mat: new THREE.MeshBasicMaterial({ map: t, transparent: !bg, toneMapped: false, depthWrite: !!bg, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), ratio: c.width / c.height };
}
