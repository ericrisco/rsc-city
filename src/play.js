// Modo juego: bajas a la ciudad como una persona, caminas, te subes a cualquier vehículo
// y conduces. Atropellar peatones da puntos (salen volando, sin sangre) y los combos multiplican.
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { createPerson } from './person.js';
import { rng, pick, ease } from './kit.js';

const SHIRTS = [0xe07a5f, 0x3d5a80, 0x81b29a, 0xf2cc8f, 0x9b5de5, 0xf15bb5, 0x00bbf9, 0xfee440, 0x8d99ae, 0xef476f];
const WALK = 4.2, RUN = 8.5, JUMP = 7, G = 24;
const PLAYER_R = 0.45;

export function createPlay({ scene, renderPass, labels, backdrop, orthoCamera, getCity, getBuildings, getParks, T, onStart, onStop, onEnterBuilding }) {
  const cam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 9000);
  scene.add(cam);
  const r = rng(99);
  const keys = new Set();
  let active = false;
  let city = null;
  let player = null; // { person, pos, vel, yaw, onGround }
  let car = null; // coche que conduces (registro del tráfico)
  let drive = null; // { heading, vel, steer }
  let peds = [];
  let colliders = [];
  let camYaw = 0, camPitch = 0.42, camDist = 10, lastDrag = -10;
  let score = 0, combo = 1, comboUntil = 0, best = Number(localStorage.getItem('rsc-best') || 0), hits = 0;
  let shake = 0, time = 0;
  let hud = null, mini = null, miniCtx = null;
  const fx = []; // partículas y textos que suben
  let audio = null;

  // ---------- HUD ----------
  function buildHud() {
    hud = document.createElement('div');
    hud.className = 'hud';
    hud.innerHTML = `
      <div class="hscore"><small>PUNTOS</small><b class="pts">0</b><span class="combo"></span><em class="best">Récord ${best.toLocaleString('es-ES')}</em></div>
      <div class="hhint"></div>
      <div class="hspeed"><b>0</b><small>km/h</small><i><u></u></i></div>
      <div class="hkeys">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> moverse</span>
        <span><kbd>⇧</kbd> correr</span><span><kbd>Espacio</kbd> saltar · freno de mano</span>
        <span><kbd>F</kbd> subir / bajar</span><span><kbd>Ratón</kbd> mirar</span><span><kbd>M</kbd> sonido</span><span><kbd>Esc</kbd> salir</span>
      </div>
      <canvas class="hmini" width="220" height="220"></canvas>
      <div class="hflash"></div>`;
    document.body.appendChild(hud);
    mini = hud.querySelector('.hmini');
    miniCtx = mini.getContext('2d');
  }
  const $ = (s) => hud.querySelector(s);

  // ---------- sonido (sintetizado, sin ficheros) ----------
  function initAudio() {
    if (audio) { audio.ctx.resume(); return; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = ctx.createGain();
    master.gain.value = localStorage.getItem('rsc-mute') === '1' ? 0 : 0.5;
    master.connect(ctx.destination);
    const eng = ctx.createOscillator(); eng.type = 'sawtooth';
    const eng2 = ctx.createOscillator(); eng2.type = 'square';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const eg = ctx.createGain(); eg.gain.value = 0;
    eng.connect(lp); eng2.connect(lp); lp.connect(eg); eg.connect(master);
    eng.start(); eng2.start();
    audio = { ctx, master, eng, eng2, lp, eg };
  }
  function blip(freq, to, dur, type = 'square', vol = 0.25) {
    if (!audio) return;
    const { ctx, master } = audio;
    const o = ctx.createOscillator(); o.type = type;
    const g = ctx.createGain();
    o.frequency.setValueAtTime(freq, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(master);
    o.start(); o.stop(ctx.currentTime + dur);
  }
  function noise(dur, vol = 0.3, freq = 900) {
    if (!audio) return;
    const { ctx, master } = audio;
    const buf = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const s = ctx.createBufferSource(); s.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(f); f.connect(g); g.connect(master);
    s.start();
  }

  // ---------- mundo: obstáculos y aceras ----------
  function buildColliders() {
    colliders = [];
    const W2 = city.sw / 2 - 0.6, D2 = city.sd / 2 - 0.6;
    const walls = 50;
    colliders.push({ minX: -W2 - walls, maxX: -W2, minZ: -D2 - walls, maxZ: D2 + walls, edge: true });
    colliders.push({ minX: W2, maxX: W2 + walls, minZ: -D2 - walls, maxZ: D2 + walls, edge: true });
    colliders.push({ minX: -W2, maxX: W2, minZ: -D2 - walls, maxZ: -D2, edge: true });
    colliders.push({ minX: -W2, maxX: W2, minZ: D2, maxZ: D2 + walls, edge: true });
    for (const [, e] of getBuildings()) {
      const h = e.b.W / 2 + 0.35;
      colliders.push({ minX: e.lot.x - h, maxX: e.lot.x + h, minZ: e.lot.z - h, maxZ: e.lot.z + h, building: e });
    }
    for (const h of city.houses) {
      const p = h.group.position;
      colliders.push({ minX: p.x - 2.9, maxX: p.x + 2.9, minZ: p.z - 2.9, maxZ: p.z + 2.9 });
    }
    for (const [, g] of getParks()) {
      if (!g) continue;
      const p = g.position;
      colliders.push({ circle: true, x: p.x, z: p.z, r: 7.4 });
    }
  }

  // empuja un círculo fuera de los obstáculos; devuelve la normal del choque (o null)
  function collide(pos, rad) {
    let hitN = null;
    for (const c of colliders) {
      if (c.circle) {
        const dx = pos.x - c.x, dz = pos.z - c.z;
        const d = Math.hypot(dx, dz), min = c.r + rad;
        if (d < min && d > 1e-4) { pos.x = c.x + (dx / d) * min; pos.z = c.z + (dz / d) * min; hitN = new THREE.Vector3(dx / d, 0, dz / d); }
        continue;
      }
      const cx = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const cz = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - cx, dz = pos.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < rad) {
        if (d > 1e-4) { pos.x = cx + (dx / d) * rad; pos.z = cz + (dz / d) * rad; hitN = new THREE.Vector3(dx / d, 0, dz / d); }
        else {
          // dentro del todo: salir por el lado más cercano
          const opts = [[c.minX - rad - pos.x, 0], [c.maxX + rad - pos.x, 0], [0, c.minZ - rad - pos.z], [0, c.maxZ + rad - pos.z]];
          opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
          pos.x += opts[0][0]; pos.z += opts[0][1];
          hitN = new THREE.Vector3(Math.sign(opts[0][0]), 0, Math.sign(opts[0][1]));
        }
      }
    }
    return hitN;
  }

  // las aceras: líneas a ±SIDE de cada calle; los peatones van de cruce en cruce
  let LX = [], LZ = [];
  function sidewalks() {
    LX = []; LZ = [];
    for (let k = 0; k <= city.n; k++) LX.push(city.roadX(k) - city.SIDE, city.roadX(k) + city.SIDE);
    for (let k = 0; k <= city.m; k++) LZ.push(city.roadZ(k) - city.SIDE, city.roadZ(k) + city.SIDE);
  }
  const nodePos = (ix, iz) => new THREE.Vector3(LX[ix], 0.26, LZ[iz]);

  function spawnPed(ped) {
    const ix = Math.floor(r() * LX.length), iz = Math.floor(r() * LZ.length);
    ped.ix = ix; ped.iz = iz;
    ped.person.root.position.copy(nodePos(ix, iz));
    ped.person.root.rotation.set(0, 0, 0);
    ped.person.root.scale.setScalar(1.25);
    ped.person.root.visible = true;
    ped.state = 'walk';
    ped.target = null;
    nextTarget(ped);
  }
  function nextTarget(ped) {
    const opts = [];
    if (ped.ix > 0) opts.push([ped.ix - 1, ped.iz]);
    if (ped.ix < LX.length - 1) opts.push([ped.ix + 1, ped.iz]);
    if (ped.iz > 0) opts.push([ped.ix, ped.iz - 1]);
    if (ped.iz < LZ.length - 1) opts.push([ped.ix, ped.iz + 1]);
    const [ix, iz] = pick(opts, r);
    ped.ix = ix; ped.iz = iz;
    ped.target = nodePos(ix, iz);
  }

  function makePeds() {
    const count = Math.min(60, 26 + city.n * 4);
    for (let i = 0; i < count; i++) {
      const person = createPerson('peaton-' + i, 'claude', { shirt: pick(SHIRTS, r), logo: false });
      person.setPose('walk');
      person.walkSpeed = 1.3 + r() * 0.6;
      scene.add(person.root);
      const ped = { person, vel: new THREE.Vector3(), spin: new THREE.Vector3(), timer: 0 };
      spawnPed(ped);
      peds.push(ped);
    }
  }

  // ---------- efectos ----------
  const confettiGeo = new THREE.BoxGeometry(0.18, 0.18, 0.05);
  function burst(pos, n = 26) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(confettiGeo, new THREE.MeshBasicMaterial({ color: pick([0xffd166, 0xef476f, 0x06d6a0, 0x118ab2, 0xffffff, 0xf78c6b], r), transparent: true }));
      m.position.copy(pos).add(new THREE.Vector3(0, 1, 0));
      const v = new THREE.Vector3((r() - 0.5) * 12, 5 + r() * 9, (r() - 0.5) * 12);
      scene.add(m);
      fx.push({ mesh: m, v, life: 1.4 + r() * 0.6, max: 2, spin: (r() - 0.5) * 20 });
    }
  }
  function floatText(pos, html, cls = '') {
    const el = document.createElement('div');
    el.className = 'hpop ' + cls;
    el.innerHTML = html;
    const obj = new CSS2DObject(el);
    obj.position.copy(pos).add(new THREE.Vector3(0, 2.6, 0));
    scene.add(obj);
    fx.push({ label: obj, life: 1.3, max: 1.3 });
  }
  function flash(color) {
    const f = $('.hflash');
    f.style.background = color;
    f.classList.remove('on'); void f.offsetWidth; f.classList.add('on');
  }
  function addScore(pts, pos, label) {
    const now = performance.now() / 1000;
    combo = now < comboUntil ? Math.min(8, combo + 1) : 1;
    comboUntil = now + 4;
    const gain = pts * combo;
    score += gain;
    if (score > best) { best = score; localStorage.setItem('rsc-best', String(best)); }
    floatText(pos, `+${gain}${label ? `<small>${label}</small>` : ''}${combo > 1 ? `<i>COMBO x${combo}</i>` : ''}`, combo > 2 ? 'big' : '');
    const b = $('.pts');
    b.textContent = score.toLocaleString('es-ES');
    b.classList.remove('pump'); void b.offsetWidth; b.classList.add('pump');
    $('.best').textContent = `Récord ${best.toLocaleString('es-ES')}`;
  }

  // ---------- entrar y salir ----------
  function start() {
    city = getCity();
    if (!city || active) return;
    active = true;
    onStart?.();
    document.body.classList.add('playing');
    buildHud();
    initAudio();
    buildColliders();
    sidewalks();
    makePeds();
    // apareces en la acera más cercana al centro
    let bx = 0, bz = 0, bd = Infinity;
    for (let i = 0; i < LX.length; i++) for (let j = 0; j < LZ.length; j++) { const d = Math.hypot(LX[i], LZ[j] - 6); if (d < bd) { bd = d; bx = i; bz = j; } }
    const person = createPerson('jugador', 'claude', { shirt: 0x111827, logo: true, cap: 0xff8a3d });
    scene.add(person.root);
    player = { person, pos: nodePos(bx, bz), vel: new THREE.Vector3(), yaw: 0, onGround: true };
    person.root.position.copy(player.pos);
    camYaw = Math.PI; // la cámara empieza detrás, mirando hacia el centro
    camPitch = 0.38;
    camDist = 9;
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
    renderPass.camera = cam;
    if (backdrop) cam.add(backdrop.group);
    score = 0; combo = 1; hits = 0;
    hint('Camina hasta un vehículo y pulsa <kbd>F</kbd>. Atropellar peatones da puntos.');
    setTimeout(() => hint(''), 6000);
  }

  function stop() {
    if (!active) return;
    if (car) leaveCar();
    active = false;
    for (const p of peds) scene.remove(p.person.root);
    peds = [];
    for (const f of fx) { if (f.mesh) scene.remove(f.mesh); if (f.label) { scene.remove(f.label); f.label.element.remove(); } }
    fx.length = 0;
    if (player) scene.remove(player.person.root);
    player = null;
    hud?.remove();
    hud = null;
    renderPass.camera = orthoCamera;
    if (backdrop) orthoCamera.add(backdrop.group);
    audio?.eg.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.05);
    audio?.ctx.suspend();
    document.body.classList.remove('playing');
    onStop?.();
  }

  let hintText = '';
  function hint(html) {
    if (!hud || html === hintText) return;
    hintText = html;
    $('.hhint').innerHTML = html;
    $('.hhint').classList.toggle('on', !!html);
  }

  // ---------- vehículos ----------
  function nearestCar() {
    let best = null, bd = 4.2;
    for (const c of city.cars) {
      const d = Math.hypot(c.mesh.position.x - player.pos.x, c.mesh.position.z - player.pos.z);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function enterCar(c) {
    car = c;
    c.driven = true;
    drive = { heading: c.mesh.rotation.y, vel: new THREE.Vector3(), steer: 0, rpm: 0 };
    player.person.root.visible = false;
    camYaw = drive.heading + Math.PI;
    blip(220, 440, 0.15, 'triangle', 0.2);
    audio?.eg.gain.setTargetAtTime(0.12, audio.ctx.currentTime, 0.2);
    hint('');
  }
  function leaveCar() {
    const c = car;
    const side = new THREE.Vector3(Math.cos(drive.heading), 0, -Math.sin(drive.heading));
    player.pos.copy(c.mesh.position).addScaledVector(side, 2.2);
    player.pos.y = 0.26;
    collide(player.pos, PLAYER_R);
    player.person.root.visible = true;
    player.vel.set(0, 0, 0);
    city.releaseCar(c);
    car = null;
    drive = null;
    audio?.eg.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.15);
    blip(440, 220, 0.15, 'triangle', 0.2);
  }

  // ---------- teclado y ratón ----------
  addEventListener('keydown', (e) => {
    if (!active) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    keys.add(e.code);
    if (e.code === 'KeyF') { if (car) leaveCar(); else { const c = nearestCar(); if (c) enterCar(c); } }
    if (e.code === 'KeyM' && audio) {
      const muted = audio.master.gain.value > 0;
      audio.master.gain.value = muted ? 0 : 0.5;
      localStorage.setItem('rsc-mute', muted ? '1' : '0');
    }
    if (e.code === 'Enter' && !car && doorNear) { const id = doorNear.b.project.id; stop(); onEnterBuilding?.(id); }
    if (e.code === 'Space' && !car && player.onGround) { player.vel.y = JUMP; player.onGround = false; blip(300, 600, 0.12, 'sine', 0.12); }
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  let drag = null;
  labels.addEventListener('pointerdown', (e) => { if (active) drag = [e.clientX, e.clientY]; });
  addEventListener('pointerup', () => { drag = null; });
  addEventListener('pointermove', (e) => {
    if (!active || !drag) return;
    camYaw -= (e.clientX - drag[0]) * 0.006;
    camPitch = Math.max(0.08, Math.min(1.25, camPitch + (e.clientY - drag[1]) * 0.004));
    drag = [e.clientX, e.clientY];
    lastDrag = time;
  });
  labels.addEventListener('wheel', (e) => { if (active) { camDist = Math.max(4, Math.min(28, camDist * (e.deltaY > 0 ? 1.1 : 0.9))); e.preventDefault(); } }, { passive: false });

  const k = (...codes) => codes.some((c) => keys.has(c));

  // ---------- bucle ----------
  let doorNear = null;
  function update(dt, t) {
    if (!active) return;
    time += dt;
    const fwdIn = (k('KeyW', 'ArrowUp') ? 1 : 0) - (k('KeyS', 'ArrowDown') ? 1 : 0);
    const sideIn = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0);
    let focus;

    if (car) {
      // --- conducir: arcade con derrape ---
      const d = drive;
      const fwd = new THREE.Vector3(Math.sin(d.heading), 0, Math.cos(d.heading));
      let vLong = d.vel.dot(fwd);
      const vLat = d.vel.clone().addScaledVector(fwd, -vLong);
      const hand = k('Space');
      const MAX = (T.vehicleSpeed ?? 9) * 4.2, REV = 12;
      if (fwdIn > 0) vLong += (vLong < 0 ? 40 : 22 * (1 - Math.max(0, vLong) / MAX)) * dt;
      else if (fwdIn < 0) vLong -= (vLong > 0 ? 40 : 14 * (1 + vLong / REV)) * dt;
      else vLong *= Math.exp(-0.9 * dt);
      if (hand) vLong *= Math.exp(-1.6 * dt);
      const grip = hand ? 1.4 : 9;
      vLat.multiplyScalar(Math.exp(-grip * dt));
      d.steer += ((-sideIn) - d.steer) * Math.min(1, dt * 8);
      const speedK = Math.min(1, Math.abs(vLong) / 8);
      d.heading += d.steer * speedK * (hand ? 3.2 : 2.3) * dt * Math.sign(vLong || 1);
      const nf = new THREE.Vector3(Math.sin(d.heading), 0, Math.cos(d.heading));
      d.vel.copy(nf).multiplyScalar(vLong).add(vLat);
      const p = car.mesh.position;
      p.addScaledVector(d.vel, dt);
      const n = collide(p, 1.5);
      if (n) {
        const into = d.vel.dot(n);
        if (into < 0) {
          d.vel.addScaledVector(n, -into * 1.5);
          d.vel.multiplyScalar(0.7);
          if (-into > 6) { shake = Math.min(1, -into / 25); noise(0.25, Math.min(0.5, -into / 40), 500); }
        }
      }
      const speed = d.vel.length();
      car.mesh.userData.tick?.(speed * dt);
      p.y = (T.vehicleY ?? 0.3) + (T.hover ? Math.sin(t * 3) * 0.1 : 0);
      car.mesh.rotation.set(0, d.heading, 0);
      if (T.hover) car.mesh.rotation.z = -d.steer * speedK * 0.35;
      else car.mesh.rotation.z = -d.steer * speedK * 0.06;
      car.mesh.rotation.x = -(fwdIn * 0.02);
      // atropellos
      for (const ped of peds) {
        if (ped.state !== 'walk') continue;
        const pp = ped.person.root.position;
        if (Math.hypot(pp.x - p.x, pp.z - p.z) < 2.0 && speed > 3.5) {
          ped.state = 'fly';
          ped.timer = 0;
          ped.vel.copy(d.vel).multiplyScalar(0.9).add(new THREE.Vector3((r() - 0.5) * 4, 8 + speed * 0.35, (r() - 0.5) * 4));
          ped.spin.set((r() - 0.5) * 14, (r() - 0.5) * 10, (r() - 0.5) * 14);
          ped.person.setPose('stand');
          hits++;
          burst(pp);
          addScore(100 + Math.round(speed * 4), pp, speed > 25 ? '¡A TODO GAS!' : '');
          blip(700 + r() * 300, 120, 0.35, 'square', 0.22);
          noise(0.12, 0.25, 2200);
          shake = Math.max(shake, 0.35);
          flash('rgba(255, 210, 80, .22)');
        }
      }
      // golpes a otros vehículos
      for (const c of city.cars) {
        if (c === car) continue;
        const cp = c.mesh.position;
        const dx = cp.x - p.x, dz = cp.z - p.z, dd = Math.hypot(dx, dz);
        if (dd < 2.6 && dd > 0.01) {
          const nx = dx / dd, nz = dz / dd;
          const push = 2.6 - dd;
          cp.x += nx * push; cp.z += nz * push;
          c.stunned = 1.4;
          c.mesh.rotation.y += (r() - 0.5) * 1.2;
          const rel = d.vel.x * nx + d.vel.z * nz;
          if (rel > 0) d.vel.addScaledVector(new THREE.Vector3(nx, 0, nz), -rel * 0.8);
          if (rel > 6 && !(c._hitAt > time - 1)) {
            c._hitAt = time;
            addScore(50, cp, '¡CHAPA!');
            noise(0.3, 0.4, 400);
            shake = Math.max(shake, 0.5);
          }
        }
      }
      // sonido del motor
      if (audio) {
        const f = 45 + speed * 3.2 + (fwdIn ? 12 : 0);
        audio.eng.frequency.setTargetAtTime(f, audio.ctx.currentTime, 0.05);
        audio.eng2.frequency.setTargetAtTime(f * 0.5, audio.ctx.currentTime, 0.05);
        audio.lp.frequency.setTargetAtTime(300 + speed * 40, audio.ctx.currentTime, 0.05);
      }
      // HUD de velocidad
      const kmh = Math.round(speed * 3.6);
      $('.hspeed').classList.add('on');
      $('.hspeed b').textContent = kmh;
      $('.hspeed u').style.width = Math.min(100, (speed / MAX) * 100) + '%';
      // la cámara se pone detrás del coche si no la estás moviendo
      if (time - lastDrag > 1.2) {
        let dy = (d.heading + Math.PI) - camYaw;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        camYaw += dy * Math.min(1, dt * 3);
      }
      focus = p.clone().add(new THREE.Vector3(0, 1.4, 0));
      cam.fov += ((58 + Math.min(22, speed * 0.6)) - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
      hint(speed < 1 ? '<kbd>F</kbd> bajar del vehículo · <kbd>Espacio</kbd> freno de mano para derrapar' : '');
    } else {
      // --- caminar (relativo a la cámara) ---
      $('.hspeed')?.classList.remove('on');
      const run = k('ShiftLeft', 'ShiftRight');
      const sp = run ? RUN : WALK;
      const fw = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
      const rt = new THREE.Vector3(-fw.z, 0, fw.x);
      const want = fw.multiplyScalar(fwdIn).addScaledVector(rt, sideIn);
      if (want.lengthSq() > 0) want.normalize().multiplyScalar(sp);
      player.vel.x += (want.x - player.vel.x) * Math.min(1, dt * 12);
      player.vel.z += (want.z - player.vel.z) * Math.min(1, dt * 12);
      player.vel.y -= G * dt;
      player.pos.addScaledVector(player.vel, dt);
      if (player.pos.y <= 0.26) { player.pos.y = 0.26; player.vel.y = 0; player.onGround = true; }
      collide(player.pos, PLAYER_R);
      const pr = player.person.root;
      pr.position.copy(player.pos);
      const moving = Math.hypot(player.vel.x, player.vel.z) > 0.3;
      if (moving) {
        const yaw = Math.atan2(player.vel.x, player.vel.z);
        let dy = yaw - pr.rotation.y;
        dy = Math.atan2(Math.sin(dy), Math.cos(dy));
        pr.rotation.y += dy * Math.min(1, dt * 12);
      }
      player.person.setPose(moving && player.onGround ? 'walk' : 'stand');
      player.person.phase += moving && run ? dt * 0.6 : 0; // corre más rápido
      player.person.update(dt, t);
      focus = player.pos.clone().add(new THREE.Vector3(0, 1.7, 0));
      cam.fov += (58 - cam.fov) * Math.min(1, dt * 3);
      cam.updateProjectionMatrix();
      // pistas: coche cerca o puerta de una torre
      const c = nearestCar();
      doorNear = null;
      for (const [, e] of getBuildings()) {
        const door = new THREE.Vector3(e.lot.x, 0, e.lot.z + e.b.W / 2 + 0.9);
        if (Math.hypot(door.x - player.pos.x, door.z - player.pos.z) < 2.6) doorNear = e;
      }
      if (c) hint('Pulsa <kbd>F</kbd> para subirte');
      else if (doorNear) hint(`Pulsa <kbd>Enter</kbd> para entrar en <b>${doorNear.b.project.name}</b>`);
      else if (hintText.includes('kbd>F</kbd> para subirte') || hintText.includes('Enter')) hint('');
    }

    // peatones
    for (const ped of peds) {
      const pr = ped.person.root;
      if (ped.state === 'walk') {
        const d = ped.target.clone().sub(pr.position);
        d.y = 0;
        const len = d.length();
        const step = ped.person.walkSpeed * dt;
        if (len <= step) { pr.position.x = ped.target.x; pr.position.z = ped.target.z; nextTarget(ped); }
        else {
          pr.position.addScaledVector(d.normalize(), step);
          const yaw = Math.atan2(d.x, d.z);
          let dy = yaw - pr.rotation.y;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          pr.rotation.y += dy * Math.min(1, dt * 8);
        }
        // si viene un coche a toda velocidad, a veces se apartan corriendo
        if (car && drive && drive.vel.length() > 12) {
          const cp = car.mesh.position;
          const dd = Math.hypot(cp.x - pr.position.x, cp.z - pr.position.z);
          if (dd < 7 && !ped.scared) { ped.scared = true; ped.person.walkSpeed *= 2.4; setTimeout(() => { ped.scared = false; ped.person.walkSpeed /= 2.4; }, 1500); }
        }
        ped.person.update(dt, t);
      } else if (ped.state === 'fly') {
        ped.timer += dt;
        ped.vel.y -= G * dt;
        pr.position.addScaledVector(ped.vel, dt);
        pr.rotation.x += ped.spin.x * dt; pr.rotation.y += ped.spin.y * dt; pr.rotation.z += ped.spin.z * dt;
        if (pr.position.y < 0.26) {
          pr.position.y = 0.26;
          ped.vel.y = Math.abs(ped.vel.y) * 0.35; ped.vel.x *= 0.6; ped.vel.z *= 0.6;
          ped.spin.multiplyScalar(0.5);
        }
        if (ped.timer > 2.2) { ped.state = 'poof'; ped.timer = 0; burst(pr.position, 10); }
      } else if (ped.state === 'poof') {
        ped.timer += dt;
        pr.scale.setScalar(Math.max(0.01, 1.25 * (1 - ped.timer / 0.3)));
        if (ped.timer > 0.3) { pr.visible = false; ped.state = 'wait'; ped.timer = 0; }
      } else if (ped.state === 'wait') {
        ped.timer += dt;
        if (ped.timer > 4) spawnPed(ped);
      }
    }

    // efectos
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.life -= dt;
      if (f.mesh) {
        f.v.y -= G * 0.8 * dt;
        f.mesh.position.addScaledVector(f.v, dt);
        f.mesh.rotation.x += f.spin * dt; f.mesh.rotation.y += f.spin * dt;
        if (f.mesh.position.y < 0.3) { f.mesh.position.y = 0.3; f.v.multiplyScalar(0.3); }
        f.mesh.material.opacity = Math.min(1, f.life * 2);
      }
      if (f.label) {
        f.label.position.y += dt * 2.2;
        f.label.element.style.opacity = Math.min(1, f.life * 2.5);
      }
      if (f.life <= 0) {
        if (f.mesh) { scene.remove(f.mesh); f.mesh.material.dispose(); }
        if (f.label) { scene.remove(f.label); f.label.element.remove(); }
        fx.splice(i, 1);
      }
    }

    // combo que se acaba
    const now = performance.now() / 1000;
    const left = Math.max(0, comboUntil - now);
    $('.combo').innerHTML = combo > 1 && left > 0 ? `COMBO x${combo}<i style="width:${(left / 4) * 100}%"></i>` : '';

    // cámara en tercera persona
    const dist = car ? camDist * 1.35 : camDist;
    const off = new THREE.Vector3(Math.sin(camYaw) * Math.cos(camPitch), Math.sin(camPitch), Math.cos(camYaw) * Math.cos(camPitch)).multiplyScalar(dist);
    const want = focus.clone().add(off);
    // que la cámara no se meta dentro de las torres: si choca, se acerca
    const probe = want.clone();
    for (const c of colliders) {
      if (c.circle || c.edge || !c.building) continue;
      const top = c.building.b.height;
      if (probe.y < top && probe.x > c.minX && probe.x < c.maxX && probe.z > c.minZ && probe.z < c.maxZ) probe.y = top + 1;
    }
    cam.position.lerp(probe, Math.min(1, dt * 10));
    if (shake > 0) {
      cam.position.add(new THREE.Vector3((r() - 0.5) * shake, (r() - 0.5) * shake, (r() - 0.5) * shake));
      shake = Math.max(0, shake - dt * 2.5);
    }
    cam.lookAt(focus);
    if (backdrop) backdrop.update(dt, 1, 4500 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));

    drawMinimap();
  }

  // ---------- minimapa ----------
  function drawMinimap() {
    const g = miniCtx, S = 220;
    const span = Math.max(city.sw, city.sd) + 10;
    const sc = S / span;
    const tx = (x) => S / 2 + x * sc, tz = (z) => S / 2 + z * sc;
    g.clearRect(0, 0, S, S);
    g.save();
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = 'rgba(8, 12, 26, .85)';
    g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(120, 140, 180, .25)';
    g.fillRect(tx(-city.sw / 2), tz(-city.sd / 2), city.sw * sc, city.sd * sc);
    g.fillStyle = 'rgba(200, 215, 240, .35)';
    for (let a = 0; a <= city.n; a++) g.fillRect(tx(city.roadX(a)) - 2, tz(-city.D / 2 - 3), 4, (city.D + 6) * sc);
    for (let b = 0; b <= city.m; b++) g.fillRect(tx(-city.W / 2 - 3), tz(city.roadZ(b)) - 2, (city.W + 6) * sc, 4);
    for (const [, e] of getBuildings()) {
      const h = e.b.W / 2;
      g.fillStyle = 'rgba(56, 225, 255, .75)';
      g.fillRect(tx(e.lot.x - h), tz(e.lot.z - h), e.b.W * sc, e.b.W * sc);
    }
    g.fillStyle = '#9aa4c0';
    for (const c of city.cars) if (c !== car) g.fillRect(tx(c.mesh.position.x) - 1.5, tz(c.mesh.position.z) - 1.5, 3, 3);
    g.fillStyle = '#ffd166';
    for (const p of peds) if (p.state === 'walk') { g.beginPath(); g.arc(tx(p.person.root.position.x), tz(p.person.root.position.z), 1.8, 0, Math.PI * 2); g.fill(); }
    // tú
    const me = car ? car.mesh.position : player.pos;
    const hd = car ? drive.heading : player.person.root.rotation.y;
    g.translate(tx(me.x), tz(me.z));
    g.rotate(-hd + Math.PI);
    g.fillStyle = '#ff8a3d';
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(0, 2.5); g.lineTo(-5, 5); g.closePath(); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(56, 225, 255, .4)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.stroke();
  }

  return {
    camera: cam,
    get active() { return active; },
    toggle() { if (active) stop(); else start(); },
    start, stop, update,
    // para pruebas: subirse al vehículo más cercano a un punto
    debugDrive() { if (!active || car) return false; const c = city.cars[0]; player.pos.copy(c.mesh.position); enterCar(c); return true; },
    get score() { return score; },
    resize() { cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); },
  };
}
