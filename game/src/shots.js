// GravityWorks — deterministic screenshot scenes.
// One job: build each of the 4 shots from the same spawn functions the
// player uses, then step the real simulation a fixed number of ticks.
// NOTHING here hardcodes a status message or a hold time: shot 3 runs the
// real Tower challenge loop until it actually wins, shot 4 runs the real
// Knockdown counter. A shot is a render of the game's own code, not a stage.
//
// Shot list (1280x720, seed 1):
//   1 cover    — Free Play yard: plank house, rope swing, balls, wheel, balloon
//   2 bridge   — cart mid-crossing on a sagging plank bridge, FINISH flag
//   3 tower    — 6 crates stacked, holding above the FLAG LINE, confetti, WON
//   4 collapse — powder keg blowing the Knockdown tower apart mid-blast

import { MODES } from './config.js';
import { spawnBall, spawnBalloon, spawnBeam, spawnCrate, spawnKeg, spawnRope, spawnWheel } from './materials.js';
import { applyExplosion, stepWorld } from './physics.js';
import { startCartTest, stepGame } from './world.js';

// Run the challenge loop until the tower wins (or the tick cap hits).
function runUntilWon(w, maxTicks) {
  let ticks = 0;
  while (w.status !== 'won' && ticks < maxTicks) {
    stepGame(w);
    ticks += 1;
  }
  return ticks;
}

export const SHOTS = [
  {
    id: 1,
    name: 'start',
    mode: 'free',
    build(w) {
      // Plank house: two posts, a roof beam, crates inside, a rope swing
      // hanging from the roof. Flush joints only — every part spawns
      // already touching (posts stand on the ground, roof sits on the
      // post tops, crates sit on the ground/each other). Spawn overlap
      // (the old posts pierced the roof beam, and the Free Play starter
      // crates at x=300 pierced the left post) explodes the frame, and
      // anything spawned floating lands with an impact that topples it.
      // The swing's ropes brace the frame: without them it falls over.
      spawnBeam(w, 'wood', 420, 660, 420, 528); // left post
      spawnBeam(w, 'wood', 580, 660, 580, 528); // right post
      spawnBeam(w, 'wood', 400, 520, 600, 520); // roof beam
      spawnCrate(w, 500, 634);
      spawnCrate(w, 500, 582);
      // Rope swing from the roof beam (seat beam first, then the ropes
      // pin to it).
      spawnBeam(w, 'wood', 450, 580, 550, 580);
      spawnRope(w, 450, 520, 450, 580);
      spawnRope(w, 550, 520, 550, 580);
      // Loose toys in motion (kept far from the keg: a bouncing ball must
      // not set it off and blow the house down).
      spawnBall(w, 650, 250);
      spawnBall(w, 740, 180);
      spawnWheel(w, 780, 620);
      spawnBalloon(w, 900, 500);
      spawnBalloon(w, 1000, 420);
      spawnKeg(w, 1080, 636);
    },
    ticks: 240, // 2 s: the house settles, balls bounce, balloon rises
  },
  {
    id: 2,
    name: 'bridge',
    mode: 'bridge',
    build(w) {
      // A real bridge, not a wall: the deck sits one beam-thickness above
      // the cliffs, so each end gets a flat approach plank the cart rolls
      // onto (the 150k motor climbs a 16 px step). All three beams share
      // one level, so the road is continuous and nothing intersects.
      spawnBeam(w, 'wood', 470, 652, 830, 652); // deck across the canyon
      spawnBeam(w, 'wood', 400, 652, 470, 652); // left approach plank
      spawnBeam(w, 'wood', 830, 652, 900, 652); // right approach plank
    },
    ticks: 0, // special: drive the cart, then freeze mid-crossing
    run(w) {
      startCartTest(w);
      let ticks = 0;
      while (w.status === 'testing' && ticks < 900) {
        stepGame(w);
        ticks += 1;
        if (w.cart && w.cart.chassis.x > 640) break; // cart mid-canyon
      }
      return ticks;
    },
  },
  {
    id: 3,
    name: 'tower',
    mode: 'tower',
    build(w) {
      // Six crates stacked straight up — the verified winning tower.
      for (let i = 0; i < 6; i++) {
        spawnCrate(w, 640, 634 - i * 52);
      }
    },
    ticks: 0, // special: run the real challenge until WON
    run(w) {
      return runUntilWon(w, 1400);
    },
  },
  {
    id: 4,
    name: 'collapse',
    mode: 'knockdown',
    build(w) {
      // Kegs at the foot of the tower, then the blast.
      spawnKeg(w, 830, 636);
      spawnKeg(w, 1030, 636);
      spawnBall(w, 500, 200);
    },
    ticks: 0, // special: explode, then freeze mid-flight
    run(w) {
      applyExplosion(w, 830, 620, 300, 950);
      applyExplosion(w, 1030, 620, 300, 950);
      let ticks = 0;
      while (ticks < 100) {
        stepGame(w);
        ticks += 1;
      }
      return ticks;
    },
  },
];

export function getShot(shotId) {
  const shot = SHOTS.find((s) => s.id === shotId);
  if (!shot) throw new Error(`unknown shot ${shotId}`);
  return shot;
}

export function setupShot(w, shotId) {
  const shot = getShot(shotId);
  shot.build(w);
  if (shot.run) return shot.run(w);
  let ticks = 0;
  while (ticks < shot.ticks) {
    stepWorld(w, 1 / 120);
    ticks += 1;
  }
  return ticks;
}

export { MODES };
