// test-bridge-win.mjs — can the cart actually cross the shot bridge?
import { makeWorld, stepWorld } from '../game/src/physics.js';
import { spawnBeam, weldBeamEnds } from '../game/src/materials.js';
import { buildBridge, updateChallenge } from '../game/src/world.js';
import { mulberry32 } from '../game/src/random.js';

const rng = mulberry32(1);
const world = makeWorld({});
const state = buildBridge(world, rng);
// Same bridge as shots.js buildPlankBridge.
for (const [x0, y0, x1, y1] of [[420, 658, 545, 663], [515, 662, 665, 667], [635, 666, 785, 663], [755, 662, 860, 658]]) {
  const beam = spawnBeam(world, 'wood', x0, y0, x1, y1);
  weldBeamEnds(world, beam);
}
state.testRunning = true;
let won = false, lost = false, steps = 0;
for (steps = 0; steps < 60 * 20; steps++) {
  stepWorld(world, 1 / 120);
  if (steps % 2 === 0) updateChallenge(world, state, 1 / 60, rng);
  if (state.status === 'won') { won = true; break; }
  if (state.status === 'lost') { lost = true; break; }
}
console.log('bridge test:', won ? 'WON' : lost ? 'LOST' : 'TIMEOUT', `in ${(steps / 120).toFixed(1)}s`, 'cart at', state.cart.chassis.x.toFixed(0), state.cart.chassis.y.toFixed(0), 'joints left:', world.joints.length, 'msg:', state.message);
