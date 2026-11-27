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
const ride = new Ride(scene, null);

// --- Banor --------------------------------------------------------------------
const LAST_LEVEL = 30;
const store = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
let unlocked = Math.min(LAST_LEVEL, store('jans-spel-bana', 1)); // högsta bana som är upplåst
let level = unlocked;
let city = null;
let result = null; // null medan man spelar, annars 'won' eller 'lost'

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
  ride.setWorld(city);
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
// Limousinen för bonusbanorna tar mittenplatsen när det är dags.
const limo = new Bus(BUS_TYPES.find((type) => type.bonus));
limo.addTo(scene);
function parkAll() {
  const bonus = isBonus(level);
  garageBuses.forEach((b, i) => {
    b.place(GARAGE.bayX(i, garageBuses.length), GARAGE.bayZ, 0);
    b.group.visible = !(bonus && i === 2);
  });
  limo.place(0, GARAGE.bayZ, 0);
  limo.group.visible = bonus;
}
parkAll();

// --- Spelare och roller -----------------------------------------------------
const players = [
  { name: 'Spelare 1', color: 0x2f7fd1, css: '#2f7fd1' },
  { name: 'Spelare 2', color: 0xd8362a, css: '#d8362a' },
].map((p, index) => ({ ...p, index, joined: false, prev: {} }));

let driver = null; // spelaren som kör
let host = null; // spelaren som är bussvärd
let phase = 'title'; // 'title' | 'map' | 'choosing' | 'driving'
let mapShown = ''; // senast ritade karta (bana och upplåsning)
let choice = 2;
let bus = null;
let swapHeld = 0;
let swapDone = false;
let blinkLit = false;
let turned = false; // har bussen börjat svänga åt det håll den blinkar?

function finish(outcome) {
  result = outcome;
  const p = city.params;
  let html;
  if (outcome === 'won') {
    // Stjärnor: en för klarad bana, två med högst två sura, tre helt utan sura.
    const stars = 1 + (ride.unhappy <= 2 ? 1 : 0) + (ride.unhappy === 0 ? 1 : 0);
    const best = store('jans-spel-stjarnor', {});
    best[level] = Math.max(best[level] ?? 0, stars);
    try {
      localStorage.setItem('jans-spel-stjarnor', JSON.stringify(best));
      unlocked = Math.max(unlocked, Math.min(LAST_LEVEL, Math.floor(level) + 1));
      localStorage.setItem('jans-spel-bana', JSON.stringify(unlocked));
    } catch { /* privat läge: framstegen sparas inte */ }
    html = `<b>${isBonus(level) ? 'Bonusbanan' : `Bana ${level}`} klar!</b><span class="stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>`
      + `<small>${ride.happy} nöjda · ${ride.unhappy} sura</small><small>Tryck A för kartan</small>`;
  } else {
    html = `<b>Tiden är ute!</b><small>${ride.happy} av ${p.target} nöjda resenärer</small><small>Tryck A för att försöka igen</small>`;
  }
  if (outcome === 'won') sounds.win();
  $('result').innerHTML = html;
  $('result').hidden = false;
}

function giveBus() {
  parkAll();
  for (const b of [...garageBuses, limo]) b.blink = null;
  bus = isBonus(level) ? limo : garageBuses[choice];
  bus.locked = false;
  ride.setBus(bus.type, driver.color, host?.color ?? 0x888888);
}

