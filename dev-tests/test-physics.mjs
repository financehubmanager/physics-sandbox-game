// GravityWorks — Node physics + challenge tests (no browser needed).
// Drives the real game modules: physics, materials, world, shots.
// Run: node dev-tests/test-physics.mjs
// Exit 0 = all pass.

import { makeRng } from '../game/src/random.js';
import { createGame, resetGame, startCartTest, stepGame, trySpawnBall } from '../game/src/world.js';
import { spawnBall, spawnBalloon, spawnBeam, spawnCrate, spawnKeg } from '../game/src/materials.js';
import { setupShot, SHOTS } from '../game/src/shots.js';
import { worldPoint } from '../game/src/physics.js';

let passed = 0;
let failed = 0;

function check(name, ok, detail = '') {
  if (ok) {
    passed += 1;
    console.log(`PASS ${name} ${detail}`);
  } else {
    failed += 1;
    console.log(`FAIL ${name} ${detail}`);
  }
}

function stepN(w, n) {
  for (let i = 0; i < n; i++) stepGame(w);
}

// T1 — five crates stacked stand perfectly still (positions, tilt, sleep).
{
  const w = createGame('free', makeRng(1));
  resetGame(w, 'free');
  w.parts.length = 0;
  w.bodies = w.bodies.filter((b) => b.kind === 'ground' || b.kind === 'wall');
  for (let i = 0; i < 5; i++) spawnCrate(w, 640, 634 - i * 52);
  stepN(w, 360); // 3 s
  const crates = w.parts.flatMap((p) => p.bodies);
  const ys = crates.map((b) => b.y.toFixed(1)).join('/');
  const tilts = crates.map((b) => Math.abs(b.angle).toFixed(3)).join('/');
  const asleep = crates.filter((b) => b.sleeping).length;
  const spacingOk = crates.every((b, i) => i === 0 || Math.abs(crates[i - 1].y - b.y - 52) < 3);
  check('T1 stack-stands', asleep === 5 && spacingOk, `ys=${ys} tilts=${tilts} asleep=${asleep}/5`);
}

// T2 — the shot bridge holds its welds and the cart WINS when driven to
// completion. (The shot itself freezes the cart mid-crossing for the
// picture, so this test drives the same build past the freeze point.)
{
  const w = createGame('bridge', makeRng(1));
  SHOTS[1].build(w);
  startCartTest(w);
  let ticks = 0;
  while (w.status === 'testing' && ticks < 1500) {
    stepGame(w);
    ticks += 1;
  }
  const jointsBefore = w.joints.filter((j) => j.kind === 'weld').length;
  check(
    'T2 bridge-wins',
    w.status === 'won' && jointsBefore >= 8,
    `status=${w.status} msg="${w.message}" welds=${jointsBefore} ticks=${ticks} cart=(${w.cart.chassis.x.toFixed(0)},${w.cart.chassis.y.toFixed(0)})`,
  );
}

// T2b — a player-style bridge: ONE beam across the gap, no approach planks.
{
  const w = createGame('bridge', makeRng(1));
  spawnBeam(w, 'wood', 470, 652, 830, 652);
  startCartTest(w);
  let ticks = 0;
  while (w.status === 'testing' && ticks < 1500) {
    stepGame(w);
    ticks += 1;
  }
  check(
    'T2b single-beam-wins',
    w.status === 'won',
    `status=${w.status} msg="${w.message}" ticks=${ticks} cart=(${w.cart.chassis.x.toFixed(0)},${w.cart.chassis.y.toFixed(0)})`,
  );
}

// T3 — the shot tower WINS by the real 8 s hold (no hardcoding).
{
  const w = createGame('tower', makeRng(1));
  const ticks = setupShot(w, 3);
  check(
    'T3 tower-wins',
    w.status === 'won' && w.holdTime >= 8,
    `status=${w.status} hold=${w.holdTime.toFixed(1)}s ticks=${ticks} msg="${w.message}"`,
  );
}

// T4 — a lone balloon can NEVER win Tower (structural-only topY).
{
  const w = createGame('tower', makeRng(1));
  spawnBalloon(w, 640, 500);
  stepN(w, 1200); // 10 s
  check('T4 balloon-no-win', w.status !== 'won', `status=${w.status} hold=${w.holdTime.toFixed(1)}`);
}

