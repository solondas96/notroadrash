import { CONFIG } from '../config.js';

// The F3 readout: frame times over a sliding window, plus draw calls, triangles and picture size.
// Off by default. Costs nothing while hidden.
export function createPerf(parent) {
  const el = document.createElement('pre');
  el.className = 'perf';
  el.hidden = true;
  parent.append(el);
  const windowMs = CONFIG.perf.windowSeconds * 1000;
  const frames = []; // { at, ms }
  let at = 0, on = false, nextText = 0;
  return {
    toggle() { on = !on; el.hidden = !on; nextText = 0; frames.length = 0; return on; },
    frame(ms, stage) {
      if (!on) return;
      at += ms;
      frames.push({ at, ms });
      while (frames.length && at - frames[0].at > windowMs) frames.shift();
      if (at < nextText) return;
      nextText = at + 250; // refresh four times a second, so the text is readable
      const times = frames.map((f) => f.ms), avg = times.reduce((a, b) => a + b, 0) / times.length;
      const s = stage.stats();
      el.textContent = [
        `FPS      ${(1000 / avg).toFixed(0)}`,
        `frame    avg ${avg.toFixed(1)} ms   worst ${Math.max(...times).toFixed(1)} ms`,
        `draws    ${s.calls}`,
        `tris     ${(s.triangles / 1000).toFixed(0)}k`,
        `scale    ${s.scale.toFixed(2)}   ${s.w}x${s.h} px   pixel ratio ${s.pr.toFixed(2)}`,
        `quality  ${s.mode}`,
      ].join('\n');
    },
  };
}
