// GravityWorks — canvas rendering: scenery, textured materials, particles,
// challenge overlays. One job: draw the world. Pure drawing + a particle
// list that lives on the world; the main loop (or the shot runner) steps it.

import { MODES, PALETTE, WORLD } from './config.js';
import { makeRng, range } from './random.js';
import { worldPoint } from './physics.js';

const CONFETTI_COLORS = ['#e74c3c', '#f1c40f', '#2ecc71', '#3498db', '#9b59b6', '#ff8c42'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- particles

export function stepParticles(w, dt) {
  if (!w.particles) w.particles = [];
  for (const p of w.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'confetti') {
      p.vy += 320 * dt;
      p.vx += Math.sin((p.life * 9 + p.seed) * 3) * 40 * dt;
      p.angle += p.av * dt;
    } else if (p.kind === 'dust') {
      p.vy -= 30 * dt;
      p.vx *= 1 - 2 * dt;
    } else {
      p.vy += 500 * dt;
    }
  }
  w.particles = w.particles.filter((p) => p.life > 0 && p.y < WORLD.height + 40);
}

export function spawnParticles(w, events) {
  if (!w.particles) w.particles = [];
  const rng = w.rng;
  for (const ev of events) {
    if (ev.type === 'impact' && ev.strength > 150) {
      const n = Math.min(8, 2 + Math.floor(ev.strength / 120));
      for (let i = 0; i < n; i++) {
        w.particles.push({
          kind: 'dust',
          x: ev.x + range(rng, -8, 8),
          y: ev.y + range(rng, -4, 4),
          vx: range(rng, -40, 40),
          vy: range(rng, -70, -10),
          life: range(rng, 0.4, 0.9),
          size: range(rng, 3, 7),
          color: '#cbb28a',
          angle: 0,
          av: 0,
          seed: rng(),
        });
      }
    } else if (ev.type === 'boom') {
      for (let i = 0; i < 26; i++) {
        const a = rng() * Math.PI * 2;
        const sp = range(rng, 120, 520);
        w.particles.push({
          kind: 'spark',
          x: ev.x,
          y: ev.y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: range(rng, 0.3, 0.8),
          size: range(rng, 2, 5),
          color: i % 3 === 0 ? '#ffd94d' : '#ff7a2f',
          angle: 0,
          av: 0,
          seed: rng(),
        });
      }
      for (let i = 0; i < 12; i++) {
        w.particles.push({
          kind: 'dust',
          x: ev.x + range(rng, -30, 30),
          y: ev.y + range(rng, -20, 20),
          vx: range(rng, -60, 60),
          vy: range(rng, -90, -20),
          life: range(rng, 0.6, 1.4),
          size: range(rng, 5, 11),
          color: '#8a7a66',
          angle: 0,
          av: 0,
          seed: rng(),
        });
      }
    } else if (ev.type === 'confetti') {
      for (let i = 0; i < 90; i++) {
        w.particles.push({
          kind: 'confetti',
          x: range(rng, 60, WORLD.width - 60),
          y: range(rng, -40, 120),
          vx: range(rng, -30, 30),
          vy: range(rng, 40, 140),
          life: range(rng, 2.2, 3.5),
          size: range(rng, 5, 9),
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          angle: rng() * Math.PI,
          av: range(rng, -6, 6),
          seed: rng(),
        });
      }
    } else if (ev.type === 'snap' || ev.type === 'weld') {
      for (let i = 0; i < 4; i++) {
        w.particles.push({
          kind: 'spark',
          x: ev.x,
          y: ev.y,
          vx: range(rng, -90, 90),
          vy: range(rng, -120, 20),
          life: 0.3,
          size: 2,
          color: '#ffe27a',
          angle: 0,
          av: 0,
          seed: rng(),
        });
      }
    }
  }
}

// ------------------------------------------------------------------- scenery

