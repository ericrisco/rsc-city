// What surrounds the court while you play a match: stands full of people who cheer, and the boards of light at the edge.
// Nothing of this is there the rest of the time: the court is a quiet place where the agents rest.
import * as THREE from 'three';
import { Baker } from '../themes/urban/parts.js';

const SKIN = [0xf1c7a3, 0xd9a07a, 0xa9714b, 0x7a4a30, 0xf6d7bd], HAIR = [0x2b1a12, 0x5a3b24, 0x1d1d22, 0xb98544, 0x8a8f98];
const TOPS = [0x38bdf8, 0x0ea5e9, 0xff8a3d, 0xf97316, 0xe8ecf4, 0xffd166, 0x64748b, 0xef476f, 0x34d399];
const ROWS = 4, STEP = 0.85, RISE = 0.55, GAP = 0.78;

export function createArena({ S, W, L, Y, r }) {
  const group = new THREE.Group(); group.visible = false;
  const hw = W / 2, hl = L / 2, b = new Baker(), seats = [];
  // a stand: `len` metres long, whose first row is at (x, z) and whose people look at `yaw`
  function stand(x, z, len, yaw) {
    const s = Math.sin(yaw), c = Math.cos(yaw), n = Math.floor(len / GAP);
    for (let i = 0; i < ROWS; i++) {
      const back = i * STEP, h = 0.35 + i * RISE, px = x - s * back, pz = z - c * back;
      b.box(Math.abs(c) > 0.5 ? len : STEP, h, Math.abs(c) > 0.5 ? STEP : len, i % 2 ? S.trim : S.base, px, h / 2, pz);
      for (let k = 0; k < n; k++) {
        if (r() < 0.07) continue; // an empty seat
        const along = (k + 0.5) * GAP - len / 2 + (r() - 0.5) * 0.18;
        seats.push({ x: px + c * along, y: h, z: pz - s * along, yaw: yaw + (r() - 0.5) * 0.3, size: 0.92 + r() * 0.2, beat: r() * 6.28, wild: 0.5 + r() * 0.5 });
      }
    }
  }
  const side = hl - 1.9; // on each side of the entrance
  for (const k of [-1, 1]) stand(-hw - 1.1, k * (1.9 + side / 2), side - 0.4, Math.PI / 2);
  for (const k of [-1, 1]) stand(0, k * (hl + 2.6), W - 1, k > 0 ? Math.PI : 0);
  group.add(b.mesh());

  // the people: each part is one mesh for all of them
  const part = (geo, list) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), seats.length * (list.per || 1));
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.userData.crowd = true;
    const col = new THREE.Color();
    for (let i = 0; i < seats.length; i++) for (let k = 0; k < (list.per || 1); k++) m.setColorAt(i * (list.per || 1) + k, col.set(list.colors[i % list.colors.length]));
    group.add(m); return m;
  };
  const mix = (from) => seats.map(() => from[Math.floor(r() * from.length)]);
  const tops = mix(TOPS), skin = mix(SKIN);
  const legs = part(new THREE.BoxGeometry(0.36, 0.72, 0.24).translate(0, 0.36, 0), { colors: mix([0x26303f, 0x3b4a63, 0x1d232e, 0x5b6472]) });
  const body = part(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 7).scale(1.1, 1, 0.72).translate(0, 1.03, 0), { colors: tops });
  const head = part(new THREE.IcosahedronGeometry(0.15, 1).scale(0.92, 1.12, 1).translate(0, 1.53, 0), { colors: skin });
  const hair = part(new THREE.SphereGeometry(0.165, 7, 5, 0, 6.29, 0, 1.6).translate(0, 1.56, -0.02), { colors: mix(HAIR) });
  const arms = part(new THREE.CylinderGeometry(0.045, 0.055, 0.6, 5).translate(0, 0.3, 0), { colors: tops, per: 2 });

  // the boards of light: one strip that runs
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 64;
  const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping; tex.anisotropy = 4;
  const light = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const strip = (len, x, z, yaw) => {
    const geo = new THREE.PlaneGeometry(len, 0.72), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (len / 11.5));
    const m = new THREE.Mesh(geo, light); m.position.set(x, Y + 0.62, z); m.rotation.y = yaw; group.add(m);
  };
  for (const k of [-1, 1]) { strip(side - 0.2, -hw + 0.06, k * (1.6 + side / 2), Math.PI / 2); strip(W, 0, k * (hl - 0.06), k > 0 ? Math.PI : 0); }
  let shown = '';
  function board(text, hot = false) {
    if (shown === text + hot) return;
    shown = text + hot;
    g.fillStyle = hot ? '#d92f00' : '#0f1f42'; g.fillRect(0, 0, 1024, 64);
    g.fillStyle = hot ? '#ff7a1f' : '#38bdf8'; g.fillRect(0, 0, 1024, 4); g.fillRect(0, 60, 1024, 4);
    g.font = 'italic 900 42px Inter, system-ui, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
    const n = Math.max(1, Math.floor(1024 / (g.measureText(text).width + 90)));
    for (let i = 0; i < n; i++) { g.fillStyle = hot ? '#fff3c4' : i % 2 ? '#ff8a3d' : '#7dd3fc'; g.fillText(text, (1024 / n) * (i + 0.5), 34); }
    tex.needsUpdate = true;
  }
  board('RSC CITY');

  const M = new THREE.Matrix4(), P = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3();
  let mood = 0.15, t = 0;
  function update(dt) {
    if (!group.visible) return;
    t += dt; mood = Math.max(0.15, mood - dt * 0.32);
    tex.offset.x = (tex.offset.x + dt * (0.03 + mood * 0.12)) % 1;
    seats.forEach((s, i) => {
      const k = mood * s.wild, hop = k > 0.25 ? Math.max(0, Math.sin(t * 9 + s.beat)) * 0.34 * k : 0;
      M.compose(v.set(s.x, s.y + hop, s.z), q.setFromEuler(e.set(0, s.yaw + Math.sin(t * 0.7 + s.beat) * 0.12, Math.sin(t * 2 + s.beat) * 0.03)), one.setScalar(s.size));
      for (const m of [legs, body, head, hair]) m.setMatrixAt(i, M);
      // the arms: down, or up in the air when something big happens; each one makes up its mind at its own moment
      s.up = (s.up || 0) + ((mood > 0.3 + (1 - s.wild) * 0.9 ? 1 : 0) - (s.up || 0)) * Math.min(1, dt * 9);
      const up = s.up;
      for (const w of [-1, 1]) {
        const wave = Math.sin(t * 10 + s.beat + w) * 0.25 * up;
        P.compose(v.set(w * 0.22, 1.24, 0), q.setFromEuler(e.set(0.25 * (1 - up), 0, w * (Math.PI - 0.12 - up * (Math.PI - 0.45)) * -1 + wave)), one.setScalar(1));
        arms.setMatrixAt(i * 2 + (w > 0 ? 1 : 0), P.premultiply(M));
      }
    });
    for (const m of [legs, body, head, hair, arms]) m.instanceMatrix.needsUpdate = true;
  }
  return { group, update, board, cheer(k) { mood = Math.max(mood, k); }, get mood() { return mood; }, get people() { return seats.length; }, dispose() { for (const m of [legs, body, head, hair, arms]) m.dispose(); } };
}
