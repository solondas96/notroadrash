import { CONFIG } from './config.js';
import { crashRacer } from './crash.js';
import { lerp, seededRandom, wrap } from './util.js';

// Traffic: cars on the road. Cars going your way sit in the right lane, oncoming cars in the left.
// Touching a car at speed crashes you. A light touch slows you down and pushes you sideways.

const cfg = CONFIG.traffic;

// Distance from `from` to `to` along the lap, from -L/2 to +L/2.
function lapGap(from, to, L) {
  return wrap(to - from + L / 2, L) - L / 2;
}

export function createTraffic(track) {
  // Its own generator, so changing the traffic doesn't change the road or the scenery.
  const rng = seededRandom(cfg.seed);
  const names = Object.keys(cfg.types);
  const totalWeight = names.reduce((sum, n) => sum + cfg.types[n].weight, 0);
  const pickType = () => {
    let r = rng() * totalWeight;
    for (const n of names) {
      r -= cfg.types[n].weight;
      if (r < 0) return n;
    }
    return names[names.length - 1];
  };

  const cars = [];
  for (let seg = cfg.clearSegments; seg < track.count; seg++) {
    if (rng() >= cfg.density) continue;

    const type = pickType();
    const def = cfg.types[type];
    const oncoming = rng() < 0.5;
    const [lo, hi] = oncoming ? cfg.oncomingSpeed : cfg.sameSpeed;
    cars.push({
      type,
      color: cfg.colors[Math.floor(rng() * cfg.colors.length)],
      z: (seg + rng()) * track.segmentLength,
      x: oncoming ? cfg.oncomingLane : cfg.sameLane,
      dir: oncoming ? -1 : 1,                                  // +1 with the racers, -1 oncoming
      speed: CONFIG.player.maxSpeed * lerp(lo, hi, rng()),
      oncoming,
      length: def.length,
      halfLength: def.length / 2,
      halfWidth: def.halfWidth,
      worldHeight: def.worldHeight,
    });
  }
  return cars;
}

// Moves every car along the track. Called once per frame, after the racers have moved.
export function updateTraffic(cars, track, dt) {
  for (const car of cars) {
    car.z = wrap(car.z + car.dir * car.speed * dt, track.length);
  }
}

// Checks one racer against the cars, for the step it is about to take (`move` units forward).
// Call before the racer moves and before the cars move. Returns { crashed, grazed }.
export function resolveTrafficContact(racer, cars, track, move, dt) {
  racer.grazeCooldown = Math.max(0, (racer.grazeCooldown || 0) - dt);
  if (racer.state !== 'riding' || racer.invulnTime > 0) return { crashed: false, grazed: false };

  for (const car of cars) {
    if (Math.abs(racer.x - car.x) >= car.halfWidth + racer.hitHalfWidth) continue;

    // The car's position relative to the racer, at the start and end of this step. Checking both
    // ends means a fast step can't jump over a car.
    const rel0 = lapGap(racer.z, car.z, track.length);
    const rel1 = rel0 + car.dir * car.speed * dt - move;
    if (Math.max(rel0, rel1) < -car.halfLength || Math.min(rel0, rel1) > car.halfLength) continue;

    if (racer.speed >= cfg.crashSpeed) {
      crashRacer(racer);
      return { crashed: true, grazed: false, car };
    }
    if (racer.grazeCooldown === 0) {
      racer.speed *= cfg.grazeSlow;
      racer.x += Math.sign(racer.x - car.x || 1) * cfg.grazePush;
      racer.grazeCooldown = cfg.grazeCooldown;
      return { crashed: false, grazed: true, car };
    }
  }
  return { crashed: false, grazed: false };
}
