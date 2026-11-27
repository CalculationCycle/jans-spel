import * as THREE from 'three';
import { Bus, BUS_TYPES } from './buses.js';
import { buildWorld, GARAGE } from './world.js';
import { buildCity, BONUS_AFTER, isBonus, levelName } from './city.js';
import { drawMap } from './map.js';
import { openSettings, settingsOpen, updateSettings } from './settings.js';
import { getCode } from './moln.js';
import { toon, ink, makeEnvironment } from './style.js';
import { Person } from './people.js';
import { Ride } from './ride.js';
import { pollInput, reloadHeld, anyPadButton } from './input.js';
import { sounds, setEngine, unlockAudio, audioReady } from './audio.js';
import { capture, savePhoto } from './photos.js';
import { VERSION } from './version.js';

const $ = (id) => document.getElementById(id);
const SPLIT = 0.4; // bussvärdens ruta: nedre 40 % av skärmen

// --- Scen -------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.setScissorTest(true);
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.environment = makeEnvironment(renderer);
scene.environmentIntensity = 0.75;
const camera = new THREE.PerspectiveCamera(38, 1, 1, 1400);
const world = buildWorld(scene);
let sky = scene.background; // byts när en ny stad byggs
const interiorBackdrop = new THREE.Color(0x241536);

// --- Besättningar -------------------------------------------------------------
// En besättning är en buss med sin chaufför och sina passagerare. Oftast finns en.
// I läget "två chaufförer" finns två, A (övre halvan) och B (nedre halvan).
const makeCrew = (originZ, choice) => ({ ride: new Ride(scene, null, originZ), bus: null, player: null, choice, ready: false, turned: false, lit: false, zoom: 0 });
const A = makeCrew(3000, 2);
const B = makeCrew(3400, 1);
let host = null; // bussvärden (bara i läget chaufför + bussvärd)
let partner = null; // den andra spelaren, vilken roll hen än har
let mode = 'solo'; // 'solo' | 'team' (chaufför + bussvärd) | 'duo' (två chaufförer)
const crews = () => (mode === 'duo' && B.player ? [A, B] : [A]);

// --- Banor --------------------------------------------------------------------
const LAST_LEVEL = 30;
const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* privat läge */ } };
let unlocked = Math.min(LAST_LEVEL, store('jans-spel-bana', 1)); // högsta bana som är upplåst
let level = unlocked;
let city = null;
let result = null; // null medan man spelar, annars 'won'

/** Banor som går att välja på kartan, i ordning. */
function selectable() {
  const stars = store('jans-spel-stjarnor', {});
  const list = [];
  for (let n = 1; n <= unlocked; n++) {
    list.push(n);
    if (BONUS_AFTER.includes(n) && stars[n] > 0) list.push(n + 0.5);
  }
  return list;
}

function loadLevel(n) {
  level = n;
  city?.dispose();
  city = buildCity(scene, level, world);
  sky = city.sky;
  A.ride.setWorld(city);
  B.ride.setWorld(city, false); // samma hållplatser, fylls bara en gång
  result = null;
  $('result').hidden = true;
}
loadLevel(level);

addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight));
renderer.setSize(innerWidth, innerHeight);

// Alla bussar står i garaget. Den man väljer kör man ut med.
const garageBuses = BUS_TYPES.filter((type) => !type.bonus).map((type) => {
  const b = new Bus(type);
  b.addTo(scene);
  return b;
});
// Limousinerna för bonusbanorna tar platser i mitten när det är dags.
const limos = [0, 1].map(() => {
  const b = new Bus(BUS_TYPES.find((type) => type.bonus));
  b.addTo(scene);
  return b;
});
function parkAll() {
  const bonus = isBonus(level), two = bonus && mode === 'duo';
  garageBuses.forEach((b, i) => {
    b.place(GARAGE.bayX(i, garageBuses.length), GARAGE.bayZ, 0);
    b.group.visible = !(bonus && (i === 2 || (two && i === 3)));
    if (b.trailer) b.trailer.visible = b.group.visible;
  });
  limos[0].place(GARAGE.bayX(2, garageBuses.length), GARAGE.bayZ, 0);
  limos[1].place(GARAGE.bayX(3, garageBuses.length), GARAGE.bayZ, 0);
  limos[0].group.visible = bonus;
  limos[1].group.visible = two;
}
parkAll();

// --- Spelare och roller -----------------------------------------------------
const players = [
  { name: 'Spelare 1', color: 0x2f7fd1, css: '#2f7fd1' },
  { name: 'Spelare 2', color: 0xd8362a, css: '#d8362a' },
].map((p, index) => ({ ...p, index, joined: false, prev: {} }));

let phase = 'title'; // 'title' | 'map' | 'choosing' | 'driving'
let mapShown = ''; // senast ritade karta
let swapHeld = 0;
let swapDone = false;

/** Dela ut rollerna efter spelläget. */
function applyMode() {
  if (!partner) mode = 'solo';
  host = mode === 'team' ? partner : null;
  B.player = mode === 'duo' ? partner : null;
  if (partner) save('jans-spel-lage', mode);
  if (A.bus) A.ride.setColors(A.player.color, host?.color ?? 0x888888);
}

const total = (key) => crews().reduce((sum, c) => sum + c.ride[key], 0);

function finish(outcome) {
  result = outcome;
  const happy = total('happy'), unhappy = total('unhappy');
  // Stjärnor: en för klarad bana, två med högst två sura, tre helt utan sura.
  const stars = 1 + (unhappy <= 2 ? 1 : 0) + (unhappy === 0 ? 1 : 0);
  const best = store('jans-spel-stjarnor', {});
  best[level] = Math.max(best[level] ?? 0, stars);
  save('jans-spel-stjarnor', best);
  unlocked = Math.max(unlocked, Math.min(LAST_LEVEL, Math.floor(level) + 1));
  save('jans-spel-bana', unlocked);
  const split = mode === 'duo' ? `<small>${A.player.name}: ${A.ride.happy} nöjda · ${B.player.name}: ${B.ride.happy} nöjda</small>` : '';
  sounds.win();
  $('result').innerHTML = `<b>${isBonus(level) ? 'Bonusbanan' : `Bana ${level}`} klar!</b><span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>`
    + `<small>${happy} nöjda · ${unhappy} sura</small>${split}<small>Tryck A för kartan</small>`;
  $('result').hidden = false;
}

