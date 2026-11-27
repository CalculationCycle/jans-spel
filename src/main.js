import * as THREE from 'three';
import { Bear } from './bear.js';
import { pollInput } from './input.js';
import { capture, savePhoto } from './photos.js';
import { VERSION } from './version.js';

const ARENA = 8.5; // ängens radie som nallarna håller sig inom
const PLAYER_SPEED = 4.2;

// --- Scen -----------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe6ff);
scene.fog = new THREE.Fog(0xbfe6ff, 28, 55);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

scene.add(new THREE.HemisphereLight(0xffffff, 0x9fd68a, 1.6));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.position.set(6, 14, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
sun.shadow.radius = 4;
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(40, 64),
  new THREE.MeshStandardMaterial({ color: 0xa8e08f, roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const meadow = new THREE.Mesh(
  new THREE.CircleGeometry(ARENA + 1, 64),
  new THREE.MeshStandardMaterial({ color: 0xc4eda6, roughness: 1 }),
);
meadow.rotation.x = -Math.PI / 2;
meadow.position.y = 0.01;
meadow.receiveShadow = true;
scene.add(meadow);

// Blommor som pynt
{
  const geo = new THREE.SphereGeometry(0.09, 8, 6);
  const colors = [0xffffff, 0xffd84d, 0xff9ec4, 0xc9a6ff];
  for (let i = 0; i < 70; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: colors[i % colors.length] }));
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 16;
    m.position.set(Math.cos(a) * r, 0.07, Math.sin(a) * r);
    m.scale.y = 0.6;
    scene.add(m);
  }
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  // Backa kameran på smala skärmar så att hela ängen syns.
  const back = Math.max(1, 1.7 / camera.aspect);
  camera.position.set(0, 14 * back, 17 * back);
  camera.lookAt(0, 0.3, 0.5);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// --- Nallar ---------------------------------------------------------------
const bears = [];

function spawn(color, size, x, z) {
  const bear = new Bear(color, size);
  bear.pos.set(x, 0, z);
  bear.group.rotation.y = Math.random() * Math.PI * 2;
  scene.add(bear.group);
  bears.push(bear);
  return bear;
}

function randomSpot(maxR = ARENA - 1) {
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * maxR;
  return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
}

// Nallar som sköter sig själva
const NPC_COLORS = [0xf2b84b, 0x8fd18a, 0xb48ee6, 0xf29ac0, 0xc98d5a, 0x6fd0c8, 0xf5f0e6, 0xf08a4b];
const npcs = NPC_COLORS.map((color) => {
  const p = randomSpot();
  const bear = spawn(color, 0.7 + Math.random() * 0.35, p.x, p.y);
  return { bear, state: 'idle', timer: Math.random() * 2, target: p, speed: 1 + Math.random() * 0.9 };
});

function updateNpc(npc, dt) {
  const { bear } = npc;
  npc.timer -= dt;
  bear.wave = THREE.MathUtils.damp(bear.wave, npc.state === 'wave' ? 1 : 0, 8, dt);

  if (npc.state === 'walk') {
    const dx = npc.target.x - bear.pos.x, dz = npc.target.y - bear.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.3 || npc.timer <= 0) {
      npc.state = 'idle';
      npc.timer = 0.5 + Math.random() * 2;
    } else {
      bear.vel.set((dx / dist) * npc.speed, (dz / dist) * npc.speed);
      return;
    }
  }
  bear.vel.set(0, 0);
  if (npc.state === 'spin') bear.group.rotation.y += dt * 7;

  if (npc.timer <= 0) {
    const roll = Math.random();
    if (roll < 0.6) {
      npc.state = 'walk';
      npc.target = randomSpot();
      npc.timer = 8;
    } else if (roll < 0.75) {
      npc.state = 'wave';
      npc.timer = 1.6;
    } else if (roll < 0.88) {
      npc.state = 'spin';
      npc.timer = 0.9;
    } else {
      npc.state = 'idle';
      npc.timer = 0.6;
      bear.jump();
    }
  }
}

