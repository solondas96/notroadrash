import { CONFIG } from './config.js';
import { clamp, wrap } from './util.js';

// The player's bike. A "racer" is any bike-like object (the player now, rivals in M4).
//   z         position on the track, world units (the bike's front; wraps every lap)
//   distance  total distance travelled, never wrapped
//   x         sideways in road half-widths: 0 = centre, -1/+1 = road edges
//   speed     world units per second
//   lean      -1..1, eased toward the steering input (visual only)
//   state     'riding' or 'crashed'
export function createRacer() {
  return {
    z: 0,
    distance: 0,
    x: 0,
    speed: 0,
    lean: 0,
    offRoad: false,
    wheelSpin: 0,                              // tread phase, 0..1 (visual)
    maxSpeed: CONFIG.player.maxSpeed,
    hitHalfWidth: CONFIG.player.hitHalfWidth,
    state: 'riding',
    crashTime: 0,                              // seconds since the crash
    invulnTime: 0,                             // seconds of blinking invulnerability left
    health: CONFIG.combat.health,
    maxHealth: CONFIG.combat.health,
    attack: null,                              // { kind, side, age, hit } while punching or kicking
    cooldown: 0,                               // seconds until the next attack
    wobble: 0,                                 // seconds of wobble left after a hit
    finishTime: null,                          // race time at the finish line, once crossed
  };
}

// Drives any racer (the player, or an AI rival) for one step: speed, steering and lean.
// Works out speed, steering and lean for this step. Returns the distance the racer WANTS to
// travel this step. The caller decides how much is allowed (see collision.js) and then calls
// advanceRacer().
// controls: { throttle: bool, brake: bool, steer: -1 | 0 | 1 }
export function driveRacer(p, track, controls, dt) {
  const cfg = CONFIG.player;
  const max = cfg.maxSpeed;
  let speedPct = p.speed / max;

  // --- Speed ---
  if (controls.brake) {
    p.speed -= cfg.brake * dt;
  } else if (controls.throttle) {
    // Acceleration tapers off near top speed, so the last bit takes longer to reach.
    p.speed += cfg.accel * (1 - cfg.accelFalloff * speedPct) * dt;
  } else {
    p.speed -= cfg.coast * dt;
  }

  // Off the road (past the edge, on the sand) the bike can't go faster than a fraction of top speed.
  p.offRoad = Math.abs(p.x) > 1;
  if (p.offRoad) {
    const cap = max * cfg.offRoadMaxFraction;
    if (p.speed > cap) p.speed = Math.max(cap, p.speed - cfg.offRoadDecel * dt);
  }
  p.speed = clamp(p.speed, 0, max);
  speedPct = p.speed / max;

  // --- Steering ---
  // You can't turn a bike standing still: steering grows with speed up to steerFullAt.
  const authority = clamp(speedPct / cfg.steerFullAt, 0, 1);
  p.x += controls.steer * cfg.steer * authority * dt;

  // --- Curves push you outward ---
  // Like a real corner, the push grows with speed squared. A positive curve bends right, so it
  // pushes you left (negative x).
  const seg = Math.floor(p.z / track.segmentLength) % track.count;
  p.x -= track.curve[seg] * cfg.centrifugal * speedPct * speedPct * dt;
  p.x = clamp(p.x, -cfg.maxX, cfg.maxX);

  // --- Lean (visual only) ---
  // Ease toward the steering input. Leaning needs speed, so a parked bike stays upright.
  const targetLean = controls.steer * Math.min(1, authority * 1.2);
  p.lean += (targetLean - p.lean) * Math.min(1, cfg.leanRate * dt);

  return p.speed * dt;
}

// Moves a racer forward along the track by `move` world units. Only ever forward.
export function advanceRacer(racer, track, move) {
  racer.distance += move;
  racer.z = wrap(racer.z + move, track.length);
  racer.wheelSpin = (racer.wheelSpin + move * 0.002) % 1;
}
