// Övningsplanen: asfalt, målade linjer, koner, avspärrningar och en stad i fjärran.
import * as THREE from 'three';
import { toon, ink, box, canvasTexture, INK } from './style.js';

/** Garaget: öppningen mot planen och hur djupt det är. */
export const GARAGE = { halfWidth: 36.5, back: -79, bayZ: -66, bayX: (i, n) => (i - (n - 1) / 2) * 14.5 };

export const BOUNDS = { x: 74, z: 49 };
const PAINT = 0xf5d90a;

export function paint(scene, w, d, x, z, color = PAINT, rot = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = rot;
  m.position.set(x, 0.03, z);
  scene.add(m);
  return m;
}

export function outlineRect(scene, x, z, w, d, color = PAINT) {
  const t = 0.25;
  paint(scene, w, t, x, z - d / 2, color);
  paint(scene, w, t, x, z + d / 2, color);
  paint(scene, t, d, x - w / 2, z, color);
  paint(scene, t, d, x + w / 2, z, color);
}


export function buildWorld(scene) {
  // Himmel i senapsgult och orange
  scene.background = canvasTexture(8, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#f2c230');
    g.addColorStop(0.55, '#ee9a2c');
    g.addColorStop(1, '#d9552b');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  });
  scene.fog = new THREE.Fog(0xd9552b, 260, 800);

  const hemi = new THREE.HemisphereLight(0xfff0c0, 0x5b3f7a, 0.55);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe9c0, 2.6);
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0005;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
  scene.add(sun, sun.target);


  // Garaget: öppet mot planen, med fem platser, stålbalkar och glastak
  {
    const G = GARAGE, front = -BOUNDS.z - 4, depth = front - (G.back - 2), H = 8;
    const midZ = (front + G.back - 2) / 2;
    const concrete = new THREE.Mesh(new THREE.PlaneGeometry(G.halfWidth * 2 + 2, depth + 6), new THREE.MeshStandardMaterial({ color: 0x8b8798, roughness: 0.85 }));
    concrete.rotation.x = -Math.PI / 2;
    concrete.position.set(0, 0.015, midZ + 2);
    concrete.receiveShadow = true;
    scene.add(concrete);
    const wall = toon(0x57406f), steel = new THREE.MeshStandardMaterial({ color: 0x3a3745, roughness: 0.4, metalness: 0.7 });
    const add = (m) => { m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
    add(ink(box(G.halfWidth * 2 + 2, H, 1, wall, 0, H / 2, G.back - 2), 0.12)); // bakvägg
    for (const sx of [-1, 1]) add(ink(box(1, H, depth, wall, sx * (G.halfWidth + 0.5), H / 2, midZ), 0.12));
    for (let i = 0; i <= 5; i++) { // pelare mellan platserna
      const x = -G.halfWidth + 0.25 + (i * (G.halfWidth * 2 - 0.5)) / 5;
      if (i > 0 && i < 5) add(ink(box(0.7, H, 0.7, steel, x, H / 2, front), 0.06));
      add(box(0.5, 0.5, depth, steel, x, H + 0.25, midZ)); // takbalk längs med
    }
    for (let z = front; z >= G.back - 2; z -= depth / 4) add(box(G.halfWidth * 2 + 2, 0.5, 0.5, steel, 0, H + 0.25, z));
    const roof = box(G.halfWidth * 2 + 2, 0.12, depth, new THREE.MeshPhysicalMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2 }), 0, H + 0.55, midZ);
    scene.add(roof);
    // Lysrör och platsnummer
    for (let i = 0; i < 5; i++) {
      const x = G.bayX(i, 5);
      scene.add(box(0.3, 0.12, 9, new THREE.MeshBasicMaterial({ color: 0xfff6d8 }), x, H - 0.1, midZ));
      if (i % 2 === 0) {
        const lamp = new THREE.PointLight(0xfff0c8, 90, 40, 1.6);
        lamp.position.set(x, H - 1, midZ);
        scene.add(lamp);
      }
      const num = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshBasicMaterial({
        transparent: true,
        map: canvasTexture(128, 128, (c) => {
          c.fillStyle = '#f5d90a';
          c.font = '900 110px Impact, "Arial Black", sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(String(i + 1), 64, 70);
        }),
      }));
      num.rotation.x = -Math.PI / 2;
      num.position.set(x, 0.04, front + 4.5);
      scene.add(num);
      paint(scene, 0.2, depth - 2, x - 7.25, midZ, 0xf5d90a);
    }
    paint(scene, 0.2, depth - 2, G.halfWidth - 0.3, midZ, 0xf5d90a);
    // Skylt ovanför infarten
    add(ink(box(G.halfWidth * 2 + 2, 2.2, 0.6, toon(0x2f1d47), 0, H + 1.9, front), 0.1));
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 1.9),
      new THREE.MeshBasicMaterial({
        map: canvasTexture(1024, 64, (c, w, h) => {
          c.fillStyle = '#f5d90a';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#16111f';
          c.font = '900 54px Impact, "Arial Black", sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText('JANS BUSSGARAGE', w / 2, h / 2 + 3);
        }),
      }),
    );
    sign.position.set(0, H + 1.9, front + 0.32);
    scene.add(sign);
  }

  // Stadssiluett: mörklila hus med tända fönster
  const windows = canvasTexture(64, 128, (c, w, h) => {
    c.fillStyle = '#2c1c44';
    c.fillRect(0, 0, w, h);
    for (let y = 6; y < h; y += 12) for (let x = 5; x < w; x += 10) {
      if (Math.random() < 0.3) { c.fillStyle = Math.random() < 0.8 ? '#f5d90a' : '#ee6a8a'; c.fillRect(x, y, 5, 7); }
    }
  });
  windows.magFilter = THREE.NearestFilter;
  const tower = new THREE.MeshBasicMaterial({ map: windows });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2 + rnd() * 0.05, r = 380 + rnd() * 160;
    const w = 30 + rnd() * 40, h = 50 + rnd() * 130;
    const b = ink(box(w, h, w, tower, Math.cos(a) * r, h / 2, Math.sin(a) * r + 90), 0.8);
    scene.add(b);
  }

  return { sun, hemi };
}
