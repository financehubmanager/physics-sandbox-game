// render.js — one clear job: paint the world on the canvas.
// Materials get texture and weight; forces show as dust, sparks and ropes.
import { WORLD, PALETTE } from './config.js';

export function makeScenery(rng) {
  const clouds = [];
  for (let i = 0; i < 7; i++) {
    clouds.push({ x: rng() * WORLD.width, y: 40 + rng() * 130, s: 0.7 + rng() * 0.9, speed: 4 + rng() * 6 });
  }
  const hills = [];
  for (let i = 0; i < 5; i++) {
    hills.push({ x: i * 320 - 80, r: 180 + rng() * 120 });
  }
  return { clouds, hills };
}

function drawCloud(ctx, c) {
  ctx.fillStyle = PALETTE.cloud;
  ctx.beginPath();
  ctx.arc(c.x, c.y, 26 * c.s, 0, Math.PI * 2);
  ctx.arc(c.x + 26 * c.s, c.y - 8 * c.s, 20 * c.s, 0, Math.PI * 2);
  ctx.arc(c.x + 52 * c.s, c.y, 24 * c.s, 0, Math.PI * 2);
  ctx.fill();
}

function drawBody(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  if (b.kind === 'circle') {
    drawCircleBody(ctx, b);
  } else {
    drawBoxBody(ctx, b);
  }
  ctx.restore();
  if (b.sleep) {
    const size = b.kind === 'circle' ? b.r * 2 : Math.min(b.w, b.h);
    if (size >= 30) {
      ctx.fillStyle = 'rgba(34,48,60,0.55)';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('z', b.x, b.y - (b.kind === 'circle' ? b.r : b.h / 2) - 8);
    }
  }
}

