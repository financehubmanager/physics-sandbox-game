// input.js — one clear job: turn mouse and keyboard into game actions.
// Drag to throw, drag to draw beams and ropes, click to spawn or erase.
// Every placement snaps to a 10 px grid so builds line up cleanly.
import { WORLD } from './config.js';
import { spawnPart, spawnBeam, weldBeamEnds } from './materials.js';
import { makeRopeJoint, bodyToLocal, wakeBody, explodeAt } from './physics.js';
import { spawnExplosion } from './world.js';

export const GRID = 10;

export function snap(v) {
  return Math.round(v / GRID) * GRID;
}

export function makeInput(game) {
  const state = {
    tool: 'drag',
    mouse: { x: 0, y: 0, down: false },
    dragStart: null,
    grabbed: null,
    grabOffset: { x: 0, y: 0 },
    ghost: null,
    ropeStart: null,
  };

  function canvasPos(event) {
    const rect = game.canvas.getBoundingClientRect();
    const scaleX = WORLD.width / rect.width;
    const scaleY = WORLD.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function pickBody(x, y) {
    let best = null, bestD = Infinity;
    for (const b of game.world.bodies) {
      if (b.isStatic) continue;
      let d;
      if (b.kind === 'circle') d = Math.hypot(x - b.x, y - b.y) - b.r;
      else {
        const local = bodyToLocal(b, x, y);
        d = Math.max(Math.abs(local.x) - b.w / 2, Math.abs(local.y) - b.h / 2);
      }
      if (d < 12 && d < bestD) { best = b; bestD = d; }
    }
    return best;
  }

  function nearestAnchor(x, y) {
    // The closest point on any body surface, for rope ends.
    let best = null, bestD = Infinity;
    for (const b of game.world.bodies) {
      let px = x, py = y;
      if (b.kind === 'circle') {
        const d = Math.hypot(x - b.x, y - b.y) || 1;
        px = b.x + ((x - b.x) / d) * b.r;
        py = b.y + ((y - b.y) / d) * b.r;
      } else {
        const local = bodyToLocal(b, x, y);
        const lx = Math.max(-b.w / 2, Math.min(b.w / 2, local.x));
        const ly = Math.max(-b.h / 2, Math.min(b.h / 2, local.y));
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        px = b.x + lx * c - ly * s;
        py = b.y + lx * s + ly * c;
      }
      const d = Math.hypot(px - x, py - y);
      if (d < bestD) { bestD = d; best = { body: b, x: px, y: py }; }
    }
    return best;
  }

  function detonateBomb(body) {
    const { world, rng } = game;
    spawnExplosion(world, rng, body.x, body.y);
    explodeAt(world, body.x, body.y, 260, 90);
    game.audio.boom();
    game.removeBodyTracked(body);
  }

  function onDown(event) {
    game.audio.unlock();
    const pos = canvasPos(event);
    state.mouse = { ...pos, down: true };
    const tool = state.tool;
    if (tool === 'drag') {
      const body = pickBody(pos.x, pos.y);
      if (body) {
        if (body.material === 'bomb') { detonateBomb(body); return; }
        state.grabbed = body;
        game.world.grabbedBody = body;
        state.grabOffset = { x: body.x - pos.x, y: body.y - pos.y };
        wakeBody(body);
      }
    } else if (tool === 'wood' || tool === 'steel') {
      state.dragStart = { x: snap(pos.x), y: snap(pos.y) };
    } else if (tool === 'rope') {
      const anchor = nearestAnchor(pos.x, pos.y);
      state.ropeStart = anchor;
      state.dragStart = anchor ? { x: anchor.x, y: anchor.y } : { x: pos.x, y: pos.y };
    } else if (tool === 'erase') {
      const body = pickBody(pos.x, pos.y);
      if (body) game.removeBodyTracked(body);
    } else if (tool === 'bomb') {
      const body = pickBody(pos.x, pos.y);
      if (body && body.material === 'bomb') detonateBomb(body);
      else game.addBodyTracked(spawnPart(game.world, 'bomb', snap(pos.x), snap(pos.y)));
    } else {
      // Spawn tools: wheel, ball, crate, balloon.
      // Knockdown has 3 wrecking balls (SEDANG-1 fix): each ball spawned
      // here spends one; at 0 no more spawn. Undo refunds one (main.js).
      const ch = game.challenge;
      if (tool === 'ball' && ch && ch.mode === 'knockdown') {
        if (ch.ballsLeft <= 0) return;
        ch.ballsLeft -= 1;
      }
      const body = spawnPart(game.world, tool, snap(pos.x), snap(pos.y));
      game.addBodyTracked(body);
      game.audio.place();
    }
  }

  function onMove(event) {
    const pos = canvasPos(event);
    state.mouse = { ...pos, down: state.mouse.down };
    if (state.dragStart && (state.tool === 'wood' || state.tool === 'steel' || state.tool === 'rope')) {
      state.ghost = {
        x0: state.dragStart.x, y0: state.dragStart.y,
        x1: snap(pos.x), y1: snap(pos.y),
        thickness: state.tool === 'steel' ? 12 : 16,
        color: state.tool === 'steel' ? '#aeb9cc' : '#d99a4a',
      };
    }
    if (state.grabbed) {
      // Mouse spring: pull the body toward the cursor, hard enough to throw.
      const b = state.grabbed;
      const tx = pos.x + state.grabOffset.x;
      const ty = pos.y + state.grabOffset.y;
      const k = 0.9;
      b.vx += (tx - b.x) * k;
      b.vy += (ty - b.y) * k;
      b.vx *= 0.55;
      b.vy *= 0.55;
      b.av *= 0.7;
      wakeBody(b);
    }
  }

  function onUp(event) {
    const pos = canvasPos(event);
    state.mouse.down = false;
    if (state.grabbed) {
      state.grabbed = null;
      game.world.grabbedBody = null;
      state.ghost = null;
      state.dragStart = null;
      return;
    }
    if (state.dragStart && (state.tool === 'wood' || state.tool === 'steel')) {
      const x0 = state.dragStart.x, y0 = state.dragStart.y;
      const x1 = snap(pos.x), y1 = snap(pos.y);
      if (Math.hypot(x1 - x0, y1 - y0) >= 24) {
        const beam = spawnBeam(game.world, state.tool, x0, y0, x1, y1);
        const joints = weldBeamEnds(game.world, beam);
        game.addBodyTracked(beam, joints);
        game.audio.place();
        if (joints.length > 0) game.audio.creak();
      }
    } else if (state.dragStart && state.tool === 'rope' && state.ropeStart) {
      const end = nearestAnchor(pos.x, pos.y);
      if (end && end.body !== state.ropeStart.body) {
        const startLocal = bodyToLocal(state.ropeStart.body, state.ropeStart.x, state.ropeStart.y);
        const endLocal = bodyToLocal(end.body, end.x, end.y);
        const rest = Math.hypot(end.x - state.ropeStart.x, end.y - state.ropeStart.y) * 1.08;
        const joint = makeRopeJoint(state.ropeStart.body, end.body, startLocal.x, startLocal.y, endLocal.x, endLocal.y, rest, 3000);
        game.world.joints.push(joint);
        game.addBodyTracked(null, [joint]);
        game.audio.place();
      }
    }
    state.dragStart = null;
    state.ropeStart = null;
    state.ghost = null;
  }

  game.canvas.addEventListener('mousedown', onDown);
  game.canvas.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  game.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (event) => {
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')) return;
    const key = event.key.toLowerCase();
    if (key === ' ') { event.preventDefault(); game.togglePause(); }
    else if (key === 'r') game.resetMode();
    else if (key === 'g') game.cycleGravity();
    else if (key === 'z' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); game.undo(); }
    else if (key === 'delete' || key === 'backspace') game.clearParts();
  });

  return state;
}
