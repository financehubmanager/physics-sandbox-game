// world.js — one clear job: build the scenes and run the challenges.
// Free Play plus three goals: Bridge, Tower and Knockdown. Each scene is a
// list of bodies and joints; each challenge is a small state machine.
import { WORLD } from './config.js';
import { makeBody, addBody, makeRopeJoint } from './physics.js';
import { spawnPart, spawnBeam, spawnCart, weldBeamEnds } from './materials.js';
import { rangeRandom } from './random.js';

export function makeGround(world, x0, x1, topY) {
  const ground = makeBody('box', {
    x: (x0 + x1) / 2, y: topY + 60, w: x1 - x0, h: 120,
    isStatic: true, friction: 0.8, restitution: 0, material: 'ground',
  });
  addBody(world, ground);
  return ground;
}

function makePlatform(world, x, y, w) {
  const p = makeBody('box', {
    x, y, w, h: 18, isStatic: true, friction: 0.8, restitution: 0, material: 'ground',
  });
  p.data.platform = true;
  addBody(world, p);
  return p;
}

// ---- particles (drawn by render.js, simulated here) ----

export function spawnDust(world, rng, x, y, count, big) {
  for (let i = 0; i < count; i++) {
    world.particles.push({
      kind: 'dust',
      x: x + rangeRandom(rng, -14, 14), y: y + rangeRandom(rng, -6, 6),
      vx: rangeRandom(rng, -60, 60), vy: rangeRandom(rng, -90, -10),
      life: rangeRandom(rng, 0.4, 0.9), maxLife: 0.9,
      size: big ? rangeRandom(rng, 8, 16) : rangeRandom(rng, 4, 9),
    });
  }
}

export function spawnExplosion(world, rng, x, y) {
  for (let i = 0; i < 42; i++) {
    const a = rng() * Math.PI * 2;
    const speed = rangeRandom(rng, 120, 520);
    world.particles.push({
      kind: 'spark',
      x, y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 120,
      life: rangeRandom(rng, 0.35, 0.8), maxLife: 0.8,
      size: rangeRandom(rng, 3, 7),
    });
  }
  spawnDust(world, rng, x, y, 14, true);
}

export function spawnConfetti(world, rng, x, y) {
  const colors = ['#e84a5f', '#ffd94d', '#4d9de0', '#7ec850', '#ff8c42'];
  for (let i = 0; i < 60; i++) {
    world.particles.push({
      kind: 'confetti',
      x: x + rangeRandom(rng, -30, 30), y: y + rangeRandom(rng, -10, 10),
      vx: rangeRandom(rng, -140, 140), vy: rangeRandom(rng, -320, -60),
      life: rangeRandom(rng, 1.2, 2.2), maxLife: 2.2,
      size: rangeRandom(rng, 4, 8),
      color: colors[i % colors.length],
    });
  }
}

// ---- scenes ----

export function buildFreePlay(world, rng) {
  makeGround(world, 0, WORLD.width, WORLD.groundY);
  makePlatform(world, 180, 520, 220);
  makePlatform(world, 1020, 470, 240);
  makePlatform(world, 640, 380, 160);
  // A little starter house of planks, already standing.
  const wallL = spawnBeam(world, 'wood', 880, 660, 880, 540);
  const wallR = spawnBeam(world, 'wood', 1000, 660, 1000, 540);
  const roofL = spawnBeam(world, 'wood', 880, 540, 940, 488);
  const roofR = spawnBeam(world, 'wood', 1000, 540, 940, 488);
  for (const beam of [wallL, wallR, roofL, roofR]) weldBeamEnds(world, beam);
  spawnPart(world, 'ball', 300, 300);
  spawnPart(world, 'ball', 340, 240);
  spawnPart(world, 'crate', 640, 320);
  spawnPart(world, 'wheel', 520, 600);
  spawnPart(world, 'balloon', 200, 420);
  // A rope swing hanging from the high platform.
  const platform = world.bodies.find((b) => b.isStatic && b.data.platform && b.x === 640);
  const swingSeat = spawnPart(world, 'crate', 640, 470);
  if (platform) {
    const rope = makeRopeJoint(platform, swingSeat, 0, 9, 0, -26, 95, 3000);
    world.joints.push(rope);
  }
  return { mode: 'free' };
}

