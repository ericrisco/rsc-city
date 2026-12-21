// Geometría rápida para el mundo exterior: «plantillas» (piezas horneadas una vez con color por vértice)
// que se estampan muchas veces en un búfer por trozo. Nada de clonar geometrías por cada árbol:
// estampar es girar en Y, escalar y trasladar números en un Float32Array.
import * as THREE from 'three';
import { Baker } from '../themes/urban/parts.js';

const _c = new THREE.Color();

// búfer creciente de triángulos sueltos (posición, normal, color)
export class Buf {
  constructor(cap = 4096) { this.p = new Float32Array(cap * 3); this.n = new Float32Array(cap * 3); this.c = new Float32Array(cap * 3); this.len = 0; }
  grow(extra) {
    const need = (this.len + extra) * 3;
    if (need <= this.p.length) return;
    let cap = this.p.length;
    while (cap < need) cap *= 2;
    for (const k of ['p', 'n', 'c']) { const a = new Float32Array(cap); a.set(this[k]); this[k] = a; }
  }
  // un triángulo con color plano; la normal se calcula
  tri(ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b) {
    this.grow(3);
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const o = this.len * 3;
    const P = this.p, N = this.n, C = this.c;
    P[o] = ax; P[o + 1] = ay; P[o + 2] = az;
    P[o + 3] = bx; P[o + 4] = by; P[o + 5] = bz;
    P[o + 6] = cx; P[o + 7] = cy; P[o + 8] = cz;
    for (let k = 0; k < 9; k += 3) { N[o + k] = nx; N[o + k + 1] = ny; N[o + k + 2] = nz; C[o + k] = r; C[o + k + 1] = g; C[o + k + 2] = b; }
    this.len += 3;
  }
  // cuadrilátero a-b-c-d (en orden), cara hacia donde mira la regla de la mano derecha
  quad(a, b, c, d, col) {
    this.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], col[0], col[1], col[2]);
    this.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], col[0], col[1], col[2]);
  }
  // cuadrilátero orientado hacia fuera de un punto de referencia (el interior del sólido)
  quadOut(a, b, c, d, col, ref) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const mx = (a[0] + c[0]) / 2 - ref[0], my = (a[1] + c[1]) / 2 - ref[1], mz = (a[2] + c[2]) / 2 - ref[2];
    if (nx * mx + ny * my + nz * mz >= 0) this.quad(a, b, c, d, col); else this.quad(d, c, b, a, col);
  }
  // estampa una plantilla: giro en Y, escala (s o sx/sy/sz), traslación y tinte opcional
  stamp(tpl, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, tint = null) {
    const n = tpl.count;
    this.grow(n);
    const cs = Math.cos(ry), sn = Math.sin(ry);
    const P = this.p, N = this.n, C = this.c, o = this.len * 3;
    const tp = tpl.p, tn = tpl.n, tc = tpl.c;
    const tr = tint ? tint[0] : 1, tg = tint ? tint[1] : 1, tb = tint ? tint[2] : 1;
    for (let i = 0; i < n * 3; i += 3) {
      const px = tp[i] * sx, py = tp[i + 1] * sy, pz = tp[i + 2] * sz;
      P[o + i] = x + px * cs + pz * sn;
      P[o + i + 1] = y + py;
      P[o + i + 2] = z - px * sn + pz * cs;
      // normales: escala inversa y giro (aproximado, sin renormalizar caro)
      let nx = tn[i] / sx, ny = tn[i + 1] / sy, nz = tn[i + 2] / sz;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      N[o + i] = nx * cs + nz * sn;
      N[o + i + 1] = ny;
      N[o + i + 2] = -nx * sn + nz * cs;
      C[o + i] = tc[i] * tr; C[o + i + 1] = tc[i + 1] * tg; C[o + i + 2] = tc[i + 2] * tb;
    }
    this.len += n;
  }
  geometry() {
    if (!this.len) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, this.len * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.n.slice(0, this.len * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.c.slice(0, this.len * 3), 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

// plantilla desde un Baker (se hornea una sola vez y se guarda)
const tpls = new Map();
export function template(key, build) {
  let t = tpls.get(key);
  if (t) return t;
  const b = new Baker();
  build(b);
  const g = b.geometry();
  const gi = g.index ? g.toNonIndexed() : g;
  t = { p: gi.attributes.position.array, n: gi.attributes.normal.array, c: gi.attributes.color.array, count: gi.attributes.position.count };
  g.dispose();
  if (gi !== g) gi.dispose();
  tpls.set(key, t);
  return t;
}

export function rgb(hex) { _c.set(hex); return [_c.r, _c.g, _c.b]; }
// tinte suave alrededor de 1 (variación de color por instancia)
export function tintOf(r, k = 0.12) { const v = 1 - k + r() * k * 2; return [v * (1 - k / 2 + r() * k), v, v * (1 - k / 2 + r() * k)]; }
export function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

// material con «niebla» propia: el mundo se funde con el color del horizonte según la distancia
// a la cámara (los estilos no usan scene.fog y no queremos tocar la ciudad).
export function fadeMaterial(material, fade) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uFadeColor = fade.color;
    sh.uniforms.uFadeNear = fade.near;
    sh.uniforms.uFadeFar = fade.far;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWFade;')
      .replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef USE_INSTANCING
    vWFade = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    vWFade = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWFade;\nuniform vec3 uFadeColor;\nuniform float uFadeNear;\nuniform float uFadeFar;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
  float fadeK = smoothstep(uFadeNear, uFadeFar, distance(vWFade.xz, cameraPosition.xz));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uFadeColor, fadeK);`);
  };
  material.customProgramCacheKey = () => 'world-fade';
  return material;
}
