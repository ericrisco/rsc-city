// Personas low poly estilizadas (v3). Nunca un robot: el agente se identifica por el logo
// (Claude u OpenAI) en el pecho y por el color de la ropa.
//
// Todo el aspecto sale de un «look» (objeto JSON plano): piel, complexión, altura, peinado,
// barba, ojos, ropa, calzado y accesorios. Sin look, sale uno al azar a partir del id.
// Las geometrías se fusionan por pieza y se comparten entre todas las personas; los
// materiales se cachean por color. ~30-40 mallas por persona.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS, mat, rng, pick, hash, logoTexture } from './kit.js';

const PI = Math.PI;
const SEAT_Y = 0.42; // altura de la cadera sentada (asiento de las sillas)
const HIP_Y = 0.9;
const WAIST_Y = 1.0; // pivote del torso (giro del ataque y corte por la mitad)
const HEAD_Y = 1.685;
const ATTACK_TIME = 0.35;

// ---------------------------------------------------------------------------------------
// Opciones del look (con etiquetas para el personalizador)
// ---------------------------------------------------------------------------------------
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const SKINS = [0xfbe0cc, 0xf5d0b5, 0xeebc98, 0xdca47c, 0xc68c64, 0xa86f4c, 0x8a5636, 0x6b412a, 0x4b2c1d];
const HAIRS = [0x1c1612, 0x3a2418, 0x5a3825, 0x8c4a2f, 0xb5652e, 0xd9a55a, 0xeed9a8, 0x8f8f8f, 0xe8e8e8, 0x3b82f6, 0xec4899, 0x22c55e, 0x8b5cf6];
const NATURAL_HAIRS = 9;
const EYES = [0x3b2414, 0x6b4423, 0x8a6a2f, 0x3f7a4a, 0x3d7cc9, 0x6b7c8f];
const CLOTHES = [0xd97757, 0x10a37f, 0x111827, 0x374151, 0xf4f4f5, 0x1e3a8a, 0x2563eb, 0x38bdf8, 0x0f766e, 0x16a34a, 0x84cc16, 0xfacc15, 0xf97316, 0xdc2626, 0xbe185d, 0xa855f7, 0x5b4636, 0xc8b08a];
const PANTS = [0x2f4a72, 0x1e293b, 0x334155, 0x475569, 0x111827, 0x52525b, 0x3f3a52, 0x5b4636, 0xc8b08a, 0x14532d, 0xf4f4f5, 0x7f1d1d];
const SHOE_COLORS = [0xf4f4f5, 0x111827, 0x7c2d12, 0x334155, 0xe11d48, 0x0f766e, 0x2563eb, 0xfacc15, 0x8b5e34];
const ACC_COLORS = [0x111827, 0xf4f4f5, 0xd97757, 0x10a37f, 0x2563eb, 0xdc2626, 0xfacc15, 0xa855f7, 0xec4899, 0x5b4636, 0x84cc16];

const ch = (id, label) => ({ id, label });
export const LOOK_OPTIONS = {
  skin: { label: 'Piel', colors: SKINS.map(hex) },
  body: { label: 'Complexión', choices: [ch('slim', 'Delgada'), ch('regular', 'Media'), ch('strong', 'Fuerte')] },
  height: { label: 'Altura', choices: [ch(0.94, 'Baja'), ch(1, 'Media'), ch(1.06, 'Alta')] },
  eyes: { label: 'Ojos', colors: EYES.map(hex) },
  brows: { label: 'Cejas', choices: [ch('normal', 'Normales'), ch('thick', 'Gruesas'), ch('thin', 'Finas')] },
  mouth: { label: 'Expresión', choices: [ch('smile', 'Sonrisa'), ch('grin', 'Risa'), ch('neutral', 'Neutral'), ch('serious', 'Seria')] },
  freckles: { label: 'Pecas', toggle: true },
  facial: { label: 'Vello facial', choices: [ch('none', 'Nada'), ch('stache', 'Bigote'), ch('goatee', 'Perilla'), ch('short', 'Barba corta'), ch('full', 'Barba larga')] },
  hair: {
    label: 'Peinado',
    choices: [ch('short', 'Corto'), ch('buzz', 'Rapado'), ch('spiky', 'De punta'), ch('curly', 'Rizado'), ch('afro', 'Afro'), ch('bob', 'Melena'),
      ch('long', 'Largo'), ch('ponytail', 'Coleta'), ch('bun', 'Moño'), ch('mohawk', 'Cresta'), ch('bald', 'Calvo')],
  },
  hairColor: { label: 'Color del pelo', colors: HAIRS.map(hex) },
  top: { label: 'Parte de arriba', choices: [ch('tee', 'Camiseta'), ch('shirt', 'Camisa'), ch('hoodie', 'Sudadera'), ch('jacket', 'Chaqueta'), ch('tank', 'Tirantes')] },
  topColor: { label: 'Color de arriba', colors: CLOTHES.map(hex) },
  top2Color: { label: 'Camiseta de dentro', colors: CLOTHES.map(hex), when: (l) => l.top === 'jacket' },
  bottom: { label: 'Parte de abajo', choices: [ch('jeans', 'Pantalón'), ch('track', 'Chándal'), ch('shorts', 'Cortos'), ch('skirt', 'Falda')] },
  bottomColor: { label: 'Color de abajo', colors: PANTS.map(hex) },
  shoes: { label: 'Calzado', choices: [ch('sneakers', 'Zapatillas'), ch('boots', 'Botas'), ch('dress', 'Zapatos')] },
  shoesColor: { label: 'Color del calzado', colors: SHOE_COLORS.map(hex) },
  hat: { label: 'Gorro', choices: [ch('none', 'Nada'), ch('cap', 'Gorra'), ch('beanie', 'Gorro de lana')] },
  hatColor: { label: 'Color del gorro', colors: ACC_COLORS.map(hex), when: (l) => l.hat !== 'none' },
  glasses: { label: 'Gafas', choices: [ch('none', 'Nada'), ch('glasses', 'Gafas'), ch('sun', 'Gafas de sol')] },
  headphones: { label: 'Cascos', toggle: true },
  earrings: { label: 'Pendientes', toggle: true },
  backpack: { label: 'Mochila', toggle: true },
  accColor: { label: 'Color de cascos y mochila', colors: ACC_COLORS.map(hex), when: (l) => l.headphones || l.backpack },
};

export const DEFAULT_PLAYER_LOOK = Object.freeze({
  skin: hex(0xeebc98), body: 'regular', height: 1,
  eyes: hex(0x6b4423), brows: 'normal', mouth: 'smile', freckles: false, facial: 'none',
  hair: 'short', hairColor: hex(0x3a2418),
  top: 'jacket', topColor: hex(0x111827), top2Color: hex(0xd97757),
  bottom: 'jeans', bottomColor: hex(0x2f4a72),
  shoes: 'sneakers', shoesColor: hex(0xf4f4f5),
  hat: 'cap', hatColor: hex(0xf97316), glasses: 'none',
  headphones: false, earrings: false, backpack: false, accColor: hex(0x111827),
});

