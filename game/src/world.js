// The match itself: players, the ball, the score, the clock, restarts and the
// stats. It knows nothing about keys or pixels; main.js feeds it the human
// player's steering and actions, and ai.js steers everyone else.
import {
  BALL,
  CELEBRATION_SECONDS,
  GOAL,
  GOLDEN_GOAL_SECONDS,
  MATCH_SECONDS,
  PITCH,
  PLAYER,
  RESTART_SECONDS,
  STEP,
  TEAMS,
} from './config.js';
import {
  BALL_DEAD,
  BALL_FREE,
  BALL_HELD,
  EVENT_GOAL_AWAY,
  EVENT_GOAL_HOME,
  EVENT_OUT,
  EVENT_POST,
  defendGoalCentre,
  goalCentre,
  restartSpot,
  stepBall,
} from './physics.js';
import { decideAi } from './ai.js';

export const EVENT_NONE = 0;
export const EVENT_GOAL = 1;
export const EVENT_SAVED = 2;
export const EVENT_WHISTLE = 4;
export const EVENT_FULL_TIME = 8;
export const EVENT_KICK = 16;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_CELEBRATION = 'celebration';
export const PHASE_RESTART = 'restart';
export const PHASE_FULL_TIME = 'fulltime';

const KICKOFF_PAUSE = 0.9;

function anchorPosition(teamId, anchor) {
  const x = teamId === 0 ? anchor[0] : 1 - anchor[0];
  return {
    x: PITCH.x + x * PITCH.width,
    y: PITCH.y + anchor[1] * PITCH.height,
  };
}

function makePlayer(teamDef, spec, index) {
  const pos = anchorPosition(teamDef.id, spec.anchor);
  return {
    id: `${teamDef.id}-${index}`,
    team: teamDef.id,
    role: spec.role,
    number: spec.number,
    name: spec.name,
    anchor: spec.anchor,
    x: pos.x,
    y: pos.y,
    vx: 0,
    vy: 0,
    faceX: teamDef.attacksRight ? 1 : -1,
    faceY: 0,
    stamina: 100,
    tackleTimer: 0,
    tackleCooldown: 0,
    passCooldown: 0,
    shootDelay: 0,
    controlled: false,
    homeX: pos.x,
    homeY: pos.y,
  };
}

