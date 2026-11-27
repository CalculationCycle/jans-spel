// Staden: slumpade kvarter med en flod, broar, hållplatser och pynt.
// Samma bannummer ger alltid samma stad.
import * as THREE from 'three';
import { toon, ink, box, canvasTexture, glass } from './style.js';
import { Person, randomPassenger, stopSignMaterial } from './people.js';
import { GARAGE, paint, outlineRect } from './world.js';
import { Traffic } from './traffic.js';

const ROAD = 14; // gatans bredd
const BLOCK = 46; // kvarterets sida
const NORTH = -49; // stadens norra kant, precis framför garaget

const STOP_NAMES = [
  ['Torget', '#e08a00'], ['Badet', '#1f8fd6'], ['Parken', '#2f9e4f'], ['Skolan', '#c0392b'],
  ['Hamnen', '#0f8f8f'], ['Stationen', '#6b3fa0'], ['Biblioteket', '#b5651d'], ['Sjukhuset', '#d6457a'],
];
const SHOPS = ['BAGERI', 'CYKLAR', 'GLASS', 'BLOMMOR', 'KIOSK', 'PIZZA', 'BÖCKER', 'LEKSAKER', 'FRISÖR', 'GODIS'];
const ADS = ['BÄSTA PAPPAN!', 'VÄRLDENS BÄSTA PAPPA', 'PAPPA ÄR BÄST!', 'HEJA PAPPA!'];

/** Svårighetskurvan från bana 1 till 30. */
/** Hemliga bonusbanor ligger efter bana 9, 19 och 29 och har nummer 9.5, 19.5 och 29.5. */
export const BONUS_AFTER = [9, 19, 29];
export const isBonus = (n) => !Number.isInteger(n);
export const levelName = (n) => (isBonus(n) ? 'Bonus' : `Bana ${n}`);

export function levelParams(n) {
  if (isBonus(n)) {
    const base = Math.floor(n);
    return {
      level: n, bonus: true, cols: Math.min(6, 4 + Math.floor(base / 12)), rows: 3 + Math.floor(base / 15),
      stops: 4 + Math.floor(base / 10), target: 5 + Math.floor(base / 6), kinds: ['coolcat'], sneaks: false,
      traffic: 10 + Math.floor(base / 3),
    };
  }
  const kinds = ['tant', 'pendlare'];
  if (n >= 2) kinds.push('punkare');
  if (n >= 3) kinds.push('barn');
  if (n >= 5) kinds.push('somn');
  if (n >= 8) kinds.push('turist');
  if (n >= 11) kinds.push('sur');
  return {
    level: n,
    cols: Math.min(6, 3 + Math.floor((n - 1) / 7)),
    rows: Math.min(5, 3 + Math.floor((n - 1) / 10)),
    stops: Math.min(8, 3 + Math.floor((n - 1) / 4)),
    target: 4 + Math.floor(n * 0.8), // antal nöjda som krävs
    kinds,
    sneaks: n >= 6,
    traffic: Math.min(18, 5 + Math.floor(n / 2)), // antal fordon i trafiken
  };
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- Fasader -----------------------------------------------------------------
// En platta motsvarar 8 × 8 meter: två våningar med två fönster var.
function facade(kind, wall, rnd) {
  const tex = canvasTexture(128, 128, (c) => {
    c.fillStyle = wall;
    c.fillRect(0, 0, 128, 128);
    if (kind === 'brick') {
      c.strokeStyle = 'rgba(40,20,20,0.28)';
      c.lineWidth = 1;
      for (let y = 0; y < 128; y += 8) {
        c.beginPath(); c.moveTo(0, y); c.lineTo(128, y); c.stroke();
        for (let x = (y / 8) % 2 ? 8 : 0; x < 128; x += 16) { c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 8); c.stroke(); }
      }
    } else if (kind === 'concrete') {
      c.fillStyle = 'rgba(0,0,0,0.08)';
      c.fillRect(0, 60, 128, 4);
      c.fillRect(0, 124, 128, 4);
      for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; c.fillRect(Math.random() * 128, Math.random() * 128, 6, 2); }
    }
    for (let fy = 0; fy < 2; fy++) for (let fx = 0; fx < 2; fx++) {
      const x = 14 + fx * 64, y = 12 + fy * 64, w = kind === 'concrete' ? 40 : 30, h = kind === 'concrete' ? 28 : 36;
      c.fillStyle = kind === 'concrete' ? '#3a3f4a' : '#f3ead8'; // karm
      c.fillRect(x - 3, y - 3, w + 6, h + 6);
      const lit = rnd() < 0.3;
      const g = c.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, lit ? '#ffe9a0' : '#9fc6e0');
      g.addColorStop(1, lit ? '#f2b84b' : '#2c4458');
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      c.fillStyle = 'rgba(255,255,255,0.25)';
      c.beginPath(); c.moveTo(x, y + h); c.lineTo(x + w * 0.5, y); c.lineTo(x + w * 0.75, y); c.lineTo(x + w * 0.25, y + h); c.fill();
      if (kind !== 'concrete') { c.fillStyle = '#f3ead8'; c.fillRect(x + w / 2 - 1, y, 2, h); }
    }
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
}

