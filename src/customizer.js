// Customizer for the player's character: pick a character (gallery with rendered thumbnails),
// clothes colour, glasses and briefcase, and see it live in 3D (drag to rotate) with buttons
// to try poses. The look is saved in localStorage ("rsc-player-look").
import * as THREE from 'three';
import { createPerson, LOOK_OPTIONS, DEFAULT_PLAYER_LOOK, randomLook, normLook, loadPeople, peopleReady, KIND_LABELS } from './person.js';
import { MODELS } from './people/families.js';
import { icon } from './icons.js';
import { say } from './i18n.js';

const KEY = 'rsc-player-look';

export function loadPlayerLook() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const l = JSON.parse(raw); if (l && typeof l === 'object') return normLook(l, 'player'); }
  } catch { /* broken saved look: the default one */ }
  return { ...DEFAULT_PLAYER_LOOK };
}

const POSES = [
  ['stand', say('Still'), 'user'], ['walk', say('Walk'), 'compass'], ['run', say('Run'), 'zap'],
  ['attack', say('Attack'), 'sword'], ['shoot', say('Shot'), 'siren'], ['hand', say('Wave'), 'hand'], ['dance', say('Dance'), 'star'],
];
const KINDS = [['all', say('All')], ...Object.entries(KIND_LABELS)];
const ic = (name, o) => { try { return icon(name, o); } catch { return ''; } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const thumbs = new Map(); // thumbnail of each character (dataURL), made once
let openOne = null;

export function openCustomizer({ onSave, onClose } = {}) {
  if (openOne) openOne.close();
  let look = loadPlayerLook();
  let pose = 'stand';
  let kind = 'all';

  const back = document.createElement('div');
  back.className = 'mback cz-back';
  back.innerHTML = `
    <div class="modal cz" role="dialog" aria-modal="true" aria-label="${say('Customize your character')}" tabindex="-1">
      <header class="mhead">
        <div class="mtitle">
          <div class="mname">${ic('palette', { size: 20 })}<b>${say('Your character')}</b></div>
          <div class="msub">${say('This is how the city will see you. Drag to turn it.')}</div>
        </div>
        <div class="mactions">
          <button class="btn cz-rand" title="${say('A random look')}">${ic('shuffle', { size: 14 })} ${say('Random')}</button>
          <button class="btn cz-save">${ic('save', { size: 14 })} ${say('Save')}</button>
          <button class="x" title="${say('Close (Esc)')}">${ic('x', { size: 16 })}</button>
        </div>
      </header>
      <div class="cz-body">
        <div class="cz-stage">
          <canvas></canvas>
          <div class="cz-name"><b></b><span></span></div>
          <div class="cz-loading">${say('Loading characters…')}</div>
          <div class="cz-poses">${POSES.map(([id, l, i]) => `<button data-pose="${id}" class="${id === pose ? 'on' : ''}" title="${l}">${ic(i, { size: 15 })}<span>${l}</span></button>`).join('')}</div>
        </div>
        <div class="cz-side">
          <div class="cz-kinds">${KINDS.map(([id, l]) => `<button data-kind="${id}" class="${id === kind ? 'on' : ''}">${l}</button>`).join('')}</div>
          <div class="cz-grid"></div>
          <div class="cz-opts"></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(back);
  requestAnimationFrame(() => back.classList.add('in'));
  const modal = back.querySelector('.cz');
  const gridEl = back.querySelector('.cz-grid');
  const optsEl = back.querySelector('.cz-opts');
  const canvas = back.querySelector('canvas');
  const stage = back.querySelector('.cz-stage');
  const nameEl = back.querySelector('.cz-name');

  // ---------- 3D view ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x302a40, 1.4));
  const key = new THREE.DirectionalLight(0xfff2dc, 2.6);
  key.position.set(3, 6, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x38e1ff, 1.6);
  rim.position.set(-4, 3, -4);
  scene.add(rim);
  const discGeo = new THREE.CylinderGeometry(0.85, 0.9, 0.08, 48);
  const discMat = new THREE.MeshStandardMaterial({ color: 0x1b2540, roughness: 0.6, metalness: 0.2 });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.y = -0.04;
  disc.receiveShadow = true;
  scene.add(disc);
  const ringGeo = new THREE.TorusGeometry(0.88, 0.012, 6, 80);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x38e1ff });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  scene.add(ring);
  const turn = new THREE.Group();
  scene.add(turn);

  let person = null, height = 1.6;
  function frameCamera() {
    const h = Math.max(1.2, height);
    cam.position.set(0, h * 0.62, h * 3.4);
    cam.lookAt(0, h * 0.5, 0);
  }
  function rebuild() {
    if (!peopleReady()) return;
    if (person) turn.remove(person.root);
    person = createPerson('player', 'claude', { look, logo: false, small: true });
    person.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const box = new THREE.Box3().setFromObject(person.root);
    height = box.max.y - box.min.y || 1.6;
    frameCamera();
    if (pose === 'attack') person.hold('sword');
    if (pose === 'shoot') person.hold('gun');
    person.setPose(pose === 'walk' ? 'walk' : pose === 'run' ? 'run' : 'stand', pose === 'hand' ? 'hand' : 'idle');
    turn.add(person.root);
    const m = MODELS[look.model];
    nameEl.querySelector('b').textContent = m?.label || '';
    nameEl.querySelector('span').textContent = KINDS.find(([k]) => k === m?.kind)?.[1] || '';
  }

  // thumbnails: each character from the front, rendered once with this same scene
  function makeThumbs() {
    const ids = Object.keys(MODELS).filter((id) => !thumbs.has(id));
    if (!ids.length) return;
    const size = 160;
    const rt = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    rt.setSize(size, size, false);
    rt.toneMapping = THREE.ACESFilmicToneMapping;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x302a40, 1.5));
    const l = new THREE.DirectionalLight(0xfff2dc, 2.4);
    l.position.set(2, 4, 5);
    sc.add(l);
    const c = new THREE.PerspectiveCamera(22, 1, 0.1, 50);
    for (const id of ids) {
      const p = createPerson('miniatura-' + id, 'claude', { look: { model: id }, logo: false, small: true });
      p.root.rotation.y = 0.35;
      sc.add(p.root);
      p.update(0.016, 0);
      const b = new THREE.Box3().setFromObject(p.root);
      const h = b.max.y - b.min.y;
      c.position.set(0, h * 0.78, h * 2.6);
      c.lookAt(0, h * 0.62, 0);
      rt.render(sc, c);
      thumbs.set(id, rt.domElement.toDataURL('image/png'));
      sc.remove(p.root);
    }
    rt.dispose();
    rt.forceContextLoss();
  }

  // drag to rotate (with inertia)
  let yaw = 0.35, vel = 0, drag = null;
  const onDown = (e) => { drag = { x: e.clientX }; canvas.setPointerCapture(e.pointerId); vel = 0; };
  const onMove = (e) => { if (!drag) return; const d = (e.clientX - drag.x) * 0.012; drag.x = e.clientX; yaw += d; vel = d * 30; };
  const onUp = () => { drag = null; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  const resize = () => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  resize();

  const timer = new THREE.Timer();
  let nextHit = 0.4;
  renderer.setAnimationLoop(() => {
    timer.update();
    const dt = Math.min(0.05, timer.getDelta()), t = timer.getElapsed();
    if (!drag) { yaw += vel * dt; vel *= Math.pow(0.04, dt); }
    turn.rotation.y = yaw;
    if (person) {
      person.update(dt, t); // standing still: walking and running keep their natural pace
      if (pose === 'attack' && t > nextHit) { person.attack(); nextHit = t + 1.0; }
      if (pose === 'shoot' && t > nextHit) { person.shoot(); nextHit = t + 0.45; }
      if (pose === 'dance' && t > nextHit) { nextHit = t + person.playOnce('dance', { speed: 1.15 }) + 0.05; }
    }
    renderer.render(scene, cam);
  });

  // ---------- controls ----------
  function renderGrid() {
    const ids = Object.keys(MODELS).filter((id) => kind === 'all' || MODELS[id].kind === kind);
    gridEl.innerHTML = ids.map((id) => `<button class="cz-card ${id === look.model ? 'on' : ''}" data-model="${id}" title="${esc(MODELS[id].label)}">
      ${thumbs.has(id) ? `<img src="${thumbs.get(id)}" alt="">` : `<span class="cz-ph">${ic('user', { size: 26 })}</span>`}
      <span>${esc(MODELS[id].label)}</span></button>`).join('') || `<p class="cz-empty">${say('Nothing in this category.')}</p>`;
    back.querySelectorAll('.cz-kinds button').forEach((b) => b.classList.toggle('on', b.dataset.kind === kind));
  }
  function renderOpts() {
    const canTint = true;
    const o = LOOK_OPTIONS;
    const cur = (look.tint || '').toLowerCase();
    optsEl.innerHTML = `
      ${canTint ? `<section><h4>${ic('shirt', { size: 13 })}${esc(o.tint.label)}</h4><div class="cz-sw">
        <button data-k="tint" data-v="" class="none ${!look.tint ? 'on' : ''}" title="${esc(o.tint.none)}"></button>
        ${o.tint.colors.map((c) => `<button data-k="tint" data-v="${c}" class="${c === cur ? 'on' : ''}" style="--c:${c}" title="${c}"></button>`).join('')}
        <label class="cz-pick ${look.tint && !o.tint.colors.includes(cur) ? 'on' : ''}" title="${say('Another colour')}" style="--c:${look.tint && !o.tint.colors.includes(cur) ? esc(cur) : 'transparent'}">${ic('palette', { size: 13 })}<input type="color" data-k="tint" value="${esc(cur || '#888888')}"></label>
      </div></section>` : ''}
      <section><h4>${ic('glasses', { size: 13 })}${esc(o.glasses.label)}</h4><div class="cz-chips">${o.glasses.choices.map((c) => `<button data-k="glasses" data-v="${c.id}" class="${c.id === look.glasses ? 'on' : ''}">${esc(c.label)}</button>`).join('')}</div></section>
      <section><h4>${ic('box', { size: 13 })}${esc(o.bag.label)}</h4><div class="cz-chips"><button data-k="bag" data-v="0" class="${!look.bag ? 'on' : ''}">${say('No case')}</button><button data-k="bag" data-v="1" class="${look.bag ? 'on' : ''}">${say('With a case')}</button></div></section>`;
  }
  const set = (k, v) => { look = { ...look, [k]: v }; rebuild(); renderOpts(); renderGrid(); };

  back.querySelector('.cz-kinds').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-kind]');
    if (b) { kind = b.dataset.kind; renderGrid(); }
  });
  gridEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-model]');
    if (b) set('model', b.dataset.model);
  });
  optsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    const k = b.dataset.k;
    if (k === 'bag') set(k, b.dataset.v === '1');
    else if (k === 'tint') set(k, b.dataset.v || null);
    else set(k, b.dataset.v);
  });
  optsEl.addEventListener('input', (e) => {
    const i = e.target.closest('input[type=color]');
    if (!i) return;
    look = { ...look, tint: i.value };
    rebuild();
  });
  optsEl.addEventListener('change', () => renderOpts());
  back.querySelector('.cz-poses').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pose]');
    if (!b) return;
    pose = b.dataset.pose;
    back.querySelectorAll('.cz-poses button').forEach((x) => x.classList.toggle('on', x === b));
    nextHit = 0;
    rebuild();
  });
  back.querySelector('.cz-rand').addEventListener('click', () => { look = randomLook(); rebuild(); renderOpts(); renderGrid(); });
  back.querySelector('.cz-save').addEventListener('click', () => {
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* no storage: this session only */ }
    onSave?.({ ...look });
    close();
  });
  back.querySelector('.x').addEventListener('click', () => close());
  back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });

  // play mode listens to WASD/F/G/Esc on window: while this is open, the keyboard is ours
  const onKey = (e) => {
    if (e.type === 'keydown' && e.key === 'Escape') { e.preventDefault(); close(); }
    e.stopPropagation();
    e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);
  modal.addEventListener('keydown', (e) => e.stopPropagation());
  modal.focus({ preventScroll: true });

  let closed = false;
  loadPeople().then(() => {
    if (closed) return;
    back.querySelector('.cz-loading').remove();
    rebuild();
    renderGrid();
    renderOpts();
    // the thumbnails, without blocking the opening
    setTimeout(() => { if (!closed) { makeThumbs(); renderGrid(); } }, 30);
  });
  renderGrid();
  renderOpts();

  function close() {
    if (closed) return;
    closed = true;
    openOne = null;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKey, true);
    ro.disconnect();
    renderer.setAnimationLoop(null);
    // people's geometries and materials are shared: only what belongs to this view is released
    discGeo.dispose(); discMat.dispose(); ringGeo.dispose(); ringMat.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    back.classList.remove('in');
    setTimeout(() => back.remove(), 250);
    onClose?.();
  }
  openOne = { close };
  return { close };
}
