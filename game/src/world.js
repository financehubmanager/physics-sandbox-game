// GravityWorks — the game world: modes, setups, and challenge rules.
// One job: own the mode state (Free Play / Bridge / Tower / Knockdown),
// build each scene, and decide won / lost. Pure logic — no DOM, no canvas,
// so the Node tests can drive it directly.
//
// Acceptance rules baked in here:
// - Bridge: a test always ends (stuck watchdog 6 s, absolute limit 25 s).
// - Tower: hold is measured from STRUCTURAL parts only (crate / wood /
//   steel) — a balloon floating up can never win it.
// - Knockdown: the 3-ball counter is enforced; 0 balls left with the tower
//   still standing and every thrown ball settled means lost.

import { BRIDGE_STARS, MODES, WORLD } from './config.js';
import { KIND_INFO, spawnBeam, spawnCart, spawnCrate } from './materials.js';
import {
  bodyTopY,
  createBody,
  createWorld,
  removeBody,
  stepWorld,
  wakeBody,
} from './physics.js';
import { STEP } from './config.js';

export function createGame(modeId, rng) {
  const w = createWorld(rng);
  w.mode = modeId;
  w.parts = [];
  w.status = 'idle'; // idle | testing | holding | won | lost
  w.message = '';
  w.stars = 0;
  w.holdTime = 0;
  w.ballsLeft = MODES.knockdown.balls;
  w.thrownBalls = [];
  w.knockSettle = 0;
  w.toppled = 0;
  w.toppledTotal = 0;
  w.test = { active: false, time: 0, maxX: 0, stuckTime: 0 };
  w.gravityLevel = 0;
  w.undoStack = [];
  w.cart = null;
  w.grabbedBody = null;
  setupMode(w, modeId);
  return w;
}

export function resetGame(w, modeId) {
  const rng = w.rng;
  const fresh = createGame(modeId, rng);
  // Keep the same object identity (the renderer holds a reference).
  for (const key of Object.keys(fresh)) w[key] = fresh[key];
  return w;
}

function addGround(w, x, width) {
  const ground = createBody({
    kind: 'ground',
    shape: { type: 'box', w: width, h: 120 },
    x: x + width / 2,
    y: WORLD.groundTop + 60,
    static: true,
    friction: 0.8,
  });
  w.bodies.push(ground);
  return ground;
}

function addWalls(w) {
  for (const x of [-50, WORLD.width + 50]) {
    const wall = createBody({
      kind: 'wall',
      shape: { type: 'box', w: 100, h: 900 },
      x,
      y: 300,
      static: true,
    });
    w.bodies.push(wall);
  }
}

function setupMode(w, modeId) {
  w.parts = [];
  addWalls(w);
  if (modeId === 'bridge') {
    addGround(w, 0, MODES.bridge.gapLeft);
    addGround(w, MODES.bridge.gapRight, WORLD.width - MODES.bridge.gapRight);
    // Starter planks lying flat on the left cliff, far from the cart wheels.
    spawnBeam(w, 'wood', 60, 652, 190, 652);
    spawnBeam(w, 'wood', 60, 636, 190, 636);
    spawnCrate(w, 230, 634);
    w.cart = spawnCart(w, 320, 639);
    w.message = MODES.bridge.hint;
  } else if (modeId === 'tower') {
    addGround(w, 0, WORLD.width);
    w.message = MODES.tower.hint;
  } else if (modeId === 'knockdown') {
    addGround(w, 0, WORLD.width);
    buildKnockdownTower(w);
    w.message = MODES.knockdown.hint;
  } else {
    addGround(w, 0, WORLD.width);
    spawnCrate(w, 300, 634);
    spawnCrate(w, 300, 582);
    w.message = MODES.free.hint;
  }
}

function buildKnockdownTower(w) {
  w.towerBlocks = [];
  const cols = [880, 932, 984];
  const rows = [634, 582, 530, 478];
  for (const x of cols) {
    for (const y of rows) {
      const part = spawnCrate(w, x, y);
      const body = part.bodies[0];
      body.data = { ...(body.data || {}), towerBlock: true, sx: x, sy: y };
      w.towerBlocks.push(body);
    }
  }
  w.toppledTotal = w.towerBlocks.length;
}

