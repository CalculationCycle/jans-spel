// Bussarna. Varje buss byggs av en sidoprofil som dras ut på bredden,
// plus rutor, hjul och detaljer. Lokala axlar: +z framåt, +x vänster, origo
// på marken vid bakaxeln.
import * as THREE from 'three';
import { toon, lacquer, glass, ink, box, canvasTexture, INK } from './style.js';

const GLASS = 0x232a3d;
const DARK = 0x2b2733;
const TYRE = 0x1d1a24;

function profileGeo(pts, width) {
  const s = new THREE.Shape();
  const n = pts.length;
  pts.forEach((p, i) => {
    const r = p[2] || 0;
    const start = (x, y) => (i ? s.lineTo(x, y) : s.moveTo(x, y));
    if (!r) return start(p[0], p[1]);
    const toward = (q) => {
      const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy);
      return [p[0] + (dx / d) * r, p[1] + (dy / d) * r];
    };
    const a = toward(pts[(i - 1 + n) % n]);
    const b = toward(pts[(i + 1) % n]);
    start(a[0], a[1]);
    s.quadraticCurveTo(p[0], p[1], b[0], b[1]);
  });
  const g = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: false, curveSegments: 5 });
  g.rotateY(-Math.PI / 2);
  g.translate(width / 2, 0, 0);
  return g;
}

function shell(parent, pts, width, color) {
  const m = ink(new THREE.Mesh(profileGeo(pts, width), lacquer(color)), 0.055);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/** Platta på sidan av bussen (ruta, list, dörr). sides: 'both', 'left' eller 'right'. */
function side(parent, width, z0, z1, y0, y1, color, sides = 'both') {
  const isGlass = color === GLASS;
  for (const sx of [1, -1]) {
    if ((sides === 'left' && sx < 0) || (sides === 'right' && sx > 0)) continue;
    // Varje ny platta sticker ut lite mer än den förra, så att inga ytor hamnar i samma plan.
    const layer = (parent.userData.layers = (parent.userData.layers ?? 0) + 1);
    const m = box(0.09 + layer * 0.006, y1 - y0, z1 - z0, isGlass ? glass : toon(color), (sx * width) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    // Glas får en svart gummilist runt om och stolpar mellan rutorna.
    if (isGlass) {
      m.add(box(0.05, y1 - y0 + 0.12, z1 - z0 + 0.12, toon(0x0b0a0f)));
      const n = Math.max(1, Math.round((z1 - z0) / 1.5));
      for (let i = 1; i < n; i++) m.add(box(0.1 + layer * 0.006, y1 - y0 + 0.02, 0.07, toon(0x0b0a0f), 0, 0, -(z1 - z0) / 2 + (i * (z1 - z0)) / n));
    }
    parent.add(m);
  }
}

/** Platta på fronten eller bakänden. tilt lutar den (för vindrutor). */
function face(parent, z, y0, y1, w, mat, tilt = 0) {
  const m = box(w, y1 - y0, 0.09, mat, 0, (y0 + y1) / 2, z);
  m.rotation.x = tilt;
  if (mat === glass) m.add(box(w + 0.12, y1 - y0 + 0.12, 0.05, toon(0x0b0a0f)));
  parent.add(m);
  return m;
}

function signMat(text, color = '#ffb020') {
  return new THREE.MeshBasicMaterial({
    map: canvasTexture(256, 64, (c, w, h) => {
      c.fillStyle = '#120f16';
      c.fillRect(0, 0, w, h);
      c.fillStyle = color;
      c.font = 'bold 44px "Courier New", monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(text, w / 2, h / 2 + 3);
    }),
  });
}

function wheelPair(parent, z, width, r, steer = false) {
  const pivots = [];
  for (const sx of [1, -1]) {
    // Svart hjulhus på karossen, så att däcket inte ligger i samma plan som sidan.
    const arch = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.13, r + 0.13, 0.19, 20), toon(0x0b0a0f));
    arch.rotation.z = Math.PI / 2;
    arch.position.set((sx * width) / 2, r, z);
    parent.add(arch);
    // Hjulet sticker ut tydligt utanför både hjulhus och sidoplåtar.
    const pivot = new THREE.Group();
    pivot.position.set(sx * (width / 2 - 0.07), r, z);
    const tyre = ink(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.36, 18), toon(TYRE)), 0.04);
    tyre.rotation.z = Math.PI / 2;
    tyre.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.42, 14), new THREE.MeshStandardMaterial({ color: 0xc9c6d2, roughness: 0.25, metalness: 0.9 }));
    hub.rotation.z = Math.PI / 2;
    pivot.add(tyre, hub);
    parent.add(pivot);
    if (steer) pivots.push(pivot);
  }
  return pivots;
}

