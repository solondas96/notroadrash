import { CONFIG } from '../config.js';

// Procedural sprites: everything is drawn with canvas shapes, so there are no image files.
// Coordinates are in internal screen pixels. The bike is drawn with its origin at the middle
// of the bottom edge of the bike (where the tyres meet the road).

const c = CONFIG.riders.player;

// Draws the player's bike and rider from behind, leaning by `lean` (-1..1).
export function drawPlayerBike(ctx, x, y, scale, lean, wheelSpin) {
  const lean01 = lean * CONFIG.player.maxLean;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(lean01);

  // Wheels: a tyre plus a hub that rotates, so you can see the bike move.
  const spin = wheelSpin;
  drawWheel(ctx, -9, -6, 6, spin);
  drawWheel(ctx, 9, -6, 6, spin);

  // Body and frame.
  ctx.fillStyle = c.bikeDark;
  ctx.fillRect(-4, -22, 8, 14);
  ctx.fillStyle = c.bike;
  ctx.fillRect(-7, -26, 14, 6);

  // Rider: legs, torso, arms, head with helmet.
  ctx.fillStyle = c.pants;
  ctx.fillRect(-5, -30, 10, 6);
  ctx.fillStyle = c.jacket;
  ctx.fillRect(-6, -42, 12, 14);
  ctx.fillStyle = c.accent;
  ctx.fillRect(-6, -36, 12, 2); // jacket stripe
  ctx.fillRect(-8, -40, 3, 10); // arms out to the handlebars
  ctx.fillRect(5, -40, 3, 10);
  ctx.fillStyle = c.helmet;
  ctx.beginPath();
  ctx.arc(0, -48, 5.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawWheel(ctx, x, y, radius, spin) {
  ctx.fillStyle = '#15130f';
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
  // A spoke that turns with the wheel.
  ctx.strokeStyle = '#8b8b8b';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(spin * Math.PI) * radius * 0.8, y + Math.sin(spin * Math.PI) * radius * 0.8);
  ctx.stroke();
}

// Dust puffs shown when the bike is off the road.
export function drawDust(ctx, x, y, amount) {
  if (amount <= 0) return;
  ctx.fillStyle = c.bikeDark;
  ctx.globalAlpha = Math.min(0.6, amount);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + (i - 1) * 8, y - 2 - i, 3 + i, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
