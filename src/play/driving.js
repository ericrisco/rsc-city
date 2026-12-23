// How a vehicle moves: arcade, with a real top speed, weight in the turns and a handbrake that makes it slide.
// Pure numbers (test/play.test.mjs): play.js feeds it with the keys and moves the mesh.
const KINDS = { bus: { top: 0.72, acc: 0.6, grip: 0.9, turn: 0.75, hp: 260 }, van: { top: 0.85, acc: 0.8, grip: 0.9, turn: 0.88, hp: 170 }, suv: { top: 0.95, acc: 0.95, grip: 0.95, turn: 0.95, hp: 150 }, hatch: { top: 0.95, acc: 1.08, grip: 1.05, turn: 1.08, hp: 110 }, taxi: { top: 1, acc: 1, grip: 1, turn: 1, hp: 120 }, police: { top: 1.22, acc: 1.35, grip: 1.12, turn: 1.08, hp: 200 } };
export function rideSpec(base = 9, kind) { // base: the speed of the traffic of that style
  const k = KINDS[kind] || { top: 1, acc: 1, grip: 1, turn: 1, hp: 120 };
  return { top: base * 4.2 * k.top, acc: 17 * k.acc, brake: 38, back: 11, grip: 9 * k.grip, turn: 2.5 * k.turn, hp: k.hp };
}

// d: { heading, vel: { x, z }, steer } · keys: { gas: -1..1, steer: -1..1, hand, boost }
// Leaves in d the new heading and speed, and in d.slip how much it slides sideways (m/s)
export function stepDrive(d, { gas = 0, steer = 0, hand = false, boost = false }, spec, dt) {
  let sn = Math.sin(d.heading), cs = Math.cos(d.heading);
  let long = d.vel.x * sn + d.vel.z * cs, lat = d.vel.x * cs - d.vel.z * sn;
  const top = spec.top * (boost ? 1.35 : 1);
  if (gas > 0) long += (long < -0.5 ? spec.brake : spec.acc * (boost ? 1.9 : 1) * Math.max(0, 1 - (Math.max(0, long) / top) ** 2)) * gas * dt;
  else if (gas < 0) long += (long > 0.5 ? spec.brake : spec.acc * 0.7 * Math.max(0, 1 + long / spec.back)) * gas * dt;
  else long *= Math.exp(-0.55 * dt);
  if (long > top) long += (top - long) * Math.min(1, dt * 1.2); // when the turbo runs out it does not brake at once
  if (hand) long *= Math.exp(-0.9 * dt);
  // the tyres kill the sideways slide; without the handbrake, most of it becomes speed forwards
  const was = Math.abs(lat);
  lat *= Math.exp(-(hand ? 0.9 : spec.grip / (1 + Math.abs(long) * 0.015)) * dt);
  if (!hand && Math.abs(long) > 1) long += (was - Math.abs(lat)) * 0.8 * Math.sign(long) * Math.min(1, was / 12);
  d.steer += (steer - d.steer) * Math.min(1, dt * 9);
  const bite = Math.min(1, Math.abs(long) / 6) / (1 + Math.abs(long) / 55);
  d.vel.x = sn * long + cs * lat; d.vel.z = cs * long - sn * lat;
  d.heading += d.steer * bite * spec.turn * (hand ? 1.45 : 1) * Math.sign(long || 1) * dt;
  d.long = long; d.slip = lat;
  return Math.hypot(d.vel.x, d.vel.z);
}
