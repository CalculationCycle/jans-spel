import * as THREE from 'three';
import { Bus, BUS_TYPES } from './buses.js';
import { buildWorld, updateCones, BOUNDS } from './world.js';
import { toon, ink } from './style.js';
import { pollInput } from './input.js';
import { capture, savePhoto } from './photos.js';
import { VERSION } from './version.js';

const $ = (id) => document.getElementById(id);

// --- Scen -------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 1, 900);
const world = buildWorld(scene);

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// Utställningsbussar framför garaget
BUS_TYPES.forEach((type, i) => {
  const bus = new Bus(type);
  bus.addTo(scene);
  bus.place((i - (BUS_TYPES.length - 1) / 2) * 14.5, -64, 0);
});

// --- Spelare ----------------------------------------------------------------
const SPAWN = [[-7, 36], [7, 36]];
const players = [
  { name: 'Spelare 1', el: $('slot0'), keys: 'W/S gas & broms · A/D styr · Q byt buss · R koner · F foto', join: 'WASD' },
  { name: 'Spelare 2', el: $('slot1'), keys: 'Pilar gas, broms & styr · Backsteg byt buss · P foto', join: 'piltangenterna' },
].map((p, i) => ({ ...p, index: i, state: 'none', choice: i, bus: null, prev: {}, hud: '' }));

function giveBus(player) {
  if (player.bus) player.bus.removeFrom(scene);
  player.bus = new Bus(BUS_TYPES[player.choice]);
  player.bus.addTo(scene);
  player.bus.place(...SPAWN[player.index], Math.PI);
}

function updatePlayers(dt, inputs) {
  for (const player of players) {
    const input = inputs[player.index];
    const pressed = (name) => input[name] && !player.prev[name];
    const dir = input.steer > 0.5 ? 1 : input.steer < -0.5 ? -1 : 0;

    if (player.state === 'none' && input.active) {
      player.state = 'choosing';
      giveBus(player);
      input.confirm = false; // knappen som gick med ska inte också välja buss
      player.prev.confirm = true;
    } else if (player.state === 'choosing') {
      if (dir && dir !== player.prev.dir) {
        player.choice = (player.choice + dir + BUS_TYPES.length) % BUS_TYPES.length;
        giveBus(player);
      }
      if (pressed('confirm')) player.state = 'driving';
      player.bus.update(dt, null);
    } else if (player.state === 'driving') {
      if (pressed('back')) {
        player.state = 'choosing';
        giveBus(player);
      } else {
        player.bus.update(dt, input);
      }
      if (pressed('reset')) world.resetCones();
    }
    if (pressed('photo') && player.state !== 'none') photoBy ??= player.name;
    player.prev = { ...input, dir };
    updateHud(player, input);
  }
}

function updateHud(player, input) {
  const pad = input.source === 'pad';
  let html;
  if (player.state === 'none') {
    html = `<div class="who">${player.name}</div><h2 class="comic">Tryck på en knapp!</h2><small>Handkontroll, eller ${player.join} på tangentbordet</small>`;
  } else {
    const t = player.bus.type;
    if (player.state === 'choosing') {
      html = `<div class="who">${player.name} väljer buss</div><h2 class="comic">◀ ${t.name} ▶</h2><small>${t.blurb}</small>`
        + `<small>${pad ? 'Spak vänster/höger = byt · A = kör' : 'Vänster/höger = byt · gas = kör'}</small>`;
    } else {
      const kmh = Math.round(Math.abs(player.bus.speed) * 3.6);
      html = `<div class="who">${player.name}</div><h2 class="comic"><span class="big">${kmh} km/h</span>${t.name}</h2>`
        + `<small>${pad ? 'RT gas · LT broms/back · B byt buss · X koner · Y foto' : player.keys}</small>`;
    }
  }
  if (html !== player.hud) player.el.innerHTML = player.hud = html;
}