/** Ställ bussarna i garaget och ge varje besättning den buss den har valt. */
function giveBuses() {
  parkAll();
  const bonus = isBonus(level), n = garageBuses.length;
  for (const b of [...garageBuses, ...limos]) { b.blink = null; b.locked = false; }
  A.bus = bonus ? limos[0] : garageBuses[A.choice];
  A.ride.setBus(A.bus.type, A.player.color, host?.color ?? 0x888888);
  if (mode === 'duo') {
    if (B.choice === A.choice) B.choice = (A.choice + 1) % n; // två kan inte ta samma buss
    B.bus = bonus ? limos[1] : garageBuses[B.choice];
    B.ride.setBus(B.bus.type, B.player.color, 0x888888);
  } else {
    B.bus = null;
  }
}

/** Kör en buss: gas och styrning, tuta och blinkers. */
function drive(crew, input, pressed, dt, time) {
  const { bus } = crew;
  bus.update(dt, input);
  if (pressed.horn) {
    pow(bus.x + Math.sin(bus.heading) * 12, bus.z + Math.cos(bus.heading) * 12, time, 'TUUUT!');
    city.traffic.honkedAt(bus.x, bus.z, bus.heading);
  }
  // Blinkers: LB/RB slår på och av. De slår av sig själva efter svängen.
  for (const [key, side] of [['blinkL', 'left'], ['blinkR', 'right']]) {
    if (pressed[key]) { bus.blink = bus.blink === side ? null : side; crew.turned = false; }
  }
  if (bus.blink) {
    const into = bus.blink === 'left' ? -bus.steer : bus.steer;
    if (into > 0.25) crew.turned = true;
    else if (crew.turned && Math.abs(bus.steer) < 0.06) bus.blink = null;
  }
}

function updatePlayers(dt, inputs, time) {
  for (const p of players) {
    const input = inputs[p.index];
    if (!p.joined && input.active) {
      p.joined = true;
      if (input.nonStandard) toast(`${p.name}: kontrollen har ovanlig knapplayout, knapparna kan sitta fel.`);
      p.prev = { ...input, dir: input.steer > 0.5 ? 1 : input.steer < -0.5 ? -1 : 0, confirm: true };
      if (!A.player) { A.player = p; phase = 'map'; }
      else if (!partner) {
        partner = p;
        mode = ['solo', 'team', 'duo'].includes(store('jans-spel-lage', 'team')) ? store('jans-spel-lage', 'team') : 'team';
        // Samma spelare som körde förra gången kör nu också.
        if (mode === 'team' && store('jans-spel-chauffor', A.player.index) === partner.index) [A.player, partner] = [partner, A.player];
        if (phase === 'driving' && mode === 'duo') mode = 'team'; // mitt i en bana kan man bara hoppa in som bussvärd
        applyMode();
      }
    }
  }

  // Vad varje spelare just tryckte på (bara första bildrutan som knappen är nere).
  const pressed = players.map((p) => {
    const input = inputs[p.index], out = {};
    for (const k of ['confirm', 'back', 'photo', 'bell', 'blinkL', 'blinkR', 'horn']) out[k] = p.joined && input[k] && !p.prev[k];
    out.dirNow = input.steer > 0.5 ? 1 : input.steer < -0.5 ? -1 : 0;
    out.dir = p.joined && out.dirNow !== p.prev.dir ? out.dirNow : 0;
    out.dirYNow = input.moveY > 0.5 ? 1 : input.moveY < -0.5 ? -1 : 0;
    out.dirY = p.joined && out.dirYNow !== p.prev.dirY ? out.dirYNow : 0;
    return out;
  });
  const of = (p) => (p ? pressed[p.index] : {});
  const dIn = A.player && inputs[A.player.index], dP = of(A.player);
  const hIn = host && inputs[host.index], hP = of(host);

  if (phase === 'map' && settingsOpen()) {
    // Inställningarna ligger ovanpå kartan. Tangentbordsspelare skriver direkt i stället.
    if (dIn.source === 'pad') updateSettings(dP);
  } else if (phase === 'map') {
    if (dP.photo) openSettings($('settings')); // Y öppnar inställningarna
    // X byter spelläge (om det finns två spelare).
    if (partner && (dP.bell || of(partner).bell)) {
      mode = { solo: 'team', team: 'duo', duo: 'solo' }[mode];
      applyMode();
    }
    // Vänster/höger väljer bland upplåsta banor, A kör.
    if (dP.dir || dP.dirY) {
      const list = selectable();
      const at = Math.max(0, list.indexOf(level));
      level = list[Math.max(0, Math.min(list.length - 1, at + (dP.dir || -dP.dirY)))];
    }
    if (dP.confirm) {
      loadLevel(level);
      phase = 'choosing';
      A.ready = B.ready = false;
      giveBuses();
    }
  } else if (phase === 'choosing') {
    if (dP.back) phase = 'map';
    for (const c of crews()) {
      const p = of(c.player), other = c === A ? B : A;
      if (p.dir && !c.ready && !isBonus(level)) {
        const n = garageBuses.length;
        do { c.choice = (c.choice + p.dir + n) % n; } while (mode === 'duo' && c.choice === other.choice);
        giveBuses();
      }
      if (p.confirm) c.ready = true;
      if (c === B && p.back) c.ready = false;
      c.bus.update(dt, null);
    }
    if (crews().every((c) => c.ready)) phase = 'driving';
  } else if (phase === 'driving' && result) {
    // Banan är klar: A går tillbaka till kartan, med nästa bana vald.
    for (const c of crews()) { c.bus.locked = true; c.bus.update(dt, null); }
    if (dP.confirm) {
      // Efter bana 9, 19 och 29 väntar en hemlig bonusbana.
      level = BONUS_AFTER.includes(level) ? level + 0.5 : Math.min(LAST_LEVEL, Math.floor(level) + 1);
      if (isBonus(level)) toast('En hemlig bonusbana har dykt upp!');
      result = null;
      $('result').hidden = true;
      phase = 'map';
    }
  } else if (phase === 'driving') {
    const still = Math.abs(A.bus.speed) < 0.3;
    if (dP.back && still && !A.ride.doorsOpen) {
      phase = 'choosing';
      loadLevel(level);
      A.ready = B.ready = false;
      giveBuses();
    } else {
      for (const c of crews()) drive(c, inputs[c.player.index], of(c.player), dt, time);
    }
    sounds.horn(crews().some((c) => inputs[c.player.index].horn));
    // Banan är klar när tillräckligt många har klivit av nöjda. Ingen tidsgräns.
    if (total('happy') >= city.params.target) finish('won');
    // Rollbyte (chaufför och bussvärd): håll in Start en stund, så att det inte händer av misstag.
    const holding = host && (dIn.swap || hIn.swap) && !reloadHeld();
    swapHeld = holding ? swapHeld + dt : 0;
    if (holding && swapHeld > 0.7 && !swapDone) {
      swapDone = true;
      if (still) {
        [A.player, partner] = [partner, A.player];
        applyMode();
        toast(`Rollbyte! ${A.player.name} kör nu.`);
        save('jans-spel-chauffor', A.player.index);
      } else toast('Stanna bussen för att byta roll.');
    }
    if (!holding) swapDone = false;
  }

  if ((phase === 'choosing' || phase === 'driving') && !result) {
    A.ride.update(dt, A.bus, phase === 'driving' ? hIn : null, hP, time);
    if (crews().length > 1) B.ride.update(dt, B.bus, null, {}, time);
  }
  // Blinkers: tick när lampan tänds, tock när den släcks.
  for (const c of [A, B]) {
    const lit = !!c.bus?.flash(time);
    if (c.bus?.blink && lit !== c.lit) sounds.blink(lit);
    c.lit = lit;
  }

  for (const p of players) {
    const pr = pressed[p.index];
    if (pr.photo && (phase === 'choosing' || phase === 'driving')) photoBy ??= p.name;
    p.prev = { ...inputs[p.index], dir: pr.dirNow, dirY: pr.dirYNow };
  }
}

