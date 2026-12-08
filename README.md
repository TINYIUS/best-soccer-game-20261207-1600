# Foxes vs Herons — Makefun Cup Soccer

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/TINYIUS/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/TINYIUS/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

A make.fun entry for `best-soccer-game-20261207-1600`: "Make the best soccer game". A five-a-side soccer match under the lights: the Ember Foxes against the Azure Herons, two real minutes on the clock, one winner.

## How to play

Open `game/index.html` in a desktop browser (or serve `game/` with any
static server). No network is needed: every script, sound and pixel is in
`game/` or synthesised at run time.

- **Move** — WASD or the arrow keys. You control the ringed player; the
  game switches you to the Fox nearest the ball.
- **Pass** — Space, or left-click a spot on the pitch to pass toward it.
  **Double-tap Space** (or double-click) plays a through ball into the
  space ahead of your furthest-forward teammate.
- **Shoot** — hold J (or hold right-click) to charge, release to shoot.
  Aim with the mouse: the shot goes toward the goal at the mouse's height,
  so place it in a corner to beat the keeper.
- **Sprint** — Shift. Sprinting drains stamina (the arc around your player);
  tired players run slower until they recover.
- **Difficulty** — press 1 for Amateur or 2 for Pro on the title screen:
  Amateur slows the AI down and makes the keepers shakier.
- **Pause** — P or Esc. **Mute** — M. **Start / play again** — Enter or click.

## The match

- 5 v 5 with goalkeepers, a 2:00 clock that ends the match, and a full-time
  screen with the result and match stats (shots, passes, tackles, possession).
  Tied at full time? Golden-goal overtime: the next goal wins.
- Passing to a teammate's run, through balls into space, charged shots that
  rise, tackles that win the ball back, and keepers who read a shot, parry it
  away, or catch the soft ones.
- AI teammates spread out and support; opponents press the carrier, mark up
  and cut the lanes; keepers hold their line and come out to cut the angle.
  A team that is losing late pushes everyone upfield and chases the game.
- Throw-ins, goal kicks and corners when the ball leaves the pitch; a kick-off
  after every goal with a short celebration, confetti and a crowd that bounces
  when the ball is near the goal and erupts when it crosses the line.
- A match-events feed (goals, saves, tackles, woodwork) with the minute, and
  a live shot count on the scoreboard.
- Floodlights, waving flags and club banners over the stands, a centre-circle
  cup logo, corner flags, kit collars and socks, and a ball with a spinning
  pentagon pattern and a motion trail on hard shots.
- Sounds are synthesised with WebAudio (whistle, kicks, crowd): no audio files.
- `?seed=N` fixes the match's randomness; `?shot=start|play|goal|end`
  stages a scene for screenshots.

## Files

- `game/index.html` — the page; `game/src/` holds one job per file:
  `config.js` (tuning, teams, colours), `random.js` (seeded randomness),
  `audio.js` (synthesised sound), `input.js` (keyboard and mouse),
  `physics.js` (ball, posts, goals, restarts), `ai.js` (teammates,
  opponents, keepers), `world.js` (the match: score, clock, stamina,
  tackles, stats), `render.js` (stadium, pitch, players, scoreboard,
  screens), `shots.js` (staged screenshot scenes), `main.js` (boot and loop).
- `screenshots/` — four real renders of the game in a browser.
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json`.

Built for the make.fun best-soccer-game-20261207-1600 bounty. Original
teams, names, art and sounds; no commercial game is copied.
