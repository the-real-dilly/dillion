// node browser.cjs <script-name> ; shots to ./shots
const { chromium } = require('/opt/node-tools/node_modules/playwright');
const OUT = __dirname + '/shots/';
const which = process.argv[2] || 'smoke';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  await page.route('**/version.json*', (r) => r.fulfill({ status: 404, body: '' }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.addInitScript(() => { window.DMS_HOLD_RAF = true; window.DMS_PRESERVE = true; });
  await page.goto('http://127.0.0.1:8801/dilly-motorsport.html');
  await page.waitForFunction(() => window.DMS, null, { timeout: 60000 });
  const t0 = Date.now();
  const shot = async (name) => { await page.screenshot({ path: OUT + name + '.png' }); console.log('shot', name, ((Date.now() - t0) / 1000).toFixed(1) + 's'); };
  const run = async (fn, arg) => page.evaluate(fn, arg);
  console.log('modules', JSON.stringify(await run(() => window.DMS.modules)));
  if (which === 'smoke') {
    await shot('menu_series');
    await run(() => window.DMS.menu('track')); await shot('menu_track');
    await run(() => window.DMS.menu('settings')); await shot('menu_settings');
    console.log(JSON.stringify(await run(() => window.DMS.start({ series: 'formula', track: 'dillvalley', field: 12, laps: 3 }))));
    await run(() => window.DMS.advance(1)); await shot('f_dill_grid');
    await run(() => window.DMS.advance(9.5)); await shot('f_dill_start');
  } else if (which === 'tracks') {
    const combos = [['formula', 'dillvalley'], ['formula', 'harbor'], ['stock', 'brinewater'], ['stock', 'gherkin'], ['formula', 'brinewater'], ['stock', 'harbor']];
    for (const [series, track] of combos) {
      await run((a) => window.DMS.start({ series: a[0], track: a[1], field: a[0] === 'stock' ? 24 : 16, laps: 3, playerAI: true }), [series, track]);
      await run(() => window.DMS.advance(25));
      for (const cam of ['chase', 'tv', 'cockpit', 'hood']) { await run((c) => { window.DMS.camera(c); window.DMS.frame(0.016); window.DMS.frame(0.016); }, cam); await shot(`${series}_${track}_${cam}`); }
    }
  } else if (which === 'showcase') {
    // standing start with lights
    await run(() => window.DMS.start({ series: 'formula', track: 'dillvalley', field: 20, laps: 3 }));
    await run(() => { window.DMS.camera('tv'); window.DMS.advance(6.2); }); await shot('start_lights_tv');
    await run(() => { window.DMS.camera('chase'); window.DMS.advance(0.1); }); await shot('start_lights_chase');
    // oval pack (stock, superspeedway)
    await run(() => window.DMS.start({ series: 'stock', track: 'brinewater', field: 30, laps: 5, playerAI: true }));
    await run(() => { window.DMS.camera('chase'); window.DMS.advance(60); }); await shot('oval_pack_chase');
    await run(() => { window.DMS.camera('tv'); window.DMS.frame(0.016); }); await shot('oval_pack_tv');
    // pace car / formation
    await run(() => window.DMS.start({ series: 'stock', track: 'gherkin', field: 24, laps: 10, playerAI: true }));
    await run(() => { window.DMS.camera('chase'); window.DMS.advance(4); }); await shot('formation_pacecar');
    // pit stop: player (AI-driven) pits
    await run(() => window.DMS.start({ series: 'formula', track: 'harbor', field: 6, laps: 5, playerAI: true }));
    await run(() => window.DMS.advance(50));
    await run(() => window.DMS.pit(true));
    let st = null;
    for (let k = 0; k < 120; k++) { st = await run(() => { window.DMS.advance(1); return window.DMS.player().pitState; }); if (st === 'service') break; }
    await run(() => { window.DMS.camera('tv'); window.DMS.advance(0.5); }); await shot('pitstop_tv');
    await run(() => { window.DMS.camera('chase'); window.DMS.frame(0.016); }); await shot('pitstop_chase');
    console.log('pit state', st, JSON.stringify(await run(() => window.DMS.state().pit)));
  } else if (which === 'drive') {
    // scripted player inputs: simple line follower implemented in page with DMS.race internals
    await run(() => window.DMS.start({ series: 'formula', track: 'dillvalley', session: 'quali' }));
    const res = await run(() => {
      const R = window.DMS.race, p = R.player, T = R.T;
      let maxV = 0, k = 0;
      const at = (s) => { const i = (((s % T.L) + T.L) % T.L) / T.ds | 0; return i % T.n; };
      for (k = 0; k < 120 * 150 && !R.finished; k++) {
        // scripted driver: pure pursuit on the centre line + curvature speed target
        const Ld = 8 + p.speed * 0.45, i = at(p.s + Ld);
        const dx = T.x[i] - p.x, dz = T.z[i] - p.z;
        const ly = dx * -Math.cos(p.yaw) + dz * Math.sin(p.yaw);
        const steer = Math.max(-1, Math.min(1, Math.atan(2 * 3.6 * ly / (dx * dx + dz * dz)) / 0.3));
        let kmax = 0; for (let d = 0; d < 40 + p.speed * 2.2; d += 4) kmax = Math.max(kmax, Math.abs(T.kappa[at(p.s + d)]) * (1 - d / (60 + p.speed * 3)));
        const vt = Math.min(90, Math.sqrt(16 / Math.max(1e-4, kmax)));
        window.DMS.setInput({ steer, throttle: p.speed < vt ? 1 : 0.1, brake: p.speed > vt + 2 ? 0.8 : 0 });
        window.DMS.step(1);
        maxV = Math.max(maxV, p.speed);
      }
      window.DMS.frame(0.016);
      return { time: k / 120, finished: R.finished, lap: p.rd.qualiLap || p.rd.lastLap, maxKph: maxV * 3.6, dmg: p.damage, res: R.results && R.results.playerPos };
    });
    console.log('drive', JSON.stringify(res));
    await shot('drive_end');
  }
  console.log('errors', errors.length, JSON.stringify(errors.slice(0, 12)));
  await browser.close();
})();
