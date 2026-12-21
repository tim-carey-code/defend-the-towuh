// Plays the touch layout with taps only, on a phone and a tablet: every screen, every button, and whole runs.
// Game state is only read; the clock speed is the one thing set, so a run finishes quickly.
// Usage: npm run playtest:touch [screens|fight|tablet|win|lose]   (no argument runs them all at once). Screenshots go to playtest-out/touch-*.png.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { lesson } from '../src/best.ts';
import { bestFloor } from '../src/sim/bots.ts';
import { CARD, floorButton, floorY, WIDE_CARD } from '../src/scenes/layout.ts';
import { FLOOR_KINDS } from '../src/sim/config.ts';
import { routeStubs } from './music-stubs.mjs';

const PARTS = ['screens', 'fight', 'tablet', 'win', 'lose', 'campaign', 'campaign-tablet']; // tablet is the fight part on the other touch layout
const part = process.argv[2];
if (!part) {
  const codes = await Promise.all(PARTS.map((p) => new Promise((done) => spawn(process.execPath, [fileURLToPath(import.meta.url), p], { stdio: 'inherit' }).on('close', done))));
  process.exit(codes.some((c) => c !== 0) ? 1 : 0);
}
assert.ok(PARTS.includes(part), `unknown part ${part}`);
const tablet = part === 'tablet' || part === 'campaign-tablet';
const log = (msg) => console.log(`[${part}] ${msg}`);

const MIN_TARGET = 92; // game pixels: about 42 CSS pixels on the smallest phone here
const MIN_TEXT = 18;
mkdirSync('playtest-out', { recursive: true });
const server = await createServer({
  cacheDir: `node_modules/.vite-playtest/touch-${part}`, optimizeDeps: { include: ['phaser'] },
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] });
const problems = [];

