// Personalizador del muñeco del jugador: vista 3D en vivo (se gira arrastrando) y controles por pestañas.
// El look se guarda en localStorage («rsc-player-look»).
import * as THREE from 'three';
import { createPerson, LOOK_OPTIONS, DEFAULT_PLAYER_LOOK, randomLook } from './person.js';
import { icon } from './icons.js';

const KEY = 'rsc-player-look';

export function loadPlayerLook() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const l = JSON.parse(raw); if (l && typeof l === 'object') return { ...DEFAULT_PLAYER_LOOK, ...l }; }
  } catch { /* look guardado roto: el de serie */ }
  return { ...DEFAULT_PLAYER_LOOK };
}

const TABS = [
  { id: 'body', label: 'Cuerpo', ico: 'user', keys: ['skin', 'body', 'height'] },
  { id: 'face', label: 'Cara', ico: 'eye', keys: ['eyes', 'brows', 'mouth', 'freckles', 'facial'] },
  { id: 'hair', label: 'Pelo', ico: 'scissors', keys: ['hair', 'hairColor'] },
  { id: 'clothes', label: 'Ropa', ico: 'shirt', keys: ['top', 'topColor', 'top2Color', 'bottom', 'bottomColor', 'shoes', 'shoesColor'] },
  { id: 'acc', label: 'Accesorios', ico: 'glasses', keys: ['hat', 'hatColor', 'glasses', 'headphones', 'earrings', 'backpack', 'accColor'] },
];
const POSES = [['stand', 'Quieto'], ['walk', 'Andar'], ['run', 'Correr'], ['attack', 'Ataque']];
const ic = (name, o) => { try { return icon(name, o); } catch { return ''; } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let openOne = null;

export function openCustomizer({ onSave, onClose } = {}) {
  if (openOne) openOne.close();
  let look = loadPlayerLook();
  let tab = 'body';
  let pose = 'stand';

  const back = document.createElement('div');
  back.className = 'mback cz-back';
  back.innerHTML = `
    <div class="modal cz" role="dialog" aria-modal="true" aria-label="Personaliza tu muñeco" tabindex="-1">
      <header class="mhead">
        <div class="mtitle">
          <div class="mname">${ic('palette', { size: 20 })}<b>Tu muñeco</b></div>
          <div class="msub">Así te verán por la ciudad. Arrastra para girarlo.</div>
        </div>
        <div class="mactions">
          <button class="btn cz-rand" title="Un look al azar">${ic('shuffle', { size: 14 })} Aleatorio</button>
          <button class="btn cz-save">${ic('save', { size: 14 })} Guardar</button>
          <button class="x" title="Cerrar (Esc)">${ic('x', { size: 16 })}</button>
        </div>
      </header>
      <div class="cz-body">
        <div class="cz-stage">
          <canvas></canvas>
          <div class="cz-poses seg">${POSES.map(([id, l]) => `<button data-pose="${id}" class="${id === pose ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        <div class="cz-side">
          <nav class="cz-tabs">${TABS.map((t) => `<button data-tab="${t.id}">${ic(t.ico, { size: 15 })}<span>${t.label}</span></button>`).join('')}</nav>
          <div class="cz-opts"></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(back);
  requestAnimationFrame(() => back.classList.add('in'));
  const modal = back.querySelector('.cz');
  const optsEl = back.querySelector('.cz-opts');
  const canvas = back.querySelector('canvas');
  const stage = back.querySelector('.cz-stage');

  // ---------- vista 3D ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  cam.position.set(0, 1.75, 6);
  cam.lookAt(0, 1.0, 0);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x302a40, 1.4));
  const key = new THREE.DirectionalLight(0xfff2dc, 2.6);
  key.position.set(3, 6, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x38e1ff, 1.4);
  rim.position.set(-4, 3, -4);
  scene.add(rim);
  const discGeo = new THREE.CylinderGeometry(0.75, 0.8, 0.08, 48);
  const discMat = new THREE.MeshStandardMaterial({ color: 0x1b2540, roughness: 0.6, metalness: 0.2 });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.y = -0.04;
  disc.receiveShadow = true;
  scene.add(disc);
  const ringGeo = new THREE.TorusGeometry(0.78, 0.01, 6, 80);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x38e1ff });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  scene.add(ring);
  const turn = new THREE.Group();
  scene.add(turn);
  let swordGeo = null, swordMat = null;

  let person = null;
  function rebuild() {
    if (person) turn.remove(person.root);
    person = createPerson('jugador', 'claude', { look, logo: false, small: true });
    person.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    if (pose === 'attack') {
      swordGeo ||= new THREE.BoxGeometry(0.02, 0.7, 0.05).translate(0, 0.4, 0);
      swordMat ||= new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.9, roughness: 0.2 });
      person.handR.add(new THREE.Mesh(swordGeo, swordMat));
    }
    person.setPose(pose === 'attack' ? 'stand' : pose);
    turn.add(person.root);
  }
  rebuild();

  // girar arrastrando (con inercia)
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

  const clock = new THREE.Clock();
  let nextHit = 0.6;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta()), t = clock.elapsedTime;
    if (!drag) { yaw += vel * dt; vel *= Math.pow(0.04, dt); }
    turn.rotation.y = yaw;
    if (pose === 'attack' && t > nextHit) { person.attack(); nextHit = t + 0.9; }
    person.update(dt, t);
    renderer.render(scene, cam);
  });

  // ---------- controles ----------
  const swatches = (k, o) => {
    const cur = String(look[k]).toLowerCase();
    const custom = !o.colors.includes(cur);
    return `<div class="cz-sw">${o.colors.map((c) => `<button data-k="${k}" data-v="${c}" class="${c === cur ? 'on' : ''}" style="--c:${c}" title="${c}"></button>`).join('')}
      <label class="cz-pick ${custom ? 'on' : ''}" title="Otro color" style="--c:${custom ? esc(cur) : 'transparent'}">${ic('palette', { size: 13 })}<input type="color" data-k="${k}" value="${esc(cur.startsWith('#') ? cur : '#888888')}"></label></div>`;
  };
  const chips = (k, o) => `<div class="cz-chips">${o.choices.map((c) => `<button data-k="${k}" data-v="${c.id}" data-num="${typeof c.id === 'number' ? 1 : ''}" class="${c.id === look[k] ? 'on' : ''}">${esc(c.label)}</button>`).join('')}</div>`;
  const toggle = (k) => `<div class="cz-chips"><button data-k="${k}" data-v="0" class="${!look[k] ? 'on' : ''}">No</button><button data-k="${k}" data-v="1" class="${look[k] ? 'on' : ''}">Sí</button></div>`;
  function renderOpts() {
    back.querySelectorAll('.cz-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const t = TABS.find((x) => x.id === tab);
    optsEl.innerHTML = t.keys.map((k) => {
      const o = LOOK_OPTIONS[k];
      if (!o || (o.when && !o.when(look))) return '';
      const ctl = o.colors ? swatches(k, o) : o.toggle ? toggle(k) : chips(k, o);
      return `<section><h4>${esc(o.label)}</h4>${ctl}</section>`;
    }).join('');
  }
  renderOpts();
  const set = (k, v) => { look = { ...look, [k]: v }; rebuild(); renderOpts(); };

  back.querySelector('.cz-tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b) { tab = b.dataset.tab; renderOpts(); }
  });
  optsEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    const k = b.dataset.k, o = LOOK_OPTIONS[k];
    if (o.toggle) set(k, b.dataset.v === '1');
    else if (b.dataset.num) set(k, Number(b.dataset.v));
    else set(k, b.dataset.v);
  });
  optsEl.addEventListener('input', (e) => {
    const i = e.target.closest('input[type=color]');
    if (!i) return;
    look = { ...look, [i.dataset.k]: i.value };
    rebuild();
    const lab = i.closest('.cz-pick');
    lab.classList.add('on');
    lab.style.setProperty('--c', i.value);
    lab.parentElement.querySelectorAll('button.on').forEach((x) => x.classList.remove('on'));
  });
  back.querySelector('.cz-poses').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-pose]');
    if (!b) return;
    pose = b.dataset.pose;
    back.querySelectorAll('.cz-poses button').forEach((x) => x.classList.toggle('on', x === b));
    nextHit = 0;
    rebuild();
  });
  back.querySelector('.cz-rand').addEventListener('click', () => { look = randomLook(); rebuild(); renderOpts(); });
  back.querySelector('.cz-save').addEventListener('click', () => {
    try { localStorage.setItem(KEY, JSON.stringify(look)); } catch { /* sin almacenamiento: solo esta sesión */ }
    onSave?.({ ...look });
    close();
  });
  back.querySelector('.x').addEventListener('click', () => close());
  back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });

  // el modo juego escucha WASD/F/G/Esc en window: mientras esté abierto, el teclado es nuestro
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
  function close() {
    if (closed) return;
    closed = true;
    openOne = null;
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKey, true);
    ro.disconnect();
    renderer.setAnimationLoop(null);
    // las geometrías y materiales de la persona son compartidos: solo se suelta lo propio de esta vista
    discGeo.dispose(); discMat.dispose(); ringGeo.dispose(); ringMat.dispose();
    swordGeo?.dispose(); swordMat?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    back.classList.remove('in');
    setTimeout(() => back.remove(), 250);
    onClose?.();
  }
  openOne = { close };
  return { close };
}
