// GravityWorks — 2D rigid-body engine, written from scratch.
// Circles + oriented boxes, SAT narrowphase with reference-face clipping,
// sequential-impulse solver with warm starting, pin + rope joints,
// sleeping bodies, explosions. Fixed timestep, no external code.
//
// A "world" is a plain object: { bodies, joints, contacts, prevContacts,
// fx, pendingBooms, time, gravity, rng, nextId }.

import { WORLD } from './config.js';
import { clamp } from './vec.js';

let bodySeq = 1;

export function createWorld(rng) {
  return {
    bodies: [],
    joints: [],
    contacts: [],
    prevContacts: [],
    fx: [],
    pendingBooms: [],
    time: 0,
    gravity: WORLD.gravity,
    rng,
    nextId: 1,
  };
}

// ---------------------------------------------------------------- bodies

export function createBody(opts) {
  const shape = opts.shape; // { type:'circle', r } or { type:'box', w, h }
  const mass = opts.static ? 0 : opts.mass || 1;
  let inertia = 0;
  if (!opts.static) {
    if (shape.type === 'circle') inertia = (mass * shape.r * shape.r) / 2;
    else inertia = (mass * (shape.w * shape.w + shape.h * shape.h)) / 12;
  }
  const body = {
    id: bodySeq++,
    kind: opts.kind || 'part',
    shape,
    x: opts.x || 0,
    y: opts.y || 0,
    angle: opts.angle || 0,
    vx: 0,
    vy: 0,
    av: 0,
    mass,
    invMass: mass > 0 ? 1 / mass : 0,
    inertia,
    invInertia: inertia > 0 ? 1 / inertia : 0,
    restitution: opts.restitution ?? 0.1,
    friction: opts.friction ?? 0.6,
    isStatic: !!opts.static,
    sleeping: false,
    sleepTime: 0,
    lift: opts.lift || 0, // >0: buoyant (balloon), fraction of gravity countered
    motorTorque: 0, // set by the game (cart wheels while testing)
    exploded: false,
    noCollide: new Set(), // body ids this body never collides with (welds)
    data: opts.data || null, // free slot for the game (part id, spawn pos, ...)
  };
  return body;
}

export function addBody(w, body) {
  w.bodies.push(body);
  return body;
}

export function removeBody(w, body) {
  w.bodies = w.bodies.filter((b) => b !== body);
  w.joints = w.joints.filter((j) => j.a !== body && j.b !== body);
  for (const other of w.bodies) other.noCollide.delete(body.id);
}

export function wakeBody(w, body) {
  if (body.isStatic || !body.sleeping) return;
  body.sleeping = false;
  body.sleepTime = 0;
  // Waking one body wakes what it is tied to, one hop.
  for (const j of w.joints) {
    const other = j.a === body ? j.b : j.b === body ? j.a : null;
    if (other && other.sleeping) {
      other.sleeping = false;
      other.sleepTime = 0;
    }
  }
}