// --- Textrutor --------------------------------------------------------------
const shown = {};
function setHtml(id, html) {
  if (shown[id] !== html) $(id).innerHTML = shown[id] = html;
}
const who = (p, role) => `<div class="who" style="color:${p.css}">${p.name} · ${role}</div>`;

/** Chaufförens textruta, för en besättning. */
function driverCaption(id, crew, inputs) {
  const { bus, ride, player } = crew;
  const pad = inputs[player.index].source === 'pad';
  const t = bus.type, bonus = isBonus(level);
  $(id).style.setProperty('--c', player.css);
  if (phase === 'choosing') {
    const keys = crew.ready ? 'Klar! Väntar på den andra chauffören' : pad ? (bonus ? 'A = kör' : 'Spak vänster/höger = byt buss · A = kör') : (bonus ? 'Mellanslag/Enter = kör' : 'Vänster/höger = byt buss · Mellanslag/Enter = kör');
    setHtml(id, `${who(player, crew.ready ? 'redo' : 'väljer buss')}<h2 class="comic">◀ ${t.name} ▶</h2><small>${t.blurb} · ${ride.seats.length} sittplatser</small>`
      + `<small>${levelName(level)}: ${city.params.target} nöjda ${bonus ? 'Cool Cats' : 'resenärer'}${crew === A ? ' · B = kartan' : ''}</small><small>${keys}</small>`);
    return;
  }
  const off = [...ride.wantsOff()].map(([n, c]) => `${n} ${c}`).join(' · ') || 'ingen';
  const mid = (t.frontEnd - t.rear) / 2;
  const cx = bus.x + Math.sin(bus.heading) * mid, cz = bus.z + Math.cos(bus.heading) * mid;
  const nearStop = city.stops.find((st) => Math.hypot(st.x - cx, st.z - cz) < 7);
  const status = ride.doorsOpen ? `<b class="warn">Dörrarna öppna.</b> ${ride.message}`
    : nearStop && nearStop !== ride.lastStop ? `<b class="warn">${nearStop.name}: stanna här!</b>`
      : `Av: ${off} · Väntar: ${city.stops.map((st) => `${st.name} ${st.waiting.length}`).join(', ')}`;
  // Spelare 1 kan gå tillbaka till garaget (och därifrån till kartan) när bussen står still.
  const canLeave = crew === A && Math.abs(bus.speed) < 0.3 && !ride.doorsOpen;
  const keys = canLeave ? (pad ? '<b class="warn">B = garaget och kartan</b> · RT/A gas · LB/RB blinkers · X tuta · Y foto' : '<b class="warn">Q/Backsteg = garaget och kartan</b> · Gas/broms/styr')
    : pad ? 'RT/A gas · LT broms/back · LB/RB blinkers · X tuta · Y foto' : 'Gas/broms/styr · Z/X eller ,/. blinkers · H/K tuta';
  setHtml(id, `${who(player, 'chaufför')}<h2 class="comic"><span class="big">${Math.round(Math.abs(bus.speed) * 3.6)} km/h</span>${t.name}</h2>`
    + `<small>${status}</small><small>${keys}${host ? (pad ? ' · håll Start = byt roll' : ' · håll E/O = byt roll') : ''}</small>`);
}

/** Passagerarlistan: hur många ombord, vart de ska och hur de mår. */
function paxHtml(crew) {
  const { ride } = crew;
  const byStop = new Map();
  for (const p of ride.passengers) {
    if (!byStop.has(p.dest)) byStop.set(p.dest, []);
    byStop.get(p.dest).push(p.mood >= 60 ? 2 : p.mood >= 35 ? 1 : 0);
  }
  const rows = city.stops.filter((s) => byStop.has(s)).map((s) =>
    `<div class="dest"><b style="background:${s.css}">${s.name}</b>${byStop.get(s).sort((a, b) => a - b).map((m) => `<i class="m${m}"></i>`).join('')}</div>`).join('');
  return `<div class="head" style="color:${crew.player.css}">Ombord ${ride.onboard}/${ride.seats.length} · Nöjda ${ride.happy}</div>${rows || '<div class="empty">Tom buss. Hämta folk vid en hållplats!</div>'}`;
}

