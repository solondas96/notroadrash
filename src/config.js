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
