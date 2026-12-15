// All tuning numbers live here. Change a value, reload the page, and see the effect.

export const CONFIG = {
  // Internal resolution. The canvas is scaled up to fit the window.
  screen: {
    width: 640,
    height: 360,
    overscan: 8,         // pixels drawn past each edge, so screen shake never shows an empty strip
  },

  loop: {
    step: 1 / 60,       // fixed update step, seconds (60 Hz)
    maxFrameTime: 0.25, // cap on one frame's elapsed time, so a stalled tab can't cause a huge catch-up
  },

  road: {
    seed: 1977,          // track layout seed. Change it for a different track.
    segmentLength: 200,  // world units per segment
    segmentCount: 1500,  // segments in the track loop
    halfWidth: 2000,     // half the road width, world units
    rumbleWidth: 0.14,   // rumble strip width, as a fraction of the road half width
    laneWidth: 0.025,    // centre line width, as a fraction of the road half width
    minSectionLength: 40,  // segments per track section (min)
    maxSectionLength: 110, // segments per track section (max)
    maxCurve: 0.8,       // strongest bend per segment. Bigger = sharper curves.
    maxHillHeight: 420,  // tallest hill, world units
  },

  camera: {
    height: 1000,        // camera height above the road, world units
    fieldOfView: 100,    // degrees. Everything about projection follows from this.
    drawDistance: 300,   // segments drawn ahead of the camera
    // Projection factor (how big things look at a given distance), derived from fieldOfView.
    get depth() {
      return 1 / Math.tan(((this.fieldOfView / 2) * Math.PI) / 180);
    },
  },

  player: {
    maxSpeed: 9000,        // world units per second
    accel: 2600,           // units/s per second while throttle is held, at low speed
    accelFalloff: 0.55,    // acceleration shrinks by this fraction as you near top speed
    brake: 7000,           // units/s per second while brake is held
    coast: 900,            // slowdown with no input
    steer: 1.6,            // sideways speed at full steering authority, in road half-widths per second
    steerFullAt: 0.35,     // fraction of max speed where steering reaches full strength
    centrifugal: 5,        // how hard curves push you outward (scales with speed squared)
    offRoadMaxFraction: 0.4, // top speed off the road, as a fraction of maxSpeed
    offRoadDecel: 9000,    // how fast you slow down to the off-road cap
    maxX: 2.4,             // furthest you can get from the road centre, in road half-widths
    leanRate: 6,           // how fast the bike leans into a turn (per second)
    maxLean: 0.38,         // biggest lean angle, radians
    shake: 3,              // camera shake off-road at full speed, pixels
    bikeBottom: 24,        // pixels from the bottom of the screen to where the bike touches the road
    hitHalfWidth: 0.1,     // the bike's half-width for hitting things, in road half-widths
  },

  // Speed shown on screen = world speed * this factor (so top speed reads 180).
  speedToKmh: 180 / 9000,

  controls: {
    throttle: ['KeyW', 'ArrowUp'],
    brake: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'],
    right: ['KeyD', 'ArrowRight'],
    pause: ['KeyP', 'Escape'],
    confirm: ['Enter'],
    mute: ['KeyM'],
  },

  // A racer that crashes lies on the ground for this long, then respawns.
  crash: {
    seconds: 2,            // time on the ground before respawning
    respawnSpeed: 0.25,    // respawn at this fraction of max speed
    invulnSeconds: 1.5,    // blinking, untouchable time after respawning
    shake: 4,              // screen shake at impact, pixels
    shakeSeconds: 0.35,    // how long the impact shake lasts
  },

  scenery: {
    seed: 4096,            // its own seed, so the road layout doesn't change when this does
    clearSegments: 40,     // no scenery in the first segments, so the start stays clear
    density: 0.1,          // chance per segment of a roadside object (scaled by the density patches)
    sharpBend: 0.5,        // curves stronger than this count as sharp
    warnLead: 12,          // segments before a sharp bend where its warning sign stands
    reachChance: 0.5,      // chance an object sits within reach (|x| 1.25 to 2.2) instead of further out
    crashSpeed: 3000,      // hitting something faster than this (world units/s) is a crash
    bumpSpeed: 0.12,       // after a slow bump, speed drops to this fraction of max
    types: {
      cactus: { weight: 3, worldHeight: 240, halfWidth: 0.14, length: 110, solid: true },
      rock:   { weight: 2, worldHeight: 90,  halfWidth: 0.18, length: 120, solid: true },
      sign:   { weight: 1, worldHeight: 200, halfWidth: 0.1,  length: 60,  solid: true },
      bush:   { weight: 2, worldHeight: 70,  halfWidth: 0,    length: 0,   solid: false },
    },
  },

  colors: {
    skyTop: '#141537',
    skyMid: '#5b2c55',
    skyLow: '#ffb35c',
    sun: '#fff1b8',
    sunGlow: 'rgba(255, 190, 110, 0.35)',
    mountainFar: '#6a3e62',
    mountainNear: '#2f1f3c',
    grassLight: '#c8a06a',
    grassDark: '#b98f58',
    rumbleLight: '#efe6d2',
    rumbleDark: '#b8432d',
    roadLight: '#66615f',
    roadDark: '#5a5552',
    lane: '#f2e2a8',
    dust: '#e3c591',
  },

  // Colour schemes for riders. Rivals get their own in M4.
  riders: {
    player: {
      bike: '#1fa7a0',
      bikeDark: '#137069',
      jacket: '#22252d',
      accent: '#ffcf3f',
      helmet: '#ffcf3f',
      pants: '#2b3a55',
    },
  },
};
