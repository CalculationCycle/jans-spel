// Övningsplanen: asfalt, målade linjer, koner, avspärrningar och en stad i fjärran.
import * as THREE from 'three';
import { toon, ink, box, canvasTexture, INK } from './style.js';

export const BOUNDS = { x: 74, z: 49 };
const PAINT = 0xf5d90a;

function paint(scene, w, d, x, z, color = PAINT, rot = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = rot;
  m.position.set(x, 0.03, z);
  scene.add(m);
  return m;
}

function outlineRect(scene, x, z, w, d, color = PAINT) {
  const t = 0.25;
  paint(scene, w, t, x, z - d / 2, color);
  paint(scene, w, t, x, z + d / 2, color);
  paint(scene, t, d, x - w / 2, z, color);
  paint(scene, t, d, x + w / 2, z, color);
}

function makeCone() {
  const g = new THREE.Group();
  const cone = ink(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.3, 1.0, 12), toon(0xf26a1b)), 0.05);
  cone.position.y = 0.56;
  cone.castShadow = true;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.215, 0.26, 12), toon(0xf4f0e8));
  band.position.y = 0.6;
  const base = ink(box(0.72, 0.08, 0.72, toon(0xd9541a), 0, 0.04, 0), 0.04);
  g.add(cone, band, base);
  return g;
}