const ids = (k) => LOOK_OPTIONS[k].choices.map((c) => c.id);
export function randomLook(seed = Math.random() * 1e9) {
  const r = rng(typeof seed === 'number' ? Math.floor(seed) : hash(String(seed)));
  const w = (pairs) => { let s = 0; for (const [, p] of pairs) s += p; let x = r() * s; for (const [v, p] of pairs) { if ((x -= p) <= 0) return v; } return pairs[0][0]; };
  const hair = w([['short', 5], ['buzz', 3], ['spiky', 2], ['curly', 3], ['afro', 1.5], ['bob', 2.5], ['long', 3], ['ponytail', 2.5], ['bun', 2], ['mohawk', 0.7], ['bald', 1.2]]);
  const longish = ['bob', 'long', 'ponytail', 'bun'].includes(hair);
  const hairC = r() < 0.06 ? HAIRS[NATURAL_HAIRS + Math.floor(r() * (HAIRS.length - NATURAL_HAIRS))] : HAIRS[Math.floor(r() * 7)];
  return {
    skin: hex(pick(SKINS, r)),
    body: w([['slim', 3], ['regular', 5], ['strong', 2.5]]),
    height: pick([0.94, 0.97, 1, 1, 1.03, 1.06], r),
    eyes: hex(pick(EYES, r)),
    brows: w([['normal', 5], ['thick', 2], ['thin', 2]]),
    mouth: w([['smile', 5], ['grin', 1.5], ['neutral', 3], ['serious', 1]]),
    freckles: r() < 0.12,
    facial: longish ? 'none' : w([['none', 7], ['stache', 0.6], ['goatee', 1], ['short', 1.5], ['full', 0.8]]),
    hair,
    hairColor: hex(hairC),
    top: w([['tee', 5], ['shirt', 2], ['hoodie', 3], ['jacket', 2.5], ['tank', 0.6]]),
    topColor: hex(pick(CLOTHES, r)),
    top2Color: hex(pick(CLOTHES, r)),
    bottom: w([['jeans', 7], ['track', 1.5], ['shorts', 1.2], ['skirt', longish ? 1.6 : 0.3]]),
    bottomColor: hex(pick(PANTS, r)),
    shoes: w([['sneakers', 6], ['boots', 1.5], ['dress', 1.5]]),
    shoesColor: hex(pick(SHOE_COLORS, r)),
    hat: w([['none', 9], ['cap', 1], ['beanie', 0.8]]),
    hatColor: hex(pick(ACC_COLORS, r)),
    glasses: w([['none', 7], ['glasses', 2.4], ['sun', 0.5]]),
    headphones: r() < 0.16,
    earrings: r() < 0.15,
    backpack: r() < 0.08,
    accColor: hex(pick(ACC_COLORS, r)),
  };
}

// normaliza un look (rellena huecos y valores desconocidos con los del aleatorio)
function normLook(look, base) {
  const l = { ...base, ...(look || {}) };
  for (const k of ['body', 'brows', 'mouth', 'facial', 'hair', 'top', 'bottom', 'shoes', 'hat', 'glasses']) if (!ids(k).includes(l[k])) l[k] = base[k];
  l.height = Math.min(1.12, Math.max(0.88, Number(l.height) || 1));
  return l;
}
const num = (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16) || 0);

// ---------------------------------------------------------------------------------------
// Geometrías (cacheadas y fusionadas por pieza)
// ---------------------------------------------------------------------------------------
const G = new Map();
const geo = (k, make) => { let g = G.get(k); if (!g) { g = make(); G.set(k, g); } return g; };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function tf(g, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  _e.set(r[0], r[1], r[2]);
  _q.setFromEuler(_e);
  g.applyMatrix4(_m.compose(_v.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2])));
  return g;
}
function merge(list) {
  const parts = list.filter(Boolean).map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
    if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((n.attributes.position.count) * 2), 2));
    return n;
  });
  return mergeGeometries(parts);
}
const lathe = (pts, seg = 12) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

// forma de la cabeza: mandíbula más estrecha, nuca algo más llena, un poco alargada
function headShape(v, R, jaw = true) {
  const ny = v.y / R;
  if (jaw && ny < 0) { const k = Math.pow(-ny, 1.5); v.x *= 1 - 0.2 * k; v.z *= 1 - 0.07 * k; }
  if (v.z < 0) v.z *= 1.06;
  v.y *= 1.1;
  return v;
}
const HEAD_R = 0.15;

// Cascarón sobre la cabeza: α = ángulo alrededor de Y (0 = frente), θ = desde arriba (0) hasta abajo (π).
// top(α) y bottom(α) dan la ventana; vol(t, α) engorda; hang > 0 hace que lo que pasa del ecuador caiga recto.
function shell({ R = HEAD_R, a0 = -PI, a1 = PI, top = () => 0, bottom, ws = 28, hs = 10, vol = null, hang = 0, rimIn = 0.97, rimTop = false, jaw = true }) {
  const pos = [], uv = [], index = [];
  const rows = [];
  if (rimTop) rows.push({ t: 0, inner: true });
  for (let j = 0; j <= hs; j++) rows.push({ t: j / hs, inner: false });
  if (rimIn) rows.push({ t: 1, inner: true });
  const v = new THREE.Vector3();
  for (const { t, inner } of rows) {
    for (let i = 0; i <= ws; i++) {
      const u = i / ws, a = a0 + (a1 - a0) * u;
      const th0 = top(a), th1 = bottom(a);
      const th = th0 + (th1 - th0) * t;
      const rr = inner ? HEAD_R * rimIn : R * (1 + (vol ? vol(t, a, th) : 0));
      if (hang && th > PI / 2) {
        const drop = (th - PI / 2) * rr * hang;
        v.set(Math.sin(a) * rr, -drop, Math.cos(a) * rr);
        headShape(v, rr, false);
      } else {
        v.set(Math.sin(th) * Math.sin(a) * rr, Math.cos(th) * rr, Math.sin(th) * Math.cos(a) * rr);
        headShape(v, rr, jaw);
      }
      pos.push(v.x, v.y, v.z);
      uv.push(u, 1 - t);
    }
  }
  const ring = ws + 1;
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < ws; i++) {
      const a = j * ring + i + 1, b = j * ring + i, c = (j + 1) * ring + i, d = (j + 1) * ring + i + 1;
      index.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
// línea suave periódica a partir de puntos clave [α, θ/π] (simétrica si sym)
function curve(keys, sym = true) {
  const k = sym ? [...keys.map(([a, t]) => [-a, t]).reverse(), ...keys] : keys;
  const pts = k.filter((p, i, arr) => i === 0 || p[0] !== arr[i - 1][0]).sort((x, y) => x[0] - y[0]);
  return (a) => {
    if (a <= pts[0][0]) return pts[0][1] * PI;
    for (let i = 1; i < pts.length; i++) {
      if (a <= pts[i][0]) {
        const [a0, t0] = pts[i - 1], [a1, t1] = pts[i];
        const f = (a - a0) / (a1 - a0), s = f * f * (3 - 2 * f);
        return (t0 + (t1 - t0) * s) * PI;
      }
    }
    return pts[pts.length - 1][1] * PI;
  };
}
const flat = (x) => () => x * PI;

const headGeo = () => geo('head', () => {
  const g = new THREE.SphereGeometry(HEAD_R, 18, 14);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); headShape(v, HEAD_R); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
});
const faceGeo = () => geo('face', () => shell({ R: HEAD_R * 1.012, a0: -0.8, a1: 0.8, top: flat(0.28), bottom: flat(0.74), ws: 12, hs: 10, rimIn: 0 }));
const noseGeo = () => geo('nose', () => merge([
  tf(new THREE.SphereGeometry(0.026, 8, 6), [0, -0.034, 0.148], [0, 0, 0], [0.8, 0.85, 0.95]),
  tf(new THREE.SphereGeometry(0.016, 6, 4), [0, -0.012, 0.15], [0, 0, 0], [0.8, 1.6, 0.8]),
]));
const earsGeo = () => geo('ears', () => merge([-1, 1].map((sx) => tf(new THREE.SphereGeometry(0.036, 8, 6), [0.145 * sx, -0.012, -0.008], [0, 0.3 * sx, 0], [0.42, 1, 0.75]))));

