// GravityWorks — boot, main loop, HUD wiring, deterministic shot mode.
// One job: own the browser side (canvas, toolbar, animation loop) and drive
// the pure world. Exposes window.__game for playtests and debugging.

import { MODES, STEP, TOOL_DEFS, WORLD } from './config.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { drawScene, spawnParticles, stepParticles } from './render.js';
import { getShot, setupShot } from './shots.js';
import { createGame, cycleGravity, resetGame, startCartTest, stepGame } from './world.js';
import { makeRng } from './random.js';

const params = new URLSearchParams(window.location.search);
const seed = parseInt(params.get('seed') || '1', 10) || 1;
const shotId = params.get('shot') ? parseInt(params.get('shot'), 10) : 0;
const startMode = params.get('mode') || 'free';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = createAudio();
const rng = makeRng(seed);

const game = {
  canvas,
  world: createGame(MODES[startMode] ? startMode : 'free', rng),
  paused: false,
  tool: 'grab',
  input: null,
  audio,
  onInput() {
    updateHud();
  },
  onModeChange() {
    updateHud();
    syncToolbar();
  },
  setTool(tool) {
    game.tool = tool;
    game.input.tool = tool;
    syncToolbar();
    updateHud();
  },
  setMode(modeId) {
    resetGame(game.world, modeId);
    game.onModeChange();
  },
  togglePause() {
    game.paused = !game.paused;
    updateHud();
  },
  cycleGravity() {
    const label = cycleGravity(game.world);
    updateHud();
    return label;
  },
  testCart() {
    startCartTest(game.world);
    updateHud();
  },
};

game.input = createInput(game);

// ------------------------------------------------------------ toolbar (DOM)

const toolbar = document.getElementById('toolbar');
const modeBar = document.getElementById('modebar');
const statusEl = document.getElementById('status');
const hintEl = document.getElementById('hint');
const testBtn = document.getElementById('test-cart');
const pauseBtn = document.getElementById('pause');
const resetBtn = document.getElementById('reset');
const undoBtn = document.getElementById('undo');

for (const mode of Object.values(MODES)) {
  const btn = document.createElement('button');
  btn.textContent = mode.label;
  btn.dataset.mode = mode.id;
  btn.className = 'mode-btn';
  btn.addEventListener('click', () => {
    audio.unlock();
    audio.play('click');
    game.setMode(mode.id);
  });
  modeBar.appendChild(btn);
}

for (const tool of TOOL_DEFS) {
  const btn = document.createElement('button');
  btn.textContent = `${tool.label} (${tool.key})`;
  btn.dataset.tool = tool.id;
  btn.className = 'tool-btn';
  btn.title = tool.hint;
  btn.addEventListener('click', () => {
    audio.unlock();
    audio.play('click');
    game.setTool(tool.id);
  });
  toolbar.appendChild(btn);
}

testBtn.addEventListener('click', () => {
  audio.unlock();
  if (game.world.mode === 'bridge') startCartTest(game.world);
});
pauseBtn.addEventListener('click', () => game.togglePause());
resetBtn.addEventListener('click', () => {
  game.setMode(game.world.mode);
});
undoBtn.addEventListener('click', () => game.input.undo());
window.addEventListener('pointerdown', () => audio.unlock(), { once: true });

function syncToolbar() {
  for (const btn of modeBar.querySelectorAll('.mode-btn')) {
    btn.classList.toggle('active', btn.dataset.mode === game.world.mode);
  }
  for (const btn of toolbar.querySelectorAll('.tool-btn')) {
    btn.classList.toggle('active', btn.dataset.tool === game.tool);
  }
  testBtn.style.display = game.world.mode === 'bridge' ? '' : 'none';
}

function starText(n) {
  return '★'.repeat(n) + '☆'.repeat(Math.max(0, 3 - n));
}

function updateHud() {
  const w = game.world;
  const parts = w.parts.filter((p) => p.kind !== 'cart' && p.kind !== 'anchor').length;
  let status = w.message || MODES[w.mode].hint;
  if (game.paused) status = '⏸ Paused — press Space to resume. ' + status;
  if (w.status === 'won') status = `${starText(w.stars)} ${w.message}`;
  else if (w.status === 'lost') status = `✖ ${w.message}`;
  statusEl.textContent = status;
  const bits = [`Mode: ${MODES[w.mode].label}`, `Parts: ${parts}/${WORLD.maxParts}`];
  if (w.mode === 'knockdown') bits.push(`Balls: ${w.ballsLeft}`, `Toppled: ${w.toppled}/${w.toppledTotal}`);
  if (w.mode === 'tower' && w.holdTime > 0) bits.push(`Hold: ${w.holdTime.toFixed(1)} / 8 s`);
  if (w.mode === 'bridge' && w.test.active) bits.push(`Test: ${w.test.time.toFixed(1)} s`);
  bits.push(`Gravity: ${['normal', 'low', 'off'][w.gravityLevel]}`);
  hintEl.textContent = bits.join('  •  ');
  pauseBtn.textContent = game.paused ? 'Resume (Space)' : 'Pause (Space)';
}

// ------------------------------------------------------------------ fx drain

function drainFx() {
  const w = game.world;
  if (w.fx.length === 0) return;
  const events = w.fx.splice(0, w.fx.length);
  spawnParticles(w, events);
  for (const ev of events) {
    if (ev.type === 'impact') audio.play('thud', ev.strength);
    else if (ev.type === 'boom') audio.play('boom');
    else if (ev.type === 'snap') audio.play('snap');
    else if (ev.type === 'weld') audio.play('weld');
    else if (ev.type === 'sound') audio.play(ev.name);
  }
}

// ------------------------------------------------------------------ main loop

let last = performance.now();
let acc = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!game.paused) {
    acc += dt;
    let steps = 0;
    while (acc >= STEP && steps < 10) {
      stepGame(game.world, STEP);
      acc -= STEP;
      steps += 1;
    }
    if (steps === 10) acc = 0;
    stepParticles(game.world, dt);
    drainFx();
  }
  drawScene(ctx, game.world, { preview: game.input.preview });
  updateHud();
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------------ shot mode

function runShot() {
  audio.enabled = false; // shots are silent by design
  // Each shot runs in its own mode (bridge needs the canyon, tower needs
  // the flag line): rebuild the world in that mode first.
  const shot = getShot(shotId);
  resetGame(game.world, shot.mode);
  syncToolbar(); // highlight the shot's mode (and show TEST CART in Bridge)
  const w = game.world;
  const ticks = setupShot(w, shotId);
  // Drain fx + particles so the final frame shows the blast/confetti.
  for (let i = 0; i < 30; i++) stepParticles(w, STEP);
  drainFx();
  for (let i = 0; i < 30; i++) stepParticles(w, STEP);
  drawScene(ctx, w, {});
  updateHud();
  window.__shotTicks = ticks;
  window.__shotReady = true;
}

// ------------------------------------------------------------------ boot

syncToolbar();
updateHud();
window.__game = game;

if (shotId) {
  // Deterministic shot: build + step synchronously, then render once.
  runShot();
} else {
  requestAnimationFrame(frame);
}
