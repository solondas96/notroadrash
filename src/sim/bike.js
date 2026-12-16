import { CONFIG } from '../config.js';
import { clamp, damp, smoothstep, wrap } from '../util.js';
import { rand } from './random.js';

// Motorcycle physics, shared by the player and the rivals.
//
// How a turn works, as on a real bike:
//   1. Steering asks for a direction relative to the road.
//   2. The bike rolls toward the lean angle that would turn it that way (a spring, so it takes time).
//   3. Lean makes turning force: force = leanGravity * tan(lean). More speed needs more lean.
//   4. Tyres can only hold so much force. Ask for more and the bike runs wide and slides.
const cfg = CONFIG.bike;
const road = {};

export function createRacer(info) {
  return {
    ...info, info,
    s: 0, d: 0, distance: 0,
    v: 0, psi: 0,                 // speed, and heading relative to the road
    lean: 0, leanVel: 0,
    y: 0, vy: 0, air: 0, height: 0, // world height, time in the air, height above the road
    pitch: 0, pitchVel: 0,        // weight transfer: nose up under power, down under braking
    squat: 0, squatVel: 0,        // suspension travel
    slip: 0, slide: 0,            // rear tyre stepping out, and how hard the tyres are sliding (0..1)
    steer: 0, throttle: 0, braking: 0, accel: 0,
    gear: 1, rpm: 0.2, shift: 0, wheel: 0,
    boost: 0.35, boosting: false, draft: 0,
    offRoad: false, scrape: 0, landed: 0,
    state: 'riding', crashTime: 0, invuln: 0,
    health: CONFIG.combat.health, attack: null, cooldown: 0, wobble: 0, wobbleSide: 0,
    finishTime: null,
  };
}

// Puts a racer on the road, upright, at distance `dist`.
export function placeRacer(p, track, dist, d, v = 0) {
  p.distance = dist; p.s = wrap(dist, track.length); p.d = d; p.v = v;
  track.sample(p.s, road);
  p.y = road.y + d * road.bank; p.vy = v * road.slope;
  p.psi = p.lean = p.leanVel = p.pitch = p.pitchVel = p.squat = p.squatVel = p.slip = p.slide = p.air = p.height = 0;
  p.attack = null; p.wobble = 0; p.steer = 0;
}

