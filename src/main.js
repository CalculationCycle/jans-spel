import * as THREE from 'three';
import { Bus, BUS_TYPES } from './buses.js';
import { buildWorld, updateCones, BOUNDS, GARAGE } from './world.js';
import { toon, ink, makeEnvironment } from './style.js';
import { Person } from './people.js';
import { Ride } from './ride.js';
import { pollInput, reloadHeld } from './input.js';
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
const camera = new THREE.PerspectiveCamera(38, 1, 1, 900);
const world = buildWorld(scene);
const sky = scene.background;
const interiorBackdrop = new THREE.Color(0x241536);
const ride = new Ride(scene, world);

addEventListener('resize', () => renderer.setSize(innerWidth, innerHeight));
renderer.setSize(innerWidth, innerHeight);

// Alla bussar står i garaget. Den man väljer kör man ut med.
const garageBuses = BUS_TYPES.map((type) => {
  const b = new Bus(type);
  b.addTo(scene);
  return b;
});
function parkAll() {
  garageBuses.forEach((b, i) => b.place(GARAGE.bayX(i, garageBuses.length), GARAGE.bayZ, 0));
}
parkAll();

// --- Spelare och roller -----------------------------------------------------
const players = [
  { name: 'Spelare 1', color: 0x2f7fd1, css: '#2f7fd1' },
  { name: 'Spelare 2', color: 0xd8362a, css: '#d8362a' },
].map((p, index) => ({ ...p, index, joined: false, prev: {} }));

let driver = null; // spelaren som kör
let host = null; // spelaren som är bussvärd
let phase = 'title'; // 'title' | 'choosing' | 'driving'
let choice = 2;
let bus = null;
let swapHeld = 0;
let swapDone = false;

function giveBus() {
  parkAll();
  bus = garageBuses[choice];
  ride.setBus(bus.type, driver.color, host?.color ?? 0x888888);
}

function updatePlayers(dt, inputs, time) {
  const pressedOf = (p) => {
    const input = inputs[p.index];
    const out = {};
    for (const k of ['confirm', 'back', 'photo', 'reset', 'bell']) out[k] = input[k] && !p.prev[k];
    const dir = input.steer > 0.5 ? 1 : input.steer < -0.5 ? -1 : 0;
    out.dir = dir !== p.prev.dir ? dir : 0;
    out.dirNow = dir;
    return out;
  };

  for (const p of players) {
    const input = inputs[p.index];
    if (!p.joined && input.active) {
      p.joined = true;
      if (input.nonStandard) toast(`${p.name}: kontrollen har ovanlig knapplayout, knapparna kan sitta fel.`);
      p.prev = { ...input, dir: input.steer > 0.5 ? 1 : input.steer < -0.5 ? -1 : 0, confirm: true };
      if (!driver) { driver = p; phase = 'choosing'; giveBus(); }
      else { host = p; ride.setColors(driver.color, host.color); }
    }
  }

  const dIn = driver && inputs[driver.index], dP = driver && pressedOf(driver);
  const hIn = host && inputs[host.index], hP = host ? pressedOf(host) : {};

  if (phase === 'choosing') {
    if (dP.dir) {
      choice = (choice + dP.dir + BUS_TYPES.length) % BUS_TYPES.length;
      giveBus();
    }
    if (dP.confirm) phase = 'driving';
    bus.update(dt, null);
  } else if (phase === 'driving') {
    const still = Math.abs(bus.speed) < 0.3;
    if (dP.back && still && !ride.doorsOpen) {
      phase = 'choosing';
      giveBus();
    } else {
      bus.update(dt, dIn);
    }
    // Rollbyte: håll in Start en stund, så att det inte händer av misstag.
    const holding = host && (dIn.swap || hIn.swap) && !reloadHeld();
    swapHeld = holding ? swapHeld + dt : 0;
    if (holding && swapHeld > 0.7 && !swapDone) {
      swapDone = true;
      if (still) {
        [driver, host] = [host, driver];
        ride.setColors(driver.color, host.color);
        toast(`Rollbyte! ${driver.name} kör nu.`);
      } else toast('Stanna bussen för att byta roll.');
    }
    if (!holding) swapDone = false;
  }
  if (bus) ride.update(dt, bus, phase === 'driving' ? hIn : null, hP, time);

  for (const p of players) {
    const pr = p === driver ? dP : p === host ? hP : null;
    if (pr?.photo) photoBy ??= p.name;
    if (pr?.reset) world.resetCones();
    const input = inputs[p.index];
    p.prev = { ...input, dir: pr ? pr.dirNow : 0 };
  }
}

