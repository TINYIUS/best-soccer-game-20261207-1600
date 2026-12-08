// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title,
// play, paused and full time.
//
// ?seed=N fixes the match's randomness. ?shot=start|play|goal|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { BEST_KEY, PITCH, PLAYER, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import {
  ACTION_CONFIRM,
  ACTION_PASS,
  ACTION_PAUSE,
  ACTION_SHOOT_PRESS,
  ACTION_SHOOT_RELEASE,
  createInput,
} from './input.js';
import { EVENT_FULL_TIME, EVENT_GOAL, EVENT_KICK, EVENT_WHISTLE, PHASE_FULL_TIME, createWorld } from './world.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

/** Exposed for play-testing: the live match state, read-only by convention. */
window.__match = world.state;

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) || '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function resultText() {
  const s = world.state.score;
  return `Foxes ${s[0]} — ${s[1]} Herons`;
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, { shotPower: 0, controlled: null, difficulty: world.state.difficulty });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, (x, y) => renderer.toLogical(x, y));
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let shotCharge = 0;
  let charging = false;
  let human = { move: { x: 0, y: 0 }, sprint: false, pass: false, passPoint: null, shoot: null };
  /** 'amateur' or 'pro'; 1 / 2 on the title screen switches it. */
  let difficulty = 'pro';
  let lastPassAt = 0;
  let overtimeAnnounced = false;

  /** A through ball: into the space ahead of the furthest-forward teammate. */
  function throughPoint() {
    const mates = world.teamPlayers(0).filter((p) => p.role !== 'GK');
    if (mates.length === 0) return null;
    const furthest = mates.reduce((a, b) => (b.x > a.x ? b : a));
    return {
      x: Math.min(furthest.x + 70, PITCH.x + PITCH.width - 30),
      y: furthest.y,
    };
  }

  function setDifficulty(name) {
    difficulty = name;
    world.setDifficulty(name);
    announce(name === 'amateur' ? 'Difficulty: Amateur — a gentler game.' : 'Difficulty: Pro — the full match.');
  }

  window.addEventListener('keydown', (event) => {
    if (screen !== SCREEN_TITLE || event.repeat) return;
    if (event.code === 'Digit1') setDifficulty('amateur');
    else if (event.code === 'Digit2') setDifficulty('pro');
  });

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.setDifficulty(difficulty);
    world.reset();
    input.takeActions(); // the click that started us is not a pass
    shotCharge = 0;
    charging = false;
    overtimeAnnounced = false;
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.whistle(1);
    announce('Kick-off. Ember Foxes against Azure Herons. Two minutes on the clock.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const result = resultText();
    if (!best || world.state.score[0] > world.state.score[1]) saveBest(result);
    best = readBest();
    announce(`Full time. ${result}. Press Enter to play again.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & 32) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
    if (screen === SCREEN_PLAY) {
      if (actions & ACTION_PASS) {
        const now = performance.now();
        const gap = now - lastPassAt;
        lastPassAt = now;
        // Double-tap Space (or double-click) plays a through ball into the
        // space ahead of the furthest-forward teammate; a single tap passes
        // to the best mate in the steering direction, or toward the click.
        human.passPoint = gap < 350 ? throughPoint() : input.takeClickPass();
        human.pass = true;
      }
      if (actions & ACTION_SHOOT_PRESS) {
        charging = true;
        shotCharge = 0;
      }
      if (actions & ACTION_SHOOT_RELEASE && charging) {
        charging = false;
        const me = world.controlledPlayer();
        if (me && world.state.ball.owner === me) {
          const mouse = input.mouse;
          const power = Math.min(1, 0.25 + shotCharge / PLAYER.shootChargeMax);
          human.shoot = { power, aimY: mouse.inside ? mouse.y : undefined };
        }
        shotCharge = 0;
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The title screen shows the teams holding their shape behind the panel.
      world.step(STEP, { move: { x: 0, y: 0 }, sprint: false });
      return;
    }
    human.move = input.move();
    human.sprint = input.sprinting;
    if (charging) shotCharge = Math.min(PLAYER.shootChargeMax, shotCharge + STEP);
    const events = world.step(STEP, human);
    human.pass = false;
    human.passPoint = null;
    human.shoot = null;
    if (world.state.overtime && !overtimeAnnounced) {
      overtimeAnnounced = true;
      audio.whistle(2);
      announce('Golden goal — next goal wins!');
    }
    if (events & EVENT_GOAL) {
      audio.goalCheer();
      const scorer = world.state.celebrationTeam === 0 ? 'Ember Foxes' : 'Azure Herons';
      announce(`Goal! ${scorer} score. ${resultText()}.`);
    } else if (events & EVENT_KICK) {
      audio.kick(0.5);
    } else if (events & EVENT_WHISTLE) {
      audio.whistle(1);
    } else if (events & EVENT_FULL_TIME) {
      audio.whistle(3);
      endGame();
    }
    if (world.state.phase === PHASE_FULL_TIME && screen === SCREEN_PLAY) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const extras = {
      shotPower: charging ? Math.min(1, 0.25 + shotCharge / PLAYER.shootChargeMax) : 0,
      controlled: world.controlledPlayer(),
      difficulty,
    };
    renderer.draw(world.state, screen, best, extras);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
  });

  announce('Foxes versus Herons. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
