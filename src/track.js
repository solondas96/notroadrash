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

  return {
    count: segmentCount,
    segmentLength,
    length: segmentCount * segmentLength, // world units in one lap
    curve,
    height,
  };
}
