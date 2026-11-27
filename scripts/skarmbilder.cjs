const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/moln.json', r => r.fulfill({ body: '{}' }));
  await p.goto('http://localhost:4173/#debug'); await p.waitForTimeout(3000);
  await p.screenshot({ path: S + '/d0.png' });
  await p.keyboard.press('KeyD', { delay: 120 }); await p.waitForTimeout(800);
  await p.keyboard.press('ArrowLeft', { delay: 120 }); await p.waitForTimeout(2500);
  await p.screenshot({ path: S + '/d1.png' });
  await p.keyboard.press('Space', { delay: 120 }); await p.waitForTimeout(500);
  const st = () => p.evaluate(() => { const r = window.__game.ride; return { open: r.doorsOpen, n: r.onboard, q: r.boardQueue.length, score: r.score, clear: r.clearFor, states: r.passengers.map(x => x.state + (x.ticket ? '' : '?') + '>' + x.dest.name) }; });
  const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const s = await st(); if (fn(s)) return s; await p.waitForTimeout(500); } return st(); };
  await p.evaluate(() => window.__game.bus.place(-5, 43.5, Math.PI / 2));
  console.log('boarded', await until(s => s.open && s.n > 0 && s.q === 0 && s.clear > 0.2, 60000));
  await p.screenshot({ path: S + '/d2.png' });
  await p.keyboard.press('KeyL', { delay: 150 });
  console.log('rang', await until(s => !s.open, 8000));
  // Biljettkontroll på alla
  for (let i = 0; i < 4; i++) {
    await p.evaluate((i) => { const r = window.__game.ride; const q = r.passengers[i]; if (q) { r.host.u = Math.min(q.u, r.len - 1.5); r.host.v = 0; } }, i);
    await p.waitForTimeout(300);
    await p.keyboard.press('Enter', { delay: 150 }); await p.waitForTimeout(300);
  }
  const s1 = await until(s => s.states.every(x => x.startsWith('seated')), 60000);
  console.log('checked', s1);
  await p.screenshot({ path: S + '/d3.png' });
  const before = s1.n;
  await p.evaluate(() => { const g = window.__game; const d = g.ride.passengers[0].dest; g.bus.place(d.x, d.z + 5, Math.PI); });
  console.log('alighted', await until(s => s.n < before && !s.states.some(x => x.startsWith('leave')), 90000));
  await p.screenshot({ path: S + '/d4.png' });
  console.log('errs', errs);
  await b.close();
})();
