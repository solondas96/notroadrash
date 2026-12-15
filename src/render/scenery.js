import { CONFIG } from '../config.js';
import { NEAR_Z, project, roadHeightAt } from '../road.js';
import { lerp } from '../util.js';
import { drawSceneryObject } from './sprites.js';

// Where a point on the road appears on screen. The point sits at track position z, with a sideways
// offset x (road half-widths), inside segment `seg`.
// An object sits between its segment's two edges, so its road position comes from blending the
// edges by where it is in the segment. The blend happens on the road's world x, then the
// perspective projection is applied. Screen coordinates are never blended.
// Returns { x, y, dz } (dz = real distance from the camera), or null if it is too close.
export function screenPoint(seg, track, cam, cameraY, z, x) {
  const t = z / track.segmentLength - seg.idx;   // position within the segment, 0..1
  const dz = lerp(seg.dNear, seg.dFar, t);
  if (dz < NEAR_Z) return null;
  const worldX = lerp(seg.xNear, seg.xFar, t) + x * CONFIG.road.halfWidth - cam.x;
  const p = project(worldX, roadHeightAt(track, z), dz, cameraY);
  return { x: p.x, y: p.y, dz };
}

// Draws the roadside objects in one visible segment. Called by renderRoad.
export function drawSegmentScenery(ctx, seg, track, cam, cameraY) {
  const list = track.sceneryBySegment[seg.idx];
  if (list.length === 0) return;

  const { width: W, height: H, overscan: OVER } = CONFIG.screen;

  // Hills hide sprites: clip everything below this segment's clipY.
  ctx.save();
  ctx.beginPath();
  ctx.rect(-OVER, seg.clipY, W + 2 * OVER, H - seg.clipY);
  ctx.clip();

  for (const i of list) {
    const obj = track.scenery[i];
    const p = screenPoint(seg, track, cam, cameraY, obj.z, obj.x);
    if (!p) continue;
    // Pixels per world unit of height at this distance (the same factor the projection uses).
    const pxPerUnit = (CONFIG.camera.depth / p.dz) * (H / 2);
    drawSceneryObject(ctx, obj, p.x, p.y, obj.worldHeight * obj.scale * pxPerUnit);
  }

  ctx.restore();
}
