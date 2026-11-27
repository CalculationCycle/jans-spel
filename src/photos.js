// Foton tagna i spelet sparas i webbläsarens IndexedDB.
// Historiksidan (public/historik/index.html) läser samma databas.
import { VERSION } from './version.js';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('jans-spel', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('foton', { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePhoto(blob, by) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('foton', 'readwrite');
    tx.objectStore('foton').add({ version: VERSION, time: Date.now(), by, blob });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

/** Ta en bild av canvasen. Måste anropas direkt efter att scenen ritats. */
export function capture(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
}