// ---- pelo ----
const HAT_LINE = 0.4; // por debajo del gorro solo asoma el pelo de los lados y la nuca
function hairGeo(style, hat) {
  return geo(`hair:${style}:${hat}`, () => {
    const from = hat ? (a) => HAT_LINE * PI : null;
    const cap = (keys, volFn, extra = {}) => {
      const bottom = curve(keys);
      const top = from ? (a) => Math.min(from(a), bottom(a) - 0.001) : () => 0;
      return shell({ R: HEAD_R * 1.04, top, bottom, vol: volFn, rimTop: !!hat, ws: 30, hs: hat ? 3 : 8, ...extra });
    };
    const shortLine = [[0, 0.27], [0.5, 0.29], [1.0, 0.36], [1.22, 0.54], [1.36, 0.54], [1.5, 0.42], [2.1, 0.52], [PI, 0.6]];
    const parts = [];
    const rnd = rng(hash(style));
    if (style === 'short') {
      parts.push(cap(shortLine, (t, a) => 0.07 * (1 - t) * (1 - t) + 0.02 + (a < 0 && a > -1.2 ? 0.03 * (1 - t) : 0)));
    } else if (style === 'buzz') {
      parts.push(cap(shortLine.map(([a, t]) => [a, t + 0.02]), () => 0.012));
    } else if (style === 'spiky') {
      parts.push(cap(shortLine, () => 0.025));
      if (!hat) for (let i = 0; i < 11; i++) {
        const a = (i / 11) * PI * 2 + rnd() * 0.3, th = 0.12 + rnd() * 0.22, rr = 0.155;
        const dir = new THREE.Vector3(Math.sin(th * PI) * Math.sin(a), Math.cos(th * PI) * 1.1, Math.sin(th * PI) * Math.cos(a)).normalize();
        const c = new THREE.ConeGeometry(0.04, 0.11, 5);
        c.translate(0, 0.055, 0);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().add(new THREE.Vector3(0, 0.6, -0.25)).normalize()));
        c.translate(dir.x * rr, dir.y * rr * 1.05, dir.z * rr);
        parts.push(c);
      }
    } else if (style === 'curly' || style === 'afro') {
      const big = style === 'afro';
      const line = big ? [[0, 0.26], [0.9, 0.32], [1.25, 0.56], [1.5, 0.5], [PI, 0.66]] : [[0, 0.24], [0.9, 0.32], [1.25, 0.5], [1.5, 0.46], [PI, 0.62]];
      parts.push(cap(line, (t, a) => (big ? 0.5 * Math.pow(1 - t, 0.7) * (1 - 0.35 * Math.cos(a) * (1 - t)) : 0.07 * (1 - t)) + 0.02 + 0.025 * Math.sin(a * 7) * Math.sin(t * 9), { jaw: false }));
      const n = hat ? (big ? 12 : 8) : (big ? 26 : 20);
      for (let i = 0; i < n; i++) {
        const a = rnd() * PI * 2 - PI, line2 = curve(line)(a) / PI;
        const tmin = hat ? HAT_LINE : 0.05;
        if (line2 < tmin + 0.06) { rnd(); rnd(); rnd(); rnd(); continue; }
        const tt = tmin + rnd() * Math.max(0.02, line2 - tmin - 0.03);
        const rr = HEAD_R * (big ? 1.04 + 0.48 * Math.pow(1 - tt / line2, 0.7) * (1 - 0.35 * Math.cos(a) * (1 - tt / line2)) : 1.12);
        const v = headShape(new THREE.Vector3(Math.sin(tt * PI) * Math.sin(a) * rr, Math.cos(tt * PI) * rr, Math.sin(tt * PI) * Math.cos(a) * rr), rr, false);
        parts.push(tf(new THREE.IcosahedronGeometry((big ? 0.06 : 0.045) + rnd() * 0.02, 0), [v.x, v.y, v.z], [rnd() * 3, rnd() * 3, 0]));
      }
    } else if (style === 'bob' || style === 'long') {
      const len = style === 'bob' ? 0.68 : 0.98;
      const fringe = style === 'bob' ? 0.38 : 0.27;
      const line = [[0, fringe], [0.5, fringe + 0.02], [0.85, 0.42], [1.05, len], [PI, len]];
      parts.push(cap(line, (t, a) => 0.06 * (1 - t) + 0.05 + (style === 'long' ? 0.025 * Math.abs(Math.sin(a * 6)) * t : 0.02 * t), { hang: 1.0, ws: 36 }));
      if (style === 'long' && !hat) parts.push(tf(new THREE.SphereGeometry(0.055, 10, 6), [0.04, 0.125, 0.115], [0.5, 0, -0.4], [1.6, 0.5, 0.8]));
    } else if (style === 'ponytail' || style === 'bun') {
      parts.push(cap([[0, 0.27], [0.6, 0.3], [1.1, 0.4], [1.3, 0.52], [1.5, 0.44], [PI, 0.6]], () => 0.025));
      if (style === 'ponytail') {
        const tail = lathe([[0, 0.02], [0.04, 0.01], [0.055, -0.06], [0.05, -0.2], [0.03, -0.3], [0, -0.33]], 10);
        parts.push(tf(tail, [0, 0.03, -0.18], [-0.35, 0, 0]));
        parts.push(tf(new THREE.TorusGeometry(0.03, 0.012, 5, 10), [0, 0.035, -0.172], [PI / 2 - 0.35, 0, 0]));
      } else if (!hat) {
        parts.push(tf(new THREE.SphereGeometry(0.075, 12, 9), [0, 0.15, -0.115], [0.3, 0, 0], [1, 0.9, 1]));
        parts.push(tf(new THREE.TorusGeometry(0.045, 0.012, 5, 10), [0, 0.12, -0.09], [PI / 2 - 0.9, 0, 0]));
      }
    } else if (style === 'mohawk') {
      parts.push(cap(shortLine.map(([a, t]) => [a, t + 0.03]), () => 0.008));
      if (!hat) for (let i = 0; i < 7; i++) {
        // de la frente a la nuca por el plano medio
        const d2 = new THREE.Vector3(0, Math.cos(-0.45 + i * 0.3) * 1.1, Math.sin(-0.45 + i * 0.3) * -1).normalize();
        const c = new THREE.ConeGeometry(0.05, 0.13 - Math.abs(i - 2.5) * 0.012, 4);
        c.scale(0.35, 1, 1);
        c.translate(0, 0.065, 0);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d2.clone().add(new THREE.Vector3(0, 0.2, -0.35)).normalize()));
        c.translate(d2.x * 0.15, d2.y * 0.15, d2.z * 0.15);
        parts.push(c);
      }
    } else return null; // calvo
    return merge(parts);
  });
}
const facialGeo = (type) => geo(`facial:${type}`, () => {
  const stache = shell({ R: HEAD_R * 1.03, a0: -0.42, a1: 0.42, top: curve([[0, 0.585], [0.3, 0.6], [0.42, 0.64]]), bottom: curve([[0, 0.615], [0.3, 0.64], [0.42, 0.68]]), ws: 10, hs: 3, vol: (t) => 0.035 * Math.sin(t * PI), rimIn: 0 });
  if (type === 'stache') return stache;
  if (type === 'goatee') return merge([stache, shell({ R: HEAD_R * 1.02, a0: -0.38, a1: 0.38, top: curve([[0, 0.69], [0.38, 0.7]]), bottom: curve([[0, 0.95], [0.38, 0.86]]), ws: 10, hs: 6, vol: (t) => 0.04 * Math.sin(t * PI) + 0.01, rimIn: 0.98 })]);
  const full = type === 'full';
  const beard = shell({
    R: HEAD_R * 1.025, a0: -1.62, a1: 1.62,
    top: curve([[0, 0.685], [0.35, 0.68], [0.7, 0.6], [1.0, 0.56], [1.3, 0.48], [1.62, 0.44]]),
    bottom: curve([[0, 0.97], [0.8, 0.9], [1.3, 0.62], [1.62, 0.55]]),
    ws: 26, hs: 8, vol: (t, a) => (full ? 0.09 : 0.03) * Math.sin(Math.min(1, t * 1.6) * PI * 0.5) * Math.max(0, Math.cos(a * 0.9)) + 0.01, rimIn: 0.98,
  });
  const parts = [stache, beard];
  if (full) parts.push(tf(new THREE.ConeGeometry(0.075, 0.1, 8), [0, -0.19, 0.075], [PI + 0.35, 0, 0], [1, 1, 0.7]));
  return merge(parts);
});

