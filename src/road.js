import { CONFIG } from './config.js';
import { lerp } from './util.js';

// Pseudo-3D road: the classic segment-projection technique.
//
// 1. Walk the segments ahead of the camera, from near to far. For each one, work out where its
//    two edges (near and far) land on the screen. This is the "projection".
// 2. Hills hide what is behind them: while walking near to far, remember the highest edge so far
//    ("clipY"). A farther segment whose top edge is below that line is hidden.
// 3. Paint the visible segments from far to near, so nearer ground covers farther ground.

const { width: W, height: H, overscan: OVER } = CONFIG.screen;

// Edges closer than this (world units) are clamped. This avoids dividing by ~0, which would
// make a huge, broken polygon. Anything this close is below the bottom of the screen anyway.
export const NEAR_Z = 50;

// layers lets the caller draw things in the right place in the road's painting order:
//   bikeDistance                    distance from the camera to the bike
//   drawScenery(ctx, seg, cameraY)  called after each visible segment, for objects in that segment
//   drawBike()                      called once, right after the segment the bike is in
export function renderRoad(ctx, track, cam, layers) {
  const { segmentLength: segLen } = track;
  const { drawDistance, height: camHeight } = CONFIG.camera;
  const N = track.count;

  // Which segment the camera is on.
  const base = Math.floor(cam.z / segLen);
  // The camera's height follows the road under the racer (cam.groundZ), plus its own height.
  const cameraY = roadHeightAt(track, cam.groundZ) + camHeight;

  // 1. Project each segment, near to far.
  // roadX is the sideways position of the road centre at the current edge. Each segment adds the
  // accumulated curve (slope), so the road bends more the further away it is.
  const segs = new Array(drawDistance);
  let roadX = 0;
  let slope = 0;
  for (let n = 0; n < drawDistance; n++) {
    const k = base + n;          // unwrapped segment number, so edges keep growing forward
    const idx = k % N;           // which segment of the loop it is

    const dNear = k * segLen - cam.z;
    const dFar = (k + 1) * segLen - cam.z;
    const nearZ = Math.max(dNear, NEAR_Z);
    const farZ = Math.max(dFar, NEAR_Z);

    const xNear = roadX;
    roadX += slope;
    const xFar = roadX;
    slope += track.curve[idx];

    // cam.x moves the view sideways across the road (the racer's lateral position).
    const p1 = project(xNear - cam.x, track.height[idx], nearZ, cameraY);
    const p2 = project(xFar - cam.x, track.height[(k + 1) % N], farZ, cameraY);
    segs[n] = {
      p1, p2, idx, visible: false, clipY: H,
      xNear, xFar,   // road centre x at each edge, before the camera offset (for scenery)
      dNear, dFar,   // real distance from the camera to each edge, unclamped (for scenery)
    };
  }

  // 2. Hill clipping: near to far, keep the highest edge seen so far. Each segment also records
  // that line (clipY), so sprites in it can be clipped the same way.
  let clipY = H;
  for (let n = 0; n < drawDistance; n++) {
    const s = segs[n];
    s.clipY = clipY;
    if (s.p2.y < clipY) {
      s.visible = true;
      clipY = s.p2.y;
    }
  }

  // 3. Paint far to near. Each segment's objects are painted right after its ground, so nearer
  // ground covers them. The bike goes in after the segment it is in, and before the nearer ones.
  let bikeDrawn = false;
  for (let n = drawDistance - 1; n >= 0; n--) {
    const s = segs[n];
    if (s.visible) {
      drawSegment(ctx, s.p1, s.p2, s.idx);
      layers.drawScenery(ctx, s, cameraY);
    }
    if (!bikeDrawn && s.dNear <= layers.bikeDistance) {
      layers.drawBike();
      bikeDrawn = true;
    }
  }
}

// The road's height at any distance z along the track, blended between segment edges.
export function roadHeightAt(track, z) {
  const N = track.count;
  const i = Math.floor(z / track.segmentLength);
  const pct = z / track.segmentLength - i;
  return lerp(track.height[((i % N) + N) % N], track.height[(((i + 1) % N) + N) % N], pct);
}

// Turn one world point into screen coordinates.
//   worldX  sideways, relative to the camera
//   worldY  height of the point
//   z       distance ahead of the camera
//   cameraY the camera's absolute height
// Returns x (screen), y (screen, down is +), and w (the road's half width on screen).
export function project(worldX, worldY, z, cameraY) {
  const scale = CONFIG.camera.depth / z; // things further away shrink
  return {
    x: W / 2 + scale * worldX * (W / 2),
    // Rounded so neighbouring bands share exact edges (no sandy hairlines between them).
    y: Math.round(H / 2 - scale * (worldY - cameraY) * (H / 2)), // higher than the camera = smaller y
    w: scale * CONFIG.road.halfWidth * (W / 2),
  };
}

// Fill one horizontal band between two edges. Each edge has a left and right x, and a y.
function fillBand(ctx, color, nearL, nearR, nearY, farL, farR, farY) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(farL, farY);
  ctx.lineTo(farR, farY);
  ctx.lineTo(nearR, nearY);
  ctx.lineTo(nearL, nearY);
  ctx.closePath();
  ctx.fill();
}

// Draw one segment: grass, rumble strips, road and a centre line, in alternating colours.
// Every 3 segments the stripe flips, which gives a sense of speed.
function drawSegment(ctx, p1, p2, idx) {
  const c = CONFIG.colors;
  const { rumbleWidth, laneWidth } = CONFIG.road;
  const light = Math.floor(idx / 3) % 2 === 0;

  // Grass, full width plus the overscan, so shaking never shows an edge.
  fillBand(ctx, light ? c.grassLight : c.grassDark, -OVER, W + OVER, p1.y, -OVER, W + OVER, p2.y);

  // Rumble strips just outside the road edges.
  const r1 = p1.w * rumbleWidth;
  const r2 = p2.w * rumbleWidth;
  const rumble = light ? c.rumbleLight : c.rumbleDark;
  fillBand(ctx, rumble,
    p1.x - p1.w - r1, p1.x - p1.w, p1.y,
    p2.x - p2.w - r2, p2.x - p2.w, p2.y);
  fillBand(ctx, rumble,
    p1.x + p1.w, p1.x + p1.w + r1, p1.y,
    p2.x + p2.w, p2.x + p2.w + r2, p2.y);

  // Road surface.
  fillBand(ctx, light ? c.roadLight : c.roadDark,
    p1.x - p1.w, p1.x + p1.w, p1.y,
    p2.x - p2.w, p2.x + p2.w, p2.y);

  // Centre line, dashed (only on the light stripes).
  if (light) {
    const l1 = p1.w * laneWidth;
    const l2 = p2.w * laneWidth;
    fillBand(ctx, c.lane,
      p1.x - l1, p1.x + l1, p1.y,
      p2.x - l2, p2.x + l2, p2.y);
  }
}
