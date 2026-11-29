// GravityWorks — small 2D vector helpers on plain {x, y} objects.
// One job: the arithmetic the engine and the renderers share.

export function v(x, y) {
  return { x, y };
}

export function add(a, b) {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(a, s) {
  return { x: a.x * s, y: a.y * s };
}

export function dot(a, b) {
  return a.x * b.x + a.y * b.y;
}

// 2D scalar cross product a x b.
export function cross(a, b) {
  return a.x * b.y - a.y * b.x;
}

// Cross of a scalar (angular velocity) with a vector: w x r.
export function crossScalarVec(w, r) {
  return { x: -w * r.y, y: w * r.x };
}

export function len(a) {
  return Math.hypot(a.x, a.y);
}

export function norm(a) {
  const l = len(a);
  return l > 1e-9 ? { x: a.x / l, y: a.y / l } : { x: 0, y: 0 };
}

export function perp(a) {
  return { x: -a.y, y: a.x };
}

export function rotate(a, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c };
}

export function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function clamp(x, lo, hi) {
  return x < lo ? lo : x > hi ? hi : x;
}
