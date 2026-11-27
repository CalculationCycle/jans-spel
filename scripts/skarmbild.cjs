// Tar en skärmbild av det byggda spelet till historiken.
// Användning: npx vite preview --port 4173 &  sedan  node scripts/skarmbild.cjs public/historik/v3.png
const { chromium } = require('playwright');
(async () => {
  const out = process.argv[2];
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.argv[3] || 'http://localhost:4173/');
  await p.waitForTimeout(1500);
  await p.keyboard.down('KeyD');
  await p.keyboard.down('ArrowLeft');
  await p.waitForTimeout(700);
  await p.keyboard.up('KeyD');
  await p.keyboard.up('ArrowLeft');
  await p.waitForTimeout(300);
  await p.screenshot({ path: out });
  if (errs.length) { console.error(errs); process.exit(1); }
  await b.close();
})();