// --- Textrutor --------------------------------------------------------------
const shown = {};
function setHtml(id, html) {
  if (shown[id] !== html) $(id).innerHTML = shown[id] = html;
}

function updateHud(inputs) {
  const split = !!host && phase !== 'title';
  document.body.classList.toggle('split', split);
  $('logo').classList.toggle('small', phase !== 'title');
  $('score').hidden = phase === 'title';

  const who = (p, role) => `<div class="who" style="color:${p.css}">${p.name} · ${role}</div>`;
  if (!driver) {
    setHtml('driverBox', '<div class="who">Chaufför</div><h2 class="comic">Tryck på en knapp!</h2><small>Handkontroll, eller WASD / piltangenterna</small>');
  } else {
    const pad = inputs[driver.index].source === 'pad';
    const t = bus.type;
    $('driverBox').style.setProperty('--c', driver.css);
    if (phase === 'choosing') {
      setHtml('driverBox', `${who(driver, 'väljer buss')}<h2 class="comic">◀ ${t.name} ▶</h2><small>${t.blurb} · ${ride.seats.length} sittplatser</small>`
        + `<small>${pad ? 'Spak vänster/höger = byt · A = kör' : 'Vänster/höger = byt · Mellanslag/Enter = kör'}</small>`);
    } else {
      const off = [...ride.wantsOff()].map(([n, c]) => `${n} ${c}`).join(' · ') || 'ingen';
      const mid = (t.frontEnd - t.rear) / 2;
      const cx = bus.x + Math.sin(bus.heading) * mid, cz = bus.z + Math.cos(bus.heading) * mid;
      const nearStop = world.stops.find((st) => Math.hypot(st.x - cx, st.z - cz) < 7);
      const status = ride.doorsOpen ? `<b class="warn">Dörrarna öppna.</b> ${ride.message}`
        : nearStop && nearStop !== ride.lastStop ? `<b class="warn">${nearStop.name}: stanna här!</b>`
          : `Ska av: ${off} · väntar: ${world.stops.map((st) => `${st.name} ${st.waiting.length}`).join(', ')}`;
      setHtml('driverBox', `${who(driver, 'chaufför')}<h2 class="comic"><span class="big">${Math.round(Math.abs(bus.speed) * 3.6)} km/h</span>${t.name}</h2>`
        + `<small>${status}</small><small>${pad ? 'RT/A gas · LT broms/back · B byt buss · Y foto' : 'Gas/broms/styr · Q eller Backsteg byt buss'}${host ? (pad ? ' · håll Start = byt roll' : ' · håll E/O = byt roll') : ''}</small>`);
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
  setHtml('score', `Nöjda <b class="comic">${ride.happy}</b> &nbsp; Sura <b class="comic sour">${ride.unhappy}</b>`);
}

let toastTimer;
function toast(text) {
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
  // Planen och garaget hänger ihop genom garageöppningen.
  let px = 0, pz = 0;
  for (const c of bus.circles()) {
    const inMouth = Math.abs(c.x) + c.r <= GARAGE.halfWidth;
    const inGarage = c.z < -BOUNDS.z;
    const limX = inGarage ? GARAGE.halfWidth : BOUNDS.x;
    const ox = Math.max(0, Math.abs(c.x) + c.r - limX) * -Math.sign(c.x);
    let oz = Math.max(0, c.z + c.r - BOUNDS.z) * -1;
    const zMin = inMouth ? GARAGE.back : -BOUNDS.z;
    if (c.z - c.r < zMin) oz = zMin - (c.z - c.r);
    if (Math.abs(ox) > Math.abs(px)) px = ox;
    if (Math.abs(oz) > Math.abs(pz)) pz = oz;
  }
  if (px || pz) {
    bus.nudge(px, pz);
    if (Math.abs(bus.speed) > 4) pow(bus.x, bus.z, time);
    bus.speed *= 0.8;
  }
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

// Avstigna passagerare går en bit från hållplatsen och försvinner.
const walkers = [];
function handleRideEvents(time) {
  for (const e of ride.events.splice(0)) {
    if (e.type === 'pow') pow(bus.x, bus.z, time, e.text);
    else if (e.type === 'toast') toast(e.text);
    else if (e.type === 'depart') toast('Klart för avgång!');
    else if (e.type === 'alight' && e.stop) {
      const person = new Person(e.look);
      person.group.scale.setScalar(1.25);
      person.group.position.set(e.stop.x + e.stop.side[0] * 2.4 + (Math.random() - 0.5) * 3, 0, e.stop.z + e.stop.side[1] * 2.4 + (Math.random() - 0.5) * 3);
      person.group.rotation.y = Math.atan2(-e.stop.side[1], e.stop.side[0]);
      scene.add(person.group);
      walkers.push({ person, vx: e.stop.side[0] * 1.6, vz: e.stop.side[1] * 1.6, until: time + 2.2 });
      pow(person.group.position.x, person.group.position.z, time, e.happy ? 'TACK!' : 'HMPF!');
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
  if (!bus) {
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
const fpCamera = new THREE.PerspectiveCamera(60, 1, 0.25, 900);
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

const mapArrow = new THREE.Mesh(new THREE.ConeGeometry(5, 13, 3), new THREE.MeshBasicMaterial({ color: 0xf5d90a }));
mapArrow.rotation.order = 'YXZ';
mapArrow.layers.set(1); // syns bara på kartan
scene.add(mapArrow);

// Liten karta uppifrån, så att chauffören hittar hållplatserna.
const mapCamera = new THREE.OrthographicCamera(-60, 60, 60, -60, 1, 400);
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
      float inside = on * smoothstep(-0.012, 0.02, d);
      float rim = on * smoothstep(0.03, 0.0, abs(d)) * 0.35; // ljus kant runt konen
      float g = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      vec3 dull = mix(vec3(g), c.rgb, 0.55) * 0.88;
      vec3 full = c.rgb * 1.08;
      gl_FragColor = vec4(mix(mix(dull, c.rgb, 1.0 - on), full, inside) + rim * vec3(1.0, 0.85, 0.2), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  depthTest: false,
});
const postScene = new THREE.Scene();
postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), postMaterial));

function renderHostPanel(w, lower) {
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
  try {
    const where = await savePhoto(blob, by);
    toast(`Klick! ${by} tog ett foto. ${where === 'moln' ? 'Sparat i molnet.' : 'Sparat på den här datorn.'}`);
  } catch {
    toast('Fotot kunde inte sparas i den här webbläsaren.');
  }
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
  collide(time);
  updateCones(world.cones, dt);
  bus?.sync();
  if (bus) handleRideEvents(time);
  updateWalkers(dt, time);
  updatePuffs(dt);
  updateHud(inputs);

  // Två serierutor: chauffören överst, bussvärden underst.
  const w = innerWidth, h = innerHeight;
  const split = !!host && phase !== 'title';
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
    // Kartan ritas först, medan bussen syns. I förarvyn göms den egna karossen.
    const size = Math.round(h * 0.2), margin = Math.round(h * 0.03);
    mapArrow.position.set(bus.x, 45, bus.z);
    mapArrow.rotation.set(Math.PI / 2, bus.heading, 0);
    mapCamera.position.set(bus.x, 200, bus.z);
    mapCamera.lookAt(bus.x, 0, bus.z);
    bus.body.visible = false;
    pass(0, lower, w, h - lower, fpCamera);
    bus.body.visible = true;
    cockpit.visible = false;
    pass(margin, h - margin - Math.round(h * 0.085) - size, size, size, mapCamera);
  } else {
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

if (location.hash === '#debug') window.__game = { get bus() { return bus; }, ride, world };
