import { CONFIG } from './config.js';
import { input } from './input.js';
import { startLoop } from './loop.js';
import { buildTrack } from './track.js';
import { renderRoad } from './road.js';
import { renderBackground } from './render/background.js';
import { drawBike, drawRider, drawDust } from './render/sprites.js';
import { drawSegmentScenery } from './render/scenery.js';
import { createPlayer, updatePlayer, advanceRacer } from './player.js';
import { resolveSceneryContact } from './collision.js';
import { updateRacerState } from './crash.js';
import { createCamera, followRacer, addShake, updateCamera, shakeOffset } from './camera.js';

// Entry point. M3: roadside scenery, collisions, crash and respawn.

const { width: W, height: H } = CONFIG.screen;
const { depth, height: camHeight } = CONFIG.camera;

// The bike is drawn at a fixed row on screen. A road point at distance z projects to
//   screenY = H/2 + depth * camHeight * (H/2) / z
// so solving for z gives the distance from the camera to the bike's contact point.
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
const cam = createCamera();
const bgState = { scroll: 0 };
const c = CONFIG.controls;

function update(dt) {
  if (player.state === 'riding') {
    const controls = {
      throttle: input.isDown(...c.throttle),
      brake: input.isDown(...c.brake),
      steer: (input.isDown(...c.right) ? 1 : 0) - (input.isDown(...c.left) ? 1 : 0),
    };
    const want = updatePlayer(player, track, controls, dt);
    const { move, crashed } = resolveSceneryContact(player, track, want);
    advanceRacer(player, track, move);

    if (crashed) {
      addShake(cam, CONFIG.crash.shake, CONFIG.crash.shakeSeconds);
    } else if (player.offRoad) {
      addShake(cam, CONFIG.player.shake * (player.speed / CONFIG.player.maxSpeed), 0.1);
    }
  }
  // Runs for every state: counts down invulnerability, and handles the crash timer and respawn.
  updateRacerState(player, dt);

  updateCamera(cam, dt);
  followRacer(cam, player, track.length, PLAYER_AHEAD);

  // The mountains and sun move with the bend. On a right bend (positive curve) they slide left.
  const segIndex = Math.floor(player.z / track.segmentLength) % track.count;
  bgState.scroll += track.curve[segIndex] * player.speed * dt * 0.01;

  input.endFrame();
}

// Draws the bike and rider. Blinks while invulnerable, and tumbles during a crash.
function drawRacer() {
  const blinkOff = player.invulnTime > 0 && Math.floor(player.invulnTime * 10) % 2 === 1;
  if (!blinkOff) {
    const tumble = player.state === 'crashed' ? Math.min(1, player.crashTime / CONFIG.crash.seconds) : 0;
    const pose = { lean: player.lean, treadPhase: player.wheelSpin, tumble };
    drawBike(ctx, W / 2, BIKE_Y, 2.2, pose);
    drawRider(ctx, W / 2, BIKE_Y, 2.2, pose);
  }
  // Dust only when off-road AND moving.
  const dusty = player.state === 'riding' && player.offRoad && player.speed > CONFIG.player.maxSpeed * 0.05;
  drawDust(ctx, W / 2, BIKE_Y, dusty ? 0.6 : 0);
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
  const status = player.state === 'crashed' ? '  CRASHED' : '';
  ctx.fillText(`speed ${kmh} km/h  fps ${fps}${status}`, 8, 16);
  ctx.fillText(`W/S throttle-brake   A/D steer`, 8, 28);
}

function render() {
  const shake = shakeOffset(cam);
  ctx.save();
  ctx.translate(shake.x, shake.y);

  renderBackground(ctx, bgState.scroll);
  renderRoad(ctx, track, cam, {
    bikeDistance: PLAYER_AHEAD,
    drawScenery: (c2, seg, cameraY) => drawSegmentScenery(c2, seg, track, cam, cameraY),
    drawBike: drawRacer,
  });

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
