// Fire, smoke and light trails of the court: soft sparks that always look at the camera. A fixed number of them, in one mesh.
import * as THREE from 'three';

const MAX = 420;
const KINDS = {
  fire: { life: 0.55, up: 2.6, size: 0.62, colors: [[0.95, 0.5, 0.12], [0.9, 0.24, 0.03], [0.4, 0.03, 0]] },
  turbo: { life: 0.3, up: 0.3, size: 0.36, colors: [[0.16, 0.42, 0.8], [0.05, 0.24, 0.7], [0, 0.04, 0.3]] },
  flash: { life: 0.4, up: 0.4, size: 0.7, colors: [[1.4, 1.3, 1.1], [1.1, 0.75, 0.3], [0.3, 0.1, 0]] },
};

export function createFlames(r = Math.random) {
  const geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  at.setUsage(THREE.DynamicDrawUsage); tint.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('at', at); geo.setAttribute('tint', tint); geo.instanceCount = 0;
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'attribute vec4 at; attribute vec3 tint; varying vec2 u; varying vec3 c; void main() { u = uv - 0.5; c = tint; vec4 p = modelViewMatrix * vec4(at.xyz, 1.0); p.xy += position.xy * at.w; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'varying vec2 u; varying vec3 c; void main() { float a = smoothstep(0.5, 0.0, length(u)); gl_FragColor = vec4(c * a * a, a); }',
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 5;
  const list = [];
  return {
    mesh, get count() { return list.length; },
    // n sparks at a point; `spread` is how far apart they are born, `push` a speed they all share
    add(kind, x, y, z, n = 1, { spread = 0.12, push = null, size = 1, burst = 0 } = {}) {
      const K = KINDS[kind];
      for (let i = 0; i < n; i++) {
        if (list.length >= MAX) list.shift();
        const a = r() * 6.283, b = (r() - 0.5) * Math.PI, any = () => (r() - 0.5) * 2 * spread;
        list.push({ K, t: 0, life: K.life * (0.7 + r() * 0.6), size: K.size * size * (0.7 + r() * 0.6), x: x + any(), y: y + any(), z: z + any(), vx: (push?.x || 0) + Math.cos(a) * Math.cos(b) * burst + any(), vy: (push?.y || 0) + K.up * (0.6 + r() * 0.8) + Math.sin(b) * burst, vz: (push?.z || 0) + Math.sin(a) * Math.cos(b) * burst + any() });
      }
    },
    update(dt) {
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) if ((list[i].t += dt) >= list[i].life) list.splice(i, 1);
      for (const p of list) {
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 1 - dt * 2; p.vz *= 1 - dt * 2;
        const k = p.t / p.life, [a, b, c] = p.K.colors, from = k < 0.5 ? a : b, to = k < 0.5 ? b : c, m = k < 0.5 ? k * 2 : k * 2 - 1, fade = 1 - k;
        at.setXYZW(n, p.x, p.y, p.z, p.size * (0.55 + 0.9 * Math.sin(Math.min(1, k * 1.25 + 0.2) * Math.PI)));
        tint.setXYZ(n, (from[0] + (to[0] - from[0]) * m) * fade, (from[1] + (to[1] - from[1]) * m) * fade, (from[2] + (to[2] - from[2]) * m) * fade);
        n++;
      }
      geo.instanceCount = n; mesh.visible = n > 0; at.needsUpdate = tint.needsUpdate = true;
    },
    clear() { list.length = 0; },
  };
}
