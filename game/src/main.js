// main.js — one clear job: boot the game, wire the UI, run the loop.
// The simulation lives in physics.js, the scenes in world.js, the painting
// in render.js; this file only connects them and owns the HUD state.
import { WORLD, TOOLS, MODES } from './config.js';
import { mulberry32 } from './random.js';
import { makeWorld, stepWorld, removeBody, explodeAt, wakeBody } from './physics.js';
import { makeScenery, renderWorld } from './render.js';
import { makeAudio } from './audio.js';
import { makeInput } from './input.js';
import { buildFreePlay, buildBridge, buildTower, buildKnockdown, updateChallenge, spawnDust, spawnExplosion, countPlayerParts } from './world.js';
import { buildShot } from './shots.js';

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '1');

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');
canvas.width = WORLD.width;
canvas.height = WORLD.height;

const rng = mulberry32(seed);
const scenery = makeScenery(mulberry32(7));
const audio = makeAudio();

const world = makeWorld({
  onImpact: (a, b, speed, x, y) => {
    spawnDust(world, rng, x, y, speed > 600 ? 8 : 4, speed > 600);
    audio.thud(speed);
    if (speed > 520) {
      if (a.material === 'bomb') detonateBomb(a);
      if (b.material === 'bomb') detonateBomb(b);
    }
    if (speed > 900) audio.creak();
  },
  onExplode: (x, y) => {
    spawnExplosion(world, rng, x, y);
  },
});

const game = {
  canvas, world, rng, audio,
  challenge: null,
  mode: 'free',
  paused: false,
  gravityMode: 0, // 0 normal, 1 moon, 2 zero-g
  undoStack: [],
  input: null,
};
window.__game = game; // debug hook: lets a playtest read world state

function detonateBomb(body) {
  if (!world.bodies.includes(body)) return;
  spawnExplosion(world, rng, body.x, body.y);
  explodeAt(world, body.x, body.y, 260, 90);
  audio.boom();
  removeBodyTracked(body);
}
game.detonateBomb = detonateBomb;

function addBodyTracked(body, joints = []) {
  game.undoStack.push({ type: 'add', bodies: body ? [body] : [], joints });
  if (game.undoStack.length > 60) game.undoStack.shift();
  updateStatus();
}
game.addBodyTracked = addBodyTracked;

function removeBodyTracked(body) {
  const joints = world.joints.filter((j) => j.a === body || j.b === body);
  removeBody(world, body);
  game.undoStack.push({ type: 'remove', bodies: [body], joints });
  if (game.undoStack.length > 60) game.undoStack.shift();
  updateStatus();
}
game.removeBodyTracked = removeBodyTracked;

game.undo = function undo() {
  const entry = game.undoStack.pop();
  if (!entry) return;
  if (entry.type === 'add') {
    for (const b of entry.bodies) removeBody(world, b);
    world.joints = world.joints.filter((j) => !entry.joints.includes(j));
    // A wrecking ball spawn undone never got thrown: refund it.
    if (entry.bodies.length === 1 && entry.bodies[0].material === 'ball'
      && game.challenge && game.challenge.mode === 'knockdown') {
      game.challenge.ballsLeft = Math.min(3, game.challenge.ballsLeft + 1);
    }
  } else if (entry.type === 'remove') {
    for (const b of entry.bodies) world.bodies.push(b);
    for (const j of entry.joints) world.joints.push(j);
  } else if (entry.type === 'clear') {
    for (const b of entry.bodies) world.bodies.push(b);
    for (const j of entry.joints) world.joints.push(j);
  }
  updateStatus();
};

game.clearParts = function clearParts() {
  const bodies = world.bodies.filter((b) => !b.isStatic);
  const joints = [...world.joints];
  for (const b of bodies) removeBody(world, b);
  world.joints = [];
  game.undoStack.push({ type: 'clear', bodies, joints });
  updateStatus();
};

game.togglePause = function togglePause() {
  world.paused = !world.paused;
  pauseButton.textContent = world.paused ? '▶ Play' : '⏸ Pause';
};

game.resetMode = function resetMode() {
  setMode(game.mode, true);
};

game.cycleGravity = function cycleGravity() {
  game.gravityMode = (game.gravityMode + 1) % 3;
  const scales = [1, 0.4, 0];
  const names = ['Earth gravity', 'Moon gravity', 'Zero gravity'];
  world.gravityScale = scales[game.gravityMode];
  gravityButton.textContent = `Gravity: ${names[game.gravityMode]}`;
};

// ---- modes ----

function setMode(mode, rebuild) {
  if (!rebuild && mode === game.mode) return;
  game.mode = mode;
  world.bodies = [];
  world.joints = [];
  world.particles = [];
  world.contacts.clear();
  world.time = 0;
  world.paused = false;
  game.undoStack = [];
  pauseButton.textContent = '⏸ Pause';
  let state;
  if (mode === 'bridge') state = buildBridge(world, rng);
  else if (mode === 'tower') state = buildTower(world, rng);
  else if (mode === 'knockdown') state = buildKnockdown(world, rng);
  else state = buildFreePlay(world, rng);
  game.challenge = state;
  for (const btn of modeButtons) btn.classList.toggle('active', btn.dataset.mode === mode);
  testButton.style.display = mode === 'bridge' ? '' : 'none';
  updateStatus();
}
game.setMode = setMode;

