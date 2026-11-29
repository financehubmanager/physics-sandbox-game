// GravityWorks — spawnable parts and the weld system.
// One job: turn a tool + a position into bodies (and joints) in the world,
// and weld beam ends together so bridges and frames hold.
//
// Weld rule (learned the hard way): a weld is TWO pin joints, 18 px apart
// along the beam, anchored at the RAW local coordinates of the beam-end
// points in the other body's frame — never clamped to a surface, or the two
// pins can never be satisfied at once and the joint fights itself forever.
// Beam-to-beam welds skip collision between the two beams; a beam welded to
// a crate or the ground keeps colliding, so the face carries the weight and
// the pins only hold position.

import { WORLD } from './config.js';
import {
  addBody,
  addJoint,
  createBody,
  localPoint,
  pinJoint,
  removeBody,
  removeJoint,
  ropeJoint,
  worldPoint,
} from './physics.js';

export const BEAM_MIN_LEN = 40;
export const BEAM_MAX_LEN = 360;
export const WELD_PIN_SPACING = 18;
export const WELD_REACH = 16; // how close a beam end must be to weld
export const WELD_BREAK = 3500;

export const KIND_INFO = {
  wood: { label: 'Wood beam', structural: true },
  steel: { label: 'Steel beam', structural: true },
  rope: { label: 'Rope', structural: false },
  wheel: { label: 'Wheel', structural: false },
  ball: { label: 'Ball', structural: false },
  crate: { label: 'Crate', structural: true },
  balloon: { label: 'Balloon', structural: false },
  keg: { label: 'Powder keg', structural: false },
  cart: { label: 'Cart', structural: false },
};

let partSeq = 1;

function trackPart(world, kind, bodies, joints = []) {
  const part = { id: partSeq++, kind, bodies, joints };
  for (const b of bodies) b.data = { ...(b.data || {}), partId: part.id };
  world.parts.push(part);
  return part;
}

export function removePart(world, part) {
  for (const j of [...part.joints]) removeJoint(world, j);
  for (const b of [...part.bodies]) removeBody(world, b);
  world.parts = world.parts.filter((p) => p !== part);
}

// ------------------------------------------------------------------ beams

export function spawnBeam(world, kind, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < BEAM_MIN_LEN) return null;
  const clampedLen = Math.min(len, BEAM_MAX_LEN);
  const angle = Math.atan2(dy, dx);
  const cx = x1 + (Math.cos(angle) * clampedLen) / 2;
  const cy = y1 + (Math.sin(angle) * clampedLen) / 2;
  const steel = kind === 'steel';
  const thick = steel ? 14 : 16;
  const body = createBody({
    kind,
    shape: { type: 'box', w: clampedLen, h: thick },
    x: cx,
    y: cy,
    angle,
    mass: clampedLen * (steel ? 0.03 : 0.014),
    restitution: 0.05,
    friction: steel ? 0.35 : 0.55,
  });
  addBody(world, body);
  const part = trackPart(world, kind, [body]);
  // Weld each end to whatever it overlaps.
  const ends = [
    worldPoint(body, -clampedLen / 2, 0),
    worldPoint(body, clampedLen / 2, 0),
  ];
  for (const end of ends) weldBeamEnd(world, part, body, end);
  return part;
}

// Weld one beam end to every body it overlaps: two pins, 18 px apart along
// the beam axis, anchored at raw local coordinates (no clamping).
function weldBeamEnd(world, part, beam, endPoint) {
  const axis = { x: Math.cos(beam.angle), y: Math.sin(beam.angle) };
  const p1 = endPoint;
  const p2 = { x: endPoint.x - axis.x * WELD_PIN_SPACING, y: endPoint.y - axis.y * WELD_PIN_SPACING };
  for (const other of [...world.bodies]) {
    if (other === beam) continue;
    if (other.kind === 'anchor') continue;
    if (!pointNearBody(other, p1, WELD_REACH)) continue;
    const isBeam = other.shape.type === 'box' && (other.kind === 'wood' || other.kind === 'steel');
    const joints = [];
    for (const p of [p1, p2]) {
      const j = pinJoint(beam, other, p.x, p.y, p.x, p.y, {
        kind: 'weld',
        breakForce: WELD_BREAK,
        collide: !isBeam, // beam-to-beam: no collision; beam-to-crate/ground: collide
      });
      addJoint(world, j);
      joints.push(j);
    }
    part.joints.push(...joints);
    world.fx.push({ type: 'weld', x: p1.x, y: p1.y });
  }
}

