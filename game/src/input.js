// input.js — keyboard and mouse, turned into one small intent object per
// frame: a move direction, sprint, and edge-triggered pass / shoot / restart.
// The same shape is what the autopilot in ai.js returns, so staged shots
// and real players drive the same rules.
const KEY_MOVES = {
  KeyW: { x: 0, y: -1 },
  ArrowUp: { x: 0, y: -1 },
  KeyS: { x: 0, y: 1 },
  ArrowDown: { x: 0, y: 1 },
  KeyA: { x: -1, y: 0 },
  ArrowLeft: { x: -1, y: 0 },
  KeyD: { x: 1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

/** Fresh intent: nothing pressed, standing still. */
export function emptyIntent() {
  return { moveX: 0, moveY: 0, sprint: false, pass: false, shoot: false, restart: false, aimX: 0, aimY: 0 };
}

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  let mouseAim = null;
  let mouseClick = null;

  const onKeyDown = (event) => {
    if (event.repeat) return;
    held.add(event.code);
    pressed.add(event.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  };
  const onKeyUp = (event) => held.delete(event.code);
  const onBlur = () => { held.clear(); pressed.clear(); };
  const onMouseMove = (event) => {
    const rect = canvas.getBoundingClientRect();
    mouseAim = {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
  };
  const onMouseDown = (event) => {
    onMouseMove(event);
    mouseClick = mouseAim;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);

  function readIntent() {
    const intent = emptyIntent();
    for (const code of held) {
      const move = KEY_MOVES[code];
      if (move) {
        intent.moveX += move.x;
        intent.moveY += move.y;
      }
    }
    if (intent.moveX !== 0 || intent.moveY !== 0) {
      const length = Math.hypot(intent.moveX, intent.moveY);
      intent.moveX /= length;
      intent.moveY /= length;
    }
    intent.sprint = held.has('ShiftLeft') || held.has('ShiftRight');
    intent.pass = pressed.has('Space');
    intent.shoot = pressed.has('KeyJ') || pressed.has('KeyK');
    intent.restart = pressed.has('KeyR');
    intent.aimX = (held.has('ArrowLeft') || held.has('KeyA')) ? -1 : (held.has('ArrowRight') || held.has('KeyD')) ? 1 : 0;
    intent.aimY = (held.has('ArrowUp') || held.has('KeyW')) ? -1 : (held.has('ArrowDown') || held.has('KeyS')) ? 1 : 0;
    pressed.clear();
    return intent;
  }

  /** Where the mouse last pointed on the pitch (canvas coordinates), or null. */
  function takeMouseClick() {
    const click = mouseClick;
    mouseClick = null;
    return click;
  }

  function mousePosition() {
    return mouseAim;
  }

  return { readIntent, takeMouseClick, mousePosition };
}