function drawSky(ctx, w) {
  const g = ctx.createLinearGradient(0, 0, 0, WORLD.height);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(0.55, PALETTE.skyMid);
  g.addColorStop(1, PALETTE.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  // Sun.
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath();
  ctx.arc(1090, 96, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.35)';
  ctx.beginPath();
  ctx.arc(1090, 96, 58, 0, Math.PI * 2);
  ctx.fill();
  // Clouds (fixed seed: same sky every run).
  if (!w.clouds) {
    const crng = makeRng(1234);
    w.clouds = [];
    for (let i = 0; i < 6; i++) {
      w.clouds.push({ x: 60 + crng() * 1100, y: 40 + crng() * 130, s: 0.7 + crng() * 0.7 });
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const c of w.clouds) {
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, 52 * c.s, 18 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x + 34 * c.s, c.y + 6 * c.s, 36 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
    ctx.ellipse(c.x - 36 * c.s, c.y + 7 * c.s, 30 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Hills.
  ctx.fillStyle = PALETTE.hillFar;
  ctx.beginPath();
  ctx.moveTo(0, 660);
  ctx.quadraticCurveTo(320, 540, 640, 640);
  ctx.quadraticCurveTo(960, 720, 1280, 600);
  ctx.lineTo(1280, 660);
  ctx.lineTo(0, 660);
  ctx.fill();
  ctx.fillStyle = PALETTE.hillNear;
  ctx.beginPath();
  ctx.moveTo(0, 660);
  ctx.quadraticCurveTo(260, 600, 560, 655);
  ctx.quadraticCurveTo(900, 700, 1280, 630);
  ctx.lineTo(1280, 660);
  ctx.lineTo(0, 660);
  ctx.fill();
}

function drawGround(ctx, w) {
  ctx.fillStyle = PALETTE.dirt;
  if (w.mode === 'bridge') {
    // Two cliffs with a canyon between them.
    ctx.fillRect(0, WORLD.groundTop, MODES.bridge.gapLeft, WORLD.height - WORLD.groundTop);
    ctx.fillRect(
      MODES.bridge.gapRight,
      WORLD.groundTop,
      WORLD.width - MODES.bridge.gapRight,
      WORLD.height - WORLD.groundTop,
    );
    // Cliff faces.
    ctx.fillStyle = PALETTE.cliff;
    ctx.fillRect(MODES.bridge.gapLeft - 14, WORLD.groundTop, 14, 60);
    ctx.fillRect(MODES.bridge.gapRight, WORLD.groundTop, 14, 60);
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, WORLD.groundTop - 6, MODES.bridge.gapLeft, 10);
    ctx.fillRect(MODES.bridge.gapRight, WORLD.groundTop - 6, WORLD.width - MODES.bridge.gapRight, 10);
    // Canyon label, below the beams.
    ctx.fillStyle = 'rgba(60,30,10,0.75)';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CANYON — mind the gap', 640, 706);
  } else {
    ctx.fillRect(0, WORLD.groundTop, WORLD.width, WORLD.height - WORLD.groundTop);
    ctx.fillStyle = PALETTE.dirtDark;
    ctx.fillRect(0, WORLD.groundTop + 34, WORLD.width, 6);
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, WORLD.groundTop - 6, WORLD.width, 10);
  }
}

function drawOverlays(ctx, w) {
  if (w.mode === 'tower') {
    ctx.save();
    ctx.strokeStyle = PALETTE.flagRed;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(120, MODES.tower.flagY);
    ctx.lineTo(WORLD.width - 120, MODES.tower.flagY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = PALETTE.flagRed;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('FLAG LINE — hold your tower above this line', 130, MODES.tower.flagY - 10);
    ctx.restore();
  }
  if (w.mode === 'bridge') {
    // Checkered FINISH flag on the right cliff.
    const fx = 872;
    const fy = WORLD.groundTop - 64;
    ctx.fillStyle = '#22303c';
    ctx.fillRect(fx, fy, 4, 64);
    const sq = 9;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 5; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#fff' : '#22303c';
        ctx.fillRect(fx + 4 + c * sq, fy + r * sq, sq, sq);
      }
    }
    ctx.fillStyle = '#22303c';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('FINISH', fx + 55, fy + 22);
  }
  if (w.mode === 'knockdown') {
    ctx.fillStyle = '#22303c';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TARGET — topple the tower!', 932, 420);
  }
  // Win / lose banner.
  if (w.status === 'won' || w.status === 'lost') {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = w.status === 'won' ? 'rgba(34,120,60,0.92)' : 'rgba(120,40,30,0.92)';
    roundRect(ctx, 390, 86, 500, 92, 14);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(w.status === 'won' ? '★ YOU DID IT! ★' : 'Not quite…', 640, 126);
    ctx.font = '17px system-ui, sans-serif';
    const msg = w.message.length > 64 ? w.message.slice(0, 64) + '…' : w.message;
    ctx.fillText(msg, 640, 156);
    ctx.restore();
  }
}

// -------------------------------------------------------------------- bodies

function drawBody(ctx, b, w) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (b.shape.type === 'circle') {
    const r = b.shape.r;
    if (b.kind === 'wheel') {
      ctx.fillStyle = PALETTE.wheel;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#22262e';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = '#c8ccd4';
      ctx.lineWidth = 3;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
        ctx.stroke();
      }
      ctx.fillStyle = '#dfe3e8';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (b.kind === 'balloon') {
      ctx.fillStyle = PALETTE.balloon;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.92, r * 1.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.42, r * 0.22, r * 0.34, -0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c94a72';
      ctx.beginPath();
      ctx.moveTo(-6, r * 0.95);
      ctx.lineTo(6, r * 0.95);
      ctx.lineTo(0, r * 0.95 + 8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8a8a8a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, r + 8);
      ctx.quadraticCurveTo(8, r + 26, 0, r + 44);
      ctx.stroke();
    } else if (b.kind === 'keg') {
      ctx.fillStyle = PALETTE.keg;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2c1d12';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = '#d9a441';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, r - 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#e8e8e8';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BOOM', 0, 5);
    } else {
      // Ball (bouncy).
      ctx.fillStyle = PALETTE.ball;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#b93226';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, -0.6, 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, Math.PI - 0.6, Math.PI + 0.6);
      ctx.stroke();
    }
  } else {
    const hw = b.shape.w / 2;
    const hh = b.shape.h / 2;
    if (b.kind === 'wood') {
      ctx.fillStyle = PALETTE.wood;
      roundRect(ctx, -hw, -hh, b.shape.w, b.shape.h, 4);
      ctx.fill();
      ctx.strokeStyle = PALETTE.woodDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-hw + 6, 0);
      ctx.lineTo(hw - 6, 0);
      ctx.stroke();
      ctx.fillStyle = '#5d3f1c';
      for (const ex of [-hw + 8, hw - 8]) {
        ctx.beginPath();
        ctx.arc(ex, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b.kind === 'steel') {
      ctx.fillStyle = PALETTE.steel;
      roundRect(ctx, -hw, -hh, b.shape.w, b.shape.h, 3);
      ctx.fill();
      ctx.strokeStyle = PALETTE.steelDark;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#3c4656';
      for (const ex of [-hw + 10, 0, hw - 10]) {
        ctx.beginPath();
        ctx.arc(ex, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b.kind === 'crate') {
      ctx.fillStyle = PALETTE.crate;
      ctx.fillRect(-hw, -hh, b.shape.w, b.shape.h);
      ctx.strokeStyle = PALETTE.crateDark;
      ctx.lineWidth = 3;
      ctx.strokeRect(-hw, -hh, b.shape.w, b.shape.h);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw, hh);
      ctx.moveTo(hw, -hh);
      ctx.lineTo(-hw, hh);
      ctx.stroke();
      ctx.fillStyle = PALETTE.crateDark;
      ctx.fillRect(-hw, -3, b.shape.w, 6);
      ctx.fillRect(-3, -hh, 6, b.shape.h);
    } else if (b.kind === 'cart') {
      ctx.fillStyle = '#2f6fb2';
      roundRect(ctx, -hw, -hh, b.shape.w, b.shape.h, 6);
      ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.fillRect(-hw + 8, -hh + 5, 34, 8);
      ctx.fillStyle = '#22303c';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CART', 0, 5);
    } else {
      ctx.fillStyle = '#888';
      ctx.fillRect(-hw, -hh, b.shape.w, b.shape.h);
    }
  }
  ctx.restore();
  // Sleeping "z" (not on balloons: they hover, they do not sleep).
  if (b.sleeping && !b.isStatic && b.kind !== 'anchor' && b.kind !== 'balloon') {
    ctx.save();
    ctx.fillStyle = 'rgba(60,80,100,0.8)';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('z', b.x + 14, b.y - 14);
    ctx.restore();
  }
}

function drawRopes(ctx, w) {
  for (const part of w.parts) {
    if (part.kind !== 'rope') continue;
    const j = part.joints[0];
    if (!j) continue;
    const pa = worldPoint(j.a, j.la.x, j.la.y);
    const pb = worldPoint(j.b, j.lb.x, j.lb.y);
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy);
    const sag = Math.max(0, j.maxLen - dist) * 0.6 + 6;
    const mx = (pa.x + pb.x) / 2;
    const my = (pa.y + pb.y) / 2 + sag;
    ctx.strokeStyle = PALETTE.rope;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.quadraticCurveTo(mx, my, pb.x, pb.y);
    ctx.stroke();
  }
}

function drawParticles(ctx, w) {
  if (!w.particles) return;
  for (const p of w.particles) {
    const alpha = Math.max(0, Math.min(1, p.life * 2));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    if (p.kind === 'confetti') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    } else if (p.kind === 'spark') {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

export function drawScene(ctx, w, opts = {}) {
  drawSky(ctx, w);
  drawGround(ctx, w);
  drawOverlays(ctx, w);
  drawRopes(ctx, w);
  for (const b of w.bodies) {
    if (b.kind === 'ground' || b.kind === 'wall' || b.kind === 'anchor') continue;
    drawBody(ctx, b, w);
  }
  // Grab preview: the beam / rope being drawn right now.
  if (opts.preview) drawPreview(ctx, opts.preview);
  drawParticles(ctx, w);
}

function drawPreview(ctx, preview) {
  ctx.save();
  ctx.strokeStyle = 'rgba(34,48,60,0.7)';
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 3;
  if (preview.type === 'beam') {
    ctx.beginPath();
    ctx.moveTo(preview.x1, preview.y1);
    ctx.lineTo(preview.x2, preview.y2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#22303c';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const len = Math.round(Math.hypot(preview.x2 - preview.x1, preview.y2 - preview.y1));
    ctx.fillText(`${len} px`, preview.x2 + 8, preview.y2 - 8);
  } else if (preview.type === 'rope') {
    ctx.beginPath();
    ctx.moveTo(preview.x1, preview.y1);
    ctx.lineTo(preview.x2, preview.y2);
    ctx.stroke();
  }
  ctx.restore();
}
