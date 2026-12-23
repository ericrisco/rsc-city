// Gun mode: inside a zone, a shot at an agent "kills" it and asks whether
// we really remove it (its session goes to the trash). The visuals, the sound
// and the confirmation window live here; main.js decides who and does the deletion.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import './kill.css';
import { say } from './i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// our own icon: crosshair
export const SIGHT_SVG = (size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>`;
const CURSOR = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32' fill='none' stroke-linecap='round'><g stroke='#000' stroke-width='4' opacity='.55'><circle cx='16' cy='16' r='9'/><path d='M16 3v6M16 23v6M3 16h6M23 16h6'/></g><g stroke='#ff4d4d' stroke-width='2'><circle cx='16' cy='16' r='9'/><path d='M16 3v6M16 23v6M3 16h6M23 16h6'/></g><circle cx='16' cy='16' r='1.6' fill='#ff4d4d'/></svg>`)}") 16 16, crosshair`;

export function createKill({ scene, camera, onToggle }) {
  let on = false;
  let ctx = null;
  const fx = [];

  const btn = document.createElement('button');
  btn.className = 'killbtn';
  btn.title = say('Gun mode (K): shoot an agent to delete it (you will be asked to confirm)');
  btn.innerHTML = `${SIGHT_SVG(18)}<span>${say('Gun')}</span>`;
  btn.addEventListener('click', (e) => { e.stopPropagation(); setOn(!on); });
  document.body.appendChild(btn);

  function setOn(v) {
    on = !!v;
    btn.classList.toggle('on', on);
    document.body.classList.toggle('killmode', on);
    document.documentElement.style.setProperty('--kill-cursor', CURSOR);
    onToggle?.(on);
  }

  // synthesised shot: dry hit + tail
  function bang() {
    try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime;
    const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.4), ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
    const n = ctx.createBufferSource(); n.buffer = b;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(5200, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.3);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    n.connect(lp).connect(g).connect(ctx.destination); n.start(t); n.stop(t + 0.4);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.6, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(og).connect(ctx.destination); o.start(t); o.stop(t + 0.2);
  }

  const tracerGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
  const tracerMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(4), toneMapped: false, transparent: true });
  const flashGeo = new THREE.SphereGeometry(1, 10, 8);

  // shot at a person: tracer from the camera side, muzzle flash and "BANG!"
  function shoot(person) {
    const target = new THREE.Vector3();
    person.root.getWorldPosition(target);
    const s = person.root.getWorldScale(new THREE.Vector3()).y || 1;
    target.y += 1.2 * s;
    const toCam = camera.position.clone().sub(target).normalize();
    const from = target.clone().addScaledVector(toCam, 9 * s);
    const dir = target.clone().sub(from);
    const len = dir.length();
    const tr = new THREE.Mesh(tracerGeo, tracerMat.clone());
    tr.scale.set(1, 1, len);
    tr.position.copy(from).addScaledVector(dir, 0.5);
    tr.lookAt(target);
    const fl = new THREE.Mesh(flashGeo, tracerMat.clone());
    fl.position.copy(target);
    fl.scale.setScalar(0.05 * s);
    scene.add(tr, fl);
    const el = document.createElement('div');
    el.className = 'killpum';
    const sp = document.createElement('span'); sp.textContent = say('BANG!'); el.appendChild(sp);
    const lab = new CSS2DObject(el);
    lab.position.copy(target).add(new THREE.Vector3(0, 0.9 * s, 0));
    scene.add(lab);
    fx.push({ tr, fl, lab, t: 0, s });
    bang();
  }

  function update(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.t += dt;
      f.tr.material.opacity = Math.max(0, 1 - f.t * 8);
      f.fl.scale.setScalar(Math.max(0.0001, (0.05 + f.t * 1.2) * f.s));
      f.fl.material.opacity = Math.max(0, 1 - f.t * 6);
      f.lab.position.y += dt * 0.7;
      if (f.t > 1) {
        scene.remove(f.tr, f.fl, f.lab);
        f.tr.material.dispose(); f.fl.material.dispose(); f.lab.element.remove();
        fx.splice(i, 1);
      }
    }
  }

  // window: "You killed agent…" → true (remove) / false (spare it)
  function confirmKill({ name, prompt, working }) {
    return new Promise((resolve) => {
      const back = document.createElement('div');
      back.className = 'killback';
      back.innerHTML = `
        <div class="killcard" role="dialog" aria-modal="true" aria-labelledby="killt">
          <div class="killicon">${SIGHT_SVG(28)}</div>
          <h3 id="killt">${say('You killed the agent “{name}”', { name: esc(name) })}</h3>
          <p class="killlabel">${say('Your last prompt to it was:')}</p>
          <blockquote>${prompt ? say('“{text}”', { text: esc(prompt) }) : `<em>${say('You had not written anything to it')}</em>`}</blockquote>
          <p class="killq">${say('If you confirm its death, we will delete it. Are you sure?')}</p>
          <p class="killnote">${working ? `${say('It was working: what you sent it from here stops. If you have it open in a terminal, it goes on there.')} ` : ''}${say('Its session moves to the trash (~/.rsc-city/trash). It is not erased from the disk.')}</p>
          <div class="killbtns">
            <button class="killno">${say('No, bring it back')}</button>
            <button class="killyes">${say('Yes, delete it')}</button>
          </div>
        </div>`;
      document.body.appendChild(back);
      requestAnimationFrame(() => back.classList.add('in'));
      const done = (v) => {
        removeEventListener('keydown', onKey, true);
        back.classList.remove('in');
        setTimeout(() => back.remove(), 220);
        resolve(v);
      };
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
        // Enter presses the button that has the focus (at first, "No"); held down since before, nothing
        if (e.key === 'Enter') { e.stopPropagation(); if (e.repeat) e.preventDefault(); }
      };
      addEventListener('keydown', onKey, true);
      back.querySelector('.killno').addEventListener('click', () => done(false));
      const since = performance.now();
      back.querySelector('.killyes').addEventListener('click', () => { if (performance.now() - since > 400) done(true); }); // not with the second click of a double one
      back.addEventListener('click', (e) => { if (e.target === back) done(false); });
      back.querySelector('.killno').focus();
    });
  }

  return {
    get on() { return on; },
    setOn,
    shoot,
    update,
    confirmKill,
    shown(v) { btn.classList.toggle('show', !!v); if (!v && on) setOn(false); },
  };
}
