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
import * as sound from './audio.js';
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

// Entry point. M8: sound, a cleaner HUD and the final tuning pass.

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
let countdownBeep = null; // the last second the countdown beeped for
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

    if (car.grazed) sound.graze();
    if (crashed || car.crashed) {
      addShake(cam, CONFIG.crash.shake, CONFIG.crash.shakeSeconds);
      sound.crash();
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
  for (const e of events) {
    if (e.attacker !== player && e.target !== player) continue;
    if (e.crashed) sound.crash();
    else if (e.kind === 'kick') sound.kick();
    else sound.punch();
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
  if (input.wasPressed(...c.mute)) sound.toggleMute();

  switch (race.phase) {
    case 'title':
    case 'results':
      if (input.wasPressed(...c.confirm)) {
        resetWorld();
        beginCountdown(race);
      }
      break;
    case 'countdown': {
      // Beep on each new second. The GO! beep comes when the race starts.
      const n = Math.ceil(race.countdown);
      if (n !== countdownBeep) {
        countdownBeep = n;
        sound.beep(false);
      }
      if (tickCountdown(race, dt)) {
        countdownBeep = null;
        sound.beep(true);
      }
      break;
    }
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
  sound.setEngine(race.phase === 'race' && player.state === 'riding' ? player.speed / CONFIG.player.maxSpeed : 0);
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

// --- HUD: position, lap and time, speed, health, and a progress strip for every racer ---
let frameCount = 0;
let fps = 0;
let fpsTimer = performance.now();

const PANEL = 'rgba(0, 0, 0, 0.55)';

function panel(x, y, w, h) {
  ctx.fillStyle = PANEL;
  ctx.fillRect(x, y, w, h);
}

function bar(x, y, w, h, fraction, color) {
  ctx.fillStyle = '#000000';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * Math.max(0, Math.min(1, fraction)), h);
}

// Every racer as a dot on a strip across the top: where they are in the whole race.
function drawProgress() {
  const x0 = W - 210;
  const y = 14;
  const w = 200;
  panel(x0 - 6, 4, w + 12, 20);
  ctx.fillStyle = '#5a5552';
  ctx.fillRect(x0, y, w, 2);
  // A tick at the end of each lap
  for (let lap = 1; lap < CONFIG.race.laps; lap++) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x0 + (w * lap) / CONFIG.race.laps, y - 3, 1, 8);
  }
  const dot = (racer, color, size) => {
    const frac = Math.max(0, Math.min(1, racer.distance / GOAL));
    ctx.fillStyle = color;
    ctx.fillRect(x0 + w * frac - size / 2, y - size / 2 + 1, size, size);
  };
  for (const r of rivals) dot(r, r.palette.bike, 4);
  dot(player, '#ffcf3f', 5);
}

function drawHud() {
  const kmh = Math.round(player.speed * CONFIG.speedToKmh);
  const pos = racePosition(player, rivals);

  // Top left: position, lap and time.
  panel(4, 4, 150, 34);
  ctx.fillStyle = '#ffcf3f';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(`P${pos}/${rivals.length + 1}`, 10, 27);
  ctx.fillStyle = '#ffffff';
  ctx.font = '10px monospace';
  ctx.fillText(`LAP ${race.lap}/${CONFIG.race.laps}  ${formatTime(race.time)}`, 74, 16);
  ctx.fillText(`${kmh} km/h`, 74, 30);

  drawProgress();

  // Bottom left: speedometer.
  panel(4, H - 28, 190, 24);
  bar(10, H - 12, 178, 6, player.speed / CONFIG.player.maxSpeed, '#ffcf3f');
  ctx.fillStyle = '#ffffff';
  ctx.font = '9px monospace';
  ctx.fillText('SPEED', 10, H - 18);

  // Bottom right: your health, and the nearest rival's.
  const nearest = rivals.reduce((best, r) =>
    (best === null || Math.abs(r.distance - player.distance) < Math.abs(best.distance - player.distance)) ? r : best, null);
  panel(W - 194, H - 58, 190, 54);
  ctx.fillStyle = '#ffffff';
  ctx.font = '9px monospace';
  ctx.fillText(`YOU   HP ${Math.round(player.health)}`, W - 188, H - 46);
  bar(W - 188, H - 40, 178, 6, player.health / player.maxHealth, '#4fd16a');
  if (nearest) {
    ctx.fillStyle = nearest.palette.bike;
    ctx.fillText(`${nearest.name}   HP ${Math.round(nearest.health)}`, W - 188, H - 22);
    bar(W - 188, H - 16, 178, 6, nearest.health / nearest.maxHealth, '#e04a3a');
  }

  if (player.state === 'crashed') {
    ctx.fillStyle = '#ff7a59';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CRASHED', W / 2, H - 40);
    ctx.textAlign = 'left';
  }
  if (sound.isMuted()) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '9px monospace';
    ctx.fillText('MUTED (M)', W - 60, 36);
  }

  // Top right (under the progress strip): frame rate.
  ctx.fillStyle = '#ffffff';
  ctx.font = '9px monospace';
  ctx.fillText(`fps ${fps}`, W - 56, 36);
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
