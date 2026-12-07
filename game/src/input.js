// Keyboard and mouse input. Held keys give a steering vector; one-shot presses
// (confirm, pause, pass, shoot) are queued as bit flags and taken once by the
// loop, so a press between two frames is never lost and never counted twice.
// The mouse position is tracked in logical pitch coordinates for aiming.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_PASS = 4;
export const ACTION_SHOOT_PRESS = 8;
export const ACTION_SHOOT_RELEASE = 16;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const PASS = new Set(['Space']);
const SHOOT = new Set(['KeyJ', 'KeyX', 'KeyK']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas, toLogical) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let shootHeld = false;
  let actions = 0;
  let mouse = { x: 640, y: 360, inside: false };
  let clickPass = null;

  function onKeyDown(event) {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (SPRINT.has(event.code)) sprint = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (PASS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (SHOOT.has(event.code)) {
      if (!event.repeat) {
        shootHeld = true;
        actions |= ACTION_SHOOT_PRESS;
      }
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= 32;
    } else return;
    event.preventDefault();
  }

  function onKeyUp(event) {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
    else if (SHOOT.has(event.code)) {
      shootHeld = false;
      actions |= ACTION_SHOOT_RELEASE;
    }
  }

  function clearKeys() {
    up = down = left = right = sprint = false;
    shootHeld = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearKeys);

  canvas.addEventListener('pointermove', (event) => {
    mouse = { ...toLogical(event.clientX, event.clientY), inside: true };
  });
  canvas.addEventListener('pointerleave', () => {
    mouse.inside = false;
  });
  canvas.addEventListener('pointerdown', (event) => {
    const p = toLogical(event.clientX, event.clientY);
    mouse = { ...p, inside: true };
    if (event.button === 0) {
      // Left click: pass toward the clicked spot.
      clickPass = p;
      actions |= ACTION_PASS;
    } else if (event.button === 2) {
      // Right click: start a charged shot toward the clicked spot.
      shootHeld = true;
      actions |= ACTION_SHOOT_PRESS;
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (event.button === 2) {
      shootHeld = false;
      actions |= ACTION_SHOOT_RELEASE;
    }
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Normalised steering vector from the held movement keys. */
    move() {
      const x = (right ? 1 : 0) - (left ? 1 : 0);
      const y = (down ? 1 : 0) - (up ? 1 : 0);
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    get sprinting() {
      return sprint;
    },
    get shootHeld() {
      return shootHeld;
    },
    get mouse() {
      return mouse;
    },
    /** The point the last left-click asked to pass toward, if any. */
    takeClickPass() {
      const p = clickPass;
      clickPass = null;
      return p;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
