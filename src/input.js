// Keyboard state. Use isDown() for held keys and wasPressed() for a key that went down this frame.

const held = new Set();    // keys currently held down (by KeyboardEvent.code)
const pressed = new Set(); // keys that went down since the last endFrame()

const PREVENT_DEFAULT = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

window.addEventListener('keydown', (e) => {
  if (!held.has(e.code)) pressed.add(e.code); // ignore key-repeat for "pressed"
  held.add(e.code);
  if (PREVENT_DEFAULT.has(e.code)) e.preventDefault(); // stop arrows from scrolling the page
});

window.addEventListener('keyup', (e) => held.delete(e.code));

// If the window loses focus, forget held keys so the bike doesn't keep accelerating.
window.addEventListener('blur', () => {
  held.clear();
  pressed.clear();
});

export const input = {
  isDown: (...codes) => codes.some((c) => held.has(c)),
  wasPressed: (...codes) => codes.some((c) => pressed.has(c)),
  // Call once per update, after reading input, to clear the "pressed this frame" set.
  endFrame() {
    pressed.clear();
  },
};