function updateHud(inputs) {
  const playing = phase === 'choosing' || phase === 'driving';
  const halves = mode === 'duo' && playing && !!B.bus; // skärmen delad på mitten, även i garaget
  const duo = halves && phase === 'driving';
  const split = !!host && playing;
  document.body.classList.toggle('split', split);
  document.body.classList.toggle('duo', halves);
  document.body.classList.toggle('two', split || halves);
  $('logo').classList.toggle('small', phase !== 'title');
  $('score').hidden = !playing;
  // Stadskartan
  $('map').hidden = phase !== 'map';
  document.body.classList.toggle('onmap', phase === 'map');
  $('driverBox').hidden = phase === 'map';
  $('hostBox').hidden = phase === 'map' && !!partner;
  $('pax1').hidden = !(phase === 'driving' && !host);
  $('pax2').hidden = !duo;
  if (phase === 'map') {
    const key = `${level}/${unlocked}/${getCode() ? 1 : 0}/${mode}/${partner ? 1 : 0}`;
    if (mapShown !== key) {
      mapShown = key;
      drawMap($('map'), { selected: level, unlocked, stars: store('jans-spel-stjarnor', {}), cloud: !!getCode(), mode, canChange: !!partner });
    }
    return;
  }
  mapShown = '';

  if (!A.player) {
    setHtml('driverBox', '<div class="who">Chaufför</div><h2 class="comic">Tryck på en knapp!</h2><small>Handkontroll, eller WASD / piltangenterna</small>');
  } else {
    driverCaption('driverBox', A, inputs);
    if (!$('pax1').hidden) setHtml('pax1', paxHtml(A));
  }

  if (mode === 'duo' && B.bus) {
    driverCaption('hostBox', B, inputs);
    if (duo) setHtml('pax2', paxHtml(B));
  } else if (host) {
    const pad = inputs[host.index].source === 'pad';
    $('hostBox').style.setProperty('--c', host.css);
    const help = A.ride.needsHelp();
    const line = phase !== 'driving' ? 'Väntar på att chauffören väljer buss'
      : A.ride.doorsOpen ? '<b class="warn">Ge klartecken när alla är på plats!</b>'
        : help ? `${help} passagerare behöver dig` : 'Lugnt ombord';
    setHtml('hostBox', `${who(host, 'bussvärd')}<h2 class="comic"><span class="big">${A.ride.onboard} ombord</span>Bussvärd</h2>`
      + `<small>${line}</small><small>${pad ? 'Spak gå · A hjälp/biljett · X klartecken · håll Start = byt roll' : 'Gå med riktningstangenter · Mellanslag/Enter hjälp · R/L klartecken'}</small>`);
  } else {
    $('hostBox').style.setProperty('--c', '#6b3fa0');
    setHtml('hostBox', partner ? `<div class="who">${partner.name}</div><h2 class="comic">Tittar på</h2><small>Byt spelläge på kartan för att vara med</small>`
      : A.player ? '<div class="who">Ledig plats</div><h2 class="comic">Hoppa in!</h2><small>Tryck på en knapp på den andra kontrollen</small>'
        : '<div class="who">Två spelare</div><h2 class="comic">Kör tillsammans</h2><small>Chaufför och bussvärd, eller två chaufförer</small>');
  }
  setHtml('score', `<b class="comic plain">${levelName(level)}</b> &nbsp; Nöjda <b class="comic">${total('happy')}/${city.params.target}</b> &nbsp; Sura <b class="comic sour">${total('unhappy')}</b>`);
  [['blink', A], ['blink2', B]].forEach(([id, c]) => {
    const on = c.bus?.blink && phase === 'driving' && (c === A || duo);
    $(id).textContent = on ? (c.bus.blink === 'left' ? '◀' : '▶') : '';
    $(id).className = `comic ${on && c.lit ? 'on' : ''}`;
  });
}

let toastTimer;
/** Visa en kort skylt. where = 'driver' (övre rutan) eller 'host' (nedre rutan). */
function toast(text, where = 'driver') {
  $('toast').className = `caption show ${where}`;
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2200);
}

// --- Smällar och krockar ----------------------------------------------------
const POWS = ['PANG!', 'DUNS!', 'KRASCH!', 'SMACK!', 'OJ!', 'BONK!', 'AJ!'];
const pows = [];
let lastPow = 0;

function pow(x, z, time, text) {
  if (!text && (time - lastPow < 0.12 || pows.length > 8)) return;
  lastPow = time;
  const el = document.createElement('div');
  el.className = `pow comic${Math.random() < 0.4 ? ' alt' : ''}`;
  el.textContent = text ?? POWS[Math.floor(Math.random() * POWS.length)];
  $('pows').append(el);
  pows.push({ el, pos: new THREE.Vector3(x, 3, z), until: time + 0.8 });
}

const projected = new THREE.Vector3();
/** panels: [{ crew eller null, top, height }] i skärmpunkter. Varje smäll visas i närmaste buss ruta. */
function updatePows(time, panels) {
  for (let i = pows.length - 1; i >= 0; i--) {
    const p = pows[i];
    if (time > p.until) { p.el.remove(); pows.splice(i, 1); continue; }
    let panel = panels[0];
    if (panels.length > 1) {
      const near = (q) => Math.hypot(q.crew.bus.x - p.pos.x, q.crew.bus.z - p.pos.z);
      panel = panels.reduce((best, q) => (near(q) < near(best) ? q : best));
    }
    let view = camera;
    if (panel.crew) {
      updateFirstPerson(panel.crew.bus, innerWidth / panel.height);
      fpCamera.updateMatrixWorld();
      view = fpCamera;
    }
    projected.copy(p.pos).project(view);
    p.el.style.visibility = projected.z < 1 ? 'visible' : 'hidden'; // inte bakom kameran
    p.el.style.left = `${(projected.x * 0.5 + 0.5) * innerWidth}px`;
    p.el.style.top = `${panel.top + (-projected.y * 0.5 + 0.5) * panel.height}px`;
  }
}

function collide(crew, time) {
  const { bus, ride } = crew;
  // Knuffa ut bussen ur hus, vatten och murar. Varje hinder är en rektangel.
  let hit = false;
  for (let round = 0; round < 2; round++) {
    let px = 0, pz = 0;
    for (const c of bus.circles()) {
      for (const s of city.solids) {
        const nx = Math.max(s.x0, Math.min(s.x1, c.x)), nz = Math.max(s.z0, Math.min(s.z1, c.z));
        const dx = c.x - nx, dz = c.z - nz;
        const d = Math.hypot(dx, dz);
        if (d >= c.r) continue;
        let ox, oz;
        if (d > 0.0001) { ox = (dx / d) * (c.r - d); oz = (dz / d) * (c.r - d); }
        else {
          // Mittpunkten är inne i hindret: ut genom närmaste kant.
          const exits = [[s.x0 - c.x - c.r, 0], [s.x1 - c.x + c.r, 0], [0, s.z0 - c.z - c.r], [0, s.z1 - c.z + c.r]];
          [ox, oz] = exits.reduce((best, e) => (Math.abs(e[0] + e[1]) < Math.abs(best[0] + best[1]) ? e : best));
        }
        if (Math.abs(ox) > Math.abs(px)) px = ox;
        if (Math.abs(oz) > Math.abs(pz)) pz = oz;
      }
    }
    if (!px && !pz) break;
    bus.nudge(px, pz);
    hit = true;
  }
  if (hit) {
    if (Math.abs(bus.speed) > 5) { pow(bus.x, bus.z, time); sounds.crash(); }
    bus.speed *= 0.82;
  }
  // Krock med trafiken: bussen studsar undan och alla ombord blir lite sura.
  let bump = 0, bx = 0, bz = 0;
  const others = city.traffic.circles();
  for (const c of bus.circles()) for (const o of others) {
    const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz) || 0.01;
    const overlap = c.r + o.r - d;
    if (overlap > bump) { bump = overlap; bx = dx / d; bz = dz / d; }
  }
  if (bump > 0) {
    bus.nudge(bx * bump, bz * bump);
    if (Math.abs(bus.speed) > 3) { pow(bus.x, bus.z, time, 'KROCK!'); ride.crash(); sounds.crash(); }
    bus.speed *= 0.7;
  }
  // Fastklämd? Om bussen trycks av både trafik och en vägg, eller gasar utan att komma
  // någonstans, backar trafiken runt omkring undan och släpper förbi bussen.
  const input = crew.player.prev;
  const pushing = input.gas > 0.5 || input.brake > 0.5;
  // Räknas i bildrutor: trafik som trycker mot bussen medan den försöker köra, eller mot en vägg.
  crew.stuck = bump > 0 && (hit || pushing) ? (crew.stuck ?? 0) + 1 : Math.max(0, (crew.stuck ?? 0) - 1);
  if (crew.stuck > 25) {
    crew.stuck = 0;
    city.traffic.makeWay(bus.x + Math.sin(bus.heading) * 4, bus.z + Math.cos(bus.heading) * 4);
    toast('Trafiken backar undan!', crew === B ? 'host' : 'driver');
  }
}

