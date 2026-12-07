// Ball physics and pitch rules: friction, bounce off the posts, goals, and
// what happens when the ball leaves the pitch. Nothing here knows about AI
// or rendering; it only moves the ball and reports what happened.
import { BALL, GOAL, PITCH } from './config.js';

export const BALL_FREE = 0;
export const BALL_HELD = 1;
export const BALL_DEAD = 2;

export const EVENT_NONE = 0;
export const EVENT_GOAL_HOME = 1;
export const EVENT_GOAL_AWAY = 2;
export const EVENT_POST = 4;
export const EVENT_OUT = 8;

/** Goal-mouth centre for each side: home attacks right, away attacks left. */
export function goalCentre(teamId) {
  const cy = PITCH.y + PITCH.height / 2;
  return teamId === 0
    ? { x: PITCH.x + PITCH.width, y: cy }
    : { x: PITCH.x, y: cy };
}

/** The goal a team defends: the one the other team attacks. */
export function defendGoalCentre(teamId) {
  return goalCentre(1 - teamId);
}

/** The four post positions, as small circles the ball bounces off. */
export function postPositions() {
  const cy = PITCH.y + PITCH.height / 2;
  const half = GOAL.mouth / 2;
  return [
    { x: PITCH.x, y: cy - half },
    { x: PITCH.x, y: cy + half },
    { x: PITCH.x + PITCH.width, y: cy - half },
    { x: PITCH.x + PITCH.width, y: cy + half },
  ];
}

function inMouth(y) {
  const cy = PITCH.y + PITCH.height / 2;
  return Math.abs(y - cy) <= GOAL.mouth / 2;
}

/**
 * Advance a free ball one step. Returns an event flag: a goal, a post hit, or
 * the ball leaving the pitch (with `out` describing which edge and who touched
 * it last, so the caller can award the restart).
 */
export function stepBall(ball, dt) {
  let event = EVENT_NONE;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz * dt;
    ball.vz -= BALL.gravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }
  const drag = ball.z > 0 ? BALL.airFriction : BALL.friction;
  const keep = Math.pow(drag, dt * 60);
  ball.vx *= keep;
  ball.vy *= keep;
  if (Math.hypot(ball.vx, ball.vy) < 6) {
    ball.vx = 0;
    ball.vy = 0;
  }

  // Posts: bounce the ball off the little circle at each mouth corner.
  for (const post of postPositions()) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const dist = Math.hypot(dx, dy);
    const min = BALL.radius + GOAL.post;
    if (ball.z < GOAL.crossbar && dist > 0.01 && dist < min) {
      const nx = dx / dist;
      const ny = dy / dist;
      const into = ball.vx * nx + ball.vy * ny;
      if (into < 0) {
        ball.vx -= 2 * into * nx;
        ball.vy -= 2 * into * ny;
        ball.vx *= 0.82;
        ball.vy *= 0.82;
        event |= EVENT_POST;
      }
      ball.x = post.x + nx * min;
      ball.y = post.y + ny * min;
    }
  }

  // Goals: the whole ball over the line, inside the mouth, under the bar.
  if (ball.z < GOAL.crossbar) {
    if (ball.x + BALL.radius <= PITCH.x && inMouth(ball.y)) return EVENT_GOAL_AWAY;
    if (ball.x - BALL.radius >= PITCH.x + PITCH.width && inMouth(ball.y)) return EVENT_GOAL_HOME;
  }

  // Out of play: the whole ball past a sideline, or past a goal line outside the mouth.
  const out =
    ball.y + BALL.radius < PITCH.y
      ? { edge: 'top' }
      : ball.y - BALL.radius > PITCH.y + PITCH.height
        ? { edge: 'bottom' }
        : ball.x + BALL.radius < PITCH.x
          ? { edge: 'left' }
          : ball.x - BALL.radius > PITCH.x + PITCH.width
            ? { edge: 'right' }
            : null;
  if (out) {
    ball.x = Math.max(PITCH.x + BALL.radius, Math.min(PITCH.x + PITCH.width - BALL.radius, ball.x));
    ball.y = Math.max(PITCH.y + BALL.radius, Math.min(PITCH.y + PITCH.height - BALL.radius, ball.y));
    ball.vx = 0;
    ball.vy = 0;
    return EVENT_OUT | (out.edge === 'top' ? 16 : out.edge === 'bottom' ? 32 : out.edge === 'left' ? 64 : 128);
  }
  return event;
}

/** Where a restart puts the ball, and which team takes it. */
export function restartSpot(edge, lastTouchTeam, ballX, ballY) {
  const cx = PITCH.x + PITCH.width / 2;
  const cy = PITCH.y + PITCH.height / 2;
  // The restart goes to the team that did NOT touch it last.
  const taker = lastTouchTeam === 0 ? 1 : 0;
  if (edge === 'top' || edge === 'bottom') {
    return { kind: 'throw-in', taker, x: ballX, y: edge === 'top' ? PITCH.y + 30 : PITCH.y + PITCH.height - 30 };
  }
  // Behind a goal line: a goal kick if the attackers touched it last, else a corner.
  const attacking = lastTouchTeam;
  const goalSide = attacking === 0 ? 'right' : 'left';
  if (edge === goalSide) {
    // Attacker put it out: goal kick for the defending side.
    return {
      kind: 'goal kick',
      taker: attacking === 0 ? 1 : 0,
      x: edge === 'left' ? PITCH.x + 120 : PITCH.x + PITCH.width - 120,
      y: cy,
    };
  }
  // The other goal line: the defenders put it out, so the attackers get a corner.
  return {
    kind: 'corner',
    taker: attacking === 0 ? 1 : 0,
    x: edge === 'left' ? PITCH.x + 24 : PITCH.x + PITCH.width - 24,
    y: ballY > PITCH.y + PITCH.height / 2 ? PITCH.y + PITCH.height - 24 : PITCH.y + 24,
  };
}