// Spelarnas nallar: blå och röd. De dyker upp när någon går med.
const PLAYERS = [
  { color: 0x3f8be0, name: 'Blå nalle', keys: 'WASD + mellanslag', jumpKey: 'Mellanslag', photoKey: 'F', start: [-2.5, 3] },
  { color: 0xe2504c, name: 'Röd nalle', keys: 'piltangenter + Enter', jumpKey: 'Enter', photoKey: 'P', start: [2.5, 3] },
].map((p, i) => ({ ...p, bear: null, el: document.getElementById(`slot${i}`), shown: null }));

function updateHud(player, input) {
  const key = player.bear ? `in:${input.source}` : 'out';
  if (player.shown === key) return;
  player.shown = key;
  player.el.classList.toggle('joined', !!player.bear);
  player.el.innerHTML = player.bear
    ? `${player.name} är med!<small>${input.source === 'pad' ? 'Handkontroll · A = hoppa · Y = fota' : `Tangentbord · ${player.jumpKey} = hoppa · ${player.photoKey} = fota`}</small>`
    : `${player.name}<small>Tryck på en knapp på handkontrollen<br>eller ${player.keys}</small>`;
}

// --- Kamera: ta foto som hamnar i historiken ------------------------------
let photoBy = null; // namnet på den som just tryckte på fotoknappen
let photoBusy = false;
const flash = document.getElementById('flash');
const toast = document.getElementById('toast');
document.getElementById('version').textContent = `version ${VERSION} · historik`;

async function takePhoto(by) {
  if (photoBusy) return;
  photoBusy = true;
  const pending = capture(renderer.domElement); // bilden läses av direkt
  flash.classList.remove('go');
  void flash.offsetWidth; // starta om blixtanimationen
  flash.classList.add('go');
  const blob = await pending;
  try {
    const where = await savePhoto(blob, by);
    toast.textContent = `📸 ${by} tog ett foto! ${where === 'moln' ? 'Sparat i molnet.' : 'Sparat på den här datorn.'}`;
  } catch {
    toast.textContent = 'Fotot kunde inte sparas i den här webbläsaren.';
  }
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
  setTimeout(() => { photoBusy = false; }, 500);
}

function updatePlayers(dt) {
  const inputs = pollInput();
  PLAYERS.forEach((player, i) => {
    const input = inputs[i];
    if (input.active && !player.bear) {
      player.bear = spawn(player.color, 1.1, ...player.start);
      player.bear.group.rotation.y = 0;
      player.bear.pop = 0;
      player.bear.group.scale.setScalar(0.001);
    }
    if (player.bear) {
      const b = player.bear;
      const tx = input.x * PLAYER_SPEED, tz = input.y * PLAYER_SPEED;
      b.vel.x = THREE.MathUtils.damp(b.vel.x, tx, 14, dt);
      b.vel.y = THREE.MathUtils.damp(b.vel.y, tz, 14, dt);
      if (input.jump) b.jump();
      if (input.photo && !player.photoHeld && !photoBy) photoBy = player.name;
      player.photoHeld = input.photo;
    }
    if (input.active || !player.bear) updateHud(player, input);
  });
}

// Nallar knuffar mjukt undan varandra och stannar på ängen.
function separate() {
  for (let i = 0; i < bears.length; i++) {
    const a = bears[i];
    for (let j = i + 1; j < bears.length; j++) {
      const b = bears[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const overlap = a.radius + b.radius - d;
      if (overlap > 0 && Math.abs(a.height - b.height) < 0.8) {
        const px = (dx / d) * overlap * 0.5, pz = (dz / d) * overlap * 0.5;
        a.pos.x -= px; a.pos.z -= pz;
        b.pos.x += px; b.pos.z += pz;
      }
    }
    const r = Math.hypot(a.pos.x, a.pos.z);
    if (r > ARENA) {
      a.pos.x *= ARENA / r;
      a.pos.z *= ARENA / r;
    }
  }
}

// --- Spelloop -------------------------------------------------------------
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  updatePlayers(dt);
  for (const npc of npcs) updateNpc(npc, dt);
  for (const bear of bears) bear.update(dt, time);
  separate();
  renderer.render(scene, camera);
  if (photoBy) {
    takePhoto(photoBy); // direkt efter render, medan bilden finns kvar i canvasen
    photoBy = null;
  }
});