function drawCircleBody(ctx, b) {
  const r = b.r;
  if (b.material === 'wheel') {
    ctx.fillStyle = PALETTE.wheel;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#22262e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r - 2, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = PALETTE.wheelHub; ctx.lineWidth = 4;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4)); ctx.stroke();
    }
    ctx.fillStyle = PALETTE.wheelHub;
    ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
  } else if (b.material === 'ball') {
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.ballStripe;
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 0.15, Math.PI * 0.45); ctx.lineTo(0, 0); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 1.15, Math.PI * 1.45); ctx.lineTo(0, 0); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r - 1, 0, Math.PI * 2); ctx.stroke();
  } else if (b.material === 'balloon') {
    ctx.fillStyle = PALETTE.balloon;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.85, r, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.35, r * 0.22, r * 0.35, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#8a4a5a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, r); ctx.quadraticCurveTo(6, r + 14, 0, r + 26); ctx.stroke();
  } else if (b.material === 'bomb') {
    ctx.fillStyle = PALETTE.bomb;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.bombDark;
    ctx.beginPath(); ctx.arc(0, 0, r, Math.PI * 0.9, Math.PI * 1.6); ctx.lineTo(0, 0); ctx.fill();
    ctx.strokeStyle = '#3a0d0d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r - 1, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffd94d';
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, 1);
  } else {
    ctx.fillStyle = '#9aa5b1';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBoxBody(ctx, b) {
  const w = b.w, h = b.h;
  if (b.material === 'ground') {
    // Ground and cliffs: dirt with a grassy top edge.
    ctx.fillStyle = PALETTE.groundDirt;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = PALETTE.groundTop;
    ctx.fillRect(-w / 2, -h / 2, w, 14);
    ctx.fillStyle = '#5da53c';
    ctx.fillRect(-w / 2, -h / 2 + 14, w, 4);
    // Dirt speckles only on tall ground, not on thin platforms.
    if (h > 60) {
      ctx.fillStyle = PALETTE.groundDirtDark;
      for (let x = -w / 2 + 12; x < w / 2; x += 46) {
        ctx.beginPath(); ctx.arc(x, h / 2 - 18, 5, 0, Math.PI * 2); ctx.fill();
      }
    }
    return;
  }
  if (b.material === 'wood') {
    ctx.fillStyle = PALETTE.wood;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = PALETTE.woodLight;
    ctx.fillRect(-w / 2, -h / 2, w, 3);
    ctx.strokeStyle = PALETTE.woodDark; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, 0); ctx.lineTo(w / 2 - 6, 0);
    ctx.moveTo(-w / 2 + 6, -h / 4); ctx.lineTo(w / 2 - 6, -h / 4);
    ctx.moveTo(-w / 2 + 6, h / 4); ctx.lineTo(w / 2 - 6, h / 4);
    ctx.stroke();
    // Nails at both ends.
    ctx.fillStyle = '#5c3a10';
    ctx.beginPath(); ctx.arc(-w / 2 + 8, 0, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(w / 2 - 8, 0, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = PALETTE.woodDark; ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    return;
  }
  if (b.material === 'steel') {
    ctx.fillStyle = PALETTE.steel;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = PALETTE.steelLight;
    ctx.fillRect(-w / 2, -h / 2, w, 3);
    ctx.fillStyle = PALETTE.steelDark;
    for (let x = -w / 2 + 12; x < w / 2; x += 28) {
      ctx.beginPath(); ctx.arc(x, 0, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = PALETTE.steelDark; ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    return;
  }
  if (b.material === 'crate') {
    ctx.fillStyle = PALETTE.crate;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = PALETTE.crateDark; ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, h / 2);
    ctx.moveTo(w / 2, -h / 2); ctx.lineTo(-w / 2, h / 2);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.crateDark; ctx.lineWidth = 2;
    ctx.strokeRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2);
    return;
  }
  ctx.fillStyle = '#9aa5b1';
  ctx.fillRect(-w / 2, -h / 2, w, h);
}

export function renderWorld(ctx, world, scenery, opts = {}) {
  const { width, height } = WORLD;
  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, PALETTE.skyTop);
  sky.addColorStop(1, PALETTE.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  // Sun.
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath(); ctx.arc(1120, 90, 42, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,217,77,0.35)';
  ctx.beginPath(); ctx.arc(1120, 90, 58, 0, Math.PI * 2); ctx.fill();
  // Hills.
  ctx.fillStyle = PALETTE.hillFar;
  for (const hill of scenery.hills) {
    ctx.beginPath(); ctx.arc(hill.x, WORLD.groundY + 40, hill.r, Math.PI, 0); ctx.fill();
  }
  for (const cloud of scenery.clouds) drawCloud(ctx, cloud);
  // Cliffs for the bridge canyon are drawn by the ground bodies themselves.

  // Joints first (ropes under bodies).
  for (const j of world.joints) {
    if (j.broken) continue;
    const a = j.a, b = j.b;
    const pa = worldAnchor(a, j.ax, j.ay);
    const pb = worldAnchor(b, j.bx, j.by);
    if (j.type === 'rope') {
      ctx.strokeStyle = PALETTE.rope;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      const sag = Math.max(8, Math.hypot(pb.x - pa.x, pb.y - pa.y) * 0.12);
      ctx.quadraticCurveTo((pa.x + pb.x) / 2, (pa.y + pb.y) / 2 + sag, pb.x, pb.y);
      ctx.stroke();
    } else {
      // Pin weld: a small bolt dot at each anchor.
      ctx.fillStyle = '#3a2c14';
      ctx.beginPath(); ctx.arc(pa.x, pa.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(pb.x, pb.y, 4, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Bodies: static ground first, then the rest.
  for (const b of world.bodies) if (b.isStatic) drawBody(ctx, b);
  for (const b of world.bodies) if (!b.isStatic) drawBody(ctx, b);

  // Particles.
  for (const p of world.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'dust') {
      ctx.fillStyle = `rgba(190,170,140,${0.55 * alpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - alpha * 0.6), 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255,${140 + Math.floor(80 * alpha)},40,${alpha})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * alpha + 1, 0, Math.PI * 2); ctx.fill();
    } else if (p.kind === 'confetti') {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = alpha;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.6);
      ctx.globalAlpha = 1;
    }
  }

  // Ghost preview while placing a beam or rope.
  if (opts.ghost) {
    const g = opts.ghost;
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = g.color || '#ffffff';
    ctx.lineWidth = g.thickness || 14;
    ctx.lineCap = 'round';
    ctx.setLineDash([10, 8]);
    ctx.beginPath(); ctx.moveTo(g.x0, g.y0); ctx.lineTo(g.x1, g.y1); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(g.x0, g.y0, 5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(g.x1, g.y1, 5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Grabbed body highlight.
  if (opts.grabbed) {
    const b = opts.grabbed;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(b.x, b.y, (b.kind === 'circle' ? b.r : Math.hypot(b.w, b.h) / 2) + 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Challenge overlays.
  if (opts.challenge) {
    const ch = opts.challenge;
    if (ch.mode === 'bridge') {
      drawFlag(ctx, 940, WORLD.groundY, '#2fae4e', 'FINISH');
      // Canyon warning chevrons.
      ctx.fillStyle = 'rgba(200,60,40,0.85)';
      ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('CANYON — mind the gap', 640, WORLD.groundY + 54);
    } else if (ch.mode === 'tower') {
      ctx.strokeStyle = '#e84a5f';
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.beginPath(); ctx.moveTo(80, ch.flagY); ctx.lineTo(WORLD.width - 80, ch.flagY); ctx.stroke();
      ctx.setLineDash([]);
      drawFlag(ctx, 200, ch.flagY, '#e84a5f', 'FLAG LINE');
    } else if (ch.mode === 'knockdown') {
      drawFlag(ctx, 900, 560, '#2fae4e', 'TARGET');
    }
  }
}

function worldAnchor(b, lx, ly) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return { x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c };
}

function drawFlag(ctx, x, y, color, label) {
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 52); ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - 52); ctx.lineTo(x + 34, y - 42); ctx.lineTo(x, y - 32);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#22303c';
  ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x + 40, y - 36);
}
