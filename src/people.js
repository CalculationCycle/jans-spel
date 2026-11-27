// Små seriefigurer: passagerare, chaufför och bussvärd.
import * as THREE from 'three';
import { toon, ink, box, canvasTexture } from './style.js';

const SHIRTS = [0xe0662a, 0x6b3fa0, 0x3fae5a, 0xf2c230, 0x2f7fd1, 0xee6a8a, 0xf6efdc, 0x16a892];
const SKINS = [0xf4c9a0, 0xd9a273, 0xa86f48, 0x7a4a2c, 0xfbe0c4];
const HAIRS = [0x2b2733, 0x6b3a1e, 0xd9a520, 0xb9b4c4, 0xc0392b];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const randomLook = () => ({ shirt: pick(SHIRTS), skin: pick(SKINS), hair: pick(HAIRS) });

/**
 * Passagerartyper. start = nöjdhet vid påstigning (0–100).
 * restless = hur ofta de ställer sig upp, sleepRate = hur lätt de somnar,
 * wobble = hur lätt de ramlar, needy = vill ha bussvärdens uppmärksamhet.
 */
export const KINDS = [
  { id: 'tant', name: 'Glad tant', start: 100, weight: 3, scale: 0.9, restless: 0.012, sleepRate: 0.004, wobble: 2.5 },
  { id: 'sur', name: 'Surkärring', start: 40, weight: 2, scale: 0.9, restless: 0.008, sleepRate: 0, wobble: 1.5, needy: true, call: 'HALLÅ', reward: 20 },
  { id: 'pendlare', name: 'Pendlare', start: 70, weight: 3, scale: 1, restless: 0.012, sleepRate: 0.004, wobble: 1, impatient: true },
  { id: 'barn', name: 'Skolbarn', start: 80, weight: 2, scale: 0.72, restless: 0.09, sleepRate: 0, wobble: 1 },
  { id: 'somn', name: 'Sömntuta', start: 75, weight: 2, scale: 1, restless: 0, sleepRate: 0.3, wobble: 1 },
  { id: 'punkare', name: 'Punkare', start: 95, weight: 2, scale: 1, restless: 0.03, sleepRate: 0, wobble: 0.5, tough: 0.35 },
  { id: 'coolcat', name: 'Cool Cat', start: 80, weight: 1, scale: 0.95, restless: 0.03, sleepRate: 0, wobble: 1, needy: true, call: 'MJAU', reward: 15, vip: true, bonus: true },
  { id: 'turist', name: 'Turist', start: 70, weight: 2, scale: 1, restless: 0.02, sleepRate: 0.004, wobble: 1, needy: true, call: 'VAR?', reward: 10 },
];

/** Slumpa en passagerare med utseende som hör till typen. */
export function randomPassenger(allowed = null) {
  const pool = allowed ? KINDS.filter((k) => allowed.includes(k.id)) : KINDS.filter((k) => !k.bonus);
  let r = Math.random() * pool.reduce((sum, k) => sum + k.weight, 0);
  const kind = pool.find((k) => (r -= k.weight) < 0) ?? pool[0];
  const look = { kind, skin: pick(SKINS), hair: pick(HAIRS), shirt: pick(SHIRTS) };
  if (kind.id === 'tant') Object.assign(look, { shirt: pick([0xee9ab8, 0xb99be0, 0x9be0c4]), hair: 0xdedbe6 });
  if (kind.id === 'sur') Object.assign(look, { shirt: 0x3a2552, hair: 0xb9b4c4 });
  if (kind.id === 'pendlare') Object.assign(look, { shirt: pick([0x2c3e5a, 0x4a4656]) });
  if (kind.id === 'barn') Object.assign(look, { shirt: pick([0xff5a3c, 0xf5d90a, 0x3fd06a]) });
  if (kind.id === 'somn') Object.assign(look, { shirt: 0x7fa8d9 });
  if (kind.id === 'turist') Object.assign(look, { shirt: pick([0xff7a3c, 0x2fd0c0]) });
  if (kind.id === 'punkare') Object.assign(look, { shirt: 0x16111f, hair: pick([0x3fe06a, 0xff4fa3, 0x4db5ff, 0xf5d90a]) });
  if (kind.id === 'coolcat') Object.assign(look, { skin: pick([0xf08a2e, 0x8a8599, 0x2b2733, 0xf6efdc]), shirt: pick([0xf5c400, 0xff4fa3, 0x8e4fd0, 0x16a892]) });
  return look;
}

