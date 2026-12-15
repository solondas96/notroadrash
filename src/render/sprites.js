import { CONFIG } from '../config.js';

// Procedural sprites: everything is drawn with canvas shapes, so there are no image files.
// Coordinates are in internal screen pixels unless noted.

const rider = CONFIG.riders.player;

// Moves the drawing origin to the racer's contact point with the road, and applies the lean and
// the crash tumble. `tumble` is 0 while riding and goes to 1 as the bike goes down.
function placeRacer(ctx, x, y, scale, lean, tumble, wobble = 0) {
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(tumble * 16, tumble * 3);
  ctx.rotate(lean * CONFIG.player.maxLean + tumble * 1.4 + wobble * 0.25 * Math.sin(wobble * 40));
}

// The bike, seen from behind. Origin: where the rear tyre touches the road.
//   treadPhase 0..1, moves the tread marks on the tyre so you can see the bike roll
export function drawBike(ctx, x, y, scale, { lean = 0, treadPhase = 0, tumble = 0, wobble = 0, palette = rider } = {}) {
  ctx.save();
  placeRacer(ctx, x, y, scale, lean, tumble, wobble);

  // One narrow rear tyre, from the road contact up. Tread marks scroll along it.
  ctx.fillStyle = '#15130f';
  ctx.fillRect(-2.5, -9, 5, 9);
  ctx.fillStyle = '#4a4640';
  for (let k = 0; k < 3; k++) {
    const yy = -9 + ((treadPhase * 3 + k * 3) % 9);
    ctx.fillRect(-2.5, yy, 5, 1);
  }

  // Frame and fuel tank.
  ctx.fillStyle = palette.bikeDark;
  ctx.fillRect(-3, -20, 6, 12);
  ctx.fillStyle = palette.bike;
  ctx.fillRect(-5, -24, 10, 6);

  // Tail light, at the back of the bike.
  ctx.fillStyle = '#ff2a2a';
  ctx.fillRect(-2, -15, 4, 2);

  // Handlebars with grips.
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(-8, -38, 16, 1.5);
  ctx.fillRect(-8, -39, 2, 3);
  ctx.fillRect(6, -39, 2, 3);

  ctx.restore();
}