function lights(parent, zFront, zRear, width, yFront = 0.75, yRear = 1.0) {
  const mirrorY = yRear < 0.9 ? 1.2 : 2.1; // låga bilar har låga speglar
  for (const sx of [1, -1]) {
    parent.add(box(0.5, 0.24, 0.1, new THREE.MeshStandardMaterial({ color: 0xfff2a8, emissive: 0xfff2a8, emissiveIntensity: 0.6, roughness: 0.2 }), sx * (width / 2 - 0.45), yFront, zFront));
    parent.add(box(0.26, 0.6, 0.1, toon(0xe0322b), sx * (width / 2 - 0.3), yRear, zRear));
    parent.add(ink(box(0.12, 0.34, 0.2, toon(DARK), sx * (width / 2 + 0.2), mirrorY, zFront - (mirrorY < 2 ? 2.4 : 0.6)), 0.04)); // backspegel
  }
}

// --- De fyra bussarna -------------------------------------------------------
// Varje byggare returnerar { front: wheels[] } och lägger geometrin i `body`
// med z = 0 vid bakaxeln.

function buildMinibuss(body) {
  const W = 2.05, off = 1.5;
  const g = new THREE.Group();
  g.position.z = -off;
  body.add(g);
  shell(g, [[0, 0.4], [0, 2.7, 0.25], [5.5, 2.75, 0.35], [6.55, 1.55, 0.12], [7.35, 1.1, 0.25], [7.4, 0.4]], W, 0xf1eee6);
  side(g, W, 0.02, 7.38, 0.4, 0.82, 0x4a4656); // mörk nederdel
  side(g, W, 0.55, 5.3, 1.45, 2.3, GLASS);
  side(g, W, 5.48, 6.15, 1.5, 2.2, GLASS);
  side(g, W, 3.42, 3.5, 0.82, 2.55, INK); // skjutdörrens skarv
  face(g, 6.1, 1.64, 2.64, W - 0.25, glass, -0.72);
  face(g, 0, 1.5, 2.3, W - 0.5, glass);
  face(g, 7.4, 0.45, 0.95, W - 0.9, toon(DARK));
  lights(g, 7.36, 0, W, 1.1, 1.2);
  const front = wheelPair(body, 4.4, W, 0.4, true);
  wheelPair(body, 0, W, 0.4);
  return { front };
}

