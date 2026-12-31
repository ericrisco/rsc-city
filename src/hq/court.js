// The court: floor, hoops, scoreboard and the people who play. The agents who are not working play:
// one alone shoots hoops; from two up they split into two teams, dribble, pass, shoot,
// miss and go for the rebound. The scoreboard really counts. The rules live in game.js.
import * as THREE from 'three';
import { SPACE, mat, neon } from '../kit.js';
import { Baker } from '../themes/urban/parts.js';
import { say } from '../i18n.js';
import { ranking, CROWNS } from './ranking.js';
import { createArena } from './arena.js';
import { createFlames } from './flames.js';
import { createGame, RIM_Y, BALL_R, MAX_PLAYERS } from './game.js';

const Y = 0.26 + 0.05; // floor of the court
const SHIRTS = [0xf2691d, 0x1597e5]; // of the two teams of a match: them, you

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
    const pane = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.5, 0.08), mat(0xffffff)); pane.position.set(0, Y + RIM_Y + 0.35, s * (pl - 0.68)); pane.castShadow = true; group.add(pane);
    b.box(2.42, 0.08, 0.1, 0xd1495b, 0, Y + RIM_Y + 1.12, s * (pl - 0.68)); b.box(2.42, 0.08, 0.1, 0xd1495b, 0, Y + RIM_Y - 0.42, s * (pl - 0.68));
    for (const k of [-1, 1]) b.box(0.08, 1.6, 0.1, 0xd1495b, k * 1.17, Y + RIM_Y + 0.35, s * (pl - 0.68));
    const mark = (w, h, x, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.1), mat(0xd1495b)); m.position.set(x, y, 0); pane.add(m); }; // painted on the glass: it breaks with it
    for (const k of [-1, 1]) mark(0.05, 0.6, k * 0.38, -0.05);
    mark(0.8, 0.05, 0, 0.25);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 6, 20), S.glow ? neon(SPACE.orange, 2.4) : mat(0xff6a2b));
    rim.rotation.x = Math.PI / 2; rim.position.set(0, Y + RIM_Y, hz);
    const net = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.22, 0.55, 10, 3, true), new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.6 }));
    net.position.set(0, Y + RIM_Y - 0.28, hz);
    group.add(rim, net);
    nets.push({ net, rim, pane, kick: 0, burn: 0, broken: 0, bend: 0, s });
    colliders.push([0, s * (pl + 0.75), 0.45, 0.4, 4]);
  }
  const lamps = new Baker(), front = new Baker(), frontLamps = new Baker(); // front: what is between the court and the camera of a match
  // low fence with an entrance gap on the building side, bench and floodlights
  const fence = (x, z, w, d, b) => { b.box(w, 0.06, d, S.trim, x, Y + 1.05, z); b.box(w, 0.05, d, S.trim, x, Y + 0.45, z); const n = Math.max(1, Math.round(Math.max(w, d) / 1.6)); for (let i = 0; i <= n; i++) b.box(0.07, 1.1, 0.07, S.trim, x + (w > d ? -w / 2 + (w / n) * i : 0), Y + 0.55, z + (d > w ? -d / 2 + (d / n) * i : 0)); colliders.push([x, z, w / 2, d / 2, 1.1]); };
  fence(0, -hl, W, 0.06, b); fence(0, hl, W, 0.06, b); fence(hw, 0, 0.06, L, front);
  fence(-hw, -(hl + 1.4) / 2, 0.06, hl - 1.4, b); fence(-hw, (hl + 1.4) / 2, 0.06, hl - 1.4, b);
  front.box(0.45, 0.08, 4.2, S.wood, hw - 0.55, Y + 0.45, 6); front.box(0.45, 0.08, 4.2, S.wood, hw - 0.55, Y + 0.45, -6);
  for (const z of [4.3, 7.7, -4.3, -7.7]) front.box(0.4, 0.42, 0.1, S.trim, hw - 0.55, Y + 0.21, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const pole = sx > 0 ? front : b, light = sx > 0 ? frontLamps : lamps; pole.cyl(0.09, 0.13, 7.4, 8, S.trim, sx * (hw + 0.5), 3.9, sz * (hl - 3)); pole.box(0.35, 0.3, 1.5, S.trim, sx * (hw + 0.3), 7.6, sz * (hl - 3), 0, 0, sx * 0.4); light.box(0.3, 0.05, 1.35, S.lamp, sx * (hw + 0.2), 7.44, sz * (hl - 3), 0, 0, sx * 0.4); }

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
  let names = [say('Free'), ''];
  function drawBoard() {
    cx.fillStyle = '#0d1220'; cx.fillRect(0, 0, 768, 256);
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    const { players, score } = game, solo = players.length < 2;
    const cell = (x, w, n, v, col) => {
      cx.fillStyle = col; cx.fillRect(x + 16, 24, w - 32, 8);
      let s = 44; do { cx.font = `700 ${s}px Inter, system-ui, sans-serif`; s -= 3; } while (cx.measureText(n).width > w - 40 && s > 18);
      cx.fillText(n, x + w / 2, 72);
      cx.fillStyle = '#ffd76a'; cx.font = '800 130px "SF Mono", Menlo, monospace'; cx.fillText(String(v), x + w / 2, 176);
    };
    if (!players.length) { cx.fillStyle = '#8f9bbd'; cx.font = '700 60px Inter, system-ui, sans-serif'; cx.fillText(say('COURT FREE'), 384, 128); }
    else if (solo) cell(0, 768, `${players[0].name} · ${say('baskets')}`, score[players[0].team], '#ff8a3d');
    else { cell(0, 384, names[0], score[0], '#ff8a3d'); cell(384, 384, names[1], score[1], '#38bdf8'); }
    tex.needsUpdate = true;
  }

  // the ranking: a board on the fence, next to the entrance, that opens when you click it
  const rc = document.createElement('canvas'); rc.width = 768; rc.height = 512;
  const rx = rc.getContext('2d');
  const rankTex = new THREE.CanvasTexture(rc); rankTex.colorSpace = THREE.SRGBColorSpace; rankTex.anisotropy = 4;
  const rankMat = new THREE.MeshBasicMaterial({ map: rankTex, toneMapped: false });
  const RZ = -4.4;
  const rb = new Baker(), rankings = new THREE.Group();
  rb.box(0.16, 2.3, 3.4, S.trim, -hw, Y + 2.5, RZ); for (const k of [-1, 1]) rb.box(0.14, 1.4, 0.14, S.trim, -hw, Y + 0.7, RZ + k * 1.4);
  rankings.add(rb.mesh()); group.add(rankings);
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.13), rankMat); m.position.set(-hw + s * 0.09, Y + 2.5, RZ); m.rotation.y = s * Math.PI / 2; m.userData.ranking = true; rankings.add(m); }
  colliders.push([-hw, RZ, 0.15, 1.7, 3.7]);
  function drawRanking() {
    const font = (w, s) => { rx.font = `${w} ${s}px Inter, system-ui, sans-serif`; };
    rx.fillStyle = '#0d1220'; rx.fillRect(0, 0, 768, 512);
    rx.textBaseline = 'middle'; rx.textAlign = 'center'; rx.fillStyle = '#ff8a3d';
    font(800, 56); rx.fillText(say('Baskets'), 384, 62); rx.fillRect(40, 108, 688, 6);
    const top = ranking.list().slice(0, 3);
    if (!top.length) { rx.fillStyle = '#8f9bbd'; font(600, 40); rx.fillText(say('Nobody has scored yet'), 384, 310, 690); }
    top.forEach((e, i) => {
      const y = 180 + i * 124;
      rx.fillStyle = CROWNS[e.place];
      rx.beginPath(); for (const [px, py] of [[0, -26], [18, 0], [38, -36], [58, 0], [76, -26], [66, 32], [10, 32]]) rx.lineTo(44 + px, y + py); rx.fill();
      rx.fillStyle = '#eef3ff'; rx.textAlign = 'left'; font(700, 58); rx.fillText(e.name, 152, y, 420);
      rx.fillStyle = '#ffd76a'; rx.textAlign = 'right'; font(800, 72); rx.fillText(String(e.baskets), 724, y, 140);
    });
    rankTex.needsUpdate = true;
  }
  drawRanking();

  group.add(b.mesh());
  group.add(ln.mesh(S.glow ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color(1.2, 1.2, 1.2) }) : undefined, false));
  const lit = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.5) });
  group.add(lamps.mesh(lit, false));
  const near = new THREE.Group();
  near.add(front.mesh(), frontLamps.mesh(lit, false));
  group.add(near);

  const arena = createArena({ S, W, L, Y, r }), flames = createFlames();
  group.add(arena.group, flames.mesh);

  // ---------- ball ----------
  const ball = new THREE.Group();
  const skin = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), mat(0xe8702a, { flatShading: false, roughness: 0.7 }));
  skin.castShadow = true;
  ball.add(skin);
  for (const [rx, ry] of [[0, 0], [Math.PI / 2, 0], [0, Math.PI / 2]]) { const t = new THREE.Mesh(new THREE.TorusGeometry(BALL_R, 0.009, 4, 24), mat(0x2b1a10)); t.rotation.set(rx, ry, 0); ball.add(t); }
  group.add(ball);

  // ---------- game ----------
  let O = { x: 0, z: 0 }, listener = null, paused = false, rate = 1;
  const game = createGame({ W, L, r, on(what, d) {
    if (what === 'teams') {
      const list = (t) => game.players.filter((p) => p.team === t).map((p) => p.name).join(' · ');
      names = [list(0), list(1)];
      for (const p of game.players) p.person.wear?.(game.mode ? SHIRTS[p.team] : null);
      drawBoard();
    }
    if (what === 'basket') {
      nets[d.hoop].kick = 1;
      if (d.dunk) nets[d.hoop].bend = d.big ? 1 : 0.5;
      if (d.fire) nets[d.hoop].burn = 3.5;
      if (d.by && !d.by.input && r() < 0.6) d.by.person.playOnce?.('dance', { upper: true });
      drawBoard();
      ranking.add(d.who, d.pts);
      drawRanking();
    }
    listener?.(what, d);
  } });
  function join(id, name, person, extra = {}) {
    const root = person.root.position;
    return game.join(id, name, person, { x: root.x - O.x, z: root.z - O.z, yaw: person.root.rotation.y, ...extra });
  }
  function leave(id) {
    const p = game.players.find((q) => q.id === id);
    if (!p) return;
    game.leave(id);
    p.person.setAir(false); p.person.hands = null; p.person.airPose = null;
    p.person.root.rotation.set(0, p.yaw, 0);
    p.person.wear?.(null);
    p.person.root.position.y = 0.26;
    if (!game.players.length) paused = false;
    drawBoard();
  }

  function update(dt) {
    for (const n of nets) { n.kick = Math.max(0, n.kick - dt * 2.5); n.net.scale.set(1 - n.kick * 0.25, 1 + n.kick * 0.5, 1 - n.kick * 0.25);
      n.bend = Math.max(0, n.bend - dt * 1.6); n.rim.rotation.x = Math.PI / 2 + n.s * Math.sin(n.bend * 20) * 0.16 * n.bend;
      if (n.broken && (n.broken = Math.max(0, n.broken - dt)) === 0) n.pane.visible = true;
      if (n.burn > 0) { n.burn -= dt; if (tick()) flames.add('fire', n.net.position.x, n.net.position.y + 0.1, n.net.position.z, 2, { spread: 0.32 }); }
    }
    arena.update(dt); flames.update(dt * rate);
    clockT += dt * rate;
    if (paused) return; // you have a window open in the middle of a match
    for (const p of [...game.players]) if (p.person.dead) leave(p.id);
    game.step(dt * rate); // slower during your dunk
    const b = game.ball;
    ball.position.set(b.x, Y + b.y, b.z);
    ball.rotation.x += b.spin * dt; ball.rotation.z -= b.spin * dt * 0.3;
    for (const p of game.players) {
      const m = p.person;
      place(p, m);
      m.setAir(p.jump > 0.04);
      m.airPose = p.dunk?.big ? legsOf(p) : null;
      m.setPose(p.jump > 0 || p.fall > 0 ? 'stand' : p.pose);
      m.hands = p.arms && !(p.fall > 0) ? handsOf(p, b) : null;
      if (p.fire > 0 && tick()) { const h = 0.2 + Math.random() * 0.5; flames.add('fire', p.x, Y + p.jump + h, p.z, 1, { spread: 0.22, size: 0.7 }); }
      if (p.dunk?.big && !p.fire && tick()) flames.add('turbo', p.x, Y + p.jump + 0.1, p.z, 1, { spread: 0.16, size: 0.8 });
      if (p.input && game.mode === 'arcade' && !p.fire && p.v > 6.4 && p.jump < 0.1 && tick()) flames.add('turbo', p.x, Y + 0.12, p.z, 1, { spread: 0.2 });
    }
    const hot = game.holder?.fire || (game.air?.kind === 'shot' && game.air.by.fire);
    if (hot && tick()) flames.add('fire', b.x, Y + b.y, b.z, 3, { spread: 0.13, size: 0.9 });
  }
  let clockT = 0, sparkT = 0;
  // the sparks are born 60 times a second, however fast the screen is
  function tick() { if (sparkT !== clockT) { sparkT = clockT; owed = Math.min(2, owed + (clockT - lastT) * 60); lastT = clockT; due = owed >= 1; if (due) owed -= Math.floor(owed); } return due; }
  let owed = 0, lastT = 0, due = false;
  // the body: upright, going round in the air (about its middle) or lying on the floor
  function place(p, m) {
    const R = m.root, flip = p.flip || 0, down = p.fall > 0 ? Math.min(1, (1.15 - p.fall) / 0.18, p.fall / 0.3) : 0;
    R.rotation.order = 'YXZ';
    R.rotation.set(flip - down * 1.45, (p.fall > 0 ? p.fallYaw : p.yaw) + (p.twist || 0), 0);
    const C = 1.15, y = p.yaw + (p.twist || 0), f = -Math.sin(flip) * C;
    R.position.set(O.x + p.x + Math.sin(y) * f, Y + p.jump + C - Math.cos(flip) * C + down * 0.18, O.z + p.z + Math.cos(y) * f);
  }
  // legs of a big dunk: tucked in while it turns, wide open while it glides
  const POSES = {
    tuck(aim, w) { aim('thighL', 0.12, 0.25, 1, w); aim('thighR', -0.12, 0.25, 1, w); aim('shinL', 0.05, -1, -0.35, w); aim('shinR', -0.05, -1, -0.35, w); },
    split(aim, w) { aim('thighL', 0.35, -0.35, 0.95, w); aim('thighR', -0.3, -0.75, -0.55, w); aim('shinL', 0.2, -0.75, 0.35, w); aim('shinR', -0.15, -0.4, -1, w); },
    hang(aim, w) { aim('thighL', 0.25, -0.9, 0.35, w); aim('thighR', -0.25, -0.9, 0.35, w); aim('shinL', 0.1, -0.8, -0.6, w); aim('shinR', -0.1, -0.8, -0.6, w); },
  };
  const legsOf = (p) => (p.dunk.done ? POSES.hang : p.dunk.style === 'flip' || p.dunk.style === 'double' ? POSES.tuck : POSES.split);
  // where the hands go: to the ball if you have it, up to block, forward to steal
  function handsOf(p, b) {
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), at = (v, fwd, side, y) => v.set(O.x + p.x + s * fwd - c * side, Y + p.jump + y, O.z + p.z + c * fwd + s * side);
    const own = game.holder === p, h = (p.hand ||= { r: new THREE.Vector3(), l: new THREE.Vector3(), both: { R: null, L: null } }), handR = h.r, handL = h.l, hands = h.both;
    hands.R = handR; hands.L = handL;
    if (p.dunk?.big) {
      // one hand on the ball; after the slam, both hang from the rim. The other one opens to keep the balance
      if (p.dunk.done) { const k = game.hoops[p.dunk.hoop]; handR.set(O.x + k.x + 0.2, Y + RIM_Y + 0.05, O.z + k.z); handL.set(O.x + k.x - 0.2, Y + RIM_Y + 0.05, O.z + k.z); return hands; }
      handR.set(O.x + b.x, Y + b.y, O.z + b.z);
      if (p.flip) hands.L = null; else at(handL, 0.25, -0.95, 1.75);
      return hands;
    }
    if (p.arms === 'dribble') { const one = p.lead < 0 ? handL : handR; one.set(O.x + b.x, Y + Math.max(1.0, b.y + 0.2), O.z + b.z); hands[p.lead < 0 ? 'R' : 'L'] = null; } else if (p.arms === 'swipe') { at(handR, 1.0, -0.1, 1.15); hands.L = null; } else if (p.arms === 'block') { at(handR, 0.35, 0.3, 2.9); at(handL, 0.35, -0.3, 2.9); } else if (own) { at(handR, 0.24, 0.17, b.y - p.jump); at(handL, 0.3, -0.17, b.y - p.jump); } else { at(handR, 0.6, 0.12, 2.6); at(handL, 0.45, -0.2, 2.4); }
    return hands;
  }
  drawBoard();

  return {
    group, colliders, update, join, leave, game,
    setOrigin(x, z) { O = { x, z }; },
    get origin() { return O; }, floor: Y,
    set listener(fn) { listener = fn; },
    set rate(v) { rate = v; },
    arena, flames, dispose() { arena.dispose(); },
    // the glass goes to pieces; it comes back by itself. Returns where it was
    shatter(hoop) { const n = nets[hoop]; if (n.broken) return null; n.broken = 9; n.pane.visible = false; return n.pane.position; },
    set filmed(on) { near.visible = !on; rankings.visible = !on; arena.group.visible = on; if (!on) { flames.clear(); for (const n of nets) n.burn = 0; } }, // the lamps in front of the camera step aside
    set paused(v) { paused = !!v && !!game.you; },
    get count() { return game.players.length; },
    get full() { return game.players.length >= MAX_PLAYERS; },
    get text() { const { players, score } = game; return players.length > 1 ? `${score[0]} – ${score[1]}` : players.length ? say('{n} baskets', { n: score[players[0].team] }) : say('free'); },
  };
}
