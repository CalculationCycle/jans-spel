const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.route('**/moln.json', r => r.fulfill({ body: '{}' }));
  await p.addInitScript(() => {
    window.__mk = (i) => ({ index: i, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    window.__pads = [null, null, null, null];
    navigator.getGamepads = () => window.__pads;
  });
  const press = (i, btn, on = true) => p.evaluate(([i, btn, on]) => { window.__pads[i] ??= window.__mk(i); window.__pads[i].buttons[btn] = { pressed: on, value: on ? 1 : 0 }; }, [i, btn, on]);
  const who = () => p.$eval('#driverBox', e => e.innerText.split('\n')[0]);
  await p.goto('http://localhost:4173/#debug'); await p.waitForTimeout(2500);
  await press(0, 0); await p.waitForTimeout(600); await press(0, 0, false); await p.waitForTimeout(600);
  await press(0, 0); await p.waitForTimeout(600); await press(0, 0, false);
  await press(0, 7); await p.waitForTimeout(9000);
  await p.screenshot({ path: S + '/f1.png' });   // ensam, förarvy, på väg ut ur garaget
  await press(1, 0); await p.waitForTimeout(600); await press(1, 0, false);
  await p.evaluate(() => { window.__pads[0].axes = [0.8, 0, 0, 0]; }); await p.waitForTimeout(6000);
  await p.screenshot({ path: S + '/f2.png' });   // två spelare, svänger
  await press(0, 7, false); await p.evaluate(() => { window.__pads[0].axes = [0, 0, 0, 0]; window.__game.bus.speed = 0; });
  await press(0, 5); await p.waitForTimeout(2500); await press(0, 5, false);
  console.log('efter RB:', await who());
  await press(1, 9); await p.waitForTimeout(4000); await press(1, 9, false);
  console.log('efter Start:', await who());
  await press(1, 7); await p.waitForTimeout(4000);
  console.log('ny chaufför kör:', await p.evaluate(() => +window.__game.bus.speed.toFixed(2)));
  await p.evaluate(() => { const g = window.__game; g.bus.place(-30, 43.5, Math.PI / 2); });
  await press(1, 7, false); await p.waitForTimeout(5000);
  await p.screenshot({ path: S + '/f3.png' });   // vid hållplats A
  console.log('errs', errs);
  await b.close();
})();