function buildStadsbuss(body) {
  const W = 2.55, off = 2.9;
  const g = new THREE.Group();
  g.position.z = -off;
  body.add(g);
  shell(g, [[0, 0.32], [0, 3.05, 0.3], [11.7, 3.1, 0.5], [12, 1.2, 0.25], [11.95, 0.32]], W, 0x16a892);
  side(g, W, 0.5, 11.5, 1.25, 2.6, GLASS);
  side(g, W, 0.02, 11.9, 0.32, 0.5, DARK);
  side(g, W, 10.25, 11.45, 0.4, 2.6, 0x161a26, 'right'); // dörrar på höger sida
  side(g, W, 5.4, 6.9, 0.4, 2.6, 0x161a26, 'right');
  side(g, W, 10.83, 10.87, 0.4, 2.6, 0x16a892, 'right');
  side(g, W, 6.13, 6.17, 0.4, 2.6, 0x16a892, 'right');
  for (const z of [2.6, 4.6, 7.4, 9.3]) side(g, W, z, z + 0.07, 1.25, 2.6, 0x0f7d6d);
  face(g, 11.9, 1.2, 2.55, W - 0.25, glass, 0.12);
  face(g, 11.82, 2.62, 3.0, W - 0.5, signMat('1 ÖVNING'), 0.12);
  face(g, 12, 0.5, 1.05, W - 0.7, toon(0x161a26));
  face(g, 0, 1.5, 2.6, W - 0.4, glass);
  g.add(ink(box(1.6, 0.22, 2.6, toon(0x1fc4ab), 0, 3.2, 3), 0.05), ink(box(1.6, 0.22, 2.2, toon(0x1fc4ab), 0, 3.2, 8), 0.05));
  lights(g, 11.98, 0, W, 0.72, 1.3);
  const front = wheelPair(body, 5.9, W, 0.5, true);
  wheelPair(body, 0, W, 0.5);
  return { front };
}

function buildDubbeldackare(body) {
  const W = 2.55, off = 3.1;
  const g = new THREE.Group();
  g.position.z = -off;
  body.add(g);
  shell(g, [[0, 0.35], [0, 4.0, 0.4], [7.2, 4.0, 0.1], [7.3, 4.2, 0.1], [12.0, 4.2, 0.6], [12.5, 2.2, 0.3], [12.45, 0.35]], W, 0xd8362a);
  // Presenning över den öppna bakre delen av taket
  const tarp = ink(box(W - 0.3, 0.16, 6.6, toon(0x9c1f1f), 0, 4.08, 3.8), 0.05);
  g.add(tarp);
  side(g, W, 2.6, 11.9, 2.75, 3.6, GLASS); // övre däck
  side(g, W, 6.9, 11.7, 1.15, 2.2, GLASS); // nedre däck
  side(g, W, 0.02, 12.4, 0.35, 0.55, DARK);
  side(g, W, 10.5, 11.7, 0.45, 2.2, 0x161a26, 'right');
  for (const z of [4.9, 7.2, 9.5]) side(g, W, z, z + 0.07, 2.75, 3.6, 0xa82420);
  // Dekal längs sidan: färgglada former och text
  const decal = new THREE.MeshBasicMaterial({
    transparent: true,
    map: canvasTexture(1024, 256, (c, w, h) => {
      c.lineJoin = 'round';
      const blob = (color, pts) => {
        c.fillStyle = color;
        c.beginPath();
        pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
        c.fill();
        c.lineWidth = 6;
        c.strokeStyle = '#16111f';
        c.stroke();
      };
      blob('#f2c230', [[0, 40], [420, 150], [1024, 110], [1024, 170], [400, 215], [0, 120]]);
      blob('#6b3fa0', [[40, 256], [40, 190], [90, 190], [90, 140], [130, 140], [130, 200], [200, 200], [200, 256]]);
      blob('#2f7fd1', [[230, 256], [230, 170], [270, 120], [310, 170], [310, 256]]);
      blob('#3fae5a', [[340, 256], [340, 210], [460, 180], [520, 256]]);
      blob('#f08a2e', [[820, 256], [860, 150], [900, 110], [940, 150], [980, 256]]);
      c.font = '900 92px Impact, "Arial Black", sans-serif';
      c.lineWidth = 12;
      c.strokeStyle = '#16111f';
      c.strokeText('RUNDTUR', 470, 108);
      c.fillStyle = '#ffffff';
      c.fillText('RUNDTUR', 470, 108);
      c.font = '900 44px Impact, "Arial Black", sans-serif';
      c.lineWidth = 8;
      c.strokeText('HOPPA PÅ · HOPPA AV', 520, 240);
      c.fillStyle = '#ffe14d';
      c.fillText('HOPPA PÅ · HOPPA AV', 520, 240);
    }),
  });
  for (const sx of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.65), decal);
    p.position.set(sx * (W / 2 + 0.1), 1.45, 3.6);
    p.rotation.y = (sx * Math.PI) / 2;
    g.add(p);
  }
  face(g, 12.32, 2.75, 3.75, W - 0.3, glass, 0.25);
  face(g, 12.42, 1.1, 2.2, W - 0.3, glass, 0.02);
  face(g, 12.5, 0.5, 0.95, W - 0.7, toon(0x161a26));
  face(g, 0, 2.75, 3.6, W - 0.5, glass);
  face(g, 0, 0.6, 1.5, W - 0.8, toon(DARK)); // motorgaller
  lights(g, 12.46, 0, W, 0.75, 1.9);
  const front = wheelPair(body, 6.5, W, 0.52, true);
  wheelPair(body, 0.7, W, 0.52);
  wheelPair(body, -0.7, W, 0.52);
  return { front };
}

