import { CONFIG } from '../config.js';
import { lerp, seededRandom, wrap } from '../util.js';

// Dusk sky, a sun near the horizon, and two layers of mountains that scroll sideways.
// The sky sits behind the road, so the horizon is where the road meets it.

const { width: W, height: H } = CONFIG.screen;
const HORIZON = H / 2; // the road's vanishing point sits at the screen's middle line
const OVER = CONFIG.screen.overscan; // drawn past the edges, so shaking never exposes a gap

// Mountain ridges: a list of random peak heights (in pixels), repeated across the screen.
const CELL_W = 90; // pixels per mountain cell
function makeRidge(seed, count, amplitude) {
  const rng = seededRandom(seed);
  const raw = Array.from({ length: count }, () => rng() * amplitude);
  // Smooth the random values so the peaks look like hills, not spikes.
  return raw.map((_, i) => (raw[i] + raw[(i + 1) % count] + raw[(i + count - 1) % count]) / 3);
}
const FAR_RIDGE = makeRidge(4242, 64, 60);
const NEAR_RIDGE = makeRidge(777, 64, 34);

// scroll: horizontal offset in pixels. The caller moves it as the road bends.
export function renderBackground(ctx, scroll) {
  const c = CONFIG.colors;

  // Sky gradient, from the top of the screen down to the horizon.
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
  sky.addColorStop(0, c.skyTop);
  sky.addColorStop(0.45, c.skyMid);
  sky.addColorStop(1, c.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(-OVER, -OVER, W + 2 * OVER, HORIZON + 1 + OVER);

  drawSun(ctx, scroll);
  drawRidge(ctx, FAR_RIDGE, c.mountainFar, scroll * 0.4);
  drawRidge(ctx, NEAR_RIDGE, c.mountainNear, scroll * 0.8);

  // Ground colour under the horizon. The road and grass cover this, but it stops gaps showing.
  ctx.fillStyle = c.grassLight;
  ctx.fillRect(-OVER, HORIZON, W + 2 * OVER, H - HORIZON + OVER);
}

function drawSun(ctx, scroll) {
  const c = CONFIG.colors;
  // Wrap the sun's x so it keeps coming back as the road bends.
  const sunX = wrap(W * 0.7 - scroll * 0.5, W);
  const sunY = HORIZON - 16;

  for (const x of [sunX - W, sunX, sunX + W]) {
    // Soft glow behind the disc.
    const glow = ctx.createRadialGradient(x, sunY, 4, x, sunY, 70);
    glow.addColorStop(0, c.sunGlow);
    glow.addColorStop(1, 'rgba(255, 190, 110, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 70, sunY - 70, 140, 140);

    // The disc itself, clipped at the horizon so it looks like it is setting.
    ctx.save();
    ctx.beginPath();
    ctx.rect(-OVER, -OVER, W + 2 * OVER, HORIZON + OVER);
    ctx.clip();
    ctx.fillStyle = c.sun;
    ctx.beginPath();
    ctx.arc(x, sunY, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Draws a silhouette of mountains along the horizon. ridge holds peak heights in pixels.
function drawRidge(ctx, ridge, color, scroll) {
  const count = ridge.length;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-OVER, HORIZON);
  for (let x = -OVER; x <= W + OVER; x += 4) {
    const cell = (x + scroll) / CELL_W;
    const i = Math.floor(cell);
    const f = cell - i;
    const a = ridge[wrap(i, count)];
    const b = ridge[wrap(i + 1, count)];
    // Smoothstep between the two peak heights.
    const t = f * f * (3 - 2 * f);
    ctx.lineTo(x, HORIZON - lerp(a, b, t));
  }
  ctx.lineTo(W + OVER, HORIZON);
  ctx.closePath();
  ctx.fill();
}