// --- Krockar ----------------------------------------------------------------
const POWS = ['PANG!', 'DUNS!', 'KRASCH!', 'SMACK!', 'OJ!', 'BONK!', 'AJ!'];
const pows = [];
let lastPow = 0;

function pow(x, z, time) {
  if (time - lastPow < 0.12 || pows.length > 8) return;
  lastPow = time;
  const el = document.createElement('div');
  el.className = `pow comic${Math.random() < 0.4 ? ' alt' : ''}`;
  el.textContent = POWS[Math.floor(Math.random() * POWS.length)];
  $('pows').append(el);
  pows.push({ el, pos: new THREE.Vector3(x, 2.5, z), until: time + 0.8 });
}

const projected = new THREE.Vector3();
function updatePows(time) {
  for (let i = pows.length - 1; i >= 0; i--) {
    const p = pows[i];
    if (time > p.until) { p.el.remove(); pows.splice(i, 1); continue; }
    projected.copy(p.pos).project(camera);
    p.el.style.left = `${(projected.x * 0.5 + 0.5) * innerWidth}px`;
    p.el.style.top = `${(-projected.y * 0.5 + 0.5) * innerHeight}px`;
  }
}

function collide(time) {
  const buses = players.filter((p) => p.bus).map((p) => p.bus);
  for (const bus of buses) {
    // Avspärrningarna runt planen
    let px = 0, pz = 0;
    for (const c of bus.circles()) {
      const ox = Math.max(0, Math.abs(c.x) + c.r - BOUNDS.x) * -Math.sign(c.x);
      const oz = Math.max(0, Math.abs(c.z) + c.r - BOUNDS.z) * -Math.sign(c.z);
      if (Math.abs(ox) > Math.abs(px)) px = ox;
      if (Math.abs(oz) > Math.abs(pz)) pz = oz;
    }
    if (px || pz) {
      bus.nudge(px, pz);
      if (Math.abs(bus.speed) > 4) pow(bus.x, bus.z, time);
      bus.speed *= 0.8;
    }
    // Koner
    const circles = bus.circles();
    const fx = Math.sin(bus.heading), fz = Math.cos(bus.heading);
    for (const cone of world.cones) {
      for (const c of circles) {
        const dx = cone.x - c.x, dz = cone.z - c.z, d = Math.hypot(dx, dz) || 0.01;
        const overlap = c.r + 0.3 - d;
        if (overlap <= 0 || cone.y > 1.2) continue;
        cone.x += (dx / d) * overlap;
        cone.z += (dz / d) * overlap;
        const v = Math.abs(bus.speed);
        if (v > 1.2) {
          cone.vx = fx * bus.speed * 1.15 + (dx / d) * (2 + v * 0.3);
          cone.vz = fz * bus.speed * 1.15 + (dz / d) * (2 + v * 0.3);
          cone.dir = Math.atan2(cone.vx, cone.vz);
          if (!cone.fallen) {
            cone.fallen = true;
            cone.vy = 3 + v * 0.35;
            pow(cone.x, cone.z, time);
          }
        }
        break;
      }
    }
  }
  // Buss mot buss
  for (let i = 0; i < buses.length; i++) for (let j = i + 1; j < buses.length; j++) {
    const a = buses[i], b = buses[j];
    let best = 0, bx = 0, bz = 0;
    for (const ca of a.circles()) for (const cb of b.circles()) {
      const dx = cb.x - ca.x, dz = cb.z - ca.z, d = Math.hypot(dx, dz) || 0.01;
      const overlap = ca.r + cb.r - d;
      if (overlap > best) { best = overlap; bx = dx / d; bz = dz / d; }
    }
    if (best > 0) {
      a.nudge(-bx * best * 0.5, -bz * best * 0.5);
      b.nudge(bx * best * 0.5, bz * best * 0.5);
      if (Math.abs(a.speed) + Math.abs(b.speed) > 5) pow((a.x + b.x) / 2, (a.z + b.z) / 2, time);
      a.speed *= 0.85;
      b.speed *= 0.85;
    }
  }
}

