// Två spelarplatser. Handkontroller delas ut i den ordning de trycker på en knapp.
// Tangentbord är reserv: WASD-sidan för spelare 1, piltangenterna för spelare 2.
//
// Chaufför:  vänster spak styr, RT eller A gasar, LT bromsar/backar, B byter buss.
// Bussvärd:  vänster spak går, A hjälper passagerare, X ger klartecken.
// Chaufför:  LB/RB blinkar vänster/höger, X tutar.
// Båda:      Y fotar, Start (håll in) byter roll.

const DEADZONE = 0.15;

const KEYS = [
  { gas: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', confirm: 'Space', back: 'KeyQ', photo: 'KeyF', bell: 'KeyR', swap: 'KeyE', blinkL: 'KeyZ', blinkR: 'KeyX', horn: 'KeyH', map: 'KeyM' },
  { gas: 'ArrowUp', brake: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', confirm: 'Enter', back: 'Backspace', photo: 'KeyP', bell: 'KeyL', swap: 'KeyO', blinkL: 'Comma', blinkR: 'Period', horn: 'KeyK', map: 'KeyB' },
];

const held = new Set();
addEventListener('keydown', (e) => {
  held.add(e.code);
  if (KEYS.some((k) => Object.values(k).includes(e.code))) e.preventDefault();
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());

const padOfSlot = [null, null];
// Kom ihåg mellan omladdningar vilken handkontroll som hör till vilken spelare.
const SAVED = 'jans-spel-kontroller';
let remembered = [null, null];
try { remembered = JSON.parse(localStorage.getItem(SAVED)) ?? remembered; } catch { /* inget sparat */ }
const keysJoined = [false, false];

function livePads() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  return Array.from(pads).filter((p) => p && p.connected);
}

export function pollInput() {
  const pads = livePads();
  for (let s = 0; s < 2; s++) {
    if (padOfSlot[s] !== null && !pads.some((p) => p.index === padOfSlot[s])) padOfSlot[s] = null;
  }
  for (const pad of pads) {
    if (padOfSlot.includes(pad.index) || !pad.buttons.some((b) => b.pressed)) continue;
    // Samma kontroll hamnar på samma plats som förra gången, om den platsen är ledig.
    const before = remembered.indexOf(pad.index);
    const free = before !== -1 && padOfSlot[before] === null ? before : padOfSlot.indexOf(null);
    if (free === -1) continue;
    padOfSlot[free] = pad.index;
    remembered = remembered.map((i) => (i === pad.index ? null : i));
    remembered[free] = pad.index;
    try { localStorage.setItem(SAVED, JSON.stringify(remembered)); } catch { /* privat läge */ }
  }

  return [0, 1].map((s) => {
    const out = { active: false, source: null, steer: 0, moveY: 0, gas: 0, brake: 0, confirm: false, back: false, photo: false, bell: false, swap: false, blinkL: false, blinkR: false, horn: false, map: false };

    const pad = pads.find((p) => p.index === padOfSlot[s]);
    if (pad) {
      out.source = 'pad';
      const b = (i) => !!pad.buttons[i]?.pressed;
      const v = (i) => pad.buttons[i]?.value ?? 0;
      let x = pad.axes[0] ?? 0;
      x = Math.abs(x) < DEADZONE ? 0 : (x - Math.sign(x) * DEADZONE) / (1 - DEADZONE);
      if (b(14)) x = -1;
      if (b(15)) x = 1;
      out.steer = x;
      out.gas = Math.max(v(7), b(0) ? 1 : 0);
      out.brake = v(6);
      let y = pad.axes[1] ?? 0;
      y = Math.abs(y) < DEADZONE ? 0 : (y - Math.sign(y) * DEADZONE) / (1 - DEADZONE);
      if (b(12)) y = -1;
      if (b(13)) y = 1;
      out.moveY = y;
      out.confirm = b(0);
      out.back = b(1);
      out.bell = b(2);
      out.horn = b(2) || b(10); // X eller tryck på vänster spak
      out.photo = b(3);
      out.swap = b(9); // Start (hålls in en stund, se main)
      out.nonStandard = pad.mapping !== 'standard';
      out.map = b(8) && !b(9); // Back/Select ensam: stor karta
      out.blinkL = b(4);
      out.blinkR = b(5);
    }

    const k = KEYS[s];
    const on = (name) => held.has(k[name]);
    if (Object.values(k).some((code) => held.has(code))) keysJoined[s] = true;
    if (keysJoined[s]) {
      out.source ??= 'keys';
      const kx = (on('right') ? 1 : 0) - (on('left') ? 1 : 0);
      if (kx) out.steer = kx;
      if (on('gas')) out.gas = 1;
      if (on('brake')) out.brake = 1;
      const ky = (on('brake') ? 1 : 0) - (on('gas') ? 1 : 0);
      if (ky) out.moveY = ky;
      out.confirm ||= on('confirm');
      out.bell ||= on('bell');
      out.swap ||= on('swap');
      out.back ||= on('back');
      out.horn ||= on('horn');
      out.map ||= on('map');
      out.blinkL ||= on('blinkL');
      out.blinkR ||= on('blinkR');
      out.photo ||= on('photo');
    }

    out.active = out.source !== null;
    return out;
  });
}

/** Sant när Back + Start hålls in på någon handkontroll (laddar om sidan). */
/** Sant om någon knapp på någon handkontroll är nedtryckt (används för att väcka ljudet). */
export function anyPadButton() {
  return livePads().some((p) => p.buttons.some((b) => b.pressed));
}

export function reloadHeld() {
  return livePads().some((p) => p.buttons[8]?.pressed && p.buttons[9]?.pressed);
}
