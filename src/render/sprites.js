import { CONFIG } from '../config.js';

// Procedural sprites: everything is drawn with canvas shapes, so there are no image files.
// Coordinates are in internal screen pixels.

const rider = CONFIG.riders.player;

// The bike and rider, seen from behind. The origin is where the rear tyre touches the road.
//   lean       -1..1, tilts the whole bike
//   treadPhase 0..1, moves the tread marks on the tyre so you can see the bike roll
export function drawPlayerBike(ctx, x, y, scale, lean, treadPhase) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(lean * CONFIG.player.maxLean);

  // One narrow rear tyre, from the road contact up. Tread marks scroll along it.
  ctx.fillStyle = '#15130f';
  ctx.fillRect(-2.5, -9, 5, 9);
  ctx.fillStyle = '#4a4640';
  for (let k = 0; k < 3; k++) {
    const yy = -9 + ((treadPhase * 3 + k * 3) % 9);
    ctx.fillRect(-2.5, yy, 5, 1);
  }

  // Frame and fuel tank.
  ctx.fillStyle = rider.bikeDark;
  ctx.fillRect(-3, -20, 6, 12);
  ctx.fillStyle = rider.bike;
  ctx.fillRect(-5, -24, 10, 6);

  // Tail light, at the back of the bike.
  ctx.fillStyle = '#ff2a2a';
  ctx.fillRect(-2, -15, 4, 2);

  // Handlebars with grips.
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(-8, -38, 16, 1.5);
  ctx.fillRect(-8, -39, 2, 3);
  ctx.fillRect(6, -39, 2, 3);

  // Rider: legs, torso with a stripe, arms to the bars, and a helmet.
  ctx.fillStyle = rider.pants;
  ctx.fillRect(-4, -30, 8, 7);
  ctx.fillStyle = rider.jacket;
  ctx.fillRect(-5, -42, 10, 13);
  ctx.fillRect(-8, -40, 3, 9);
  ctx.fillRect(5, -40, 3, 9);
  ctx.fillStyle = rider.accent;
  ctx.fillRect(-5, -36, 10, 1.5);
  ctx.fillStyle = rider.helmet;
  ctx.beginPath();
  ctx.arc(0, -48, 5.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

// Dust puffs behind the bike. Only drawn when the caller says so (off-road and moving).
//   amount 0..1, how strong the dust is
export function drawDust(ctx, x, y, amount) {
  if (amount <= 0) return;
  ctx.fillStyle = CONFIG.colors.dust;
  ctx.globalAlpha = Math.min(0.6, amount);
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + (i - 1) * 8, y - 2 - i, 3 + i, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
