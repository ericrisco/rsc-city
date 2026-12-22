// Palette, shared materials, tweens and small helpers.
import * as THREE from 'three';
import { say } from './i18n.js';

// Space port palette
export const SPACE = {
  deck: 0x2b313d,
  deckLight: 0x3a4250,
  deckEdge: 0x4a5363,
  lane: 0x121722,
  hull: 0xe3e7ee,
  hullDark: 0x9aa3b2,
  hullDeep: 0x1a1f29,
  metal: 0x6b7484,
  glassDark: 0x0f1a2a,
  cyan: 0x38e1ff,
  teal: 0x2dd4bf,
  orange: 0xff8a3d,
  magenta: 0xe879f9,
  violet: 0x8b5cf6,
  warn: 0xffc53d,
  accents: [0x38e1ff, 0xff8a3d, 0xa78bfa, 0x34d399, 0xf472b6, 0xfacc15, 0x60a5fa, 0xfb7185],
};

export const COLORS = {
  grass: 0x9ccf7a,
  grassDark: 0x86bd66,
  road: 0x4a4f5c,
  roadLine: 0xf4f1e8,
  sidewalk: 0xe6e0d4,
  slabTop: 0x9ccf7a,
  slabSide: 0xc79a6b,
  slabDeep: 0x9c7552,
  water: 0x7fc8e8,
  trunk: 0x8a5a3c,
  leaf: [0x5fb36a, 0x4fa35e, 0x7cc56f, 0x3f9455],
  wood: 0xd9b48a,
  woodDark: 0xa97b55,
  floor: 0xeadbc4,
  carpet: 0xb9c7d6,
  white: 0xf7f5f0,
  metal: 0x9aa3ad,
  dark: 0x2f3440,
  glass: 0x9fd3f0,
  screenOff: 0x1d2330,
  status: {
    working: 0x3b82f6,
    help: 0xef4444,
    done: 0x22c55e,
    idle: 0x9ca3af,
    home: 0x6b7280,
  },
  claude: 0xd97757,
  codex: 0x10a37f,
  // pastel facades, one per project
  facades: [0xf2c6a0, 0xa8d5e2, 0xf6e3a1, 0xc9b6e4, 0xf4b6b6, 0xb7e1c1, 0xe8d3b9, 0xa9c4eb, 0xf0c9de, 0xcfe3a3],
  roofs: [0xe07a5f, 0x3d5a80, 0x81b29a, 0xf2cc8f, 0x6d597a, 0xb56576, 0x457b9d, 0x9a8c98],
  cars: [0xef476f, 0xffd166, 0x06d6a0, 0x118ab2, 0xf78c6b, 0xffffff, 0x8338ec, 0x3a86ff],
  skin: [0xf5d0b5, 0xe8b894, 0xc98e6a, 0x9c6a4a, 0x7a4e35, 0xf2c9a8],
  hair: [0x2b1d14, 0x5a3825, 0x1a1a1a, 0xc28e4f, 0x8c4a2f, 0xd9c7a1, 0x6b6b6b],
  pants: [0x334155, 0x1e293b, 0x475569, 0x3f3a52, 0x52525b],
};

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.02, ...opts }));
  }
  return matCache.get(key);
}

// material that glows (the bloom picks it up): no light, no tone mapping
const neonCache = new Map();
export function neon(color, intensity = 2.2, opacity = 1) {
  const key = color + ':' + intensity + ':' + opacity;
  if (!neonCache.has(key)) {
    const c = new THREE.Color(color).multiplyScalar(intensity);
    neonCache.set(key, new THREE.MeshBasicMaterial({ color: c, toneMapped: false, transparent: opacity < 1, opacity }));
  }
  return neonCache.get(key);
}

export function neonBox(w, h, d, color, intensity) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), neon(color, intensity));
}

// neon frame: 4 thin strips on the edge of a square (not a whole plate)
export function neonFrame(w, d, color, intensity = 1.6, t = 0.06) {
  const g = new THREE.Group();
  const m = neon(color, intensity);
  for (const [bw, bd, x, z] of [[w, t, 0, d / 2], [w, t, 0, -d / 2], [t, d, w / 2, 0], [t, d, -w / 2, 0]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, t, bd), m);
    b.position.set(x, 0, z);
    g.add(b);
  }
  return g;
}

// deck plates: panel texture generated once
let deckTex = null;
export function deckTexture() {
  if (deckTex) return deckTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c9ced8';
  g.fillRect(0, 0, 256, 256);
  const r = rng(99);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const v = 196 + Math.floor(r() * 26);
    g.fillStyle = `rgb(${v},${v + 2},${v + 8})`;
    g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    g.fillStyle = 'rgba(0,0,0,.25)';
    for (const [dx, dy] of [[6, 6], [56, 6], [6, 56], [56, 56]]) g.fillRect(x * 64 + dx, y * 64 + dy, 2, 2);
  }
  g.strokeStyle = 'rgba(0,0,0,.35)';
  g.lineWidth = 2;
  for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 256); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(256, i * 64); g.stroke(); }
  deckTex = new THREE.CanvasTexture(c);
  deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping;
  deckTex.colorSpace = THREE.SRGBColorSpace;
  deckTex.anisotropy = 8;
  return deckTex;
}

export function deckMat(color, repeat) {
  const t = deckTexture().clone();
  t.needsUpdate = true;
  t.repeat.set(repeat, repeat);
  return new THREE.MeshStandardMaterial({ color, map: t, roughness: 0.55, metalness: 0.35 });
}

export function box(w, h, d, color, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'object' ? color : mat(color, opts));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function cyl(rt, rb, h, seg, color, opts) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, opts));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function at(obj, x, y, z) {
  obj.position.set(x, y, z);
  return obj;
}

// stable pseudo-random number from a text
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const pick = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];

// ---------- tweens ----------
const tweens = new Set();
export const ease = {
  linear: (t) => t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  back: (t) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
};

export function tween(duration, onUpdate, { easing = ease.inOut, delay = 0, onDone } = {}) {
  const tw = { t: -delay, duration, onUpdate, easing, onDone, dead: false };
  tweens.add(tw);
  return { cancel: () => { tw.dead = true; tweens.delete(tw); } };
}

export function updateTweens(dt) {
  for (const tw of tweens) {
    if (tw.dead) continue;
    tw.t += dt;
    if (tw.t < 0) continue;
    const k = Math.min(1, tw.t / tw.duration);
    tw.onUpdate(tw.easing(k), k);
    if (k >= 1) {
      tweens.delete(tw);
      tw.onDone?.();
    }
  }
}

// ---------- logo textures ----------
const texCache = new Map();
export function logoTexture(provider) {
  if (texCache.has(provider)) return texCache.get(provider);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.roundRect(4, 4, 120, 120, 28);
  g.fill();
  const img = new Image();
  img.onload = () => {
    if (provider === 'codex') {
      g.drawImage(img, 22, 22, 84, 84);
    } else {
      g.drawImage(img, 14, 14, 100, 100);
    }
    tex.needsUpdate = true;
  };
  img.src = provider === 'codex' ? '/logos/openai.svg' : '/logos/claude.png';
  texCache.set(provider, tex);
  return tex;
}

export function timeAgo(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return say('just now');
  const m = Math.round(s / 60);
  if (m < 60) return say('{m} min ago', { m });
  const h = Math.round(m / 60);
  if (h < 48) return say('{h} h ago', { h });
  return say('{d} days ago', { d: Math.round(h / 24) });
}

export const STATUS_LABEL = {
  working: say('Working'),
  help: say('Needs help'),
  done: say('Finished'),
  idle: say('Free'),
  home: say('At home'),
};