export function buildBridge(world, rng) {
  // Two cliffs with a canyon between them. The cart starts on the left.
  makeGround(world, 0, 430, WORLD.groundY);
  makeGround(world, 850, WORLD.width, WORLD.groundY);
  const cart = spawnCart(world, 260, WORLD.groundY - 22);
  // Starter planks lie flat on the left cliff, well clear of the cart's
  // wheels (left wheel spans x 202–246): they used to spawn floating at
  // (300–400, y 560–600), right in front of the right wheel, and could
  // land on it and jam the cart forever (KRITIS-2 fix). The crate moved
  // left for the same reason (was x 180, overlapping the wheel's path).
  spawnBeam(world, 'wood', 70, 652, 170, 652);
  spawnBeam(world, 'wood', 80, 636, 180, 636);
  spawnPart(world, 'crate', 140, 620);
  return {
    mode: 'bridge',
    cart,
    goalX: 900,
    status: 'idle',
    // Tip: a bridge of end-to-end beams folds — overlap beam ends so the
    // second weld pin catches and the joint holds stiff.
    message: 'Build a bridge across the canyon — overlap beam ends so they weld stiff — then press TEST CART.',
    stars: 0,
    testRunning: false,
    // Cart-test watchdog (KRITIS-2 fix): a jammed cart must resolve.
    testTime: 0,
    stuckTimer: 0,
    bestX: 260,
  };
}

export function buildTower(world, rng) {
  makeGround(world, 0, WORLD.width, WORLD.groundY);
  // Flag line: the top of any player part must cross it and hold 8 seconds.
  // No starter parts here: two crates + a beam used to spawn exactly where
  // a tower is built (x 540–660), so anything placed there spawned
  // intersecting them and was flung sideways (KRITIS-1 fix). The player
  // builds from scratch on empty ground.
  const flagY = 380;
  return {
    mode: 'tower',
    flagY,
    status: 'idle',
    message: 'Build a tower that reaches the red flag line and holds for 8 s.',
    stars: 0,
    holdTime: 0,
    holdNeeded: 8,
  };
}

export function buildKnockdown(world, rng) {
  makeGround(world, 0, WORLD.width, WORLD.groundY);
  makePlatform(world, 900, 560, 320);
  // A tower of crates and planks on the platform.
  const towerBlocks = [];
  for (let row = 0; row < 4; row++) {
    const y = 560 - 26 - row * 54;
    towerBlocks.push(spawnPart(world, 'crate', 860, y));
    towerBlocks.push(spawnPart(world, 'crate', 920, y));
    if (row < 3) {
      const plank = spawnBeam(world, 'wood', 830, y - 28, 950, y - 28);
      towerBlocks.push(plank);
    }
  }
  towerBlocks.push(spawnPart(world, 'ball', 890, 560 - 26 - 4 * 54));
  return {
    mode: 'knockdown',
    towerBlocks,
    platformTop: 560,
    ballsLeft: 3,
    status: 'idle',
    message: 'Drag a wrecking ball and let go to throw it. Topple the tower!',
    stars: 0,
  };
}

// How much of the Knockdown tower has fallen. Shared by the live challenge
// and the collapse screenshot so both report the same real numbers.
export function knockdownProgress(world, state) {
  const fallen = state.towerBlocks.filter((b) => !world.bodies.includes(b) || b.y > state.platformTop + 40 || Math.abs(b.x - 890) > 260).length;
  return { fallen, total: state.towerBlocks.length, ratio: fallen / state.towerBlocks.length };
}

// Structural parts only: crates and beams. A balloon, ball, wheel or keg
// is not a tower — counting them let one balloon "hold" the flag line and
// win Tower without building anything (KRITIS-1 fix).
const STRUCTURAL_MATERIALS = ['crate', 'wood', 'steel'];

// ---- challenge updates: called once per rendered frame ----

