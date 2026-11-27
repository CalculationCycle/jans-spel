// Små seriefigurer: passagerare, chaufför och bussvärd.
import * as THREE from 'three';
import { toon, ink, box, canvasTexture } from './style.js';

const SHIRTS = [0xe0662a, 0x6b3fa0, 0x3fae5a, 0xf2c230, 0x2f7fd1, 0xee6a8a, 0xf6efdc, 0x16a892];
const SKINS = [0xf4c9a0, 0xd9a273, 0xa86f48, 0x7a4a2c, 0xfbe0c4];
const HAIRS = [0x2b2733, 0x6b3a1e, 0xd9a520, 0xb9b4c4, 0xc0392b];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export const randomLook = () => ({ shirt: pick(SHIRTS), skin: pick(SKINS), hair: pick(HAIRS) });

const headGeo = new THREE.SphereGeometry(0.17, 12, 10);
const torsoGeo = new THREE.CylinderGeometry(0.17, 0.21, 0.56, 10);

const bubbleCache = new Map();
const BUBBLES = {
  '?': ['#f5d90a', '#16111f'], '!': ['#ff5a3c', '#ffffff'], Zzz: ['#8fd0ff', '#16111f'],
  VAKNA: ['#ff5a3c', '#ffffff'], AJ: ['#ff5a3c', '#ffffff'], OK: ['#3fae5a', '#ffffff'],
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
      c.font = `900 ${text.length > 3 ? 30 : text.length > 1 ? 44 : 76}px Bangers, Impact, "Arial Black", sans-serif`;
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
    this.group.add(this.legs, this.upper);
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
    const top = name === 'sit' ? 1.6 : 1.75;
    if (name === 'fallen') { this.sign.position.set(0, 0.3, -0.55); this.bubble.position.set(0, 0.4, -1.1); }
    else { this.sign.position.set(0, top, 0); this.bubble.position.set(0, top + 0.5, 0); }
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
