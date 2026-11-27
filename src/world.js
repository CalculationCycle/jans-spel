// Övningsplanen: asfalt, målade linjer, koner, avspärrningar och en stad i fjärran.
import * as THREE from 'three';
import { toon, ink, box, canvasTexture, INK } from './style.js';

/** Garaget: öppningen mot planen och hur djupt det är. */
export const GARAGE = { halfWidth: 36.5, back: -79, bayZ: -66, bayX: (i, n) => (i - (n - 1) / 2) * 14.5 };
import { Person, randomLook } from './people.js';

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

  scene.add(new THREE.HemisphereLight(0xfff0c0, 0x5b3f7a, 0.55));
  const sun = new THREE.DirectionalLight(0xffe9c0, 2.6);
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0005;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 260 });
  scene.add(sun, sun.target);

  const wasteland = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshLambertMaterial({ color: 0x3d2c52 }));
  wasteland.rotation.x = -Math.PI / 2;
  wasteland.position.y = -0.05;
  scene.add(wasteland);

  // Asfalt med korn och fläckar
  const grain = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#5a566c';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) {
      const v = 70 + Math.random() * 50;
      c.fillStyle = `rgba(${v},${v - 4},${v + 14},${0.25 + Math.random() * 0.4})`;
      c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    for (let i = 0; i < 6; i++) {
      c.fillStyle = 'rgba(30,26,40,0.10)';
      c.beginPath();
      c.ellipse(Math.random() * w, Math.random() * h, 20 + Math.random() * 40, 10 + Math.random() * 25, Math.random() * 3, 0, 7);
      c.fill();
    }
  });
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(22, 15);
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(BOUNDS.x * 2 + 6, BOUNDS.z * 2 + 6),
    new THREE.MeshStandardMaterial({ map: grain, roughness: 0.92 }),
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.receiveShadow = true;
  scene.add(asphalt);

  // Målade linjer
  outlineRect(scene, 0, 0, BOUNDS.x * 2 - 4, BOUNDS.z * 2 - 4, 0xf4f0e8);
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
  for (let x = -BOUNDS.x - 1; x <= BOUNDS.x + 1; x += 6) {
    barrier(x, BOUNDS.z + 2, true);
    if (Math.abs(x) > GARAGE.halfWidth + 3) barrier(x, -BOUNDS.z - 2, true); // öppet framför garaget
  }
  for (let z = -BOUNDS.z + 3; z <= BOUNDS.z - 3; z += 6) { barrier(-BOUNDS.x - 2, z, false); barrier(BOUNDS.x + 2, z, false); }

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

  // Lyktstolpar
  for (const x of [-60, -20, 20, 60]) for (const z of [-BOUNDS.z - 4, BOUNDS.z + 4]) {
    if (z < 0 && Math.abs(x) < GARAGE.halfWidth) continue;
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

  // Hållplatser: en markerad ruta, en kur och en skylt med bokstav
  const stops = [
    { name: 'A', x: 0, z: 43.5, side: [0, 1] },
    { name: 'B', x: 68.5, z: 2, side: [1, 0] },
    { name: 'C', x: -68.5, z: 4, side: [-1, 0] },
  ].map((s) => {
    const alongX = s.side[0] === 0;
    outlineRect(scene, s.x, s.z, alongX ? 17 : 5, alongX ? 5 : 17, 0x4db5ff);
    paint(scene, alongX ? 16.5 : 4.5, alongX ? 4.5 : 16.5, s.x, s.z, 0x4a5f8a).position.y = 0.02;
    const kur = new THREE.Group();
    kur.add(ink(box(5.4, 0.18, 1.7, toon(0x2f7fd1), 0, 2.5, 0), 0.06));
    kur.add(box(5.2, 2.3, 0.08, new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.45 }), 0, 1.25, -0.75));
    for (const x of [-2.6, 2.6]) kur.add(ink(box(0.14, 2.5, 0.14, toon(0x2b2733), x, 1.25, -0.75), 0.04));
    kur.add(ink(box(3.6, 0.12, 0.5, toon(0xf2c230), 0, 0.5, -0.4), 0.04));
    kur.position.set(s.x + s.side[0] * 3.9, 0, s.z + s.side[1] * 3.9);
    kur.rotation.y = Math.atan2(-s.side[0], -s.side[1]);
    kur.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });
    scene.add(kur);
    const plate = new THREE.Sprite(new THREE.SpriteMaterial({
      map: canvasTexture(128, 128, (c) => {
        c.fillStyle = '#f5d90a';
        c.strokeStyle = '#16111f';
        c.lineWidth = 12;
        c.fillRect(8, 8, 112, 112);
        c.strokeRect(8, 8, 112, 112);
        c.fillStyle = '#16111f';
        c.font = '900 96px Bangers, Impact, "Arial Black", sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(s.name, 64, 70);
      }),
    }));
    plate.scale.setScalar(3);
    plate.position.set(kur.position.x, 5.2, kur.position.z);
    scene.add(plate, ink(box(0.16, 4, 0.16, toon(0x2b2733), kur.position.x, 2, kur.position.z), 0.04));
    const mapLetter = new THREE.Sprite(plate.material);
    mapLetter.scale.setScalar(16);
    mapLetter.position.set(s.x, 40, s.z);
    mapLetter.layers.set(1);
    scene.add(mapLetter);
    return { ...s, waiting: [], refill: 0 };
  });

  /** Ställ en väntande passagerare vid hållplatsen. dest = hållplatsen hen ska till. */
  const addWaiting = (stop, dest) => {
    const person = new Person(randomLook());
    const i = stop.waiting.length;
    const tx = -stop.side[1], tz = stop.side[0];
    person.group.position.set(
      stop.x + stop.side[0] * 3.1 + tx * (i - 1.5) * 1.0,
      0,
      stop.z + stop.side[1] * 3.1 + tz * (i - 1.5) * 1.0,
    );
    person.group.rotation.y = Math.atan2(-stop.side[0], -stop.side[1]) - Math.PI / 2;
    person.group.scale.setScalar(1.25); // lite större så att de syns från ovan
    scene.add(person.group);
    stop.waiting.push({ person, dest });
  };

  return { sun, cones, resetCones, stops, addWaiting };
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
