// Terreno marciano alrededor de la colonia: llano compactado bajo la ciudad, dunas, cráteres,
// mesetas con estratos y un volcán en escudo a lo lejos. El borde se disuelve en la calima.
import * as THREE from 'three';
import { rng } from '../../kit.js';
import { MARS } from './palette.js';
import { grainTex, repeated, glowTex } from './textures.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ruido de valor 2D determinista
function makeNoise(seed) {
  const h = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, y, oct = 4) => { let s = 0, amp = 0.5, f = 1, norm = 0; for (let i = 0; i < oct; i++) { s += n(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; } return s / norm; };
}

export function createTerrain(ctx) {
  const { sw, sd, r } = ctx;
  const S = Math.max(sw, sd);
  const noise = makeNoise(3), noise2 = makeNoise(9);
  const hx = sw / 2 + 2.5, hz = sd / 2 + 2.5;
  const R0 = S * 0.8, R1 = S * 1.32; // empieza a desvanecerse en R0, desaparece en R1
  const edgeR = (a) => 1 + 0.09 * Math.sin(a * 3 + 1.3) + 0.05 * Math.sin(a * 7 + 0.4);

  // fuera de la huella de la colonia
  const outside = (x, z) => Math.hypot(Math.max(Math.abs(x) - hx, 0), Math.max(Math.abs(z) - hz, 0));

  // cráteres: fuera de la huella (y uno grande al fondo)
  const craters = [];
  for (let i = 0, tries = 0; i < 16 && tries < 400; tries++) {
    const a = r() * Math.PI * 2, d = S * (0.45 + r() * 0.5);
    const R = i < 3 ? 12 + r() * 10 : 4 + r() * 7;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (outside(x, z) < R * 1.4 + 4) continue;
    if (craters.some((c) => Math.hypot(c.x - x, c.z - z) < (c.R + R) * 1.1)) continue;
    craters.push({ x, z, R });
    i++;
  }
  // mesetas: anillo exterior, con estratos
  const mesas = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r() * 0.5;
    const d = R0 * (0.72 + r() * 0.22);
    mesas.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, rx: 10 + r() * 18, rz: 7 + r() * 12, rot: r() * Math.PI, H: 7 + r() * 12 });
  }
  // volcán en escudo (estilo Olympus) al fondo, hacia -x -z
  const va = -Math.PI * 0.75 + 0.25;
  const volc = { x: Math.cos(va) * R0 * 1.05, z: Math.sin(va) * R0 * 1.05, R: R0 * 0.55, H: 30 };

  function sample(x, z) {
    const dOut = outside(x, z);
    const k = smooth(0, 22, dOut);
    let h = -0.06 + noise(x * 0.2, z * 0.2, 2) * 0.03;
    let crater = 0, strata = 0;
    if (k > 0) {
      const big = (noise(x * 0.012, z * 0.012) * 2 - 1) * 4.5;
      const warp = noise2(x * 0.02, z * 0.02) * 3;
      const ridge = Math.pow(1 - Math.abs(Math.sin((x * 0.75 + z * 0.35) * 0.055 + warp)), 3) * 2.6;
      const fine = (noise(x * 0.09, z * 0.09, 2) - 0.5) * 0.9;
      h += (big + ridge + fine + 1.2) * k * (1 + dOut * 0.004);
      for (const c of craters) {
        const d = Math.hypot(x - c.x, z - c.z) / c.R;
        if (d > 1.8) continue;
        const bowl = d < 1 ? -(1 - d * d) * c.R * 0.24 : 0;
        const rim = c.R * 0.1 * Math.exp(-(((d - 1) / 0.24) ** 2));
        h += (bowl + rim) * k;
        crater = Math.min(crater, bowl / (c.R * 0.24)) + (d < 1.3 && d > 0.85 ? 0.4 : 0);
      }
      for (const m of mesas) {
        const dx = x - m.x, dz = z - m.z, c = Math.cos(m.rot), s = Math.sin(m.rot);
        const u = (dx * c - dz * s) / m.rx, v = (dx * s + dz * c) / m.rz;
        const q = Math.hypot(u, v) * (1 + (noise2(x * 0.08, z * 0.08) - 0.5) * 0.5);
        if (q > 1.6) continue;
        const plateau = smooth(1.15, 0.85, q) * m.H + smooth(1.6, 1.1, q) * 1.5;
        // escalones: estratos que se ven en la ladera
        const stepped = Math.floor(plateau / 2.2) * 2.2 + smooth(0, 1, (plateau % 2.2) / 2.2) * 2.2 * 0.35;
        if (stepped > 0.2) { h = Math.max(h, h * 0.3 + stepped); strata = Math.max(strata, plateau / m.H); }
      }
      const dv = Math.hypot(x - volc.x, z - volc.z) / volc.R;
      if (dv < 1) {
        let vh = volc.H * Math.pow(1 - dv, 1.5) - volc.H * 0.22 * smooth(0.16, 0.05, dv);
        vh += (noise2(x * 0.05, z * 0.05) - 0.5) * 3 * (1 - dv);
        h += vh;
        if (dv > 0.08) strata = Math.max(strata, 0.3 * (1 - dv));
      }
    }
    return { h, k, crater, strata, dOut };
  }
  const height = (x, z) => sample(x, z).h;

  // --- malla ---
  const size = R1 * 2.1;
  const segs = Math.min(230, Math.round(size / 3.2));
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 4);
  const alpha = new Float32Array(pos.count);
  const c = new THREE.Color(), tmp = new THREE.Color();
  const C = (n) => tmp.setHex(n);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const s = sample(x, z);
    pos.setY(i, s.h);
    const rr = Math.hypot(x, z), a = Math.atan2(z, x);
    const er = edgeR(a);
    alpha[i] = 1 - smooth(R0 * er, R1 * er, rr);
    // color: compactado bajo la colonia → regolito, crestas pálidas, cráteres oscuros, estratos
    const n1 = noise(x * 0.05, z * 0.05), n2 = noise2(x * 0.3, z * 0.3, 2);
    c.setHex(MARS.compacted).lerp(C(MARS.regolithDark), n2 * 0.25);
    const terr = new THREE.Color(MARS.regolith).lerp(C(MARS.regolithLight), n1).lerp(C(MARS.regolithDark), Math.max(0, n2 - 0.6) * 1.2);
    if (s.h > 2.5) terr.lerp(C(MARS.regolithPale), smooth(2.5, 7, s.h) * 0.55);
    if (s.crater < 0) terr.lerp(C(MARS.craterDark), Math.min(1, -s.crater) * 0.7);
    if (s.crater > 0.2) terr.lerp(C(MARS.regolithPale), 0.35);
    if (s.strata > 0.05) {
      const band = MARS.strata[Math.abs(Math.floor(s.h / 2.2)) % MARS.strata.length];
      terr.lerp(C(band), smooth(0.05, 0.4, s.strata));
      if (s.strata > 0.95) terr.lerp(C(MARS.regolithPale), 0.4);
    }
    c.lerp(terr, smooth(0, 6, s.dOut));
    col.set([c.r, c.g, c.b, alpha[i]], i * 4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  // repartir triángulos: opacos (alfa 1), borde transparente, y fuera los invisibles
  const idx = geo.index.array;
  const opaque = [], fade = [];
  for (let t = 0; t < idx.length; t += 3) {
    const a = alpha[idx[t]], b = alpha[idx[t + 1]], d = alpha[idx[t + 2]];
    if (a === 0 && b === 0 && d === 0) continue;
    (a === 1 && b === 1 && d === 1 ? opaque : fade).push(idx[t], idx[t + 1], idx[t + 2]);
  }
  geo.setIndex([...opaque, ...fade]);
  geo.clearGroups();
  geo.addGroup(0, opaque.length, 0);
  geo.addGroup(opaque.length, fade.length, 1);
  geo.computeVertexNormals();
  const grain = repeated(grainTex(), size / 14, size / 14);
  const base = { vertexColors: true, flatShading: true, roughness: 1, metalness: 0, map: grain };
  const mOpaque = new THREE.MeshStandardMaterial(base);
  const mFade = new THREE.MeshStandardMaterial({ ...base, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(geo, [mOpaque, mFade]);
  mesh.receiveShadow = true;
  mesh.renderOrder = -2;

  return { mesh, height, sample, craters, mesas, volc, R0, R1, S, hx, hz, outside, edgeR };
}

// rocas: un InstancedMesh con colores por instancia
export function scatterRocks(T, r) {
  const { height, outside, R0, craters, edgeR } = T;
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const items = [];
  const add = (x, z, s) => items.push([x, z, s]);
  // alrededor de los cráteres (eyecta)
  for (const c of craters) for (let i = 0; i < 10 + c.R; i++) {
    const a = r() * Math.PI * 2, d = c.R * (1 + r() * 0.9);
    add(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d, 0.3 + r() * (c.R > 10 ? 1.4 : 0.8));
  }
  // campo de rocas general
  for (let i = 0; i < 520; i++) {
    const a = r() * Math.PI * 2, d = r() * R0 * edgeR(a) * 0.95;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const o = outside(x, z);
    if (o < 0.5) continue;
    const big = r() < 0.05;
    add(x, z, big ? 1.8 + r() * 2.4 : 0.2 + r() * (o < 8 ? 0.4 : 0.9));
  }
  const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.95 }), items.length);
  const o = new THREE.Object3D(), col = new THREE.Color();
  items.forEach(([x, z, s], i) => {
    o.position.set(x, height(x, z) + s * 0.25, z);
    o.rotation.set(r() * 3, r() * 3, r() * 3);
    o.scale.set(s * (0.8 + r() * 0.6), s * (0.5 + r() * 0.4), s * (0.8 + r() * 0.6));
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
    col.setHex(MARS.rock).lerp(new THREE.Color(MARS.rockDark), r() * 0.8).lerp(new THREE.Color(MARS.regolith), r() * 0.3);
    im.setColorAt(i, col);
  });
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