const faceCache = [];
/** Litet ansikte: 0 = sur, 1 = sådär, 2 = nöjd. */
function faceMaterial(level) {
  if (!faceCache[level]) {
    const map = canvasTexture(96, 96, (c) => {
      c.fillStyle = ['#e23b2e', '#f5c400', '#3fbf5f'][level];
      c.strokeStyle = '#16111f';
      c.lineWidth = 8;
      c.beginPath();
      c.arc(48, 48, 40, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#16111f';
      for (const x of [34, 62]) { c.beginPath(); c.arc(x, 40, 5.5, 0, Math.PI * 2); c.fill(); }
      c.lineWidth = 7;
      c.lineCap = 'round';
      c.beginPath();
      if (level === 2) c.arc(48, 50, 20, 0.15 * Math.PI, 0.85 * Math.PI);
      else if (level === 1) { c.moveTo(32, 64); c.lineTo(64, 64); }
      else {
        c.arc(48, 76, 18, 1.2 * Math.PI, 1.8 * Math.PI);
        c.moveTo(24, 26); c.lineTo(40, 32); // arga ögonbryn
        c.moveTo(72, 26); c.lineTo(56, 32);
      }
      c.stroke();
    });
    faceCache[level] = new THREE.SpriteMaterial({ map, depthTest: false });
  }
  return faceCache[level];
}

const headGeo = new THREE.SphereGeometry(0.17, 12, 10);
const torsoGeo = new THREE.CylinderGeometry(0.17, 0.21, 0.56, 10);

const bubbleCache = new Map();
const BUBBLES = {
  '?': ['#f5d90a', '#16111f'], '!': ['#ff5a3c', '#ffffff'], Zzz: ['#8fd0ff', '#16111f'],
  VAKNA: ['#ff5a3c', '#ffffff'], AJ: ['#ff5a3c', '#ffffff'], OK: ['#3fae5a', '#ffffff'],
  MJAU: ['#ff4fa3', '#ffffff'], 'HALLÅ': ['#6b3fa0', '#ffffff'], 'VAR?': ['#ffffff', '#16111f'], HEHE: ['#16111f', '#f5d90a'],
};
function bubbleMaterial(text) {
  if (!bubbleCache.has(text)) {
    const [bg, fg] = BUBBLES[text] ?? ['#ffffff', '#16111f'];
    const map = canvasTexture(128, 128, (c) => {
      c.fillStyle = bg;
      c.strokeStyle = '#16111f';
      c.lineWidth = 10;
      c.beginPath();
      c.arc(64, 58, 50, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(48, 100); c.lineTo(64, 126); c.lineTo(80, 100);
      c.fill();
      c.stroke();
      c.fillStyle = fg;
      c.font = `900 ${text.length > 4 ? 28 : text.length > 3 ? 34 : text.length > 1 ? 44 : 76}px Bangers, Impact, "Arial Black", sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, 64, 62);
    });
    bubbleCache.set(text, new THREE.SpriteMaterial({ map, depthTest: false }));
  }
  return bubbleCache.get(text);
}

const tagCache = new Map();
/** Liten skylt i hållplatsens färg med dess namn. */
export function stopSignMaterial(stop) {
  if (!tagCache.has(stop.name)) {
    const map = canvasTexture(256, 80, (c, w, h) => {
      c.fillStyle = stop.css;
      c.strokeStyle = '#16111f';
      c.lineWidth = 8;
      c.beginPath();
      c.roundRect(5, 5, w - 10, h - 10, 16);
      c.fill();
      c.stroke();
      c.fillStyle = '#ffffff';
      c.font = '900 46px Bangers, Impact, "Arial Black", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 6;
      c.strokeText(stop.name.toUpperCase(), w / 2, h / 2 + 3);
      c.fillText(stop.name.toUpperCase(), w / 2, h / 2 + 3);
    });
    tagCache.set(stop.name, new THREE.SpriteMaterial({ map, depthTest: false }));
  }
  return tagCache.get(stop.name);
}

export class Person {
  constructor(look, capColor = null) {
    this.look = look;
    this.group = new THREE.Group();
    this.legs = ink(box(0.3, 0.56, 0.22, toon(0x2b2733), 0, 0.28, 0), 0.035);
    this.torso = ink(new THREE.Mesh(torsoGeo, toon(look.shirt)), 0.035);
    this.torso.position.y = 0.84;
    this.head = ink(new THREE.Mesh(headGeo, toon(look.skin)), 0.035);
    this.head.position.y = 1.3;
    const hair = new THREE.Mesh(headGeo, toon(look.hair));
    hair.scale.set(1.06, 0.62, 1.06);
    hair.position.set(-0.02, 1.38, 0);
    this.upper = new THREE.Group();
    this.upper.add(this.torso, this.head, hair);
    if (capColor !== null) {
      hair.visible = false;
      this.cap = ink(new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.13, 12), new THREE.MeshToonMaterial({ color: capColor })), 0.03);
      this.cap.position.y = 1.47;
      const peak = box(0.16, 0.04, 0.26, toon(0x16111f), 0.2, 1.42, 0);
      this.upper.add(this.cap, peak);
    }
    // Tillbehör som gör typen lätt att känna igen
    const kind = look.kind?.id;
    const add = (m) => { this.upper.add(m); return m; };
    if (kind === 'tant') {
      add(ink(new THREE.Mesh(headGeo, toon(look.hair)), 0.02)).scale.setScalar(0.5); // hårknut
      this.upper.children.at(-1).position.set(-0.14, 1.5, 0);
      add(ink(box(0.2, 0.18, 0.08, toon(0xc0392b), 0.02, 0.72, 0.24), 0.02)); // handväska
    } else if (kind === 'sur') {
      const brim = add(ink(new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.04, 14), toon(0x16111f)), 0.02));
      brim.position.y = 1.43;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.16, 12), toon(0x16111f))).position.y = 1.52;
      hair.visible = false;
    } else if (kind === 'pendlare') {
      add(ink(box(0.3, 0.22, 0.08, toon(0x6b3a1e), 0.02, 0.66, 0.25), 0.02)); // portfölj
      add(box(0.04, 0.3, 0.05, toon(0xc0392b), 0.19, 0.9, 0)); // slips
    } else if (kind === 'barn') {
      add(ink(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.1, 12), toon(0x2f7fd1)), 0.02)).position.y = 1.44;
      add(box(0.14, 0.03, 0.2, toon(0x2f7fd1), 0.2, 1.4, 0));
      add(ink(box(0.16, 0.36, 0.3, toon(0x3fae5a), -0.24, 0.88, 0), 0.02)); // ryggsäck
      hair.visible = false;
    } else if (kind === 'somn') {
      const beanie = add(ink(new THREE.Mesh(headGeo, toon(0x2f5fa8)), 0.02));
      beanie.scale.set(1.1, 0.8, 1.1);
      beanie.position.y = 1.4;
      add(new THREE.Mesh(headGeo, toon(0xf6efdc))).scale.setScalar(0.35);
      this.upper.children.at(-1).position.y = 1.56;
      hair.visible = false;
    } else if (kind === 'turist') {
      const brim = add(ink(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 16), toon(0xf2d27a)), 0.02));
      brim.position.y = 1.42;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.12, 12), toon(0xf2d27a))).position.y = 1.48;
      add(ink(box(0.1, 0.12, 0.16, toon(0x16111f), 0.22, 0.86, 0), 0.02)); // kamera
      hair.visible = false;
    }
    if (kind === 'punkare') {
      add(ink(box(0.42, 0.26, 0.07, toon(look.hair), 0, 1.56, 0), 0.02)); // tuppkam
      for (const z of [0.2, -0.2]) add(box(0.3, 0.05, 0.05, toon(0xc9c6d2), 0, 1.02, z)); // nitar
      add(box(0.05, 0.1, 0.36, toon(0xc0392b), 0.19, 0.7, 0)); // rutigt skärp
      hair.visible = false;
    }
    if (kind === 'coolcat') {
      for (const z of [0.1, -0.1]) {
        const ear = add(ink(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 4), toon(look.skin)), 0.02));
        ear.position.set(0, 1.5, z);
      }
      add(box(0.06, 0.07, 0.3, toon(0x0b0a0f), 0.16, 1.33, 0)); // solglasögon
      add(ink(box(0.07, 0.07, 0.45, toon(look.skin), -0.22, 0.75, 0.2), 0.02)).rotation.x = 0.5; // svans
      add(box(0.1, 0.06, 0.2, toon(0xf5d90a), 0.17, 1.05, 0)); // guldkedja
      hair.visible = false;
    }
    this.size = look.kind?.scale ?? 1;
    this.body = new THREE.Group();
    this.body.add(this.legs, this.upper);
    this.body.scale.setScalar(this.size);
    this.group.add(this.body);
    this.bubble = new THREE.Sprite(bubbleMaterial('?'));
    this.bubble.scale.setScalar(0.62);
    this.bubble.position.y = 2.0;
    this.bubble.visible = false;
    this.bubble.renderOrder = 10;
    this.group.add(this.bubble);
    this.sign = new THREE.Sprite();
    this.sign.scale.set(0.95, 0.3, 1);
    this.sign.visible = false;
    this.sign.renderOrder = 9;
    this.group.add(this.sign);
    // Nöjdhetsansiktet sitter till vänster om skylten.
    this.mood = new THREE.Sprite(faceMaterial(2));
    this.mood.scale.setScalar(0.34);
    this.mood.center.set(2.05, 0.5);
    this.mood.visible = false;
    this.mood.renderOrder = 9;
    this.group.add(this.mood);
    this.pose('stand');
    for (const m of [this.legs, this.torso, this.head]) m.castShadow = true;
  }

  setCap(color) { this.cap?.material.color.set(color); }

  /** 'stand', 'sit' eller 'fallen' */
  pose(name) {
    this.legs.visible = name !== 'sit';
    this.upper.position.y = name === 'sit' ? -0.12 : 0;
    this.group.rotation.x = name === 'fallen' ? -Math.PI / 2 : 0;
    this.group.position.y = name === 'fallen' ? 0.22 : 0;
    // Skylten sitter strax över huvudet och pratbubblan ovanför den.
    const top = (name === 'sit' ? 1.6 : 1.75) * this.size + (1 - this.size) * 0.25;
    if (name === 'fallen') { this.sign.position.set(0, 0.3, -0.55); this.bubble.position.set(0, 0.4, -1.1); }
    else { this.sign.position.set(0, top, 0); this.bubble.position.set(0, top + 0.5, 0); }
    this.mood.position.copy(this.sign.position);
  }

  /** Visa hur nöjd personen är: 0 = sur, 1 = sådär, 2 = nöjd. */
  face(level) {
    this.mood.visible = true;
    this.mood.material = faceMaterial(level);
  }

  /** Visa vilken hållplats personen ska till. */
  tag(stop) {
    this.sign.material = stopSignMaterial(stop);
    this.sign.visible = true;
  }

  say(text) {
    this.bubble.visible = !!text;
    if (text) this.bubble.material = bubbleMaterial(text);
  }
}