function buildLedbuss(body, trailer) {
  const W = 2.55, off = 1.6;
  const Y = 0xf2c21a, Yd = 0xc99a10;
  const g = new THREE.Group();
  g.position.z = -off;
  body.add(g);
  shell(g, [[0, 0.32], [0, 3.05, 0.2], [10.2, 3.1, 0.5], [10.5, 1.2, 0.25], [10.45, 0.32]], W, Y);
  side(g, W, 0.4, 10.0, 1.3, 2.55, GLASS);
  side(g, W, 0.02, 10.4, 0.32, 0.5, DARK);
  side(g, W, 8.8, 10.0, 0.4, 2.55, 0x161a26, 'right');
  side(g, W, 3.6, 5.0, 0.4, 2.55, 0x161a26, 'right');
  for (const z of [2.2, 6.6]) side(g, W, z, z + 0.07, 1.3, 2.55, Yd);
  face(g, 10.4, 1.2, 2.55, W - 0.25, glass, 0.12);
  face(g, 10.32, 2.62, 3.0, W - 0.5, signMat('811'), 0.12);
  face(g, 10.5, 0.5, 1.05, W - 0.7, toon(0x161a26));
  g.add(ink(box(1.6, 0.22, 3, toon(0xffd94a), 0, 3.2, 6), 0.05));
  lights(g, 10.48, 100, W, 0.72, 1.3);
  const front = wheelPair(body, 6.4, W, 0.5, true);
  wheelPair(body, 0, W, 0.5);

  // Bakvagnen: origo i leden, kroppen sträcker sig bakåt.
  const t = new THREE.Group();
  t.position.z = -7.3;
  trailer.add(t);
  shell(t, [[0, 0.32], [0, 3.05, 0.3], [6.7, 3.1, 0.2], [6.7, 0.32]], W, Y);
  side(t, W, 0.5, 6.3, 1.3, 2.55, GLASS);
  side(t, W, 0.02, 6.68, 0.32, 0.5, DARK);
  side(t, W, 3.6, 5.0, 0.4, 2.55, 0x161a26, 'right');
  side(t, W, 2.4, 2.47, 1.3, 2.55, Yd);
  face(t, 0, 1.75, 2.75, W - 0.5, signMat('811', '#9dff3a'));
  face(t, 0, 0.5, 1.2, W - 0.9, toon(DARK));
  for (const sx of [1, -1]) t.add(box(0.26, 0.6, 0.1, toon(0xe0322b), sx * (W / 2 - 0.3), 1.3, 0));
  t.add(ink(box(1.6, 0.22, 2.4, toon(0xffd94a), 0, 3.2, 3.2), 0.05));
  wheelPair(trailer, -4.3, W, 0.5);
  // Dragspelet i leden: en rund bälg som ser rätt ut i alla vinklar.
  const bellows = ink(new THREE.Mesh(new THREE.CylinderGeometry(W / 2 - 0.08, W / 2 - 0.08, 2.65, 18), toon(0x6e6a78)), 0.06);
  bellows.position.y = 1.72;
  bellows.castShadow = true;
  trailer.add(bellows);
  for (let i = 0; i < 6; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(W / 2 - 0.05, 0.035, 4, 18), toon(0x3d3a47));
    rib.rotation.x = Math.PI / 2;
    rib.position.y = 0.6 + i * 0.45;
    trailer.add(rib);
  }
  return { front };
}