// One physics step. controls: { steer: -1..1, throttle: 0..1, brake: 0..1, boost }
export function stepBike(p, track, controls, dt) {
  track.sample(p.s, road);
  const grounded = p.height < 0.04;
  p.offRoad = Math.abs(p.d) > track.halfWidth + 0.5;
  const grip = (p.offRoad ? cfg.gripDirt : cfg.grip) * (grounded ? 1 : 0.04);

  // Keyboard steering is on or off, so ease it. A real rider's hands are smooth too.
  p.steer = damp(p.steer, controls.steer, controls.steer === 0 ? 11 : 8, dt);
  p.throttle = damp(p.throttle, controls.throttle, 12, dt);
  p.braking = damp(p.braking, controls.brake, 14, dt);

  // --- Engine, brakes and drag ---
  p.boosting = !!controls.boost && p.boost > 0 && p.v > 8;
  if (p.boosting) p.boost = Math.max(0, p.boost - CONFIG.boost.use * dt);
  else p.boost = Math.min(1, p.boost + CONFIG.boost.idle * dt);
  updateGearbox(p, dt);

  const oldV = p.v;
  let a = 0;
  if (grounded) {
    const power = cfg.power * (p.boosting ? CONFIG.boost.power : 1) * (p.shift > 0 ? 0.35 : 1) * (p.pace ? p.paceNow ?? p.pace : 1);
    a += p.throttle * Math.min(power / Math.max(p.v, 6), p.offRoad ? 7 : cfg.launch * (p.boosting ? 1.5 : 1));
    a -= p.braking * cfg.brake * (p.offRoad ? 0.55 : 1);
    a -= (1 - p.throttle) * cfg.coast;
    a -= cfg.gravity * road.slope * 0.8;
    if (p.offRoad) a -= cfg.dirtDrag * p.v;
    a -= p.slide * 9; // a sliding tyre scrubs off speed
  }
  a -= cfg.drag * (1 - p.draft * 0.35) * p.v * p.v;
  p.v = Math.max(0, p.v + a * dt);
  p.accel = damp(p.accel, (p.v - oldV) / dt, 14, dt);

  // --- Steering: direction, then lean, then turning force ---
  const v = Math.max(p.v, 3);
  const aim = p.steer * Math.asin(Math.min(0.42, cfg.lateralSpeed / v)) * smoothstep(0.5, 9, p.v);
  const wantTurn = road.k * v * cfg.roadFollow + (aim - p.psi) * cfg.steerGain;
  const wantLean = clamp(Math.atan((wantTurn * v) / cfg.leanGravity), -cfg.maxLean, cfg.maxLean);
  const wobble = p.wobble > 0 ? Math.sin(p.wobble * 34) * p.wobble * 0.5 : 0;
  p.leanVel += ((wantLean + wobble - p.lean) * cfg.leanSpring * (grounded ? 1 : 0.15) - p.leanVel * cfg.leanDamping) * dt;
  p.lean = clamp(p.lean + p.leanVel * dt, -1.15, 1.15);

  // Braking uses up some of the grip, so trail too much brake into a bend and you run wide.
  const usable = grip * Math.sqrt(1 - 0.55 * p.braking * p.braking);
  const force = cfg.leanGravity * Math.tan(clamp(p.lean, -1.05, 1.05));
  const held = clamp(force, -usable, usable);
  const demand = Math.max(Math.abs(road.k) * v * v * 0.95, Math.abs(force) * 0.9);
  const sliding = grounded && p.v > 12 ? clamp((demand / Math.max(usable, 1) - 1) * 1.6, 0, 1) : 0;
  p.slide = damp(p.slide, sliding, 8, dt);
  p.slip = damp(p.slip, Math.sign(force) * p.slide * 0.3 + (p.offRoad ? Math.sin(p.distance * 0.23) * 0.05 : 0), 7, dt);

  p.psi += (grounded ? held / v : 0) * dt - road.k * p.v * dt * (grounded ? 1 : 0.35);
  p.psi = clamp(p.psi, -0.7, 0.7);

  // --- Move along the road. The inside of a bend is genuinely shorter ---
  const ds = (p.v * Math.cos(p.psi) * dt) / Math.max(0.6, 1 - road.k * p.d);
  p.distance += ds;
  p.s = wrap(p.s + ds, track.length);
  p.d = clamp(p.d + p.v * Math.sin(p.psi) * dt, -cfg.maxOffset, cfg.maxOffset);
  if (Math.abs(p.d) >= cfg.maxOffset) p.psi *= 0.9;

  // --- Up and down: gravity pulls down, the road pushes up. Crests let go of the bike ---
  track.sample(p.s, road);
  const floor = road.y + clamp(p.d, -10, 10) * road.bank;
  const floorV = p.v * road.slope;
  p.vy -= cfg.gravity * dt;
  p.y += p.vy * dt;
  p.landed = 0;
  let bump = 0;
  if (p.y <= floor) {
    const hit = floorV - p.vy;
    if (p.air > 0.25) { p.landed = hit; p.squatVel -= Math.min(3.2, hit * 0.4); }
    p.y = floor; p.vy = floorV; p.air = 0;
    bump = (rand() - 0.5) * (p.offRoad ? 26 : 3.2) * Math.min(1, p.v / 35);
  } else if (p.y - floor > 0.04) p.air += dt;
  p.height = p.y - floor;

  // --- Suspension and weight transfer (springs you see rather than steer with) ---
  const load = grounded ? -Math.abs(Math.tan(p.lean)) * 0.02 - clamp(p.vy - floorV, 0, 1) : 0.06;
  p.squatVel += ((load - p.squat) * 240 - p.squatVel * 15 + bump) * dt;
  p.squat = clamp(p.squat + p.squatVel * dt, -0.13, 0.09);
  const wheelie = p.throttle > 0.8 && p.v < 34 && p.v > 4 && p.accel > 8 ? 0.13 : 0;
  const pitchTo = grounded ? p.accel * 0.0042 + wheelie + (p.boosting ? 0.05 : 0) : 0.06 - p.air * 0.09;
  p.pitchVel += ((pitchTo - p.pitch) * 70 - p.pitchVel * 11) * dt;
  p.pitch = clamp(p.pitch + p.pitchVel * dt, -0.2, 0.4);

  p.wheel += (p.v * dt) / 0.32;
  p.wobble = Math.max(0, p.wobble - dt);
  p.cooldown = Math.max(0, p.cooldown - dt);
}

