const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.route('**/moln.json', r => r.fulfill({ body: '{}' }));
  await p.goto('http://localhost:4173/'); await p.waitForTimeout(3000);
  await p.screenshot({ path: S + '/b1.png' });
  await p.keyboard.press('KeyD'); await p.waitForTimeout(300);   // gå med
  await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(300);
  for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowRight', { delay: 60 }); await p.waitForTimeout(150); } // sp2: 1 -> 4 (ledbuss)
  await p.keyboard.press('KeyD', { delay: 60 }); await p.keyboard.press('KeyD', { delay: 60 });   // sp1: 0 -> 2
  await p.waitForTimeout(2500);
  await p.screenshot({ path: S + '/b2.png' });
  await p.keyboard.down('KeyW'); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(2500);
  await p.keyboard.down('KeyA'); await p.keyboard.down('ArrowRight'); await p.waitForTimeout(2200);
  await p.screenshot({ path: S + '/b3.png' });
  await p.keyboard.up('KeyA'); await p.keyboard.up('ArrowRight'); await p.waitForTimeout(2500);
  await p.screenshot({ path: S + '/b4.png' });
  console.log('errs', errs);
  await b.close();
})();
