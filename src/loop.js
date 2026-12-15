import { CONFIG } from './config.js';

// Fixed-timestep loop. update(step) always runs at 60 Hz, no matter the screen refresh rate.
// render() runs once per animation frame.
export function startLoop(update, render) {
  const step = CONFIG.loop.step;
  let last = performance.now();
  let accumulator = 0;

  function frame(now) {
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > CONFIG.loop.maxFrameTime) elapsed = CONFIG.loop.maxFrameTime;

    accumulator += elapsed;
    while (accumulator >= step) {
      update(step);
      accumulator -= step;
    }

    render();
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
