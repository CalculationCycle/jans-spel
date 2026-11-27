// Två spelarplatser. Plats 0 = blå nalle, plats 1 = röd nalle.
// Handkontroller delas ut i den ordning de trycker på en knapp.
// Tangentbord är reserv: WASD + mellanslag (blå), piltangenter + Enter (röd).
// Foto: Y på handkontrollen, F (blå) eller P (röd) på tangentbordet.

const DEADZONE = 0.2;

const KEYS = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', photo: 'KeyF' },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', jump: 'Enter', photo: 'KeyP' },
];

const held = new Set();
addEventListener('keydown', (e) => {
  held.add(e.code);
  if (KEYS.some((k) => Object.values(k).includes(e.code))) e.preventDefault();
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());

// padIndex per plats, eller null om ingen handkontroll sitter där.
const padOfSlot = [null, null];

function livePads() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  return Array.from(pads).filter((p) => p && p.connected);
}

function anyButton(pad) {
  return pad.buttons.some((b) => b.pressed);
}

/** Läs av båda platserna. Returnerar [{active, x, y, jump, source}, ...]. */
export function pollInput() {
  const pads = livePads();

  // Släpp platser vars kontroll har kopplats ur.
  for (let s = 0; s < 2; s++) {
    if (padOfSlot[s] !== null && !pads.some((p) => p.index === padOfSlot[s])) padOfSlot[s] = null;
  }
  // Ge nya kontroller som trycker på en knapp första lediga plats.
  for (const pad of pads) {
    if (padOfSlot.includes(pad.index) || !anyButton(pad)) continue;
    const free = padOfSlot.indexOf(null);
    if (free !== -1) padOfSlot[free] = pad.index;
  }

  return [0, 1].map((s) => {
    let x = 0, y = 0, jump = false, photo = false, source = null;

    const pad = pads.find((p) => p.index === padOfSlot[s]);
    if (pad) {
      source = 'pad';
      x = pad.axes[0] ?? 0;
      y = pad.axes[1] ?? 0;
      if (Math.hypot(x, y) < DEADZONE) { x = 0; y = 0; }
      // Styrkors (standardlayout: 12 upp, 13 ner, 14 vänster, 15 höger)
      const b = (i) => pad.buttons[i]?.pressed;
      if (b(14)) x = -1;
      if (b(15)) x = 1;
      if (b(12)) y = -1;
      if (b(13)) y = 1;
      jump = !!b(0);
      photo = !!b(3); // Y / triangel
    }

    const k = KEYS[s];
    const kx = (held.has(k.right) ? 1 : 0) - (held.has(k.left) ? 1 : 0);
    const ky = (held.has(k.down) ? 1 : 0) - (held.has(k.up) ? 1 : 0);
    const kj = held.has(k.jump);
    const kp = held.has(k.photo);
    if (kx || ky || kj || kp) {
      source ??= 'keys';
      if (kx || ky) { x = kx; y = ky; }
      jump = jump || kj;
      photo = photo || kp;
    }

    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    return { active: source !== null, x, y, jump, photo, source };
  });
}
