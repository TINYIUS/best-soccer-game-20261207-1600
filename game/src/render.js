// Everything on screen: the stadium, the pitch, the players, the ball, the
// crowd, the scoreboard and the title / pause / full-time screens. It reads
// the world state and paints it; it never changes the match.
import { BALL, DIFFICULTY, GOAL, PALETTE, PITCH, PLAYER, TEAMS, VIEW } from './config.js';
import { BALL_FREE } from './physics.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const CROWD_COLOURS = ['#e8e4d8', '#d96a4f', '#5f8fd0', '#e8c85a', '#7fb069', '#c96a9f', '#8a7fd0', '#e8e4d8'];
const BOARDS = ['FOX COLA', 'HERON AIR', 'MAKEFUN CUP', 'VALLEY SPORTS', 'PIXEL BOOTS', 'SUNNY SEEDS'];

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;
  let lastMessage = '';
  let messageUntil = 0;

  // The crowd is fixed for the session: same faces in the same seats every match.
  let seed = 20261207;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const crowd = [];
  function addCrowd(x0, y0, x1, y1, stepX, stepY) {
    for (let y = y0; y < y1; y += stepY) {
      for (let x = x0; x < x1; x += stepX) {
        crowd.push({
          x: x + rnd() * 6 - 3,
          y: y + rnd() * 4 - 2,
          r: 3.4 + rnd() * 1.6,
          colour: CROWD_COLOURS[Math.floor(rnd() * CROWD_COLOURS.length)],
          phase: rnd() * Math.PI * 2,
        });
      }
    }
  }
  addCrowd(14, 14, 1266, 100, 15, 13);
  addCrowd(14, 622, 1266, 706, 15, 13);
  addCrowd(12, 118, 82, 600, 13, 14);
  addCrowd(1198, 118, 1268, 600, 13, 14);
  // Flags planted in the stands, waving with the crowd.
  const flags = [];
  for (let i = 0; i < 16; i += 1) {
    flags.push({
      x: 60 + rnd() * 1160,
      y: rnd() < 0.5 ? 30 + rnd() * 56 : 636 + rnd() * 56,
      colour: rnd() < 0.5 ? TEAMS[0].kit : TEAMS[1].kit,
      phase: rnd() * Math.PI * 2,
    });
  }
  // The ball's motion trail, newest last; drawn under the ball.
  const trail = [];
  let ballRoll = 0;

  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.height);
    g.addColorStop(0, PALETTE.skyTop);
    g.addColorStop(1, PALETTE.skyBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  function drawFloodlights(now) {
    const heads = [
      { x: 150, y: 10 },
      { x: 500, y: 10 },
      { x: 780, y: 10 },
      { x: 1130, y: 10 },
    ];
    for (const h of heads) {
      // Light cone down toward the pitch.
      const cone = ctx.createLinearGradient(h.x, h.y, h.x, PITCH.y + PITCH.height / 2);
      cone.addColorStop(0, 'rgba(255, 244, 200, 0.16)');
      cone.addColorStop(1, 'rgba(255, 244, 200, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(h.x - 8, h.y + 6);
      ctx.lineTo(h.x + 8, h.y + 6);
      ctx.lineTo(h.x + 130, PITCH.y + PITCH.height / 2);
      ctx.lineTo(h.x - 130, PITCH.y + PITCH.height / 2);
      ctx.closePath();
      ctx.fill();
      // Glow around the head.
      const glow = ctx.createRadialGradient(h.x, h.y + 4, 2, h.x, h.y + 4, 26);
      glow.addColorStop(0, PALETTE.floodCore);
      glow.addColorStop(1, 'rgba(255, 250, 220, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(h.x, h.y + 4, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f8f4dc';
      ctx.beginPath();
      ctx.arc(h.x, h.y + 4, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    void now;
  }

  function drawVignette() {
    const g = ctx.createRadialGradient(
      VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.42,
      VIEW.width / 2, VIEW.height / 2, VIEW.height * 0.95,
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    offsetX = (canvas.width - VIEW.width * scale) / 2;
    offsetY = (canvas.height - VIEW.height * scale) / 2;
  }

  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    return { x: (px - offsetX) / scale, y: (py - offsetY) / scale };
  }

  function drawStands(now, excitement) {
    drawSky();
    ctx.fillStyle = PALETTE.stand;
    ctx.fillRect(6, 6, VIEW.width - 12, 104);
    ctx.fillRect(6, 612, VIEW.width - 12, 102);
    ctx.fillRect(6, 112, 82, 496);
    ctx.fillRect(1192, 112, 82, 496);
    for (const fan of crowd) {
      const bounce = Math.sin(now / 160 + fan.phase) * excitement * 5;
      ctx.fillStyle = fan.colour;
      ctx.beginPath();
      ctx.arc(fan.x, fan.y + bounce, fan.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Waving flags in the stands.
    for (const f of flags) {
      const wave = Math.sin(now / 240 + f.phase) * 3;
      ctx.fillStyle = f.colour;
      ctx.fillRect(f.x, f.y, 2, 14);
      ctx.beginPath();
      ctx.moveTo(f.x + 2, f.y);
      ctx.lineTo(f.x + 14, f.y + 2 + wave);
      ctx.lineTo(f.x + 2, f.y + 8);
      ctx.closePath();
      ctx.fill();
    }
    // Banners for the two clubs on the top stand.
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = TEAMS[0].kit;
    ctx.fillRect(60, 84, 180, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('EMBER FOXES', 150, 92);
    ctx.fillStyle = TEAMS[1].kit;
    ctx.fillRect(1040, 84, 180, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('AZURE HERONS', 1130, 92);
    // Advertising hoardings around the pitch.
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 6; i += 1) {
      const x = PITCH.x + 40 + i * 180;
      ctx.fillStyle = i % 2 === 0 ? PALETTE.boardA : PALETTE.boardB;
      ctx.fillRect(x, PITCH.y - 16, 168, 14);
      ctx.fillStyle = i % 2 === 0 ? '#22301f' : '#e8ecdf';
      ctx.fillText(BOARDS[i % BOARDS.length], x + 84, PITCH.y - 8);
    }
  }

  function drawPitch() {
    // Mow stripes.
    const stripes = 10;
    for (let i = 0; i < stripes; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? PALETTE.pitchA : PALETTE.pitchB;
      ctx.fillRect(PITCH.x + (i * PITCH.width) / stripes, PITCH.y, PITCH.width / stripes, PITCH.height);
    }
    ctx.strokeStyle = PALETTE.line;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    // Halfway line and centre circle.
    ctx.beginPath();
    ctx.moveTo(PITCH.x + PITCH.width / 2, PITCH.y);
    ctx.lineTo(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.line;
    ctx.beginPath();
    ctx.arc(PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, six-yard boxes and arcs, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(Math.min(x0, x0 + dir * 150), PITCH.y + 92, 150, PITCH.height - 184);
      ctx.strokeRect(Math.min(x0, x0 + dir * 62), PITCH.y + 168, 62, PITCH.height - 336);
      ctx.beginPath();
      ctx.arc(x0 + dir * 104, PITCH.y + PITCH.height / 2, 55, side === 0 ? -1.05 : Math.PI - 1.05, side === 0 ? 1.05 : Math.PI + 1.05);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x0 + dir * 104, PITCH.y + PITCH.height / 2, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    // Corner arcs: only the quarter inside the pitch.
    const corners = [
      [PITCH.x, PITCH.y, 0],
      [PITCH.x + PITCH.width, PITCH.y, Math.PI / 2],
      [PITCH.x, PITCH.y + PITCH.height, -Math.PI / 2],
      [PITCH.x + PITCH.width, PITCH.y + PITCH.height, Math.PI],
    ];
    for (const [cx, cy, start] of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 12, start, start + Math.PI / 2);
      ctx.stroke();
    }
    // Corner flags, pointing infield.
    ctx.strokeStyle = PALETTE.gold;
    ctx.fillStyle = PALETTE.gold;
    ctx.lineWidth = 2;
    for (const [cx, cy] of corners) {
      const dir = cx < PITCH.x + PITCH.width / 2 ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx, cy - 16);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 16);
      ctx.lineTo(cx + dir * 11, cy - 12);
      ctx.lineTo(cx, cy - 8);
      ctx.closePath();
      ctx.fill();
    }
    // Centre-circle cup logo.
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MAKEFUN CUP', PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2 - 24);
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText('FOXES  ·  HERONS', PITCH.x + PITCH.width / 2, PITCH.y + PITCH.height / 2 + 26);
  }

  function drawGoal(side) {
    const cy = PITCH.y + PITCH.height / 2;
    const half = GOAL.mouth / 2;
    const xOuter = side === 0 ? PITCH.x - GOAL.depth : PITCH.x + PITCH.width;
    const xInner = side === 0 ? PITCH.x : PITCH.x + PITCH.width;
    // Net.
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(Math.min(xOuter, xInner), cy - half, GOAL.depth, GOAL.mouth);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i += 1) {
      const gx = xOuter + ((xInner - xOuter) * i) / 5;
      ctx.beginPath();
      ctx.moveTo(gx, cy - half);
      ctx.lineTo(gx, cy + half);
      ctx.stroke();
    }
    for (let i = 1; i < 6; i += 1) {
      const gy = cy - half + (GOAL.mouth * i) / 6;
      ctx.beginPath();
      ctx.moveTo(xOuter, gy);
      ctx.lineTo(xInner, gy);
      ctx.stroke();
    }
    // Posts and crossbar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = GOAL.post;
    ctx.beginPath();
    ctx.moveTo(xInner, cy - half);
    ctx.lineTo(xOuter, cy - half);
    ctx.lineTo(xOuter, cy + half);
    ctx.lineTo(xInner, cy + half);
    ctx.stroke();
  }

  function drawPlayer(p, now, ballOwner) {
    const team = TEAMS[p.team];
    // Run bob: players hop a touch while they move.
    const speed = Math.hypot(p.vx, p.vy);
    const bob = speed > 30 ? Math.abs(Math.sin(now / 110 + p.x * 0.05)) * Math.min(2.5, speed / 120) : 0;
    const px = p.x;
    const py = p.y - bob;
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(p.x + 3, p.y + PLAYER.radius * 0.8, PLAYER.radius * 0.95, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Ball carrier (either team): a thin white ring so the eye follows the ball.
    if (ballOwner === p && !p.controlled) {
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, PLAYER.radius + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Controlled player: a gold ring and a stamina arc.
    if (p.controlled) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(px, py, PLAYER.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = p.stamina < PLAYER.tiredBelow ? '#ff5a3c' : '#7ee787';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, PLAYER.radius + 11, -Math.PI / 2, -Math.PI / 2 + (p.stamina / 100) * Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.name, px, py - PLAYER.radius - 20);
    }
    // Socks: two short ticks under the kit.
    ctx.strokeStyle = team.socks;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px - 6, py + PLAYER.radius - 1);
    ctx.lineTo(px - 6, py + PLAYER.radius + 6);
    ctx.moveTo(px + 6, py + PLAYER.radius - 1);
    ctx.lineTo(px + 6, py + PLAYER.radius + 6);
    ctx.stroke();
    // Kit: a circle with a trim ring, a collar arc, a number and a facing tick.
    ctx.fillStyle = team.kit;
    ctx.beginPath();
    ctx.arc(px, py, PLAYER.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px, py, PLAYER.radius - 1.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, PLAYER.radius - 4, -Math.PI * 0.7, -Math.PI * 0.3);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), px, py + 0.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(px + p.faceX * (PLAYER.radius + 1), py + p.faceY * (PLAYER.radius + 1));
    ctx.lineTo(px + p.faceX * (PLAYER.radius + 7), py + p.faceY * (PLAYER.radius + 7));
    ctx.stroke();
    if (p.role === 'GK') {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.fillText('GK', px, py - PLAYER.radius - 8);
    }
  }

  function drawBall(ball) {
    const shadowScale = Math.max(0.4, 1 - ball.z / 220);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(ball.x + 2, ball.y + BALL.radius * 0.8, BALL.radius * shadowScale, BALL.radius * 0.45 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    // Motion trail for a fast ball.
    const speed = Math.hypot(ball.vx, ball.vy);
    const by = ball.y - ball.z * 0.55;
    if (ball.status === BALL_FREE && speed > 420) {
      ballRoll += speed * 0.00012;
      trail.push({ x: ball.x, y: by });
      if (trail.length > 12) trail.shift();
    } else if (trail.length > 0) {
      trail.shift();
    }
    for (let i = 0; i < trail.length; i += 1) {
      const t = trail[i];
      ctx.fillStyle = `rgba(248,248,242,${0.1 + (i / trail.length) * 0.22})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, BALL.radius * (0.4 + (i / trail.length) * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = PALETTE.ball;
    ctx.beginPath();
    ctx.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Pentagon pattern, rotating as the ball rolls.
    ctx.fillStyle = PALETTE.ballMark;
    const cx = ball.x;
    const cy = by;
    ctx.beginPath();
    for (let i = 0; i < 5; i += 1) {
      const a = ballRoll + (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = cx + Math.cos(a) * 3.4;
      const py = cy + Math.sin(a) * 3.4;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    for (let i = 0; i < 5; i += 1) {
      const a = ballRoll + (i * Math.PI * 2) / 5;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawConfetti(state) {
    for (const c of state.confetti) {
      ctx.fillStyle = c.colour;
      ctx.fillRect(c.x - c.size / 2, c.y - c.size / 2, c.size, c.size * 0.6);
    }
  }

  function drawScoreboard(state, screen) {
    const w = 470;
    const x = (VIEW.width - w) / 2;
    const y = 6;
    ctx.fillStyle = PALETTE.hud;
    roundRect(ctx, x, y, w, 58, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudEdge;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Home side.
    ctx.textAlign = 'right';
    ctx.fillStyle = TEAMS[0].trim;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(TEAMS[0].short, x + 108, y + 20);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(String(state.score[0]), x + 168, y + 21);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('—', x + w / 2, y + 20);
    ctx.textAlign = 'left';
    ctx.fillStyle = TEAMS[1].trim;
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.fillText(TEAMS[1].short, x + w - 108, y + 20);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(String(state.score[1]), x + w - 168, y + 21);
    // Clock and phase line.
    ctx.textAlign = 'center';
    ctx.fillStyle = screen === SCREEN_OVER ? '#ff8a7a' : PALETTE.gold;
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText(
      screen === SCREEN_OVER ? 'FULL TIME' : state.overtime ? `GG ${formatClock(state.clock)}` : formatClock(state.clock),
      x + w / 2,
      y + 45,
    );
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`MAKEFUN CUP · SHOTS ${state.stats[0].shots}–${state.stats[1].shots}`, x + 12, y + 45);
    ctx.textAlign = 'right';
    ctx.fillText(
      screen === SCREEN_OVER
        ? 'FULL TIME'
        : state.overtime
          ? 'GOLDEN GOAL'
          : state.phase === 'celebration'
            ? 'GOAL!'
            : state.phase === 'restart'
              ? state.restartLabel.toUpperCase()
              : state.phase === 'kickoff'
                ? 'KICK-OFF'
                : 'LIVE',
      x + w - 12,
      y + 45,
    );
  }

  function drawGoalBanner(state) {
    const team = TEAMS[state.celebrationTeam];
    ctx.save();
    ctx.translate(VIEW.width / 2, 300);
    ctx.fillStyle = 'rgba(8, 14, 10, 0.72)';
    roundRect(ctx, -260, -58, 520, 116, 18);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = team.trim;
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('GOAL!', 0, -2);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText(`${TEAMS[0].name}  ${state.score[0]} — ${state.score[1]}  ${TEAMS[1].name}`, 0, 36);
    ctx.restore();
  }

  /** The last few match events, top-left of the pitch. */
  function drawEventFeed(state) {
    const events = state.events.slice(-3);
    if (events.length === 0) return;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const w = 250;
    const h = events.length * 18 + 10;
    const x = PITCH.x + 8;
    const y = PITCH.y + 8;
    ctx.fillStyle = 'rgba(8, 14, 10, 0.62)';
    roundRect(ctx, x, y, w, h, 8);
    ctx.fill();
    events.forEach((ev, i) => {
      ctx.fillStyle = PALETTE.gold;
      ctx.fillText(`${ev.minute}'`, x + 10, y + 14 + i * 18);
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(ev.text, x + 34, y + 14 + i * 18);
    });
  }

  function drawHint(state) {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(242,245,239,0.75)';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('WASD / arrows move · Space pass · hold J or right-click to charge a shot · Shift sprint · click to pass to a spot · P pause · M mute', VIEW.width / 2, VIEW.height - 8);
  }

  function drawShotMeter(power, player) {
    if (!player) return;
    const w = 120;
    const h = 10;
    const x = player.x - w / 2;
    const y = player.y + PLAYER.radius + 20;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, x - 2, y - 2, w + 4, h + 4, 5);
    ctx.fill();
    ctx.fillStyle = power > 0.75 ? '#ff5a3c' : power > 0.45 ? '#ffd23f' : '#7ee787';
    roundRect(ctx, x, y, w * power, h, 4);
    ctx.fill();
  }

  /** A club badge: a fox head for the Ember Foxes, a heron for the Azure Herons. */
  function drawBadge(teamId, cx, cy, r) {
    const team = TEAMS[teamId];
    ctx.fillStyle = team.kit;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
    ctx.stroke();
    if (teamId === 0) {
      // Fox: two ears, a white muzzle and a dark nose.
      ctx.fillStyle = team.kitDark;
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.62, cy - r * 0.28);
      ctx.lineTo(cx - r * 0.42, cy - r * 0.95);
      ctx.lineTo(cx - r * 0.08, cy - r * 0.42);
      ctx.closePath();
      ctx.moveTo(cx + r * 0.62, cy - r * 0.28);
      ctx.lineTo(cx + r * 0.42, cy - r * 0.95);
      ctx.lineTo(cx + r * 0.08, cy - r * 0.42);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.42, cy + r * 0.12);
      ctx.lineTo(cx + r * 0.42, cy + r * 0.12);
      ctx.lineTo(cx, cy + r * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#22252b';
      ctx.beginPath();
      ctx.arc(cx, cy + r * 0.42, r * 0.09, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Heron: an S-curved neck, a head and a long beak.
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = r * 0.22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.3, cy + r * 0.55);
      ctx.quadraticCurveTo(cx - r * 0.55, cy - r * 0.1, cx - r * 0.05, cy - r * 0.28);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx + r * 0.12, cy - r * 0.32, r * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.3, cy - r * 0.38);
      ctx.lineTo(cx + r * 0.85, cy - r * 0.2);
      ctx.lineTo(cx + r * 0.3, cy - r * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#22252b';
      ctx.beginPath();
      ctx.arc(cx + r * 0.18, cy - r * 0.36, r * 0.06, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTitle(state, best, difficulty) {
    ctx.fillStyle = 'rgba(8, 14, 10, 0.66)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillText('M A K E F U N   C U P', VIEW.width / 2, 168);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 72px system-ui, sans-serif';
    ctx.fillText('FOXES vs HERONS', VIEW.width / 2, 240);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillText('A five-a-side match under the lights. Two minutes, one winner.', VIEW.width / 2, 282);
    drawBadge(0, VIEW.width / 2 - 170, 318, 26);
    drawBadge(1, VIEW.width / 2 + 170, 318, 26);
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = TEAMS[0].trim;
    ctx.fillText('Ember Foxes', VIEW.width / 2 - 170, 358);
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('vs', VIEW.width / 2, 358);
    ctx.fillStyle = TEAMS[1].trim;
    ctx.fillText('Azure Herons', VIEW.width / 2 + 170, 358);
    ctx.fillStyle = PALETTE.text;
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillText('Move  WASD / arrows      Pass  Space or left-click      Shoot  hold J or right-click, aim with the mouse', VIEW.width / 2, 398);
    ctx.fillText('Sprint  Shift (drains stamina)      Double-tap Space: through ball      Pause  P      Mute  M', VIEW.width / 2, 424);
    const diffName = (DIFFICULTY[difficulty] ?? DIFFICULTY.pro).label;
    ctx.fillStyle = PALETTE.gold;
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(`Difficulty: ${diffName}   ·   press 1 Amateur / 2 Pro`, VIEW.width / 2, 458);
    if (best) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(`Best result so far: ${best}`, VIEW.width / 2, 486);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('Press Enter or click to kick off', VIEW.width / 2, 528);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(8, 14, 10, 0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 48px system-ui, sans-serif';
    ctx.fillText('PAUSED', VIEW.width / 2, 330);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Press P or Enter to carry on', VIEW.width / 2, 372);
  }

  function drawFullTime(state, best) {
    ctx.fillStyle = 'rgba(8, 14, 10, 0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const home = state.score[0];
    const away = state.score[1];
    const result = home > away ? 'FOXES WIN!' : home < away ? 'HERONS WIN!' : 'IT’S A DRAW';
    ctx.textAlign = 'center';
    ctx.fillStyle = home >= away ? TEAMS[0].trim : TEAMS[1].trim;
    ctx.font = 'bold 60px system-ui, sans-serif';
    ctx.fillText(result, VIEW.width / 2, 218);
    ctx.fillStyle = PALETTE.text;
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(`${TEAMS[0].name}  ${home} — ${away}  ${TEAMS[1].name}`, VIEW.width / 2, 282);
    if (state.overtime) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 18px system-ui, sans-serif';
      ctx.fillText(
        home === away ? 'Golden goal — no goal in overtime' : 'Decided by a golden goal',
        VIEW.width / 2,
        314,
      );
    }
    const totalPoss = state.possessionTime[0] + state.possessionTime[1] || 1;
    const rows = [
      ['Shots', state.stats[0].shots, state.stats[1].shots],
      ['Passes', state.stats[0].passes, state.stats[1].passes],
      ['Tackles', state.stats[0].tackles, state.stats[1].tackles],
      ['Possession', `${Math.round((state.possessionTime[0] / totalPoss) * 100)}%`, `${Math.round((state.possessionTime[1] / totalPoss) * 100)}%`],
    ];
    ctx.font = '18px system-ui, sans-serif';
    let y = 336;
    for (const [label, a, b] of rows) {
      ctx.fillStyle = PALETTE.muted;
      ctx.fillText(label, VIEW.width / 2, y);
      ctx.fillStyle = PALETTE.text;
      ctx.textAlign = 'right';
      ctx.fillText(String(a), VIEW.width / 2 - 90, y);
      ctx.textAlign = 'left';
      ctx.fillText(String(b), VIEW.width / 2 + 90, y);
      ctx.textAlign = 'center';
      y += 30;
    }
    if (best) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText(`Best result: ${best}`, VIEW.width / 2, y + 14);
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText('Press Enter to play again', VIEW.width / 2, y + 58);
  }

  function draw(state, screen, best, extras) {
    const now = performance.now();
    if (state.message && state.message !== lastMessage) {
      lastMessage = state.message;
      messageUntil = now + 2400;
    }
    resize();
    ctx.setTransform(scale, 0, 0, scale, offsetX, offsetY);
    drawStands(now, state.crowd);
    drawPitch();
    drawFloodlights(now);
    drawGoal(0);
    drawGoal(1);
    const sorted = [...state.players].sort((a, b) => a.y - b.y);
    for (const p of sorted) drawPlayer(p, now, state.ball.owner);
    drawBall(state.ball);
    drawConfetti(state);
    drawVignette();
    if (state.phase === 'celebration') drawGoalBanner(state);
    drawScoreboard(state, screen);
    if (screen === SCREEN_PLAY) drawEventFeed(state);
    if (extras && extras.shotPower > 0) drawShotMeter(extras.shotPower, extras.controlled);
    if (screen === SCREEN_PLAY) drawHint(state);
    if (now < messageUntil) {
      const label = lastMessage;
      ctx.font = 'bold 16px system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(8, 14, 10, 0.7)';
      roundRect(ctx, VIEW.width / 2 - tw / 2 - 12, 124, tw + 24, 26, 13);
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(242,245,239,0.95)';
      ctx.fillText(label, VIEW.width / 2, 142);
    }
    if (screen === SCREEN_TITLE) drawTitle(state, best, extras && extras.difficulty);
    else if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_OVER) drawFullTime(state, best);
  }

  return { draw, resize, toLogical };
}