/** Två spelarbussar som kör på varandra knuffas isär. */
function collideBuses(time) {
  let best = 0, bx = 0, bz = 0;
  for (const a of A.bus.circles()) for (const b of B.bus.circles()) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01;
    const overlap = a.r + b.r - d;
    if (overlap > best) { best = overlap; bx = dx / d; bz = dz / d; }
  }
  if (best <= 0) return;
  A.bus.nudge(-bx * best * 0.5, -bz * best * 0.5);
  B.bus.nudge(bx * best * 0.5, bz * best * 0.5);
  if (Math.abs(A.bus.speed) + Math.abs(B.bus.speed) > 5) {
    pow((A.bus.x + B.bus.x) / 2, (A.bus.z + B.bus.z) / 2, time, 'KROCK!');
    sounds.crash();
    A.ride.crash();
    B.ride.crash();
  }
  A.bus.speed *= 0.8;
  B.bus.speed *= 0.8;
}

// Avstigna passagerare går en bit från hållplatsen och försvinner.
const walkers = [];
function handleRideEvents(crew, time) {
  const { bus } = crew, where = crew === B ? 'host' : 'driver'; // B:s skyltar visas i nedre halvan
  for (const e of crew.ride.events.splice(0)) {
    if (e.type === 'pow') { pow(bus.x, bus.z, time, e.text); if (e.text === 'PLING!') sounds.bell(); else sounds.doors(); }
    else if (e.type === 'ok') sounds.ok();
    else if (e.type === 'toast') toast(e.text, crew === B ? 'host' : e.to);
    else if (e.type === 'depart') toast('Klart för avgång!', where);
    else if (e.type === 'alight' && e.stop) {
      const person = new Person(e.look);
      person.group.scale.setScalar(1.25);
      person.group.position.set(e.stop.x + e.stop.side[0] * 2.4 + (Math.random() - 0.5) * 3, 0, e.stop.z + e.stop.side[1] * 2.4 + (Math.random() - 0.5) * 3);
      person.group.rotation.y = Math.atan2(-e.stop.side[1], e.stop.side[0]);
      scene.add(person.group);
      walkers.push({ person, vx: e.stop.side[0] * 1.6, vz: e.stop.side[1] * 1.6, until: time + 2.2 });
      pow(person.group.position.x, person.group.position.z, time, e.happy ? 'TACK!' : 'HMPF!');
      if (!e.happy) sounds.mutter(); else if (e.look.kind?.id === 'coolcat') sounds.meow(); else sounds.thanks();
    }
  }
}
function updateWalkers(dt, time) {
  for (let i = walkers.length - 1; i >= 0; i--) {
    const w = walkers[i];
    w.person.group.position.x += w.vx * dt;
    w.person.group.position.z += w.vz * dt;
    if (time > w.until) { scene.remove(w.person.group); walkers.splice(i, 1); }
  }
}

// --- Dammoln ----------------------------------------------------------------
const puffGeo = new THREE.SphereGeometry(1, 8, 6);
const puffs = Array.from({ length: 30 }, () => {
  const m = ink(new THREE.Mesh(puffGeo, toon(0xf6efdc)), 0.12);
  m.visible = false;
  scene.add(m);
  return { m, life: 0, vx: 0, vz: 0 };
});
let puffIndex = 0;

function updatePuffs(dt) {
  if (phase === 'driving') {
    for (const { bus, player } of crews()) {
      const prev = player.prev;
      const sliding = Math.abs(bus.speed * bus.yawRate) > 6.2;
      const launching = (prev.gas > 0.8 && Math.abs(bus.speed) < 5 && !bus.locked) || (prev.brake > 0.8 && bus.speed > 6);
      if ((sliding || launching) && Math.random() < dt * 22) {
        const p = puffs[puffIndex++ % puffs.length];
        const side = Math.random() < 0.5 ? 1 : -1;
        p.m.position.set(bus.x + Math.cos(bus.heading) * side, 0.3, bus.z - Math.sin(bus.heading) * side);
        p.life = 1;
        p.vx = -Math.sin(bus.heading) * bus.speed * 0.15 + (Math.random() - 0.5);
        p.vz = -Math.cos(bus.heading) * bus.speed * 0.15 + (Math.random() - 0.5);
        p.m.visible = true;
      }
    }
  }
  for (const p of puffs) {
    if (p.life <= 0) continue;
    p.life -= dt * 1.4;
    p.m.position.x += p.vx * dt;
    p.m.position.z += p.vz * dt;
    p.m.position.y += dt * 0.8;
    p.m.scale.setScalar(0.25 + Math.sin(Math.max(0, p.life) * Math.PI) * 0.6);
    if (p.life <= 0) p.m.visible = false;
  }
}

// --- Kamera (utifrån, i garaget) ----------------------------------------------
const focus = new THREE.Vector3(0, 3, -62);
let dist = 80;
let tilt = 0.2; // kamerans höjd: 0 = i marknivå, 1 = rakt uppifrån

function updateCamera(dt, time, aspect) {
  const want = new THREE.Vector3();
  let wantDist, wantTilt = 0.56;
  const list = crews().filter((c) => c.bus);
  if (!list.length || phase === 'map' || phase === 'title') {
    want.set(Math.sin(time * 0.2) * 16, 3, -62); // visa upp bussarna i garaget
    wantDist = 50;
    wantTilt = 0.2;
  } else if (phase === 'choosing') {
    const x = list.reduce((sum, c) => sum + c.bus.x, 0) / list.length;
    const spread = list.length > 1 ? Math.abs(list[0].bus.x - list[1].bus.x) : 0;
    want.set(x, 2.2, GARAGE.bayZ + 4);
    wantDist = 27 + spread * 0.55;
    wantTilt = 0.24;
  } else {
    const b = list[0].bus;
    want.set(b.x, 0, b.z);
    wantDist = 40;
  }
  wantDist *= Math.max(1, 1.6 / aspect);
  const k = Math.min(1, dt * 2.5);
  focus.lerp(want, k);
  dist += (wantDist - dist) * k;
  tilt += (wantTilt - tilt) * k;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.position.set(focus.x, focus.y + dist * tilt, focus.z + dist * Math.sqrt(1 - tilt * tilt));
  camera.lookAt(focus);
  world.sun.target.position.copy(focus);
  world.sun.position.set(focus.x + 45, 95, focus.z + 55);
  const top = phase === 'driving' ? Math.max(...crews().map((c) => Math.abs(c.bus.speed) / c.bus.type.maxSpeed)) : 0;
  $('speed').style.opacity = Math.max(0, (top - 0.8) * 2.5);
}

