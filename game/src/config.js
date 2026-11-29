// config.js — constants, palette and material table for GravityWorks.
// One clear job: every tunable number and colour lives here, nowhere else.
export const WORLD = {
  width: 1280,
  height: 720,
  gravity: 1400, // px / s^2, y points down
  groundY: 660, // top surface of the ground
  step: 1 / 120, // fixed physics timestep
  solverIterations: 10,
  maxBodies: 220,
  sleepSpeed: 14, // px/s under which a body may fall asleep
  sleepTime: 0.6, // seconds of stillness before sleeping
  slop: 0.5,
  baumgarte: 0.2,
  restitutionThreshold: 120, // approach speed needed for any bounce
};

export const PALETTE = {
  skyTop: '#7ec8ee',
  skyBottom: '#dff3fb',
  sun: '#ffd94d',
  cloud: 'rgba(255,255,255,0.92)',
  hillFar: '#8fc7a3',
  hillNear: '#6db387',
  groundTop: '#7ec850',
  groundDirt: '#8a5a33',
  groundDirtDark: '#6f4525',
  cliffRock: '#9a8f85',
  cliffRockDark: '#7d7268',
  wood: '#b5772f',
  woodDark: '#8a5a1d',
  woodLight: '#d99a4a',
  steel: '#7d8aa0',
  steelDark: '#55627a',
  steelLight: '#aeb9cc',
  rope: '#c9a86a',
  wheel: '#3a3f4a',
  wheelHub: '#e8b13c',
  ball: '#e84a5f',
  ballStripe: '#ffffff',
  crate: '#a5672e',
  crateDark: '#7d4c1f',
  balloon: '#ff5d8f',
  bomb: '#c22e2e',
  bombDark: '#7d1a1a',
  ghost: 'rgba(255,255,255,0.55)',
  uiInk: '#22303c',
};

// Materials: density (mass per area), friction, restitution, look.
export const MATERIALS = {
  wood: { density: 0.0016, friction: 0.55, restitution: 0.08, label: 'Wood beam' },
  steel: { density: 0.0042, friction: 0.35, restitution: 0.05, label: 'Steel beam' },
  wheel: { density: 0.0022, friction: 0.9, restitution: 0.25, label: 'Wheel' },
  ball: { density: 0.0012, friction: 0.4, restitution: 0.82, label: 'Bouncy ball' },
  crate: { density: 0.003, friction: 0.7, restitution: 0.05, label: 'Heavy crate' },
  balloon: { density: 0.0004, friction: 0.2, restitution: 0.4, label: 'Balloon' },
  bomb: { density: 0.002, friction: 0.5, restitution: 0.15, label: 'Powder keg' },
  ground: { density: 0, friction: 0.8, restitution: 0.0, label: 'Ground' },
};

export const TOOLS = [
  { id: 'drag', key: '1', label: 'Drag', hint: 'Drag parts to throw them. Click a keg to light it.' },
  { id: 'wood', key: '2', label: 'Wood beam', hint: 'Drag to draw a wooden beam. Ends weld to parts they touch.' },
  { id: 'steel', key: '3', label: 'Steel beam', hint: 'Drag to draw a heavy steel beam. Strong joints, heavy load.' },
  { id: 'rope', key: '4', label: 'Rope', hint: 'Drag between two parts to tie them with rope.' },
  { id: 'wheel', key: '5', label: 'Wheel', hint: 'Click to drop a wheel. It rolls and grips.' },
  { id: 'ball', key: '6', label: 'Ball', hint: 'Click to drop a bouncy ball.' },
  { id: 'crate', key: '7', label: 'Crate', hint: 'Click to drop a heavy crate.' },
  { id: 'balloon', key: '8', label: 'Balloon', hint: 'Click to release a balloon. It floats up and lifts light things.' },
  { id: 'bomb', key: '9', label: 'Powder keg', hint: 'Click to drop a keg. It blows up on a hard hit — or when you click it.' },
  { id: 'erase', key: '0', label: 'Eraser', hint: 'Click a part to remove it. Joints attached to it go too.' },
];

export const MODES = [
  { id: 'free', label: 'Free Play' },
  { id: 'bridge', label: 'Bridge' },
  { id: 'tower', label: 'Tower' },
  { id: 'knockdown', label: 'Knockdown' },
];