/** Låda vars fasad upprepas var åttonde meter. Taket får väggens färg. */
function facadeBox(w, h, d, mat) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const roof = f === 2 || f === 3;
    const su = f < 2 ? d / 8 : w / 8;
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, roof ? 0.001 : uv.getX(i) * su, roof ? 0.001 : uv.getY(i) * (h / 8));
    }
  }
  return new THREE.Mesh(g, mat);
}

function textPlane(text, w, h, bg, fg, font = 'Bangers, Impact, "Arial Black", sans-serif') {
  const map = canvasTexture(512, Math.round((512 * h) / w), (c, cw, ch) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, cw, ch);
    c.strokeStyle = '#16111f';
    c.lineWidth = 10;
    c.strokeRect(5, 5, cw - 10, ch - 10);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    let size = ch * 0.62;
    do { c.font = `900 ${size}px ${font}`; size -= 4; } while (c.measureText(text).width > cw - 50);
    c.fillText(text, cw / 2, ch / 2 + size * 0.06);
  });
  // Två plan rygg mot rygg, så att texten går att läsa från båda håll.
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  back.rotation.y = Math.PI;
  back.position.z = -0.05;
  g.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat), back);
  return g;
}

function makeUnicorn() {
  const g = new THREE.Group();
  const white = toon(0xfdfbff);
  g.add(ink(box(1.7, 0.8, 0.6, white, 0, 1.3, 0), 0.04));
  for (const [x, z] of [[0.6, 0.2], [0.6, -0.2], [-0.6, 0.2], [-0.6, -0.2]]) g.add(ink(box(0.2, 0.95, 0.2, white, x, 0.47, z), 0.03));
  const neck = ink(box(0.4, 0.9, 0.45, white, 0.85, 1.85, 0), 0.03);
  neck.rotation.z = -0.5;
  g.add(neck, ink(box(0.75, 0.4, 0.42, white, 1.3, 2.25, 0), 0.03));
  const horn = ink(new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.7, 8), toon(0xf5c400)), 0.02);
  horn.position.set(1.35, 2.8, 0);
  horn.rotation.z = -0.35;
  g.add(horn);
  const rainbow = [0xe23b2e, 0xf08a2e, 0xf5d90a, 0x3fbf5f, 0x2f7fd1, 0x8e4fd0];
  rainbow.forEach((c, i) => {
    g.add(box(0.22, 0.22, 0.2, toon(c), 0.95 - i * 0.14, 2.35 - i * 0.2, 0)); // man
    g.add(box(0.16, 0.2, 0.16, toon(c), -0.95 - i * 0.07, 1.5 - i * 0.2, 0)); // svans
  });
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/** Himlar att växla mellan, så att städerna känns olika. */
const SKIES = [
  { name: 'solnedgång', top: '#f2c230', mid: '#ee9a2c', low: '#d9552b', fog: 0xd9552b, sun: 0xffe9c0, sunPower: 2.6, hemi: 0.55 },
  { name: 'klar dag', top: '#4f9fe8', mid: '#9fd0f5', low: '#dff1ff', fog: 0xcfe6f7, sun: 0xffffff, sunPower: 2.9, hemi: 0.75 },
  { name: 'rosa gryning', top: '#8f7fd6', mid: '#ff9ec4', low: '#ffd9a0', fog: 0xffc4b0, sun: 0xffd9c0, sunPower: 2.3, hemi: 0.6 },
  { name: 'kväll', top: '#1c1a4a', mid: '#5a3f8f', low: '#c06a8a', fog: 0x5a3f7a, sun: 0xb9c4ff, sunPower: 1.5, hemi: 0.45 },
];

