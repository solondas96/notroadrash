import { CONFIG } from '../config.js';
import { drawCar } from './sprites.js';
import { screenPoint } from './scenery.js';

// Draws the cars in one visible segment. Called by renderRoad, in the same order as the scenery.
export function drawSegmentTraffic(ctx, seg, track, cam, cameraY, cars, bySegment) {
  const list = bySegment[seg.idx];
  if (list.length === 0) return;

  const { width: W, height: H, overscan: OVER } = CONFIG.screen;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-OVER, seg.clipY, W + 2 * OVER, H - seg.clipY);
  ctx.clip();

  for (const i of list) {
    const car = cars[i];
    const p = screenPoint(seg, track, cam, cameraY, car.z, car.x);
    if (!p) continue;
    const pxPerUnit = (CONFIG.camera.depth / p.dz) * (H / 2);
    drawCar(ctx, car, p.x, p.y, car.worldHeight * pxPerUnit);
  }

  ctx.restore();
}
