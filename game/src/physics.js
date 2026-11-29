// physics.js — one clear job: the 2D rigid-body engine.
// Circles and oriented boxes, SAT collision, a sequential-impulse solver
// with warm starting, pin and rope joints, sleeping bodies. No library.
import { WORLD } from './config.js';

let nextBodyId = 1;
let nextJointId = 1;

export function makeBody(kind, opts) {
  const b = {
    id: nextBodyId++,
    kind, // 'circle' | 'box'
    x: opts.x, y: opts.y,
    vx: 0, vy: 0,
    angle: opts.angle || 0,
    av: 0, // angular velocity rad/s
    w: opts.w || 0, h: opts.h || 0, r: opts.r || 0,
    mass: 0, invMass: 0, inertia: 0, invI: 0,
    friction: opts.friction ?? 0.5,
    restitution: opts.restitution ?? 0.1,
    material: opts.material || 'wood',
    isStatic: !!opts.isStatic,
    sleep: false,
    sleepTime: 0,
    label: opts.label || '',
    data: opts.data || {},
  };
  if (!b.isStatic) {
    const density = opts.density ?? 0.002;
    if (kind === 'circle') {
      b.mass = density * Math.PI * b.r * b.r;
      b.inertia = 0.5 * b.mass * b.r * b.r;
    } else {
      b.mass = density * b.w * b.h;
      b.inertia = (b.mass * (b.w * b.w + b.h * b.h)) / 12;
    }
    b.invMass = 1 / b.mass;
    b.invI = 1 / b.inertia;
  }
  return b;
}

export function bodyVertices(b) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const hw = b.w / 2, hh = b.h / 2;
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  return corners.map(([lx, ly]) => ({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c }));
}

export function bodyToLocal(b, px, py) {
  const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
  const dx = px - b.x, dy = py - b.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function bodyToWorld(b, lx, ly) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return { x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c };
}

function applyImpulse(b, ix, iy, px, py) {
  if (b.isStatic || b.sleep) return;
  b.vx += ix * b.invMass;
  b.vy += iy * b.invMass;
  const rx = px - b.x, ry = py - b.y;
  b.av += b.invI * (rx * iy - ry * ix);
}

function velocityAt(b, px, py) {
  const rx = px - b.x, ry = py - b.y;
  return { x: b.vx - b.av * ry, y: b.vy + b.av * rx };
}

// ---- collision detection: returns {nx, ny, pen, px, py} contacts ----

function circleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const sum = a.r + b.r;
  if (dist >= sum || dist === 0) return [];
  const nx = dx / dist, ny = dy / dist;
  return [{ nx, ny, pen: sum - dist, px: a.x + nx * a.r, py: a.y + ny * a.r }];
}

function circleBox(circle, box) {
  const local = bodyToLocal(box, circle.x, circle.y);
  const hw = box.w / 2, hh = box.h / 2;
  const cx = Math.max(-hw, Math.min(hw, local.x));
  const cy = Math.max(-hh, Math.min(hh, local.y));
  let dx = local.x - cx, dy = local.y - cy;
  const inside = dx === 0 && dy === 0;
  if (inside) {
    // Circle centre inside the box: push out along the smallest axis.
    const ox = hw - Math.abs(local.x), oy = hh - Math.abs(local.y);
    if (ox < oy) { dx = local.x > 0 ? ox : -ox; dy = 0; }
    else { dx = 0; dy = local.y > 0 ? oy : -oy; }
  }
  const dist = Math.hypot(dx, dy);
  if (dist >= circle.r) return [];
  const c = Math.cos(box.angle), s = Math.sin(box.angle);
  const nx = (dx * c - dy * s) / (dist || 1);
  const ny = (dx * s + dy * c) / (dist || 1);
  const px = circle.x - nx * circle.r;
  const py = circle.y - ny * circle.r;
  return [{ nx, ny, pen: circle.r - dist, px, py }];
}

