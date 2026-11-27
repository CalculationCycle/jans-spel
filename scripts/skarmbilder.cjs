const { chromium } = require('playwright');
(async () => {
  const S = process.argv[2];
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async () => {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const p = await ctx.newPage();
    p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
    await p.route('**/moln.json', r => r.fulfill({ body: '{}' }));
    await p.goto('http://localhost:4173/#debug'); await p.waitForTimeout(2500);
    return p;
  };
  const key = async (p, k, wait = 700) => { await p.keyboard.press(k, { delay: 120 }); await p.waitForTimeout(wait); };
  const g = (p, fn) => p.evaluate(fn);
  const until = async (p, fn, ms) => { const t = Date.now(); let s; do { s = await p.evaluate(fn); if (s) return s; await p.waitForTimeout(500); } while (Date.now() - t < ms); return s; };

  // --- En spelare ---
  let p = await open();
  await key(p, 'KeyD'); await key(p, 'Space', 2000); await key(p, 'Space', 800);
  console.log('solo:', await g(p, () => [window.__game.mode, window.__game.phase]));
  await g(p, () => { const G = window.__game, s = G.city.stops[0]; G.bus.place(s.x - 3, s.z, s.side[1] < 0 ? Math.PI / 2 : -Math.PI / 2); });
  console.log('solo ombord:', await until(p, () => { const r = window.__game.ride; return r.onboard > 0 && !r.doorsOpen ? r.onboard : 0; }, 90000));
  await p.screenshot({ path: S + '/x1.png' });
  console.log('solo lista:', await p.$eval('#pax1', e => e.innerText.replace(/\n/g, ' | ')), 'errs', p.errs);
  await p.context().close();

  // --- Chaufför + bussvärd (som förut) ---
  p = await open();
  await key(p, 'KeyD'); await key(p, 'ArrowLeft');
  console.log('team:', await g(p, () => window.__game.mode), await p.$eval('#map svg', e => e.textContent.includes('CHAUFFÖR + BUSSVÄRD')));
  await key(p, 'Space', 2000); await key(p, 'Space', 800);
  await g(p, () => { const G = window.__game, s = G.city.stops[0]; G.bus.place(s.x - 3, s.z, s.side[1] < 0 ? Math.PI / 2 : -Math.PI / 2); });
  console.log('team dörrar:', await until(p, () => { const r = window.__game.ride; return r.doorsOpen && r.onboard > 0 && r.clearFor > 0.2 ? r.onboard : 0; }, 90000));
  await key(p, 'KeyL', 1500);
  console.log('team klartecken:', await g(p, () => !window.__game.ride.doorsOpen), 'delad skärm:', await g(p, () => document.body.className), 'errs', p.errs);
  await p.context().close();

  // --- Två chaufförer ---
  p = await open();
  await key(p, 'KeyD'); await key(p, 'ArrowLeft');
  await key(p, 'KeyR');   // X: byt läge team -> duo
  console.log('duo:', await g(p, () => window.__game.mode), await p.$eval('#map svg', e => e.textContent.includes('TVÅ CHAUFFÖRER')));
  await key(p, 'Space', 2500);
  await key(p, 'ArrowRight'); await key(p, 'ArrowRight');
  await p.screenshot({ path: S + '/x2.png' });
  console.log('val:', await g(p, () => [window.__game.A.bus.type.id, window.__game.B.bus.type.id, window.__game.phase]));
  await key(p, 'Space'); console.log('en redo:', await g(p, () => window.__game.phase));
  await key(p, 'Enter', 1200); console.log('båda redo:', await g(p, () => window.__game.phase));
  await p.keyboard.down('KeyW'); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(6000);
  await p.keyboard.up('KeyW'); await p.keyboard.up('ArrowUp');
  console.log('fart:', await g(p, () => [window.__game.A.bus.speed.toFixed(1), window.__game.B.bus.speed.toFixed(1)]));
  await g(p, () => { const G = window.__game, s = G.city.stops, at = (bus, st) => { bus.place(st.x - 3, st.z, st.side[1] < 0 ? Math.PI / 2 : -Math.PI / 2); }; at(G.A.bus, s[0]); at(G.B.bus, s[1]); });
  console.log('duo ombord:', await until(p, () => { const G = window.__game; return G.A.ride.onboard > 0 && G.B.ride.onboard > 0 && !G.A.ride.doorsOpen && !G.B.ride.doorsOpen ? [G.A.ride.onboard, G.B.ride.onboard] : 0; }, 120000));
  await p.keyboard.press('KeyZ', { delay: 100 }); await p.keyboard.down('KeyB'); await p.waitForTimeout(5000);
  await p.screenshot({ path: S + '/x3.png' });
  await p.keyboard.up('KeyB');
  console.log('listor:', await p.$eval('#pax1', e => e.innerText.replace(/\n/g, ' | ')), '///', await p.$eval('#pax2', e => e.innerText.replace(/\n/g, ' | ')));
  await g(p, () => { window.__game.A.ride.happy = 3; window.__game.B.ride.happy = 3; });
  console.log('klar:', await until(p, () => window.__game.result, 8000), await p.$eval('#result', e => e.innerText.replace(/\n/g, ' | ')));
  console.log('errs', p.errs);
  await b.close();
})();
