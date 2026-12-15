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
    punchLeft: ['KeyJ'],
    punchRight: ['KeyK'],
    kick: ['KeyL'],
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

  // AI rivals. Each one uses the same bike physics as the player, with its own personality.
  rivals: {
    gridStart: -400,       // the first rival starts this far behind the line (negative = behind), world units
    spacing: 240,          // distance between rivals at the start
    respawnGap: 400,       // a crashed rival respawns this far behind the rearmost racer
    rubberRange: 1500,     // distance gap at which the rubber band is at full strength
    rubberStrength: 0.08,  // speed change at full strength (rivals far behind speed up, far ahead slow)
    lookahead: 12,         // segments ahead a rival checks for corners
    brakeMargin: 300,      // a rival brakes when this much faster than its target speed
    steerGain: 3,          // how sharply a rival steers back onto its line
    avoidAhead: 6000,      // how far ahead a rival looks for cars to avoid, world units (oncoming cars close fast)
    avoidMargin: 0.2,      // extra sideways room a rival wants around a car, half-widths
    roster: [
      { name: 'Vex', palette: { bike: '#d9482b', bikeDark: '#8f2d18', jacket: '#2b2b33', accent: '#ffffff', helmet: '#ffffff', pants: '#333a44' },
        aggression: 0.6, topSpeed: 0.95, cornerCaution: 0.35, line: 0.3, weave: 0.25, weaveRate: 0.9 },
      { name: 'Dagny Brask', palette: { bike: '#7b3fbf', bikeDark: '#4d2378', jacket: '#1d1b24', accent: '#e6c9ff', helmet: '#e6c9ff', pants: '#2a2238' },
        aggression: 0.5, topSpeed: 0.92, cornerCaution: 0.5, line: -0.3, weave: 0.2, weaveRate: 0.7 },
      { name: 'Kobo Lind', palette: { bike: '#3fa34d', bikeDark: '#22622b', jacket: '#38352d', accent: '#f0e04a', helmet: '#3a3a3a', pants: '#4a4333' },
        aggression: 0.4, topSpeed: 0.9, cornerCaution: 0.3, line: 0.0, weave: 0.35, weaveRate: 1.2 },
      { name: 'Mira Solt', palette: { bike: '#2f6fd6', bikeDark: '#1b3f82', jacket: '#f2f2f2', accent: '#2f6fd6', helmet: '#2f6fd6', pants: '#22262e' },
        aggression: 0.3, topSpeed: 0.97, cornerCaution: 0.55, line: 0.4, weave: 0.15, weaveRate: 0.6 },
      { name: 'Tamsin Rook', palette: { bike: '#202020', bikeDark: '#000000', jacket: '#7c2d2d', accent: '#ffd21f', helmet: '#ffd21f', pants: '#1a1a1a' },
        aggression: 0.7, topSpeed: 0.89, cornerCaution: 0.25, line: -0.4, weave: 0.3, weaveRate: 1.0 },
      { name: 'Hollis Grim', palette: { bike: '#d6b52f', bikeDark: '#8e7a18', jacket: '#4a3b2e', accent: '#2a2a2a', helmet: '#2a2a2a', pants: '#3b3026' },
        aggression: 0.45, topSpeed: 0.91, cornerCaution: 0.45, line: 0.1, weave: 0.25, weaveRate: 0.8 },
      { name: 'Juno Kade', palette: { bike: '#d64fa0', bikeDark: '#8a2c63', jacket: '#2c2430', accent: '#ffffff', helmet: '#ffd0ea', pants: '#2a2030' },
        aggression: 0.8, topSpeed: 0.94, cornerCaution: 0.4, line: -0.1, weave: 0.3, weaveRate: 1.1 },
    ],
  },

  // Combat. A punch or kick has a wind-up, a short active window where it can land, then a cooldown.
  combat: {
    health: 100,           // every racer starts with this much health
    wobbleSeconds: 0.35,   // how long a hit racer wobbles
    rivalRate: 1.2,        // a rival in reach attacks about aggression * rivalRate times a second
    kickChance: 0.25,      // chance a rival kicks instead of punching when it can
    popupSeconds: 0.7,     // how long a WHAP! or THWACK! stays on screen
    punch: {
      damage: 18, knock: 0.25,           // health lost, and how far the target is pushed sideways
      windup: 0.1, active: 0.08, cooldown: 0.4,  // seconds
      length: 140, minLat: 0.1, maxLat: 0.45,    // reach: world units along the road, half-widths sideways
    },
    kick: {
      damage: 30, knock: 0.45,
      windup: 0.16, active: 0.1, cooldown: 0.7,
      length: 180, minLat: 0.1, maxLat: 0.6,
    },
  },

  // Traffic. Cars in the right lane go the same way as you, oncoming cars use the left lane.
  traffic: {
    seed: 2718,            // its own seed, separate from the road and the scenery
    clearSegments: 40,     // no traffic in the first segments
    density: 0.035,        // chance per segment of a car
    sameLane: 0.5,         // sideways position of cars going your way (half-widths)
    oncomingLane: -0.5,    // sideways position of oncoming cars
    sameSpeed: [0.35, 0.6],     // speed range for cars going your way, as fractions of max speed
    oncomingSpeed: [0.35, 0.55],// speed range for oncoming cars
    crashSpeed: 3000,      // touching a car faster than this (world units/s) crashes you
    grazeSlow: 0.5,        // speed kept after a light touch
    grazePush: 0.15,       // sideways push after a light touch, half-widths
    grazeCooldown: 0.5,    // seconds before the same racer can be grazed again
    types: {
      sedan:  { weight: 3, worldHeight: 120, halfWidth: 0.12, length: 200 },
      van:    { weight: 2, worldHeight: 160, halfWidth: 0.15, length: 260 },
      pickup: { weight: 2, worldHeight: 130, halfWidth: 0.14, length: 230 },
    },
    colors: ['#c0392b', '#2e86de', '#f1c40f', '#ecf0f1', '#27ae60', '#8e44ad', '#34495e'],
  },

  // Race flow.
  race: {
    laps: 2,               // laps to finish
    countdown: 3,          // seconds of countdown before the start
    messageSeconds: 1.4,   // how long a message like GO! or FINISH! stays on screen
  },

  // Sound. Everything is synthesised, nothing is loaded from files. M mutes.
  audio: {
    master: 0.6,           // overall volume
    engineLow: 55,         // engine pitch at standstill, Hz
    engineHigh: 150,       // engine pitch at top speed, Hz
    engineVolume: 0.06,    // engine loudness
    punch: 0.35,           // hit sound volumes
    kick: 0.45,
    crash: 0.6,
    graze: 0.2,
    beep: 0.15,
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