function buildNarbuss(body) {
  const W = 2.2, off = 1.7;
  const BLUE = 0x1f9be0, NAVY = 0x12283f, LIGHT = 0x6cc4f2;
  const g = new THREE.Group();
  g.position.z = -off;
  body.add(g);
  shell(g, [[0, 0.38], [0, 2.85, 0.35], [6.0, 2.9, 0.3], [6.75, 1.6, 0.12], [7.6, 1.15, 0.28], [7.65, 0.4]], W, BLUE);
  side(g, W, 0.02, 4.6, 0.38, 2.8, NAVY); // mörkblå bakdel
  side(g, W, 4.2, 4.9, 0.38, 1.3, LIGHT); // ljusblå block i övergången
  side(g, W, 4.75, 5.3, 0.9, 1.9, LIGHT);
  side(g, W, 0.5, 4.5, 1.45, 2.4, GLASS);
  side(g, W, 5.95, 6.5, 1.55, 2.3, GLASS);
  side(g, W, 4.62, 5.82, 0.42, 2.5, 0xf08a2e, 'right'); // orange dörrkarm
  side(g, W, 4.7, 5.74, 0.5, 2.42, 0x161a26, 'right');
  side(g, W, 5.2, 5.24, 0.5, 2.42, 0xf08a2e, 'right');
  const text = new THREE.MeshBasicMaterial({
    transparent: true,
    map: canvasTexture(512, 96, (c) => {
      c.font = '900 50px Impact, "Arial Black", sans-serif';
      c.textBaseline = 'middle';
      c.fillStyle = '#ffe98a';
      c.fillText('RING SÅ KOMMER JAG!', 10, 52);
    }),
  });
  for (const sx of [1, -1]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.64), text);
    p.position.set(sx * (W / 2 + 0.1), 1.05, 2.2);
    p.rotation.y = (sx * Math.PI) / 2;
    g.add(p);
  }
  face(g, 6.5, 1.7, 2.6, W - 0.25, glass, -0.52);
  face(g, 6.02, 2.5, 2.82, W - 0.6, signMat('ANROP'), -0.1);
  face(g, 0, 1.5, 2.5, W - 0.5, glass);
  face(g, 0, 0.75, 1.25, W - 0.9, toon(0xf3e9a6)); // ljus skylt bak
  face(g, 7.65, 0.5, 1.0, W - 0.9, toon(DARK));
  lights(g, 7.61, 0, W, 1.1, 1.5);
  const front = wheelPair(body, 4.3, W, 0.4, true);
  wheelPair(body, 0, W, 0.4);
  return { front };
}

