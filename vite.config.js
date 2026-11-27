import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Relativa sökvägar så att spelet fungerar under /jans-spel/ på GitHub Pages.
// version.json skrivs vid bygget så att spelet kan upptäcka att en ny version finns.
export default defineConfig({
  base: './',
  plugins: [
    {
      name: 'version-json',
      generateBundle() {
        const version = Number(readFileSync('src/version.js', 'utf8').match(/VERSION = (\d+)/)[1]);
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) });
      },
    },
  ],
});