// The rider, seen from behind. Drawn after the bike. The same placement applies, so the rider
// leans and tumbles with it. During a crash the rider arcs up and over, and fades.
export function drawRider(ctx, x, y, scale, { lean = 0, tumble = 0, wobble = 0, attack = null, palette = rider } = {}) {
  ctx.save();
  ctx.globalAlpha = 1 - tumble * 0.4;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(0, -Math.sin(tumble * Math.PI) * 30); // the arc: up, then down
  ctx.translate(0, -30);                              // pivot at the hips
  ctx.rotate(lean * CONFIG.player.maxLean + tumble * 2.4 + wobble * 0.25 * Math.sin(wobble * 40));
  ctx.translate(0, 30);

  // Legs, torso with a stripe, arms to the bars, and a helmet.
  ctx.fillStyle = palette.pants;
  ctx.fillRect(-4, -30, 8, 7);
  ctx.fillStyle = palette.jacket;
  ctx.fillRect(-5, -42, 10, 13);
  ctx.fillRect(-8, -40, 3, 9);
  ctx.fillRect(5, -40, 3, 9);
  ctx.fillStyle = palette.accent;
  ctx.fillRect(-5, -36, 10, 1.5);
  ctx.fillStyle = palette.helmet;
  ctx.beginPath();
  ctx.arc(0, -48, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // An arm (punch) or a leg (kick), reaching out to one side. `ext` grows during the wind-up.
  if (attack && attack.ext > 0) {
    if (attack.kind === 'kick') {
      const len = 16 * attack.ext;
      ctx.fillStyle = palette.pants;
      ctx.fillRect(attack.side > 0 ? 3 : -3 - len, -26, len, 5);
    } else {
      const len = 14 * attack.ext;
      ctx.fillStyle = palette.jacket;
      ctx.fillRect(attack.side > 0 ? 5 : -5 - len, -39, len, 4);
    }
  }

  ctx.restore();
}

// A car, seen from behind (cars going your way, red tail lights) or from the front (oncoming,
// headlights). Origin: ground level at the middle of the car.
export function drawCar(ctx, car, x, y, pxHeight) {
  if (pxHeight < 1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pxHeight / 100, pxHeight / 100);

  const glass = '#9fd3e6';
  const wheel = '#17171a';
  const body = car.color;
  switch (car.type) {
    case 'van':
      ctx.fillStyle = body;
      ctx.fillRect(-45, -100, 90, 88);
      ctx.fillStyle = glass;
      ctx.fillRect(-40, -94, 80, 22);
      break;
    case 'pickup':
      ctx.fillStyle = body;
      ctx.fillRect(-42, -84, 46, 52);     // cab
      ctx.fillStyle = '#4a4a52';
      ctx.fillRect(6, -62, 38, 30);       // bed
      ctx.fillStyle = glass;
      ctx.fillRect(-38, -80, 38, 20);
      break;
    default: // sedan
      ctx.fillStyle = body;
      ctx.fillRect(-45, -62, 90, 40);
      ctx.fillRect(-30, -96, 60, 36);     // cabin
      ctx.fillStyle = glass;
      ctx.fillRect(-26, -92, 52, 26);
  }

  ctx.fillStyle = wheel;
  ctx.fillRect(-44, -22, 18, 22);
  ctx.fillRect(26, -22, 18, 22);
  ctx.fillStyle = car.oncoming ? '#fff6c0' : '#ff3b30';
  ctx.fillRect(-42, -50, 10, 6);
  ctx.fillRect(32, -50, 10, 6);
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

// Roadside objects. Each is drawn in a 100-unit-tall space with its origin at the ground,
// then scaled so it is pxHeight pixels tall on screen.
export function drawSceneryObject(ctx, obj, x, y, pxHeight) {
  if (pxHeight < 1) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pxHeight / 100, pxHeight / 100);
  switch (obj.type) {
    case 'cactus': drawCactus(ctx); break;
    case 'rock': drawRock(ctx); break;
    case 'sign': drawSign(ctx, obj.warning); break;
    case 'bush': drawBush(ctx); break;
  }
  ctx.restore();
}

function drawCactus(ctx) {
  ctx.fillStyle = '#4f7a3a';
  ctx.fillRect(-8, -100, 16, 100);      // trunk
  ctx.fillRect(-26, -62, 18, 10);       // left arm, out
  ctx.fillRect(-26, -86, 10, 34);       // left arm, up
  ctx.fillRect(8, -45, 18, 10);         // right arm, out
  ctx.fillRect(16, -70, 10, 35);        // right arm, up
  ctx.fillStyle = '#3d6130';
  ctx.fillRect(-2, -100, 3, 100);       // shading stripe
}

function drawRock(ctx) {
  ctx.fillStyle = '#7a6a5a';
  ctx.beginPath();
  ctx.ellipse(0, -30, 40, 30, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#9a8a7a';
  ctx.beginPath();
  ctx.ellipse(-10, -40, 14, 10, 0, 0, Math.PI * 2);
  ctx.fill();
}

// A road sign on a pole. Warning signs are yellow with black chevrons, the others plain.
function drawSign(ctx, warning) {
  ctx.fillStyle = '#4a4a4a';
  ctx.fillRect(-3, -100, 6, 100);       // pole
  if (warning) {
    ctx.fillStyle = '#ffd21f';
    ctx.fillRect(-24, -100, 48, 42);
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();                     // a chevron pointing the way round the bend
    ctx.moveTo(-14, -86);
    ctx.lineTo(0, -66);
    ctx.lineTo(14, -86);
    ctx.lineTo(8, -86);
    ctx.lineTo(0, -72);
    ctx.lineTo(-8, -86);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(-24, -96, 48, 36);
    ctx.fillStyle = '#c0392b';
    ctx.fillRect(-24, -96, 48, 6);
  }
}

function drawBush(ctx) {
  ctx.fillStyle = '#3f6b34';
  ctx.beginPath();
  ctx.ellipse(-12, -18, 20, 18, 0, 0, Math.PI * 2);
  ctx.ellipse(12, -18, 20, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4f8240';
  ctx.beginPath();
  ctx.ellipse(0, -28, 22, 20, 0, 0, Math.PI * 2);
  ctx.fill();
}
