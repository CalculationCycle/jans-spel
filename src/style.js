// Serietidningsstil: platta färger i tre toner och tjocka tuschkonturer.
import * as THREE from 'three';

export const INK = 0x16111f;

const gradient = new THREE.DataTexture(new Uint8Array([70, 70, 70, 255, 165, 165, 165, 255, 255, 255, 255, 255]), 3, 1);
gradient.minFilter = gradient.magFilter = THREE.NearestFilter;
gradient.needsUpdate = true;

const cache = new Map();
/** Celskuggat material. Delas mellan alla föremål med samma färg. */
export function toon(color) {
  if (!cache.has(color)) cache.set(color, new THREE.MeshToonMaterial({ color, gradientMap: gradient }));
  return cache.get(color);
}

const inkMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });

/** Lägg en svart kontur runt ett föremål (ett något större skal med insidan utåt). */
export function ink(mesh, t = 0.09) {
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
