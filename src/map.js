// Stadskartan: 30 banor som hållplatser längs en slingrande väg.
import { levelParams, BONUS_AFTER, isBonus } from './city.js';

const COLS = 6, ROWS = 5;
const NEWS = { 2: 'Punkare!', 3: 'Skolbarn!', 5: 'Sömntutor!', 6: 'Smitare!', 8: 'Turister!', 11: 'Surkärringar!', 15: 'Större stad!', 30: 'Slutstation!' };

/** Hållplatsernas lägen, i ormbana nerifrån och upp. */
export const NODES = Array.from({ length: COLS * ROWS }, (_, i) => {
  const row = Math.floor(i / COLS), col = i % COLS;
  return { n: i + 1, x: 190 + (row % 2 ? COLS - 1 - col : col) * 244, y: 745 - row * 146 };
});

const points = (list) => list.map((p) => `${p.x},${p.y}`).join(' ');

function scenery() {
  let s = '';
  const house = (x, y, c, roof) => `<g transform="translate(${x} ${y})"><rect x="-22" y="-20" width="44" height="34" fill="${c}" stroke="#16111f" stroke-width="4"/><path d="M-30 -20 L0 -46 L30 -20 Z" fill="${roof}" stroke="#16111f" stroke-width="4" stroke-linejoin="round"/><rect x="-6" y="-6" width="12" height="20" fill="#f6efdc" stroke="#16111f" stroke-width="3"/></g>`;
  const tower = (x, y, c, h) => `<g transform="translate(${x} ${y})"><rect x="-20" y="${-h}" width="40" height="${h}" fill="${c}" stroke="#16111f" stroke-width="4"/>${Array.from({ length: Math.floor(h / 22) }, (_, k) => `<rect x="-12" y="${-h + 8 + k * 22}" width="9" height="11" fill="#ffe9a0"/><rect x="3" y="${-h + 8 + k * 22}" width="9" height="11" fill="#9fc6e0"/>`).join('')}</g>`;
  const tree = (x, y) => `<g transform="translate(${x} ${y})"><rect x="-4" y="-6" width="8" height="18" fill="#6b3a1e" stroke="#16111f" stroke-width="3"/><circle r="17" cy="-18" fill="#3fae5a" stroke="#16111f" stroke-width="4"/></g>`;
  const colors = ['#9c4a3a', '#e8c85a', '#5f86b5', '#e6b8b0', '#c9dcc0', '#b5653f'];
  for (let row = 0; row < ROWS - 1; row++) {
    const y = 745 - row * 146 - 64;
    for (let k = 0; k < 9; k++) {
      const x = 250 + k * 150 + ((row * 37 + k * 53) % 40);
      const pick = (row * 3 + k * 7) % 5;
      if (pick === 0) s += tree(x, y);
      else if (pick === 1) s += tower(x, y + 12, colors[(row + k) % 3 === 0 ? 0 : 5], 70 + ((k * 13) % 30));
      else if (pick === 4 && k % 2) s += tree(x - 20, y) + tree(x + 22, y + 6);
      else s += house(x, y, colors[(row + k) % colors.length], pick === 2 ? '#3a3745' : '#7d3b34');
    }
  }
  s += `<g transform="translate(1320 96) rotate(-4)"><rect x="-150" y="-34" width="300" height="68" fill="#ee6a8a" stroke="#16111f" stroke-width="6"/><text y="14" text-anchor="middle" font-size="44" fill="#16111f">BÄSTA PAPPAN!</text></g>`;
  s += '<text x="92" y="410" font-size="64">🦄</text><text x="1490" y="560" font-size="56">🎈</text><text x="760" y="110" font-size="50">🎈</text><text x="1500" y="250" font-size="60">🦄</text><text x="70" y="700" font-size="50">🎈</text>';
  return s;
}

/** Små vågor utspridda längs floden (inte en mittlinje, det har bara vägar). */
function waves() {
  const curve = (p0, p1, p2, p3, t) => {
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
  };
  const parts = [[[-20, 520], [300, 420], [520, 640], [820, 500]], [[820, 500], [1120, 360], [1300, 300], [1620, 380]]];
  let out = '';
  parts.forEach((p, n) => {
    for (let i = 0; i < 11; i++) {
      const [x, y] = curve(...p, (i + 0.5) / 11);
      const dy = [-24, 14, -6, 26, -18, 6][(i + n * 3) % 6], dx = [0, 14, -10][(i + n) % 3];
      out += `<path d="M${(x + dx - 16).toFixed(0)} ${(y + dy).toFixed(0)} q8 -9 16 0 t16 0" fill="none" stroke="#dff5ff" stroke-width="4" stroke-linecap="round" opacity="0.85"/>`;
    }
  });
  return out;
}