function buildLimo(body) {
  const W = 2.0, off = 1.7;
  const PINK = 0xff4fa3;
  const g = new THREE.Group();
  g.position.z = -off;
  body.add(g);
  shell(g, [[0, 0.35], [0, 1.0, 0.2], [1.2, 1.55, 0.25], [7.0, 1.55, 0.3], [7.9, 1.02, 0.2], [9.6, 0.92, 0.25], [9.65, 0.35]], W, PINK);
  side(g, W, 1.5, 6.9, 1.02, 1.42, GLASS);
  side(g, W, 0.02, 9.6, 0.35, 0.5, 0x16111f);
  side(g, W, 0.3, 9.3, 0.82, 0.9, 0xf5d90a); // guldlist
  face(g, 7.42, 1.0, 1.5, W - 0.25, glass, -1.05);
  face(g, 0.58, 1.0, 1.5, W - 0.3, glass, 1.0);
  // Kattöron på taket och en antenn med stjärna
  for (const sx of [1, -1]) {
    const ear = ink(new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.45, 4), lacquer(PINK)), 0.03);
    ear.position.set(sx * 0.6, 1.75, 6.4);
    g.add(ear);
  }
  g.add(box(0.05, 0.9, 0.05, toon(0xc9c6d2), 0.7, 2.0, 2.0), ink(box(0.22, 0.22, 0.06, toon(0xf5d90a), 0.7, 2.5, 2.0), 0.02));
  lights(g, 9.62, 0, W, 0.75, 0.8);
  const front = wheelPair(body, 6.1, W, 0.36, true);
  wheelPair(body, 0, W, 0.36);
  return { front };
}

export const BUS_TYPES = [
  {
    id: 'minibuss',
    eye: [0.45, 1.8, 3.85], // förarens ögon: vänster, upp, framåt från bakaxeln
    interior: { len: 5.2, per: 1, doors: [4.2] }, color: 0xf1eee6, name: 'Minibuss', blurb: '7 meter · kvick och lättkörd', build: buildMinibuss,
    wheelbase: 4.4, rear: 1.5, frontEnd: 5.9, width: 2.05, maxSpeed: 29, accel: 10, maxSteer: 0.6, lean: 1,
  },
  {
    id: 'narbuss',
    eye: [0.5, 1.9, 3.9], // förarens ögon: vänster, upp, framåt från bakaxeln
    interior: { len: 5.6, per: 1, doors: [4.3] }, color: 0x1f9be0, name: 'Närbuss', blurb: '7,5 meter · coolast i stan', build: buildNarbuss,
    wheelbase: 4.3, rear: 1.7, frontEnd: 5.95, width: 2.2, maxSpeed: 27, accel: 9, maxSteer: 0.66, lean: 1.2,
  },
  {
    id: 'stadsbuss',
    eye: [0.6, 2.05, 7.9], // förarens ögon: vänster, upp, framåt från bakaxeln
    interior: { len: 10.6, per: 2, doors: [9.5, 5.2] }, color: 0x16a892, name: 'Stadsbuss', blurb: '12 meter · lagom svår', build: buildStadsbuss,
    wheelbase: 5.9, rear: 2.9, frontEnd: 9.1, width: 2.55, maxSpeed: 23, accel: 6.5, maxSteer: 0.72, lean: 1,
  },
  {
    id: 'dubbeldackare',
    eye: [0.6, 2.05, 8.2], // förarens ögon: vänster, upp, framåt från bakaxeln
    interior: { len: 10.8, per: 2, doors: [9.7] }, color: 0xd8362a, name: 'Dubbeldäckare', blurb: '12,5 meter · hög och vinglig', build: buildDubbeldackare,
    wheelbase: 6.5, rear: 3.1, frontEnd: 9.4, width: 2.55, maxSpeed: 21, accel: 5.5, maxSteer: 0.7, lean: 2.4,
  },
  {
    id: 'ledbuss',
    eye: [0.6, 2.05, 7.7], // förarens ögon: vänster, upp, framåt från bakaxeln
    interior: { len: 16.5, per: 2, doors: [15.4, 10.4, 4.4], joint: 7.4 }, color: 0xf2c21a, name: 'Ledbuss', blurb: '18 meter · svårast, särskilt att backa', build: buildLedbuss,
    wheelbase: 6.4, rear: 1.6, frontEnd: 8.9, width: 2.55, maxSpeed: 21.5, accel: 5.2, maxSteer: 0.72, lean: 1,
    hitch: 2.2, trailerAxle: 4.3, trailerLen: 7.3,
  },
  {
    id: 'limo', name: 'Limousin', blurb: 'Bonus! Skjutsa Cool Cats', build: buildLimo, bonus: true,
    eye: [0.42, 1.22, 5.2],
    interior: { len: 6.4, per: 1, doors: [4.9] }, color: 0xff4fa3,
    wheelbase: 6.1, rear: 1.7, frontEnd: 7.95, width: 2.0, maxSpeed: 34, accel: 12, maxSteer: 0.6, lean: 0.6,
  },
];