/** Bygg en ny stad. Varje gång blir den olika: storlek, kvarter, broar, hållplatser och himmel slumpas. */
export function buildCity(scene, level, world) {
  const P = levelParams(level);
  const rnd = rng(Math.floor(Math.random() * 1e9));
  // Storleken varierar lite kring banans grundstorlek.
  P.cols = Math.max(3, Math.min(6, P.cols + Math.floor(rnd() * 3) - 1 + (P.cols === 3 ? 1 : 0) * Math.floor(rnd() * 2)));
  P.rows = Math.max(3, Math.min(5, P.rows + Math.floor(rnd() * 2)));
  const skyTheme = SKIES[Math.floor(rnd() * SKIES.length)];
  const sky = canvasTexture(8, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, skyTheme.top);
    g.addColorStop(0.55, skyTheme.mid);
    g.addColorStop(1, skyTheme.low);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  scene.fog.color.set(skyTheme.fog);
  world.sun.color.set(skyTheme.sun);
  world.sun.intensity = skyTheme.sunPower;
  world.hemi.intensity = skyTheme.hemi;
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const group = new THREE.Group();
  scene.add(group);
  const add = (m, shadow = true) => { if (shadow) { m.castShadow = true; m.receiveShadow = true; } group.add(m); return m; };

  const W = P.cols * BLOCK + (P.cols + 1) * ROAD, x0 = -W / 2, x1 = W / 2;
  const D = P.rows * BLOCK + (P.rows + 1) * ROAD, zEnd = NORTH + D;
  const colX = (j) => x0 + ROAD + j * (BLOCK + ROAD); // kvarterets västra kant
  const rowZ = (i) => NORTH + ROAD + i * (BLOCK + ROAD); // kvarterets norra kant
  const roadX = (j) => x0 + j * (BLOCK + ROAD); // nord-sydlig gata nr j
  const roadZ = (i) => NORTH + i * (BLOCK + ROAD); // öst-västlig gata nr i
  const riverRow = 1 + Math.floor(rnd() * (P.rows - 2));
  const rz0 = rowZ(riverRow), rz1 = rz0 + BLOCK;

  // Vilka gator som får bro över floden: minst två.
  const order = [...Array(P.cols + 1).keys()].sort(() => rnd() - 0.5);
  const bridges = new Set(order.slice(0, Math.max(2, Math.ceil((P.cols + 1) / 2))));

  // --- Hinder (rektanglar som bussen inte kan köra in i) ---
  const solids = [];
  const solid = (xa, xb, za, zb) => solids.push({ x0: xa, x1: xb, z0: za, z1: zb });
  const FAR = 9999;
  solid(-FAR, x0, -FAR, FAR); solid(x1, FAR, -FAR, FAR); solid(-FAR, FAR, zEnd, FAR);
  solid(-FAR, -GARAGE.halfWidth, -FAR, NORTH); solid(GARAGE.halfWidth, FAR, -FAR, NORTH); solid(-FAR, FAR, -FAR, GARAGE.back);
  for (let i = 0; i < P.rows; i++) for (let j = 0; j < P.cols; j++) solid(colX(j), colX(j) + BLOCK, rowZ(i), rowZ(i) + BLOCK);
  for (let j = 0; j <= P.cols; j++) if (!bridges.has(j)) solid(roadX(j), roadX(j) + ROAD, rz0, rz1);

  // --- Mark, vatten och kajer ---
  const grain = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#56526a';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = 66 + Math.random() * 50;
      c.fillStyle = `rgba(${v},${v - 4},${v + 14},${0.25 + Math.random() * 0.4})`;
      c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  });
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  const flat = (xa, xb, za, zb, mat, y = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(xb - xa, zb - za), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((xa + xb) / 2, y, (za + zb) / 2);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const asphalt = (xa, xb, za, zb) => {
    const tex = grain.clone();
    tex.repeat.set((xb - xa) / 7, (zb - za) / 7);
    tex.needsUpdate = true;
    return flat(xa, xb, za, zb, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }));
  };
  asphalt(x0, x1, NORTH - 4, rz0);
  asphalt(x0, x1, rz1, zEnd);
  const land = new THREE.MeshLambertMaterial({ color: 0x3d2c52 });
  flat(-1500, 1500, -1500, rz0, land, -0.06);
  flat(-1500, 1500, rz1, 1500, land, -0.06);
  const waves = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#1a6f92';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      c.strokeStyle = `rgba(190,235,255,${0.1 + Math.random() * 0.3})`;
      c.lineWidth = 1 + Math.random() * 2;
      const x = Math.random() * w, y = Math.random() * h, l = 10 + Math.random() * 30;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + l / 2, y - 3, x + l, y); c.stroke();
    }
  });
  waves.wrapS = waves.wrapT = THREE.RepeatWrapping;
  waves.repeat.set(120, 2);
  flat(-1500, 1500, rz0, rz1, new THREE.MeshPhysicalMaterial({ map: waves, roughness: 0.12, metalness: 0.35, envMapIntensity: 1.6 }), -1.8);
  for (const z of [rz0, rz1]) add(box(W + 600, 2.2, 0.8, toon(0x4a4656), 0, -0.95, z));

  // --- Broar ---
  for (let j = 0; j <= P.cols; j++) {
    const cx = roadX(j) + ROAD / 2, cz = (rz0 + rz1) / 2;
    if (!bridges.has(j)) {
      for (const z of [rz0 - 0.5, rz1 + 0.5]) for (let k = 0; k < 4; k++) add(ink(box(3.4, 1.1, 0.8, toon(k % 2 ? 0xf4f0e8 : 0xd8362a), cx - 5.25 + k * 3.5, 0.55, z), 0.06));
      continue;
    }
    const deck = add(box(ROAD, 0.9, BLOCK + 0.4, new THREE.MeshStandardMaterial({ color: 0x625e76, roughness: 0.9 }), cx, -0.45, cz));
    deck.castShadow = false;
    const style = j % 2 ? 'arch' : 'cable';
    const color = style === 'arch' ? 0x16a892 : 0xd8452a;
    const steel = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.5 });
    for (const sx of [-1, 1]) {
      const x = cx + sx * (ROAD / 2 + 0.3);
      add(ink(box(0.5, 1.2, BLOCK + 2, steel, x, 0.6, cz), 0.05)); // räcke
      if (style === 'arch') {
        const arch = add(new THREE.Mesh(new THREE.TorusGeometry(BLOCK / 2, 0.55, 8, 32, Math.PI), steel));
        arch.rotation.y = Math.PI / 2;
        arch.position.set(x, 0, cz);
        for (let dz = -18; dz <= 18; dz += 4.5) {
          const hgt = Math.sqrt((BLOCK / 2) ** 2 - dz * dz);
          add(box(0.14, hgt, 0.14, steel, x, hgt / 2, cz + dz), false);
        }
      } else {
        for (const pz of [cz - 11, cz + 11]) {
          add(ink(box(1.3, 22, 1.3, steel, x, 11, pz), 0.08)); // pylon
          for (const end of [-1, 1]) for (let k = 1; k <= 4; k++) {
            const reach = k * 2.9 * end, len = Math.hypot(reach, 22 - k * 1.5);
            const cable = box(0.1, len, 0.1, steel, x, (22 - k * 1.5) / 2 + 0.6, pz + reach / 2);
            cable.rotation.x = Math.atan2(reach, 22 - k * 1.5);
            group.add(cable);
          }
        }
        add(ink(box(ROAD + 3.2, 1, 1, steel, cx, 21.5, cz - 11), 0.06));
        add(ink(box(ROAD + 3.2, 1, 1, steel, cx, 21.5, cz + 11), 0.06));
      }
    }
  }

  // Låg mur runt staden
  const wall = toon(0x7a7590);
  add(ink(box(1, 1.3, D, wall, x0 - 0.5, 0.65, NORTH + D / 2), 0.08));
  add(ink(box(1, 1.3, D, wall, x1 + 0.5, 0.65, NORTH + D / 2), 0.08));
  add(ink(box(W, 1.3, 1, wall, 0, 0.65, zEnd + 0.5), 0.08));
  for (const sx of [-1, 1]) {
    const len = W / 2 - GARAGE.halfWidth - 1;
    add(ink(box(len, 1.3, 1, wall, sx * (GARAGE.halfWidth + 1 + len / 2), 0.65, NORTH - 4.5), 0.08));
  }

  // --- Mittlinjer ---
  const dashes = [];
  const inRange = (v, a, b) => v > a && v < b;
  for (let i = 0; i <= P.rows; i++) {
    for (let x = x0 + 4; x < x1; x += 7) {
      if ([...Array(P.cols + 1).keys()].some((j) => inRange(x, roadX(j) - 2, roadX(j) + ROAD + 2))) continue;
      dashes.push([x, roadZ(i) + ROAD / 2, true]);
    }
  }
  for (let j = 0; j <= P.cols; j++) {
    for (let z = NORTH + 4; z < zEnd; z += 7) {
      if ([...Array(P.rows + 1).keys()].some((i) => inRange(z, roadZ(i) - 2, roadZ(i) + ROAD + 2))) continue;
      if (inRange(z, rz0, rz1) && !bridges.has(j)) continue;
      dashes.push([roadX(j) + ROAD / 2, z, false]);
    }
  }
  const dashMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.28, 3), new THREE.MeshBasicMaterial({ color: 0xf2e9c8 }), dashes.length);
  const dummy = new THREE.Object3D();
  dashes.forEach(([x, z, alongX], k) => {
    dummy.position.set(x, 0.03, z);
    dummy.rotation.set(-Math.PI / 2, 0, alongX ? Math.PI / 2 : 0);
    dummy.updateMatrix();
    dashMesh.setMatrixAt(k, dummy.matrix);
  });
  group.add(dashMesh);

  // --- Kvarter ---
  const mats = {
    brick: ['#9c4a3a', '#b5653f', '#7d3b34'].map((c) => facade('brick', c, rnd)),
    concrete: ['#b9b4ad', '#9aa0a8', '#c9c2b0'].map((c) => facade('concrete', c, rnd)),
    plaster: ['#e8c9a0', '#c9dcc0', '#e6b8b0', '#b8cfe6'].map((c) => facade('plaster', c, rnd)),
  };
  const roofMat = toon(0x3a3745);
  const balloons = [];
  const decor = []; // platser för reklam och enhörningar på tak

  const building = (kind, x, z, w, d, h) => {
    const b = add(ink(facadeBox(w, h, d, pick(mats[kind])), 0.1));
    b.position.set(x, h / 2 + 0.22, z);
    add(ink(box(w + 0.6, 0.5, d + 0.6, roofMat, x, h + 0.47, z), 0.06)); // takkant
    if (rnd() < 0.5) add(ink(box(2.2, 1.6, 2.2, toon(0x8a8599), x + (rnd() - 0.5) * w * 0.5, h + 1.5, z + (rnd() - 0.5) * d * 0.5), 0.05));
    decor.push({ x, z, y: h + 0.72, w, d });
    return b;
  };

  const tree = (x, z, s = 1) => {
    add(ink(new THREE.Mesh(new THREE.CylinderGeometry(0.25 * s, 0.35 * s, 2.4 * s, 7), toon(0x6b3a1e)), 0.04)).position.set(x, 1.2 * s + 0.2, z);
    const crown = add(ink(new THREE.Mesh(new THREE.IcosahedronGeometry(2.1 * s, 0), toon(pick([0x2f9e4f, 0x3fae5a, 0x1f7d4a]))), 0.07));
    crown.position.set(x, 3.9 * s, z);
    crown.rotation.set(rnd() * 3, rnd() * 3, 0);
  };

  const balloonBunch = (x, y, z) => {
    const bunch = new THREE.Group();
    bunch.position.set(x, y, z);
    for (let k = 0; k < 3; k++) {
      const col = pick([0xe23b2e, 0xf5d90a, 0x2f7fd1, 0xee6a8a, 0x3fbf5f, 0x8e4fd0]);
      const b = ink(new THREE.Mesh(new THREE.SphereGeometry(0.75, 14, 10), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.15, clearcoat: 1 })), 0.04);
      b.scale.y = 1.2;
      b.position.set((k - 1) * 0.9, 4.5 + (k % 2) * 0.9, (rnd() - 0.5) * 0.8);
      const string = box(0.04, b.position.y, 0.04, toon(0xf6efdc), b.position.x * 0.5, b.position.y / 2, b.position.z * 0.5);
      string.rotation.z = -Math.atan2(b.position.x, b.position.y) ;
      bunch.add(b, string);
    }
    group.add(bunch);
    balloons.push({ bunch, phase: rnd() * 6 });
  };

  const lawns = [];
  const freeBlocks = [];
  for (let i = 0; i < P.rows; i++) for (let j = 0; j < P.cols; j++) {
    if (i === riverRow) continue;
    const bx = colX(j), bz = rowZ(i), cx = bx + BLOCK / 2, cz = bz + BLOCK / 2;
    freeBlocks.push({ i, j, bx, bz, cx, cz });
    const r = rnd();
    // Rakt framför garaget ligger alltid ett öppet torg, så att inget hus skymmer när man väljer buss.
    const plaza = i === 0 && bx < 48 && bx + BLOCK > -48;
    const type = plaza ? 'plaza' : r < 0.14 ? 'park' : r < 0.36 ? 'villa' : r < 0.64 ? 'shops' : r < 0.82 ? 'tower' : 'brick';
    const green = type === 'park' || type === 'villa';
    add(ink(box(BLOCK, 0.22, BLOCK, toon(0xa9a4b5), cx, 0.11, cz), 0.05)).castShadow = false; // trottoar
    if (green) lawns.push({ cx, cz, park: type === 'park' });
    if (green) add(box(BLOCK - 9, 0.08, BLOCK - 9, toon(type === 'park' ? 0x4fae5f : 0x6fbf6a), cx, 0.26, cz), false).receiveShadow = true;

    if (type === 'plaza') {
      // Stenlagt torg i rutmönster med låga bänkar och planteringar
      for (let px = 0; px < 4; px++) for (let pz = 0; pz < 4; pz++) {
        if ((px + pz) % 2) add(box(8.6, 0.05, 8.6, toon(0xc9c2b0), cx - 13.5 + px * 9, 0.25, cz - 13.5 + pz * 9), false).receiveShadow = true;
      }
      for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        add(ink(box(4, 0.5, 1, toon(0x8a5a3a), cx + qx * 12, 0.5, cz + qz * 12), 0.04)); // bänk
        add(ink(box(2.4, 0.6, 2.4, toon(0x7a7590), cx + qx * 17, 0.52, cz + qz * 4), 0.04)); // planteringslåda
        add(new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), toon(0x3fae5a)), false).position.set(cx + qx * 17, 1.2, cz + qz * 4);
      }
      continue;
    }
    if (type === 'park') {
      for (let k = 0; k < 7; k++) tree(cx + (rnd() - 0.5) * 30, cz + (rnd() - 0.5) * 30, 0.9 + rnd() * 0.6);
      const u = makeUnicorn();
      u.scale.setScalar(2.2);
      u.position.set(cx, 1.2, cz);
      u.rotation.y = rnd() * 6.28;
      group.add(u, ink(box(6, 1, 4, toon(0xd9d6de), cx, 0.7, cz), 0.06));
      balloonBunch(cx + 8, 0.3, cz + 8);
      continue;
    }
    for (const [qx, qz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const lx = cx + qx * 9.5, lz = cz + qz * 9.5;
      if (type === 'villa') {
        const w = 8 + rnd() * 2, d = 6.5 + rnd() * 1.5, h = 3.4;
        const col = pick([0x9c2b22, 0xe8c85a, 0xf4f0e8, 0x5f86b5, 0x7fa86a]);
        add(ink(box(w, h, d, toon(col), lx, h / 2 + 0.3, lz), 0.07));
        add(box(w + 0.1, 0.25, d + 0.1, toon(0xf4f0e8), lx, h + 0.2, lz), false); // vit takfot
        const roof = add(ink(new THREE.Mesh(new THREE.ConeGeometry(1, 2.6, 4), toon(pick([0x3a3745, 0x7d3b34]))), 0.06));
        roof.scale.set(w * 0.76, 1, d * 0.76);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(lx, h + 1.6, lz);
        const front = qz > 0 ? 1 : -1; // dörren mot gatan
        group.add(box(1, 2, 0.12, toon(0xf4f0e8), lx - 1.5, 1.3, lz + front * (d / 2 + 0.04)));
        for (const wx of [0.8, 2.8]) group.add(box(1.3, 1.1, 0.12, glass, lx + wx - 0.6, 2.1, lz + front * (d / 2 + 0.04)));
        add(ink(box(0.7, 1.5, 0.7, toon(0x7d3b34), lx + w * 0.25, h + 2.2, lz), 0.04)); // skorsten
        if (rnd() < 0.6) tree(lx + qx * 6, lz - front * 5, 0.7);
        add(ink(box(w + 5, 0.9, 0.4, toon(0x2f7d3f), lx, 0.75, lz + front * 7.6), 0.04)); // häck
      } else if (type === 'shops') {
        const w = 16, d = 16, h = 7.5 + Math.floor(rnd() * 2) * 4;
        building(rnd() < 0.5 ? 'plaster' : 'brick', lx, lz, w, d, h);
        // Skyltfönster, markis och skylt mot närmaste gata
        const zs = qz, name = pick(SHOPS), awning = pick([0xd8362a, 0x2f7fd1, 0x2f9e4f, 0xf2c230, 0x8e4fd0]);
        const fz = lz + zs * (d / 2 + 0.06);
        group.add(box(w - 3, 2.6, 0.14, glass, lx, 1.8, fz));
        group.add(box(1.4, 2.6, 0.2, toon(0x3a2a22), lx + w / 2 - 2.6, 1.8, fz)); // dörr
        const aw = add(ink(box(w - 2, 0.25, 2.4, toon(awning), lx, 3.6, fz + zs * 1.0), 0.04));
        aw.rotation.x = zs * 0.32;
        const sign = textPlane(name, 7, 1.3, '#f6efdc', '#16111f');
        sign.position.set(lx, 4.9, fz + zs * 0.1);
        if (zs < 0) sign.rotation.y = Math.PI;
        group.add(sign);
      } else {
        const tall = type === 'tower';
        const w = 14 + rnd() * 3, d = 14 + rnd() * 3, h = tall ? 26 + Math.floor(rnd() * 5) * 6 : 12 + Math.floor(rnd() * 3) * 4;
        building(tall ? 'concrete' : 'brick', lx, lz, w, d, h);
        if (tall && rnd() < 0.4) add(box(0.2, 7, 0.2, toon(0x2b2733), lx, h + 4, lz), false); // antenn
      }
    }
    if (rnd() < 0.35) balloonBunch(bx + 2.5, 0.25, bz + (rnd() < 0.5 ? 2.5 : BLOCK - 2.5));
  }

  // --- Reklam och enhörningar på taken ---
  decor.sort(() => rnd() - 0.5);
  decor.slice(0, Math.max(3, Math.round(decor.length / 5))).forEach((s, k) => {
    if (k % 3 === 2) {
      const u = makeUnicorn();
      u.scale.setScalar(2.6 + rnd() * 1.5);
      u.position.set(s.x, s.y, s.z);
      u.rotation.y = rnd() * 6.28;
      group.add(u);
      return;
    }
    const board = textPlane(pick(ADS), 13, 4.6, pick(['#ee6a8a', '#f5d90a', '#4db5ff', '#3fbf5f']), '#16111f');
    board.position.set(s.x, s.y + 4.2, s.z);
    board.rotation.y = pick([0, Math.PI / 2, 0, -Math.PI / 2]);
    group.add(board);
    for (const o of [-4.5, 4.5]) {
      const post = box(0.3, 2.2, 0.3, toon(0x2b2733), s.x, s.y + 1.1, s.z);
      post.position.x += Math.cos(board.rotation.y) * o;
      post.position.z -= Math.sin(board.rotation.y) * o;
      group.add(post);
    }
    if (k % 2 === 0) balloonBunch(s.x + 3, s.y, s.z + 3);
  });
  // Några ballonger som slitit sig och svävar över staden
  for (let k = 0; k < 6; k++) balloonBunch(x0 + rnd() * W, 18 + rnd() * 30, NORTH + rnd() * D);

  // --- Djur: fåglar i luften, kaniner på gräsmattorna och delfiner i floden ---
  const birds = [], rabbits = [], dolphins = [];
  const birdMat = toon(0x2b2733), wingGeo = new THREE.BoxGeometry(1.1, 0.06, 0.5);
  for (let f = 0; f < 4; f++) {
    const cx = x0 + rnd() * W, cz = NORTH + rnd() * D, radius = 25 + rnd() * 40, height = 22 + rnd() * 25, speed = (0.25 + rnd() * 0.2) * (f % 2 ? 1 : -1);
    for (let k = 0; k < 5; k++) {
      const bird = new THREE.Group();
      bird.add(box(0.3, 0.22, 0.9, birdMat));
      const wings = [1, -1].map((sx) => {
        const pivot = new THREE.Group();
        const wing = new THREE.Mesh(wingGeo, birdMat);
        wing.position.x = sx * 0.6;
        pivot.add(wing);
        bird.add(pivot);
        return pivot;
      });
      bird.scale.setScalar(1.6);
      group.add(bird);
      birds.push({ bird, wings, cx, cz, radius: radius + k * 2.2, height: height + (k % 3) * 1.2, speed, phase: rnd() * 6.28 - k * 0.09 });
    }
  }
  for (const lawn of lawns) {
    for (let k = 0; k < (lawn.park ? 5 : 3); k++) {
      const fur = toon(pick([0xf6efdc, 0xb98a5e, 0x8a8599, 0xf6efdc]));
      const r = new THREE.Group();
      const body = ink(new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), fur), 0.03);
      body.scale.set(0.8, 0.8, 1.2);
      body.position.y = 0.3;
      const head = ink(new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), fur), 0.025);
      head.position.set(0, 0.52, 0.38);
      r.add(body, head, box(0.07, 0.34, 0.05, fur, 0.08, 0.84, 0.36), box(0.07, 0.34, 0.05, fur, -0.08, 0.84, 0.36));
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), toon(0xffffff));
      tail.position.set(0, 0.32, -0.42);
      r.add(tail);
      r.scale.setScalar(1.3);
      const sx = lawn.cx + (rnd() - 0.5) * 3, sz = lawn.cz + (lawn.park ? 9 : 0) + (rnd() - 0.5) * 3; // börjar på öppet gräs
      r.position.set(sx, 0.3, sz);
      group.add(r);
      rabbits.push({ r, lawn, x: sx, z: sz, path: [], pause: rnd() * 3, hop: 0 });
    }
  }
  const dolphinMat = new THREE.MeshPhysicalMaterial({ color: 0x5f8fb5, roughness: 0.25, clearcoat: 1 });
  for (let k = 0; k < 4; k++) {
    const d = new THREE.Group();
    const body = ink(new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 10), dolphinMat), 0.04);
    body.scale.set(0.75, 0.8, 2.6);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.7, 8), dolphinMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 1.75;
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.7, 4), dolphinMat);
    fin.position.set(0, 0.6, -0.1);
    fin.rotation.x = -0.5;
    const tail = box(1.1, 0.08, 0.45, dolphinMat, 0, 0, -1.7);
    d.add(body, nose, fin, tail, box(0.5, 0.2, 0.9, toon(0xdfeaf2), 0, -0.35, 0.3));
    d.scale.setScalar(1.5);
    group.add(d);
    dolphins.push({ d, x: x0 + rnd() * W, z: rz0 + 8 + rnd() * (BLOCK - 16), dir: rnd() < 0.5 ? 1 : -1, t: rnd() * 5, period: 3.5 + rnd() * 3 });
  }
  const animate = (dt, time) => {
    for (const b of birds) {
      const a = time * b.speed + b.phase;
      b.bird.position.set(b.cx + Math.cos(a) * b.radius, b.height + Math.sin(a * 3) * 1.5, b.cz + Math.sin(a) * b.radius);
      b.bird.rotation.y = -a + (b.speed > 0 ? 0 : Math.PI);
      const flap = Math.sin(time * 9 + b.phase * 7) * 0.7;
      b.wings[0].rotation.z = flap;
      b.wings[1].rotation.z = -flap;
    }
    for (const r of rabbits) {
      if (r.pause > 0) { r.pause -= dt; continue; }
      if (!r.path.length) {
        const { cx, cz, park } = r.lawn;
        if (park) {
          // Parken: var som helst på gräset, men inte tvärs igenom statyn i mitten.
          for (let tries = 0; tries < 8; tries++) {
            const tx = cx + (Math.random() - 0.5) * 30, tz = cz + (Math.random() - 0.5) * 30;
            const dx = tx - r.x, dz = tz - r.z, len2 = dx * dx + dz * dz || 1;
            const t = Math.max(0, Math.min(1, ((cx - r.x) * dx + (cz - r.z) * dz) / len2));
            if (Math.hypot(r.x + dx * t - cx, r.z + dz * t - cz) > 5) { r.path = [[tx, tz]]; break; }
          }
        } else {
          // Villakvarter: gräsgångarna bildar ett kors mellan de fyra husen. Byt arm via mitten.
          const alongX = Math.random() < 0.5;
          const target = alongX ? [cx + (Math.random() - 0.5) * 32, cz + (Math.random() - 0.5) * 5] : [cx + (Math.random() - 0.5) * 5, cz + (Math.random() - 0.5) * 30];
          const onX = Math.abs(r.z - cz) < 3, onZ = Math.abs(r.x - cx) < 3;
          r.path = (alongX && onX) || (!alongX && onZ) ? [target] : [[cx + (Math.random() - 0.5) * 3, cz + (Math.random() - 0.5) * 3], target];
        }
        if (!r.path.length) { r.pause = 1; continue; }
      }
      const [tx, tz] = r.path[0];
      const dx = tx - r.x, dz = tz - r.z, dist = Math.hypot(dx, dz);
      if (dist < 0.3) {
        r.path.shift();
        if (!r.path.length) { r.pause = 0.5 + Math.random() * 3; r.r.position.y = 0.3; } // framme: mumsa en stund
        continue;
      }
      r.x += (dx / dist) * 3 * dt;
      r.z += (dz / dist) * 3 * dt;
      r.hop += dt * 9;
      r.r.position.set(r.x, 0.3 + Math.abs(Math.sin(r.hop)) * 0.55, r.z);
      r.r.rotation.y = Math.atan2(dx, dz);
    }
    for (const o of dolphins) {
      o.x += o.dir * 7 * dt;
      if (o.x > x1 + 30) o.x = x0 - 30;
      if (o.x < x0 - 30) o.x = x1 + 30;
      if (o.jump === undefined) { o.jump = -1; o.rest = o.t; }
      if (o.jump < 0) {
        // Under ytan. Hoppa bara om hela hoppet hamnar i öppet vatten, långt från broar och gator.
        o.rest -= dt;
        const from = Math.min(o.x, o.x + o.dir * 12) - 7, to = Math.max(o.x, o.x + o.dir * 12) + 7;
        const clear = ![...Array(P.cols + 1).keys()].some((j) => to > roadX(j) && from < roadX(j) + ROAD);
        if (o.rest <= 0 && clear) o.jump = 0;
        o.d.visible = false;
        continue;
      }
      o.jump += dt / 1.4; // ett hopp tar 1,4 sekunder
      if (o.jump >= 1) { o.jump = -1; o.rest = 1.5 + Math.random() * 4; o.d.visible = false; continue; }
      o.d.visible = true;
      o.d.position.set(o.x, -2.6 + Math.sin(o.jump * Math.PI) * 4.2, o.z);
      o.d.rotation.set(-Math.cos(o.jump * Math.PI) * 0.9, o.dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 'YXZ');
    }
  };

  // --- Hållplatser ---
  const spots = [];
  for (const b of freeBlocks) {
    spots.push({ x: b.cx, z: b.bz + BLOCK + 2.8, side: [0, -1] }); // gatan söder om kvarteret
    // (inte mitt i garageutfarten)
    if (b.i > 0 || Math.abs(b.cx) > GARAGE.halfWidth + 12) spots.push({ x: b.cx, z: b.bz - 2.8, side: [0, 1] }); // gatan norr om kvarteret
  }
  spots.sort(() => rnd() - 0.5);
  const stops = spots.slice(0, P.stops).map((s, k) => {
    const [name, css] = STOP_NAMES[k];
    s = { ...s, name, css };
    outlineRect(group, s.x, s.z, 17, 5, new THREE.Color(css).getHex());
    paint(group, 16.5, 4.5, s.x, s.z, 0x4a5f8a).position.y = 0.02;
    const kur = new THREE.Group();
    kur.add(ink(box(5.4, 0.18, 1.7, toon(0x2f7fd1), 0, 2.5, 0), 0.06));
    kur.add(box(5.2, 2.3, 0.08, new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.45 }), 0, 1.25, -0.75));
    for (const x of [-2.6, 2.6]) kur.add(ink(box(0.14, 2.5, 0.14, toon(0x2b2733), x, 1.25, -0.75), 0.04));
    kur.add(ink(box(3.6, 0.12, 0.5, toon(0xf2c230), 0, 0.5, -0.4), 0.04));
    kur.position.set(s.x, 0.22, s.z + s.side[1] * 4.3);
    kur.rotation.y = Math.atan2(-s.side[0], -s.side[1]);
    const plate = new THREE.Sprite(stopSignMaterial(s));
    plate.scale.set(6.4, 2, 1);
    plate.position.set(kur.position.x, 5.6, kur.position.z);
    const mapLetter = new THREE.Sprite(plate.material);
    mapLetter.scale.set(44, 13.8, 1);
    mapLetter.position.set(s.x, 150, s.z);
    mapLetter.layers.set(1);
    group.add(kur, plate, mapLetter, ink(box(0.16, 4.2, 0.16, toon(0x2b2733), kur.position.x, 2.3, kur.position.z), 0.04));
    return { ...s, waiting: [], refill: 0 };
  });

  /** Ställ en väntande passagerare vid hållplatsen. dest = hållplatsen hen ska till. */
  const addWaiting = (stop, dest) => {
    const person = new Person(randomPassenger(P.kinds));
    person.tag(dest);
    person.face(person.look.kind.start >= 60 ? 2 : 1);
    const i = stop.waiting.length;
    person.group.position.set(stop.x + (i - 1.5) * 1.0, 0.22, stop.z + stop.side[1] * 3.4);
    person.group.rotation.y = Math.atan2(-stop.side[0], -stop.side[1]) - Math.PI / 2;
    person.group.scale.setScalar(1.25);
    group.add(person.group);
    stop.waiting.push({ person, dest });
  };

  const traffic = new Traffic(group, {
    cols: P.cols, rows: P.rows,
    nodeX: (j) => roadX(j) + ROAD / 2, nodeZ: (i) => roadZ(i) + ROAD / 2,
    vertical: (j, i) => !(i === riverRow && !bridges.has(j)), // gatan mellan rad i och i+1
  }, P.traffic, rnd);

  return {
    params: P, group, solids, stops, addWaiting, traffic, sky,
    size: { x0, x1, z0: NORTH, z1: zEnd },
    update(dt, time) {
      waves.offset.x += dt * 0.004;
      animate(dt, time);
      for (const b of balloons) {
        b.bunch.rotation.z = Math.sin(time * 0.8 + b.phase) * 0.08;
        b.bunch.rotation.x = Math.cos(time * 0.6 + b.phase) * 0.06;
      }
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    },
  };
}