function projectVertices(verts, ax, ay) {
  let min = Infinity, max = -Infinity;
  for (const v of verts) {
    const d = v.x * ax + v.y * ay;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}

function clipEdge(points, nx, ny, offset) {
  // Keep points with dot(n, p) <= offset (Sutherland-Hodgman, one plane).
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    const dp = p.x * nx + p.y * ny - offset;
    const dq = q.x * nx + q.y * ny - offset;
    if (dp <= 0) out.push(p);
    if ((dp <= 0) !== (dq <= 0)) {
      const t = dp / (dp - dq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return out;
}

function boxBox(a, b) {
  const vertsA = bodyVertices(a);
  const vertsB = bodyVertices(b);
  // Axes carry their owner: the reference face belongs to the box whose
  // face normal is the axis of least penetration, and the collision normal
  // points from that box toward the other one.
  let bestPen = Infinity;
  let bestAxis = null;
  let bestOwner = null;
  for (const [owner, other] of [[a, b], [b, a]]) {
    const c = Math.cos(owner.angle), s = Math.sin(owner.angle);
    for (const ax of [{ x: c, y: s }, { x: -s, y: c }]) {
      const po = projectVertices(bodyVertices(owner), ax.x, ax.y);
      const pt = projectVertices(bodyVertices(other), ax.x, ax.y);
      const overlap = Math.min(po.max, pt.max) - Math.max(po.min, pt.min);
      if (overlap <= 0) return [];
      if (overlap < bestPen) {
        bestPen = overlap;
        bestAxis = ax;
        bestOwner = owner;
      }
    }
  }
  const other = bestOwner === a ? b : a;
  // Owner normal: from the owner toward the other box. The reference face
  // is the owner's face most along it; the pair normal points from a to b.
  const toOther = { x: other.x - bestOwner.x, y: other.y - bestOwner.y };
  let onx = bestAxis.x, ony = bestAxis.y;
  if (toOther.x * onx + toOther.y * ony < 0) { onx = -onx; ony = -ony; }
  const nx = bestOwner === a ? onx : -onx;
  const ny = bestOwner === a ? ony : -ony;
  const refVerts = bestOwner === a ? vertsA : vertsB;
  const incVerts = bestOwner === a ? vertsB : vertsA;
  // Reference face: the owner's two vertices most along the owner normal.
  let maxDot = -Infinity;
  let face = [];
  for (const v of refVerts) {
    const d = v.x * onx + v.y * ony;
    if (d > maxDot + 0.001) { maxDot = d; face = [v]; }
    else if (d > maxDot - 0.001) face.push(v);
  }
  if (face.length < 2) return [];
  // Clip the incident face against the reference face's side planes.
  const tx = -ony, ty = onx; // tangent along the face
  const refCentre = { x: (face[0].x + face[1].x) / 2, y: (face[0].y + face[1].y) / 2 };
  const halfLen = Math.hypot(face[1].x - face[0].x, face[1].y - face[0].y) / 2;
  let clipped = clipEdge(incVerts, tx, ty, refCentre.x * tx + refCentre.y * ty + halfLen);
  clipped = clipEdge(clipped, -tx, -ty, -(refCentre.x * tx + refCentre.y * ty) + halfLen);
  const contacts = [];
  const refPlane = refCentre.x * onx + refCentre.y * ony;
  for (const p of clipped) {
    const depth = refPlane - (p.x * onx + p.y * ony);
    if (depth > -0.5) contacts.push({ nx, ny, pen: Math.max(0, depth), px: p.x, py: p.y });
  }
  if (contacts.length === 0) {
    // Fallback: midpoint contact so the pair still separates.
    contacts.push({ nx, ny, pen: bestPen, px: (a.x + b.x) / 2, py: (a.y + b.y) / 2 });
  }
  return contacts;
}

export function collide(a, b) {
  if (a.kind === 'circle' && b.kind === 'circle') return circleCircle(a, b);
  if (a.kind === 'circle' && b.kind === 'box') return circleBox(a, b).map((c) => ({ ...c, nx: -c.nx, ny: -c.ny }));
  if (a.kind === 'box' && b.kind === 'circle') return circleBox(b, a);
  return boxBox(a, b);
}

// ---- joints ----

export function makePinJoint(a, b, ax, ay, bx, by, breakForce) {
  return { id: nextJointId++, type: 'pin', a, b, ax, ay, bx, by, breakForce: breakForce ?? 6000, broken: false, impulse: 0 };
}

export function makeRopeJoint(a, b, ax, ay, bx, by, restLength, breakForce) {
  return { id: nextJointId++, type: 'rope', a, b, ax, ay, bx, by, restLength, breakForce: breakForce ?? 3000, broken: false, impulse: 0 };
}

// ---- world ----

export function makeWorld(opts = {}) {
  return {
    bodies: [],
    joints: [],
    particles: [],
    gravity: opts.gravity ?? WORLD.gravity,
    gravityScale: 1,
    wind: 0,
    time: 0,
    contacts: new Map(), // pair key -> [{px,py,nx,ny,jn,jt}] warm-start data
    onImpact: opts.onImpact || null, // (bodyA, bodyB, speed, x, y) => void
    onExplode: opts.onExplode || null,
    paused: false,
  };
}

export function addBody(world, body) {
  world.bodies.push(body);
  return body;
}

export function removeBody(world, body) {
  world.bodies = world.bodies.filter((b) => b !== body);
  world.joints = world.joints.filter((j) => j.a !== body && j.b !== body);
  for (const key of [...world.contacts.keys()]) {
    if (key.startsWith(`${body.id}:`) || key.endsWith(`:${body.id}`)) world.contacts.delete(key);
  }
}

export function addJoint(world, joint) {
  world.joints.push(joint);
  return joint;
}

function pairKey(a, b) {
  return a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`;
}

function solveJoint(world, j, dt) {
  if (j.broken) return;
  const a = j.a, b = j.b;
  const pa = bodyToWorld(a, j.ax, j.ay);
  const pb = bodyToWorld(b, j.bx, j.by);
  let dx = pb.x - pa.x, dy = pb.y - pa.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return;
  dx /= dist; dy /= dist;
  if (j.type === 'rope' && dist <= j.restLength) return; // rope only pulls, never pushes
  const target = j.type === 'rope' ? dist - j.restLength : dist;
  const va = velocityAt(a, pa.x, pa.y);
  const vb = velocityAt(b, pb.x, pb.y);
  const rvx = vb.x - va.x, rvy = vb.y - va.y;
  const relVel = rvx * dx + rvy * dy;
  const ra = { x: pa.x - a.x, y: pa.y - a.y };
  const rb = { x: pb.x - b.x, y: pb.y - b.y };
  const rnA = ra.x * dy - ra.y * dx;
  const rnB = rb.x * dy - rb.y * dx;
  const effMass = 1 / (a.invMass + b.invMass + a.invI * rnA * rnA + b.invI * rnB * rnB);
  const bias = (0.25 / dt) * target;
  let lambda = -(relVel + bias) * effMass;
  if (j.type === 'rope') lambda = Math.min(0, lambda); // rope: pull together only, never push apart
  j.impulse += Math.abs(lambda);
  if (j.impulse > j.breakForce * dt * 60) {
    j.broken = true;
    return;
  }
  applyImpulse(a, -lambda * dx, -lambda * dy, pa.x, pa.y);
  applyImpulse(b, lambda * dx, lambda * dy, pb.x, pb.y);
}

export function stepWorld(world, dt) {
  if (world.paused) return;
  world.time += dt;
  const g = world.gravity * world.gravityScale;

  // Integrate forces.
  for (const b of world.bodies) {
    if (b.isStatic || b.sleep) continue;
    b.vy += g * dt;
    if (b.material === 'balloon') b.vy -= g * 1.55 * dt; // balloons float
    if (world.wind !== 0) b.vx += world.wind * dt;
    // Balloons bob against a soft ceiling instead of leaving the scene.
    if (b.material === 'balloon' && b.y < 80 && b.vy < 0) {
      b.y = 80;
      b.vy = Math.abs(b.vy) * 0.2;
    }
    // Light air drag keeps chaos fair and stable.
    b.vx *= (1 - 0.02 * dt * 60 * 0.016);
    b.vy *= (1 - 0.005 * dt * 60 * 0.016);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.angle += b.av * dt;
    b.av *= (1 - 0.05 * dt * 60 * 0.016);
  }

  // Broad phase: brute force is fine at our body counts (<= 220).
  // Bodies joined by a pin weld never collide — except a beam welded to a
  // crate or the ground (joint.collide): there the face contact carries the
  // beam's weight, and a contact between two welded planks would fight its
  // own pins to death, so beam-to-beam welds still skip collision.
  const weldedPairs = new Set();
  for (const j of world.joints) {
    if (j.type === 'pin' && !j.collide) weldedPairs.add(pairKey(j.a, j.b));
  }
  const pairs = [];
  const bodies = world.bodies;
  for (let i = 0; i < bodies.length; i++) {
    for (let k = i + 1; k < bodies.length; k++) {
      const a = bodies[i], c = bodies[k];
      if (a.isStatic && c.isStatic) continue;
      if (a.sleep && c.sleep) continue;
      if (weldedPairs.has(pairKey(a, c))) continue;
      // Cheap AABB reject.
      const ra = a.kind === 'circle' ? a.r : Math.hypot(a.w, a.h) / 2;
      const rc = c.kind === 'circle' ? c.r : Math.hypot(c.w, c.h) / 2;
      if (Math.abs(a.x - c.x) > ra + rc || Math.abs(a.y - c.y) > ra + rc) continue;
      pairs.push([a, c]);
    }
  }

  // Narrow phase + warm-started sequential impulses.
  const seen = new Set();
  for (const [a, b] of pairs) {
    const key = pairKey(a, b);
    seen.add(key);
    const contacts = collide(a, b);
    if (contacts.length === 0) {
      world.contacts.delete(key);
      continue;
    }
    const stored = world.contacts.get(key) || [];
    const fresh = contacts.map((c, idx) => ({
      ...c,
      jn: stored[idx] ? stored[idx].jn : 0,
      jt: stored[idx] ? stored[idx].jt : 0,
    }));
    world.contacts.set(key, fresh);
    const restitution = Math.max(a.restitution, b.restitution);
    const friction = Math.sqrt(a.friction * b.friction);
    // Warm start: re-apply last step's accumulated impulses before solving,
    // so a stack does not have to rebuild its support every step.
    for (const c of fresh) {
      if (c.jn === 0 && c.jt === 0) continue;
      const tx = -c.ny, ty = c.nx;
      const ix = c.jn * c.nx + c.jt * tx;
      const iy = c.jn * c.ny + c.jt * ty;
      applyImpulse(a, -ix, -iy, c.px, c.py);
      applyImpulse(b, ix, iy, c.px, c.py);
    }
    // One velocity target per contact for the whole step: Baumgarte
    // separation from the overlap, plus restitution on a hard approach.
    // It must be used in EVERY solver iteration — using it only in the
    // first lets the later iterations cancel the correction.
    for (const c of fresh) {
      const va = velocityAt(a, c.px, c.py);
      const vb = velocityAt(b, c.px, c.py);
      const vn0 = (vb.x - va.x) * c.nx + (vb.y - va.y) * c.ny;
      c.bias = (WORLD.baumgarte / dt) * Math.max(0, c.pen - WORLD.slop);
      if (vn0 < -WORLD.restitutionThreshold) c.bias += -vn0 * restitution;
    }
    for (let iter = 0; iter < WORLD.solverIterations; iter++) {
      for (const c of fresh) {
        const va = velocityAt(a, c.px, c.py);
        const vb = velocityAt(b, c.px, c.py);
        const rvx = vb.x - va.x, rvy = vb.y - va.y;
        const vn = rvx * c.nx + rvy * c.ny;
        const ra = { x: c.px - a.x, y: c.py - a.y };
        const rb = { x: c.px - b.x, y: c.py - b.y };
        const rnA = ra.x * c.ny - ra.y * c.nx;
        const rnB = rb.x * c.ny - rb.y * c.nx;
        const kn = a.invMass + b.invMass + a.invI * rnA * rnA + b.invI * rnB * rnB;
        // Normal impulse: drive the pair toward the target separation speed.
        let djn = (c.bias - vn) / kn;
        const oldJn = c.jn;
        c.jn = Math.max(0, oldJn + djn);
        djn = c.jn - oldJn;
        applyImpulse(a, -djn * c.nx, -djn * c.ny, c.px, c.py);
        applyImpulse(b, djn * c.nx, djn * c.ny, c.px, c.py);
        // Friction impulse, clamped by the normal impulse.
        const tx = -c.ny, ty = c.nx;
        const va2 = velocityAt(a, c.px, c.py);
        const vb2 = velocityAt(b, c.px, c.py);
        const vt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
        const rtA = ra.x * ty - ra.y * tx;
        const rtB = rb.x * ty - rb.y * tx;
        const kt = a.invMass + b.invMass + a.invI * rtA * rtA + b.invI * rtB * rtB;
        let djt = -vt / kt;
        const maxFriction = friction * c.jn;
        const oldJt = c.jt;
        c.jt = Math.max(-maxFriction, Math.min(maxFriction, oldJt + djt));
        djt = c.jt - oldJt;
        applyImpulse(a, -djt * tx, -djt * ty, c.px, c.py);
        applyImpulse(b, djt * tx, djt * ty, c.px, c.py);
      }
    }
    // Impact report (once per pair per step, from the strongest contact).
    if (world.onImpact) {
      let worst = null, worstSpeed = 0;
      for (const c of fresh) {
        const va = velocityAt(a, c.px, c.py);
        const vb = velocityAt(b, c.px, c.py);
        const speed = Math.abs((vb.x - va.x) * c.nx + (vb.y - va.y) * c.ny);
        if (speed > worstSpeed) { worstSpeed = speed; worst = c; }
      }
      if (worst && worstSpeed > 260) {
        world.onImpact(a, b, worstSpeed, worst.px, worst.py);
        if (a.sleep) wakeBody(a);
        if (b.sleep) wakeBody(b);
      }
    }
  }
  // Drop stale contact pairs.
  for (const key of [...world.contacts.keys()]) {
    if (!seen.has(key)) world.contacts.delete(key);
  }

  // Joints. The impulse accumulator is per-step: it is reset here, so a
  // joint breaks only on one hard hit, never from standing still.
  for (const j of world.joints) j.impulse = 0;
  for (const j of world.joints) {
    if (j.broken) continue;
    solveJoint(world, j, dt);
    solveJoint(world, j, dt);
    solveJoint(world, j, dt);
    solveJoint(world, j, dt);
  }
  world.joints = world.joints.filter((j) => !j.broken);

  // Sleeping.
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    const speed = Math.hypot(b.vx, b.vy) + Math.abs(b.av) * 20;
    if (speed < WORLD.sleepSpeed) {
      b.sleepTime += dt;
      if (b.sleepTime > WORLD.sleepTime) {
        b.sleep = true;
        b.vx = 0; b.vy = 0; b.av = 0;
      }
    } else {
      b.sleepTime = 0;
      b.sleep = false;
    }
  }

  // Particles.
  for (const p of world.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 500 * dt;
    p.vx *= (1 - 1.2 * dt);
  }
  world.particles = world.particles.filter((p) => p.life > 0);
}

export function wakeBody(b) {
  b.sleep = false;
  b.sleepTime = 0;
}

export function explodeAt(world, x, y, radius, power) {
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    const dx = b.x - x, dy = b.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist > radius + 40) continue;
    wakeBody(b);
    const falloff = 1 - Math.min(1, dist / radius);
    const force = power * (0.35 + 0.65 * falloff);
    const nx = dist === 0 ? 0 : dx / dist;
    const ny = dist === 0 ? -1 : dy / dist;
    b.vx += nx * force * b.invMass * 60;
    b.vy += (ny * force - force * 0.25) * b.invMass * 60;
    // Deterministic spin from the body id (no Math.random: shots must repeat).
    b.av += (((b.id * 2654435761) % 1000) / 1000 - 0.5) * 6;
  }
  if (world.onExplode) world.onExplode(x, y, radius);
}
