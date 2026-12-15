import { CONFIG } from './config.js';
import { clamp, wrap } from './util.js';

// The player's bike.
//   z         position on the track, world units (wraps every lap)
//   distance  total distance travelled, never wrapped
//   x      sideways position in road half-widths: 0 = centre, -1/+1 = road edges
//   speed  world units per second
//   lean   -1 (full left) .. +1 (full right), eased toward the steering input
export function createPlayer() {
  return {
    z: 0,
    distance: 0,
    x: 0,
    speed: 0,
    lean: 0,
    offRoad: false,
    wheelSpin: 0, // rear tyre animation phase
  };
}

// controls: { throttle: bool, brake: bool, steer: -1 | 0 | 1 }
export function updatePlayer(p, track, controls, dt) {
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
  // Like a real corner, the push grows with speed squared (v^2 / r). A positive curve bends
  // right, so it pushes you left (negative x). At top speed on the sharpest bends this is
  // about as strong as full steering, so you have to ease off to hold the line.
  const seg = Math.floor(p.z / track.segmentLength) % track.count;
  p.x -= track.curve[seg] * cfg.centrifugal * speedPct * speedPct * dt;

  p.x = clamp(p.x, -cfg.maxX, cfg.maxX);

  // --- Lean (visual only) ---
  // Ease toward the steering input. Leaning needs speed, so a parked bike stays upright.
  const targetLean = controls.steer * Math.min(1, authority * 1.2);
  p.lean += (targetLean - p.lean) * Math.min(1, cfg.leanRate * dt);

  // --- Move forward ---
  p.distance += p.speed * dt;
  p.z = wrap(p.z + p.speed * dt, track.length);
  p.wheelSpin = (p.wheelSpin + p.speed * dt * 0.002) % 1; // tread phase, 0..1
}
