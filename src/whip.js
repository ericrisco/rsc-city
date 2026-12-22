// Whip mode: inside a company, a whip crack at an idle agent tells it to
// get on with its work. Everything you see and hear lives here (the cracking whip,
// the snap, the "CRACK!"); main.js decides who gets it and sends the message.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { say } from './i18n.js';

// our own icon (lucide has no whip): handle + curved lash
export const WHIP_SVG = (size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l4-4"/><path d="M8 16c3-3 4-7 9-9 2-.8 3.5 0 3.5 1.5S19 11 16 11.5c-2.5.4-4 2-4.5 4.5"/><path d="M11.5 16l.8 2.2"/></svg>`;

// whip-shaped cursor (SVG in a data URL, tip = hot spot)
const CURSOR = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'><g stroke='#1a1208' stroke-width='4'><path d='M4 20l4-4'/><path d='M8 16c3-3 4-7 9-9 2-.8 3.5 0 3.5 1.5S19 11 16 11.5c-2.5.4-4 2-4.5 4.5'/></g><g stroke='#d9a066' stroke-width='2'><path d='M4 20l4-4'/></g><g stroke='#f5e6c8' stroke-width='1.6'><path d='M8 16c3-3 4-7 9-9 2-.8 3.5 0 3.5 1.5S19 11 16 11.5c-2.5.4-4 2-4.5 4.5'/></g></svg>`)}") 4 28, crosshair`;

export function createWhip({ scene, camera, onToggle }) {
  let on = false;
  const lashes = [];
  let ctx = null;

  // ---------- floating button (only visible inside a company) ----------
  const btn = document.createElement('button');
  btn.className = 'whipbtn';
  btn.title = say('Whip mode (L): one crack at an idle agent and it gets to work');
  btn.innerHTML = `${WHIP_SVG(18)}<span>${say('Whip')}</span>`;
  btn.addEventListener('click', (e) => { e.stopPropagation(); setOn(!on); });
  document.body.appendChild(btn);

  function setOn(v) {
    on = !!v;
    btn.classList.toggle('on', on);
    document.body.classList.toggle('whipmode', on);
    document.documentElement.style.setProperty('--whip-cursor', CURSOR);
    onToggle?.(on);
  }

  // ---------- synthesised sound: whistle + snap ----------
  function audio() {
    if (ctx) return ctx;
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; }
    return ctx;
  }
  function noiseBuf(c, dur) {
    const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  function crackSound(delay) {
    const c = audio();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    const t0 = c.currentTime;
    // whistle: noise through a rising band-pass filter
    const w = c.createBufferSource(); w.buffer = noiseBuf(c, delay + 0.05);
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(500, t0); bp.frequency.exponentialRampToValueAtTime(4200, t0 + delay);
    const wg = c.createGain(); wg.gain.setValueAtTime(0.0001, t0); wg.gain.exponentialRampToValueAtTime(0.16, t0 + delay * 0.85); wg.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.04);
    w.connect(bp).connect(wg).connect(c.destination); w.start(t0); w.stop(t0 + delay + 0.06);
    // snap: a very short, high-pitched burst of noise + a bit of body
    const t1 = t0 + delay;
    const n = c.createBufferSource(); n.buffer = noiseBuf(c, 0.12);
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    const g = c.createGain(); g.gain.setValueAtTime(0.9, t1); g.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.09);
    n.connect(hp).connect(g).connect(c.destination); n.start(t1); n.stop(t1 + 0.12);
    const o = c.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(900, t1); o.frequency.exponentialRampToValueAtTime(120, t1 + 0.06);
    const og = c.createGain(); og.gain.setValueAtTime(0.25, t1); og.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.07);
    o.connect(og).connect(c.destination); o.start(t1); o.stop(t1 + 0.08);
  }

  // ---------- the whip in 3D ----------
  const SEG = 28;
  const whipMat = new THREE.MeshStandardMaterial({ color: 0x4a2c14, roughness: 0.55 });
  const RAD = 10; // faces around the lash
  const tipMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1c4).multiplyScalar(3), toneMapped: false, transparent: true });
  const tipGeo = new THREE.SphereGeometry(1, 10, 8);
  const handleGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.6, 8);
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.6 });

  // whip crack at a person: returns when it cracks (s), to synchronise the reaction
  function lash(person, { text = say('CRACK!'), onCrack, from = null } = {}) {
    const target = new THREE.Vector3();
    person.root.getWorldPosition(target);
    const s = person.root.getWorldScale(new THREE.Vector3()).y || 1;
    target.y += 1.15 * s;
    // the handle comes from the camera's side, above and to one side
    const toCam = camera.position.clone().sub(target).setY(0).normalize();
    const side = new THREE.Vector3(-toCam.z, 0, toCam.x);
    // with your character (play mode), the handle comes from its hand
    const hand = from ? from.clone() : target.clone().addScaledVector(toCam, 2.6 * s).addScaledVector(side, 1.1 * s).add(new THREE.Vector3(0, 2.2 * s, 0));
    const geo = tubeGeometry();
    const line = new THREE.Mesh(geo, whipMat);
    line.frustumCulled = false;
    const tip = new THREE.Mesh(tipGeo, tipMat.clone());
    tip.scale.setScalar(0.0001);
    const handle = new THREE.Mesh(handleGeo, handleMat);
    handle.position.copy(hand);
    handle.lookAt(target); handle.rotateX(Math.PI / 2);
    scene.add(line, tip, handle);
    const CRACK = 0.32;
    lashes.push({ line, tip, handle, hand, target, side, s, t: 0, CRACK, cracked: false, text, onCrack, person });
    crackSound(CRACK);
    return CRACK;
  }

  // tube of SEG rings × RAD vertices; the indices do not change, only the positions
  function tubeGeometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SEG * RAD * 3), 3));
    const idx = [];
    for (let j = 0; j < SEG - 1; j++) for (let k = 0; k < RAD; k++) {
      const a = j * RAD + k, b = j * RAD + ((k + 1) % RAD), c = a + RAD, d = b + RAD;
      idx.push(a, c, b, b, c, d);
    }
    g.setIndex(idx);
    return g;
  }
  const pts = Array.from({ length: SEG }, () => new THREE.Vector3());
  const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _bn = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function writeTube(geo, s) {
    const pos = geo.attributes.position;
    for (let j = 0; j < SEG; j++) {
      const p = pts[j];
      _t.copy(pts[Math.min(SEG - 1, j + 1)]).sub(pts[Math.max(0, j - 1)]).normalize();
      _n.crossVectors(_t, _up); if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0); _n.normalize();
      _bn.crossVectors(_t, _n);
      const r = (0.045 - 0.036 * (j / (SEG - 1))) * s; // thick at the handle, thin at the tip
      for (let k = 0; k < RAD; k++) {
        const a = (k / RAD) * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
        pos.setXYZ(j * RAD + k, p.x + _n.x * ca + _bn.x * sa, p.y + _n.y * ca + _bn.y * sa, p.z + _n.z * ca + _bn.z * sa);
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3();
  function update(dt) {
    for (let i = lashes.length - 1; i >= 0; i--) {
      const L = lashes[i];
      L.t += dt;
      const k = L.t / L.CRACK; // 0 → 1 until the snap
      // the lash: a curve from the handle to the tip; first it goes back and up, then it bursts forward
      const reach = k < 1 ? THREE.MathUtils.smootherstep(k, 0.15, 1) : Math.max(0, 1 - (L.t - L.CRACK) * 2.2);
      const back = k < 1 ? Math.sin(Math.min(1, k * 1.6) * Math.PI) : 0;
      const end = _a.copy(L.hand).lerp(L.target, 0.35 + 0.65 * reach);
      end.y += back * 1.4 * L.s;
      const ctrl = _b.copy(L.hand).lerp(end, 0.5);
      ctrl.y += (1.6 - reach * 1.2 + back * 1.2) * L.s;
      ctrl.addScaledVector(L.side, Math.sin(L.t * 30) * 0.15 * L.s * (1 - reach));
      for (let j = 0; j < SEG; j++) {
        const u = j / (SEG - 1);
        // quadratic bezier with a wave travelling towards the tip
        _p.copy(L.hand).multiplyScalar((1 - u) * (1 - u)).addScaledVector(ctrl, 2 * u * (1 - u)).addScaledVector(end, u * u);
        _p.y += Math.sin(u * 9 - L.t * 40) * 0.12 * u * L.s * (1 - reach * 0.7);
        pts[j].copy(_p);
      }
      writeTube(L.line.geometry, L.s);
      if (!L.cracked && k >= 1) {
        L.cracked = true;
        L.tip.position.copy(L.target);
        // "CRACK!" above the head
        const el = document.createElement('div');
        el.className = 'whipzas';
        const span = document.createElement('span'); // the animation goes inside: the outer transform is set by CSS2D
        span.textContent = L.text;
        el.appendChild(span);
        const lab = new CSS2DObject(el);
        lab.position.copy(L.target).add(new THREE.Vector3(0, 1.0 * L.s, 0));
        scene.add(lab);
        L.label = lab;
        L.onCrack?.();
      }
      if (L.cracked) {
        const a = L.t - L.CRACK;
        L.tip.scale.setScalar(Math.max(0.0001, (0.04 + a * 0.5) * L.s));
        L.tip.material.opacity = Math.max(0, 1 - a * 9);
        if (L.label) L.label.position.y += dt * 0.8;
      }
      if (L.t > L.CRACK + 1.1) {
        scene.remove(L.line, L.tip, L.handle);
        L.line.geometry.dispose(); L.tip.material.dispose();
        if (L.label) { scene.remove(L.label); L.label.element.remove(); }
        lashes.splice(i, 1);
      }
    }
  }

  return {
    get on() { return on; },
    setOn,
    lash,
    update,
    shown(v) { btn.classList.toggle('show', !!v); if (!v && on) setOn(false); },
  };
}
