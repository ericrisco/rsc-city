// Wanted level and police of play mode.
// Every misdeed adds "heat"; heat turns into stars (0-5). With stars, patrols come out
// down the streets to get you; if you are on foot, the officers get out and run after you.
// If they catch you, they arrest you. If you shake them off for a while, the stars go down.
import * as THREE from 'three';
import { createPerson } from '../person.js';
import { neon } from '../kit.js';
import { say } from '../i18n.js';

const STAR_HEAT = [0, 30, 120, 260, 450, 700]; // minimum heat for each star
const UNITS = [0, 1, 2, 3, 5, 7]; // patrols at once depending on the stars
const SIGHT = 48; // at this distance a patrol "sees" you
const LOSE_AFTER = 9; // seconds without being seen before the stars start to go down
const DROP_EVERY = 6; // and then one star every so often
const G = 24;

export function createPolice({ scene, T, r, getCity, collide, getTarget, onBusted, sfx, burst, floatText, addScore, explode, shoot, smoke, carY, footY, blocked }) {
  let heat = 0, stars = 0;
  let unseen = 0, dropTimer = 0;
  let bust = 0;
  const units = []; // patrols
  const cops = []; // officers on foot
  let siren = null;
  let t = 0;

  const Y = () => T.vehicleY ?? 0.3;
  const vy = (x, z) => (carY ? carY(x, z) : Y());
  const fy = (x, z) => (footY ? footY(x, z) : 0.26);

  // ---------- stars ----------
  function starsFor(h) { let s = 0; for (let i = 1; i < STAR_HEAT.length; i++) if (h >= STAR_HEAT[i]) s = i; return s; }
  function addHeat(n) {
    heat = Math.min(STAR_HEAT[5] + 200, heat + n);
    const s = starsFor(heat);
    if (s > stars) { stars = s; sfx.blip(520, 1040, 0.25, 'square', 0.18); }
    unseen = 0;
  }
  function clear() {
    heat = 0; stars = 0; unseen = 0; bust = 0;
    for (const u of units) u.leaving = true;
    for (const c of cops) c.leaving = true;
  }

  // ---------- patrol: the vehicle of the style + light bar ----------
  function makeUnit() {
    const mesh = T.vehicle(r);
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const box = new THREE.Box3().setFromObject(mesh);
    const top = box.max.y - mesh.position.y;
    const bar = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.34), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.5 }));
    const red = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.3), neon(0xff2a3a, 4));
    const blue = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.3), neon(0x2a6bff, 4));
    red.position.set(-0.27, 0.12, 0); blue.position.set(0.27, 0.12, 0);
    bar.add(base, red, blue);
    bar.position.y = top + 0.08;
    mesh.add(bar);
    // light that tints the ground (just one, its colour alternates)
    const glow = new THREE.PointLight(0xff2a3a, 6, 9, 2);
    glow.position.y = top + 0.6;
    mesh.add(glow);
    return { mesh, bar, red, blue, glow, heading: 0, speed: 0, stuck: 0, reverse: 0, stunned: 0, deployed: false, leaving: false, life: 0, hp: 100, wreck: false, fireCd: 1.5 };
  }

  // street crossings of the city (the patrols move along them)
  function node(a, b) { const c = getCity(); return new THREE.Vector3(c.roadX(a), Y(), c.roadZ(b)); }
  function nearestNode(p) {
    const c = getCity();
    let best = [0, 0], bd = Infinity;
    for (let a = 0; a <= c.n; a++) for (let b = 0; b <= c.m; b++) {
      if (c.skipNode?.(a, b)) continue;
      const d = Math.hypot(c.roadX(a) - p.x, c.roadZ(b) - p.z);
      if (d < bd) { bd = d; best = [a, b]; }
    }
    return { a: best[0], b: best[1], d: bd };
  }
  function inCity(p) { const c = getCity(); return Math.abs(p.x) < c.sw / 2 && Math.abs(p.z) < c.sd / 2; }

  function spawnUnit(target) {
    const c = getCity();
    // a crossing far from you (but not at the other end of the world)
    const opts = [];
    for (let a = 0; a <= c.n; a++) for (let b = 0; b <= c.m; b++) {
      if (c.skipNode?.(a, b)) continue;
      const p = node(a, b);
      const d = Math.hypot(p.x - target.pos.x, p.z - target.pos.z);
      if (d > 38) opts.push([d, p]);
    }
    let p;
    if (opts.length) { opts.sort((x, y) => x[0] - y[0]); p = opts[Math.floor(r() * Math.min(4, opts.length))][1]; }
    else p = target.pos.clone().add(new THREE.Vector3((r() - 0.5) * 80, 0, (r() - 0.5) * 80));
    // outside the city: they appear behind you, on dry land
    if (!inCity(target.pos)) {
      for (let k = 0; k < 12; k++) {
        const a = r() * Math.PI * 2, d = 45 + r() * 25;
        const q = target.pos.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
        if (!blocked?.(q.x, q.z)) { p = q; break; }
      }
    }
    const u = makeUnit();
    u.mesh.position.copy(p);
    u.mesh.position.y = vy(p.x, p.z);
    u.heading = Math.atan2(target.pos.x - p.x, target.pos.z - p.z);
    scene.add(u.mesh);
    units.push(u);
  }

  function makeCop(at, heading) {
    const person = createPerson('officer-' + Math.floor(r() * 1e6), 'claude', { shirt: 0x1e3a8a, logo: false, cap: 0x0f172a });
    person.setPose('walk');
    person.hold?.('gun');
    person.root.scale.setScalar(1.25);
    person.root.position.copy(at);
    person.root.position.y = fy(at.x, at.z);
    person.root.rotation.y = heading;
    scene.add(person.root);
    const cop = { person, pos: person.root.position, vel: new THREE.Vector3(), spin: new THREE.Vector3(), state: 'run', timer: 0, leaving: false, fireCd: 1 + r() };
    cops.push(cop);
    return cop;
  }

  // ---------- siren (synthesised) ----------
  function sirenOn(audio) {
    if (siren || !audio) return;
    const { ctx, master } = audio;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
    const g = ctx.createGain(); g.gain.value = 0;
    o.connect(f); f.connect(g); g.connect(master);
    o.start();
    siren = { o, g, ctx };
  }

  // ---------- loop ----------
  function update(dt, audio) {
    t += dt;
    const target = getTarget(); // { pos, inCar, vel, speed, carPos }
    const want = UNITS[stars];
    const live = units.filter((u) => !u.leaving && !u.wreck).length;
    if (live < want && (!units.length || units[units.length - 1].life > 0.8)) spawnUnit(target);

    let seen = false, nearest = Infinity, close = 0;
    for (let i = units.length - 1; i >= 0; i--) {
      const u = units[i];
      u.life += dt;
      const p = u.mesh.position;
      if (u.wreck) {
        // burning scrap: it flies, falls, smokes and disappears
        u.wt += dt;
        if (u.wv) {
          u.wv.y -= G * dt;
          p.addScaledVector(u.wv, dt);
          u.mesh.rotation.x += u.ws.x * dt; u.mesh.rotation.z += u.ws.z * dt;
          if (p.y < vy(p.x, p.z)) { p.y = vy(p.x, p.z); u.wv = null; u.mesh.rotation.x = 0; u.mesh.rotation.z = Math.PI * (r() < 0.5 ? 1 : 0); }
        }
        if (r() < dt * 8) smoke?.(p.clone().add(new THREE.Vector3(0, 1, 0)), 0.5, 1);
        if (u.wt > 7) { scene.remove(u.mesh); units.splice(i, 1); }
        continue;
      }
      const blink = Math.sin(t * 14 + i) > 0;
      u.red.visible = blink; u.blue.visible = !blink;
      u.glow.color.setHex(blink ? 0xff2a3a : 0x2a6bff);
      const tp = target.inCar ? target.carPos : target.pos;
      const dist = Math.hypot(tp.x - p.x, tp.z - p.z);
      // from 2 stars up, the co-driver shoots from the patrol car
      if (stars >= 2 && dist < 32 && !u.leaving) {
        u.fireCd -= dt;
        if (u.fireCd <= 0) { u.fireCd = 0.8 + r() * 0.5; shoot?.(p.clone().add(new THREE.Vector3(0, 1.4, 0)), stars); }
      }
      if (u.leaving) {
        // it leaves and disappears when far away
        u.speed = Math.min(u.speed + 10 * dt, 18);
        p.x += Math.sin(u.heading) * u.speed * dt; p.z += Math.cos(u.heading) * u.speed * dt;
        if (dist > 90 || u.life > 30) { scene.remove(u.mesh); units.splice(i, 1); }
        continue;
      }
      nearest = Math.min(nearest, dist);
      if (dist < SIGHT) seen = true;
      if (u.stunned > 0) { u.stunned -= dt; u.speed *= Math.exp(-3 * dt); }
      // where to go: from afar, along the grid of streets; close or outside the city, straight
      let goal = tp;
      if (dist > 24 && inCity(p) && inCity(tp)) {
        // it goes from crossing to crossing: it remembers which one it is heading to and, on arrival, picks the neighbour that gets it closest
        if (!u.nav) { const me = nearestNode(p); u.nav = [me.a, me.b]; }
        let np = node(u.nav[0], u.nav[1]);
        if (Math.hypot(np.x - p.x, np.z - p.z) < 3.5) {
          const him = nearestNode(tp);
          const [a, b] = u.nav;
          const opts = [[a + Math.sign(him.a - a), b], [a, b + Math.sign(him.b - b)]].filter(([x, y]) => x !== a || y !== b);
          if (opts.length) {
            for (let i = opts.length - 1; i >= 0; i--) if (getCity().skipNode?.(...opts[i])) opts.splice(i, 1);
            opts.sort((x, y) => node(...x).distanceTo(tp) - node(...y).distanceTo(tp));
            u.nav = opts[0] || u.nav;
            np = node(...u.nav);
          }
        }
        goal = np;
      } else if (target.inCar) {
        goal = tp.clone().addScaledVector(target.vel, 0.4); // it gets a bit ahead of where you are going
      }
      // on foot: it stops nearby and an officer gets out
      const stopNear = !target.inCar && dist < 11;
      const desired = Math.atan2(goal.x - p.x, goal.z - p.z);
      let dh = Math.atan2(Math.sin(desired - u.heading), Math.cos(desired - u.heading));
      if (goal === tp || dist <= 24) u.nav = null;
      if (u.reverse > 0) { u.reverse -= dt; dh = -dh; }
      u.heading += Math.max(-1, Math.min(1, dh)) * 2.8 * dt * Math.min(1, Math.abs(u.speed) / 4 + 0.3);
      const top = (T.vehicleSpeed ?? 9) * (2.4 + stars * 0.32);
      const targetSpeed = u.reverse > 0 ? -6 : stopNear ? 0 : Math.min(top, 6 + dist * 1.1) * (Math.abs(dh) > 1.2 ? 0.45 : 1);
      u.speed += (targetSpeed - u.speed) * Math.min(1, dt * (targetSpeed < u.speed ? 3 : 1.6));
      if (u.stunned <= 0) {
        const ox = p.x, oz = p.z;
        p.x += Math.sin(u.heading) * u.speed * dt; p.z += Math.cos(u.heading) * u.speed * dt;
        if (blocked?.(p.x, p.z)) { p.x = ox; p.z = oz; u.speed = -Math.abs(u.speed) * 0.3; u.reverse = 0.8; }
      }
      const n = collide(p, 1.5);
      if (n && Math.abs(u.speed) > 2) u.speed *= 0.6;
      // stuck: reverse for a moment
      if (!stopNear && Math.abs(u.speed) < 1.2 && u.reverse <= 0) { u.stuck += dt; if (u.stuck > 1.4) { u.reverse = 1.1; u.stuck = 0; } } else u.stuck = 0;
      p.y = vy(p.x, p.z) + (T.hover ? Math.sin(t * 3 + i) * 0.1 : 0);
      u.mesh.rotation.set(0, u.heading, T.hover ? -dh * 0.3 : 0);
      u.mesh.userData.tick?.(Math.abs(u.speed) * dt, dt);
      // on foot they do not run over you: they stop one step away and push you
      if (!target.inCar) {
        const dx = p.x - target.pos.x, dz = p.z - target.pos.z, d = Math.hypot(dx, dz);
        if (d < 2.6 && d > 0.01) { p.x = target.pos.x + (dx / d) * 2.6; p.z = target.pos.z + (dz / d) * 2.6; u.speed *= 0.3; }
      }
      // they do not go through each other
      for (const o of units) {
        if (o === u) continue;
        const dx = p.x - o.mesh.position.x, dz = p.z - o.mesh.position.z, d = Math.hypot(dx, dz);
        if (d < 3 && d > 0.01) { p.x += (dx / d) * (3 - d) * 0.5; p.z += (dz / d) * (3 - d) * 0.5; }
      }
      // on foot and close: the officers get out (one or two)
      if (stopNear && !u.deployed && Math.abs(u.speed) < 3) {
        u.deployed = true;
        const side = new THREE.Vector3(Math.cos(u.heading), 0, -Math.sin(u.heading));
        makeCop(p.clone().addScaledVector(side, 1.8), u.heading);
        if (stars >= 3) makeCop(p.clone().addScaledVector(side, -1.8), u.heading);
        sfx.blip(900, 600, 0.12, 'square', 0.12);
      }
      // in a car: they box you in
      if (target.inCar && dist < 4.5 && target.speed < 2.5) close++;
    }

    // officers on foot
    for (let i = cops.length - 1; i >= 0; i--) {
      const c = cops[i];
      const pr = c.person.root;
      if (c.state === 'fly' || c.state === 'cut') {
        c.timer += dt;
        if (c.parts) {
          for (const pt of c.parts) {
            pt.v.y -= G * dt; pt.o.position.addScaledVector(pt.v, dt);
            pt.o.rotation.x += pt.s.x * dt; pt.o.rotation.z += pt.s.z * dt;
            if (pt.o.position.y < 0.3) { pt.o.position.y = 0.3; pt.v.multiplyScalar(0.3); pt.s.multiplyScalar(0.4); }
          }
        } else {
          c.vel.y -= G * dt; pr.position.addScaledVector(c.vel, dt);
          pr.rotation.x += c.spin.x * dt; pr.rotation.z += c.spin.z * dt;
          if (pr.position.y < fy(pr.position.x, pr.position.z)) { pr.position.y = fy(pr.position.x, pr.position.z); c.vel.multiplyScalar(0.35); c.spin.multiplyScalar(0.5); }
        }
        if (c.timer > 2.2) { removeCop(c); cops.splice(i, 1); }
        continue;
      }
      const d = new THREE.Vector3(target.pos.x - pr.position.x, 0, target.pos.z - pr.position.z);
      const dist = d.length();
      if (c.leaving || target.inCar) {
        // if you get into a car, they go back to their patrol (they walk away and disappear)
        c.timer += dt;
        pr.scale.setScalar(Math.max(0.01, 1.25 * (1 - Math.max(0, c.timer - 1.2) / 0.4)));
        if (c.timer > 1.6) { removeCop(c); cops.splice(i, 1); }
        c.person.update(dt, t);
        continue;
      }
      if (dist < SIGHT) seen = true;
      nearest = Math.min(nearest, dist);
      // the police do not arrest: they shoot to kill from the first star
      if (stars >= 1 && dist < 26) {
        c.fireCd -= dt;
        c.person.lookTarget = target.pos;
        if (c.fireCd <= 0) { c.fireCd = Math.max(0.45, 1.1 - stars * 0.1) + r() * 0.5; c.person.shoot?.(); shoot?.(pr.position.clone().add(new THREE.Vector3(0, 1.4, 0)), stars); }
      }
      if (dist > 0.9) {
        d.normalize();
        const sp = 7.2 + stars * 0.35;
        const ox = pr.position.x, oz = pr.position.z;
        pr.position.addScaledVector(d, sp * dt);
        if (blocked?.(pr.position.x, pr.position.z)) { pr.position.x = ox; pr.position.z = oz; }
        collide(pr.position, 0.4);
        pr.position.y = fy(pr.position.x, pr.position.z);
        pr.rotation.y = Math.atan2(d.x, d.z);
      }
      c.person.setPose('run');
      c.person.update(dt, t);
      if (dist < 1.4) close += 10; // an officer on top of you on foot: quick arrest
    }

    // arrest
    // there is no arrest: the police only stop you by killing you (shots in play.js)

    // shaking them off
    if (stars > 0) {
      if (seen) { unseen = 0; dropTimer = 0; }
      else {
        unseen += dt;
        if (unseen > LOSE_AFTER) {
          dropTimer += dt;
          if (dropTimer > DROP_EVERY) {
            dropTimer = 0;
            stars--;
            heat = STAR_HEAT[stars] + (stars ? 10 : 0);
            sfx.blip(700, 350, 0.25, 'triangle', 0.15);
            if (!stars) clear();
            else {
              const live = units.filter((u) => !u.leaving && !u.wreck);
              if (live.length > UNITS[stars]) live[0].leaving = true;
            }
          }
        }
      }
    }

    // siren depending on the nearest patrol
    if (audio) {
      if (units.some((u) => !u.leaving && !u.wreck)) sirenOn(audio);
      if (siren) {
        const vol = units.some((u) => !u.leaving && !u.wreck) ? Math.max(0, 0.09 * (1 - nearest / 90)) : 0;
        siren.g.gain.setTargetAtTime(vol, siren.ctx.currentTime, 0.1);
        siren.o.frequency.setTargetAtTime(stars >= 3 ? 760 + 260 * Math.sign(Math.sin(t * 7)) : 720 + 240 * Math.sin(t * 2.6), siren.ctx.currentTime, 0.02);
      }
    }
    return { searching: stars > 0 && !seen && unseen > 1.5, bust: 0 };
  }

  function removeCop(c) {
    if (c.parts) for (const pt of c.parts) pt.o.parent?.remove(pt.o);
    scene.remove(c.person.root);
  }

  // ---------- blows to the police ----------
  // running them over with a vehicle: returns how many officers fly off
  function runOver(p, vel, speed) {
    let n = 0;
    if (speed < 3.5) return 0;
    for (const c of cops) {
      if (c.state !== 'run') continue;
      const pr = c.person.root.position;
      if (Math.hypot(pr.x - p.x, pr.z - p.z) < 2) {
        c.state = 'fly'; c.timer = 0;
        c.vel.copy(vel).multiplyScalar(0.9).add(new THREE.Vector3((r() - 0.5) * 4, 8 + speed * 0.35, (r() - 0.5) * 4));
        c.spin.set((r() - 0.5) * 14, 0, (r() - 0.5) * 14);
        burst(pr, 18);
        addScore(250, pr, say('OFFICER'));
        addHeat(90);
        n++;
      }
    }
    // crashing into patrols
    for (const u of units) {
      const up = u.mesh.position;
      const dx = up.x - p.x, dz = up.z - p.z, d = Math.hypot(dx, dz);
      if (d < 2.8 && d > 0.01) {
        const nx = dx / d, nz = dz / d;
        up.x += nx * (2.8 - d); up.z += nz * (2.8 - d);
        const rel = vel.x * nx + vel.z * nz;
        if (rel > 0) vel.addScaledVector(new THREE.Vector3(nx, 0, nz), -rel * 0.8);
        if (rel > 7 && !(u._hitAt > t - 1)) {
          u._hitAt = t; u.stunned = 1.6; u.heading += (r() - 0.5) * 1.4;
          damageUnit(u, rel * 2.5, vel.clone().normalize());
          addScore(80, up, say('PATROL'));
          addHeat(25);
          sfx.noise(0.3, 0.4, 400);
        }
      }
    }
    return n;
  }

  // katana slash: a cone in front of you
  function slash(origin, dir, range, cosArc, cut) {
    let n = 0;
    for (const c of cops) {
      if (c.state !== 'run') continue;
      const pr = c.person.root.position;
      const dx = pr.x - origin.x, dz = pr.z - origin.z, d = Math.hypot(dx, dz);
      if (d < range && d > 0.01 && (dx * dir.x + dz * dir.z) / d > cosArc) {
        c.state = 'cut'; c.timer = 0;
        c.parts = cut(c.person, dir);
        addScore(300, pr, say('OFFICER'));
        addHeat(110);
        n++;
      }
    }
    return n;
  }

  // damage to a patrol; at 0 it explodes and flies off
  function damageUnit(u, dmg, dir) {
    if (u.wreck) return;
    u.hp -= dmg;
    u.stunned = Math.max(u.stunned, 0.15);
    if (u.hp > 0) return;
    u.wreck = true; u.wt = 0; u.leaving = false;
    u.bar.visible = false; u.glow.visible = false;
    u.wv = new THREE.Vector3((dir?.x || 0) * 5 + (r() - 0.5) * 3, 10 + r() * 4, (dir?.z || 0) * 5 + (r() - 0.5) * 3);
    u.ws = new THREE.Vector3((r() - 0.5) * 6, 0, (r() - 0.5) * 6);
    addScore(400, u.mesh.position, say('PATROL DESTROYED'));
    addHeat(140);
    explode?.(u.mesh.position.clone(), 5, 0.8);
  }
  // an officer on foot flies off (bullet, explosion or car)
  function hitCop(c, vel, pts = 250) {
    if (c.state !== 'run') return;
    c.state = 'fly'; c.timer = 0;
    c.vel.copy(vel);
    c.spin.set((r() - 0.5) * 14, 0, (r() - 0.5) * 14);
    if (c.person.die) c.person.die(); else c.person.setPose('stand');
    burst(c.person.root.position, 14);
    addScore(pts, c.person.root.position, say('OFFICER'));
    addHeat(90);
  }

  function dispose() {
    for (const u of units) scene.remove(u.mesh);
    for (const c of cops) removeCop(c);
    units.length = 0; cops.length = 0;
    if (siren) { siren.o.stop(); siren.o.disconnect(); siren.g.disconnect(); siren = null; }
    heat = 0; stars = 0; bust = 0;
  }

  return {
    addHeat, update, runOver, slash, dispose, clear, damageUnit, hitCop,
    get stars() { return stars; },
    get units() { return units; },
    get cops() { return cops; },
  };
}