export function localPoint(body, wx, wy) {
  const c = Math.cos(-body.angle);
  const s = Math.sin(-body.angle);
  const dx = wx - body.x;
  const dy = wy - body.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function worldPoint(body, lx, ly) {
  const c = Math.cos(body.angle);
  const s = Math.sin(body.angle);
  return { x: body.x + lx * c - ly * s, y: body.y + lx * s + ly * c };
}

export function bodyTopY(body) {
  if (body.shape.type === 'circle') return body.y - body.shape.r;
  const c = Math.abs(Math.cos(body.angle));
  const s = Math.abs(Math.sin(body.angle));
  const hy = (body.shape.w / 2) * s + (body.shape.h / 2) * c;
  return body.y - hy;
}

export function bodyAtPoint(w, x, y) {
  // Topmost (last drawn) dynamic body containing the point, else any body.
  for (let i = w.bodies.length - 1; i >= 0; i--) {
    const b = w.bodies[i];
    if (b.isStatic) continue;
    if (pointInBody(b, x, y)) return b;
  }
  return null;
}

function pointInBody(b, x, y) {
  if (b.shape.type === 'circle') {
    const dx = x - b.x;
    const dy = y - b.y;
    return dx * dx + dy * dy <= b.shape.r * b.shape.r;
  }
  const lp = localPoint(b, x, y);
  return Math.abs(lp.x) <= b.shape.w / 2 && Math.abs(lp.y) <= b.shape.h / 2;
}

// ---------------------------------------------------------------- joints

// Pin joint: two anchor points (given in world space at creation) held together.
export function pinJoint(a, b, ax, ay, bx, by, opts = {}) {
  const joint = {
    type: 'pin',
    a,
    b,
    la: localPoint(a, ax, ay),
    lb: localPoint(b, bx, by),
    beta: opts.beta ?? 0.25,
    breakForce: opts.breakForce ?? Infinity,
    collide: opts.collide ?? false,
    kind: opts.kind || 'pin',
    jx: 0,
    jy: 0,
    broken: false,
  };
  if (!joint.collide) {
    a.noCollide.add(b.id);
    b.noCollide.add(a.id);
  }
  return joint;
}

// Rope joint: holds two anchors no farther apart than maxLen (slack allowed).
export function ropeJoint(a, b, ax, ay, bx, by, maxLen, opts = {}) {
  const joint = {
    type: 'rope',
    a,
    b,
    la: localPoint(a, ax, ay),
    lb: localPoint(b, bx, by),
    maxLen,
    beta: opts.beta ?? 0.2,
    breakForce: opts.breakForce ?? 2200,
    collide: true,
    kind: 'rope',
    j: 0,
    broken: false,
  };
  return joint;
}

export function addJoint(w, joint) {
  w.joints.push(joint);
  return joint;
}

export function removeJoint(w, joint) {
  w.joints = w.joints.filter((j) => j !== joint);
  if (joint.type === 'pin' && !joint.collide) {
    joint.a.noCollide.delete(joint.b.id);
    joint.b.noCollide.delete(joint.a.id);
  }
}

// ---------------------------------------------------------------- collision

function bodyAABB(b) {
  if (b.shape.type === 'circle') {
    const r = b.shape.r;
    return { minX: b.x - r, maxX: b.x + r, minY: b.y - r, maxY: b.y + r };
  }
  const c = Math.abs(Math.cos(b.angle));
  const s = Math.abs(Math.sin(b.angle));
  const hx = (b.shape.w / 2) * c + (b.shape.h / 2) * s;
  const hy = (b.shape.w / 2) * s + (b.shape.h / 2) * c;
  return { minX: b.x - hx, maxX: b.x + hx, minY: b.y - hy, maxY: b.y + hy };
}

function boxCorners(b) {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  const hw = b.shape.w / 2;
  const hh = b.shape.h / 2;
  const pts = [
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
  ];
  return pts.map((p) => ({ x: b.x + p.x * c - p.y * s, y: b.y + p.x * s + p.y * c }));
}

function projectOnto(corners, ax, ay) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of corners) {
    const d = p.x * ax + p.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function clipSegment(p1, p2, nx, ny, offset) {
  // Keep the part of segment p1->p2 with dot(p, n) <= offset.
  const d1 = p1.x * nx + p1.y * ny - offset;
  const d2 = p2.x * nx + p2.y * ny - offset;
  const out = [];
  if (d1 <= 0) out.push(p1);
  if (d2 <= 0) out.push(p2);
  if (d1 * d2 < 0) {
    const t = d1 / (d1 - d2);
    out.push({ x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t });
  }
  return out;
}

// Returns contact points [{x, y, pen}] with normal (nx, ny) from A to B, or null.
function collideBoxBox(a, b) {
  const cornersA = boxCorners(a);
  const cornersB = boxCorners(b);
  const axes = [
    { x: Math.cos(a.angle), y: Math.sin(a.angle), owner: 'a', half: a.shape.w / 2 },
    { x: -Math.sin(a.angle), y: Math.cos(a.angle), owner: 'a', half: a.shape.h / 2 },
    { x: Math.cos(b.angle), y: Math.sin(b.angle), owner: 'b', half: b.shape.w / 2 },
    { x: -Math.sin(b.angle), y: Math.cos(b.angle), owner: 'b', half: b.shape.h / 2 },
  ];
  let best = null;
  for (const ax of axes) {
    const pa = projectOnto(cornersA, ax.x, ax.y);
    const pb = projectOnto(cornersB, ax.x, ax.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return null;
    if (!best || overlap < best.overlap) best = { overlap, axis: ax };
  }
  // Reference face: the face of the owner body whose axis won, facing the other.
  const refIsA = best.axis.owner === 'a';
  const ref = refIsA ? a : b;
  const inc = refIsA ? b : a;
  let nx = best.axis.x;
  let ny = best.axis.y;
  // Face normal must point from ref toward inc.
  const toInc = { x: inc.x - ref.x, y: inc.y - ref.y };
  if (nx * toInc.x + ny * toInc.y < 0) {
    nx = -nx;
    ny = -ny;
  }
  const tx = -ny;
  const ty = nx;
  const refHalf = best.axis.half;
  const refTangentHalf = refIsA
    ? best.axis === axes[0] ? ref.shape.h / 2 : ref.shape.w / 2
    : best.axis === axes[2] ? ref.shape.h / 2 : ref.shape.w / 2;
  const faceCenter = {
    x: ref.x + nx * refHalf,
    y: ref.y + ny * refHalf,
  };
  // Incident face: the face of inc whose outward normal is most anti-parallel.
  const incAxes = [
    { x: Math.cos(inc.angle), y: Math.sin(inc.angle), half: inc.shape.w / 2 },
    { x: -Math.sin(inc.angle), y: Math.cos(inc.angle), half: inc.shape.h / 2 },
  ];
  let incAxis = incAxes[0];
  let incDot = Infinity;
  for (const cand of [...incAxes, ...incAxes.map((q) => ({ x: -q.x, y: -q.y, half: q.half }))]) {
    const d = cand.x * nx + cand.y * ny;
    if (d < incDot) {
      incDot = d;
      incAxis = cand;
    }
  }
  const ic = { x: inc.x + incAxis.x * incAxis.half, y: inc.y + incAxis.y * incAxis.half };
  const itx = -incAxis.y;
  const ity = incAxis.x;
  // Tangent half-length: if the incident face normal is inc's u-axis, the
  // face runs along v, so its half-length is h/2; else w/2.
  const uDot = Math.abs(incAxis.x * Math.cos(inc.angle) + incAxis.y * Math.sin(inc.angle));
  const iHalf = uDot > 0.5 ? inc.shape.h / 2 : inc.shape.w / 2;
  const seg = [
    { x: ic.x + itx * iHalf, y: ic.y + ity * iHalf },
    { x: ic.x - itx * iHalf, y: ic.y - ity * iHalf },
  ];
  // Clip against the ref face's side planes.
  const off1 = faceCenter.x * tx + faceCenter.y * ty + refTangentHalf;
  const off2 = -(faceCenter.x * tx + faceCenter.y * ty) + refTangentHalf;
  let clipped = clipSegment(seg[0], seg[1], tx, ty, off1);
  if (clipped.length < 2) return null;
  clipped = clipSegment(clipped[0], clipped[1], -tx, -ty, off2);
  if (clipped.length === 0) return null;
  const points = [];
  for (const p of clipped) {
    const sep = (p.x - faceCenter.x) * nx + (p.y - faceCenter.y) * ny;
    if (sep <= 0.5) points.push({ x: p.x, y: p.y, pen: -sep });
  }
  if (points.length === 0) return null;
  // Normal must point from A to B.
  if (!refIsA) {
    nx = -nx;
    ny = -ny;
  }
  return { nx, ny, points };
}

function collideCircleBox(circle, box) {
  const lp = localPoint(box, circle.x, circle.y);
  const hw = box.shape.w / 2;
  const hh = box.shape.h / 2;
  const cx = clamp(lp.x, -hw, hw);
  const cy = clamp(lp.y, -hh, hh);
  const inside = cx === lp.x && cy === lp.y;
  let nx;
  let ny;
  let pen;
  let px;
  let py;
  if (inside) {
    const dx = hw - Math.abs(lp.x);
    const dy = hh - Math.abs(lp.y);
    const c = Math.cos(box.angle);
    const s = Math.sin(box.angle);
    if (dx < dy) {
      const sign = lp.x >= 0 ? 1 : -1;
      nx = sign * c;
      ny = sign * s;
      pen = dx + circle.shape.r;
      const face = worldPoint(box, sign * hw, lp.y);
      px = face.x;
      py = face.y;
    } else {
      const sign = lp.y >= 0 ? 1 : -1;
      nx = -sign * s;
      ny = sign * c;
      pen = dy + circle.shape.r;
      const face = worldPoint(box, lp.x, sign * hh);
      px = face.x;
      py = face.y;
    }
  } else {
    const closest = worldPoint(box, cx, cy);
    let dx = circle.x - closest.x;
    let dy = circle.y - closest.y;
    const d = Math.hypot(dx, dy);
    if (d >= circle.shape.r) return null;
    if (d < 1e-6) {
      dx = 0;
      dy = -1;
    } else {
      dx /= d;
      dy /= d;
    }
    nx = dx;
    ny = dy;
    pen = circle.shape.r - d;
    px = closest.x;
    py = closest.y;
  }
  return { nx, ny, points: [{ x: px, y: py, pen }] };
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const rSum = a.shape.r + b.shape.r;
  if (d >= rSum || d < 1e-9) {
    if (d < 1e-9) return { nx: 1, ny: 0, points: [{ x: a.x + a.shape.r, y: a.y, pen: rSum }] };
    return null;
  }
  const nx = dx / d;
  const ny = dy / d;
  return {
    nx,
    ny,
    points: [{ x: a.x + nx * (a.shape.r - (rSum - d) / 2), y: a.y + ny * (a.shape.r - (rSum - d) / 2), pen: rSum - d }],
  };
}

// One contact manifold between bodies a and b; normal points from a to b.
function narrowphase(a, b) {
  if (a.noCollide.has(b.id) || b.noCollide.has(a.id)) return null;
  const aa = bodyAABB(a);
  const ab = bodyAABB(b);
  if (aa.maxX < ab.minX || ab.maxX < aa.minX || aa.maxY < ab.minY || ab.maxY < aa.minY) return null;
  const ta = a.shape.type;
  const tb = b.shape.type;
  let hit = null;
  if (ta === 'box' && tb === 'box') hit = collideBoxBox(a, b);
  else if (ta === 'circle' && tb === 'box') {
    hit = collideCircleBox(a, b);
    if (hit) {
      hit.nx = -hit.nx;
      hit.ny = -hit.ny;
    }
  } else if (ta === 'box' && tb === 'circle') hit = collideCircleBox(b, a);
  else hit = collideCircleCircle(a, b);
  if (!hit) return null;
  return { a, b, nx: hit.nx, ny: hit.ny, points: hit.points };
}

// ---------------------------------------------------------------- solver

function pointVelocity(b, px, py) {
  const rx = px - b.x;
  const ry = py - b.y;
  return { x: b.vx - b.av * ry, y: b.vy + b.av * rx };
}

function applyImpulse(b, px, py, ix, iy) {
  if (b.isStatic || b.invMass === 0) return;
  b.vx += ix * b.invMass;
  b.vy += iy * b.invMass;
  const rx = px - b.x;
  const ry = py - b.y;
  b.av += b.invInertia * (rx * iy - ry * ix);
}

function prepareContact(c) {
  const { a, b } = c;
  const e = Math.max(a.restitution, b.restitution);
  const mu = Math.sqrt(a.friction * b.friction);
  c.mu = mu;
  c.pts = c.points.map((p) => {
    const rA = { x: p.x - a.x, y: p.y - a.y };
    const rB = { x: p.x - b.x, y: p.y - b.y };
    const rnA = rA.x * c.ny - rA.y * c.nx;
    const rnB = rB.x * c.ny - rB.y * c.nx;
    // Tangential moment arm is dot(r, n): v_t from spin is w * dot(r, n).
    const rtA = rA.x * c.nx + rA.y * c.ny;
    const rtB = rB.x * c.nx + rB.y * c.ny;
    const massN =
      1 / (a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB);
    const massT =
      1 / (a.invMass + b.invMass + a.invInertia * rtA * rtA + b.invInertia * rtB * rtB);
    // Restitution bias from the pre-solve approach velocity.
    const va = pointVelocity(a, p.x, p.y);
    const vb = pointVelocity(b, p.x, p.y);
    const vn0 = (vb.x - va.x) * c.nx + (vb.y - va.y) * c.ny;
    const bias = vn0 < -80 ? -e * vn0 : 0;
    return { x: p.x, y: p.y, pen: p.pen, rA, rB, massN, massT, bias, jn: 0, jt: 0 };
  });
  // Warm start: reuse accumulated impulses from the previous step's nearest point.
  const key = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
  const prev = c.world.prevMap.get(key);
  if (prev) {
    for (const pt of c.pts) {
      let bestPt = null;
      let bestD = 12;
      for (const pp of prev) {
        const d = Math.hypot(pt.x - pp.x, pt.y - pp.y);
        if (d < bestD) {
          bestD = d;
          bestPt = pp;
        }
      }
      if (bestPt) {
        pt.jn = bestPt.jn;
        pt.jt = bestPt.jt;
        const ix = c.nx * pt.jn + -c.ny * pt.jt;
        const iy = c.ny * pt.jn + c.nx * pt.jt;
        applyImpulse(a, pt.x, pt.y, -ix, -iy);
        applyImpulse(b, pt.x, pt.y, ix, iy);
      }
    }
  }
}

function solveContact(c) {
  const { a, b } = c;
  const tx = -c.ny;
  const ty = c.nx;
  for (const pt of c.pts) {
    const va = pointVelocity(a, pt.x, pt.y);
    const vb = pointVelocity(b, pt.x, pt.y);
    const rvx = vb.x - va.x;
    const rvy = vb.y - va.y;
    // Normal.
    const vn = rvx * c.nx + rvy * c.ny;
    let lambda = pt.massN * (-(vn - pt.bias));
    const jnOld = pt.jn;
    pt.jn = Math.max(0, pt.jn + lambda);
    lambda = pt.jn - jnOld;
    applyImpulse(a, pt.x, pt.y, -c.nx * lambda, -c.ny * lambda);
    applyImpulse(b, pt.x, pt.y, c.nx * lambda, c.ny * lambda);
    // Friction (Coulomb, capped by the normal impulse).
    const va2 = pointVelocity(a, pt.x, pt.y);
    const vb2 = pointVelocity(b, pt.x, pt.y);
    const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
    let lambdaT = pt.massT * -vt;
    const jtOld = pt.jt;
    const maxFriction = c.mu * pt.jn;
    pt.jt = clamp(pt.jt + lambdaT, -maxFriction, maxFriction);
    lambdaT = pt.jt - jtOld;
    applyImpulse(a, pt.x, pt.y, -tx * lambdaT, -ty * lambdaT);
    applyImpulse(b, pt.x, pt.y, tx * lambdaT, ty * lambdaT);
  }
}

function prepareJoint(j, dt) {
  const pa = worldPoint(j.a, j.la.x, j.la.y);
  const pb = worldPoint(j.b, j.lb.x, j.lb.y);
  j.pa = pa;
  j.pb = pb;
  if (j.type === 'pin') {
    const cx = pb.x - pa.x;
    const cy = pb.y - pa.y;
    const k = 1 / dt;
    j.biasX = cx * j.beta * k;
    j.biasY = cy * j.beta * k;
    const rA = { x: pa.x - j.a.x, y: pa.y - j.a.y };
    const rB = { x: pb.x - j.b.x, y: pb.y - j.b.y };
    j.rA = rA;
    j.rB = rB;
    const im = j.a.invMass + j.b.invMass;
    const k11 = im + j.a.invInertia * rA.y * rA.y + j.b.invInertia * rB.y * rB.y;
    const k12 = -(j.a.invInertia * rA.x * rA.y + j.b.invInertia * rB.x * rB.y);
    const k22 = im + j.a.invInertia * rA.x * rA.x + j.b.invInertia * rB.x * rB.x;
    const det = k11 * k22 - k12 * k12;
    j.invDet = det > 1e-9 ? 1 / det : 0;
    j.k11 = k11;
    j.k12 = k12;
    j.k22 = k22;
    // Warm start.
    applyImpulse(j.a, pa.x, pa.y, -j.jx, -j.jy);
    applyImpulse(j.b, pb.x, pb.y, j.jx, j.jy);
  } else {
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy);
    j.axisX = dist > 1e-6 ? dx / dist : 1;
    j.axisY = dist > 1e-6 ? dy / dist : 0;
    j.slack = dist - j.maxLen;
    const rA = { x: pa.x - j.a.x, y: pa.y - j.a.y };
    const rB = { x: pb.x - j.b.x, y: pb.y - j.b.y };
    j.rA = rA;
    j.rB = rB;
    const rnA = rA.x * j.axisY - rA.y * j.axisX;
    const rnB = rB.x * j.axisY - rB.y * j.axisX;
    j.mass = 1 / (j.a.invMass + j.b.invMass + j.a.invInertia * rnA * rnA + j.b.invInertia * rnB * rnB);
    applyImpulse(j.a, pa.x, pa.y, -j.axisX * j.j, -j.axisY * j.j);
    applyImpulse(j.b, pb.x, pb.y, j.axisX * j.j, j.axisY * j.j);
  }
}

function solveJoint(j, dt) {
  if (j.type === 'pin') {
    const va = pointVelocity(j.a, j.pa.x, j.pa.y);
    const vb = pointVelocity(j.b, j.pb.x, j.pb.y);
    const rvx = vb.x - va.x + j.biasX;
    const rvy = vb.y - va.y + j.biasY;
    // lambda = K^-1 * (-rv)
    const lx = j.invDet * (j.k22 * -rvx - j.k12 * -rvy);
    const ly = j.invDet * (-j.k12 * -rvx + j.k11 * -rvy);
    j.jx += lx;
    j.jy += ly;
    applyImpulse(j.a, j.pa.x, j.pa.y, -lx, -ly);
    applyImpulse(j.b, j.pb.x, j.pb.y, lx, ly);
  } else {
    if (j.slack <= 0) return;
    const va = pointVelocity(j.a, j.pa.x, j.pa.y);
    const vb = pointVelocity(j.b, j.pb.x, j.pb.y);
    const vn = (vb.x - va.x) * j.axisX + (vb.y - va.y) * j.axisY;
    const bias = (j.beta / dt) * j.slack;
    let lambda = j.mass * (-(vn + bias));
    const jOld = j.j;
    j.j = Math.max(0, j.j + lambda);
    lambda = j.j - jOld;
    applyImpulse(j.a, j.pa.x, j.pa.y, -j.axisX * lambda, -j.axisY * lambda);
    applyImpulse(j.b, j.pb.x, j.pb.y, j.axisX * lambda, j.axisY * lambda);
  }
}

// ---------------------------------------------------------------- stepping

export function applyExplosion(w, x, y, radius, power) {
  w.fx.push({ type: 'boom', x, y, radius });
  for (const b of w.bodies) {
    if (b.isStatic) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    const d = Math.hypot(dx, dy);
    const reach = radius + (b.shape.type === 'circle' ? b.shape.r : 30);
    if (d > reach) continue;
    const f = 1 - d / reach;
    const nx = d > 1e-6 ? dx / d : 0;
    const ny = d > 1e-6 ? dy / d : -1;
    wakeBody(w, b);
    b.vx += nx * power * f;
    b.vy += (ny * power - power * 0.35) * f;
    b.av += (w.rng() - 0.5) * 6 * f;
    if (b.kind === 'keg' && !b.exploded) {
      b.exploded = true;
      w.pendingBooms.push({ x: b.x, y: b.y, t: 0.12 });
    }
  }
}

export function stepWorld(w, dt) {
  w.time += dt;
  const g = w.gravity;

  // Delayed chain explosions.
  for (const boom of w.pendingBooms) boom.t -= dt;
  const due = w.pendingBooms.filter((b) => b.t <= 0);
  w.pendingBooms = w.pendingBooms.filter((b) => b.t > 0);
  for (const boom of due) {
    // Remove the keg body that triggered it (it burst).
    const keg = w.bodies.find(
      (b) => b.kind === 'keg' && !b.isStatic && Math.hypot(b.x - boom.x, b.y - boom.y) < 40,
    );
    if (keg) removeBody(w, keg);
    applyExplosion(w, boom.x, boom.y, 260, 900);
  }

  // Integrate forces.
  for (const b of w.bodies) {
    if (b.isStatic || b.sleeping) continue;
    b.vy += g * (1 - b.lift) * dt;
    b.vx *= 1 - 0.04 * dt;
    b.vy *= 1 - 0.01 * dt;
    b.av *= 1 - 0.15 * dt;
    if (b.motorTorque) {
      b.av += b.motorTorque * b.invInertia * dt;
      if (b.av > 12) b.av = 12;
      if (b.av < -12) b.av = -12;
    }
    // Balloon ceiling.
    if (b.lift > 0 && b.y < 70) {
      b.y = 70;
      if (b.vy < 0) b.vy = 0;
    }
  }

  // Broad + narrow phase.
  const bodies = w.bodies;
  const contacts = [];
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      if (a.isStatic && b.isStatic) continue;
      if (a.sleeping && b.sleeping) continue;
      const c = narrowphase(a, b);
      if (!c) continue;
      // A fast body wakes a sleeping one it hits.
      const va = pointVelocity(a, c.points[0].x, c.points[0].y);
      const vb = pointVelocity(b, c.points[0].x, c.points[0].y);
      const vn = (vb.x - va.x) * c.nx + (vb.y - va.y) * c.ny;
      if (vn < -60) {
        if (a.sleeping) wakeBody(w, a);
        if (b.sleeping) wakeBody(w, b);
        w.fx.push({ type: 'impact', x: c.points[0].x, y: c.points[0].y, strength: -vn });
      }
      c.world = w;
      contacts.push(c);
    }
  }
  w.contacts = contacts;

  // Warm-start map from the previous step.
  w.prevMap = new Map();
  for (const pc of w.prevContacts) {
    w.prevMap.set(pc.key, pc.pts);
  }
  for (const c of contacts) prepareContact(c);
  for (const j of w.joints) prepareJoint(j, dt);

  // Velocity iterations: contacts + joints together.
  for (let iter = 0; iter < 10; iter++) {
    for (const c of contacts) solveContact(c);
    for (const j of w.joints) solveJoint(j, dt);
  }

  // Integrate positions.
  for (const b of bodies) {
    if (b.isStatic || b.sleeping) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.av * dt;
  }

  // Positional correction (Baumgarte-lite, linear only).
  for (const c of contacts) {
    const { a, b } = c;
    const totalInv = a.invMass + b.invMass;
    if (totalInv === 0) continue;
    for (const pt of c.pts) {
      const corr = Math.max(0, pt.pen - 0.5) * 0.4;
      if (corr <= 0) continue;
      const ax = -c.nx * corr * (a.invMass / totalInv);
      const ay = -c.ny * corr * (a.invMass / totalInv);
      const bx = c.nx * corr * (b.invMass / totalInv);
      const by = c.ny * corr * (b.invMass / totalInv);
      a.x += ax;
      a.y += ay;
      b.x += bx;
      b.y += by;
    }
  }

  // Kegs that took a hard hit burst.
  for (const c of contacts) {
    for (const pt of c.pts) {
      if (pt.jn > 320) {
        for (const body of [c.a, c.b]) {
          if (body.kind === 'keg' && !body.exploded && !body.isStatic) {
            body.exploded = true;
            w.pendingBooms.push({ x: body.x, y: body.y, t: 0.02 });
          }
        }
      }
    }
  }

  // Joint breakage.
  for (const j of [...w.joints]) {
    if (j.breakForce === Infinity) continue;
    const mag = j.type === 'pin' ? Math.hypot(j.jx, j.jy) : j.j;
    if (mag > j.breakForce) {
      removeJoint(w, j);
      w.fx.push({ type: 'snap', x: (j.pa.x + j.pb.x) / 2, y: (j.pa.y + j.pb.y) / 2 });
    }
  }

  // Sleeping.
  for (const b of bodies) {
    if (b.isStatic) continue;
    const speedSq = b.vx * b.vx + b.vy * b.vy + (b.av * 24) * (b.av * 24);
    if (speedSq < 100) {
      b.sleepTime += dt;
      if (b.sleepTime > 0.6) {
        b.sleeping = true;
        b.vx = 0;
        b.vy = 0;
        b.av = 0;
      }
    } else {
      b.sleepTime = 0;
    }
  }

  // Save this step's contacts for warm starting the next.
  w.prevContacts = contacts.map((c) => ({
    key: c.a.id < c.b.id ? `${c.a.id}-${c.b.id}` : `${c.b.id}-${c.a.id}`,
    pts: c.pts.map((p) => ({ x: p.x, y: p.y, jn: p.jn, jt: p.jt })),
  }));
}
