// The brains of every player the human does not control: where to run, when
// to pass, when to shoot, and how the goalkeeper reads a shot. Each decision
// is a small rule over the match state, so a move is shaped by the ball, the
// goal and the nearest opponent rather than by chasing the ball blindly.
import { DIFFICULTY, GOAL, PITCH, PLAYER } from './config.js';
import { BALL_FREE, defendGoalCentre, goalCentre } from './physics.js';

/** The difficulty tuning for this match (amateur is gentler, pro is v1). */
function diff(state) {
  return DIFFICULTY[state.difficulty] ?? DIFFICULTY.pro;
}

/** True when this team is losing with the clock nearly gone: chase the game. */
function chasingLate(state, teamId) {
  const losing = state.score[teamId] < state.score[1 - teamId];
  return losing && state.clock < 30;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function toTarget(p, x, y, arrive) {
  const dx = x - p.x;
  const dy = y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < (arrive ?? 6)) return { x: 0, y: 0 };
  return { x: dx / d, y: dy / d };
}

/** Where a player stands when their team does not have the ball: their anchor, shifted toward it. */
function defensiveSpot(state, p) {
  const ball = state.ball;
  const anchorX = p.homeX;
  const anchorY = p.homeY;
  // Chasing late: the whole shape pushes upfield.
  const shift = chasingLate(state, p.team) ? 0.55 : 0.35;
  const x = anchorX + (ball.x - anchorX) * shift;
  const y = anchorY + (ball.y - anchorY) * shift;
  return { x: clamp(x, PITCH.x + 30, PITCH.x + PITCH.width - 30), y: clamp(y, PITCH.y + 30, PITCH.y + PITCH.height - 30) };
}

/** Where a player stands when their team has the ball: spread out, ahead of it. */
function supportSpot(state, p) {
  const ball = state.ball;
  const dir = p.team === 0 ? 1 : -1;
  const ahead = ball.x + dir * (chasingLate(state, p.team) ? 210 : 150);
  const spread = p.anchor[1] < 0.5 ? -70 : 70;
  const x = clamp(p.homeX * 0.4 + ahead * 0.6, PITCH.x + 40, PITCH.x + PITCH.width - 40);
  const y = clamp(ball.y + spread * 0.6 + (p.homeY - ball.y) * 0.25, PITCH.y + 30, PITCH.y + PITCH.height - 30);
  return { x, y };
}

function nearestOpponent(state, p) {
  let best = null;
  let bestDist = Infinity;
  for (const q of state.players) {
    if (q.team === p.team) continue;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bestDist) {
      bestDist = d;
      best = q;
    }
  }
  return { player: best, dist: bestDist };
}