function pointNearBody(body, p, reach) {
  if (body.shape.type === 'circle') {
    return Math.hypot(p.x - body.x, p.y - body.y) <= body.shape.r + reach;
  }
  const lp = localPoint(body, p.x, p.y);
  return (
    Math.abs(lp.x) <= body.shape.w / 2 + reach && Math.abs(lp.y) <= body.shape.h / 2 + reach
  );
}

// ------------------------------------------------------------------ others

export function spawnWheel(world, x, y) {
  const body = createBody({
    kind: 'wheel',
    shape: { type: 'circle', r: 26 },
    x,
    y,
    mass: 2.2,
    restitution: 0.15,
    friction: 0.9,
  });
  addBody(world, body);
  return trackPart(world, 'wheel', [body]);
}

export function spawnBall(world, x, y) {
  const body = createBody({
    kind: 'ball',
    shape: { type: 'circle', r: 22 },
    x,
    y,
    mass: 1.3,
    restitution: 0.78,
    friction: 0.4,
  });
  addBody(world, body);
  return trackPart(world, 'ball', [body]);
}

export function spawnCrate(world, x, y) {
  const body = createBody({
    kind: 'crate',
    shape: { type: 'box', w: 52, h: 52 },
    x,
    y,
    mass: 3.4,
    restitution: 0.05,
    friction: 0.75,
  });
  addBody(world, body);
  return trackPart(world, 'crate', [body]);
}

// A crate placed by a PLAYER CLICK (input.js crate tool only — NOT the
// level/shot/test geometry, which is placed exactly and already works).
// The crate is born 5 px above the click point so it drops a hair and
// seats on what is below it instead of being born exactly flush. A crate
// born flush on a crate that is still settling overlaps it by a fraction
// of a pixel, and the contact solver ejects it sideways — a 6-crate tower
// built with normal (±8 px) clicks collapsed before the 8 s hold ever
// started (0/4 human-jitter wins; exact clicks 6/7). A 5 px drop
// (~122 px/s impact at gravity 1500) lands gently and leaves the stack
// standing: incremental 48-tick builds win 6/6 (exact + 3 jitter seeds,
// incl. 60-tick gaps), where flush won 1/4. Deliberately NOT in
// spawnCrate itself: lifting every crate broke verified geometry
// elsewhere (T1 stack never sleeps, T8 knockdown flips 8/12→6/12,
// bridge cart randomly stuck) — level crates must stay exact.
export function spawnCrateAtClick(world, x, y) {
  return spawnCrate(world, x, y - 5);
}

export function spawnBalloon(world, x, y) {
  const body = createBody({
    kind: 'balloon',
    shape: { type: 'circle', r: 24 },
    x,
    y,
    mass: 0.12,
    restitution: 0.3,
    friction: 0.2,
    lift: 1.35, // rises on its own
  });
  addBody(world, body);
  return trackPart(world, 'balloon', [body]);
}

export function spawnKeg(world, x, y) {
  const body = createBody({
    kind: 'keg',
    shape: { type: 'circle', r: 24 },
    x,
    y,
    mass: 2.6,
    restitution: 0.1,
    friction: 0.6,
  });
  addBody(world, body);
  return trackPart(world, 'keg', [body]);
}