const fwd = (a) => [Math.sin(a), Math.cos(a)];

export class Bus {
  constructor(type) {
    this.type = type;
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.trailer = type.hitch ? new THREE.Group() : null;
    const built = type.build(this.body, this.trailer);
    this.frontWheels = built.front;
    // Blinkers i alla fyra hörn. Vänster är +x.
    this.blinkMats = { left: null, right: null };
    for (const [side, sx] of [['left', 1], ['right', -1]]) {
      const mat = (this.blinkMats[side] = new THREE.MeshStandardMaterial({ color: 0x8a4a00, emissive: 0xff9a00, emissiveIntensity: 0 }));
      const x = sx * (type.width / 2 + 0.03);
      this.body.add(box(0.14, 0.26, 0.5, mat, x, 1.05, type.frontEnd - 0.5));
      if (this.trailer) this.trailer.add(box(0.14, 0.26, 0.5, mat, x, 1.05, -type.trailerLen + 0.5));
      else this.body.add(box(0.14, 0.26, 0.5, mat, x, 1.05, -type.rear + 0.5));
    }
    this.blink = null; // 'left', 'right' eller null
    this.x = 0; this.z = 0; this.heading = 0; this.trailerHeading = 0;
    this.speed = 0; this.steer = 0; this.yawRate = 0; this.accel = 0;
    this.locked = false;
  }

  /** Tänd och släck blinkers i takt. Returnerar sant när lampan lyser. */
  flash(time) {
    const on = !!this.blink && Math.floor(time * 2.6) % 2 === 0;
    this.blinkMats.left.emissiveIntensity = on && this.blink === 'left' ? 3 : 0;
    this.blinkMats.right.emissiveIntensity = on && this.blink === 'right' ? 3 : 0;
    return on;
  }

  addTo(scene) {
    scene.add(this.group);
    if (this.trailer) scene.add(this.trailer);
  }

  removeFrom(scene) {
    scene.remove(this.group);
    if (this.trailer) scene.remove(this.trailer);
  }

  place(x, z, heading) {
    Object.assign(this, { x, z, heading, trailerHeading: heading, speed: 0, steer: 0, yawRate: 0, accel: 0 });
    this.sync();
  }

  hitchPoint() {
    const [fx, fz] = fwd(this.heading);
    return [this.x - fx * this.type.hitch, this.z - fz * this.type.hitch];
  }

  /** input: { steer, gas, brake } eller null när bussen står parkerad. */
  update(dt, input) {
    const t = this.type;
    const before = this.speed;
    // Med öppna dörrar står bussen still.
    const gas = this.locked ? 0 : input?.gas ?? 0;
    const brake = this.locked ? 1 : input?.brake ?? 0;
    if (this.locked && this.speed < 0.3) this.speed = Math.max(0, this.speed);

    if (gas > 0 && this.speed < t.maxSpeed) this.speed += gas * t.accel * (this.speed < 0 ? 2.5 : 1) * dt;
    if (brake > 0) {
      if (this.speed > 0.3) this.speed = Math.max(0, this.speed - brake * 14 * dt);
      else if (!this.locked && this.speed > -t.maxSpeed * 0.35) this.speed -= brake * t.accel * 0.8 * dt;
      else if (this.locked) this.speed = 0;
    }
    // Rullmotstånd och luftmotstånd
    this.speed -= this.speed * 0.06 * dt;
    if (!gas && !brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), 1.2 * dt);

