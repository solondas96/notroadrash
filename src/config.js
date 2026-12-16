// All tuning numbers live here, in real units: metres, seconds, radians.
export const CONFIG = {
  track: {
    seed: 11,
    radius: 760,          // average size of the circuit
    step: 4,              // metres between track samples
    halfWidth: 7.6,       // half the road width
    maxBank: 0.09,        // steepest camber in bends (rise per metre)
  },

  bike: {
    gravity: 11.5,        // a touch heavier than real, so jumps land sooner
    power: 372,           // engine power per kg. Sets acceleration at speed
    launch: 11.5,         // hardest acceleration the rear tyre can take, m/s^2
    drag: 0.00066,        // air drag (grows with speed squared). Power vs drag sets top speed (~295 km/h)
    coast: 1.6,           // engine braking
    brake: 15,            // full braking, m/s^2
    grip: 31,             // most sideways force the tyres hold on tarmac, m/s^2
    gripDirt: 15,
    leanGravity: 21.5,    // links lean angle to turning force: force = leanGravity * tan(lean)
    maxLean: 0.98,        // 56 degrees
    leanSpring: 120,       // how quickly the bike rolls into a lean
    leanDamping: 18,
    lateralSpeed: 9.5,   // how fast full steering moves you across the road, m/s
    steerGain: 3.6,       // how hard the bike turns toward where you point it
    roadFollow: 0.8,     // how much of a bend the bike takes by itself. The rest is up to you
    dirtDrag: 0.16,       // speed lost per second off the road
    maxOffset: 22,        // furthest from the road centre
    gears: [0, 27, 41, 54, 66, 77, 92],  // speed at the rev limit in each gear, m/s
    halfWidth: 0.38, halfLength: 1.05,
  },

  boost: {
    power: 2.1,           // engine multiplier
    use: 0.3, idle: 0.012,
    hit: 0.16, takedown: 0.45, nearMiss: 0.14, air: 0.12, draft: 0.18, // how you earn it
  },

  crash: {
    seconds: 2.7, respawnSpeed: 24, invulnSeconds: 2,
    sceneSpeed: 13,       // hitting something solid faster than this is a crash
    railSpeed: 13,        // sideways speed into a guardrail that throws you off
  },

  rivals: {
    spacing: 7, rubberRange: 160, rubberStrength: 0.09,
    roster: [
      { name: 'Vex',         bike: '#e2401f', accent: '#ffffff', suit: '#24262c', helmet: '#f4f4f4', aggression: 0.6,  pace: 0.97,  corner: 0.9,  line: 2.5,  weave: 1.4, rate: 0.5 },
      { name: 'Dagny Brask', bike: '#6a35c9', accent: '#e6c9ff', suit: '#1d1b24', helmet: '#d9b8ff', aggression: 0.5,  pace: 0.955, corner: 0.84, line: -2,   weave: 1.2, rate: 0.4 },
      { name: 'Kobo Lind',   bike: '#1f9a48', accent: '#f0e04a', suit: '#38352d', helmet: '#f0e04a', aggression: 0.4,  pace: 0.945, corner: 0.88, line: 0,    weave: 2.2, rate: 0.6 },
      { name: 'Mira Solt',   bike: '#1f62e0', accent: '#ffffff', suit: '#e9e9ec', helmet: '#1f62e0', aggression: 0.3,  pace: 0.985, corner: 0.93, line: 3,    weave: 0.9, rate: 0.35 },
      { name: 'Tamsin Rook', bike: '#18181b', accent: '#ffc21a', suit: '#7c2424', helmet: '#ffc21a', aggression: 0.75, pace: 0.94,  corner: 0.86, line: -3,   weave: 1.8, rate: 0.5 },
      { name: 'Hollis Grim', bike: '#e0a80f', accent: '#1c1c1c', suit: '#4a3b2e', helmet: '#2a2a2a', aggression: 0.5,  pace: 0.95,  corner: 0.85, line: 1,    weave: 1.5, rate: 0.45 },
      { name: 'Juno Kade',   bike: '#e0409c', accent: '#ffffff', suit: '#2c2430', helmet: '#ffd0ea', aggression: 0.85, pace: 0.965, corner: 0.9,  line: -1,   weave: 1.7, rate: 0.6 },
    ],
  },
  player: { name: 'You', bike: '#08b3a4', accent: '#ffcf3f', suit: '#1d2027', helmet: '#ffcf3f', corner: 0.9 },

  combat: {
    health: 100, wobble: 0.55, rivalRate: 1.1, kickChance: 0.3,
    punch: { damage: 20, push: 5,   windup: 0.1,  active: 0.1,  cooldown: 0.34, length: 2.6, reach: 2.1 },
    kick:  { damage: 34, push: 9.5, windup: 0.16, active: 0.12, cooldown: 0.65, length: 2.8, reach: 2.4 },
  },

  traffic: {
    seed: 2718, count: 26, clear: 320,
    lanes: [2.1, 5.6], speed: [21, 31],
    colors: ['#b3261e', '#2b6cb8', '#d9d9d6', '#20242a', '#e0a526', '#4d6b57', '#7d8790'],
    types: {
      sedan:  { weight: 4, halfWidth: 0.95, halfLength: 2.3 },
      pickup: { weight: 2, halfWidth: 1.0,  halfLength: 2.7 },
      van:    { weight: 2, halfWidth: 1.02, halfLength: 2.6 },
      truck:  { weight: 1, halfWidth: 1.25, halfLength: 5.2 },
    },
  },

  race: { laps: 2, countdown: 3, messageSeconds: 1.5 },

  // Quality presets. Auto starts at High and then adapts the picture size to the frame rate.
  quality: {
    // msaa: samples for the scene target (the picture is resolved once, then post runs unmultisampled).
    levels: ['auto', 'ultra', 'high', 'medium', 'low'],
    presets: {
      ultra:  { pixels: 1.75, msaa: 4, shadow: 2048, shafts: true,  blur: true,  grass: 1,   bushes: 1,   rocks: 1 },
      high:   { pixels: 1.5,  msaa: 2, shadow: 2048, shafts: true,  blur: true,  grass: 1,   bushes: 1,   rocks: 1 },
      medium: { pixels: 1.25, msaa: 2, shadow: 1024, shafts: true,  blur: true,  grass: 0.5, bushes: 0.5, rocks: 0.6 },
      low:    { pixels: 1,    msaa: 2, shadow: 1024, shafts: false, blur: false, grass: 0.2, bushes: 0.25, rocks: 0.4 },
    },
  },

  // Difficulty: multipliers on the rivals' pace and aggression, and on the number of cars on the road.
  difficulty: {
    levels: ['easy', 'normal', 'hard'],
    easy: { pace: 0.62, corner: 0.48, aggression: 0.6, traffic: 0.7 },
    normal: { pace: 0.82, corner: 0.7, aggression: 1, traffic: 1 },
    hard: { pace: 1.04, corner: 1.02, aggression: 1.4, traffic: 1.2 },
  },

  // Bend warning on the HUD: looks this far ahead for bends at least this sharp (1/m).
  bendWarning: { ahead: 220, curvature: 0.0025 },

  // F3 performance readout: frame times are averaged and the worst taken over this many seconds.
  perf: { windowSeconds: 2 },

  controls: {
    throttle: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'],
    left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
    boost: ['Space', 'ShiftLeft'],
    punchLeft: ['KeyJ'], punchRight: ['KeyK'], kick: ['KeyL'],
    pause: ['KeyP', 'Escape'], confirm: ['Enter'], mute: ['KeyM'], camera: ['KeyC'], overlay: ['F3'],
  },
};
