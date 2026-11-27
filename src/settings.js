// Inställningar: skriv in familjekoden med handkontrollen (eller ett riktigt tangentbord).
import { getCode, setCode, checkCode } from './moln.js';

const ROWS = ['ABCDEFGHIJ', 'KLMNOPQRST', 'UVWXYZÅÄÖ-', '0123456789'];
const ACTIONS = [['shift', 'aA'], ['back', '⌫ Sudda'], ['save', 'Spara'], ['clear', 'Ta bort koden'], ['close', 'Stäng']];

let el = null;
let open = false;
let text = '';
let upper = false;
let row = 0, col = 0;
let status = '';

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function draw() {
  const saved = getCode();
  const keys = ROWS.map((r, ri) => `<div class="krow">${[...r].map((ch, ci) =>
    `<span class="key${ri === row && ci === col ? ' sel' : ''}">${upper ? ch : ch.toLowerCase()}</span>`).join('')}</div>`).join('');
  const actions = `<div class="krow">${ACTIONS.map(([, label], ci) => `<span class="key wide${row === ROWS.length && ci === col ? ' sel' : ''}">${label}</span>`).join('')}</div>`;
  el.innerHTML = `<div class="panel">
    <h2 class="comic">Inställningar</h2>
    <p>Familjekoden gör att foton ni tar i spelet sparas i molnet. Utan kod sparas inga foton.</p>
    <p class="state">${saved ? 'En familjekod är sparad på den här datorn.' : 'Ingen familjekod är sparad.'}</p>
    <div class="field">${esc(text) || '<i>skriv koden här</i>'}<b>|</b></div>
    ${keys}${actions}
    <p class="status">${esc(status)}</p>
    <small>Spak = flytta · A = välj · B = sudda · X = stora/små bokstäver · Y = stäng. Ett riktigt tangentbord går också bra.</small>
  </div>`;
}

export const settingsOpen = () => open;

export function openSettings(element) {
  el = element;
  open = true;
  text = '';
  status = '';
  row = 0; col = 0;
  el.hidden = false;
  draw();
}

function close() {
  open = false;
  el.hidden = true;
}

async function save() {
  if (!text) { status = 'Skriv in koden först.'; return draw(); }
  status = 'Kontrollerar koden …';
  draw();
  const result = await checkCode(text);
  if (result === 'ok') {
    setCode(text);
    text = '';
    status = 'Koden stämmer! Foton sparas nu i molnet.';
  } else if (result === 'fel') status = 'Fel kod. Försök igen (stora och små bokstäver spelar roll).';
  else status = 'Det gick inte att nå molnet just nu.';
  draw();
}

function act(name) {
  if (name === 'shift') upper = !upper;
  else if (name === 'back') text = text.slice(0, -1);
  else if (name === 'save') return save();
  else if (name === 'clear') { setCode(''); status = 'Koden är borttagen från den här datorn.'; }
  else if (name === 'close') return close();
  draw();
}

/** Styrning med handkontroll. pressed: { dir, dirY, confirm, back, bell, photo } */
export function updateSettings(pressed) {
  if (!open) return;
  const rows = ROWS.length + 1;
  if (pressed.dirY) row = (row + pressed.dirY + rows) % rows;
  const width = row === ROWS.length ? ACTIONS.length : ROWS[row].length;
  if (pressed.dir) col = (col + pressed.dir + width) % width;
  col = Math.min(col, width - 1);
  if (pressed.confirm) {
    if (row === ROWS.length) return act(ACTIONS[col][0]);
    const ch = ROWS[row][col];
    text += upper ? ch : ch.toLowerCase();
  }
  if (pressed.back) text = text.slice(0, -1);
  if (pressed.bell) upper = !upper;
  if (pressed.photo) return close();
  if (pressed.dir || pressed.dirY || pressed.confirm || pressed.back || pressed.bell) draw();
}

// Riktigt tangentbord: skriv som vanligt, Enter sparar, Escape stänger.
addEventListener('keydown', (e) => {
  if (!open) return;
  e.stopImmediatePropagation();
  e.preventDefault();
  if (e.key === 'Enter') save();
  else if (e.key === 'Escape') close();
  else if (e.key === 'Backspace') { text = text.slice(0, -1); draw(); }
  else if (e.key.length === 1) { text += e.key; draw(); }
}, true);
