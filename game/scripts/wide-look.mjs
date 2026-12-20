// MOCKUP: plays the wide phone layout by taps at several phone sizes, takes screenshots, and checks that text is sharp, big enough and on screen.
// 734 wide is an iPhone 14 Pro between its notch margins: 330 high in Safari, 372 from the Home Screen icon.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
const out = process.argv[2], only = process.argv[3]; // only: a width such as 734, or 'other' for the tablet and desktop pictures
const server = await createServer({ cacheDir: 'node_modules/.vite-playtest/wide' + (only ?? ''), optimizeDeps: { include: ['phaser'] }, server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] });
const errors = [], problems = [];
const open = async (width, height, touch = true, dpr = 2) => {
  const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: dpr })).newPage();
  page.on('pageerror', (e) => errors.push(e.stack));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.game?.scene?.isActive?.('play') && window.game.scene.isActive('hud'));
  await page.waitForTimeout(500);
  return page;
};
try {
  await (await open(844, 340)).close(); // warms the server up
  await Promise.all([[734, 330, 3], [734, 372, 3], [844, 340, 2], [750, 369, 2], [667, 330, 2], [667, 375, 2]].filter(([w]) => !only || String(w) === only).map(async ([w, h, dpr]) => {
    const page = await open(w, h, true, dpr);
    const shot = async (n) => {
      await page.waitForTimeout(150);
      const bad = await page.evaluate(([n, min]) => {
        const g = window.game, css = g.canvas.getBoundingClientRect().height / g.scale.height, found = [];
        for (const id of ['hud', 'play']) {
          const s = g.scene.getScene(id), cam = s.cameras.main, v = cam.worldView;
          for (const t of s.children.list) {
            if (t.type !== 'Text' || !t.visible || !t.text) continue;
            const points = parseFloat(t.style.fontSize) / (t.style.fontFamily.includes('Jersey') ? 1.2 : 1) * cam.zoom * css;
            if (points < min) found.push(`${n}: "${t.text}" is ${points.toFixed(1)} points`);
            const b = t.getBounds();
            if (id === 'hud' && (b.left < v.left || b.right > v.right || b.top < v.top || b.bottom > v.bottom)) found.push(`${n}: "${t.text}" runs off screen`);
          }
        }
        return found;
      }, [n, dpr === 3 && n !== 'credits' ? 12.5 : 0]);
      problems.push(...bad.map((b) => `${w}x${h} ${b}`));
      await page.screenshot({ path: `${out}/wide-${w}x${h}-${n}.png` });
    };
    const sharp = await page.evaluate(() => window.game.canvas.height);
    assert.ok(Math.abs(sharp - Math.min(1440, Math.max(720, h * dpr))) <= 2, `canvas is ${sharp} high`);
    const st = () => page.evaluate(() => { const p = window.game.scene.getScene('play'); return { phase: p.run.phase, floors: p.run.floors.map((f) => f.tier), target: p.run.elevator.target, gold: p.run.gold, sel: p.selectedLevel, top: p.screens.top, wave: p.run.wave }; });
    const tap = async (cam, x, y) => {
      const [px, py] = await page.evaluate(([c, x, y]) => {
        const g = window.game, k = g.scene.getScene(c).cameras.main, b = g.canvas.getBoundingClientRect(), s = b.width / g.scale.width;
        const cx = (x - k.scrollX - k.width / 2) * k.zoom + k.width / 2, cy = (y - k.scrollY - k.height / 2) * k.zoom + k.height / 2;
        return [b.x + cx * s, b.y + cy * s];
      }, [cam, x, y]);
      await page.touchscreen.tap(px, py); await page.waitForTimeout(400);
    };
    const press = async (label) => {
      const t = await page.evaluate((l) => { const t = window.game.scene.getScene('hud').children.list.filter((o) => o.type === 'Text' && o.visible && o.text.startsWith(l)).map((o) => { const b = o.getBounds(); return [b.centerX, b.centerY]; }); return t[0]; }, label);
      assert.ok(t, `no ${label}`); await tap('hud', ...t);
    };
    const floor = (i) => tap('play', 640, 604 - 66 * (i + 0.5));
    await shot('title'); await press('Play'); await shot('modes'); await press('Classic'); await shot('empty');
    await press('Pizzeria'); await shot('tip-second'); await press('Laundromat'); assert.equal((await st()).floors.length, 2);
    await shot('built'); await press('Start wave'); assert.equal((await st()).phase, 'fight');
    await floor(1); assert.equal((await st()).target, 1); await floor(0); assert.equal((await st()).target, 0);
    await page.waitForTimeout(2500); await shot('fight');
    await press('Menu'); assert.equal((await st()).top, 'menu'); await shot('menu');
    await press('Settings'); await tap('hud', 794, 280); // the third step of the music volume bar
    assert.equal(await page.evaluate(() => window.game.scene.getScene('play').music.step), 3); await shot('settings'); await press('Back');
    await press('Credits'); await shot('credits');
    // The browser's bars change the height: Credits stays on its page. A list that arrives late is drawn.
    const says = (t) => page.waitForFunction((t) => window.game.scene.getScene('hud').children.list.some((o) => o.type === 'Text' && o.visible && o.text.startsWith(t)), t, { timeout: 4000 });
    await press('Next'); await press('Next'); await says('Page 3 of');
    await page.setViewportSize({ width: w, height: h + 30 }); await page.waitForTimeout(400); await says('Page 3 of');
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400); await says('Page 3 of');
    await page.evaluate(() => { const { music } = window.game.scene.getScene('play'); window.list = music.tracks; music.tracks = []; }); await says('Page 2 of 2');
    await page.evaluate(() => { window.game.scene.getScene('play').music.tracks = window.list; }); await says('Page 2 of'); await page.waitForFunction(() => !window.game.scene.getScene('hud').children.list.some((o) => o.text === 'Page 2 of 2'));
    await press('Close');
    await press('Restart'); await shot('confirm'); await press('Go back'); await press('Resume');
    await page.evaluate(() => { window.game.scene.getScene('play').speed = 4; });
    // Layout is what is checked here, so the wave is ended instead of played out.
    await page.evaluate(() => { const { run } = window.game.scene.getScene('play'); run.spawnQueue.length = run.enemies.length = 0; run.gold = 70; });
    await page.waitForFunction(() => window.game.scene.getScene('play').run.phase === 'build');
    assert.equal((await st()).phase, 'build'); await page.waitForTimeout(1000);
    await floor(0); assert.equal((await st()).sel, 0); await shot('panel');
    await press('Upgrade'); console.log(JSON.stringify(await st()));
    // A taller tower for the picture only
    await page.evaluate(async () => { const s = await import('/src/sim/sim.ts'); const { run } = window.game.scene.getScene('play'); run.gold = 900; for (const k of ['bowling', 'pigeon', 'pizza', 'bowling']) s.addFloor(run, k); });
    await press('x'); await shot('six');
    await page.evaluate(() => { const { run } = window.game.scene.getScene('play'); run.wave = 3; run.gold = 30; run.floors[2].tier = 1; run.floors[4].tier = 2; }); await page.waitForTimeout(200); await shot('four-kinds');
    await floor(4); await shot('panel-top'); await floor(3); await shot('panel-poor'); await press('x');
    for (const [n, kinds] of [['tip-walkers', ['pigeon']], ['tip-sell', ['pigeon', 'pigeon']]]) {
      await page.evaluate(async (kinds) => { const s = await import('/src/sim/sim.ts'), p = window.game.scene.getScene('play'); window.was = p.run; p.run = s.createRun(); p.tips.reset(); for (const k of kinds) s.addFloor(p.run, k); }, kinds);
      await page.waitForTimeout(200); await shot(n);
      await page.evaluate(() => { const p = window.game.scene.getScene('play'); p.tips.skip(); p.run = window.was; });
    }
    // The two enemy tips, each in the wave where its enemy first comes
    for (const [n, wave, kind] of [['tip-mover', 2, 'bowling'], ['tip-drone', 3, 'pigeon']]) {
      await page.evaluate(([wave, kind]) => { const p = window.game.scene.getScene('play'), { run } = p; p.tips.reset(); run.wave = wave; window.kept = run.floors.slice(); run.floors.splice(0, 9, ...window.kept.filter((f) => f.kind !== kind)); }, [wave, kind]);
      await page.waitForTimeout(200);
      const want = kind === 'bowling' ? 'Movers wear' : 'Drones fly';
      assert.ok(await page.evaluate((t) => window.game.scene.getScene('hud').children.list.some((o) => o.type === 'Text' && o.visible && o.text.startsWith(t)), want), `${n} is not up`);
      await shot(n);
      const gold = await page.evaluate(() => { const { run } = window.game.scene.getScene('play'), g = run.gold; run.gold = 30; return g; });
      await says(kind === 'bowling' ? 'Movers wear armor. Sell' : 'Drones fly. Sell'); await shot(`${n}-poor`);
      await page.evaluate((g) => { window.game.scene.getScene('play').run.gold = g; }, gold);
      await page.evaluate(() => { const p = window.game.scene.getScene('play'); p.tips.skip(); p.run.floors.splice(0, 9, ...window.kept); });
    }
    const card = await page.evaluate(() => { const t = window.game.scene.getScene('hud').children.list.find((o) => o.type === 'Text' && o.visible && o.text === 'Pizzeria'); const b = window.game.canvas.getBoundingClientRect(), c = window.game.scene.getScene('hud').cameras.main.worldView; return [b.x + (t.x - c.x) / c.width * b.width, b.y + (t.y - c.y) / c.height * b.height]; });
    await page.evaluate(() => { window.game.scene.getScene('play').run.floors.pop(); }); // a full tower explains nothing
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: card[0], y: card[1] }] }); await page.waitForTimeout(600); await shot('hold');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(200);
    await page.evaluate(() => { const { run } = window.game.scene.getScene('play'); run.wave = 1; }); await press('Start wave'); await page.waitForTimeout(2500); await shot('six-fight');
    const m = await page.evaluate(() => { const g = window.game; return { canvas: g.scale.width, floorPx: 66 * g.scene.getScene('play').cameras.main.zoom * g.canvas.getBoundingClientRect().height / g.scale.height }; });
    // Safari's bar slides away, then the phone is turned and turned back
    await page.setViewportSize({ width: w, height: h + 30 }); await page.waitForTimeout(400); await shot('resized');
    await page.setViewportSize({ width: h, height: w }); await page.waitForTimeout(300); await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500);
    assert.equal((await st()).top, 'menu'); await press('Resume'); assert.equal((await st()).top, null);
    await page.evaluate(() => { const { run } = window.game.scene.getScene('play'); run.enemies.length = 0; run.phase = 'won'; run.wave = 4; }); await page.waitForTimeout(2600); await shot('end');
    console.log(w, h, m); await page.close();
  }));
  if (!only || only === 'other') for (const [w, h] of [[1024, 768], [1280, 720]]) {
    const p = await open(w, h, w === 1024);
    for (const [n, wave, kinds] of [['second', 0, ['pizza']], ['walkers', 0, ['pigeon']], ['sell', 0, ['pigeon', 'pigeon']], ['mover', 2, ['pizza', 'laundry']], ['drone', 3, ['pizza', 'bowling', 'laundry']]]) {
      await p.evaluate(async ([wave, kinds]) => { const s = await import('/src/sim/sim.ts'); const y = window.game.scene.getScene('play'); y.restart(); y.screens.reset(); y.tips.reset(); if (wave) y.run.gold = 400; for (const k of kinds) s.addFloor(y.run, k); y.run.wave = wave; }, [wave, kinds]);
      await p.waitForTimeout(400); await p.screenshot({ path: `${out}/other-${w}-tip-${n}.png` });
      if (wave) { await p.evaluate(() => { window.game.scene.getScene('play').run.gold = 30; }); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/other-${w}-tip-${n}-poor.png` }); }
    }
    await p.close();
  }
  for (const [w, h, t] of [[1024, 768, true], [1280, 720, false]].filter(() => !only || only === 'other')) { const p = await open(w, h, t); assert.equal(await p.evaluate(() => window.game.scale.width), 1280); await p.evaluate(async () => { const s = await import('/src/sim/sim.ts'); const y = window.game.scene.getScene('play'); y.screens.reset(); s.addFloor(y.run, 'pizza'); }); await p.waitForTimeout(400); await p.screenshot({ path: `${out}/other-${w}.png` }); }
  assert.deepEqual(errors, []); assert.deepEqual([...new Set(problems)], []); console.log('ok');
} finally { if (errors.length) console.log(errors); await browser.close(); await server.close(); }