// --- Bussvalet: kameran går nära och åker med till den buss man har valt ----------
const markers = players.map((p) => {
  const m = ink(new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.6, 4), new THREE.MeshBasicMaterial({ color: p.color })), 0.12);
  m.rotation.x = Math.PI; // spetsen nedåt, pekar på bussen
  m.visible = false;
  scene.add(m);
  return m;
});

function chooseView(crew, aspect, dt, time) {
  const { bus } = crew, mid = (bus.type.frontEnd - bus.type.rear) / 2;
  crew.viewX = crew.viewX === undefined ? bus.x : crew.viewX + (bus.x - crew.viewX) * Math.min(1, dt * 7);
  const wide = aspect > 2.5; // halv skärm: lägre och närmare, så att bussen och pilen ryms på höjden
  const back = (wide ? 16 : 21) * Math.max(1, 1.5 / aspect) + (bus.type.frontEnd > 9 ? 3 : 0);
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.position.set(crew.viewX + 7, wide ? 5 : 6.5, bus.z + mid + back);
  camera.lookAt(crew.viewX, wide ? 2.4 : 1.8, bus.z + mid);
  const roof = { minibuss: 2.75, narbuss: 2.9, stadsbuss: 3.1, dubbeldackare: 4.2, ledbuss: 3.1, limo: 1.6 }[bus.type.id] ?? 3;
  const marker = markers[crew.player.index];
  marker.visible = true;
  marker.scale.setScalar(wide ? 0.7 : 1);
  marker.position.set(bus.x, roof + (wide ? 1.3 : 2) + Math.abs(Math.sin(time * 4)) * 0.6, bus.z + mid);
  marker.rotation.y = time * 2;
}

// --- Förarvyn: förstaperson med ratt och instrumentbräda ----------------------
const fpCamera = new THREE.PerspectiveCamera(60, 1, 0.25, 1400);
fpCamera.rotation.order = 'YXZ';
scene.add(fpCamera);
const cockpit = new THREE.Group();
fpCamera.add(cockpit);
const wheelSpin = new THREE.Group();
{
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c1a22, roughness: 0.8 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x34313d, roughness: 0.6 });
  const part = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); cockpit.add(m); return m; };
  part(3.6, 0.5, 0.9, dark, 0.6, -0.86, -1.05); // instrumentbräda
  part(3.6, 0.04, 0.9, trim, 0.6, -0.6, -1.05);
  part(0.46, 0.14, 0.26, trim, 0, -0.53, -1.0); // instrumenthus
  part(0.1, 2.4, 0.1, dark, -1.05, 0.2, -1.7).rotation.x = 0.12; // vänster stolpe
  part(0.1, 2.4, 0.1, dark, 2.2, 0.2, -1.7).rotation.x = 0.12; // höger stolpe
  part(3.8, 0.3, 0.5, dark, 0.6, 1.05, -1.3); // takkant
  part(0.5, 0.2, 0.05, trim, 0.9, 0.82, -1.1); // backspegel
  const lean = new THREE.Group();
  lean.position.set(0, -0.47, -0.66);
  lean.rotation.x = -0.7;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.034, 8, 28), new THREE.MeshStandardMaterial({ color: 0x0e0d12, roughness: 0.5 }));
  wheelSpin.add(rim);
  for (const a of [0, 2.1, -2.1]) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.27, 0.03), trim);
    spoke.position.set(Math.sin(a) * 0.135, Math.cos(a) * 0.135, 0);
    spoke.rotation.z = -a;
    wheelSpin.add(spoke);
  }
  const mark = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.07), new THREE.MeshBasicMaterial({ color: 0xf5d90a }));
  mark.position.y = 0.27; // gul markering upptill på ratten
  wheelSpin.add(mark);
  lean.add(wheelSpin);
  cockpit.add(lean);
}

function updateFirstPerson(bus, aspect) {
  const [ex, ey, ez] = bus.type.eye;
  const s = Math.sin(bus.heading), c = Math.cos(bus.heading);
  fpCamera.position.set(bus.x + c * ex + s * ez, ey, bus.z - s * ex + c * ez);
  // Titta framåt, lite ner och lite in i kurvan.
  fpCamera.rotation.set(-0.06, bus.heading + Math.PI - bus.steer * 0.35, -bus.body.rotation.z * 0.6);
  fpCamera.aspect = aspect;
  fpCamera.updateProjectionMatrix();
  wheelSpin.rotation.z = -bus.steer * 4.5;
}

// Pilar som visar bussarna på kartan: gul för A, röd för B.
const mapArrows = [0xf5d90a, 0xff5a3c].map((color) => {
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(9, 24, 3), new THREE.MeshBasicMaterial({ color }));
  arrow.rotation.order = 'YXZ';
  arrow.layers.set(1); // syns bara på kartan
  scene.add(arrow);
  return arrow;
});