// ---- ropa ----
const TORSO = [[0, 0.95], [0.158, 0.95], [0.166, 0.985], [0.162, 1.06], [0.158, 1.12], [0.174, 1.2], [0.193, 1.29], [0.2, 1.35], [0.19, 1.405], [0.16, 1.445], [0.105, 1.475], [0.05, 1.487], [0, 1.487]];
const torsoPts = (k = 1, dy = -WAIST_Y) => TORSO.map(([r, y]) => [r * k, y + dy]);
const TORSO_Z = 0.66;
function topGeo(type) {
  return geo(`top:${type}`, () => {
    const k = type === 'hoodie' ? 1.05 : type === 'jacket' ? 1.04 : 1;
    const parts = [tf(lathe(torsoPts(k), 16), [0, 0, 0], [0, 0, 0], [1, 1, TORSO_Z])];
    const hem = (y, r, h = 0.035) => tf(new THREE.CylinderGeometry(r, r, h, 16), [0, y, 0], [0, 0, 0], [1, 1, TORSO_Z]);
    if (type === 'tee' || type === 'tank') {
      parts.push(tf(new THREE.TorusGeometry(type === 'tank' ? 0.075 : 0.064, 0.013, 5, 16), [0, 0.475, 0.006], [PI / 2 + 0.15, 0, 0], [1, 0.85, 1]));
    } else if (type === 'shirt') {
      for (const sx of [-1, 1]) parts.push(tf(new THREE.BoxGeometry(0.07, 0.012, 0.055), [0.035 * sx, 0.475, 0.07], [0.5, 0.45 * sx, 0.5 * sx]));
      parts.push(tf(new THREE.TorusGeometry(0.066, 0.014, 4, 16), [0, 0.48, 0], [PI / 2, 0, 0], [1, 0.85, 1]));
      parts.push(tf(new THREE.BoxGeometry(0.075, 0.075, 0.012), [0.112, 0.31, 0.118], [0, 0.5, 0])); // bolsillo
      parts.push(hem(-0.04, 0.165, 0.02));
    } else if (type === 'hoodie') {
      parts.push(tf(new THREE.TorusGeometry(0.1, 0.05, 8, 16), [0, 0.46, -0.065], [-PI / 2 + 0.6, 0, 0], [1.1, 1, 1])); // capucha caída
      parts.push(tf(new THREE.CapsuleGeometry(0.045, 0.14, 3, 10), [0, 0.09, 0.114], [0, 0, PI / 2], [1, 1, 0.22])); // bolsillo canguro
      parts.push(hem(-0.035, 0.168, 0.05)); // canalé
    } else if (type === 'jacket') {
      for (const sx of [-1, 1]) {
        parts.push(tf(new THREE.BoxGeometry(0.05, 0.17, 0.018), [0.07 * sx, 0.38, 0.122], [-0.25, 0, 0.32 * sx])); // solapas
        parts.push(tf(new THREE.BoxGeometry(0.085, 0.018, 0.03), [0.1 * sx, 0.07, 0.112], [0, 0.45 * sx, 0])); // tapas de bolsillo
      }
      parts.push(tf(new THREE.TorusGeometry(0.075, 0.02, 5, 16, PI * 1.4), [0, 0.47, -0.01], [PI / 2 + 0.2, 0, PI * 0.8], [1, 0.9, 1])); // cuello
      parts.push(hem(-0.04, 0.17, 0.04));
    }
    return merge(parts);
  });
}
// segunda pieza de la parte de arriba, con otro color (camiseta de dentro, botones, cordones)
function top2Geo(type) {
  return geo(`top2:${type}`, () => {
    if (type === 'jacket') {
      const pts = torsoPts(1.075).filter(([, y]) => y < 0.46 && y > -0.05);
      const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 10, -0.4, 0.8);
      return tf(g, [0, 0, 0], [0, 0, 0], [1, 1, TORSO_Z]);
    }
    if (type === 'shirt') return merge([0.43, 0.33, 0.23, 0.13, 0.03].map((y) => tf(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 8), [0, y, 0.129 + (y > 0.38 ? -0.01 : 0)], [PI / 2, 0, 0])));
    if (type === 'hoodie') return merge([-1, 1].map((sx) => tf(new THREE.CylinderGeometry(0.007, 0.007, 0.11, 5), [0.035 * sx, 0.39, 0.138], [-0.15, 0, 0])));
    return null;
  });
}
const neckGeo = () => geo('neck', () => new THREE.CylinderGeometry(0.05, 0.058, 0.16, 12));
const pelvisGeo = () => geo('pelvis', () => tf(lathe([[0, 0.79], [0.05, 0.792], [0.12, 0.815], [0.158, 0.86], [0.17, 0.93], [0.166, 1.0], [0, 1.0]], 14), [0, 0, 0], [0, 0, 0], [1, 1, 0.7]));
const beltGeo = () => geo('belt', () => merge([
  tf(new THREE.CylinderGeometry(0.174, 0.174, 0.035, 16, 1, true), [0, 0.955, 0], [0, 0, 0], [1, 1, 0.72]),
  tf(new THREE.BoxGeometry(0.05, 0.04, 0.012), [0, 0.955, 0.127]),
]));
const skirtGeo = () => geo('skirt', () => tf(lathe([[0.17, 1.0], [0.19, 0.9], [0.25, 0.68], [0.262, 0.655], [0.2, 0.65], [0, 0.66]], 16), [0, 0, 0], [0, 0, 0], [1, 1, 0.8]));

// extremidades: perfiles torneados (más anchos arriba, se afinan)
const thighGeo = () => geo('thigh', () => lathe([[0, 0.05], [0.06, 0.04], [0.084, 0.0], [0.082, -0.1], [0.07, -0.3], [0.062, -0.44], [0.057, -0.475], [0.04, -0.5], [0, -0.51]], 12));
const shortsLegGeo = () => geo('shortsLeg', () => lathe([[0, 0.05], [0.07, 0.04], [0.09, 0], [0.086, -0.22], [0.088, -0.26], [0.065, -0.265], [0, -0.265]], 12));
function shinGeo(type) {
  return geo(`shin:${type}`, () => {
    const pts = [[0, 0.07], [0.04, 0.062], [0.056, 0.04], [0.06, 0.0], [0.064, -0.09], [0.052, -0.3], [0.045, -0.4], [0, -0.43]];
    const g = lathe(pts, 12);
    if (type === 'jeans') return merge([g, tf(new THREE.CylinderGeometry(0.062, 0.064, 0.05, 12), [0, -0.37, 0])]);
    if (type === 'track') return merge([g, tf(new THREE.CylinderGeometry(0.052, 0.056, 0.05, 12), [0, -0.38, 0])]);
    return g;
  });
}
const stripeGeo = (part) => geo(`stripe:${part}`, () => part === 'thigh'
  ? tf(new THREE.BoxGeometry(0.014, 0.42, 0.03), [0, -0.2, 0], [0, 0, 0.03])
  : tf(new THREE.BoxGeometry(0.014, 0.36, 0.026), [0, -0.18, 0], [0, 0, -0.02]));
