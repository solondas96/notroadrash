import { CONFIG } from '../config.js';
import { drawBike, drawRider } from './sprites.js';
import { screenPoint } from './scenery.js';

// Draws the AI rivals in the road, in the same painting order as the scenery.
export function drawSegmentRivals(ctx, seg, track, cam, cameraY, rivals, bySegment, playerAhead) {
  const list = bySegment[seg.idx];
  if (list.length === 0) return;

  const { width: W, height: H, overscan: OVER } = CONFIG.screen;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-OVER, seg.clipY, W + 2 * OVER, H - seg.clipY);
  ctx.clip();

  for (const i of list) {
    const r = rivals[i];
    const p = screenPoint(seg, track, cam, cameraY, r.z, r.x);
    if (!p) continue;

    // The same size as the player's bike at the player's distance, shrunk with distance.
    const scale = 2.2 * playerAhead / p.dz;
    const pose = {
      lean: r.lean,
      treadPhase: r.wheelSpin,
      tumble: r.state === 'crashed' ? Math.min(1, r.crashTime / CONFIG.crash.seconds) : 0,
      palette: r.palette,
    };
    drawBike(ctx, p.x, p.y, scale, pose);
    drawRider(ctx, p.x, p.y, scale, pose);
  }

  ctx.restore();
}
