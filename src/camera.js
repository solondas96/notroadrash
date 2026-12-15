import { CONFIG } from './config.js';

// The camera: where it looks from, and screen shake.

export function createCamera() {
  return {
    z: 0,          // the point on the track the camera sits at (wraps every lap)
    groundZ: 0,    // the racer's position, used for the road height under the camera
    x: 0,          // sideways offset, world units
    height: CONFIG.camera.height,
    shakeTime: 0,  // seconds of shake left
    shakeAmount: 0,
  };
}

// Puts the camera `ahead` units behind the racer's real position, so the racer is drawn at the
// bottom of the screen.
export function followRacer(cam, racer, trackLength, ahead) {
  cam.z = ((racer.z - ahead) % trackLength + trackLength) % trackLength;
  cam.groundZ = racer.z;
  cam.x = racer.x * CONFIG.road.halfWidth;
}

// Shakes the screen. The stronger of the current and the new shake wins, for the longer time.
export function addShake(cam, amount, seconds) {
  cam.shakeTime = Math.max(cam.shakeTime, seconds);
  cam.shakeAmount = Math.max(cam.shakeAmount, amount);
}

export function updateCamera(cam, dt) {
  cam.shakeTime = Math.max(0, cam.shakeTime - dt);
  if (cam.shakeTime === 0) cam.shakeAmount = 0;
}

// This frame's shake, in whole pixels. Rounded, so road bands don't get sub-pixel seams.
export function shakeOffset(cam) {
  if (cam.shakeTime <= 0) return { x: 0, y: 0 };
  return {
    x: Math.round((Math.random() - 0.5) * 2 * cam.shakeAmount),
    y: Math.round((Math.random() - 0.5) * 2 * cam.shakeAmount * 0.5),
  };
}
