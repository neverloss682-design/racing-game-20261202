// Input — keyboard plus on-screen pedals the mouse (or a finger) can hold.
// The pedals live in fixed screen spots; render.js draws them from here.

export const PEDALS = {
  left: { x: 92, y: 668, r: 46, label: '◀' },
  right: { x: 200, y: 668, r: 46, label: '▶' },
  brake: { x: 1064, y: 668, r: 46, label: 'BRK' },
  gas: { x: 1180, y: 668, r: 46, label: 'GAS' },
};

export function createInput(canvas) {
  const keys = new Set();
  const pedal = { left: false, right: false, brake: false, gas: false };
  let pedalPointer = null;

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'drift',
  };

  window.addEventListener('keydown', (e) => {
    if (KEYMAP[e.code]) {
      keys.add(KEYMAP[e.code]);
      e.preventDefault();
    }
    if (e.code === 'KeyR') keys.add('restart');
    if (e.code === 'KeyM') keys.add('mute');
    if (e.code === 'KeyP') keys.add('pause');
  });
  window.addEventListener('keyup', (e) => {
    if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]);
  });
  window.addEventListener('blur', () => keys.clear());

  function pedalAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    const sx = (x - rect.left) * (1280 / rect.width);
    const sy = (y - rect.top) * (800 / rect.height);
    for (const name of Object.keys(PEDALS)) {
      const p = PEDALS[name];
      if ((sx - p.x) ** 2 + (sy - p.y) ** 2 <= p.r * p.r) return name;
    }
    return null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    const hit = pedalAt(e.clientX, e.clientY);
    if (hit) {
      pedal[hit] = true;
      pedalPointer = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.pointerId === pedalPointer) {
      for (const k of Object.keys(pedal)) pedal[k] = false;
      pedalPointer = null;
    }
  });
  canvas.addEventListener('pointercancel', () => {
    for (const k of Object.keys(pedal)) pedal[k] = false;
    pedalPointer = null;
  });

  return {
    pedal,
    /** Current driving input for this frame. */
    read() {
      return {
        throttle: keys.has('up') || pedal.gas ? 1 : 0,
        brake: keys.has('down') || pedal.brake ? 1 : 0,
        steer: (keys.has('left') || pedal.left ? -1 : 0) + (keys.has('right') || pedal.right ? 1 : 0),
        drift: keys.has('drift'),
      };
    },
    /** One-shot keys: consumed once by the caller. */
    consume(name) {
      if (keys.has(name)) {
        keys.delete(name);
        return true;
      }
      return false;
    },
  };
}
