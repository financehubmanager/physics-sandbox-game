// GravityWorks — shared constants: world size, physics tuning, modes, palette.
// One job: every number the rest of the game agrees on lives here.

export const STEP = 1 / 120; // fixed physics timestep (seconds)

export const WORLD = {
  width: 1280,
  height: 720,
  groundTop: 660, // y of the top of the ground
  gravity: 1500, // px / s^2
  maxParts: 220, // cap on player-placed parts
  maxBodies: 400,
};

export const MODES = {
  free: {
    id: 'free',
    label: 'Free Play',
    hint: 'Build anything. Drag parts, throw them, blow them up. No goal, no timer.',
  },
  bridge: {
    id: 'bridge',
    label: 'Bridge',
    hint: 'Span the canyon with beams — overlap beam ends so the welds hold — then press TEST CART.',
    gapLeft: 480,
    gapRight: 800,
    goalX: 830, // cart chassis must pass this x to win
    testTimeout: 25, // absolute test limit (seconds)
    stuckTimeout: 6, // no forward progress for this long = stuck
    stuckSlack: 5, // px of progress that resets the stuck timer
  },
  tower: {
    id: 'tower',
    label: 'Tower',
    hint: 'Stack crates and beams above the red FLAG LINE and hold them there for 8 seconds.',
    flagY: 380, // tower top must stay above this line (smaller y = higher)
    holdSeconds: 8,
  },
  knockdown: {
    id: 'knockdown',
    label: 'Knockdown',
    hint: 'Topple the tower with 3 balls. Drag a ball to throw it — kegs work too.',
    balls: 3,
    toppleNeeded: 8, // blocks that must be knocked out of place
    toppleShift: 70, // px a block must move (or 0.5 rad tilt) to count as toppled
    settleSeconds: 2.5, // all balls still this long with 0 left = lost
  },
};

// Star thresholds for Bridge: fewer parts = more stars.
export const BRIDGE_STARS = { three: 8, two: 12 };

export const TOOL_DEFS = [
  { id: 'grab', label: 'Grab', key: '1', hint: 'Drag bodies, fling to throw' },
  { id: 'wood', label: 'Wood Beam', key: '2', hint: 'Drag to draw a beam (snaps to grid)' },
  { id: 'steel', label: 'Steel Beam', key: '3', hint: 'Heavier, stronger beam' },
  { id: 'rope', label: 'Rope', key: '4', hint: 'Click two points to tie them' },
  { id: 'wheel', label: 'Wheel', key: '5', hint: 'Click to drop a wheel' },
  { id: 'ball', label: 'Ball', key: '6', hint: 'Click to drop a bouncy ball' },
  { id: 'crate', label: 'Crate', key: '7', hint: 'Click to drop a heavy crate' },
  { id: 'balloon', label: 'Balloon', key: '8', hint: 'Click to release a balloon' },
  { id: 'keg', label: 'Powder Keg', key: '9', hint: 'Click to place — explodes on hard impact' },
  { id: 'eraser', label: 'Eraser', key: '0', hint: 'Click a part to remove it' },
];

export const PALETTE = {
  skyTop: '#7ec8f7',
  skyMid: '#bfe6fb',
  skyBottom: '#e8f6ff',
  sun: '#ffd94d',
  hillFar: '#9ed08a',
  hillNear: '#7cbf6a',
  grass: '#58a34a',
  dirt: '#8a5a33',
  dirtDark: '#6e4525',
  cliff: '#a06a3f',
  wood: '#b07a3e',
  woodDark: '#8a5c28',
  steel: '#7d8aa0',
  steelDark: '#5a6678',
  crate: '#c98f4e',
  crateDark: '#9c6a33',
  ball: '#e74c3c',
  wheel: '#3a3f4a',
  balloon: '#e75480',
  keg: '#4a3226',
  rope: '#d9c08a',
  flagRed: '#e33e2b',
  ink: '#22303c',
  panel: '#f4efe4',
};
