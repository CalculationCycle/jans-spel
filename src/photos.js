// Foton tagna i spelet skickas direkt till molnet. Inget sparas på datorn.
import { VERSION } from './version.js';
import { uploadPhoto } from './moln.js';

const MAX_WIDTH = 1280;

/** Sparar fotot i molnet. Returnerar 'moln', 'ingen-kod' eller 'fel'. */
export function savePhoto(blob, by) {
  return uploadPhoto(blob, by, Math.floor(VERSION));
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