// motas de polvo que arrastra el viento sobre la colonia
export function dustMotes(ctx, r) {
  const { sw, sd } = ctx;
  const N = 900;
  const pos = new Float32Array(N * 3);
  const W = sw * 1.4, D = sd * 1.4, H = 26;
  for (let i = 0; i < N; i++) pos.set([(r() - 0.5) * W, r() * H, (r() - 0.5) * D], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffd6ae, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.45, depthWrite: false }));
  pts.frustumCulled = false;
  const update = (dt, t) => {
    for (let i = 0; i < N; i++) {
      let x = pos[i * 3] + dt * (3.2 + Math.sin(t * 0.3 + i) * 0.8);
      let y = pos[i * 3 + 1] + Math.sin(t * 1.3 + i * 0.7) * dt * 0.4;
      let z = pos[i * 3 + 2] + dt * 1.1;
      if (x > W / 2) x -= W;
      if (z > D / 2) z -= D;
      if (y < 0) y += H; else if (y > H) y -= H;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
    geo.attributes.position.needsUpdate = true;
  };
  return { points: pts, update };
}

// remolino de polvo (dust devil) que pasea por fuera de la colonia
export function dustDevil(T, r, phase = 0) {
  const g = new THREE.Group();
  const N = 420;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const h = Math.pow(r(), 0.8) * 22;
    const rad = 0.5 + h * 0.22 + r() * 0.8;
    const a = r() * Math.PI * 2;
    pos.set([Math.cos(a) * rad, h, Math.sin(a) * rad], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe8b088, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.38, depthWrite: false }));
  g.add(pts);
  // columna difusa
  const tex = glowTex('devil', [[0, 'rgba(235,175,130,.45)'], [0.5, 'rgba(220,150,105,.18)'], [1, 'rgba(0,0,0,0)']]);
  for (let k = 0; k < 4; k++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 }));
    sp.position.y = 2 + k * 5.5;
    sp.scale.set(4 + k * 3.2, 8, 1);
    g.add(sp);
  }
  const base = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.7 }));
  base.scale.set(12, 4, 1);
  base.position.y = 1;
  g.add(base);
  const orbit = Math.max(T.hx, T.hz) + 30;
  const update = (dt, t) => {
    const a = phase + t * 0.012;
    const rad = orbit + Math.sin(t * 0.05 + phase) * 18;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    g.position.set(x, T.height(x, z), z);
    pts.rotation.y = -t * 2.6;
    const s = 0.85 + Math.sin(t * 0.21 + phase) * 0.2;
    g.scale.set(s, 0.8 + s * 0.3, s);
  };
  return { group: g, update };
}
