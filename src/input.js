import { CONFIG } from './config.js';
import { clamp } from './util.js';

// Keyboard, gamepad and touch, read as one set of actions.
const held = new Set(), pressed = new Set(), touch = new Set(), padWas = new Set();
const names = Object.entries(CONFIG.controls);
const USED = new Set(names.flatMap(([, codes]) => codes));

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Enter' && e.target instanceof HTMLButtonElement) return; // the button handles it
  if (!held.has(e.code)) for (const [name, codes] of names) if (codes.includes(e.code)) pressed.add(name);
  held.add(e.code);
  if (USED.has(e.code)) e.preventDefault();
});
window.addEventListener('keyup', (e) => held.delete(e.code));
window.addEventListener('blur', () => { held.clear(); touch.clear(); });

// Standard gamepad: triggers to ride, stick to steer, buttons to fight.
const PAD = { confirm: [0, 9], boost: [0], punchLeft: [2, 4], punchRight: [1, 5], kick: [3], pause: [9], camera: [8] };
let pad = null;
export const input = {
  poll() {
    pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected && p.mapping === 'standard') ?? null;
    for (const [name, buttons] of Object.entries(PAD)) {
      const on = !!pad && buttons.some((b) => pad.buttons[b]?.pressed);
      if (on && !padWas.has(name)) pressed.add(name);
      if (on) padWas.add(name); else padWas.delete(name);
    }
  },
  touch(name, on) { if (on) { if (!touch.has(name)) pressed.add(name); touch.add(name); } else touch.delete(name); },
  down: (name) => CONFIG.controls[name]?.some((c) => held.has(c)) || touch.has(name) || padWas.has(name),
  hit: (name) => pressed.has(name),
  endFrame: () => pressed.clear(),
  riding(autoThrottle) {
    const stick = pad && Math.abs(pad.axes[0]) > 0.12 ? pad.axes[0] : 0, brake = Math.max(input.down('brake') ? 1 : 0, pad?.buttons[6]?.value ?? 0);
    return {
      steer: clamp((input.down('right') ? 1 : 0) - (input.down('left') ? 1 : 0) + stick, -1, 1), brake,
      throttle: Math.max(input.down('throttle') || (autoThrottle && !brake) ? 1 : 0, pad?.buttons[7]?.value ?? 0), boost: input.down('boost'),
    };
  },
};
