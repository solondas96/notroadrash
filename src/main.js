import { CONFIG } from './config.js';
import { input } from './input.js';
import { startLoop } from './loop.js';
import { buildTrack } from './track.js';
import { renderRoad } from './road.js';
import { renderBackground } from './render/background.js';
import { drawBike, drawRider, drawDust } from './render/sprites.js';
import { drawSegmentScenery } from './render/scenery.js';
import { drawSegmentRivals, racerPose } from './render/racers.js';
import { drawSegmentTraffic } from './render/traffic.js';
import { drawPopups } from './render/effects.js';
import { drawTitle, drawCountdown, drawMessage, drawPaused, drawResults } from './render/overlay.js';
import { createRacer, driveRacer, advanceRacer } from './player.js';
import { resolveSceneryContact } from './collision.js';
import { updateRacerState } from './crash.js';
import { createRivals, updateRival, placeBehindPack, indexBySegment, racePosition } from './rival.js';
import { startAttack, reachSide, updateCombat, spawnPopups, updatePopups, popups } from './combat.js';
import { createTraffic, updateTraffic, resolveTrafficContact } from './traffic.js';
import { createCamera, followRacer, addShake, updateCamera, shakeOffset } from './camera.js';
import {
  createRace, beginCountdown, tickCountdown, tickMessage, flash,
  lapOf, markFinishes, buildResults, formatTime,
} from './race.js';

// Entry point. M7: the race flow. Title, countdown, a two-lap race, pause and results.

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
const GOAL = CONFIG.race.laps * track.length; // the player's distance at the finish line
const race = createRace();
const bgState = { scroll: 0 };
const c = CONFIG.controls;

// The world: everything on the track. Rebuilt for each race.
let player, rivals, traffic, cam, rivalsBySegment, trafficBySegment;

function resetWorld() {
  player = createRacer();
  rivals = createRivals(track);
  traffic = createTraffic(track);
  cam = createCamera();
  rivalsBySegment = indexBySegment(rivals, track);
  trafficBySegment = indexBySegment(traffic, track);
}
resetWorld();

// One step of racing: controls, movement, contact, combat and finish checks.
function stepRace(dt) {
  const racers = [player, ...rivals];

  if (player.state === 'riding') {
    // Attacks: J punches left, K punches right, L kicks toward the nearest racer it can reach.
    if (input.wasPressed(...c.punchLeft)) startAttack(player, 'punch', -1);
    if (input.wasPressed(...c.punchRight)) startAttack(player, 'punch', 1);
    if (input.wasPressed(...c.kick)) startAttack(player, 'kick', reachSide(player, racers, 'kick', track.length) ?? 1);

    const controls = {
      throttle: input.isDown(...c.throttle),
      brake: input.isDown(...c.brake),
      steer: (input.isDown(...c.right) ? 1 : 0) - (input.isDown(...c.left) ? 1 : 0),
    };
    const want = driveRacer(player, track, controls, dt);
    const { move, crashed } = resolveSceneryContact(player, track, want);
    const car = resolveTrafficContact(player, traffic, track, move, dt);
    advanceRacer(player, track, move);

    if (crashed || car.crashed) {
      addShake(cam, CONFIG.crash.shake, CONFIG.crash.shakeSeconds);
      flash(race, 'CRASH!');
    } else if (player.offRoad) {
      addShake(cam, CONFIG.player.shake * (player.speed / CONFIG.player.maxSpeed), 0.1);
    }
  }
  // Runs for every state: counts down invulnerability, and handles the crash timer and respawn.
  updateRacerState(player, dt);

  // The rivals drive themselves, attack when they can, and respawn at the back of the pack.
  for (const rival of rivals) {
    if (rival.state === 'riding') {
      const want = updateRival(rival, track, player, racers, traffic, dt);
      const { move } = resolveSceneryContact(rival, track, want);
      resolveTrafficContact(rival, traffic, track, move, dt);
      advanceRacer(rival, track, move);
    }
    updateRacerState(rival, dt, (r) => placeBehindPack(r, racers, track));
  }

  updateTraffic(traffic, track, dt);
  trafficBySegment = indexBySegment(traffic, track);

  // Punches and kicks land. Hits on the player shake the screen and show a popup.
  const events = updateCombat(racers, track, dt);
  for (const e of events) {
    if (e.target === player || e.attacker === player) {
      addShake(cam, e.crashed ? CONFIG.crash.shake : 3, 0.15);
    }
  }
  spawnPopups(events, player, W / 2, BIKE_Y - 70);
  updatePopups(dt);

  rivalsBySegment = indexBySegment(rivals, track);

  updateCamera(cam, dt);
  followRacer(cam, player, track.length, PLAYER_AHEAD);

  // The mountains and sun move with the bend. On a right bend (positive curve) they slide left.
  const segIndex = Math.floor(player.z / track.segmentLength) % track.count;
  bgState.scroll += track.curve[segIndex] * player.speed * dt * 0.01;

  // Race progress: laps, the final-lap message, and the finish.
  race.time += dt;
  const lap = lapOf(player.distance, track.length);
  if (lap > race.lap) {
    race.lap = lap;
    if (lap === CONFIG.race.laps) flash(race, 'FINAL LAP');
  }
  markFinishes(racers, race, GOAL);
  if (player.finishTime !== null) {
    flash(race, 'FINISH!');
    race.results = buildResults(racers);
    race.phase = 'results';
  }
}

