import { CONFIG } from '../config.js';
import { NEAR_Z, project, roadHeightAt } from '../road.js';
import { lerp } from '../util.js';
import { drawSceneryObject } from './sprites.js';

// Places roadside objects on screen. Called by renderRoad for each visible segment.
// An object sits between its segment's two edges, so its road position comes from blending the
// edges by where it is in the segment. The blend happens on the road's world x, then the
// perspective projection is applied. Screen coordinates are never blended.
export function drawSegmentScenery(ctx, seg, track, cam, cameraY) {
  const list = track.sceneryBySegment[seg.idx];
  if (list.length === 0) return;

  const { width: W, height: H, overscan: OVER } = CONFIG.screen;
  const segLen = track.segmentLength;

  // Hills hide sprites: clip everything below this segment's clipY.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-OVER, seg.clipY, W + 2 * OVER, H - seg.clipY);
  ctx.clip();

  for (const i of list) {
    const obj = track.scenery[i];
    const t = obj.z / segLen - seg.idx;          // position within the segment, 0..1

    const dz = lerp(seg.dNear, seg.dFar, t);     // real distance from the camera
    if (dz < NEAR_Z) continue;

    const worldX = lerp(seg.xNear, seg.xFar, t) + obj.x * CONFIG.road.halfWidth - cam.x;
    const worldY = roadHeightAt(track, obj.z);
    const p = project(worldX, worldY, dz, cameraY);

    // Pixels per world unit of height at this distance (the same factor the projection uses).
    const pxPerUnit = (CONFIG.camera.depth / dz) * (H / 2);
    drawSceneryObject(ctx, obj, p.x, p.y, obj.worldHeight * obj.scale * pxPerUnit);
  }

  ctx.restore();
}
