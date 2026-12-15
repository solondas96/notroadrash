import { CONFIG } from './config.js';
import { input } from './input.js';
import { startLoop } from './loop.js';
import { buildTrack } from './track.js';
import { renderRoad } from './road.js';
import { renderBackground } from './render/background.js';
import { drawPlayerBike, drawDust } from './render/sprites.js';
import { createPlayer, updatePlayer } from './player.js';
import { wrap } from './util.js';

// Entry point. M2 fixes: the bike sits at the right place on the track, and the camera follows it.

const { width: W, height: H } = CONFIG.screen;
const { depth, height: camHeight } = CONFIG.camera;

// The bike is drawn at a fixed row on screen. A road point at distance z projects to
//   screenY = H/2 + depth * camHeight * (H/2) / z
// so solving for z gives the distance from the camera to the bike's contact point.
// The camera is placed that far behind the bike's real position.
const BIKE_Y = H - CONFIG.player.bikeBottom;
const PLAYER_AHEAD = (depth * camHeight * (H / 2)) / (BIKE_Y - H / 2);

// --- Canvas setup: fixed internal resolution, scaled to fit the window (keeps 16:9) ---
const canvas = document.getElementById('game');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

function fitToWindow() {
  // Scale to the largest size that fits, without rounding down to whole pixels.
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${H * scale}px`;
}
window.addEventListener('resize', fitToWindow);
fitToWindow();

// --- Game state ---
const track = buildTrack();
const player = createPlayer();
const cam = { z: 0, groundZ: 0, x: 0, height: camHeight };
const bgState = { scroll: 0 };
const c = CONFIG.controls;
let shakeTime = 0;   // seconds of camera shake left
let shakeAmount = 0;

function update(dt) {
  const controls = {
    throttle: input.isDown(...c.throttle),
    brake: input.isDown(...c.brake),
    steer: (input.isDown(...c.right) ? 1 : 0) - (input.isDown(...c.left) ? 1 : 0),
  };
  updatePlayer(player, track, controls, dt);

  // The camera sits PLAYER_AHEAD behind the bike, so the bike appears at the bottom of the screen.
  cam.z = wrap(player.z - PLAYER_AHEAD, track.length);
  // The camera's height follows the road under the bike, so the tyres stay on the road over hills.
  cam.groundZ = player.z;
  cam.x = player.x * CONFIG.road.halfWidth;

  if (player.offRoad) {
    shakeTime = 0.1;
    shakeAmount = CONFIG.player.shake * (player.speed / CONFIG.player.maxSpeed);
  }
  shakeTime = Math.max(0, shakeTime - dt);

  // The mountains and sun move with the bend. On a right bend (positive curve) they slide left.
  const segIndex = Math.floor(player.z / track.segmentLength) % track.count;
  bgState.scroll += track.curve[segIndex] * player.speed * dt * 0.01;

  input.endFrame();
}

// --- HUD (temporary, plain text. A proper HUD arrives in M8.) ---
let frameCount = 0;
let fps = 0;
let fpsTimer = performance.now();

function drawHud() {
  const kmh = Math.round(player.speed * CONFIG.speedToKmh);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(4, 4, 200, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = '10px monospace';
  ctx.fillText(`speed ${kmh} km/h  fps ${fps}`, 8, 16);
  ctx.fillText(`W/S throttle-brake   A/D steer`, 8, 28);
}

function render() {
  // Whole pixels only: fractional offsets bring back the seams between road bands.
  const shakeX = shakeTime > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeAmount) : 0;
  const shakeY = shakeTime > 0 ? Math.round((Math.random() - 0.5) * 2 * shakeAmount * 0.5) : 0;
  ctx.save();
  ctx.translate(shakeX, shakeY);

  renderBackground(ctx, bgState.scroll);
  renderRoad(ctx, track, cam);

  // The bike stays in the middle of the screen. Its lateral position is shown by the camera,
  // so the bike touches the road edge on screen exactly when player.x is +/-1.
  const bikeX = W / 2;
  drawPlayerBike(ctx, bikeX, BIKE_Y, 2.2, player.lean, player.wheelSpin);

  // Dust only when off-road AND moving.
  const dusty = player.offRoad && player.speed > CONFIG.player.maxSpeed * 0.05;
  drawDust(ctx, bikeX, BIKE_Y, dusty ? 0.6 : 0);

  ctx.restore();
  drawHud();

  frameCount++;
  const now = performance.now();
  if (now - fpsTimer >= 1000) {
    fps = frameCount;
    frameCount = 0;
    fpsTimer = now;
  }
}

startLoop(update, render);