    // Styrningen blir mindre vass i hög fart.
    const fast = Math.min(1, Math.abs(this.speed) / t.maxSpeed);
    const target = (input?.steer ?? 0) * t.maxSteer * (1 - 0.6 * fast);
    this.steer += (target - this.steer) * Math.min(1, dt * 6);

    let yaw = (-this.speed / t.wheelbase) * Math.tan(this.steer);
    const grip = 9 / Math.max(1, Math.abs(this.speed)); // däcken orkar bara en viss sidokraft
    yaw = Math.max(-grip, Math.min(grip, yaw));
    this.yawRate = yaw;

    const oldHitch = this.trailer && this.hitchPoint();
    this.heading += yaw * dt;
    const [fx, fz] = fwd(this.heading);
    this.x += fx * this.speed * dt;
    this.z += fz * this.speed * dt;
    this.accel = (this.speed - before) / dt;
    if (this.trailer) this.followTrailer(oldHitch);
    this.sync();
  }

  /** Bakvagnen dras efter leden, som en släpvagn. */
  followTrailer(oldHitch) {
    const L = this.type.trailerAxle;
    const [tx, tz] = fwd(this.trailerHeading);
    const ax = oldHitch[0] - tx * L, az = oldHitch[1] - tz * L;
    const [hx, hz] = this.hitchPoint();
    this.trailerHeading = Math.atan2(hx - ax, hz - az);
    // Leden kan inte vika sig hur långt som helst.
    let bend = Math.atan2(Math.sin(this.trailerHeading - this.heading), Math.cos(this.trailerHeading - this.heading));
    const max = 0.95;
    if (Math.abs(bend) > max) {
      bend = Math.sign(bend) * max;
      this.trailerHeading = this.heading + bend;
      this.speed *= 0.9; // det tar stopp när bussen fällkniven sig
    }
  }

  /** Flytta bussen i sidled (vid krockar). */
  nudge(dx, dz) {
    const oldHitch = this.trailer && this.hitchPoint();
    this.x += dx;
    this.z += dz;
    if (this.trailer) this.followTrailer(oldHitch);
  }

  sync() {
    this.group.position.set(this.x, 0, this.z);
    this.group.rotation.y = this.heading;
    for (const w of this.frontWheels) w.rotation.y = -this.steer;
    const lat = this.speed * this.yawRate;
    const lean = Math.max(-0.16, Math.min(0.16, lat * 0.006 * this.type.lean));
    this.body.rotation.z += (lean - this.body.rotation.z) * 0.15;
    const pitch = Math.max(-0.03, Math.min(0.03, -this.accel * 0.004));
    this.body.rotation.x += (pitch - this.body.rotation.x) * 0.15;
    if (this.trailer) {
      const [hx, hz] = this.hitchPoint();
      this.trailer.position.set(hx, 0, hz);
      this.trailer.rotation.y = this.trailerHeading;
    }
  }

  /** Cirklar längs bussen, för krockar. */
  circles() {
    const t = this.type, r = t.width / 2 + 0.05, out = [];
    const [fx, fz] = fwd(this.heading);
    for (let d = -t.rear + r; d <= t.frontEnd - r + 0.01; d += 1.3) out.push({ x: this.x + fx * d, z: this.z + fz * d, r });
    out.push({ x: this.x + fx * (t.frontEnd - r), z: this.z + fz * (t.frontEnd - r), r });
    if (this.trailer) {
      const [hx, hz] = this.hitchPoint();
      const [tx, tz] = fwd(this.trailerHeading);
      for (let d = 0; d <= t.trailerLen - r + 0.01; d += 1.3) out.push({ x: hx - tx * d, z: hz - tz * d, r });
    }
    return out;
  }
}
