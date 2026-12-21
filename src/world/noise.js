// Ruido determinista sin dependencias: hash entero, ruido de valor 2D, fbm y aleatorio con semilla.
// Todo sale de (semilla, coordenadas): el mismo sitio da siempre lo mismo, cargues los trozos en el orden que sea.

export function hash2(x, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// aleatorio con semilla (mulberry32), para lo que va dentro de un trozo o de un nodo
export function rand(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const seedOf = (...v) => Math.floor(hash2(v[0] ?? 0, v[1] ?? 0, (v[2] ?? 0) * 7919 + (v[3] ?? 0)) * 4294967296);

export function valueNoise(seed) {
  return (x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed), c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

// fbm normalizado a [0, 1]
export function fbm(seed, oct = 4, lac = 2.03, gain = 0.5) {
  const ns = [];
  for (let i = 0; i < oct; i++) ns.push(valueNoise(seed + i * 101));
  return (x, z) => {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let i = 0; i < oct; i++) { s += ns[i](x * f, z * f) * amp; norm += amp; amp *= gain; f *= lac; }
    return s / norm;
  };
}

export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