function updateGearbox(p, dt) {
  const g = cfg.gears;
  p.shift = Math.max(0, p.shift - dt);
  if (p.shift === 0) {
    if (p.gear < 6 && p.v > g[p.gear] * 0.97) { p.gear++; p.shift = 0.13; }
    else if (p.gear > 1 && p.v < g[p.gear - 1] * 0.74) { p.gear--; p.shift = 0.08; }
  }
  const target = clamp(p.v / g[p.gear], 0, 1) * 0.86 + 0.14 * p.throttle;
  p.rpm = damp(p.rpm, Math.max(0.14, target), 16, dt);
}

// Guardrails and solid scenery. Returns 'crash', 'scrape' or null.
export function hitScenery(p, track, dt) {
  p.scrape = Math.max(0, p.scrape - dt * 4);
  if (p.state !== 'riding') return null;
  track.sample(p.s, road);
  if (road.rail && p.height < 0.9) {
    const edge = track.railAt - cfg.halfWidth;
    const over = p.d * road.rail - edge;
    if (over > 0 && over < 1.6) {
      const into = p.v * Math.sin(p.psi) * road.rail;
      p.d = edge * road.rail;
      if (into > CONFIG.crash.railSpeed && p.invuln <= 0) { p.hitBy = 'rail'; return 'crash'; }
      if (into > 0) p.psi *= -0.25;
      p.v *= 1 - (0.5 + into * 0.12) * dt * 3;
      p.leanVel -= road.rail * into * 0.25;
      p.scrape = 1;
      return 'scrape';
    }
  }
  if (p.invuln > 0 || Math.abs(p.d) < track.halfWidth) return null;
  const cell = Math.floor(p.s / 20);
  for (let c = cell - 1; c <= cell + 1; c++) {
    for (const o of track.props.solids[wrap(c, track.props.solids.length)]) {
      const gap = Math.abs(o.s - p.s);
      if (gap > o.solid + 0.9 + p.v * dt || Math.abs(o.d - p.d) > o.solid + cfg.halfWidth) continue;
      if (p.v > CONFIG.crash.sceneSpeed) { p.hitBy = 'scenery'; return 'crash'; }
      // Slow contact: slide around it.
      p.d += Math.sign(p.d - o.d || 1) * 2 * dt;
      p.v *= 1 - 2.5 * dt;
    }
  }
  return null;
}

// Two bikes touching: they shove each other apart, and the harder shove wobbles more.
export function bumpRacers(racers, track, emit) {
  for (let i = 0; i < racers.length; i++) for (let j = i + 1; j < racers.length; j++) {
    const a = racers[i], b = racers[j];
    if (a.state !== 'riding' || b.state !== 'riding' || a.invuln > 0 || b.invuln > 0) continue;
    let gap = b.s - a.s;
    if (gap > track.length / 2) gap -= track.length; else if (gap < -track.length / 2) gap += track.length;
    const side = b.d - a.d, reach = cfg.halfWidth * 2;
    if (Math.abs(gap) > cfg.halfLength * 2 || Math.abs(side) > reach || Math.abs(a.y - b.y) > 1.2) continue;
    const dir = Math.sign(side) || 1, push = (reach - Math.abs(side)) / 2;
    a.d -= dir * push; b.d += dir * push;
    const closing = (a.v * Math.sin(a.psi) - b.v * Math.sin(b.psi)) * dir;
    if (closing > 0) {
      a.psi -= (dir * closing * 0.75) / Math.max(a.v, 10); b.psi += (dir * closing * 0.75) / Math.max(b.v, 10);
      if (closing > 3) { a.wobble = Math.max(a.wobble, closing * 0.04); b.wobble = Math.max(b.wobble, closing * 0.04); emit('bump', { a, b, force: closing }); }
    }
    if (Math.abs(side) < 0.4 && Math.abs(gap) > 1) { // nose to tail
      const behind = gap > 0 ? a : b, ahead = gap > 0 ? b : a;
      if (behind.v > ahead.v) { const m = (behind.v + ahead.v) / 2; behind.v = m * 0.985; ahead.v = m * 1.01; }
    }
  }
}