function coneLayout() {
  const pts = [];
  // Slalom: gles för stora bussar, tät för små
  for (let z = 26; z >= -34; z -= 12) pts.push([-40, z]);
  for (let z = 26; z >= -30; z -= 8) pts.push([-58, z]);
  // Portar längs en S-kurva
  for (let i = 0; i < 6; i++) {
    const z = 18 - i * 9, x = -16 + Math.sin(i * 1.1) * 7;
    pts.push([x - 3.2, z], [x + 3.2, z]);
  }
  // Bowling: tio koner i en triangel
  for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) pts.push([14 + (i - row / 2) * 1.7, -30 - row * 1.5]);
  // Fickparkering: ett U av koner
  for (const [cx, w, len] of [[42, 4.4, 14], [56, 4.4, 21]]) {
    for (let d = 0; d <= len; d += 2.3) pts.push([cx - w / 2, -36 + d], [cx + w / 2, -36 + d]);
    pts.push([cx - 1, -36.4], [cx + 1, -36.4]);
  }
  // Rondell
  for (let i = 0; i < 12; i++) pts.push([44 + Math.cos((i / 12) * 6.283) * 6, 20 + Math.sin((i / 12) * 6.283) * 6]);
  return pts;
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
  scene.fog = new THREE.Fog(0xd9552b, 170, 420);

  scene.add(new THREE.HemisphereLight(0xfff0c0, 0x5b3f7a, 1.5));
  const sun = new THREE.DirectionalLight(0xffe2a8, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
  scene.add(sun, sun.target);

  const wasteland = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: 0x3d2c52 }));
  wasteland.rotation.x = -Math.PI / 2;
  wasteland.position.y = -0.05;
  scene.add(wasteland);

  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(BOUNDS.x * 2 + 6, BOUNDS.z * 2 + 6),
    new THREE.MeshLambertMaterial({ color: 0x5d5873 }),
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  // Målade linjer
  outlineRect(scene, 0, 0, BOUNDS.x * 2 - 4, BOUNDS.z * 2 - 4, 0xf4f0e8);
  for (const x of [-7, 7]) outlineRect(scene, x, 37, 5, 16); // startrutor
  for (let z = 26; z >= -34; z -= 4) paint(scene, 0.25, 2, -40, z);
  for (let z = 26; z >= -30; z -= 4) paint(scene, 0.25, 2, -58, z);
  paint(scene, 0.3, 46, 14, -8); // bowlingbanan
  for (const [cx, len] of [[42, 14], [56, 21]]) outlineRect(scene, cx, -36 + len / 2, 3.6, len);
  const ring = new THREE.Mesh(new THREE.RingGeometry(13.6, 14, 48), new THREE.MeshBasicMaterial({ color: PAINT }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(44, 0.03, 20);
  scene.add(ring);
  for (let i = -6; i <= 6; i++) paint(scene, 1.2, 7, i * 3, -44, 0xf4f0e8, 0.5); // zebrafält vid garaget

  // Avspärrningar runt planen, randiga i rött och vitt
  const stripes = [0xd8362a, 0xf4f0e8];
  let n = 0;
  const barrier = (x, z, alongX) => {
    const b = ink(box(alongX ? 5.8 : 0.8, 1.0, alongX ? 0.8 : 5.8, toon(stripes[n++ % 2]), x, 0.5, z), 0.07);
    b.castShadow = true;
    scene.add(b);
  };
  for (let x = -BOUNDS.x - 1; x <= BOUNDS.x + 1; x += 6) { barrier(x, BOUNDS.z + 2, true); barrier(x, -BOUNDS.z - 2, true); }
  for (let z = -BOUNDS.z + 3; z <= BOUNDS.z - 3; z += 6) { barrier(-BOUNDS.x - 2, z, false); barrier(BOUNDS.x + 2, z, false); }

  // Garaget bortom planen
  const garage = ink(box(110, 14, 22, toon(0x4b2f6b), 0, 7, -82), 0.25);
  garage.castShadow = true;
  scene.add(garage);
  scene.add(ink(box(112, 1.6, 24, toon(0x2f1d47), 0, 14.6, -82), 0.2));
  for (let i = -3; i <= 3; i++) scene.add(ink(box(11, 9.5, 0.5, toon(0x2e8f6a), i * 14.5, 4.75, -70.9), 0.15));
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 5),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(1024, 128, (c, w, h) => {
        c.fillStyle = '#f5d90a';
        c.fillRect(0, 0, w, h);
        c.lineWidth = 12;
        c.strokeStyle = '#16111f';
        c.strokeRect(6, 6, w - 12, h - 12);
        c.fillStyle = '#16111f';
        c.font = '900 92px Impact, "Arial Black", sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('JANS BUSSGARAGE', w / 2, h / 2 + 6);
      }),
    }),
  );
  sign.position.set(0, 12, -70.8);
  scene.add(sign);

  // Lyktstolpar
  for (const x of [-60, -20, 20, 60]) for (const z of [-BOUNDS.z - 4, BOUNDS.z + 4]) {
    scene.add(ink(box(0.4, 11, 0.4, toon(0x2b2733), x, 5.5, z), 0.07));
    scene.add(ink(box(0.6, 0.4, 3.2, toon(0xfff2a8), x, 11, z - Math.sign(z) * 1.4), 0.07));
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
    const a = (i / 70) * Math.PI * 2 + rnd() * 0.05, r = 170 + rnd() * 90;
    const w = 14 + rnd() * 22, h = 22 + rnd() * 75;
    const b = ink(box(w, h, w, tower, Math.cos(a) * r, h / 2, Math.sin(a) * r * 0.85 - 20), 0.5);
    scene.add(b);
  }

  // Koner
  const cones = coneLayout().map(([x, z]) => {
    const mesh = makeCone();
    scene.add(mesh);
    return { mesh, home: [x, z], x, z, vx: 0, vz: 0, y: 0, vy: 0, fallen: false, tilt: 0, dir: 0 };
  });
  const resetCones = () => {
    for (const c of cones) Object.assign(c, { x: c.home[0], z: c.home[1], vx: 0, vz: 0, y: 0, vy: 0, fallen: false, tilt: 0 });
  };

  return { sun, cones, resetCones };
}

/** Flytta koner som fått en knuff. Returnerar inget; krockarna sköts i main. */
export function updateCones(cones, dt) {
  for (const c of cones) {
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    const drag = Math.max(0, 1 - 2.8 * dt);
    c.vx *= drag;
    c.vz *= drag;
    c.vy -= 22 * dt;
    c.y = Math.max(0, c.y + c.vy * dt);
    if (c.y === 0) c.vy = 0;
    c.x = Math.max(-BOUNDS.x, Math.min(BOUNDS.x, c.x));
    c.z = Math.max(-BOUNDS.z, Math.min(BOUNDS.z, c.z));
    c.tilt += ((c.fallen ? Math.PI / 2 : 0) - c.tilt) * Math.min(1, dt * 10);
    c.mesh.position.set(c.x, c.y + (c.fallen ? 0.28 * (c.tilt / (Math.PI / 2)) : 0), c.z);
    c.mesh.rotation.set(0, 0, 0);
    c.mesh.rotateY(c.dir);
    c.mesh.rotateX(c.tilt);
  }
}
