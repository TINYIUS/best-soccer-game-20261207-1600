// Every tuning number, colour and team in one place. The pitch is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule
// below depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

/** The pitch rectangle, inside the stands. Goals sit on its left/right edges. */
export const PITCH = { x: 96, y: 118, width: 1088, height: 484 };
export const GOAL = { mouth: 132, depth: 26, post: 5, crossbar: 34 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match lasts two real minutes; the clock counts down to full time. */
export const MATCH_SECONDS = 120;
/** Golden-goal overtime when the match is tied at full time: next goal wins. */
export const GOLDEN_GOAL_SECONDS = 60;
/** Seconds the GOAL! banner and crowd celebration last before the kick-off. */
export const CELEBRATION_SECONDS = 2.6;
/** Seconds the ball sits dead for a throw-in / goal kick / corner before play resumes. */
export const RESTART_SECONDS = 1.2;

export const BALL = {
  radius: 9,
  friction: 0.985,
  airFriction: 0.992,
  maxSpeed: 980,
  dribbleOffset: 20,
  trapSpeed: 170,
  gravity: 1500,
};

export const PLAYER = {
  radius: 15,
  baseSpeed: 205,
  sprintMultiplier: 1.38,
  accel: 2400,
  friction: 0.86,
  tackleRange: 34,
  tackleCooldown: 0.9,
  passSpeed: 520,
  passLead: 0.35,
  shootSpeed: 760,
  shootChargeMax: 1.1,
  staminaDrain: 26,
  staminaRegen: 9,
  tiredBelow: 25,
};

export const TEAMS = [
  {
    id: 0,
    name: 'Ember Foxes',
    short: 'FOX',
    kit: '#e8481f',
    kitDark: '#a82c0d',
    trim: '#ffd23f',
    socks: '#7a1d08',
    attacksRight: true,
    players: [
      { role: 'GK', number: 1, name: 'Ash', anchor: [0.06, 0.5] },
      { role: 'DF', number: 2, name: 'Bram', anchor: [0.24, 0.22] },
      { role: 'DF', number: 3, name: 'Cole', anchor: [0.24, 0.78] },
      { role: 'MF', number: 7, name: 'Dune', anchor: [0.44, 0.38] },
      { role: 'FW', number: 9, name: 'Ember', anchor: [0.58, 0.58] },
    ],
  },
  {
    id: 1,
    name: 'Azure Herons',
    short: 'HER',
    kit: '#1f6fe8',
    kitDark: '#0d3d8f',
    trim: '#9fd8ff',
    socks: '#0a2a5e',
    attacksRight: false,
    players: [
      { role: 'GK', number: 1, name: 'Wren', anchor: [0.06, 0.5] },
      { role: 'DF', number: 4, name: 'Kai', anchor: [0.24, 0.22] },
      { role: 'DF', number: 5, name: 'Lark', anchor: [0.24, 0.78] },
      { role: 'MF', number: 8, name: 'Moss', anchor: [0.44, 0.38] },
      { role: 'FW', number: 10, name: 'Nix', anchor: [0.58, 0.58] },
    ],
  },
];

export const PALETTE = {
  backdrop: '#0a140f',
  skyTop: '#0a1a2e',
  skyBottom: '#0d1a12',
  stand: '#16241c',
  standEdge: '#223528',
  pitchA: '#3da35d',
  pitchB: '#379452',
  line: 'rgba(255,255,255,0.85)',
  boardA: '#f4f1e6',
  boardB: '#1d2b22',
  ball: '#f8f8f2',
  ballMark: '#22252b',
  text: '#f2f5ef',
  muted: '#b9c4b2',
  gold: '#ffd23f',
  hud: 'rgba(10, 18, 13, 0.82)',
  hudEdge: 'rgba(255,255,255,0.16)',
  flood: 'rgba(255, 244, 200, 0.55)',
  floodCore: 'rgba(255, 250, 220, 0.9)',
};

/** Difficulty tuning: Amateur is a gentler game (slower AI, shakier keeper),
 * Pro is the v1 behaviour. The title screen switches between them. */
export const DIFFICULTY = {
  amateur: { label: 'AMATEUR', pace: 0.9, keeperError: 150, shootRange: 300, diveDist: 460 },
  pro: { label: 'PRO', pace: 1.0, keeperError: 70, shootRange: 360, diveDist: 560 },
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'foxes-herons.best';
