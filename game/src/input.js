// GravityWorks — mouse + keyboard input: tools, drag-to-draw, grab spring,
// eraser, undo. One job: turn pointer and key events into world changes.
// The game object it needs: { world, setTool, setMode, ... } supplied by main.js.

import { BEAM_MAX_LEN, removePart, spawnBall, spawnBalloon, spawnBeam, spawnCrateAtClick, spawnKeg, spawnRope, spawnWheel } from './materials.js';
import { refundBall, resetGame, startCartTest, trySpawnBall } from './world.js';
import { addJoint, bodyAtPoint, createBody, pinJoint, removeJoint } from './physics.js';

const GRID = 10;

function snap(v) {
  return Math.round(v / GRID) * GRID;
}

export function createInput(game) {
  const input = {
    tool: 'grab',
    mouse: { x: 0, y: 0, down: false },
    dragStart: null, // {x, y} for beam / rope drawing
    grabJoint: null,
    grabBody: null,
    mouseBody: null,
    preview: null,
  };

  function canvasPos(ev) {
    const rect = game.canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * game.canvas.width,
      y: ((ev.clientY - rect.top) / rect.height) * game.canvas.height,
    };
  }

  function ensureMouseBody() {
    if (!input.mouseBody) {
      input.mouseBody = createBody({
        kind: 'mouse',
        shape: { type: 'circle', r: 2 },
        x: input.mouse.x,
        y: input.mouse.y,
        static: true,
      });
      game.world.bodies.push(input.mouseBody);
    }
    input.mouseBody.x = input.mouse.x;
    input.mouseBody.y = input.mouse.y;
    return input.mouseBody;
  }

  function pushUndo(entry) {
    game.world.undoStack.push(entry);
    if (game.world.undoStack.length > 60) game.world.undoStack.shift();
  }

  function spawnWithUndo(kind, x, y, spawnFn) {
    const w = game.world;
    if (w.parts.length >= 220 && kind !== 'ball') {
      w.message = 'Part limit reached (220). Erase something first.';
      return null;
    }
    const part = spawnFn(w, x, y);
    if (!part) return null;
    pushUndo({ type: 'spawn', part, ballRefund: w.mode === 'knockdown' && kind === 'ball' });
    return part;
  }

  function undo() {
    const w = game.world;
    const entry = w.undoStack.pop();
    if (!entry) return;
    if (entry.type === 'spawn') {
      removePart(w, entry.part);
      if (entry.ballRefund) {
        refundBall(w);
        w.thrownBalls = w.thrownBalls.filter((b) => !entry.part.bodies.includes(b));
      }
      w.message = 'Undone.';
    }
  }

  function eraseAt(x, y) {
    const w = game.world;
    const body = bodyAtPoint(w, x, y);
    if (!body) return;
    if (body.kind === 'cart' || body.kind === 'ground' || body.kind === 'wall') return;
    const partId = body.data && body.data.partId;
    const part = w.parts.find((p) => p.id === partId);
    if (!part) return;
    const wasBall = w.mode === 'knockdown' && part.kind === 'ball';
    removePart(w, part);
    if (wasBall) {
      refundBall(w);
      w.thrownBalls = w.thrownBalls.filter((b) => !part.bodies.includes(b));
    }
    w.fx.push({ type: 'sound', name: 'erase' });
  }

  function onPointerDown(ev) {
    const p = canvasPos(ev);
    input.mouse.x = p.x;
    input.mouse.y = p.y;
    input.mouse.down = true;
    const w = game.world;
    if (w.status === 'won' || w.status === 'lost') {
      // Let the player keep playing with the scene after a result.
    }
    const tool = input.tool;
    if (tool === 'grab') {
      const body = bodyAtPoint(w, p.x, p.y);
      if (body) {
        const mouseBody = ensureMouseBody();
        const joint = pinJoint(mouseBody, body, p.x, p.y, p.x, p.y, {
          kind: 'grab',
          beta: 0.35,
          breakForce: Infinity,
          collide: true,
        });
        w.joints.push(joint);
        input.grabJoint = joint;
        input.grabBody = body;
        w.grabbedBody = body;
        body.sleeping = false;
        body.sleepTime = 0;
      }
    } else if (tool === 'wood' || tool === 'steel' || tool === 'rope') {
      input.dragStart = { x: snap(p.x), y: snap(p.y) };
    } else if (tool === 'eraser') {
      eraseAt(p.x, p.y);
    } else if (tool === 'wheel') spawnWithUndo('wheel', p.x, p.y, spawnWheel);
    else if (tool === 'ball') {
      const part = trySpawnBall(w, spawnBall, p.x, p.y);
      if (part) pushUndo({ type: 'spawn', part, ballRefund: w.mode === 'knockdown' });
    } else if (tool === 'crate') spawnWithUndo('crate', p.x, p.y, spawnCrateAtClick);
    else if (tool === 'balloon') spawnWithUndo('balloon', p.x, p.y, spawnBalloon);
    else if (tool === 'keg') spawnWithUndo('keg', p.x, p.y, spawnKeg);
    game.onInput();
  }

  function onPointerMove(ev) {
    const p = canvasPos(ev);
    input.mouse.x = p.x;
    input.mouse.y = p.y;
    if (input.grabJoint) ensureMouseBody();
    if (input.dragStart) {
      const tool = input.tool;
      const x2 = snap(p.x);
      const y2 = snap(p.y);
      if (tool === 'wood' || tool === 'steel') {
        const len = Math.hypot(x2 - input.dragStart.x, y2 - input.dragStart.y);
        if (len > BEAM_MAX_LEN) {
          const a = Math.atan2(y2 - input.dragStart.y, x2 - input.dragStart.x);
          input.preview = {
            type: 'beam',
            x1: input.dragStart.x,
            y1: input.dragStart.y,
            x2: input.dragStart.x + Math.cos(a) * BEAM_MAX_LEN,
            y2: input.dragStart.y + Math.sin(a) * BEAM_MAX_LEN,
          };
        } else {
          input.preview = { type: 'beam', x1: input.dragStart.x, y1: input.dragStart.y, x2, y2 };
        }
      } else if (tool === 'rope') {
        input.preview = { type: 'rope', x1: input.dragStart.x, y1: input.dragStart.y, x2, y2 };
      }
    }
  }

  function onPointerUp(ev) {
    const p = canvasPos(ev);
    input.mouse.down = false;
    const w = game.world;
    if (input.grabJoint) {
      removeJoint(w, input.grabJoint);
      input.grabJoint = null;
      input.grabBody = null;
      w.grabbedBody = null;
    }
    if (input.dragStart) {
      const tool = input.tool;
      const x2 = snap(p.x);
      const y2 = snap(p.y);
      if (tool === 'wood' || tool === 'steel') {
        const part = spawnBeam(w, tool, input.dragStart.x, input.dragStart.y, x2, y2);
        if (part) pushUndo({ type: 'spawn', part });
      } else if (tool === 'rope') {
        const part = spawnRope(w, input.dragStart.x, input.dragStart.y, x2, y2);
        if (part) pushUndo({ type: 'spawn', part });
      }
      input.dragStart = null;
      input.preview = null;
    }
    game.onInput();
  }

  function onKey(ev) {
    const w = game.world;
    if (ev.key === ' ' && !ev.repeat) {
      ev.preventDefault();
      game.togglePause();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      undo();
      return;
    }
    if (ev.key === 'r' || ev.key === 'R') {
      resetGame(w, w.mode);
      game.onModeChange();
      return;
    }
    if (ev.key === 'g' || ev.key === 'G') {
      w.message = game.cycleGravity();
      return;
    }
    if (ev.key === 't' || ev.key === 'T') {
      if (w.mode === 'bridge') startCartTest(w);
      return;
    }
    const toolByKey = {
      1: 'grab', 2: 'wood', 3: 'steel', 4: 'rope', 5: 'wheel',
      6: 'ball', 7: 'crate', 8: 'balloon', 9: 'keg', 0: 'eraser',
    };
    const tool = toolByKey[ev.key];
    if (tool) game.setTool(tool);
  }

  game.canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('keydown', onKey);

  input.undo = undo;
  input.eraseAt = eraseAt;
  return input;
}