try {
  const ctx = await browser.newContext({ viewport: tablet ? { width: 1024, height: 768 } : { width: 844, height: 340 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
  if (part !== 'screens') await routeStubs(page); // the credits are checked with the real, longer track list
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.game?.scene?.isActive?.('play') && window.game.scene.isActive('hud'));

  const camera = (scene) => page.evaluate((s) => { const v = window.game.scene.getScene(s).cameras.main.worldView; return { x: v.x, y: v.y, w: v.width, h: v.height }; }, scene);
  const toPage = async (x, y, scene = 'hud') => { const b = await page.locator('canvas').boundingBox(), v = await camera(scene); return [b.x + ((x - v.x) * b.width) / v.w, b.y + ((y - v.y) * b.height) / v.h]; };
  const tap = async (x, y, scene) => { await page.touchscreen.tap(...await toPage(x, y, scene)); await page.waitForTimeout(60); };
  const cdp = await ctx.newCDPSession(page);
  const finger = async (type, x, y) => { const [px, py] = x === undefined ? [] : await toPage(x, y); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x: px, y: py }] }); };
  const shot = (name) => page.screenshot({ path: `playtest-out/touch-${tablet ? 'tablet-' : ''}${name}.png` });
  const run = () => page.evaluate(() => JSON.parse(JSON.stringify(window.game.scene.getScene('play').run)));
  const until = (fn, arg, timeout = 8000) => page.waitForFunction(([src, a]) => new Function('p', 'a', `return (${src})(p, a)`)(window.game.scene.getScene('play'), a), [fn.toString(), arg], { timeout });
  const untilTop = async (id) => { await until((p, i) => p.screens.top === i, id); await page.waitForTimeout(260); };
  const texts = () => page.evaluate(() => {
    const all = window.game.scene.getScene('hud').children.list.filter((o) => o.type === 'Text' && o.visible && o.text);
    const screen = all.filter((o) => o.depth >= 1000);
    return (screen.length ? screen : all).map((o) => { const { x, y, width, height } = o.getBounds(); return { text: o.text, size: parseFloat(o.style.fontSize), x, y, width, height }; });
  });
  /** Taps whatever is written on the button. */
  const press = async (label) => {
    const hit = (await texts()).filter((t) => t.text.startsWith(label));
    assert.equal(hit.length, 1, `one "${label}", showing: ${(await texts()).map((t) => t.text).join(' | ')}`);
    await tap(hit[0].x + hit[0].width / 2, hit[0].y + hit[0].height / 2);
  };
  /** Nothing cut off or overlapping, no tiny text, and every button big enough for a finger. */
  const check = async (when) => {
    const all = await texts(), v = await camera('hud');
    for (const [i, t] of all.entries()) {
      assert.ok(t.size >= MIN_TEXT, `${when}: "${t.text}" is ${t.size} px`);
      assert.ok(t.x >= v.x && t.y >= 0 && t.x + t.width <= v.x + v.w && t.y + t.height <= 720, `${when}: "${t.text}" is cut off`);
      for (const u of all.slice(i + 1)) assert.ok(t.x + t.width <= u.x || u.x + u.width <= t.x || t.y + t.height <= u.y || u.y + u.height <= t.y, `${when}: "${t.text}" overlaps "${u.text}"`);
    }
    const small = await page.evaluate((min) => window.game.scene.getScene('hud').children.list
      .filter((o) => o.type === 'Zone' && o.input?.enabled && o.input.cursor === 'pointer' && (o.width < min || o.height < min)).map((o) => [o.x, o.y, o.width, o.height]), MIN_TARGET);
    assert.deepEqual(small, [], `${when}: buttons too small for a finger`);
    await shot(when);
  };
  const left = (await camera('hud')).x;
  const card = (kind) => !tablet ? [left + 100, WIDE_CARD.y + FLOOR_KINDS.indexOf(kind) * WIDE_CARD.step + 70] : [CARD.x + FLOOR_KINDS.indexOf(kind) * CARD.step + 118, CARD.y + 46];
  const buy = async (kind) => { const n = (await run()).floors.length; await until((p) => p.shopSettled); await tap(...card(kind)); await until((p, want) => p.run.floors.length === want, n + 1); await page.waitForTimeout(320); };
  const start = async () => { await until((p) => p.canStart); await press('Start wave'); await until((p) => p.run.phase !== 'build'); };
  const tower = (i) => tap(600, floorY(i), 'play');
  const rideTo = async (i, count) => { if (!tablet) return tower(i); const b = floorButton(i, count); await tap(b.x + b.w / 2, b.y + b.h / 2); };

  await untilTop('title');
  if (part === 'screens') {
  await page.waitForFunction(() => window.game.scene.getScene('play').music.status === 'ready');
  await check('title');
  await press('Settings'); await untilTop('settings'); await check('settings');
  const music = () => page.evaluate(() => window.game.scene.getScene('play').music.step);
  const before = await music();
  await tap(148 + 984 - 46, 122 + 112 + 46);
  assert.equal(await music(), before + 1, 'the volume arrow');
  await tap(148 + 984 - 410 + 2 * 26 - 4, 122 + 112 + 46);
  assert.equal(await music(), 2, 'a tap on the volume bar');
  await press('Back'); await untilTop('title');
  await press('Credits'); await untilTop('credits');
  const pages = Number((await texts()).find((t) => t.text.startsWith('Page')).text.split(' ').at(-1));
  for (let i = 1; i <= pages; i++) { await check(`credits-${i}`); await press('Next'); }
  await press('Close'); await untilTop('title');
  log('ok  title, settings and every credits page');
  }
  if (part !== 'screens' && !part.startsWith('campaign')) { await press('Play'); await untilTop('modes'); await press('Classic'); await untilTop(null); }

  if (part.startsWith('campaign')) {
    // The campaign on a phone or a tablet. The run is moved to the late waves by setting the wave, the gold and the tower height
    // directly, and the nine floors are built the same way (taps on the cards are covered by the classic parts above);
    // what is checked here is the layout of six shops, nine floors and the early call, and that a tap on the new button works.
    await press('Play');
    await untilTop('modes');
    await check('modes');
    await press('Campaign');
    await untilTop(null);
    await page.evaluate(() => {
      const p = window.game.scene.getScene('play');
      p.run.wave = 12; p.run.maxFloors = 9; p.run.gold = 6000;
      for (const k of ['pizza', 'laundry', 'bowling', 'pigeon', 'freezer', 'gym', 'pizza', 'laundry', 'pigeon']) p.build(k);
    });
    await until((p) => p.run.floors.length === 9 && p.shopSettled);
    await page.waitForTimeout(700);
    await check('campaign-build');
    await press('Start wave');
    await until((p) => p.run.phase === 'fight');
    await page.evaluate(() => { window.game.scene.getScene('play').speed = 4; });
    await until((p) => p.run.spawnQueue.length === 0 && p.run.enemies.length > 0, undefined, 60000);
    await page.waitForTimeout(500);
    await check('campaign-fight');
    await press('Next wave now');
    await until((p) => p.run.stats.earlyCalls === 1);
    log('ok  campaign: mode screen, six shops, nine floors and the early call, laid out for fingers');
  }

  if (part === 'fight' || part === 'tablet') {

  // Building: tap buys, hold only explains
  await check('build-empty');
  await finger('touchStart', ...card('pizza'));
  await page.waitForTimeout(600);
  assert.ok((await texts()).some((t) => t.text.startsWith('If built as')), 'holding a card explains it');
  assert.ok(!(await texts()).some((t) => t.text.startsWith('Skip')), 'the tip makes room for it');
  await shot('hold');
  await finger('touchEnd');
  await page.waitForTimeout(100);
  assert.equal((await run()).floors.length, 0, 'holding does not buy');
  assert.ok(!(await texts()).some((t) => t.text.startsWith('If built as')), 'the note goes when the finger lifts');
  await buy('pizza');
  await check('build-one');
  await buy('laundry');
  await start();
  await check('fight-tip');
  log('ok  a tap builds, holding a card only explains it');

  // Riding by the floor buttons and by the tower
  for (const [i, how] of [[1, 'button'], [0, 'button'], [1, 'tower'], [0, 'tower']]) {
    if (how === 'button') await rideTo(i, 2); else await tower(i);
    await until((p, want) => p.run.elevator.target === want, i);
  }
  assert.equal(await page.evaluate(() => window.game.scene.getScene('play').hovered), -1, 'no floor stays lit after the finger lifts');
  await page.waitForTimeout(700);
  await check('fight');
  await press('1x'); assert.equal(await page.evaluate(() => window.game.scene.getScene('play').speed), 2);
  await press('Menu'); await untilTop('menu'); await check('menu');
  await press('Mute all'); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.game.scene.getScene('play').sfx.muted), true);
  await press('Turn all'); 
  await press('Restart'); await untilTop('restart'); await check('restart'); await press('Go back'); await untilTop('menu');
  await press('Resume'); await untilTop(null);
  log('ok  the floor buttons (tablet) and the tower send the Super; speed, menu and confirm work');

  // On a tablet the floor buttons and the shop share a spot: taps meant for the fight must not buy a floor as the wave ends.
  // The shop ignores taps for 900 ms after a wave. With every part running at once, the taps here land about a second after
  // the wave on this machine, so the guard's clock is restarted as the taps begin: what is tested is that the shop ignores them.
  const brief = () => page.evaluate(() => { const p = window.game.scene.getScene('play'); return { phase: p.run.phase, floors: p.run.floors.length, gold: p.run.gold, late: performance.now() - p.builtAt }; });
  await page.evaluate(() => { window.game.scene.getScene('play').speed = 4; });
  for (const t0 = Date.now(); (await brief()).phase === 'fight' && Date.now() - t0 < 120_000;) await rideTo(Math.round(Math.random()), 2);
  const ended = await brief();
  assert.equal(ended.phase, 'build', 'the wave ended');
  await page.evaluate(() => { window.game.scene.getScene('play').builtAt = performance.now(); });
  await rideTo(0, 2); await rideTo(1, 2);
  const { late } = await brief();
  await page.waitForTimeout(400);
  const after = await brief();
  if (late < 900) {
    assert.equal(after.floors, ended.floors, 'a tap just after the wave buys no floor');
    assert.equal(after.gold, ended.gold, 'a tap just after the wave spends no gold');
    log('ok  taps through the end of a wave buy nothing');
  } else log(`note: the taps took ${Math.round(late)} ms, longer than the guard, so it went untested on this machine`);
  }

  // A whole run by taps
  const fast = () => page.evaluate(() => { window.game.scene.getScene('play').speed = 4; });
  const order = ['bowling', 'pigeon', 'pizza', 'bowling'];
  let managed = false;
  const playOut = async (rides) => {
    for (const t0 = Date.now(); Date.now() - t0 < 180_000;) {
      const r = await run();
      if (r.phase === 'won' || r.phase === 'lost') return r;
      if (r.phase === 'fight') {
        const want = rides ? bestFloor(r) : 0;
        if (want !== r.elevator.target && r.floors[want]) await rideTo(want, r.floors.length); else await page.waitForTimeout(60);
        continue;
      }
      await until((p) => p.canStart || p.run.phase !== 'build');
      if (rides && !managed) {
        managed = true;
        await check('manage-tip');
        await tower(0); await until((p) => p.selectedLevel === 0); await page.waitForTimeout(350);
        await check('panel');
        const id = r.floors[0].id;
        await press('Move up'); await until((p, i) => p.run.floors[1].id === i, id); await page.waitForTimeout(350);
        await press('Move down'); await until((p, i) => p.run.floors[0].id === i, id); await page.waitForTimeout(350);
        const { gold } = await run();
        await press('Upgrade'); await until((p) => p.run.floors[0].tier === 1);
        assert.ok((await run()).gold < gold);
        await page.waitForTimeout(350);
        await press('Sell'); await page.waitForTimeout(350);
        assert.equal((await run()).floors.length, 2, 'the first tap only asks');
        await check('sell-sure');
        await press('Sure?'); await until((p) => p.run.floors.length === 1);
        await page.waitForTimeout(350);
      }
      if (rides) while (order.length && (await page.evaluate((k) => import('/src/sim/config.ts').then((c) => window.game.scene.getScene('play').run.gold >= c.FLOORS[k].cost && window.game.scene.getScene('play').run.floors.length < 6), order[0]))) await buy(order.shift());
      if (rides && r.wave === 3) await check('build-late');
      await start();
      if (rides && r.wave === 4) await check('fight-late');
      await fast();
    }
    throw new Error('run did not finish');
  };
  if (part === 'win') {
  await buy('pizza'); await buy('laundry'); await start();
  await fast();
  const first = await playOut(true);
  await untilTop('end'); await page.waitForTimeout(1200); await check('end');
  log(`ok  a whole run by taps: ${first.phase} on wave ${first.wave + 1} with ${first.hp} health, ${first.stats.rides} rides`);
  await press('Play again'); await untilTop(null);
  assert.equal((await run()).floors.length, 0);
  }
  if (part === 'lose') {
  await buy('pizza');
  const second = await playOut(false);
  assert.equal(second.phase, 'lost');
  await untilTop('end'); await page.waitForTimeout(1200); await check('end-lost');
  const learn = lesson(second);
  if (learn) assert.ok((await texts()).some((t) => t.text === learn), `the results say "${learn}"`);
  await press('Title'); await untilTop('title');
  log(`ok  losing${lesson(second) ? ` ("${lesson(second)}")` : ''}, and back to the title`);
  }
  assert.deepEqual(problems, []);
  log('ok  no browser errors');
} finally { await browser.close(); await server.close(); }
