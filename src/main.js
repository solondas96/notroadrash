import { CONFIG } from './config.js';
import { input } from './input.js';
import { startLoop } from './loop.js';
import { buildTrack } from './track.js';
import { renderRoad } from './road.js';
import { renderBackground } from './render/background.js';
import { drawPlayerBike, drawDust } from './render/sprites.js';
import { createPlayer, updatePlayer } from './player.js';

// Entry point. M2: the player's bike. Steer, throttle, brake, drift on curves and slow off-road.

const { width: W, height: H } = CONFIG.screen;

// --- Canvas setup: fixed internal resolution, scaled to fit with crisp pixels ---
const canvas = document.getElementById('game');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;

function fitToWindow() {
  const fit = Math.min(window.innerWidth / W, window.innerHeight / H);
  // Whole-number scaling keeps pixels sharp. Only drop to fractions when the window is too small.
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitToWindow);
fitToWindow();

// --- Game state ---
const track = buildTrack();
const player = createPlayer();
const cam = { z: 0, x: 0, height: CONFIG.camera.height };
const bgState = { scroll: 0 };
const c = CONFIG.controls;
let shakeTime = 0;  // seconds of camera shake left
let shakeAmount = 0;

function update(dt) {
  const controls = {
    throttle: input.isDown(...c.throttle),
    brake: input.isDown(...c.brake),
    steer: (input.isDown(...c.right) ? 1 : 0) - (input.isDown(...c.left) ? 1 : 0),
  };
  updatePlayer(player, track, controls, dt);

  // The camera follows the bike: the same position and lateral offset.
  cam.z = player.z;
  cam.x = player.x * CONFIG.road.halfWidth;

  // Off-road shake, and the mountains drift opposite to the bend under the bike.
  if (player.offRoad) {
    shakeTime = 0.1;
    shakeAmount = CONFIG.player.shake * (player.speed / CONFIG.player.maxSpeed);
  }
  shakeTime = Math.max(0, shakeTime - dt);

  const segIndex = Math.floor(player.z / track.segmentLength) % track.count;
  bgState.scroll -= track.curve[segIndex] * player.speed * dt * 0.01;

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
  // Shake the whole frame a little when riding off the road.
  const shake = shakeTime > 0 ? (Math.random() - 0.5) * 2 * shakeAmount : 0;
  ctx.save();
  ctx.translate(shake, shake * 0.5);

  renderBackground(ctx, bgState.scroll);
  renderRoad(ctx, track, cam);

  // The bike sits at the bottom middle of the screen. Its x follows the lateral position.
  const bikeX = W / 2 + player.x * (W * 0.25);
  const bikeY = H - 24;
  drawPlayerBike(ctx, bikeX, bikeY, 2.2, player.lean, player.wheelSpin);
  drawDust(ctx, bikeX, bikeY, player.offRoad ? 0.6 : 0);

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