function update(dt) {
  switch (race.phase) {
    case 'title':
    case 'results':
      if (input.wasPressed(...c.confirm)) {
        resetWorld();
        beginCountdown(race);
      }
      break;
    case 'countdown':
      tickCountdown(race, dt); // the world was set up before the countdown, so the race just begins
      break;
    case 'paused':
      if (input.wasPressed(...c.pause)) race.phase = 'race';
      break;
    case 'race':
      if (input.wasPressed(...c.pause)) {
        race.phase = 'paused';
      } else {
        stepRace(dt);
      }
      break;
  }
  tickMessage(race, dt);
  input.endFrame();
}

// Draws the bike and rider. Blinks while invulnerable, and tumbles during a crash.
function drawPlayer() {
  const blinkOff = player.invulnTime > 0 && Math.floor(player.invulnTime * 10) % 2 === 1;
  if (!blinkOff) {
    const pose = racerPose(player);
    drawBike(ctx, W / 2, BIKE_Y, 2.2, pose);
    drawRider(ctx, W / 2, BIKE_Y, 2.2, pose);
  }
  // Dust only when off-road AND moving.
  const dusty = player.state === 'riding' && player.offRoad && player.speed > CONFIG.player.maxSpeed * 0.05;
  drawDust(ctx, W / 2, BIKE_Y, dusty ? 0.6 : 0);
}

// Each visible segment draws its scenery, traffic and rivals in it, then the road moves on.
function drawSegment(c2, seg, cameraY) {
  drawSegmentScenery(c2, seg, track, cam, cameraY);
  drawSegmentTraffic(c2, seg, track, cam, cameraY, traffic, trafficBySegment);
  drawSegmentRivals(c2, seg, track, cam, cameraY, rivals, rivalsBySegment, PLAYER_AHEAD);
}

// --- HUD: position, lap, race time, speed and health ---
let frameCount = 0;
let fps = 0;
let fpsTimer = performance.now();

function drawHud() {
  const kmh = Math.round(player.speed * CONFIG.speedToKmh);
  const pos = racePosition(player, rivals);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(4, 4, 232, 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 10px monospace';
  ctx.fillText(`P${pos}/${rivals.length + 1}   LAP ${race.lap}/${CONFIG.race.laps}   ${formatTime(race.time)}`, 8, 16);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(4, H - 22, 200, 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = '10px monospace';
  const status = player.state === 'crashed' ? '  CRASHED' : '';
  ctx.fillText(`${kmh} km/h   HP ${Math.round(player.health)}${status}`, 8, H - 9);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fillRect(W - 62, 4, 58, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`fps ${fps}`, W - 56, 14);
}

function render() {
  const shake = shakeOffset(cam);
  ctx.save();
  ctx.translate(shake.x, shake.y);

  renderBackground(ctx, bgState.scroll);
  renderRoad(ctx, track, cam, {
    bikeDistance: PLAYER_AHEAD,
    drawScenery: drawSegment,
    drawBike: drawPlayer,
  });
  drawPopups(ctx, popups);

  ctx.restore();

  switch (race.phase) {
    case 'title':
      drawTitle(ctx, W, H);
      break;
    case 'countdown':
      drawCountdown(ctx, W, H, Math.max(1, Math.ceil(race.countdown)));
      drawMessage(ctx, W, race.message, race.messageTime);
      break;
    case 'race':
      drawHud();
      drawMessage(ctx, W, race.message, race.messageTime);
      break;
    case 'paused':
      drawHud();
      drawPaused(ctx, W, H);
      break;
    case 'results':
      drawResults(ctx, W, H, race.results);
      break;
  }

  frameCount++;
  const now = performance.now();
  if (now - fpsTimer >= 1000) {
    fps = frameCount;
    frameCount = 0;
    fpsTimer = now;
  }
}

startLoop(update, render);