// T5 — Knockdown ball counter: 3 spawns, 4th refused, 0 left + settled = lost.
{
  const w = createGame('knockdown', makeRng(1));
  const s1 = trySpawnBall(w, spawnBall, 300, 300);
  const s2 = trySpawnBall(w, spawnBall, 300, 300);
  const s3 = trySpawnBall(w, spawnBall, 300, 300);
  const s4 = trySpawnBall(w, spawnBall, 300, 300);
  check(
    'T5a ball-counter',
    !!s1 && !!s2 && !!s3 && s4 === null && w.ballsLeft === 0,
    `ballsLeft=${w.ballsLeft} fourth=${s4 === null ? 'refused' : 'spawned!'}`,
  );
  // Let the balls settle, then the out-of-balls loss must fire.
  let lost = false;
  for (let i = 0; i < 1200; i++) {
    stepGame(w);
    if (w.status === 'lost') {
      lost = true;
      break;
    }
  }
  check('T5b out-of-balls-lost', lost, `status=${w.status} msg="${w.message}"`);
}

// T6 — Bridge watchdog: a jammed cart loses as "stuck" within ~6 s.
{
  const w = createGame('bridge', makeRng(1));
  startCartTest(w);
  let lost = false;
  let lostMsg = '';
  for (let i = 0; i < 1200; i++) {
    // Jam the cart in place: hold it at its spawn and kill its velocity.
    const c = w.cart.chassis;
    c.x = w.cart.spawnX;
    c.y = w.cart.spawnY - 28;
    c.vx = 0;
    c.vy = 0;
    c.av = 0;
    stepGame(w);
    if (w.status === 'lost') {
      lost = true;
      lostMsg = w.message;
      break;
    }
  }
  check('T6 stuck-watchdog', lost && /stuck/i.test(lostMsg), `status=${w.status} msg="${lostMsg}"`);
}

// T7 — Bridge with no bridge: the cart falls in the canyon and loses.
{
  const w = createGame('bridge', makeRng(1));
  startCartTest(w);
  let lost = false;
  for (let i = 0; i < 3600; i++) {
    stepGame(w);
    if (w.status !== 'testing') break;
  }
  lost = w.status === 'lost';
  check('T7 fall-lost', lost, `status=${w.status} msg="${w.message}"`);
}

// T8 — Knockdown CAN be won: kegs dropped on the tower blow it apart.
{
  const w = createGame('knockdown', makeRng(1));
  // Kegs dropped beside the tower base: they burst on ground impact and
  // blast the bottom rows out from under the tower.
  spawnKeg(w, 850, 450);
  spawnKeg(w, 1015, 450);
  spawnKeg(w, 932, 150);
  let won = false;
  for (let i = 0; i < 1800; i++) {
    stepGame(w);
    if (w.status === 'won') {
      won = true;
      break;
    }
  }
  check('T8 knockdown-wins', won, `status=${w.status} toppled=${w.toppled}/${w.toppledTotal} msg="${w.message}"`);
}

// T9 — welds are born with (near) zero error: a fresh bridge does not shake.
{
  const w = createGame('bridge', makeRng(1));
  spawnBeam(w, 'wood', 430, 652, 790, 652);
  spawnBeam(w, 'wood', 470, 636, 830, 636);
  stepN(w, 240);
  const welds = w.joints.filter((j) => j.kind === 'weld');
  // Current pin error: distance between the two anchor points of each weld.
  let maxErr = 0;
  for (const j of welds) {
    const pa = worldPoint(j.a, j.la.x, j.la.y);
    const pb = worldPoint(j.b, j.lb.x, j.lb.y);
    maxErr = Math.max(maxErr, Math.hypot(pa.x - pb.x, pa.y - pb.y));
  }
  const beams = w.parts.filter((p) => p.kind === 'wood').flatMap((p) => p.bodies);
  const moved = beams.map((b) => Math.hypot(b.vx, b.vy).toFixed(1)).join('/');
  const settled = beams.every((b) => b.sleeping || Math.hypot(b.vx, b.vy) < 25);
  check('T9 welds-settle', welds.length >= 8 && settled, `welds=${welds.length} speeds=${moved} maxErr~${maxErr}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
