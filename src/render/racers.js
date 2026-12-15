import { CONFIG } from '../config.js';
import { drawBike, drawRider } from './sprites.js';
import { screenPoint } from './scenery.js';
import { attackPose } from '../combat.js';

// The pose a racer is drawn in: lean, tread, crash tumble, wobble, attack and colours.
export function racerPose(r) {
  return {
    lean: r.lean,
    treadPhase: r.wheelSpin,
    tumble: r.state === 'crashed' ? Math.min(1, r.crashTime / CONFIG.crash.seconds) : 0,
    wobble: r.wobble,
    attack: attackPose(r),
    palette: r.palette,
  };
}

// A small health bar above a rival, shown once it has taken a hit.
function drawHealthBar(ctx, x, y, scale, racer) {
  if (racer.state !== 'riding' || racer.health >= racer.maxHealth) return;
  const w = 16 * scale;
  const h = Math.max(1, 2.5 * scale);
  const top = y - 60 * scale;
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - w / 2 - 0.5, top - 0.5, w + 1, h + 1);
  ctx.fillStyle = '#e04a3a';
  ctx.fillRect(x - w / 2, top, w * (racer.health / racer.maxHealth), h);
}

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
    const pose = racerPose(r);
    drawBike(ctx, p.x, p.y, scale, pose);
    drawRider(ctx, p.x, p.y, scale, pose);
    drawHealthBar(ctx, p.x, p.y, scale, r);
  }

  ctx.restore();
}