/** Rita kartan. selected = vald bana, unlocked = högsta upplåsta, stars = { bana: antal }. */
export function drawMap(el, { selected, unlocked, stars, cloud, mode, canChange }) {
  const reached = NODES.slice(0, unlocked);
  const node = (p) => {
    const open = p.n <= unlocked, done = stars[p.n] > 0, sel = p.n === selected;
    const fill = done ? '#f5d90a' : open ? '#f6efdc' : '#8a8599';
    const r = sel ? 40 : 30;
    return `<g transform="translate(${p.x} ${p.y})" opacity="${open ? 1 : 0.75}">
      ${sel ? '<circle r="54" fill="none" stroke="#ff5a3c" stroke-width="8" stroke-dasharray="16 10"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="6s" repeatCount="indefinite"/></circle>' : ''}
      <circle r="${r}" fill="${fill}" stroke="#16111f" stroke-width="6"/>
      <text y="${sel ? 15 : 12}" text-anchor="middle" font-size="${sel ? 44 : 34}" fill="${open ? '#16111f' : '#4a4656'}">${p.n}</text>
      ${done ? `<text y="${r + 30}" text-anchor="middle" font-size="26" fill="#e08a00" stroke="#16111f" stroke-width="1.5">${'★'.repeat(stars[p.n])}${'☆'.repeat(3 - stars[p.n])}</text>` : ''}
      ${NEWS[p.n] ? `<g transform="translate(0 ${-r - 18}) rotate(-5)"><rect x="-74" y="-20" width="148" height="30" fill="${open ? '#4db5ff' : '#b9b4c4'}" stroke="#16111f" stroke-width="4"/><text y="4" text-anchor="middle" font-size="22" fill="#16111f">${NEWS[p.n]}</text></g>` : ''}
      ${sel ? `<text y="${-r - (NEWS[p.n] ? 46 : 14)}" text-anchor="middle" font-size="54">🚌<animateTransform attributeName="transform" type="translate" values="0 0; 0 -10; 0 0" dur="0.8s" repeatCount="indefinite"/></text>` : ''}
    </g>`;
  };
  // Hemliga bonusbanor syns först när banan före är klarad.
  const bonus = BONUS_AFTER.filter((b) => stars[b] > 0).map((b) => {
    const at = NODES[b - 1], sel = selected === b + 0.5, done = stars[b + 0.5] > 0;
    return `<g transform="translate(${at.x} ${at.y - 82})">
      <line y1="14" y2="52" stroke="#ff4fa3" stroke-width="8" stroke-dasharray="6 6"/>
      ${sel ? '<circle r="50" fill="none" stroke="#ff5a3c" stroke-width="8" stroke-dasharray="16 10"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="6s" repeatCount="indefinite"/></circle>' : ''}
      <circle r="${sel ? 38 : 30}" fill="${done ? '#f5d90a' : '#ff4fa3'}" stroke="#16111f" stroke-width="6"/>
      <text y="13" text-anchor="middle" font-size="38">😎</text>
      <g transform="translate(0 -44) rotate(-6)"><rect x="-58" y="-18" width="116" height="28" fill="#16111f"/><text y="4" text-anchor="middle" font-size="22" fill="#ff4fa3">LIMO-BONUS</text></g>
      ${done ? `<text y="-66" text-anchor="middle" font-size="24" fill="#e08a00" stroke="#16111f" stroke-width="1.5">${'★'.repeat(stars[b + 0.5])}</text>` : ''}
    </g>`;
  }).join('');
  const p = levelParams(selected);
  const title = isBonus(selected) ? 'HEMLIG BONUSBANA: KÖR LIMOUSIN!' : `BANA ${selected}:`;
  const goal = isBonus(selected) ? `${p.target} NÖJDA COOL CATS` : `${p.target} NÖJDA RESENÄRER`;
  el.innerHTML = `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid meet" font-family="Bangers, Impact, 'Arial Black', sans-serif">
    <rect width="1600" height="900" fill="#c8e6a0"/>
    <path d="M-20 520 C 300 420, 520 640, 820 500 S 1300 300, 1620 380" fill="none" stroke="#16111f" stroke-width="104"/>
    <path d="M-20 520 C 300 420, 520 640, 820 500 S 1300 300, 1620 380" fill="none" stroke="#4db5d8" stroke-width="92"/>
    ${waves()}
    ${scenery()}
    <polyline points="${points(NODES)}" fill="none" stroke="#16111f" stroke-width="46" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${points(NODES)}" fill="none" stroke="#6b667e" stroke-width="34" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${points(reached)}" fill="none" stroke="#f5d90a" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${points(NODES)}" fill="none" stroke="#f6efdc" stroke-width="3" stroke-dasharray="14 16" stroke-linejoin="round"/>
    ${NODES.map(node).join('')}
    ${bonus}
    <g transform="translate(800 54) rotate(-1.5)"><rect x="-300" y="-40" width="600" height="80" fill="#f5d90a" stroke="#16111f" stroke-width="7"/><text y="20" text-anchor="middle" font-size="58" fill="#16111f">JANS SPEL · VÄLJ BANA</text></g>
    <g transform="translate(206 54) rotate(-2)"><rect x="-176" y="-30" width="352" height="60" fill="${cloud ? '#3fbf5f' : '#f6efdc'}" stroke="#16111f" stroke-width="6"/>
      <text y="-2" text-anchor="middle" font-size="26" fill="#16111f">Y = INSTÄLLNINGAR</text>
      <text y="22" text-anchor="middle" font-size="19" fill="#16111f">${cloud ? 'FOTON SPARAS I MOLNET' : 'INGEN FAMILJEKOD: FOTON SPARAS INTE'}</text></g>
    <g transform="translate(206 128) rotate(1.5)"><rect x="-176" y="-30" width="352" height="60" fill="#4db5ff" stroke="#16111f" stroke-width="6"/>
      <text y="-2" text-anchor="middle" font-size="26" fill="#16111f">${{ solo: '1 SPELARE', team: 'CHAUFFÖR + BUSSVÄRD', duo: 'TVÅ CHAUFFÖRER' }[mode]}</text>
      <text y="22" text-anchor="middle" font-size="19" fill="#16111f">${canChange ? 'X = BYT SPELLÄGE' : 'EN TILL SPELARE? TRYCK PÅ EN KNAPP'}</text></g>
    <g transform="translate(800 862)"><rect x="-470" y="-34" width="940" height="62" fill="#f6efdc" stroke="#16111f" stroke-width="6"/>
      <text y="10" text-anchor="middle" font-size="36" fill="#16111f">${title}  ${goal}  ·  ${p.stops} HÅLLPLATSER  ·  A = KÖR</text></g>
  </svg>`;
}
