import { CONFIG } from './config.js';

// Crash and respawn. Works on any racer (the player and the AI rivals). A racer needs:
// state, crashTime, invulnTime, speed, x, lean and maxSpeed.

// Knocks the racer off. It stops where it is, and the draw code shows the tumble.
export function crashRacer(racer) {
  racer.state = 'crashed';
  racer.crashTime = 0;
  racer.speed = 0;
}

// Call once per frame for every racer. Counts down invulnerability, and respawns a crashed racer
// once its time on the ground is up.
//   placeOnRespawn(racer)  optional. Moves the racer before it respawns (rivals use this to go
//                          back to the rear of the pack).
export function updateRacerState(racer, dt, placeOnRespawn) {
  racer.invulnTime = Math.max(0, racer.invulnTime - dt);
  if (racer.state !== 'crashed') return;
  racer.crashTime += dt;
  if (racer.crashTime >= CONFIG.crash.seconds) respawnRacer(racer, placeOnRespawn);
}

// Back on the road at the centre, slower, and briefly untouchable.
// The player's distance is never reduced. Only a rival respawning behind the pack moves its
// distance back, through placeOnRespawn.
export function respawnRacer(racer, placeOnRespawn) {
  if (placeOnRespawn) placeOnRespawn(racer);
  racer.state = 'riding';
  racer.crashTime = 0;
  racer.x = 0;
  racer.lean = 0;
  racer.speed = racer.maxSpeed * CONFIG.crash.respawnSpeed;
  racer.invulnTime = CONFIG.crash.invulnSeconds;
  racer.health = racer.maxHealth;
}
