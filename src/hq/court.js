// The court: floor, hoops, scoreboard and the game. The agents who are not working play:
// one alone shoots hoops; from two up they split into two teams, dribble, pass, shoot,
// miss and go for the rebound. The scoreboard really counts.
import * as THREE from 'three';
import { SPACE, mat, neon } from '../kit.js';
import { Baker } from '../themes/urban/parts.js';
import { say } from '../i18n.js';

const Y = 0.26 + 0.05; // floor of the court
const RIM_Y = 3.95; // rim (at the scale of the people)
const BALL_R = 0.21;
const G = 15;
export const MAX_PLAYERS = 6;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createCourt({ S, W, L, r }) {
  const group = new THREE.Group();
  const hw = W / 2, hl = L / 2;
  const b = new Baker(), ln = new Baker();
  const colliders = []; // [x, z, half width, half depth, height]
  const line = (w, d, x, z) => ln.box(w, 0.012, d, S.line, x, Y + 0.006, z);
  b.box(W, 0.05, L, S.courtB, 0, Y - 0.025, 0);
  b.box(W - 2.4, 0.052, L - 2.6, S.court, 0, Y - 0.024, 0);
  const pw = hw - 1.2, pl = hl - 1.3; // sidelines and baselines
  for (const s of [-1, 1]) { line(0.1, pl * 2, s * pw, 0); line(pw * 2 + 0.1, 0.1, 0, s * pl); }
  line(pw * 2, 0.1, 0, 0);
  const arc = (cx, cz, R, a0, a1, n) => {
    for (let i = 0; i < n; i++) { const a = a0 + ((i + 0.5) / n) * (a1 - a0); ln.box((Math.abs(a1 - a0) * R) / n + 0.03, 0.012, 0.1, S.line, cx + Math.cos(a) * R, Y + 0.006, cz + Math.sin(a) * R, 0, -a + Math.PI / 2); }
  };
  arc(0, 0, 1.8, 0, Math.PI * 2, 32);
  const hoops = [];
  const nets = [];
  for (const s of [-1, 1]) {
    const hz = s * (pl - 1.25);
    b.box(4.4, 0.054, 5.4, S.courtB, 0, Y - 0.023, s * (pl - 2.7)); // the key
    for (const k of [-1, 1]) line(0.1, 5.4, k * 2.2, s * (pl - 2.7));
    line(4.5, 0.1, 0, s * (pl - 5.4));
    arc(0, s * (pl - 5.4), 1.8, s > 0 ? Math.PI : 0, s > 0 ? Math.PI * 2 : Math.PI, 16);
    arc(0, hz, 5.7, s > 0 ? Math.PI + 0.12 : 0.12, s > 0 ? Math.PI * 2 - 0.12 : Math.PI - 0.12, 34); // three-point line
    // hoop: post, arm, backboard, rim and net
    b.box(0.3, 3.9, 0.3, S.trim, 0, Y + 1.95, s * (pl + 0.75)); b.box(0.9, 0.9, 0.7, S.soft[0], 0, Y + 0.75, s * (pl + 0.75));
    b.box(0.16, 0.16, 1.5, S.trim, 0, Y + 3.8, s * (pl + 0.1));
    b.box(2.3, 1.5, 0.08, 0xffffff, 0, Y + RIM_Y + 0.35, s * (pl - 0.68));
    b.box(2.42, 0.08, 0.1, 0xd1495b, 0, Y + RIM_Y + 1.12, s * (pl - 0.68)); b.box(2.42, 0.08, 0.1, 0xd1495b, 0, Y + RIM_Y - 0.42, s * (pl - 0.68));
    for (const k of [-1, 1]) { b.box(0.08, 1.6, 0.1, 0xd1495b, k * 1.17, Y + RIM_Y + 0.35, s * (pl - 0.68)); b.box(0.05, 0.6, 0.1, 0xd1495b, k * 0.38, Y + RIM_Y + 0.3, s * (pl - 0.69)); }
    b.box(0.8, 0.05, 0.1, 0xd1495b, 0, Y + RIM_Y + 0.6, s * (pl - 0.69));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 6, 20), S.glow ? neon(SPACE.orange, 2.4) : mat(0xff6a2b));
    rim.rotation.x = Math.PI / 2; rim.position.set(0, Y + RIM_Y, hz);
    const net = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.22, 0.55, 10, 3, true), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.6 }));
    net.position.set(0, Y + RIM_Y - 0.28, hz);
    group.add(rim, net);
    hoops.push({ x: 0, z: hz }); nets.push({ net, kick: 0 });
    colliders.push([0, s * (pl + 0.75), 0.45, 0.4, 4]);
  }
  // low fence with an entrance gap on the building side, bench and floodlights
  const fence = (x, z, w, d) => { b.box(w, 0.06, d, S.trim, x, Y + 1.05, z); b.box(w, 0.05, d, S.trim, x, Y + 0.45, z); const n = Math.max(1, Math.round(Math.max(w, d) / 1.6)); for (let i = 0; i <= n; i++) b.box(0.07, 1.1, 0.07, S.trim, x + (w > d ? -w / 2 + (w / n) * i : 0), Y + 0.55, z + (d > w ? -d / 2 + (d / n) * i : 0)); colliders.push([x, z, w / 2, d / 2, 1.1]); };
  fence(0, -hl, W, 0.06); fence(0, hl, W, 0.06); fence(hw, 0, 0.06, L);
  fence(-hw, -(hl + 1.4) / 2, 0.06, hl - 1.4); fence(-hw, (hl + 1.4) / 2, 0.06, hl - 1.4);
  b.box(0.45, 0.08, 4.2, S.wood, hw - 0.55, Y + 0.45, 6); b.box(0.45, 0.08, 4.2, S.wood, hw - 0.55, Y + 0.45, -6);
  for (const z of [4.3, 7.7, -4.3, -7.7]) b.box(0.4, 0.42, 0.1, S.trim, hw - 0.55, Y + 0.21, z);
  const lamps = new Baker();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.cyl(0.09, 0.13, 7.4, 8, S.trim, sx * (hw + 0.5), 3.9, sz * (hl - 3)); b.box(0.35, 0.3, 1.5, S.trim, sx * (hw + 0.3), 7.6, sz * (hl - 3), 0, 0, sx * 0.4); lamps.box(0.3, 0.05, 1.35, S.lamp, sx * (hw + 0.2), 7.44, sz * (hl - 3), 0, 0, sx * 0.4); }

  // scoreboard
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 256;
  const cx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const bm = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  // behind the far hoop, facing the court
  const sb = new THREE.Group();
  const sbk = new Baker();
  sbk.box(4.7, 1.7, 0.2, S.trim, 0, 0, 0); for (const k of [-1, 1]) sbk.box(0.14, 3.6, 0.14, S.trim, k * 1.6, -2.5, 0);
  sb.add(sbk.mesh());
  for (const k of [0, Math.PI]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 1.5), bm); m.position.z = k ? -0.11 : 0.11; m.rotation.y = k; sb.add(m); }
  sb.position.set(-hw + 3.2, 4.6, -hl - 0.9);
  group.add(sb);
  const score = [0, 0];
  let names = [say('Free'), ''];
  function drawBoard() {
    cx.fillStyle = '#0d1220'; cx.fillRect(0, 0, 768, 256);
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    const solo = players.length < 2;
    const cell = (x, w, n, v, col) => {
      cx.fillStyle = col; cx.fillRect(x + 16, 24, w - 32, 8);
      let s = 44; do { cx.font = `700 ${s}px Inter, system-ui, sans-serif`; s -= 3; } while (cx.measureText(n).width > w - 40 && s > 18);
      cx.fillText(n, x + w / 2, 72);
      cx.fillStyle = '#ffd76a'; cx.font = '800 130px "SF Mono", Menlo, monospace'; cx.fillText(String(v), x + w / 2, 176);
    };
    if (!players.length) { cx.fillStyle = '#8f9bbd'; cx.font = '700 60px Inter, system-ui, sans-serif'; cx.fillText(say('COURT FREE'), 384, 128); }
    else if (solo) cell(0, 768, `${names[0]} · ${say('baskets')}`, score[0], '#ff8a3d');
    else { cell(0, 384, names[0], score[0], '#ff8a3d'); cell(384, 384, names[1], score[1], '#38bdf8'); }
    tex.needsUpdate = true;
  }

  group.add(b.mesh());
  group.add(ln.mesh(S.glow ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color(1.2, 1.2, 1.2) }) : undefined, false));
  group.add(lamps.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) }), false));

  // ---------- ball ----------
  const ball = new THREE.Group();
  const skin = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), mat(0xe8702a, { flatShading: false, roughness: 0.7 }));
  skin.castShadow = true;
  ball.add(skin);
  for (const [rx, ry] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(BALL_R, 0.009, 4, 24), mat(0x2b1a10)); t.rotation.set(rx, ry, 0); ball.add(t); }
  group.add(ball);
  const bp = ball.position, bv = new THREE.Vector3();
  bp.set(0, Y + BALL_R, 0);
  let state = 'loose', holder = null, air = null, dribble = 0;

  // ---------- game ----------
  // player: { id, name, person, team, pos (local), jump, think, spot }
  const players = [];
  let O = { x: 0, z: 0 };
  function teams(reset) {
    players.forEach((p, i) => { p.team = players.length < 2 ? 0 : i % 2; });
    const list = (t) => players.filter((p) => p.team === t).map((p) => p.name);
    names = [list(0).join(' · '), list(1).join(' · ')];
    if (reset) { score[0] = score[1] = 0; }
    drawBoard();
  }
  function join(id, name, person) {
    if (players.some((p) => p.id === id)) return;
    const root = person.root.position;
    players.push({ id, name, person, team: 0, x: root.x - O.x, z: root.z - O.z, jump: 0, jv: 0, think: 1, spot: r() * 6, yaw: person.root.rotation.y });
    teams(players.length <= 2);
  }
  function leave(id) {
    const i = players.findIndex((p) => p.id === id);
    if (i < 0) return;
    const [p] = players.splice(i, 1);
    p.person.setAir(false);
    p.person.root.position.y = 0.26;
    if (holder === p) { holder = null; state = 'loose'; bv.set((r() - 0.5) * 2, 2, (r() - 0.5) * 2); }
    if (air?.to === p) { air = null; state = 'loose'; bv.set(0, 0, 0); }
    teams(players.length < 2);
  }
  const target = (p) => (players.length < 2 ? hoops[p.side ?? 1] : hoops[p.team ? 0 : 1]); // which rim it attacks
  const dist = (a, x, z) => Math.hypot(a.x - x, a.z - z);
  function give(p) { holder = p; state = 'held'; air = null; p.think = 0.8 + r() * 1.6; if (players.length < 2 && r() < 0.35) p.side = p.side === 0 ? 1 : 0; }
  function throwTo(x, y, z, dur, extra) {
    air = { t: 0, dur, x0: bp.x, y0: bp.y, z0: bp.z, x1: x, y1: y, z1: z, h: extra.h ?? 1, ...extra };
    state = 'air'; holder = null;
  }
  function shoot(p) {
    const h = target(p), d = dist(p, h.x, h.z);
    p.jv = 4.2; p.person.setAir(true);
    bp.y = Y + 2.7;
    const good = r() < Math.max(0.28, 0.82 - d * 0.055);
    const off = good ? 0 : 0.34 + r() * 0.12, a = r() * 6.28;
    throwTo(h.x + Math.cos(a) * off, Y + RIM_Y + 0.12, h.z + Math.sin(a) * off, 0.55 + d * 0.06, { h: 1.5 + d * 0.16, kind: 'shot', good, by: p, pts: d > 5.7 ? 3 : 2, hoop: hoops.indexOf(h) });
  }
  function pass(p) {
    const mates = players.filter((q) => q !== p && q.team === p.team);
    if (!mates.length) return false;
    const q = mates[Math.floor(r() * mates.length)];
    bp.y = Y + 1.5;
    throwTo(q.x, Y + 1.4, q.z, 0.25 + dist(p, q.x, q.z) * 0.055, { h: 0.5, kind: 'pass', to: q });
    return true;
  }
  function move(p, tx, tz, sp, dt, look) {
    tx = Math.max(-hw + 0.7, Math.min(hw - 0.7, tx)); tz = Math.max(-pl, Math.min(pl, tz));
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    const v = d < 0.12 ? 0 : Math.min(sp, d * 3.5);
    if (v) { p.x += (dx / d) * v * dt; p.z += (dz / d) * v * dt; }
    const face = v > 0.8 ? Math.atan2(dx, dz) : look ? Math.atan2(look.x - p.x, look.z - p.z) : p.yaw;
    p.yaw += wrap(face - p.yaw) * Math.min(1, dt * 9);
    p.pose = v > 2.3 ? 'run' : v > 0.25 ? 'walk' : 'stand';
  }

  let time = 0;
  function update(dt) {
    time += dt;
    for (const n of nets) { n.kick = Math.max(0, n.kick - dt * 2.5); n.net.scale.set(1 - n.kick * 0.25, 1 + n.kick * 0.5, 1 - n.kick * 0.25); }
    // --- ball ---
    if (state === 'air') {
      air.t += dt;
      const e = Math.min(1, air.t / air.dur);
      if (air.to) { air.x1 = air.to.x; air.z1 = air.to.z; }
      bp.set(air.x0 + (air.x1 - air.x0) * e, air.y0 + (air.y1 - air.y0) * e + Math.sin(e * Math.PI) * air.h, air.z0 + (air.z1 - air.z0) * e);
      if (e >= 1) {
        const a = air;
        if (a.kind === 'pass') give(a.to);
        else if (a.good) {
          const team = players.includes(a.by) ? a.by.team : 0;
          score[team] += players.length < 2 ? 1 : a.pts;
          if (Math.max(...score) >= 100) score[0] = score[1] = 0;
          nets[a.hoop].kick = 1;
          if (players.includes(a.by) && r() < 0.6) a.by.person.playOnce?.('dance', { upper: true });
          drawBoard();
          state = 'loose'; air = null; bv.set(0, -2, 0); bp.x = hoops[a.hoop].x; bp.z = hoops[a.hoop].z;
          loose.next = 1 - team; // the other team restarts
        } else {
          const s = Math.sign(hoops[a.hoop].z);
          state = 'loose'; air = null; bv.set((r() - 0.5) * 6, 3 + r() * 2.5, -s * (1.5 + r() * 4)); loose.next = null;
        }
      }
    } else if (state === 'loose') {
      bv.y -= G * dt;
      bp.addScaledVector(bv, dt);
      if (bp.y < Y + BALL_R) { bp.y = Y + BALL_R; bv.y = Math.abs(bv.y) > 1 ? Math.abs(bv.y) * 0.62 : 0; bv.x *= 0.82; bv.z *= 0.82; }
      if (Math.abs(bp.x) > hw - 0.4) { bp.x = Math.sign(bp.x) * (hw - 0.4); bv.x *= -0.6; }
      if (Math.abs(bp.z) > hl - 0.5) { bp.z = Math.sign(bp.z) * (hl - 0.5); bv.z *= -0.6; }
      ball.rotation.x += bv.z * dt * 3; ball.rotation.z -= bv.x * dt * 3;
    }
    if (!players.length) return;

    // --- who does what ---
    let chaser = null;
    if (state === 'loose') {
      let bd = Infinity;
      for (const p of players) { const d = dist(p, bp.x, bp.z) + (loose.next != null && players.length > 1 && p.team !== loose.next ? 30 : 0); if (d < bd) { bd = d; chaser = p; } }
      if (dist(chaser, bp.x, bp.z) < 0.7 && bp.y < Y + 2.1) { give(chaser); loose.next = null; }
    }
    const attack = holder ? holder.team : air?.by?.team ?? air?.to?.team ?? -1;
    for (const p of players) {
      if (p === holder) {
        const h = target(p);
        p.think -= dt;
        // looks for a shooting spot: circles around the rim it attacks
        const R = 2.6 + (Math.sin(p.spot * 3.1) * 0.5 + 0.5) * 3.6, a = (h.z > 0 ? -Math.PI / 2 : Math.PI / 2) + Math.sin(p.spot) * 1.05;
        const tx = h.x + Math.cos(a) * R, tz = h.z + Math.sin(a) * R;
        move(p, tx, tz, 4.3, dt, h);
        const there = dist(p, tx, tz) < 0.5;
        if (p.think <= 0) {
          if (players.length > 2 && r() < 0.4 && pass(p)) { p.spot += 1.7; continue; }
          if (there) { shoot(p); p.spot += 1 + r() * 2; continue; }
          p.think = 0.4;
        }
      } else if (p === chaser) move(p, bp.x + bv.x * 0.25, bp.z + bv.z * 0.25, 4.8, dt, bp);
      else if (attack >= 0 && p.team !== attack) {
        // defence: between its opponent and the rim it protects
        const foes = players.filter((q) => q.team === attack), mates = players.filter((q) => q.team === p.team);
        const m = foes[mates.indexOf(p) % Math.max(1, foes.length)], h = hoops[attack ? 0 : 1];
        if (m) move(p, m.x + (h.x - m.x) * 0.3 + 0.4, m.z + (h.z - m.z) * 0.3, 4.0, dt, m);
      } else {
        // attack without the ball: it opens up to one side
        const h = target(p), i = players.indexOf(p), a = (h.z > 0 ? -Math.PI / 2 : Math.PI / 2) + (i % 4 < 2 ? -1 : 1) * (0.75 + Math.sin(time * 0.35 + i) * 0.35);
        move(p, h.x + Math.cos(a) * 5.2, h.z + Math.sin(a) * 5.2, 3.6, dt, bp);
      }
    }
    // so they do not walk through each other
    for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
      const p = players[i], q = players[j], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 0.01;
      if (d < 0.85) { const k = (0.85 - d) / 2 / d; p.x -= dx * k; p.z -= dz * k; q.x += dx * k; q.z += dz * k; }
    }
    for (const p of players) {
      if (p.jv || p.jump) { p.jv -= G * dt; p.jump = Math.max(0, p.jump + p.jv * dt); if (!p.jump && p.jv < 0) { p.jv = 0; p.person.setAir(false); } }
      p.person.root.position.set(O.x + p.x, Y + p.jump, O.z + p.z);
      p.person.root.rotation.y = p.yaw;
      p.person.setPose(p.jump > 0 ? 'stand' : p.pose || 'stand');
    }
    if (state === 'held' && holder) {
      // bounce next to the right hand
      dribble += dt * (holder.pose === 'run' ? 7.6 : 6);
      const sn = Math.sin(holder.yaw), cs = Math.cos(holder.yaw);
      const bx = holder.x + sn * 0.5 - cs * 0.34, bz = holder.z + cs * 0.5 + sn * 0.34;
      bp.set(bx, Y + BALL_R + Math.abs(Math.cos(dribble)) * 0.95, bz);
      ball.rotation.x += dt * 6;
    }
  }
  const loose = { next: null };
  drawBoard();

  return {
    group, colliders, update, join, leave, score,
    setOrigin(x, z) { O = { x, z }; },
    get count() { return players.length; },
    get full() { return players.length >= MAX_PLAYERS; },
    get text() { return players.length > 1 ? `${score[0]} – ${score[1]}` : players.length ? say('{n} baskets', { n: score[0] }) : say('free'); },
  };
}
