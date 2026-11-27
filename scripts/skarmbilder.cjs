const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.route('**/moln.json', r => r.fulfill({ body: '{}' }));
  await p.addInitScript(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('jans-spel-bana', '10'); localStorage.setItem('jans-spel-stjarnor', JSON.stringify({ 9: 2 })); } });
  await p.goto('http://localhost:4173/#debug'); await p.waitForTimeout(3000);
  await p.keyboard.press('KeyD', { delay: 120 }); await p.waitForTimeout(800);
  await p.keyboard.press('ArrowLeft', { delay: 120 }); await p.waitForTimeout(600);
  await p.keyboard.press('KeyA', { delay: 120 }); await p.waitForTimeout(800);   // 10 -> 9.5
  await p.screenshot({ path: S + '/l1.png' });
  await p.keyboard.press('Space', { delay: 120 }); await p.waitForTimeout(3500);
  await p.screenshot({ path: S + '/l2.png' });
  console.log('garage', await p.$eval('#driverBox', e => e.innerText.replace(/\n/g, ' | ')));
  await p.keyboard.press('Space', { delay: 120 }); await p.waitForTimeout(600);
  const st = () => p.evaluate(() => { const g = window.__game, r = g.ride; return { type: g.bus.type.id, open: r.doorsOpen, n: r.onboard, clear: r.clearFor, kinds: r.passengers.map(q => q.kind.id + (q.ticket ? '' : '?')), res: g.result }; });
  const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await st(); if (fn(s)) return s; await p.waitForTimeout(500); } return st(); };
  await p.evaluate(() => { const g = window.__game, s = g.city.stops[0]; g.bus.place(s.x - 3, s.z, s.side[1] < 0 ? Math.PI / 2 : -Math.PI / 2); });
  console.log('påstigning', await until(s => s.open && s.n > 0 && s.clear > 0.2, 70000));
  await p.waitForTimeout(1500); await p.screenshot({ path: S + '/l3.png' });
  await p.evaluate(() => { window.__game.ride.happy = 99; });
  console.log('klar', (await until(s => s.res, 8000)).res);
  await p.keyboard.press('Space', { delay: 150 }); await p.waitForTimeout(1500);
  console.log('efter bonus: karta', await p.$eval('#map', e => !e.hidden), await p.$eval('#map svg g:last-child text', e => e.textContent.trim().slice(0, 30)), await p.evaluate(() => localStorage.getItem('jans-spel-stjarnor')));
  console.log('errs', errs);
  await b.close();
})();
