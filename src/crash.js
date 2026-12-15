import { CONFIG } from './config.js';

// Crash and respawn. Works on any racer (the player now, rivals in M4). A racer needs:
// state, crashTime, invulnTime, speed, x, lean and maxSpeed.

// Knocks the racer off. It stops where it is, and the draw code shows the tumble.
export function crashRacer(racer) {
  racer.state = 'crashed';
  racer.crashTime = 0;
  racer.speed = 0;
}

// Call once per frame for every racer. Counts down invulnerability, and respawns a crashed racer
// once its time on the ground is up.
export function updateRacerState(racer, dt) {
  racer.invulnTime = Math.max(0, racer.invulnTime - dt);
  if (racer.state !== 'crashed') return;
  racer.crashTime += dt;
  if (racer.crashTime >= CONFIG.crash.seconds) respawnRacer(racer);
}

// Back on the road at the centre, slower, and briefly untouchable.
// The racer's distance is never reduced here.
export function respawnRacer(racer) {
  racer.state = 'riding';
  racer.crashTime = 0;
  racer.x = 0;
  racer.lean = 0;
  racer.speed = racer.maxSpeed * CONFIG.crash.respawnSpeed;
  racer.invulnTime = CONFIG.crash.invulnSeconds;
}
