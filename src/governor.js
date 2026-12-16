// Auto picture size. Pure: it takes frame times and returns a level, with no clock and no DOM.
//
// Each second of frames is judged by its median, so one hitch cannot cause a drop. A second over
// `target` steps the level down at once. After `steadyMs` of seconds at or under `target`, it tries one
// step up. If that step drops again within `probeMs`, the next try waits twice as long (up to
// `maxWaitMs`). A try that holds for `probeMs` resets the wait. The first `graceMs` after reset() are
// ignored, so loading, tab returns, resizes and quality changes never count.
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function createGovernor({ levels, start = levels - 1, target = 17.5, graceMs = 3000, windowMs = 1000, steadyMs = 10000, probeMs = 5000, maxWaitMs = 300000 } = {}) {
  let level = start, grace = 0, win = [], winMs = 0, steady = 0, wait = steadyMs, now = 0, lastUp = null;
  return {
    get level() { return level; },
    get wait() { return wait; },
    reset() { grace = graceMs; win = []; winMs = 0; steady = 0; },
    // Feed one frame time in ms. Returns 'up', 'down', or null at the end of each judged second.
    frame(ms) {
      now += ms;
      if (grace > 0) { grace -= ms; win = []; winMs = 0; return null; }
      win.push(ms); winMs += ms;
      if (winMs < windowMs) return null;
      const med = median(win); win = []; winMs = 0;
      if (lastUp !== null && now - lastUp > probeMs) { lastUp = null; wait = steadyMs; } // the last try held
      if (med > target) {
        if (lastUp !== null) wait = Math.min(wait * 2, maxWaitMs); // dropped straight back: wait longer
        lastUp = null; steady = 0;
        if (level > 0) { level--; return 'down'; }
        return null;
      }
      steady += windowMs;
      if (steady >= wait && level < levels - 1) { level++; steady = 0; lastUp = now; return 'up'; }
      return null;
    },
  };
}
