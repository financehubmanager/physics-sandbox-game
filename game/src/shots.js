// shots.js — one clear job: build the exact frozen scenes the screenshots
// show. Each shot is a seeded scene stepped a fixed number of ticks, so
// re-shooting the same shot gives byte-identical pixels.
import { WORLD } from './config.js';
import { mulberry32 } from './random.js';
import { stepWorld, explodeAt } from './physics.js';
import { spawnPart, spawnBeam, weldBeamEnds } from './materials.js';
import { buildFreePlay, buildBridge, buildTower, buildKnockdown, makeGround, spawnExplosion, updateChallenge } from './world.js';

const STEP = WORLD.step;

function runTicks(world, n) {
  for (let i = 0; i < n; i++) stepWorld(world, STEP);
}

function buildPlankBridge(world) {
  // Segments overlap their neighbours by ~30 px so the second weld pin
  // (18 px in from each end) catches the next plank and the bridge is stiff.
  const beams = [];
  const segments = [
    [420, 658, 545, 663],
    [515, 662, 665, 667],
    [635, 666, 785, 663],
    [755, 662, 860, 658],
  ];
  for (const [x0, y0, x1, y1] of segments) {
    const beam = spawnBeam(world, 'wood', x0, y0, x1, y1);
    weldBeamEnds(world, beam);
    beams.push(beam);
  }
  return beams;
}

export function buildShot(game, shotName) {
  const rng = mulberry32(1);
  game.rng = rng;
  const world = game.world;
  world.bodies = [];
  world.joints = [];
  world.particles = [];
  world.contacts.clear();
  world.time = 0;

  if (shotName === 'bridge') {
    const state = buildBridge(world, rng);
    game.challenge = state;
    buildPlankBridge(world);
    // Cart already rolling mid-bridge.
    const cart = state.cart;
    cart.chassis.x = 620;
    cart.chassis.y = 598;
    cart.wheelL.x = 584; cart.wheelL.y = 628;
    cart.wheelR.x = 656; cart.wheelR.y = 628;
    cart.wheelL.av = 6; cart.wheelR.av = 6;
    state.testRunning = true;
    runTicks(world, 150);
    state.testRunning = false;
    state.status = 'idle';
    state.message = 'Build a bridge across the canyon, then press TEST CART.';
  } else if (shotName === 'tower') {
    const state = buildTower(world, rng);
    game.challenge = state;
    // A tall tower of crates, six rows high, reaching the flag. Crates
    // stack directly on each other (exact 52 px spacing, no plank shelves:
    // a plank shelf between rows cannot carry multi-row loads in this
    // engine, while a crate stack stands perfectly still and wins).
    let y = WORLD.groundY - 26;
    for (let row = 0; row < 6; row++) {
      spawnPart(world, 'crate', 600, y);
      spawnPart(world, 'crate', 660, y);
      y -= 52;
    }
    spawnPart(world, 'balloon', 760, 300);
    // Run the REAL challenge until it is won: the status line shows the
    // genuine hold time, never a staged number (KRITIS-1 fix).
    for (let t = 0; t < 120 * 9.5; t++) {
      stepWorld(world, STEP);
      updateChallenge(world, state, STEP, rng);
      if (state.status === 'won') break;
    }
  } else if (shotName === 'collapse') {
    const state = buildKnockdown(world, rng);
    game.challenge = state;
    runTicks(world, 60);
    // A keg goes off at the tower's foot: debris mid-air, dust everywhere.
    const keg = spawnPart(world, 'bomb', 830, 520);
    runTicks(world, 30);
    spawnExplosion(world, rng, keg.x, keg.y);
    explodeAt(world, keg.x, keg.y, 260, 90);
    world.bodies = world.bodies.filter((b) => b !== keg);
    spawnPart(world, 'ball', 300, 300);
    // The status line reports the real topple count and the real balls
    // left, from the same challenge logic the live game uses — no staged
    // numbers (SEDANG-1 fix). 72 ticks (0.6 s) freezes the blast while
    // debris is still visibly flying and the count has genuinely moved.
    for (let t = 0; t < 72; t++) {
      stepWorld(world, STEP);
      updateChallenge(world, state, STEP, rng);
    }
  } else {
    // 'start' and anything else: free play, settled for two seconds.
    // The balloon goes in last so it is still in frame when the shot lands.
    const state = buildFreePlay(world, rng);
    game.challenge = state;
    runTicks(world, 210);
    spawnPart(world, 'wheel', 420, 300);
    spawnPart(world, 'ball', 760, 200);
    runTicks(world, 30);
  }
  world.paused = true;
  game.renderOnce();
}