// ------------------------------------------------------------------ helpers

export function playerPartCount(w) {
  return w.parts.filter(
    (p) =>
      p.kind !== 'cart' &&
      p.kind !== 'anchor' &&
      !(p.bodies[0] && p.bodies[0].data && p.bodies[0].data.towerBlock),
  ).length;
}

function structuralTopY(w) {
  let top = Infinity;
  for (const part of w.parts) {
    if (!KIND_INFO[part.kind] || !KIND_INFO[part.kind].structural) continue;
    for (const b of part.bodies) {
      if (b.isStatic) continue;
      const t = bodyTopY(b);
      if (t < top) top = t;
    }
  }
  return top;
}

// ------------------------------------------------------------------ actions

export function startCartTest(w) {
  if (w.mode !== 'bridge' || !w.cart) return;
  const cart = w.cart;
  // Put the cart back at its spawn pose, then drive.
  cart.chassis.x = cart.spawnX;
  cart.chassis.y = cart.spawnY - 28;
  cart.chassis.angle = 0;
  cart.chassis.vx = 0;
  cart.chassis.vy = 0;
  cart.chassis.av = 0;
  for (const wheel of [cart.wheelL, cart.wheelR]) {
    wheel.x = (wheel === cart.wheelL ? cart.spawnX - 38 : cart.spawnX + 38);
    wheel.y = cart.spawnY;
    wheel.angle = 0;
    wheel.vx = 0;
    wheel.vy = 0;
    wheel.av = 0;
    wakeBody(w, wheel);
  }
  wakeBody(w, cart.chassis);
  w.test = { active: true, time: 0, maxX: cart.chassis.x, stuckTime: 0 };
  w.status = 'testing';
  w.stars = 0;
  w.message = 'Cart rolling…';
}

export function stopCartMotor(w) {
  if (!w.cart) return;
  w.cart.wheelL.motorTorque = 0;
  w.cart.wheelR.motorTorque = 0;
}

// Knockdown ball spawn with the counter enforced. Returns the part or null.
export function trySpawnBall(w, spawnFn, x, y) {
  if (w.mode === 'knockdown') {
    if (w.ballsLeft <= 0) {
      w.message = 'Out of balls! Press R to try again.';
      return null;
    }
    w.ballsLeft -= 1;
  }
  const part = spawnFn(w, x, y);
  if (w.mode === 'knockdown' && part) {
    w.thrownBalls.push(...part.bodies);
  }
  return part;
}

export function refundBall(w) {
  if (w.mode === 'knockdown' && w.ballsLeft < MODES.knockdown.balls) {
    w.ballsLeft += 1;
  }
}

export function cycleGravity(w) {
  w.gravityLevel = (w.gravityLevel + 1) % 3;
  w.gravity = [WORLD.gravity, 500, 0][w.gravityLevel];
  for (const b of w.bodies) wakeBody(w, b);
  return ['Gravity: normal', 'Gravity: low', 'Gravity: off'][w.gravityLevel];
}

// ---------------------------------------------------------------- challenge

function winGame(w, stars, message) {
  w.status = 'won';
  w.stars = stars;
  w.message = message;
  stopCartMotor(w);
  w.test.active = false;
  w.fx.push({ type: 'confetti' });
  w.fx.push({ type: 'sound', name: 'win' });
}

function loseGame(w, message) {
  w.status = 'lost';
  w.message = message;
  stopCartMotor(w);
  w.test.active = false;
  w.fx.push({ type: 'sound', name: 'lose' });
}