const upperArmGeo = () => geo('uarm', () => lathe([[0, 0.07], [0.042, 0.062], [0.062, 0.02], [0.06, -0.08], [0.05, -0.22], [0.046, -0.28], [0.042, -0.31], [0.028, -0.335], [0, -0.34]], 12));
const foreArmGeo = (cuff) => geo(`farm:${cuff}`, () => {
  const g = lathe([[0, 0.06], [0.03, 0.054], [0.042, 0.03], [0.045, 0.0], [0.047, -0.05], [0.04, -0.2], [0.036, -0.24], [0, -0.255]], 12);
  return cuff ? merge([g, tf(new THREE.CylinderGeometry(0.047, 0.047, 0.04, 12), [0, -0.205, 0])]) : g;
});
const sleeveGeo = () => geo('sleeve', () => lathe([[0, 0.08], [0.048, 0.072], [0.069, 0.03], [0.068, -0.11], [0.07, -0.14], [0.052, -0.143], [0, -0.143]], 12));
const handGeo = (sx) => geo(`hand:${sx}`, () => merge([
  tf(new THREE.SphereGeometry(0.04, 10, 8), [0, -0.045, 0], [0, 0, 0], [1, 1.2, 0.62]), // palma
  tf(new THREE.CapsuleGeometry(0.026, 0.035, 3, 8), [0, -0.095, 0.01], [0.35, 0, 0], [1.4, 1, 0.75]), // dedos
  tf(new THREE.CapsuleGeometry(0.013, 0.035, 3, 6), [-0.03 * sx, -0.05, 0.022], [0.6, 0, 0.55 * sx]), // pulgar
]));

