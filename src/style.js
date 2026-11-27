// Stil: verkliga material (blank lack, speglande glas) med tunna tuschkonturer.
import * as THREE from 'three';

export const INK = 0x16111f;

const cache = new Map();
/** Matt standardmaterial. Delas mellan alla föremål med samma färg. */
export function toon(color) {
  if (!cache.has(color)) cache.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0 }));
  return cache.get(color);
}

const paintCache = new Map();
/** Blank billack som speglar omgivningen. */
export function lacquer(color) {
  if (!paintCache.has(color)) {
    paintCache.set(color, new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12 }));
  }
  return paintCache.get(color);
}

/** Tonat glas: speglar himlen upptill, mörknar nedåt och har blänk på snedden. */
export const glass = new THREE.MeshPhysicalMaterial({
  color: 0xffffff, roughness: 0.05, metalness: 0.55, envMapIntensity: 1.5, clearcoat: 1, clearcoatRoughness: 0.02,
});

/** Omgivningen som speglas i lack och glas: himmel, sol, stad och mark. */
export function makeEnvironment(renderer) {
  const tex = canvasTexture(1024, 512, (c, w, h) => {
    const sky = c.createLinearGradient(0, 0, 0, h / 2);
    sky.addColorStop(0, '#9fc4e8');
    sky.addColorStop(0.55, '#f6e3a8');
    sky.addColorStop(1, '#f2a03a');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h / 2);
    c.fillStyle = '#3d3850';
    c.fillRect(0, h / 2, w, h / 2);
    const sun = c.createRadialGradient(w * 0.62, h * 0.2, 0, w * 0.62, h * 0.2, 90);
    sun.addColorStop(0, '#ffffff');
    sun.addColorStop(0.25, '#fff6d0');
    sun.addColorStop(1, 'rgba(255,240,190,0)');
    c.fillStyle = sun;
    c.fillRect(0, 0, w, h / 2);
    c.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [x, y, r] of [[120, 120, 60], [190, 135, 45], [520, 90, 70], [860, 150, 55], [930, 140, 40]]) {
      c.beginPath(); c.ellipse(x, y, r * 1.8, r * 0.45, 0, 0, 7); c.fill();
    }
    c.fillStyle = '#3a2552';
    for (let x = 0; x < w; x += 26) { const bh = 14 + ((x * 53) % 46); c.fillRect(x, h / 2 - bh, 20, bh); }
  });
  tex.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();
  return env;
}

const inkMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/** Lägg en svart kontur runt ett föremål (ett något större skal med insidan utåt). */
export function ink(mesh, t = 0.05) {
  const g = mesh.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3());
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  const shell = new THREE.Mesh(g, inkMat);
  shell.scale.set((size.x + 2 * t) / size.x, (size.y + 2 * t) / size.y, (size.z + 2 * t) / size.z);
  shell.position.set(c.x * (1 - shell.scale.x), c.y * (1 - shell.scale.y), c.z * (1 - shell.scale.z));
  mesh.add(shell);
  return mesh;
}

glass.map = canvasTexture(256, 256, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#a9d2ee');
  g.addColorStop(0.3, '#4f7896');
  g.addColorStop(0.62, '#1c2b3a');
  g.addColorStop(1, '#0b1119');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(255,255,255,0.22)';
  for (const x of [30, 150]) {
    c.beginPath();
    c.moveTo(x, h); c.lineTo(x + 70, 0); c.lineTo(x + 110, 0); c.lineTo(x + 40, h);
    c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,0.12)';
  c.beginPath();
  c.moveTo(95, h); c.lineTo(165, 0); c.lineTo(178, 0); c.lineTo(108, h);
  c.fill();
});

export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

/** Canvas-textur för skyltar och dekaler. */
export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