function updatePlayers(dt, inputs, time) {
  const pressedOf = (p) => {
    const input = inputs[p.index];
    const out = {};
    for (const k of ['confirm', 'back', 'photo', 'bell', 'blinkL', 'blinkR', 'horn']) out[k] = input[k] && !p.prev[k];
    const dir = input.steer > 0.5 ? 1 : input.steer < -0.5 ? -1 : 0;
    out.dir = dir !== p.prev.dir ? dir : 0;
    out.dirNow = dir;
    const dirY = input.moveY > 0.5 ? 1 : input.moveY < -0.5 ? -1 : 0;
    out.dirY = dirY !== p.prev.dirY ? dirY : 0;
    out.dirYNow = dirY;
    return out;
  };

  for (const p of players) {
    const input = inputs[p.index];
    if (!p.joined && input.active) {
      p.joined = true;
      if (input.nonStandard) toast(`${p.name}: kontrollen har ovanlig knapplayout, knapparna kan sitta fel.`);
      p.prev = { ...input, dir: input.steer > 0.5 ? 1 : input.steer < -0.5 ? -1 : 0, confirm: true };
      if (!driver) { driver = p; phase = 'map'; }
      else {
        host = p;
        // Samma spelare som körde förra gången kör nu också.
        if (store('jans-spel-chauffor', driver.index) === host.index) [driver, host] = [host, driver];
        ride.setColors(driver.color, host.color);
      }
    }
  }

  const dIn = driver && inputs[driver.index], dP = driver && pressedOf(driver);
  const hIn = host && inputs[host.index], hP = host ? pressedOf(host) : {};

  if (phase === 'map' && settingsOpen()) {
    // Inställningarna ligger ovanpå kartan. Tangentbordsspelare skriver direkt i stället.
    if (inputs[driver.index].source === 'pad') updateSettings(dP);
  } else if (phase === 'map') {
    if (dP.photo) openSettings($('settings')); // Y öppnar inställningarna
    // Stadskartan: vänster/höger väljer bland upplåsta banor, A kör.
    if (dP.dir || dP.dirY) {
      const list = selectable();
      const at = Math.max(0, list.indexOf(level));
      level = list[Math.max(0, Math.min(list.length - 1, at + (dP.dir || -dP.dirY)))];
    }
    if (dP.confirm) {
      loadLevel(level);
      phase = 'choosing';
      giveBus();
    }
  } else if (phase === 'choosing') {
    if (dP.back) phase = 'map';
    if (dP.dir && !isBonus(level)) {
      choice = (choice + dP.dir + garageBuses.length) % garageBuses.length;
      giveBus();
    }
    if (dP.confirm) phase = 'driving';
    bus.update(dt, null);
  } else if (phase === 'driving' && result) {
    // Banan är slut: A går vidare (eller försöker igen).
    bus.locked = true;
    bus.update(dt, null);
    if (dP.confirm) {
      if (result === 'won') {
        // Tillbaka till kartan, med nästa bana vald.
        // Efter bana 9, 19 och 29 väntar en hemlig bonusbana.
        level = BONUS_AFTER.includes(level) ? level + 0.5 : Math.min(LAST_LEVEL, Math.floor(level) + 1);
        if (isBonus(level)) toast('En hemlig bonusbana har dykt upp!');
        result = null;
        $('result').hidden = true;
        phase = 'map';
      } else {
        loadLevel(level);
        phase = 'choosing';
        giveBus();
      }
    }
  } else if (phase === 'driving') {
    const still = Math.abs(bus.speed) < 0.3;
    if (dP.back && still && !ride.doorsOpen) {
      phase = 'choosing';
      loadLevel(level);
      giveBus();
    } else {
      bus.update(dt, dIn);
    }
    // Tutan: fordon framför bussen skyndar på.
    sounds.horn(!!dIn.horn);
    if (dP.horn) {
      pow(bus.x + Math.sin(bus.heading) * 12, bus.z + Math.cos(bus.heading) * 12, time, 'TUUUT!');
      city.traffic.honkedAt(bus.x, bus.z, bus.heading);
    }
    // Blinkers: LB/RB slår på och av. De slår av sig själva efter svängen.
    for (const [key, side] of [['blinkL', 'left'], ['blinkR', 'right']]) {
      if (dP[key]) { bus.blink = bus.blink === side ? null : side; turned = false; }
    }
    if (bus.blink) {
      const into = bus.blink === 'left' ? -bus.steer : bus.steer;
      if (into > 0.25) turned = true;
      else if (turned && Math.abs(bus.steer) < 0.06) bus.blink = null;
    }
    // Banan är klar när tillräckligt många har klivit av nöjda. Ingen tidsgräns.
    if (ride.happy >= city.params.target) finish('won');
    // Rollbyte: håll in Start en stund, så att det inte händer av misstag.
    const holding = host && (dIn.swap || hIn.swap) && !reloadHeld();
    swapHeld = holding ? swapHeld + dt : 0;
    if (holding && swapHeld > 0.7 && !swapDone) {
      swapDone = true;
      if (still) {
        [driver, host] = [host, driver];
        ride.setColors(driver.color, host.color);
        toast(`Rollbyte! ${driver.name} kör nu.`);
        try { localStorage.setItem('jans-spel-chauffor', JSON.stringify(driver.index)); } catch { /* privat läge */ }
      } else toast('Stanna bussen för att byta roll.');
    }
    if (!holding) swapDone = false;
  }
  if (bus && !result && phase !== 'map') ride.update(dt, bus, phase === 'driving' ? hIn : null, hP, time);
  // Blinkers: tick när lampan tänds, tock när den släcks.
  const lit = !!bus?.flash(time);
  if (bus?.blink && lit !== blinkLit) sounds.blink(lit);
  blinkLit = lit;

  for (const p of players) {
    const pr = p === driver ? dP : p === host ? hP : null;
    if (pr?.photo && phase !== 'map' && phase !== 'title') photoBy ??= p.name;
    const input = inputs[p.index];
    p.prev = { ...input, dir: pr ? pr.dirNow : 0, dirY: pr ? pr.dirYNow : 0 };
  }
}

