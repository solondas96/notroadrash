import { CONFIG } from './config.js';
import { seededRandom } from './util.js';

// Builds the track once at startup. The track is a loop of segments. Each segment has:
//   curve[i]  - how much the road bends at that segment (0 = straight, + bends right, - bends left)
//   height[i] - the road's world height at that segment (hills)
// Sections (straights, curves, hills) are placed randomly from a seed, so the layout is repeatable.
export function buildTrack() {
  const {
    seed, segmentCount, segmentLength,
    minSectionLength, maxSectionLength, maxCurve, maxHillHeight,
  } = CONFIG.road;

  const rng = seededRandom(seed);
  const curve = new Float32Array(segmentCount);
  const height = new Float32Array(segmentCount);

  let i = 0;
  let isFirst = true;
  while (i < segmentCount) {
    const wanted = minSectionLength + Math.floor(rng() * (maxSectionLength - minSectionLength + 1));
    const remaining = segmentCount - i;
    const truncated = wanted >= remaining; // the last section, cut short to close the loop
    const len = truncated ? remaining : wanted;

    // The first section and the truncated last one are always straight and flat, so the
    // start is easy to read and the loop joins up without a jump in height.
    let bend = 0;
    let rise = 0;
    if (!isFirst && !truncated) {
      const sign = rng() < 0.5 ? -1 : 1;
      if (rng() < 0.55) bend = sign * (0.2 + rng() * (maxCurve - 0.2));
      if (rng() < 0.4) rise = (0.4 + rng() * 0.6) * maxHillHeight;
    }

    for (let j = 0; j < len; j++) {
      // Curves ease in and out (sine shape) so bends don't start or stop abruptly.
      curve[i + j] = bend * Math.sin((Math.PI * (j + 0.5)) / len);
      // Hills rise and fall back to the same height (a smooth bump).
      height[i + j] = (rise * (1 - Math.cos((2 * Math.PI * j) / len))) / 2;
    }

    i += len;
    isFirst = false;
  }

  const scenery = buildScenery(curve, segmentCount, segmentLength);

  return {
    count: segmentCount,
    segmentLength,
    length: segmentCount * segmentLength, // world units in one lap
    curve,
    height,
    scenery: scenery.list,                 // every roadside object
    sceneryBySegment: scenery.bySegment,   // indexes into `scenery`, one list per segment
    maxSceneryLength: scenery.maxLength,   // longest solid object, for collision look-ahead
  };
}

// Roadside objects: cacti, rocks, road signs and bushes. Each object is:
//   z       world distance along the track, 0..length
//   x       sideways in road half-widths (|x| >= 1.25: always beside the road)
//   scale   a little size variation
// Warning signs go up a few segments before each sharp bend, on the outside of it.
function buildScenery(curve, count, segLen) {
  const cfg = CONFIG.scenery;
  // Its own generator, so changing the scenery doesn't change the road.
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

  const make = (type, seg, x, warning = false) => {
    const def = cfg.types[type];
    return {
      type,
      warning,
      z: (seg + rng()) * segLen,
      x,
      scale: 0.85 + rng() * 0.4,
      worldHeight: def.worldHeight,
      halfWidth: def.halfWidth,
      length: def.length,
      solid: def.solid,
    };
  };

  const list = [];

  // Random roadside objects. Density changes every 25 segments, so there are sparse and busy stretches.
  let patch = 1;
  for (let seg = cfg.clearSegments; seg < count; seg++) {
    if ((seg - cfg.clearSegments) % 25 === 0) patch = [0.3, 1, 1.8][Math.floor(rng() * 3)];
    if (rng() >= cfg.density * patch) continue;

    const side = rng() < 0.5 ? -1 : 1;
    const reach = rng() < cfg.reachChance;
    // Within reach (the player can ride out to |x| 2.4), or further out as decoration.
    const x = side * (reach ? 1.25 + rng() * 0.95 : 2.6 + rng() * 1.4);
    list.push(make(pickType(), seg, x));
  }

  // Warning signs, a few segments before each sharp bend starts.
  for (let i = 0; i < count; i++) {
    const sharp = Math.abs(curve[i]) > cfg.sharpBend;
    const wasSharp = Math.abs(curve[(i - 1 + count) % count]) > cfg.sharpBend;
    if (!sharp || wasSharp) continue;
    const seg = (i - cfg.warnLead + count) % count;
    if (seg < cfg.clearSegments) continue;
    const outside = curve[i] > 0 ? -1 : 1; // on a right bend the outside is the left edge
    list.push(make('sign', seg, outside * 1.35, true));
  }

  // Index by segment, so each frame only looks at the objects nearby.
  const bySegment = Array.from({ length: count }, () => []);
  list.forEach((obj, i) => bySegment[Math.floor(obj.z / segLen)].push(i));

  const maxLength = list.reduce((m, o) => (o.solid ? Math.max(m, o.length) : m), 0);
  return { list, bySegment, maxLength };
}
