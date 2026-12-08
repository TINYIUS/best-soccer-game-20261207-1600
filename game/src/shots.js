// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by a simple autopilot for the human side (chase the ball, pass when pressed,
// shoot in range), so the frame is what a short game really looks like and
// the same seed always gives the same frame.
import { PITCH, STEP } from './config.js';
import { BALL_FREE } from './physics.js';
import { PHASE_CELEBRATION, PHASE_FULL_TIME, PHASE_PLAY } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 24;
const GOAL_LIMIT_SECONDS = 90;
const END_LIMIT_SECONDS = 150;
const SAMPLE = 1 / 30;

/** Steer the human side like a decent but ordinary player: chase the ball,
 * pass when pressed, and only shoot from range after a touch to settle.
 * A module-level timer is enough — staging runs one world at a time. */
let shootSettle = 0;

export function autopilot(world) {
  const state = world.state;
  const me = world.controlledPlayer();
  if (!me) return { move: { x: 0, y: 0 }, sprint: false };
  const ball = state.ball;
  const goalX = 1184;
  const goalY = 360;
  const distGoal = Math.hypot(goalX - me.x, goalY - me.y);
  const move = { x: 0, y: 0 };
  let pass = false;
  let shoot = null;
  if (ball.owner === me) {
    if (distGoal < 280) {
      shootSettle += STEP;
      if (shootSettle > 0.4) {
        shootSettle = 0;
        shoot = { power: 0.75, aimY: goalY + (state.random.next() - 0.5) * 90 };
      }
    } else {
      shootSettle = 0;
      const dx = goalX - me.x;
      const dy = goalY - me.y;
      const d = Math.hypot(dx, dy) || 1;
      move.x = dx / d;
      move.y = dy / d;
      // Lay it off only when properly closed down, not at the first shadow.
      let close = 0;
      let nearest = Infinity;
      for (const q of state.players) {
        if (q.team !== 0) {
          const d = Math.hypot(q.x - me.x, q.y - me.y);
          if (d < 60) close += 1;
          if (d < nearest) nearest = d;
        }
      }
      if (close >= 2 || nearest < 38) pass = true;
    }
  } else {
    shootSettle = 0;
    if (ball.owner) {
      const tx = ball.owner.x;
      const ty = ball.owner.y;
      const d = Math.hypot(tx - me.x, ty - me.y) || 1;
      move.x = (tx - me.x) / d;
      move.y = (ty - me.y) / d;
    } else {
      const tx = ball.x + ball.vx * 0.15;
      const ty = ball.y + ball.vy * 0.15;
      const d = Math.hypot(tx - me.x, ty - me.y) || 1;
      move.x = (tx - me.x) / d;
      move.y = (ty - me.y) / d;
    }
  }
  return { move, sprint: ball.owner !== me, pass, passPoint: null, shoot };
}

function runSeconds(world, seconds) {
  for (let i = 0; i < seconds / STEP; i += 1) {
    const human = autopilot(world);
    world.step(STEP, human);
    if (world.state.phase === PHASE_FULL_TIME) break;
  }
}

/**
 * Set `world` to the named scene (start, play, goal or end; any other name is
 * start) and return the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'goal' && name !== 'end') {
    runSeconds(world, START_SECONDS);
    return { screen: SCREEN_TITLE, best: 'Foxes 2 — 1 Herons' };
  }
  if (name === 'play') {
    // The cover frame: a real shot flying at the Herons' goal, keeper
    // reacting — not just open play. Fall back to open play if no shot
    // comes inside the window.
    let staged = false;
    for (let t = 0; t < 45; t += STEP) {
      const human = autopilot(world);
      world.step(STEP, human);
      const ball = world.state.ball;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (
        ball.status === BALL_FREE &&
        speed > 500 &&
        ball.vx > 0 &&
        ball.x > PITCH.x + PITCH.width * 0.66 &&
        world.state.phase === PHASE_PLAY
      ) {
        // Let the ball fly a little further into the frame.
        for (let i = 0; i < 9; i += 1) world.step(STEP, autopilot(world));
        staged = true;
        break;
      }
      if (world.state.phase === PHASE_FULL_TIME) break;
    }
    if (!staged) {
      runSeconds(world, PLAY_SECONDS);
      // A celebration is a fine game moment but a poor cover: wait it out.
      for (let i = 0; i < 240 && world.state.phase === PHASE_CELEBRATION; i += 1) {
        world.step(STEP, autopilot(world));
      }
    }
    return { screen: SCREEN_PLAY, best: 'Foxes 2 — 1 Herons' };
  }
  if (name === 'goal') {
    // Play until someone scores, then freeze inside the celebration.
    for (let t = 0; t < GOAL_LIMIT_SECONDS; t += SAMPLE) {
      const human = autopilot(world);
      world.step(SAMPLE, human);
      if (world.state.phase === PHASE_CELEBRATION) {
        // Step a little into the banner so the confetti is in the air.
        for (let i = 0; i < 20; i += 1) world.step(SAMPLE, autopilot(world));
        return { screen: SCREEN_PLAY, best: 'Foxes 2 — 1 Herons' };
      }
      if (world.state.phase === PHASE_FULL_TIME) break;
    }
    // No goal in the limit: fall back to a staged one with the crowd up.
    world.state.score[0] += 1;
    world.state.phase = PHASE_CELEBRATION;
    world.state.phaseTimer = 2.0;
    world.state.celebrationTeam = 0;
    world.state.crowd = 1;
    return { screen: SCREEN_PLAY, best: 'Foxes 2 — 1 Herons' };
  }
  // end: play the whole match out to full time.
  runSeconds(world, END_LIMIT_SECONDS);
  if (world.state.phase !== PHASE_FULL_TIME) {
    world.state.clock = 0;
    world.state.phase = PHASE_FULL_TIME;
  }
  return { screen: SCREEN_OVER, best: 'Foxes 2 — 1 Herons' };
}