// --- Textrutor --------------------------------------------------------------
const shown = {};
function setHtml(id, html) {
  if (shown[id] !== html) $(id).innerHTML = shown[id] = html;
}

function updateHud(inputs) {
  const playing = phase === 'choosing' || phase === 'driving';
  const split = !!host && playing;
  document.body.classList.toggle('split', split);
  $('logo').classList.toggle('small', phase !== 'title');
  $('score').hidden = !playing;
  // Stadskartan
  $('map').hidden = phase !== 'map';
  document.body.classList.toggle('onmap', phase === 'map');
  $('driverBox').hidden = phase === 'map';
  $('hostBox').hidden = phase === 'map' && !!host;
  if (phase === 'map') {
    const key = `${level}/${unlocked}/${getCode() ? 1 : 0}`;
    if (mapShown !== key) { mapShown = key; drawMap($('map'), { selected: level, unlocked, stars: store('jans-spel-stjarnor', {}), cloud: !!getCode() }); }
    return;
  }
  mapShown = '';

  const who = (p, role) => `<div class="who" style="color:${p.css}">${p.name} · ${role}</div>`;
  if (!driver) {
    setHtml('driverBox', '<div class="who">Chaufför</div><h2 class="comic">Tryck på en knapp!</h2><small>Handkontroll, eller WASD / piltangenterna</small>');
  } else {
    const pad = inputs[driver.index].source === 'pad';
    const t = bus.type;
    $('driverBox').style.setProperty('--c', driver.css);
    if (phase === 'choosing') {
      setHtml('driverBox', `${who(driver, 'väljer buss')}<h2 class="comic">◀ ${t.name} ▶</h2><small>${t.blurb} · ${ride.seats.length} sittplatser</small>`
        + `<small>${levelName(level)}: ${city.params.target} nöjda ${isBonus(level) ? 'Cool Cats' : 'resenärer'}${' · B = kartan'}</small>`
        + `<small>${pad ? (isBonus(level) ? 'A = kör' : 'Spak vänster/höger = byt buss · A = kör') : (isBonus(level) ? 'Mellanslag/Enter = kör' : 'Vänster/höger = byt buss · Mellanslag/Enter = kör')}</small>`);
    } else {
      const off = [...ride.wantsOff()].map(([n, c]) => `${n} ${c}`).join(' · ') || 'ingen';
      const mid = (t.frontEnd - t.rear) / 2;
      const cx = bus.x + Math.sin(bus.heading) * mid, cz = bus.z + Math.cos(bus.heading) * mid;
      const nearStop = city.stops.find((st) => Math.hypot(st.x - cx, st.z - cz) < 7);
      const status = ride.doorsOpen ? `<b class="warn">Dörrarna öppna.</b> ${ride.message}`
        : nearStop && nearStop !== ride.lastStop ? `<b class="warn">${nearStop.name}: stanna här!</b>`
          : `Ska av: ${off} · väntar: ${city.stops.map((st) => `${st.name} ${st.waiting.length}`).join(', ')}`;
      setHtml('driverBox', `${who(driver, 'chaufför')}<h2 class="comic"><span class="big">${Math.round(Math.abs(bus.speed) * 3.6)} km/h</span>${t.name}</h2>`
        + `<small>${status}</small><small>${pad ? 'RT/A gas · LT broms/back · LB/RB blinkers · X tuta · B byt buss · Y foto' : 'Gas/broms/styr · Q eller Backsteg byt buss'}${host ? (pad ? ' · håll Start = byt roll' : ' · håll E/O = byt roll') : ''}</small>`);
    }
  }

  if (!host) {
    setHtml('hostBox', driver
      ? '<div class="who">Ledig plats</div><h2 class="comic">Bli bussvärd!</h2><small>Tryck på en knapp på den andra kontrollen</small>'
      : '<div class="who">Bussvärd</div><h2 class="comic">Två spelare</h2><small>En kör, en tar hand om passagerarna</small>');
    $('hostBox').style.setProperty('--c', '#6b3fa0');
  } else {
    const pad = inputs[host.index].source === 'pad';
    $('hostBox').style.setProperty('--c', host.css);
    const help = ride.needsHelp();
    const line = phase !== 'driving' ? 'Väntar på att chauffören väljer buss'
      : ride.doorsOpen ? '<b class="warn">Ge klartecken när alla är på plats!</b>'
        : help ? `${help} passagerare behöver dig` : 'Lugnt ombord';
    setHtml('hostBox', `${who(host, 'bussvärd')}<h2 class="comic"><span class="big">${ride.onboard} ombord</span>Bussvärd</h2>`
      + `<small>${line}</small><small>${pad ? 'Spak gå · A hjälp/biljett · X klartecken · håll Start = byt roll' : 'Gå med riktningstangenter · Mellanslag/Enter hjälp · R/L klartecken · håll E/O = byt roll'}</small>`);
  }
  setHtml('score', `<b class="comic plain">${levelName(level)}</b> &nbsp; Nöjda <b class="comic">${ride.happy}/${city.params.target}</b> &nbsp; Sura <b class="comic sour">${ride.unhappy}</b>`);
  $('blink').textContent = bus?.blink && phase === 'driving' ? (bus.blink === 'left' ? '◀' : '▶') : '';
  $('blink').className = `comic ${bus?.blink ?? ''} ${bus && bus.blinkMats.left.emissiveIntensity + bus.blinkMats.right.emissiveIntensity > 0 ? 'on' : ''}`;
}