// Kartan ritas till en egen yta, så att den kan läggas halvgenomskinlig över förarvyn.
const mapTarget = new THREE.WebGLRenderTarget(2, 2, { samples: 4 });
const mapQuad = new THREE.ShaderMaterial({
  uniforms: { tex: { value: mapTarget.texture }, alpha: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tex; uniform float alpha; varying vec2 vUv;
    void main() {
      gl_FragColor = vec4(texture2D(tex, vUv).rgb, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  transparent: true, depthTest: false, depthWrite: false,
});
const mapScene = new THREE.Scene();
mapScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mapQuad));
const mapCamera = new THREE.OrthographicCamera(-120, 120, 120, -120, 1, 700);
mapCamera.up.set(0, 0, -1);
mapCamera.layers.enable(1);

/**
 * Rita en besättnings karta. small = liten ruta, big = rutan när Select hålls in
 * (båda { x, y, w, h } med y nerifrån). Kartan växer mjukt mellan dem.
 */
function drawMiniMap(crew, small, big, wantBig, frame, dt, h) {
  const { bus } = crew;
  crew.zoom += ((wantBig ? 1 : 0) - crew.zoom) * Math.min(1, dt * 9);
  const e = crew.zoom * crew.zoom * (3 - 2 * crew.zoom);
  const mix = (a, b) => a + (b - a) * e;
  const rx = mix(small.x, big.x), ry = mix(small.y, big.y), rw = mix(small.w, big.w), rh = mix(small.h, big.h);
  const cs = city.size, cityX = (cs.x0 + cs.x1) / 2, cityZ = (cs.z0 + cs.z1) / 2 - 14;
  const need = Math.max((cs.z1 - cs.z0 + 70) / 2, (cs.x1 - cs.x0 + 30) / 2 / (rw / rh)); // så att hela staden ryms
  const half = mix(120, need), mx = mix(bus.x, cityX), mz = mix(bus.z, cityZ);
  mapCamera.left = (-half * rw) / rh; mapCamera.right = (half * rw) / rh;
  mapCamera.top = half; mapCamera.bottom = -half;
  mapCamera.updateProjectionMatrix();
  mapArrows.forEach((arrow, i) => {
    const b = [A, B][i].bus;
    arrow.visible = !!b && (i === 0 || mode === 'duo');
    if (!arrow.visible) return;
    arrow.position.set(b.x, 170, b.z);
    arrow.rotation.set(Math.PI / 2, b.heading, 0);
    arrow.scale.setScalar(mix(1, half / 110));
  });
  mapCamera.position.set(mx, 320, mz);
  mapCamera.lookAt(mx, 0, mz);
  const ratio = renderer.getPixelRatio();
  mapTarget.setSize(Math.round(rw * ratio), Math.round(rh * ratio));
  renderer.setRenderTarget(mapTarget);
  renderer.render(scene, mapCamera);
  renderer.setRenderTarget(null);
  mapQuad.uniforms.alpha.value = 1 - 0.22 * e; // lite genomskinlig när den är stor
  renderer.setViewport(Math.round(rx), Math.round(ry), Math.round(rw), Math.round(rh));
  renderer.setScissor(Math.round(rx), Math.round(ry), Math.round(rw), Math.round(rh));
  renderer.autoClear = false; // rita ovanpå förarvyn i stället för att sudda den
  renderer.render(mapScene, postCamera);
  renderer.autoClear = true;
  Object.assign(frame.style, { left: `${rx}px`, top: `${h - ry - rh}px`, width: `${rw}px`, height: `${rh}px` });
}

// --- Bussvärdens ruta: avmattade färger utom i uppmärksamhetskonen ------------
const hostTarget = new THREE.WebGLRenderTarget(2, 2, { samples: 4 });
const postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const postMaterial = new THREE.ShaderMaterial({
  uniforms: {
    tex: { value: hostTarget.texture }, a: { value: new THREE.Vector2() }, l: { value: new THREE.Vector2() },
    r: { value: new THREE.Vector2() }, aspect: { value: 1 }, on: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `
    uniform sampler2D tex; uniform vec2 a, l, r; uniform float aspect, on; varying vec2 vUv;
    float edge(vec2 p, vec2 p0, vec2 p1) { vec2 e = p1 - p0; return (e.x * (p.y - p0.y) - e.y * (p.x - p0.x)) / length(e); }
    void main() {
      vec4 c = texture2D(tex, vUv);
      vec2 k = vec2(aspect, 1.0);
      vec2 p = vUv * k, A = a * k, L = l * k, R = r * k;
      float s = sign(edge(R, A, L));
      float d = min(min(s * edge(p, A, L), s * edge(p, L, R)), s * edge(p, R, A));
      float inside = on * smoothstep(-0.02, 0.03, d);
      float g = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      vec3 dull = mix(vec3(g), c.rgb, 0.72) * 0.94; // utanför: aningen blekare
      vec3 vivid = mix(vec3(g), c.rgb, 1.3) * 1.04; // i konen: aningen mer färg
      gl_FragColor = vec4(mix(mix(c.rgb, dull, on), vivid, inside), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  depthTest: false,
});
const postScene = new THREE.Scene();
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial));

// Utsikten genom bussens fönster: en kamera som tittar ut åt vänster från bussen.
const sideTarget = new THREE.WebGLRenderTarget(1024, 256);
const sideCamera = new THREE.PerspectiveCamera(34, 4, 0.5, 700);
A.ride.setBackdrop(sideTarget.texture);
const lookAt = new THREE.Vector3();

function renderSideView(bus) {
  const mid = (bus.type.frontEnd - bus.type.rear) / 2;
  const s = Math.sin(bus.heading), c = Math.cos(bus.heading);
  sideCamera.position.set(bus.x + s * mid + c * 1.4, 2.4, bus.z + c * mid - s * 1.4);
  sideCamera.lookAt(lookAt.set(sideCamera.position.x + c, 2.6, sideCamera.position.z - s)); // vänster om bussen
  bus.body.visible = false;
  if (bus.trailer) bus.trailer.visible = false;
  scene.background = sky;
  renderer.setRenderTarget(sideTarget);
  renderer.render(scene, sideCamera);
  renderer.setRenderTarget(null);
  bus.body.visible = true;
  if (bus.trailer) bus.trailer.visible = true;
}

function renderHostPanel(w, lower) {
  const { ride } = A;
  renderSideView(A.bus);
  const ratio = renderer.getPixelRatio();
  hostTarget.setSize(Math.round(w * ratio), Math.round(lower * ratio));
  ride.fitCamera(w / lower);
  scene.background = interiorBackdrop;
  renderer.setRenderTarget(hostTarget);
  renderer.render(scene, ride.camera);
  renderer.setRenderTarget(null);
  const u = postMaterial.uniforms;
  const pts = ride.conePoints();
  [u.a, u.l, u.r].forEach((uni, i) => {
    const v = pts[i].project(ride.camera);
    uni.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
  });
  u.aspect.value = w / lower;
  u.on.value = phase === 'driving' ? 1 : 0;
  renderer.setViewport(0, 0, w, lower);
  renderer.setScissor(0, 0, w, lower);
  renderer.render(postScene, postCamera);
}

// --- Foto -------------------------------------------------------------------
let photoBy = null;
let photoBusy = false;
$('version').textContent = `version ${VERSION} · historik`;

async function takePhoto(by) {
  if (photoBusy) return;
  photoBusy = true;
  const pending = capture(renderer.domElement); // bilden läses av direkt
  $('flash').classList.remove('go');
  void $('flash').offsetWidth;
  $('flash').classList.add('go');
  const blob = await pending;
  const where = await savePhoto(blob, by);
  toast(where === 'moln' ? `Klick! ${by} tog ett foto. Sparat i molnet.`
    : where === 'ingen-kod' ? 'Fotot sparades inte. Skriv in familjekoden under Inställningar på kartan.'
      : 'Fotot kunde inte sparas. Kontrollera nätet och familjekoden.');
  setTimeout(() => { photoBusy = false; }, 500);
}

// --- Ladda om från soffan ----------------------------------------------------
// Håll Back + Start en sekund. Spelet kollar också om en nyare version har publicerats.
let reloadTimer = 0;
function updateReload(dt) {
  reloadTimer = reloadHeld() ? reloadTimer + dt : 0;
  if (reloadTimer > 1) {
    reloadTimer = -100;
    toast('Laddar om …');
    location.reload();
  }
}
async function checkVersion() {
  try {
    const { version } = await fetch('./version.json', { cache: 'no-store' }).then((r) => r.json());
    if (version > VERSION) {
      $('update').hidden = false;
      $('update').textContent = `Version ${version} finns! Håll Back + Start för att ladda om`;
    }
  } catch { /* inget nät just nu */ }
}
setInterval(checkVersion, 30000);

// --- Spelloop ---------------------------------------------------------------
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  const inputs = pollInput();
  updateReload(dt);
  updatePlayers(dt, inputs, time);

  const playing = phase === 'choosing' || phase === 'driving';
  const active = playing ? crews() : [];
  const drivingNow = phase === 'driving' && !result;
  // Ljudet: försök väcka det vid varje knapptryck, och låt motorn följa den snabbaste bussen.
  if (!audioReady() && anyPadButton()) unlockAudio();
  if (!drivingNow) sounds.horn(false);
  const loud = drivingNow ? active.reduce((best, c) => (Math.abs(c.bus.speed) / c.bus.type.maxSpeed > Math.abs(best.bus.speed) / best.bus.type.maxSpeed ? c : best)) : null;
  setEngine(loud ? Math.abs(loud.bus.speed) / loud.bus.type.maxSpeed : 0, loud ? (loud.player.prev.gas ?? 0) : 0, drivingNow);
  $('sound').hidden = audioReady() || phase === 'title';

  for (const c of active) collide(c, time);
  if (active.length > 1) collideBuses(time);
  city.update(dt, time);
  const blockers = phase === 'driving' ? active.flatMap((c) => c.bus.circles()) : [];
  for (const car of city.traffic.update(dt, blockers)) { pow(car.x, car.z, time, 'TUUT!'); sounds.honk(); }
  for (const c of active) { c.bus.sync(); handleRideEvents(c, time); }
  updateWalkers(dt, time);
  updatePuffs(dt);
  updateHud(inputs);

  // Skärmens rutor. Chaufför + bussvärd: förarvy överst, bussvärd underst.
  // Två chaufförer: A i övre halvan, B i nedre.
  const w = innerWidth, h = innerHeight;
  const firstPerson = phase === 'driving';
  const duo = firstPerson && active.length > 1;
  const split = !!host && playing;
  const lower = split ? Math.round(h * SPLIT) : 0;
  const halfH = Math.round(h / 2);
  // Varje förarruta: { crew, y (nerifrån), height, top (uppifrån) }
  const views = !firstPerson ? [] : duo
    ? [{ crew: A, y: h - halfH, height: halfH, top: 0 }, { crew: B, y: 0, height: h - halfH, top: halfH }]
    : [{ crew: A, y: lower, height: h - lower, top: 0 }];
  updateCamera(dt, time, w / (h - lower));
  updatePows(time, firstPerson ? views : [{ crew: null, top: 0, height: h - lower }]);
  document.body.classList.toggle('fp', firstPerson);

  const pass = (x, y, pw, ph, cam) => {
    renderer.setViewport(x, y, pw, ph);
    renderer.setScissor(x, y, pw, ph);
    renderer.render(scene, cam);
  };
  scene.background = sky;
  renderer.shadowMap.needsUpdate = true; // skuggorna räknas en gång per bild
  if (firstPerson) {
    const margin = Math.round(h * 0.03), size = Math.round(h * (duo ? 0.17 : 0.2));
    views.forEach((v, i) => {
      const { bus } = v.crew;
      // I förarvyn göms den egna karossen. Kartan ritas ovanpå, med bussen synlig.
      updateFirstPerson(bus, w / v.height);
      cockpit.visible = true;
      bus.body.visible = false;
      pass(0, v.y, w, v.height, fpCamera);
      bus.body.visible = true;
      cockpit.visible = false;
      // Liten karta: uppe till vänster, eller till höger i varje halva när två kör.
      const small = duo
        ? { x: w - margin - size, y: v.y + v.height - margin - size - (i === 0 ? Math.round(h * 0.055) : 0), w: size, h: size }
        : { x: margin, y: h - margin - Math.round(h * 0.085) - size, w: size, h: size };
      const big = { x: margin, y: v.y + margin, w: w - margin * 2, h: v.height - margin * 2 };
      // Håller spelaren in Select växer kartan upp över hela rutan och visar hela staden.
      const wantBig = duo ? inputs[v.crew.player.index].map : players.some((p) => p.joined && inputs[p.index].map);
      scene.background = sky;
      drawMiniMap(v.crew, small, big, wantBig, $(i ? 'mapFrame2' : 'mapFrame'), dt, h);
    });
    $('mapFrame2').style.display = duo ? 'block' : 'none';
  } else if (phase === 'choosing') {
    // Bussvalet: en ruta per chaufför, med kameran nära den valda bussen.
    cockpit.visible = false;
    if (active.length > 1) {
      chooseView(A, w / halfH, dt, time);
      chooseView(B, w / (h - halfH), dt, time); // sätter B:s markör på plats
      chooseView(A, w / halfH, 0, time);
      pass(0, h - halfH, w, halfH, camera);
      chooseView(B, w / (h - halfH), 0, time);
      pass(0, 0, w, h - halfH, camera);
    } else {
      chooseView(A, w / (h - lower), dt, time);
      pass(0, lower, w, h - lower, camera);
    }
  } else {
    cockpit.visible = false;
    pass(0, lower, w, h - lower, camera);
  }
  if (phase !== 'choosing') for (const m of markers) m.visible = false;
  if (window.__overview) { // felsökning: hela staden uppifrån
    camera.position.set(...window.__overview.from);
    camera.lookAt(...window.__overview.at);
    pass(0, lower, w, h - lower, camera);
  }
  if (split) renderHostPanel(w, lower);

  if (photoBy) {
    takePhoto(photoBy);
    photoBy = null;
  }
});

if (location.hash === '#debug') {
  window.__game = {
    get bus() { return A.bus; }, ride: A.ride, A, B, world, loadLevel,
    get city() { return city; }, get result() { return result; }, get mode() { return mode; }, get phase() { return phase; },
  };
}