export function createWorld(random) {
  const state = {
    random,
    players: [],
    ball: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, owner: null, status: BALL_FREE, lastTouch: 0 },
    score: [0, 0],
    clock: MATCH_SECONDS,
    phase: PHASE_KICKOFF,
    phaseTimer: KICKOFF_PAUSE,
    possession: 0,
    possessionTime: [0, 0],
    stats: [
      { shots: 0, passes: 0, tackles: 0 },
      { shots: 0, passes: 0, tackles: 0 },
    ],
    lastScorer: null,
    celebrationTeam: 0,
    restartLabel: '',
    restartSpot: null,
    tackleGrace: 0,
    crowd: 0.25,
    crowdTarget: 0.25,
    confetti: [],
    controlledId: null,
    kickoffTeam: 0,
    message: '',
    /** Golden-goal overtime: tied at full time, next goal wins. */
    overtime: false,
    goldenGoalDecided: false,
    /** Match events for the on-screen feed: { minute, text }, newest last. */
    events: [],
    /** 'amateur' | 'pro'; the AI reads it, the title screen sets it. */
    difficulty: 'pro',
  };

  /** Elapsed match seconds, counting the two minutes plus any overtime. */
  function elapsedSeconds() {
    return state.overtime ? MATCH_SECONDS + (GOLDEN_GOAL_SECONDS - state.clock) : MATCH_SECONDS - state.clock;
  }

  function pushEvent(text) {
    const minute = Math.floor(elapsedSeconds() / 60) + 1;
    const last = state.events[state.events.length - 1];
    if (last && last.text === text) return; // never repeat the same line twice running
    state.events.push({ minute, text });
    if (state.events.length > 5) state.events.shift();
  }

  function setDifficulty(name) {
    state.difficulty = name === 'amateur' ? 'amateur' : 'pro';
  }

  function allPlayers() {
    return state.players;
  }

  function teamPlayers(teamId) {
    return state.players.filter((p) => p.team === teamId);
  }

  function goalFor(teamId) {
    return goalCentre(teamId);
  }

  function placeForKickoff(teamWithBall) {
    for (const p of state.players) {
      const pos = anchorPosition(p.team, p.anchor);
      p.x = pos.x;
      p.y = pos.y;
      p.vx = 0;
      p.vy = 0;
      p.faceX = TEAMS[p.team].attacksRight ? 1 : -1;
      p.faceY = 0;
    }
    const centre = { x: PITCH.x + PITCH.width / 2, y: PITCH.y + PITCH.height / 2 };
    const taker = teamPlayers(teamWithBall).find((p) => p.role === 'FW') ?? teamPlayers(teamWithBall)[0];
    taker.x = centre.x - (TEAMS[teamWithBall].attacksRight ? 26 : -26);
    taker.y = centre.y;
    state.ball.x = centre.x;
    state.ball.y = centre.y;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    state.ball.owner = taker;
    state.ball.status = BALL_HELD;
    state.ball.lastTouch = teamWithBall;
    state.possession = teamWithBall;
    state.tackleGrace = 1.0; // the kick-off taker gets a moment to move
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = KICKOFF_PAUSE;
    pickControlled();
  }

  function pickControlled() {
    const home = teamPlayers(0);
    const ball = state.ball;
    let best = null;
    let bestDist = Infinity;
    for (const p of home) {
      if (p.role === 'GK') continue;
      // The carrier is always the controlled player when we have the ball.
      if (ball.owner === p) {
        best = p;
        break;
      }
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    if (best) {
      for (const p of home) p.controlled = false;
      best.controlled = true;
      state.controlledId = best.id;
    }
  }

  function controlledPlayer() {
    return state.players.find((p) => p.id === state.controlledId) ?? null;
  }

  function spawnConfetti(teamId) {
    const goal = goalFor(teamId);
    const colours = [TEAMS[teamId].kit, TEAMS[teamId].trim, '#ffffff', '#ffd23f'];
    for (let i = 0; i < 90; i += 1) {
      state.confetti.push({
        x: goal.x + (state.random.next() - 0.5) * 160,
        y: goal.y + (state.random.next() - 0.5) * 120,
        vx: (state.random.next() - 0.5) * 260,
        vy: -state.random.range(60, 260),
        life: state.random.range(0.8, 1.8),
        colour: colours[i % colours.length],
        size: state.random.range(3, 7),
      });
    }
  }

  function startCelebration(teamId, scorer) {
    state.score[teamId] += 1;
    state.celebrationTeam = teamId;
    state.lastScorer = scorer;
    state.phase = PHASE_CELEBRATION;
    state.phaseTimer = CELEBRATION_SECONDS;
    state.crowd = 1;
    state.crowdTarget = 0.9;
    spawnConfetti(teamId);
    state.ball.status = BALL_DEAD;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    pushEvent(`GOAL — ${TEAMS[teamId].name} ${state.score[0]}–${state.score[1]}`);
    if (state.overtime) state.goldenGoalDecided = true; // golden goal: the match ends here
    return EVENT_GOAL;
  }

  function startRestart(kind, taker, x, y) {
    state.restartLabel = kind;
    state.restartSpot = { x, y };
    state.phase = PHASE_RESTART;
    state.phaseTimer = RESTART_SECONDS;
    state.ball.x = x;
    state.ball.y = y;
    state.ball.z = 0;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.vz = 0;
    state.ball.owner = null;
    state.ball.status = BALL_DEAD;
    const takerPlayer = teamPlayers(taker).find((p) => p.role === 'FW') ?? teamPlayers(taker)[0];
    takerPlayer.x = x + (TEAMS[taker].attacksRight ? -24 : 24);
    takerPlayer.y = y;
    takerPlayer.vx = 0;
    takerPlayer.vy = 0;
  }

  function movePlayer(p, move, sprint, dt, hustle, pace) {
    const tired = p.stamina < PLAYER.tiredBelow;
    let speed = PLAYER.baseSpeed * (0.7 + 0.3 * (p.stamina / 100)) * (pace ?? 1);
    if (hustle) speed *= 1.15; // pressing a carrier gets a step on them
    if (sprint && !tired && (move.x !== 0 || move.y !== 0)) {
      speed *= PLAYER.sprintMultiplier;
      p.stamina = Math.max(0, p.stamina - PLAYER.staminaDrain * dt);
    } else {
      p.stamina = Math.min(100, p.stamina + PLAYER.staminaRegen * dt);
    }
    if (state.ball.owner === p) speed *= 0.93; // dribbling is a touch slower
    p.vx += move.x * PLAYER.accel * dt;
    p.vy += move.y * PLAYER.accel * dt;
    const v = Math.hypot(p.vx, p.vy);
    if (v > speed) {
      p.vx = (p.vx / v) * speed;
      p.vy = (p.vy / v) * speed;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const keep = Math.pow(PLAYER.friction, dt * 60);
    p.vx *= keep;
    p.vy *= keep;
    p.x = Math.max(PITCH.x + PLAYER.radius, Math.min(PITCH.x + PITCH.width - PLAYER.radius, p.x));
    p.y = Math.max(PITCH.y + PLAYER.radius, Math.min(PITCH.y + PITCH.height - PLAYER.radius, p.y));
    if (move.x !== 0 || move.y !== 0) {
      const len = Math.hypot(move.x, move.y);
      p.faceX = move.x / len;
      p.faceY = move.y / len;
    }
  }

  function passBall(from, targetPoint, receiver) {
    if (state.ball.owner !== from) return false;
    if (from.passCooldown > 0) return false; // a first touch, not a hot potato
    const dx = targetPoint.x - from.x;
    const dy = targetPoint.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 12) return false;
    const speed = Math.min(PLAYER.passSpeed, 320 + dist * 0.9);
    state.ball.owner = null;
    state.ball.status = BALL_FREE;
    state.ball.vx = (dx / dist) * speed;
    state.ball.vy = (dy / dist) * speed;
    state.ball.vz = 0;
    state.ball.lastTouch = from.team;
    state.ball.intendedReceiver = receiver ?? null;
    state.stats[from.team].passes += 1;
    state.possession = from.team;
    from.passCooldown = 0.7;
    return true;
  }

  /** Pass to the best teammate in `direction` (or toward `point` when given). */
  function doPass(from, direction, point) {
    const mates = teamPlayers(from.team).filter((p) => p !== from && p.role !== 'GK');
    if (mates.length === 0) return false;
    let best = null;
    let bestScore = -Infinity;
    let bestPlayer = null;
    for (const m of mates) {
      const dx = m.x - from.x;
      const dy = m.y - from.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 20) continue;
      // Lead the receiver: aim where they will be, not where they are.
      const leadX = m.x + m.vx * PLAYER.passLead;
      const leadY = m.y + m.vy * PLAYER.passLead;
      let score = 0;
      if (point) {
        score = -Math.hypot(leadX - point.x, leadY - point.y);
      } else {
        const dot = (dx * direction.x + dy * direction.y) / dist;
        // Prefer forward, open, mid-range passes.
        const forward = TEAMS[from.team].attacksRight ? dx : -dx;
        score = dot * 120 + forward * 0.35 - Math.abs(dist - 220) * 0.25;
      }
      if (score > bestScore) {
        bestScore = score;
        best = { x: leadX, y: leadY };
        bestPlayer = m;
      }
    }
    if (!best) return false;
    return passBall(from, best, bestPlayer);
  }

  /** A shot at the opposing goal. `power` 0..1 charges speed and lift; `aimY` picks the corner. */
  function doShoot(from, power, aimY) {
    if (state.ball.owner !== from) return false;
    const goal = goalFor(from.team);
    const cy = PITCH.y + PITCH.height / 2;
    const targetY = aimY ?? cy + (state.random.next() - 0.5) * GOAL.mouth * 0.7;
    const dx = goal.x - from.x;
    const dy = targetY - from.y;
    const dist = Math.hypot(dx, dy);
    const speed = 430 + 430 * power;
    state.ball.owner = null;
    state.ball.status = BALL_FREE;
    state.ball.vx = (dx / dist) * speed;
    state.ball.vy = (dy / dist) * speed;
    state.ball.vz = 300 * power + 60;
    state.ball.intendedReceiver = null;
    state.ball.lastTouch = from.team;
    state.stats[from.team].shots += 1;
    state.possession = from.team;
    return true;
  }

  function tryTrap(p) {
    const ball = state.ball;
    if (ball.status !== BALL_FREE || ball.z > 46) return;
    const d = Math.hypot(p.x - ball.x, p.y - ball.y);
    const reach = 22;
    if (d > PLAYER.radius + BALL.radius + reach * 0.4) return;
    const speed = Math.hypot(ball.vx, ball.vy);
    const intended = ball.intendedReceiver === p && speed < 560;
    if (p.role === 'GK' && speed > 420 && !intended) {
      // A hard shot is never caught clean: only a ball right at the keeper's
      // body is stopped, and it is parried away from the goal he defends,
      // live for the rebound.
      if (d <= PLAYER.radius + BALL.radius + 2 && ball.z < 30) {
        const goal = defendGoalCentre(p.team);
        const gx = ball.x - goal.x;
        const gy = ball.y - goal.y;
        const gl = Math.hypot(gx, gy) || 1;
        ball.vx = (gx / gl) * 380 + (state.random.next() - 0.5) * 140;
        ball.vy = (gy / gl) * 380 + (state.random.next() - 0.5) * 140;
        ball.vz = 120;
        state.message = `${p.name} parries it away!`;
      }
      return;
    }
    const gkSave = p.role === 'GK' && speed < 760;
    if (speed < BALL.trapSpeed || gkSave || intended) {
      ball.owner = p;
      ball.status = BALL_HELD;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.z = 0;
      ball.intendedReceiver = null;
      ball.lastTouch = p.team;
      state.possession = p.team;
      // A first touch before the next pass — except a keeper, who rolls it
      // out at once instead of standing on his line to be tackled.
      p.passCooldown = p.role === 'GK' ? 0 : 0.45;
      if (gkSave && speed > BALL.trapSpeed) {
        state.message = `${p.name} saves it!`;
        pushEvent(`${p.name} saves it!`);
      }
    } else if (speed < 520) {
      // A hard pass the receiver mistimes: cushion it and it stays loose nearby.
      ball.vx *= 0.35;
      ball.vy *= 0.35;
    }
  }

  function tryTackles(dt) {
    const carrier = state.ball.owner;
    if (!carrier) return;
    if (state.tackleGrace > 0) return;
    for (const p of state.players) {
      if (p.team === carrier.team) continue;
      p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
      const d = Math.hypot(p.x - carrier.x, p.y - carrier.y);
      if (d < PLAYER.tackleRange && p.tackleCooldown <= 0) {
        p.tackleTimer += dt;
        if (p.tackleTimer > 0.4) {
          // The ball comes loose near the tackle, at a speed anyone nearby
          // can chase — never a rocket at the goalmouth. It pops back toward
          // the middle, so a tackle in the box does not leave the ball
          // sitting there for the next shot.
          const centreX = PITCH.x + PITCH.width / 2;
          const toCentre = centreX - state.ball.x;
          const goalX = TEAMS[p.team].attacksRight ? PITCH.x + PITCH.width : PITCH.x;
          const nearMouth =
            Math.abs(state.ball.x - goalX) < 80 &&
            Math.abs(state.ball.y - (PITCH.y + PITCH.height / 2)) < GOAL.mouth;
          state.ball.owner = null;
          state.ball.status = BALL_FREE;
          if (nearMouth) {
            state.ball.vx = (state.random.next() - 0.5) * 120;
            state.ball.vy = (state.random.next() < 0.5 ? -1 : 1) * 220;
          } else {
            state.ball.vx = Math.sign(toCentre || 1) * 130 + p.vx * 0.3 + (state.random.next() - 0.5) * 80;
            state.ball.vy = p.vy * 0.5 + (state.random.next() - 0.5) * 240;
          }
          state.ball.vz = 0;
          state.ball.lastTouch = p.team;
          state.stats[p.team].tackles += 1;
          p.tackleTimer = 0;
          p.tackleCooldown = PLAYER.tackleCooldown;
          state.message = `${p.name} wins it back!`;
          pushEvent(`${p.name} wins it back!`);
        }
      } else {
        p.tackleTimer = 0;
      }
    }
  }

  function updateBall(dt) {
    const ball = state.ball;
    if (ball.status === BALL_HELD && ball.owner) {
      ball.x = ball.owner.x + ball.owner.faceX * BALL.dribbleOffset;
      ball.y = ball.owner.y + ball.owner.faceY * BALL.dribbleOffset;
      // A held ball never sits past the goal line: the owner may face out of
      // the pitch, but the ball stays a pixel inside it, so releasing it
      // there can never count as a goal by itself.
      ball.x = Math.max(PITCH.x + BALL.radius + 1, Math.min(PITCH.x + PITCH.width - BALL.radius - 1, ball.x));
      ball.y = Math.max(PITCH.y + BALL.radius + 1, Math.min(PITCH.y + PITCH.height - BALL.radius - 1, ball.y));
      ball.z = 0;
      return EVENT_NONE;
    }
    if (ball.status !== BALL_FREE) return EVENT_NONE;
    const ev = stepBall(ball, dt);
    if (ev === EVENT_GOAL_HOME) return startCelebration(0, ball.lastTouch === 0 ? 'Foxes' : 'Herons');
    if (ev === EVENT_GOAL_AWAY) return startCelebration(1, ball.lastTouch === 1 ? 'Herons' : 'Foxes');
    if (ev & EVENT_OUT) {
      const edge =
        ev & 16 ? 'top' : ev & 32 ? 'bottom' : ev & 64 ? 'left' : 'right';
      const spot = restartSpot(edge, ball.lastTouch, ball.x, ball.y);
      startRestart(spot.kind, spot.taker, spot.x, spot.y);
      return EVENT_WHISTLE;
    }
    if (ev & EVENT_POST) {
      state.message = 'Off the woodwork!';
      pushEvent('Off the woodwork!');
    }
    return EVENT_NONE;
  }

  function updateCrowd(dt) {
    const ball = state.ball;
    const attackingThird =
      (ball.x > PITCH.x + PITCH.width * 0.66 && ball.lastTouch === 0) ||
      (ball.x < PITCH.x + PITCH.width * 0.34 && ball.lastTouch === 1);
    const shotFlying = ball.status === BALL_FREE && Math.hypot(ball.vx, ball.vy) > 480;
    state.crowdTarget = state.phase === PHASE_CELEBRATION ? 1 : attackingThird || shotFlying ? 0.75 : 0.3;
    state.crowd += (state.crowdTarget - state.crowd) * Math.min(1, dt * 1.5);
    for (let i = state.confetti.length - 1; i >= 0; i -= 1) {
      const c = state.confetti[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 300 * dt;
      c.life -= dt;
      if (c.life <= 0) state.confetti.splice(i, 1);
    }
  }

  function reset() {
    state.players = [];
    TEAMS.forEach((teamDef) => {
      teamDef.players.forEach((spec, i) => state.players.push(makePlayer(teamDef, spec, i)));
    });
    state.score = [0, 0];
    state.clock = MATCH_SECONDS;
    state.possessionTime = [0, 0];
    state.stats = [
      { shots: 0, passes: 0, tackles: 0 },
      { shots: 0, passes: 0, tackles: 0 },
    ];
    state.lastScorer = null;
    state.message = '';
    state.confetti = [];
    state.crowd = 0.25;
    state.crowdTarget = 0.25;
    state.kickoffTeam = 0;
    state.overtime = false;
    state.goldenGoalDecided = false;
    state.events = [];
    placeForKickoff(0);
  }

  /**
   * Advance the match one fixed step. `human` is the human player's steering
   * and intent for this step: { move, sprint, pass, passPoint, shoot } where
   * pass/shoot are one-shot intents consumed here. Returns an event flag.
   */
  function step(dt, human) {
    let event = EVENT_NONE;
    if (state.phase === PHASE_FULL_TIME) return event;

    if (state.phase === PHASE_CELEBRATION || state.phase === PHASE_RESTART || state.phase === PHASE_KICKOFF) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        if (state.phase === PHASE_CELEBRATION) {
          if (state.goldenGoalDecided) {
            state.phase = PHASE_FULL_TIME;
            state.phaseTimer = 0;
            return EVENT_FULL_TIME;
          }
          placeForKickoff(state.celebrationTeam === 0 ? 1 : 0);
        } else if (state.phase === PHASE_RESTART) {
          state.phase = PHASE_PLAY;
          state.ball.status = BALL_FREE;
        } else {
          state.phase = PHASE_PLAY;
        }
      }
      // Players still drift to their spots during a dead ball.
      for (const p of state.players) {
        const intent = decideAi(state, p, dt);
        movePlayer(p, intent.move, false, dt, false, intent.pace);
      }
      updateCrowd(dt);
      return event;
    }

    // Clock runs only while the ball is live.
    state.clock -= dt;
    state.tackleGrace = Math.max(0, state.tackleGrace - dt);
    state.possessionTime[state.possession] += dt;
    if (state.clock <= 0) {
      state.clock = 0;
      if (state.score[0] === state.score[1] && !state.overtime) {
        // Tied at full time: golden-goal overtime, next goal wins.
        state.overtime = true;
        state.clock = GOLDEN_GOAL_SECONDS;
        state.message = 'Golden goal — next goal wins!';
        pushEvent('Golden goal — next goal wins!');
        placeForKickoff(0);
        return EVENT_WHISTLE;
      }
      state.phase = PHASE_FULL_TIME;
      state.phaseTimer = 0;
      return EVENT_FULL_TIME;
    }

    const humanPlayer = controlledPlayer();
    for (const p of state.players) {
      p.passCooldown = Math.max(0, p.passCooldown - dt);
      let intent;
      if (p === humanPlayer) {
        intent = { move: human.move, sprint: human.sprint };
        if (human.pass) {
          if (doPass(p, human.passDirection ?? human.move, human.passPoint)) event |= EVENT_KICK;
        }
        if (human.shoot) {
          if (doShoot(p, human.shoot.power, human.shoot.aimY)) event |= EVENT_KICK;
        }
      } else {
        intent = decideAi(state, p, dt);
        if (intent.pass && state.ball.owner === p) {
          if (doPass(p, intent.passDirection, null)) event |= EVENT_KICK;
        }
        if (intent.shoot && state.ball.owner === p) {
          if (doShoot(p, intent.shootPower, intent.shootAimY)) event |= EVENT_KICK;
        }
      }
      movePlayer(p, intent.move, intent.sprint, dt, intent.hustle, intent.pace);
    }

    const ballEvent = updateBall(dt);
    event |= ballEvent;
    if (state.phase !== PHASE_PLAY) return event; // a goal or restart interrupted play
    for (const p of state.players) tryTrap(p);
    tryTackles(dt);
    if (state.ball.owner) pickControlled();
    updateCrowd(dt);
    return event;
  }

  reset();

  return {
    state,
    reset,
    step,
    doPass,
    doShoot,
    setDifficulty,
    controlledPlayer,
    teamPlayers,
    goalFor,
    placeForKickoff,
  };
}