// ---- HUD ----

const toolbar = document.getElementById('toolbar');
const modeBar = document.getElementById('mode-bar');
const statusText = document.getElementById('status-text');
const partsText = document.getElementById('parts-text');
const fpsText = document.getElementById('fps-text');
const starsText = document.getElementById('stars-text');
const pauseButton = document.getElementById('btn-pause');
const gravityButton = document.getElementById('btn-gravity');
const testButton = document.getElementById('btn-test');
const modeButtons = [];

for (const mode of MODES) {
  const btn = document.createElement('button');
  btn.textContent = mode.label;
  btn.dataset.mode = mode.id;
  btn.className = 'mode-btn';
  btn.addEventListener('click', () => { audio.unlock(); audio.click(); setMode(mode.id); });
  modeBar.appendChild(btn);
  modeButtons.push(btn);
}

const toolButtons = [];
for (const tool of TOOLS) {
  const btn = document.createElement('button');
  btn.className = 'tool-btn';
  btn.innerHTML = `<span class="tool-key">${tool.key}</span><span class="tool-label">${tool.label}</span>`;
  btn.title = tool.hint;
  btn.addEventListener('click', () => {
    audio.unlock();
    audio.click();
    game.input.tool = tool.id;
    for (const b of toolButtons) b.classList.toggle('active', b === btn);
    statusText.textContent = tool.hint;
  });
  toolbar.appendChild(btn);
  toolButtons.push(btn);
}
toolButtons[0].classList.add('active');

pauseButton.addEventListener('click', () => { audio.unlock(); game.togglePause(); });
gravityButton.addEventListener('click', () => { audio.unlock(); game.cycleGravity(); });
document.getElementById('btn-clear').addEventListener('click', () => { audio.unlock(); game.clearParts(); });
document.getElementById('btn-undo').addEventListener('click', () => { audio.unlock(); game.undo(); });
document.getElementById('btn-sound').addEventListener('click', (e) => {
  const muted = audio.toggleMute();
  e.currentTarget.textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
});
testButton.addEventListener('click', () => {
  const ch = game.challenge;
  if (!ch || ch.mode !== 'bridge') return;
  ch.testRunning = true;
  ch.status = 'running';
  ch.testTime = 0;
  ch.stuckTimer = 0;
  ch.bestX = ch.cart.chassis.x;
  ch.message = 'Cart rolling…';
  audio.click();
  updateStatus();
});

function starString(n) {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
}

function updateStatus() {
  const ch = game.challenge;
  if (ch) {
    statusText.textContent = ch.message || '';
    starsText.textContent = ch.stars ? `Stars: ${starString(ch.stars)}` : '';
  }
  partsText.textContent = `Parts: ${countPlayerParts(world)} / ${WORLD.maxBodies}`;
}

// ---- input ----

game.input = makeInput(game);

game.renderOnce = function renderOnce() {
  renderWorld(ctx, world, scenery, {
    ghost: game.input.ghost,
    grabbed: game.input.grabbed,
    challenge: game.challenge,
  });
};

// ---- boot ----

if (shotName) {
  buildShot(game, shotName);
  updateStatus();
} else {
  setMode('free', true);
}

// ---- main loop: fixed timestep, decoupled from frame rate ----

let lastTime = performance.now();
let accumulator = 0;
let fpsEMA = 60;
let lastFpsUpdate = 0;

function frame(now) {
  requestAnimationFrame(frame);
  let frameDt = (now - lastTime) / 1000;
  lastTime = now;
  if (frameDt > 0.1) frameDt = 0.1;
  fpsEMA = fpsEMA * 0.95 + (1 / Math.max(frameDt, 1e-4)) * 0.05;
  if (now - lastFpsUpdate > 500) {
    fpsText.textContent = `FPS: ${Math.round(fpsEMA)}`;
    lastFpsUpdate = now;
  }
  if (!world.paused) {
    accumulator += frameDt;
    let steps = 0;
    while (accumulator >= WORLD.step && steps < 10) {
      stepWorld(world, WORLD.step);
      accumulator -= WORLD.step;
      steps++;
    }
    if (steps >= 10) accumulator = 0;
    updateChallenge(world, game.challenge, frameDt, rng);
    if (game.challenge && (game.challenge.status === 'won' || game.challenge.status === 'lost')) {
      if (game.challenge.status === 'won' && !game.challenge._announced) {
        game.challenge._announced = true;
        audio.win();
      } else if (game.challenge.status === 'lost' && !game.challenge._announced) {
        game.challenge._announced = true;
        audio.lose();
      }
    }
  }
  // Challenge messages can change without the sim running (tower hold).
  updateStatus();
  game.renderOnce();
}

if (!shotName) requestAnimationFrame(frame);
