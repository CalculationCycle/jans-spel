// Foton tagna i spelet sparas i webbläsarens IndexedDB och, om molnet är
// inställt, även i Supabase. Historiksidan läser båda.
import { VERSION } from './version.js';
import { uploadPhoto } from './moln.js';

const MAX_WIDTH = 1280;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('jans-spel', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('foton', { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function put(db, record) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('foton', 'readwrite');
    const req = tx.objectStore('foton').put(record);
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
  });
}

/** Sparar fotot. Returnerar 'moln' eller 'lokalt' beroende på var det hamnade. */
export async function savePhoto(blob, by) {
  const db = await openDb();
  const record = { version: VERSION, time: Date.now(), by, blob, moln: false };
  record.id = await put(db, record);
  let where = 'lokalt';
  try {
    if (await uploadPhoto(blob, by, VERSION)) {
      record.moln = true;
      await put(db, record);
      where = 'moln';
    }
  } catch { /* inget nät: fotot ligger kvar lokalt och kan laddas upp senare */ }
  db.close();
  return where;
}

/** Ta en bild av canvasen. Måste anropas direkt efter att scenen ritats. */
export function capture(canvas) {
  const scale = Math.min(1, MAX_WIDTH / canvas.width);
  const copy = document.createElement('canvas');
  copy.width = Math.round(canvas.width * scale);
  copy.height = Math.round(canvas.height * scale);
  copy.getContext('2d').drawImage(canvas, 0, 0, copy.width, copy.height);
  return new Promise((resolve) => copy.toBlob(resolve, 'image/jpeg', 0.85));
}