export function updateChallenge(world, state, dt, rng) {
  if (!state) return;
  if (state.mode === 'bridge') {
    if (!state.testRunning) return;
    const cart = state.cart;
    // Motor drive: the wheels are spun to a fixed speed every frame. The
    // solver's friction then turns that spin into forward roll, exactly as
    // a single driven wheel rolls on flat ground. (An asymptotic approach
    // here loses to the solver, which strips the spin back every step.)
    cart.wheelL.av = 6;
    cart.wheelR.av = 6;
    // Test watchdog (KRITIS-2 fix): a cart that stops moving forward is
    // stuck, not still testing — resolve it instead of hanging forever.
    if (state.testTime === undefined) { state.testTime = 0; state.stuckTimer = 0; state.bestX = cart.chassis.x; }
    state.testTime += dt;
    if (cart.chassis.x > state.bestX + 5) { state.bestX = cart.chassis.x; state.stuckTimer = 0; }
    else { state.stuckTimer += dt; }
    const playerParts = world.bodies.filter((b) => !b.isStatic && !b.data.cart).length;
    if (cart.chassis.x > state.goalX) {
      state.status = 'won';
      state.testRunning = false;
      state.stars = playerParts <= 8 ? 3 : playerParts <= 12 ? 2 : 1;
      state.message = `The cart crossed! ${state.stars} star${state.stars > 1 ? 's' : ''} — built with ${playerParts} parts.`;
      spawnConfetti(world, rng, cart.chassis.x, cart.chassis.y - 60);
    } else if (cart.chassis.y > WORLD.groundY + 120 || cart.chassis.x < 40) {
      state.status = 'lost';
      state.testRunning = false;
      state.message = 'The cart fell into the canyon. Strengthen the bridge and test again.';
    } else if (state.stuckTimer > 6) {
      state.status = 'lost';
      state.testRunning = false;
      state.message = 'The cart is stuck — it has not moved forward for 6 s. Clear the wheels and strengthen the bridge.';
    } else if (state.testTime > 25) {
      state.status = 'lost';
      state.testRunning = false;
      state.message = 'The cart ran out of time. Strengthen the bridge and test again.';
    }
  } else if (state.mode === 'tower') {
    // Highest point of a structural player part (crate or beam).
    let topY = Infinity;
    for (const b of world.bodies) {
      if (b.isStatic || !STRUCTURAL_MATERIALS.includes(b.material)) continue;
      const r = b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2;
      topY = Math.min(topY, b.y - r * 0.7);
    }
    if (topY < state.flagY) {
      state.holdTime += dt;
      state.status = 'holding';
      if (state.holdTime >= state.holdNeeded) {
        state.status = 'won';
        state.stars = state.holdTime >= state.holdNeeded ? 3 : 1;
        state.message = 'The tower held above the flag line for 8 seconds. 3 stars!';
        spawnConfetti(world, rng, 640, 240);
      } else {
        state.message = `Holding above the line… ${state.holdTime.toFixed(1)} / ${state.holdNeeded} s`;
      }
    } else {
      state.holdTime = 0;
      if (state.status === 'holding') {
        state.status = 'idle';
        state.message = 'The tower slipped below the flag line. Build higher and steadier.';
      }
    }
  } else if (state.mode === 'knockdown') {
    const { fallen, total, ratio } = knockdownProgress(world, state);
    if (ratio >= 0.8 && state.status !== 'won') {
      state.status = 'won';
      state.stars = state.ballsLeft === 3 ? 3 : state.ballsLeft === 2 ? 2 : 1;
      state.message = `Tower down! ${state.stars} star${state.stars > 1 ? 's' : ''} — ${state.ballsLeft} ball${state.ballsLeft === 1 ? '' : 's'} left.`;
      spawnConfetti(world, rng, 890, 420);
    } else if (state.status !== 'won') {
      state.message = `Toppled ${fallen} / ${total} blocks. ${state.ballsLeft} ball${state.ballsLeft === 1 ? '' : 's'} left.`;
      // Out of balls (SEDANG-1 fix): once the last ball has come to rest
      // and the player is not still holding one, the round is over.
      if (state.ballsLeft === 0) {
        const heldBall = world.grabbedBody && world.grabbedBody.material === 'ball';
        // Only balls the player threw count as "still in play" — the
        // tower's own top ball is scenery, not a throw.
        const anyMoving = world.bodies.some((b) => b.material === 'ball' && !b.isStatic && !state.towerBlocks.includes(b) && !b.sleep && Math.hypot(b.vx, b.vy) > 40);
        if (!heldBall && !anyMoving) {
          state.outTimer = (state.outTimer || 0) + dt;
          if (state.outTimer > 2.5) {
            state.status = 'lost';
            state.message = 'Out of balls! The tower still stands. Press R to try again.';
          }
        } else {
          state.outTimer = 0;
        }
      } else {
        state.outTimer = 0;
      }
    }
  }
}

export function countPlayerParts(world) {
  return world.bodies.filter((b) => !b.isStatic).length;
}