// Rope between two points: each end pins to the nearest body (or the ground,
// or a tiny invisible static anchor when clicked on empty sky).
export function spawnRope(world, x1, y1, x2, y2) {
  const a = anchorAt(world, x1, y1);
  const b = anchorAt(world, x2, y2);
  if (!a.body || !b.body) return null;
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 20) return null;
  const joint = ropeJoint(a.body, b.body, a.x, a.y, b.x, b.y, len, { kind: 'rope' });
  addJoint(world, joint);
  const part = { id: partSeq++, kind: 'rope', bodies: [], joints: [joint] };
  part.anchorA = { body: a.body, x: a.x, y: a.y };
  part.anchorB = { body: b.body, x: b.x, y: b.y };
  part.restLen = len;
  world.parts.push(part);
  return part;
}

function anchorAt(world, x, y) {
  // Nearest body within 30 px of the point, else the ground, else an anchor.
  let best = null;
  let bestD = 30;
  for (const b of world.bodies) {
    if (b.kind === 'anchor') continue;
    const d = pointBodyDistance(b, x, y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  if (best) return { body: best, x, y };
  // Ground counts as a body too (it is in world.bodies as static).
  const ground = world.bodies.find((b) => b.kind === 'ground');
  if (ground && y > WORLD.groundTop - 30) return { body: ground, x, y: WORLD.groundTop };
  // Empty sky: pin a tiny invisible static anchor here.
  const anchor = createBody({
    kind: 'anchor',
    shape: { type: 'circle', r: 4 },
    x,
    y,
    static: true,
  });
  addBody(world, anchor);
  const part = { id: partSeq++, kind: 'anchor', bodies: [anchor], joints: [] };
  world.parts.push(part);
  return { body: anchor, x, y };
}

function pointBodyDistance(b, x, y) {
  if (b.shape.type === 'circle') {
    return Math.max(0, Math.hypot(x - b.x, y - b.y) - b.shape.r);
  }
  const lp = localPoint(b, x, y);
  const dx = Math.max(0, Math.abs(lp.x) - b.shape.w / 2);
  const dy = Math.max(0, Math.abs(lp.y) - b.shape.h / 2);
  return Math.hypot(dx, dy);
}

// -------------------------------------------------------------------- cart

// Two-wheeled cart: chassis + 2 wheels on pin axles. The wheels get motor
// torque while a Bridge test is running (set by world.js).
export function spawnCart(world, x, y) {
  const chassis = createBody({
    kind: 'cart',
    shape: { type: 'box', w: 116, h: 26 },
    x,
    y: y - 28,
    mass: 4,
    restitution: 0.05,
    friction: 0.5,
  });
  const wheelL = createBody({
    kind: 'wheel',
    shape: { type: 'circle', r: 21 },
    x: x - 38,
    y,
    mass: 1.8,
    restitution: 0.1,
    friction: 0.95,
  });
  const wheelR = createBody({
    kind: 'wheel',
    shape: { type: 'circle', r: 21 },
    x: x + 38,
    y,
    mass: 1.8,
    restitution: 0.1,
    friction: 0.95,
  });
  addBody(world, chassis);
  addBody(world, wheelL);
  addBody(world, wheelR);
  // Both anchors sit at the wheel centre (coincident at creation, so the
  // pin is born with zero error): the axle point hangs 28 px below the
  // chassis centre, tucked under its corner.
  const joints = [
    // Axles never collide: the wheels overlap the chassis corners by design,
    // exactly like a real cart — the pins hold them, not the contact solver.
    pinJoint(chassis, wheelL, x - 38, y, x - 38, y, { kind: 'axle', collide: false, breakForce: Infinity }),
    pinJoint(chassis, wheelR, x + 38, y, x + 38, y, { kind: 'axle', collide: false, breakForce: Infinity }),
  ];
  for (const j of joints) addJoint(world, j);
  const part = trackPart(world, 'cart', [chassis, wheelL, wheelR], joints);
  part.chassis = chassis;
  part.wheelL = wheelL;
  part.wheelR = wheelR;
  part.spawnX = x;
  part.spawnY = y;
  return part;
}