function decideGoalkeeper(state, p) {
  const ball = state.ball;
  const goal = defendGoalCentre(p.team);
  const cy = PITCH.y + PITCH.height / 2;
  const tune = diff(state);
  // A keeper with the ball never dribbles upfield: roll it out to a teammate.
  if (ball.owner === p) {
    const mates = state.players.filter((q) => q.team === p.team && q.role !== 'GK');
    let best = null;
    let bestScore = -Infinity;
    for (const m of mates) {
      const open = Math.min(...state.players.filter((q) => q.team !== p.team).map((q) => Math.hypot(q.x - m.x, q.y - m.y)));
      const score = open - Math.hypot(m.x - p.x, m.y - p.y) * 0.1;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    if (best) {
      const d = Math.hypot(best.x - p.x, best.y - p.y) || 1;
      return { move: { x: 0, y: 0 }, sprint: false, pace: tune.pace, pass: true, passDirection: { x: (best.x - p.x) / d, y: (best.y - p.y) / d } };
    }
    return { move: { x: 0, y: 0 }, sprint: false, pace: tune.pace };
  }
  // Stand on the line between the ball and the centre of the goal, a step out
  // — further out the closer the ball comes, to cut the angle down.
  const distToGoal = Math.abs(goal.x - ball.x);
  const t = distToGoal < 300 ? 0.22 : 0.06;
  const x = goal.x + (ball.x - goal.x) * t;
  const y = cy + (ball.y - cy) * 0.45;
  const clampedY = clamp(y, cy - GOAL.mouth, cy + GOAL.mouth);
  const move = toTarget(p, x, clampedY, 4);
  // A shot flying at our goal: rush across to cut it off. The read is not
  // perfect: the keeper guesses the landing spot with some error, so a shot
  // placed in the corner still beats him.
  if (ball.status === BALL_FREE && Math.hypot(ball.vx, ball.vy) > 420) {
    const towardGoal = p.team === 0 ? ball.vx < 0 : ball.vx > 0;
    const predictedY =
      ball.y + (ball.vy / Math.max(1, Math.abs(ball.vx))) * distToGoal + (state.random.next() - 0.5) * tune.keeperError;
    const onTarget = Math.abs(predictedY - cy) < GOAL.mouth / 2 + 10;
    if (towardGoal && onTarget && distToGoal < tune.diveDist) {
      const interceptY = clamp(predictedY, cy - GOAL.mouth - 20, cy + GOAL.mouth + 20);
      // A dive is a desperate lunge, not a sprint: the keeper covers less
      // ground than a runner, so a well-placed close shot beats him.
      return { move: toTarget(p, goal.x + (p.team === 0 ? 14 : -14), interceptY, 2), sprint: false, pace: tune.pace };
    }
  }
  return { move, sprint: false, pace: tune.pace };
}

function decideCarrier(state, p, dt) {
  const ball = state.ball;
  const goal = goalCentre(p.team);
  const distToGoal = Math.hypot(goal.x - p.x, goal.y - p.y);
  const { dist: nearestDef } = nearestOpponent(state, p);
  const dirToGoal = { x: (goal.x - p.x) / distToGoal, y: (goal.y - p.y) / distToGoal };
  const tune = diff(state);
  const urgent = chasingLate(state, p.team);

  // In range with a sight of goal: hold the spot and take a touch, then
  // shoot — walking right up to the keeper before shooting makes every shot
  // a tap-in. Sometimes lay it off instead.
  if (distToGoal < tune.shootRange && Math.abs(p.y - (PITCH.y + PITCH.height / 2)) < 180) {
    p.shootDelay += dt;
    if (p.shootDelay > 0.35) {
      p.shootDelay = 0;
      const mates = state.players.filter((q) => q.team === p.team && q !== p && q.role !== 'GK');
      const openMate = mates.find((m) => {
        const forward = p.team === 0 ? m.x - p.x : p.x - m.x;
        return forward > 60 && Math.hypot(m.x - p.x, m.y - p.y) < 320;
      });
      if (openMate && state.random.next() < 0.3) {
        const d = Math.hypot(openMate.x - p.x, openMate.y - p.y) || 1;
        return { move: dirToGoal, sprint: false, pace: tune.pace, pass: true, passDirection: { x: (openMate.x - p.x) / d, y: (openMate.y - p.y) / d } };
      }
      const power = clamp(1.15 - distToGoal / 420, 0.45, 1);
      return { move: dirToGoal, sprint: false, pace: tune.pace, shoot: true, shootPower: power };
    }
    // Hold the shooting spot: drift sideways, not closer, while the touch settles.
    const side = p.y < PITCH.y + PITCH.height / 2 ? 1 : -1;
    return { move: { x: 0, y: side * 0.5 }, sprint: false, pace: tune.pace };
  }
  p.shootDelay = 0;
  // Pressed hard by a defender: in range, shoot now rather than lose it;
  // otherwise lay it off to a teammate upfield.
  if (nearestDef < 46) {
    if (distToGoal < tune.shootRange && Math.abs(p.y - (PITCH.y + PITCH.height / 2)) < 180) {
      const power = clamp(1.15 - distToGoal / 420, 0.45, 1);
      return { move: dirToGoal, sprint: false, pace: tune.pace, shoot: true, shootPower: power };
    }
    const mates = state.players.filter((q) => q.team === p.team && q !== p && q.role !== 'GK');
    let best = null;
    let bestScore = -Infinity;
    for (const m of mates) {
      const forward = p.team === 0 ? m.x - p.x : p.x - m.x;
      const open = Math.min(...state.players.filter((q) => q.team !== p.team).map((q) => Math.hypot(q.x - m.x, q.y - m.y)));
      const score = forward * 0.6 + open * 0.8;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    if (best) {
      const d = Math.hypot(best.x - p.x, best.y - p.y);
      return { move: dirToGoal, sprint: false, pace: tune.pace, pass: true, passDirection: { x: (best.x - p.x) / d, y: (best.y - p.y) / d } };
    }
  }
  // Otherwise dribble at the goal, veering away from the nearest defender.
  const { player: def } = nearestOpponent(state, p);
  let mx = dirToGoal.x;
  let my = dirToGoal.y;
  if (def) {
    const dx = p.x - def.x;
    const dy = p.y - def.y;
    const dd = Math.hypot(dx, dy) || 1;
    if (dd < 90) {
      mx += (dx / dd) * 0.7;
      my += (dy / dd) * 0.7;
    }
  }
  const len = Math.hypot(mx, my) || 1;
  return { move: { x: mx / len, y: my / len }, sprint: urgent || (distToGoal > 420 && p.stamina > 40), pace: tune.pace };
}

/**
 * One decision for one AI player this step. The returned intent is
 * { move, sprint, pass?, passDirection?, shoot?, shootPower?, shootAimY? }.
 */
export function decideAi(state, p, dt) {
  void dt;
  const ball = state.ball;
  const tune = diff(state);
  if (state.phase !== 'play') {
    // Dead ball: hold still if we have it, otherwise drift back to shape.
    if (ball.owner === p) return { move: { x: 0, y: 0 }, sprint: false, pace: tune.pace };
    return { move: toTarget(p, p.homeX, p.homeY, 8), sprint: false, pace: tune.pace };
  }
  if (p.role === 'GK') return decideGoalkeeper(state, p);
  if (ball.owner === p) return decideCarrier(state, p, dt);

  const myTeamHasBall = ball.owner && ball.owner.team === p.team;
  const loose = !ball.owner;

  if (loose) {
    // Chase the loose ball if I am my team's closest to it.
    let closest = true;
    for (const q of state.players) {
      if (q.team !== p.team || q === p || q.role === 'GK') continue;
      if (Math.hypot(q.x - ball.x, q.y - ball.y) < Math.hypot(p.x - ball.x, p.y - ball.y) - 10) {
        closest = false;
        break;
      }
    }
    if (closest) {
      const sprint = Math.hypot(ball.vx, ball.vy) > 200 || p.stamina > 50;
      return { move: toTarget(p, ball.x + ball.vx * 0.12, ball.y + ball.vy * 0.12, 4), sprint, pace: tune.pace };
    }
    const spot = defensiveSpot(state, p);
    return { move: toTarget(p, spot.x, spot.y, 8), sprint: false, pace: tune.pace };
  }

  if (myTeamHasBall) {
    const spot = supportSpot(state, p);
    return { move: toTarget(p, spot.x, spot.y, 10), sprint: false, pace: tune.pace };
  }

  // Defending: the closest outfield player presses the carrier, the rest hold
  // goalside shape; a second player joins the press when the carrier is deep.
  const carrier = ball.owner;
  let closest = true;
  let second = false;
  const mates = state.players.filter((q) => q.team === p.team && q.role !== 'GK' && q !== p);
  const myDist = Math.hypot(p.x - carrier.x, p.y - carrier.y);
  let closerCount = 0;
  for (const q of mates) {
    if (Math.hypot(q.x - carrier.x, q.y - carrier.y) < myDist - 6) closerCount += 1;
  }
  closest = closerCount === 0;
  second = closerCount === 1 && myDist < 260;
  if (closest || second) {
    // Chase an intercept point ahead of the carrier, not his heels: a carrier
    // sprinting straight away can never be caught from behind at equal speed.
    const lead = 0.45;
    const target = second
      ? { x: carrier.x + (carrier.vx > 0 ? -30 : 30), y: carrier.y }
      : { x: carrier.x + carrier.vx * lead, y: carrier.y + carrier.vy * lead };
    return { move: toTarget(p, target.x, target.y, 2), sprint: p.stamina > 30, hustle: true, pace: tune.pace };
  }
  const spot = defensiveSpot(state, p);
  return { move: toTarget(p, spot.x, spot.y, 8), sprint: false, pace: tune.pace };
}
