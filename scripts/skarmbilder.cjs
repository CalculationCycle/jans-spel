const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.route('**/moln.json', r => r.fulfill({ body: '{}' }));
  await p.goto('http://localhost:4173/#debug'); await p.waitForTimeout(3500);
  await p.keyboard.press('KeyD', { delay: 120 }); await p.waitForTimeout(800);
  await p.keyboard.press('ArrowLeft', { delay: 120 }); await p.waitForTimeout(1200);
  await p.keyboard.press('Space', { delay: 120 }); await p.waitForTimeout(500);
  const st = () => p.evaluate(() => { const g = window.__game, r = g.ride; return { open: r.doorsOpen, n: r.onboard, happy: r.happy, clear: r.clearFor, res: g.result, level: g.city.params.level, stops: g.city.stops.map(s => s.name + s.waiting.length) }; });
  const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await st(); if (fn(s)) return s; await p.waitForTimeout(500); } return st(); };
  // Stanna vid första hållplatsen
  await p.evaluate(() => { const g = window.__game, s = g.city.stops[0]; g.bus.place(s.x - 4, s.z, Math.PI / 2); });
  console.log('påstigning', await until(s => s.open && s.n > 0 && s.clear > 0.2, 60000));
  await p.keyboard.press('KeyZ', { delay: 150 });
  await p.waitForTimeout(1500); await p.screenshot({ path: S + '/i1.png' });
  await p.keyboard.press('KeyL', { delay: 150 });
  console.log('avgång', await until(s => !s.open, 8000));
  // Låtsas att målet är nått
  await p.evaluate(() => { window.__game.ride.happy = 4; });
  console.log('klar', await until(s => s.res, 8000));
  await p.waitForTimeout(800); await p.screenshot({ path: S + '/i2.png' });
  await p.keyboard.press('Space', { delay: 150 }); await p.waitForTimeout(3000);
  console.log('nästa', await st(), await p.$eval('#driverBox', e => e.innerText.replace(/\n/g, ' | ')));
  await p.screenshot({ path: S + '/i3.png' });
  console.log('sparat', await p.evaluate(() => [localStorage.getItem('jans-spel-bana'), localStorage.getItem('jans-spel-stjarnor')]));
  console.log('errs', errs);
  await b.close();
})();