// --- Dammoln när däcken får jobba --------------------------------------------
const puffGeo = new THREE.SphereGeometry(1, 8, 6);
const puffs = Array.from({ length: 36 }, () => {
  const m = ink(new THREE.Mesh(puffGeo, toon(0xf6efdc)), 0.12);
  m.visible = false;
  scene.add(m);
  return { m, life: 0, vx: 0, vz: 0 };
});
let puffIndex = 0;

function updatePuffs(dt) {
  for (const player of players) {
    const bus = player.bus;
    if (!bus || player.state !== 'driving') continue;
    const sliding = Math.abs(bus.speed * bus.yawRate) > 6.2;
    const launching = (player.prev.gas > 0.8 && Math.abs(bus.speed) < 5) || (player.prev.brake > 0.8 && bus.speed > 6);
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
const focus = new THREE.Vector3(0, 0, -40);
let dist = 80;

function updateCamera(dt, time) {
  const buses = players.filter((p) => p.bus).map((p) => p.bus);
  const want = new THREE.Vector3();
  let wantDist;
  if (!buses.length) {
    want.set(Math.sin(time * 0.2) * 20, 2, -60); // visa upp bussarna vid garaget
    wantDist = 54;
  } else {
    const centers = buses.map((b) => {
      const mid = (b.type.frontEnd - b.type.rear) / 2 + (buses.length === 1 ? b.speed * 0.5 : 0);
      return new THREE.Vector3(b.x + Math.sin(b.heading) * mid, 0, b.z + Math.cos(b.heading) * mid);
    });
    for (const c of centers) want.add(c);
    want.divideScalar(centers.length);
    const spread = Math.max(...centers.map((c) => c.distanceTo(want)));
    wantDist = Math.min(170, 36 + spread * 1.9);
  }
  wantDist *= Math.max(1, 1.6 / camera.aspect);
  const k = Math.min(1, dt * 2.5);
  focus.lerp(want, k);
  dist += (wantDist - dist) * k;
  camera.position.set(focus.x, dist * 0.56, focus.z + dist * 0.83);
  camera.lookAt(focus);
  world.sun.target.position.copy(focus);
  world.sun.position.set(focus.x + 45, 95, focus.z + 55);

  const top = Math.max(0, ...players.filter((p) => p.state === 'driving').map((p) => Math.abs(p.bus.speed) / p.bus.type.maxSpeed));
  $('speed').style.opacity = Math.max(0, (top - 0.8) * 2.5);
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
  const toast = $('toast');
  try {
    const where = await savePhoto(blob, by);
    toast.textContent = `Klick! ${by} tog ett foto. ${where === 'moln' ? 'Sparat i molnet.' : 'Sparat på den här datorn.'}`;
  } catch {
    toast.textContent = 'Fotot kunde inte sparas i den här webbläsaren.';
  }
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
  setTimeout(() => { photoBusy = false; }, 500);
}

// --- Spelloop ---------------------------------------------------------------
const clock = new THREE.Clock();
let conesShown = '';
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  updatePlayers(dt, pollInput());
  collide(time);
  updateCones(world.cones, dt);
  for (const p of players) p.bus?.sync();
  updatePuffs(dt);
  updateCamera(dt, time);
  updatePows(time);

  const anyone = players.some((p) => p.state !== 'none');
  $('logo').classList.toggle('small', anyone);
  $('cones').hidden = !anyone;
  const fallen = world.cones.filter((c) => c.fallen).length;
  const text = `Fällda koner <b class="comic">${fallen} / ${world.cones.length}</b>`;
  if (text !== conesShown) $('cones').innerHTML = conesShown = text;

  renderer.render(scene, camera);
  if (photoBy) {
    takePhoto(photoBy);
    photoBy = null;
  }
});
