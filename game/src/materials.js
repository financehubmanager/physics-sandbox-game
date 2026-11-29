// materials.js — one clear job: turn a material name and a spot on the
// canvas into a body (or bodies) with the right size, mass and look.
import { MATERIALS } from './config.js';
import { makeBody, makePinJoint, bodyToLocal } from './physics.js';

export function spawnPart(world, material, x, y, opts = {}) {
  const m = MATERIALS[material];
  let body;
  if (material === 'wheel') {
    body = makeBody('circle', { x, y, r: 26, density: m.density, friction: m.friction, restitution: m.restitution, material });
  } else if (material === 'ball') {
    body = makeBody('circle', { x, y, r: 20, density: m.density, friction: m.friction, restitution: m.restitution, material });
  } else if (material === 'balloon') {
    body = makeBody('circle', { x, y, r: 24, density: m.density, friction: m.friction, restitution: m.restitution, material });
  } else if (material === 'bomb') {
    body = makeBody('circle', { x, y, r: 22, density: m.density, friction: m.friction, restitution: m.restitution, material });
  } else if (material === 'crate') {
    body = makeBody('box', { x, y, w: 52, h: 52, density: m.density, friction: m.friction, restitution: m.restitution, material });
  } else {
    body = makeBody('box', { x, y, w: 60, h: 60, density: m.density, friction: m.friction, restitution: m.restitution, material });
  }
  if (opts.angle) body.angle = opts.angle;
  world.bodies.push(body);
  return body;
}

export function spawnBeam(world, material, x0, y0, x1, y1) {
  const m = MATERIALS[material];
  const dx = x1 - x0, dy = y1 - y0;
  let len = Math.hypot(dx, dy);
  len = Math.max(30, Math.min(280, len));
  const thickness = material === 'steel' ? 12 : 16;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const angle = Math.atan2(dy, dx);
  const body = makeBody('box', {
    x: cx, y: cy, w: len, h: thickness, angle,
    density: m.density, friction: m.friction, restitution: m.restitution, material,
  });
  world.bodies.push(body);
  return body;
}

// Weld a new beam's ends to any body whose surface the endpoint touches.
// Two pins per end, 18 px apart along the beam, so a weld resists rotation
// and a bridge of planks holds its shape instead of folding like a chain.
// Returns the joints created, so the caller can record them for undo.
//
// The anchor on the other body is the beam endpoint expressed in that
// body's own local frame, UNCLAMPED. Clamping it to the body's surface
// used to make the weld geometrically impossible: the two pins of one end
// are 18 px apart on the beam, but clamping collapsed them to 14 px on a
// crate (the tip hangs past the crate's edge and clamps to its corner),
// and the beam's centreline anchors sat 8 px off the crate's top face
// (half the beam thickness). The pins could never both be satisfied, so
// they fought forever — every plank tower rocked, never slept, and walked
// itself over within ~2 s. With raw local anchors every pin reads ~0 error
// at spawn and the weld holds exactly what was drawn.
export function weldBeamEnds(world, beam) {
  const joints = [];
  const c = Math.cos(beam.angle), s = Math.sin(beam.angle);
  // Anchor points along the beam: each end, plus a second point 18 px in.
  const ends = [
    { x: beam.x - (c * beam.w) / 2, y: beam.y - (s * beam.w) / 2, lx: -beam.w / 2, ly: 0 },
    { x: beam.x - (c * (beam.w / 2 - 18)) , y: beam.y - (s * (beam.w / 2 - 18)), lx: -beam.w / 2 + 18, ly: 0 },
    { x: beam.x + (c * beam.w) / 2, y: beam.y + (s * beam.w) / 2, lx: beam.w / 2, ly: 0 },
    { x: beam.x + (c * (beam.w / 2 - 18)), y: beam.y + (s * (beam.w / 2 - 18)), lx: beam.w / 2 - 18, ly: 0 },
  ];
  for (const end of ends) {
    for (const other of world.bodies) {
      if (other === beam) continue;
      let close = false;
      let anchor = { x: 0, y: 0 };
      // Local coords of the beam endpoint in the other body's frame; the
      // pin is born satisfied exactly when the beam is drawn here.
      const local = bodyToLocal(other, end.x, end.y);
      if (other.kind === 'circle') {
        const d = Math.hypot(end.x - other.x, end.y - other.y);
        close = d < other.r + 10;
        anchor = { x: local.x, y: local.y };
      } else {
        const hw = other.w / 2 + 10, hh = other.h / 2 + 10;
        close = Math.abs(local.x) <= hw && Math.abs(local.y) <= hh;
        anchor = { x: local.x, y: local.y };
      }
      if (!close) continue;
      const breakForce = beam.material === 'steel' ? 9000 : 6000;
      const joint = makePinJoint(beam, other, end.lx, end.ly, anchor.x, anchor.y, breakForce);
      // A beam welded to a crate (or the ground) still collides with it:
      // the face contact carries the beam's weight as a centred load, so
      // the pins only hold position instead of hanging the whole weight
      // off the crate's outer corners (which tilted every crate outward
      // and walked plank towers over). Beam-to-beam welds keep skipping
      // collision — overlapping planks would fight their own pins.
      if (other.kind === 'box' && (other.material === 'crate' || other.material === 'ground')) joint.collide = true;
      world.joints.push(joint);
      joints.push(joint);
    }
  }
  return joints;
}

// A two-wheeled cart that can roll: chassis box + two wheel circles on axles.
export function spawnCart(world, x, y) {
  const chassis = makeBody('box', {
    x, y: y - 18, w: 110, h: 26, density: 0.002, friction: 0.4, restitution: 0.05, material: 'crate',
  });
  chassis.data.cart = true;
  const wheelL = makeBody('circle', { x: x - 36, y, r: 22, density: 0.0022, friction: 0.9, restitution: 0.2, material: 'wheel' });
  const wheelR = makeBody('circle', { x: x + 36, y, r: 22, density: 0.0022, friction: 0.9, restitution: 0.2, material: 'wheel' });
  world.bodies.push(chassis, wheelL, wheelR);
  world.joints.push(makePinJoint(chassis, wheelL, -36, 18, 0, 0, 8000));
  world.joints.push(makePinJoint(chassis, wheelR, 36, 18, 0, 0, 8000));
  return { chassis, wheelL, wheelR };
}