function updateBridge(w, dt) {
  if (!w.test.active || !w.cart) return;
  const cart = w.cart;
  cart.wheelL.motorTorque = 150000;
  cart.wheelR.motorTorque = 150000;
  w.test.time += dt;
  const x = cart.chassis.x;
  if (x > w.test.maxX + MODES.bridge.stuckSlack) {
    w.test.maxX = x;
    w.test.stuckTime = 0;
  } else {
    w.test.stuckTime += dt;
  }
  // Win only while actually ON the far side: y < 650 means the chassis is
  // riding on the cliff or the deck, not falling through the canyon.
  if (x > MODES.bridge.goalX && cart.chassis.y < 650) {
    const parts = playerPartCount(w);
    const stars = parts <= BRIDGE_STARS.three ? 3 : parts <= BRIDGE_STARS.two ? 2 : 1;
    winGame(w, stars, `The cart crossed! ${stars} star${stars > 1 ? 's' : ''} — built with ${parts} parts.`);
    return;
  }
  if (cart.chassis.y > WORLD.height + 40) {
    loseGame(w, 'The cart fell into the canyon. Build a stronger bridge!');
    return;
  }
  if (w.test.stuckTime > MODES.bridge.stuckTimeout) {
    loseGame(w, 'The cart is stuck… Press TEST CART to try again.');
    return;
  }
  if (w.test.time > MODES.bridge.testTimeout) {
    loseGame(w, 'Out of time — the cart never made it across.');
  }
}

function updateTower(w, dt) {
  if (w.status === 'won' || w.status === 'lost') return;
  const top = structuralTopY(w);
  if (top < MODES.tower.flagY) {
    w.holdTime += dt;
    w.status = 'holding';
    const left = Math.max(0, MODES.tower.holdSeconds - w.holdTime);
    w.message = `Holding above the line… ${w.holdTime.toFixed(1)} / ${MODES.tower.holdSeconds} s`;
    if (w.holdTime >= MODES.tower.holdSeconds) {
      winGame(w, 3, 'The tower held above the flag line for 8 seconds. 3 stars!');
    }
  } else {
    w.holdTime = 0;
    if (w.status === 'holding') {
      w.status = 'idle';
      w.message = MODES.tower.hint;
    }
  }
}

function updateKnockdown(w, dt) {
  if (w.status === 'won' || w.status === 'lost') return;
  let toppled = 0;
  for (const b of w.towerBlocks) {
    const dx = Math.abs(b.x - b.data.sx);
    const dy = Math.abs(b.y - b.data.sy);
    if (dx > MODES.knockdown.toppleShift || dy > MODES.knockdown.toppleShift || Math.abs(b.angle) > 0.5) {
      toppled += 1;
    }
  }
  w.toppled = toppled;
  w.message = `Toppled ${toppled} / ${w.toppledTotal} blocks. ${w.ballsLeft} ball${w.ballsLeft === 1 ? '' : 's'} left.`;
  if (toppled >= MODES.knockdown.toppleNeeded) {
    const stars = w.ballsLeft >= 3 ? 3 : w.ballsLeft === 2 ? 2 : 1;
    winGame(w, stars, `Tower down! ${stars} star${stars > 1 ? 's' : ''} — ${w.ballsLeft} ball${w.ballsLeft === 1 ? '' : 's'} left.`);
    return;
  }
  if (w.ballsLeft <= 0 && w.thrownBalls.length > 0) {
    const anyMoving = w.thrownBalls.some((b) => {
      if (w.grabbedBody === b) return true;
      if (b.sleeping) return false;
      return Math.hypot(b.vx, b.vy) > 12 || Math.abs(b.av) > 0.1;
    });
    if (!anyMoving) {
      w.knockSettle += dt;
      if (w.knockSettle > MODES.knockdown.settleSeconds) {
        loseGame(w, 'Out of balls! The tower still stands. Press R to try again.');
      }
    } else {
      w.knockSettle = 0;
    }
  }
}

export function updateChallenge(w, dt) {
  if (w.mode === 'bridge') updateBridge(w, dt);
  else if (w.mode === 'tower') updateTower(w, dt);
  else if (w.mode === 'knockdown') updateKnockdown(w, dt);
}

// One fixed step: physics + challenge. The main loop calls this.
export function stepGame(w, dt = STEP) {
  stepWorld(w, dt);
  updateChallenge(w, dt);
}