let toastTimer;
/** Visa en kort skylt. where = 'driver' (chaufförens ruta) eller 'host' (bussvärdens). */
function toast(text, where = 'driver') {
  $('toast').className = `caption show ${where}`;
  $('toast').textContent = text;
  $('toast').classList.add('show');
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
function updatePows(time, panel, view = camera) {
  for (let i = pows.length - 1; i >= 0; i--) {
    const p = pows[i];
    if (time > p.until) { p.el.remove(); pows.splice(i, 1); continue; }
    projected.copy(p.pos).project(view);
    p.el.style.visibility = projected.z < 1 ? 'visible' : 'hidden'; // inte bakom kameran
    p.el.style.left = `${(projected.x * 0.5 + 0.5) * innerWidth}px`;
    p.el.style.top = `${(-projected.y * 0.5 + 0.5) * panel}px`;
  }
}

function collide(time) {
  if (!bus) return;
  // Knuffa ut bussen ur hus, vatten och murar. Varje hinder är en rektangel.
  let hit = false;
  for (let round = 0; round < 2; round++) {
    let px = 0, pz = 0;
    for (const c of bus.circles()) {
      for (const s of city.solids) {
        const nx = Math.max(s.x0, Math.min(s.x1, c.x)), nz = Math.max(s.z0, Math.min(s.z1, c.z));
        let dx = c.x - nx, dz = c.z - nz;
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
}

// Avstigna passagerare går en bit från hållplatsen och försvinner.
const walkers = [];
function handleRideEvents(time) {
  for (const e of ride.events.splice(0)) {
    if (e.type === 'pow') { pow(bus.x, bus.z, time, e.text); if (e.text === 'PLING!') sounds.bell(); else sounds.doors(); }
    else if (e.type === 'ok') sounds.ok();
    else if (e.type === 'toast') toast(e.text, e.to);
    else if (e.type === 'depart') toast('Klart för avgång!');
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
  if (bus && phase === 'driving') {
    const prev = driver.prev;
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

// --- Kamera -----------------------------------------------------------------
const focus = new THREE.Vector3(0, 3, -62);
let dist = 80;
let tilt = 0.2; // kamerans höjd: 0 = i marknivå, 1 = rakt uppifrån

function updateCamera(dt, time, aspect) {
  const want = new THREE.Vector3();
  let wantDist, wantTilt = 0.56;
  if (!bus || phase === 'map') {
    want.set(Math.sin(time * 0.2) * 16, 3, -62); // visa upp bussarna i garaget
    wantDist = 50;
    wantTilt = 0.2;
  } else if (phase === 'choosing') {
    want.set(bus.x, 2.2, GARAGE.bayZ + 4);
    wantDist = 27;
    wantTilt = 0.24;
  } else {
    const mid = (bus.type.frontEnd - bus.type.rear) / 2 + bus.speed * 0.7;
    want.set(bus.x + Math.sin(bus.heading) * mid, 0, bus.z + Math.cos(bus.heading) * mid);
    wantDist = 40 + Math.abs(bus.speed) * 0.8;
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
  const top = bus && phase === 'driving' ? Math.abs(bus.speed) / bus.type.maxSpeed : 0;
  $('speed').style.opacity = Math.max(0, (top - 0.8) * 2.5);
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
  const tilt = new THREE.Group();
  tilt.position.set(0, -0.47, -0.66);
  tilt.rotation.x = -0.7;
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
  tilt.add(wheelSpin);
  cockpit.add(tilt);
}

function updateFirstPerson(aspect) {
  const [ex, ey, ez] = bus.type.eye;
  const s = Math.sin(bus.heading), c = Math.cos(bus.heading);
  fpCamera.position.set(bus.x + c * ex + s * ez, ey, bus.z - s * ex + c * ez);
  // Titta framåt, lite ner och lite in i kurvan.
  fpCamera.rotation.set(-0.06, bus.heading + Math.PI - bus.steer * 0.35, -bus.body.rotation.z * 0.6);
  fpCamera.aspect = aspect;
  fpCamera.updateProjectionMatrix();
  wheelSpin.rotation.z = -bus.steer * 4.5;
}

const mapArrow = new THREE.Mesh(new THREE.ConeGeometry(9, 24, 3), new THREE.MeshBasicMaterial({ color: 0xf5d90a }));
mapArrow.rotation.order = 'YXZ';
mapArrow.layers.set(1); // syns bara på kartan
scene.add(mapArrow);

// Liten karta uppifrån, så att chauffören hittar hållplatserna.
let mapZoom = 0; // 0 = liten karta i hörnet, 1 = helskärm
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
ride.setBackdrop(sideTarget.texture);
const lookAt = new THREE.Vector3();

function renderSideView() {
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
  renderSideView();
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
  // Ljudet: försök väcka det vid varje knapptryck, och låt motorn följa farten.
  if (!audioReady() && anyPadButton()) unlockAudio();
  const drivingNow = phase === 'driving' && bus && !result;
  if (!drivingNow) sounds.horn(false);
  setEngine(drivingNow ? Math.abs(bus.speed) / bus.type.maxSpeed : 0, drivingNow ? (driver.prev.gas ?? 0) : 0, !!drivingNow);
  $('sound').hidden = audioReady() || phase === 'title';
  updatePlayers(dt, inputs, time);
  collide(time);
  city.update(dt, time);
  for (const car of city.traffic.update(dt, bus && phase === 'driving' ? bus.circles() : [])) { pow(car.x, car.z, time, 'TUUT!'); sounds.honk(); }
  bus?.sync();
  if (bus) handleRideEvents(time);
  updateWalkers(dt, time);
  updatePuffs(dt);
  updateHud(inputs);

  // Två serierutor: chauffören överst, bussvärden underst.
  const w = innerWidth, h = innerHeight;
  const split = !!host && (phase === 'choosing' || phase === 'driving');
  const lower = split ? Math.round(h * SPLIT) : 0;
  const firstPerson = phase === 'driving';
  updateCamera(dt, time, w / (h - lower));
  const view = firstPerson ? fpCamera : camera;
  if (firstPerson) updateFirstPerson(w / (h - lower));
  cockpit.visible = firstPerson;
  updatePows(time, h - lower, view);
  document.body.classList.toggle('fp', firstPerson);

  const pass = (x, y, pw, ph, cam) => {
    renderer.setViewport(x, y, pw, ph);
    renderer.setScissor(x, y, pw, ph);
    renderer.render(scene, cam);
  };
  scene.background = sky;
  renderer.shadowMap.needsUpdate = true; // skuggorna räknas en gång per bild
  if (firstPerson) {
    // I förarvyn göms den egna karossen. Kartan ritas ovanpå, med bussen synlig.
    bus.body.visible = false;
    pass(0, lower, w, h - lower, fpCamera);
    bus.body.visible = true;
    cockpit.visible = false;
    // Håller någon in Select växer kartan upp till helskärm och visar hela staden.
    const wantBig = players.some((p) => p.joined && inputs[p.index].map) ? 1 : 0;
    mapZoom += (wantBig - mapZoom) * Math.min(1, dt * 9);
    const e = mapZoom * mapZoom * (3 - 2 * mapZoom);
    const mix = (a, b) => a + (b - a) * e;
    const size = Math.round(h * 0.2), margin = Math.round(h * 0.03);
    const rw = mix(size, w - margin * 2), rh = mix(size, h - lower - margin * 2);
    const rx = margin, ry = mix(h - margin - Math.round(h * 0.085) - size, lower + margin);
    const cs = city.size, cityX = (cs.x0 + cs.x1) / 2, cityZ = (cs.z0 + cs.z1) / 2 - 14;
    const need = Math.max((cs.z1 - cs.z0 + 70) / 2, (cs.x1 - cs.x0 + 30) / 2 / (rw / rh)); // så att hela staden ryms
    const half = mix(120, need), mx = mix(bus.x, cityX), mz = mix(bus.z, cityZ);
    mapCamera.left = (-half * rw) / rh; mapCamera.right = (half * rw) / rh;
    mapCamera.top = half; mapCamera.bottom = -half;
    mapCamera.updateProjectionMatrix();
    mapArrow.position.set(bus.x, 170, bus.z);
    mapArrow.rotation.set(Math.PI / 2, bus.heading, 0);
    mapArrow.scale.setScalar(mix(1, half / 110));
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
    Object.assign($('mapFrame').style, { left: `${rx}px`, top: `${h - ry - rh}px`, width: `${rw}px`, height: `${rh}px` });
  } else {
    pass(0, lower, w, h - lower, camera);
  }
  if (window.__overview) { // felsökning: hela staden uppifrån
    camera.position.set(...window.__overview.from);
    camera.lookAt(...window.__overview.at);
    pass(0, lower, w, h - lower, camera);
  }
  if (split) {
    renderHostPanel(w, lower);
  }

  if (photoBy) {
    takePhoto(photoBy);
    photoBy = null;
  }
});

if (location.hash === '#debug') window.__game = { get bus() { return bus; }, ride, world, get city() { return city; }, get result() { return result; }, loadLevel };