// zapatos: silueta lateral extruida (suela aparte)
function sideShape(pts) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p.length === 4) s.quadraticCurveTo(p[0], p[1], p[2], p[3]); else s.lineTo(p[0], p[1]);
  }
  return s;
}
function extrudeSide(pts, width, bevel = 0.012) {
  const g = new THREE.ExtrudeGeometry(sideShape(pts), { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
  g.rotateY(-PI / 2);
  g.translate((width - bevel * 2) / 2, 0, 0);
  return g;
}
const FOOT_Y = -0.455; // suela respecto a la rodilla
function shoeGeo(type) {
  return geo(`shoe:${type}`, () => {
    let pts;
    if (type === 'boots') pts = [[-0.07, 0], [0.11, 0], [0.165, 0, 0.16, 0.045], [0.12, 0.08], [0.045, 0.1], [0.04, 0.19], [-0.07, 0.19], [-0.08, 0.05]];
    else if (type === 'dress') pts = [[-0.065, 0], [0.13, 0], [0.18, 0.005, 0.16, 0.035], [0.11, 0.06], [0.03, 0.07], [-0.02, 0.085], [-0.065, 0.08], [-0.075, 0.04]];
    else pts = [[-0.065, 0], [0.12, 0], [0.17, 0.005, 0.155, 0.045], [0.11, 0.075], [0.035, 0.09], [-0.01, 0.115], [-0.065, 0.11], [-0.08, 0.05]];
    const g = extrudeSide(pts, type === 'dress' ? 0.1 : 0.112);
    g.translate(0, FOOT_Y + 0.025, 0);
    return g;
  });
}
function soleGeo(type) {
  return geo(`sole:${type}`, () => {
    const h = type === 'sneakers' ? 0.034 : type === 'boots' ? 0.03 : 0.018;
    const g = extrudeSide([[-0.08, 0], [0.15, 0], [0.19, 0, 0.185, h], [-0.085, h]], type === 'dress' ? 0.104 : 0.12, 0.008);
    g.translate(0, FOOT_Y, 0);
    if (type !== 'sneakers') return g;
    const laces = [0.06, 0.09, 0.12].map((z, i) => tf(new THREE.BoxGeometry(0.05, 0.01, 0.012), [0, FOOT_Y + 0.11 - i * 0.012 - z * 0.25, z - 0.04], [-0.45, 0, 0]));
    return merge([g, ...laces]);
  });
}

// ---- accesorios ----
const glassesFrameGeo = (sun) => geo(`gframe:${sun}`, () => merge([
  ...[-1, 1].map((sx) => tf(new THREE.TorusGeometry(0.034, sun ? 0.006 : 0.0055, 4, 18), [0.053 * sx, 0.004, 0.158], [0, 0.12 * sx, 0], [1, sun ? 0.78 : 0.86, 1])),
  tf(new THREE.BoxGeometry(0.04, 0.008, 0.008), [0, 0.016, 0.163]),
  ...[-1, 1].map((sx) => tf(new THREE.BoxGeometry(0.008, 0.008, 0.17), [0.152 * sx, 0.01, 0.075], [0, 0.06 * sx, 0])),
]));
const glassesLensGeo = () => geo('glens', () => merge([-1, 1].map((sx) => tf(new THREE.CircleGeometry(0.032, 16), [0.053 * sx, 0.004, 0.157], [0, 0.12 * sx, 0], [1, 0.82, 1]))));
const capGeo = () => geo('cap', () => merge([
  tf(shell({ R: HEAD_R * 1.1, top: () => 0, bottom: flat(0.47), ws: 24, hs: 7, rimIn: 0.98, jaw: false }), [0, 0.012, -0.005], [-0.12, 0, 0]),
  tf(new THREE.CylinderGeometry(0.12, 0.12, 0.014, 18, 1, false, -PI / 2, PI), [0, 0.04, 0.12], [0.18, 0, 0], [1.15, 1, 1.05]),
  tf(new THREE.SphereGeometry(0.014, 8, 5), [0, 0.2, -0.02]),
]));
const beanieGeo = () => geo('beanie', () => merge([
  shell({ R: HEAD_R * 1.1, top: () => 0, bottom: flat(0.44), ws: 24, hs: 8, vol: (t) => 0.06 * (1 - t) * (1 - t), rimIn: 0, jaw: false }),
  shell({ R: HEAD_R * 1.17, top: flat(0.36), bottom: flat(0.47), ws: 24, hs: 2, rimIn: 0.97, rimTop: true, jaw: false }),
  tf(new THREE.IcosahedronGeometry(0.045, 1), [0, 0.215, -0.01]),
]));
const phonesGeo = () => geo('phones', () => merge([
  tf(new THREE.TorusGeometry(0.168, 0.013, 6, 22, PI), [0, 0.01, -0.01], [0, 0, 0], [1, 1.12, 1]),
  ...[-1, 1].map((sx) => tf(new THREE.CylinderGeometry(0.052, 0.056, 0.045, 14), [0.163 * sx, 0.0, -0.005], [0, 0, PI / 2])),
]));
const earringsGeo = () => geo('earrings', () => merge([-1, 1].map((sx) => tf(new THREE.TorusGeometry(0.014, 0.004, 4, 10), [0.148 * sx, -0.055, 0.0], [0, PI / 2, 0]))));
const backpackGeo = () => geo('backpack', () => merge([
  tf(new THREE.CapsuleGeometry(0.1, 0.13, 4, 10), [0, 0.25, -0.2], [0, 0, 0], [1.3, 1, 0.55]),
  tf(new THREE.CapsuleGeometry(0.06, 0.05, 3, 8), [0, 0.17, -0.262], [0, 0, PI / 2], [0.8, 1.3, 0.5]),
  ...[-1, 1].map((sx) => tf(new THREE.TorusGeometry(0.11, 0.014, 4, 12, PI * 1.05), [0.1 * sx, 0.3, -0.03], [0, PI / 2, 0], [1, 1.25, 1.05])),
]));
const badgeGeo = () => geo('badge', () => new THREE.PlaneGeometry(0.13, 0.13));

// ---------------------------------------------------------------------------------------
// Materiales
// ---------------------------------------------------------------------------------------
const SMOOTH = { flatShading: false, roughness: 0.82 };
const SKIN = { flatShading: false, roughness: 0.62 };
const cloth = (c) => mat(num(c), SMOOTH);
const skinMat = (c) => mat(num(c), SKIN);
const hairMat = (c) => mat(num(c), { roughness: 0.7 });
const logoMats = {};
const logoMat = (p) => (logoMats[p] ||= new THREE.MeshBasicMaterial({ map: logoTexture(p), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
const lensMats = {
  glasses: new THREE.MeshStandardMaterial({ color: 0xc8e6ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, depthWrite: false }),
  sun: new THREE.MeshStandardMaterial({ color: 0x0b0f1a, roughness: 0.15, metalness: 0.6 }),
};
const gold = () => mat(0xf2c14e, { flatShading: false, roughness: 0.3, metalness: 0.85 });

// cara pintada en una textura (ojos con iris y brillo, párpados, cejas, boca, mejillas)
const faceCache = new Map();
function faceMat(look, blink) {
  const key = `${look.eyes}|${look.hairColor}|${look.brows}|${look.mouth}|${look.freckles}|${blink}`;
  let m = faceCache.get(key);
  if (m) return m;
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const ex = [71, 185], ey = 122;
  // mejillas
  for (const x of [60, 196]) {
    const rg = g.createRadialGradient(x, 172, 2, x, 172, 26);
    rg.addColorStop(0, 'rgba(232,110,110,.32)'); rg.addColorStop(1, 'rgba(232,110,110,0)');
    g.fillStyle = rg; g.fillRect(x - 30, 140, 60, 64);
  }
  if (look.freckles) {
    g.fillStyle = 'rgba(120,62,30,.55)';
    const r = rng(7);
    for (const x0 of [64, 192]) for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(x0 - 18 + r() * 36, 150 + r() * 22, 1.8 + r() * 1.2, 0, PI * 2); g.fill(); }
  }
  // cejas
  const browC = new THREE.Color(num(look.hairColor)).multiplyScalar(0.8).getStyle();
  const bw = look.brows === 'thick' ? 9 : look.brows === 'thin' ? 3.5 : 6;
  g.strokeStyle = browC; g.lineCap = 'round'; g.lineWidth = bw;
  for (const [i, x] of ex.entries()) {
    const s = i === 0 ? -1 : 1;
    g.beginPath(); g.moveTo(x - 20 * s, ey - 38); g.quadraticCurveTo(x + 2 * s, ey - 52, x + 22 * s, ey - 42); g.stroke();
  }
  // ojos
  for (const x of ex) {
    if (blink) {
      g.strokeStyle = '#1a1210'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x - 17, ey + 2); g.quadraticCurveTo(x, ey + 10, x + 17, ey + 2); g.stroke();
      continue;
    }
    g.save();
    g.beginPath(); g.ellipse(x, ey, 17, 20, 0, 0, PI * 2); g.closePath();
    g.fillStyle = '#fbfaf7'; g.fill(); g.clip();
    g.fillStyle = new THREE.Color(num(look.eyes)).getStyle();
    g.beginPath(); g.arc(x, ey + 3, 12.5, 0, PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2.2; g.stroke();
    g.fillStyle = '#0b0807'; g.beginPath(); g.arc(x, ey + 3, 6.3, 0, PI * 2); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 4.5, ey - 3, 3.6, 0, PI * 2); g.fill();
    g.beginPath(); g.arc(x - 4, ey + 7, 1.6, 0, PI * 2); g.fill();
    g.restore();
    // párpado superior y pestañas
    g.strokeStyle = '#1a1210'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.ellipse(x, ey, 17.5, 20.5, 0, PI * 1.08, PI * 1.92); g.stroke();
    g.lineWidth = 1.6; g.strokeStyle = 'rgba(40,20,15,.4)';
    g.beginPath(); g.ellipse(x, ey, 17, 20, 0, PI * 0.2, PI * 0.8); g.stroke();
  }
  // boca
  const my = 206;
  g.lineCap = 'round';
  if (look.mouth === 'grin') {
    g.fillStyle = '#5a1f1f';
    g.beginPath(); g.moveTo(108, my - 6); g.quadraticCurveTo(128, my - 3, 148, my - 6); g.quadraticCurveTo(146, my + 18, 128, my + 19); g.quadraticCurveTo(110, my + 18, 108, my - 6); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(111, my - 5); g.quadraticCurveTo(128, my - 2, 145, my - 5); g.lineTo(143, my + 2); g.quadraticCurveTo(128, my + 4, 113, my + 2); g.fill();
    g.fillStyle = '#d65f6a'; g.beginPath(); g.ellipse(128, my + 13, 9, 4.5, 0, 0, PI * 2); g.fill();
  } else {
    g.strokeStyle = '#6b2a2a'; g.lineWidth = 5;
    g.beginPath();
    if (look.mouth === 'smile') { g.moveTo(110, my - 4); g.quadraticCurveTo(128, my + 12, 146, my - 4); }
    else if (look.mouth === 'neutral') { g.moveTo(115, my + 1); g.quadraticCurveTo(128, my + 5, 141, my + 1); }
    else { g.moveTo(114, my + 3); g.quadraticCurveTo(128, my - 1, 142, my + 3); }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  faceCache.set(key, m);
  return m;
}

// ---------------------------------------------------------------------------------------
// La persona
// ---------------------------------------------------------------------------------------
const BODY_W = { slim: 0.9, regular: 1, strong: 1.14 };
function mesh(parent, g, m, { x = 0, y = 0, z = 0, shadow = true, sx = 1, sy = 1, sz = 1 } = {}) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  if (sx !== 1 || sy !== 1 || sz !== 1) o.scale.set(sx, sy, sz);
  o.castShadow = shadow;
  parent.add(o);
  return o;
}
const smooth = (x) => x * x * (3 - 2 * x);
const _wp = new THREE.Vector3(), _wq = new THREE.Quaternion(), _pq = new THREE.Quaternion();

export function createPerson(id, provider, { small = false, shirt: shirtColor = null, logo = true, cap = null, look = null } = {}) {
  const r = rng(hash(id) ^ 0x5bd1e995);
  // look: el que nos dan o uno al azar; el color del agente manda sobre la ropa
  let L;
  if (look) L = normLook(look, randomLook(id));
  else {
    L = randomLook(id);
    const agentC = hex(shirtColor ?? (provider === 'codex' ? COLORS.codex : COLORS.claude));
    if (L.top === 'jacket') L.top2Color = agentC;
    else if (!(shirtColor == null && L.top === 'hoodie' && r() < 0.3)) L.topColor = agentC;
    if (shirtColor == null && L.bottom === 'skirt' && r() < 0.5) L.bottom = 'jeans';
  }
  if (cap != null) { L.hat = 'cap'; L.hatColor = hex(num(cap)); }

  const W = BODY_W[L.body] ?? 1;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.scale.setScalar(L.height);
  root.add(body);
  const lowerG = new THREE.Group(); // cadera + piernas
  const upperG = new THREE.Group(); // torso + brazos + cabeza (pivota en la cintura)
  upperG.position.y = WAIST_Y;
  body.add(lowerG, upperG);

  const skin = skinMat(L.skin);
  const top = cloth(L.topColor);
  const pants = cloth(L.bottomColor);
  const hairM = hairMat(L.hairColor);
  const bareLegs = L.bottom === 'shorts' || L.bottom === 'skirt';

  // --- cadera y piernas ---
  mesh(lowerG, pelvisGeo(), L.bottom === 'skirt' ? skin : pants, { sx: W, sz: W });
  if (L.bottom === 'skirt') mesh(lowerG, skirtGeo(), pants, { sx: W, sz: W });
  if (L.bottom === 'jeans' || L.bottom === 'shorts') mesh(lowerG, beltGeo(), mat(0x2a211c, SMOOTH), { sx: W, sz: W, shadow: false });
  const legs = [], knees = [];
  const shoeM = cloth(L.shoesColor);
  const soleM = mat(L.shoes === 'sneakers' ? 0xf4f4f5 : L.shoes === 'boots' ? 0x3b2a20 : 0x161616, SMOOTH);
  for (const sx of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(0.088 * sx * W, HIP_Y, 0);
    mesh(hip, thighGeo(), bareLegs ? skin : pants, { sx: W, sz: W });
    if (L.bottom === 'shorts') mesh(hip, shortsLegGeo(), pants, { sx: W, sz: W });
    if (L.bottom === 'track') mesh(hip, stripeGeo('thigh'), mat(0xf4f4f5, SMOOTH), { x: 0.079 * sx * W, shadow: false });
    const knee = new THREE.Group();
    knee.position.y = -0.44;
    mesh(knee, shinGeo(bareLegs ? 'bare' : L.bottom), bareLegs ? skin : pants, { sx: W, sz: W });
    if (L.bottom === 'track') mesh(knee, stripeGeo('shin'), mat(0xf4f4f5, SMOOTH), { x: 0.06 * sx * W, shadow: false });
    mesh(knee, shoeGeo(L.shoes), shoeM, { shadow: false });
    mesh(knee, soleGeo(L.shoes), soleM, { shadow: false });
    hip.add(knee);
    lowerG.add(hip);
    legs.push(hip);
    knees.push(knee);
  }

  // --- torso ---
  mesh(upperG, topGeo(L.top), top, { sx: W, sz: W });
  const t2 = top2Geo(L.top);
  if (t2) mesh(upperG, t2, L.top === 'jacket' ? cloth(L.top2Color) : mat(L.top === 'shirt' ? 0xf4f4f5 : 0xf1f5f9, SMOOTH), { sx: W, sz: W, shadow: false });
  if (logo) {
    const k = L.top === 'hoodie' ? 1.05 : L.top === 'jacket' ? 1.085 : 1;
    const zc = 0.193 * k * TORSO_Z * W + 0.006;
    const lm = logoMat(provider);
    mesh(upperG, badgeGeo(), lm, { y: 0.28, z: zc, shadow: false });
    const back = mesh(upperG, badgeGeo(), lm, { y: 0.28, z: -zc, shadow: false });
    back.rotation.y = PI;
    if (L.top === 'jacket') back.visible = false; // por detrás la chaqueta tapa la camiseta
  }
  if (L.backpack) mesh(upperG, backpackGeo(), cloth(L.accColor), { sx: W, sz: W });
  mesh(upperG, neckGeo(), skin, { y: 0.52, sx: W, sz: W, shadow: false });

  // --- cabeza ---
  const headG = new THREE.Group();
  headG.position.y = HEAD_Y - WAIST_Y;
  headG.scale.setScalar(1.1); // cabeza algo grande: estilizado, se lee de lejos
  upperG.add(headG);
  mesh(headG, headGeo(), skin);
  const faceOpen = faceMat(L, false), faceBlink = faceMat(L, true);
  const face = mesh(headG, faceGeo(), faceOpen, { shadow: false });
  mesh(headG, noseGeo(), skin, { shadow: false });
  mesh(headG, earsGeo(), skin, { shadow: false });
  const hasHat = L.hat !== 'none';
  const hg = hairGeo(L.hair, hasHat);
  if (hg) mesh(headG, hg, hairM);
  if (L.facial !== 'none') mesh(headG, facialGeo(L.facial), hairM, { shadow: false });
  if (L.glasses !== 'none') {
    const sun = L.glasses === 'sun';
    mesh(headG, glassesFrameGeo(sun), mat(sun ? 0x111111 : 0x2a1d16, { flatShading: false, roughness: 0.4 }), { shadow: false });
    mesh(headG, glassesLensGeo(), lensMats[sun ? 'sun' : 'glasses'], { shadow: false });
  }
  if (L.hat === 'cap') mesh(headG, capGeo(), cloth(L.hatColor));
  else if (L.hat === 'beanie') mesh(headG, beanieGeo(), mat(num(L.hatColor), { roughness: 0.95 }));
  if (L.headphones) mesh(headG, phonesGeo(), mat(num(L.accColor), { flatShading: false, roughness: 0.4 }), { shadow: false, sy: hasHat ? 1.1 : 1, sx: hasHat ? 1.06 : 1 });
  if (L.earrings) mesh(headG, earringsGeo(), gold(), { shadow: false });

  // --- brazos: hombro → codo → muñeca ---
  const longSleeve = L.top === 'shirt' || L.top === 'hoodie' || L.top === 'jacket';
  const arms = [], elbows = [], wrists = [];
  for (const sx of [-1, 1]) {
    const sh = new THREE.Group();
    sh.rotation.order = 'YXZ'; // permite el barrido horizontal del ataque
    sh.position.set(0.222 * sx * W, 0.39, 0);
    mesh(sh, upperArmGeo(), L.top === 'tank' || L.top === 'tee' ? skin : top, { sx: W, sz: W });
    if (L.top === 'tee') mesh(sh, sleeveGeo(), top, { sx: W, sz: W });
    const el = new THREE.Group();
    el.position.y = -0.28;
    mesh(el, foreArmGeo(longSleeve), longSleeve ? top : skin, { sx: W, sz: W });
    const wr = new THREE.Group();
    wr.position.y = -0.24;
    mesh(wr, handGeo(sx), skin, { shadow: false });
    el.add(wr);
    sh.add(el);
    upperG.add(sh);
    arms.push(sh);
    elbows.push(el);
    wrists.push(wr);
  }
  // mano derecha (arms[0], x negativa = derecha de la persona): +Y del arma hacia delante y algo arriba
  const handR = new THREE.Group();
  handR.position.set(0, -0.06, 0.012);
  handR.rotation.x = PI / 2 - 0.35;
  wrists[0].add(handR);

  const s = small ? 1.0 : 1.25;
  root.scale.setScalar(s);
  root.traverse((o) => { o.userData.personId = id; });

  const seatDrop = HIP_Y * L.height - SEAT_Y;
  let attackT = 0, blinkT = 1 + r() * 4, splitParts = null;

  const person = {
    id, provider, root, body, legs, arms, headG, handR, look: L,
    seatDrop, // cuánto baja la cadera al sentarse o montar (en unidades locales; multiplicar por root.scale)
    pose: 'stand', // stand | walk | run | sit | ride
    action: 'idle', // typing | hand | idle
    handColor: null,
    phase: r() * 10,
    walkSpeed: 1.6 + r() * 0.4,
    path: null,
    onArrive: null,
    isSplit: false,
    get attacking() { return attackT > 0; },
    setPose(pose, action = 'idle') {
      this.pose = pose;
      this.action = action;
    },
    walkTo(points, onArrive) {
      this.path = points.map((p) => p.clone());
      this.onArrive = onArrive;
      this.setPose('walk');
    },
    attack() {
      if (attackT > 0.08) return false;
      attackT = ATTACK_TIME;
      return true;
    },
    // corte de dibujos animados: dos mitades sueltas en el padre de root, con la misma posición en el mundo
    split() {
      const parent = root.parent;
      if (!parent || this.isSplit) return null;
      root.updateWorldMatrix(true, true);
      parent.getWorldQuaternion(_pq).invert();
      const make = (part) => {
        const g = new THREE.Group();
        part.getWorldPosition(_wp);
        parent.worldToLocal(g.position.copy(_wp));
        part.getWorldQuaternion(_wq);
        g.quaternion.copy(_pq).multiply(_wq);
        parent.add(g);
        g.updateMatrixWorld(true);
        g.attach(part);
        g.traverse((o) => { o.userData.personId = id; });
        return g;
      };
      const upper = make(upperG), lower = make(lowerG);
      root.visible = false;
      this.isSplit = true;
      splitParts = { upper, lower };
      return splitParts;
    },
    restore() {
      if (!this.isSplit) return;
      for (const g of [splitParts.upper, splitParts.lower]) g.parent?.remove(g);
      body.add(lowerG, upperG);
      lowerG.position.set(0, 0, 0); lowerG.quaternion.identity(); lowerG.scale.set(1, 1, 1);
      upperG.position.set(0, WAIST_Y, 0); upperG.quaternion.identity(); upperG.scale.set(1, 1, 1);
      splitParts = null;
      this.isSplit = false;
      attackT = 0;
      root.visible = true;
    },
    update(dt, t) {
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
          const yaw = Math.atan2(dx, dz);
          let d = yaw - root.rotation.y;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          root.rotation.y += d * Math.min(1, dt * 12);
        }
      }
      if (this.isSplit) return;

      // parpadeo
      blinkT -= dt;
      const blinking = blinkT < 0.11;
      if (blinkT < 0) blinkT = 2 + ((t * 7.31 + this.phase * 3.7) % 4);
      const fm = blinking ? faceBlink : faceOpen;
      if (face.material !== fm) face.material = fm;

      const T = t + this.phase;
      const k = Math.min(1, dt * 10);
      let bodyY = 0, lean = 0, upLean = 0, twist = 0, headX = 0, headY = 0;
      let lx0 = 0, lx1 = 0, kx0 = 0, kx1 = 0, lz0 = 0, lz1 = 0;
      let ax0 = 0, ax1 = 0, az0 = -0.07, az1 = 0.07, ex0 = -0.15, ex1 = -0.15, ay0 = 0, wr0 = 0;

      if (this.pose === 'walk') {
        const w = Math.sin(T * 9), c = Math.cos(T * 9);
        lx0 = w * 0.6; lx1 = -w * 0.6;
        kx0 = Math.max(0, -c) * 0.9; kx1 = Math.max(0, c) * 0.9;
        ax0 = -w * 0.5; ax1 = w * 0.5;
        ex0 = -0.3 - Math.max(0, w) * 0.4; ex1 = -0.3 - Math.max(0, -w) * 0.4;
        bodyY = Math.abs(c) * 0.04;
        lean = 0.04;
        twist = w * 0.08;
        headY = Math.sin(T * 4.5) * 0.05 - twist * 0.8;
      } else if (this.pose === 'run') {
        const w = Math.sin(T * 13), c = Math.cos(T * 13);
        lx0 = w * 0.95; lx1 = -w * 0.95;
        kx0 = 0.25 + Math.max(0, -c) * 1.45; kx1 = 0.25 + Math.max(0, c) * 1.45;
        ax0 = -w * 0.95; ax1 = w * 0.95;
        az0 = -0.12; az1 = 0.12;
        ex0 = -1.35; ex1 = -1.35;
        bodyY = Math.abs(c) * 0.075 - 0.03;
        lean = 0.17;
        twist = w * 0.16;
        headX = -0.12;
        headY = -twist * 0.8;
      } else if (this.pose === 'ride') {
        // a caballo: piernas abiertas a los lados, rodillas dobladas por los flancos, riendas a la altura de la cintura
        const b = Math.sin(T * 7);
        bodyY = -seatDrop + Math.abs(b) * 0.03;
        lx0 = lx1 = -1.05;
        lz0 = -0.5; lz1 = 0.5;
        kx0 = kx1 = 1.25;
        ax0 = ax1 = -0.38 + b * 0.04;
        ex0 = ex1 = -1.15 + b * 0.05;
        az0 = 0.12; az1 = -0.12;
        upLean = 0.12 + b * 0.02;
        headX = -0.08;
        headY = Math.sin(T * 0.4) * 0.15;
      } else if (this.pose === 'sit') {
        bodyY = -seatDrop;
        lx0 = lx1 = -1.5;
        kx0 = kx1 = 1.45;
        if (this.action === 'typing') {
          ax0 = -0.55 + Math.sin(T * 14) * 0.04; ax1 = -0.55 + Math.cos(T * 15) * 0.04;
          ex0 = -1.05 + Math.sin(T * 17) * 0.08; ex1 = -1.05 + Math.cos(T * 16) * 0.08;
          az0 = -0.12; az1 = 0.12;
          headX = 0.14 + Math.sin(T * 0.7) * 0.03;
          headY = Math.sin(T * 0.4) * 0.15;
          upLean = 0.08;
        } else if (this.action === 'hand') {
          ax0 = -0.45; ax1 = -2.9 + Math.sin(T * 6) * 0.1;
          ex0 = -1.0; ex1 = -0.15 + Math.sin(T * 6) * 0.25;
          az0 = -0.1; az1 = 0.2 + Math.sin(T * 6) * 0.2;
          headX = -0.18;
          bodyY += Math.abs(Math.sin(T * 3)) * 0.03;
        } else {
          ax0 = ax1 = -0.3;
          ex0 = ex1 = -0.95;
          az0 = -0.05; az1 = 0.05;
          headX = -0.05;
          headY = Math.sin(T * 0.3) * 0.5;
          upLean = -0.06;
        }
      } else {
        // de pie: respira y mira alrededor
        bodyY = Math.sin(T * 1.6) * 0.005;
        az0 = -0.08 - Math.sin(T * 1.6) * 0.012; az1 = 0.08 + Math.sin(T * 1.6) * 0.012;
        ex0 = ex1 = -0.16;
        headY = Math.sin(T * 0.5) * 0.3;
        upLean = Math.sin(T * 1.6) * 0.01;
      }

      // ataque: barrido horizontal del brazo derecho con giro de torso (también andando o corriendo)
      let attacking = false;
      if (attackT > 0) {
        attackT = Math.max(0, attackT - dt);
        const p = 1 - attackT / ATTACK_TIME;
        if (p < 0.62) {
          attacking = true;
          let ay, ax, el, wr, tw;
          if (p < 0.25) { const e = smooth(p / 0.25); ay = -1.45 * e; ax = -0.5 - 1.0 * e; el = -1.1 * e; wr = 0.35 * e; tw = -0.5 * e; }
          else { const e = smooth((p - 0.25) / 0.37); ay = -1.45 + 2.65 * e; ax = -1.5; el = -1.1 + 0.95 * e; wr = 0.35 + 1.4 * e; tw = -0.5 + 1.15 * e; }
          arms[0].rotation.set(ax, ay, 0);
          elbows[0].rotation.x = el;
          wrists[0].rotation.x = wr;
          upperG.rotation.y = tw;
          ax1 = 0.45; ex1 = -0.6; az1 = 0.25;
          headY = -tw * 0.7;
        }
      }

      body.position.y += (bodyY - body.position.y) * k;
      body.rotation.x += (lean - body.rotation.x) * k;
      upperG.rotation.x += (upLean - upperG.rotation.x) * k;
      if (!attacking) {
        upperG.rotation.y += (twist - upperG.rotation.y) * k;
        const a = arms[0].rotation;
        a.x += (ax0 - a.x) * k; a.y += (ay0 - a.y) * k; a.z += (az0 - a.z) * k;
        elbows[0].rotation.x += (ex0 - elbows[0].rotation.x) * k;
        wrists[0].rotation.x += (wr0 - wrists[0].rotation.x) * k;
      }
      const a1 = arms[1].rotation;
      a1.x += (ax1 - a1.x) * k; a1.z += (az1 - a1.z) * k;
      elbows[1].rotation.x += (ex1 - elbows[1].rotation.x) * k;
      legs[0].rotation.x += (lx0 - legs[0].rotation.x) * k;
      legs[1].rotation.x += (lx1 - legs[1].rotation.x) * k;
      legs[0].rotation.z += (lz0 - legs[0].rotation.z) * k;
      legs[1].rotation.z += (lz1 - legs[1].rotation.z) * k;
      knees[0].rotation.x += (kx0 - knees[0].rotation.x) * k;
      knees[1].rotation.x += (kx1 - knees[1].rotation.x) * k;
      headG.rotation.x += (headX - headG.rotation.x) * k;
      headG.rotation.y += (headY - headG.rotation.y) * k;
    },
  };
  return person;
}
