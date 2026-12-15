import { CONFIG } from './config.js';
import { wrap } from './util.js';
import { crashRacer } from './crash.js';

// Scenery collisions. Everything is measured with the racer's own z and x (never the camera).

// Finds the first solid object the racer would reach while moving `want` units forward.
// Looks at every segment the move could touch, including across the lap wrap.
// Returns how far the racer can go before the object, and the object hit (or null).
export function sweepScenery(racer, track, want) {
  const segLen = track.segmentLength;
  const N = track.count;
  const from = racer.z;
  const pad = track.maxSceneryLength;
  const s0 = Math.floor((from - pad) / segLen);
  const s1 = Math.floor((from + want + pad) / segLen);

  let hit = null;
  let hitDist = Infinity;
  for (let s = s0; s <= s1; s++) {
    for (const i of track.sceneryBySegment[((s % N) + N) % N]) {
      const obj = track.scenery[i];
      if (!obj.solid) continue;
      if (Math.abs(racer.x - obj.x) >= obj.halfWidth + racer.hitHalfWidth) continue;
      // Distance forward from the racer to the object's near edge.
      const d = wrap(obj.z - obj.length / 2 - from, track.length);
      if (d <= want && d < hitDist) {
        hit = obj;
        hitDist = d;
      }
    }
  }
  return { move: hit ? hitDist : want, hit };
}

// Decides what a scenery contact does, and returns how far the racer actually moves.
//   Fast contact: crash.
//   Slow contact: stop just before the object and drop to a crawl, so the racer can steer clear.
//   Invulnerable: pass straight through.
export function resolveSceneryContact(racer, track, want) {
  if (racer.invulnTime > 0) return { move: want, crashed: false };

  const { move, hit } = sweepScenery(racer, track, want);
  if (!hit) return { move: want, crashed: false };

  if (racer.speed >= CONFIG.scenery.crashSpeed) {
    crashRacer(racer);
    return { move, crashed: true };
  }

  // The crawl speed still gives steering authority, so the racer is never stuck.
  racer.speed = Math.min(racer.speed, racer.maxSpeed * CONFIG.scenery.bumpSpeed);
  return { move, crashed: false };
}
