// Phone and tablet checks in Chromium with touch input, against the real music files: screen fit, pausing,
// and the two iPhone sound problems, which are imitated here. A real iPhone still has to confirm them.
// Usage: npm run playtest:mobile. Screenshots go to playtest-out/.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

mkdirSync('playtest-out', { recursive: true });
const server = await createServer({
  cacheDir: 'node_modules/.vite-playtest/mobile', optimizeDeps: { include: ['phaser'] },
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] });

// Like an iPhone with an older Safari: no Ogg, volume snaps back to 1, and an element plays only after play() or
// load() was called on it inside a finger lift.
const iphone = () => {
  const proto = HTMLMediaElement.prototype;
  const can = proto.canPlayType;
  proto.canPlayType = function (type) { return /ogg/.test(type) ? '' : can.call(this, type); };
  const faked = new WeakMap();
  Object.defineProperty(proto, 'volume', {
    get() { return faked.get(this) ?? 1; },
    set(v) { faked.set(this, v); setTimeout(() => faked.delete(this), 0); },
  });
  let lifting = false;
  addEventListener('pointerup', (e) => { lifting = e.isTrusted; setTimeout(() => { lifting = false; }, 0); }, true);
  const allowed = new WeakSet();
  const { play, load } = proto;
  proto.load = function () { if (lifting) allowed.add(this); return load.call(this); };
  proto.play = function () {
    if (lifting) allowed.add(this);
    return allowed.has(this) ? play.call(this) : Promise.reject(new DOMException('needs a tap', 'NotAllowedError'));
  };
};

async function open(width, height, init) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const errors = [];
  const asked = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()}: ${r.url()}`); });
  page.on('request', (r) => { if (/\/music\/.+\.(ogg|mp3)$/.test(r.url())) asked.push(r.url().split('/').pop()); });
  if (init) await page.addInitScript(init);
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.game?.scene?.isActive?.('play') && window.game.scene.isActive('hud'));
  return { ctx, page, errors, asked };
}
const music = (page) => page.evaluate(() => window.game.scene.getScene('play').music.snapshot());
const untilMusic = (page, test, what) => page.waitForFunction(
  (src) => new Function('m', `return (${src})(m)`)(window.game.scene.getScene('play').music.snapshot()), test.toString(), { timeout: 15000 },
).catch(async () => assert.fail(`${what}: ${JSON.stringify(await music(page))}`));
/** Puts a floor up and starts the fight through the rules, so these checks do not depend on where the buttons are. */
const fight = (page) => page.evaluate(async () => {
  const sim = await import('/src/sim/sim.ts');
  const { run, screens } = window.game.scene.getScene('play');
  screens.reset(); // leave the title screen
  sim.addFloor(run, 'pizza');
  sim.startWave(run);
});
const paused = (page) => page.evaluate(() => window.game.scene.getScene('play').paused);
const turnShown = (page) => page.locator('#turn').isVisible();

try {
  for (const [w, h] of [[667, 330], [844, 340], [915, 360], [1024, 768], [1180, 820], [768, 1024]]) {
    const { ctx, page, errors } = await open(w, h);
    const box = await page.locator('canvas').boundingBox();
    const wide = Math.min(w, h) < 600 ? Math.min(1790, Math.max(1280, (720 * w) / h)) : 1280; // phones use the width they have
    const scale = Math.min(w / wide, h / 720);
    assert.ok(Math.abs(box.width - wide * scale) <= 2 && Math.abs(box.height - 720 * scale) <= 2, `${w}x${h}: canvas is ${JSON.stringify(box)}`);
    assert.ok(Math.abs(box.x - (w - box.width) / 2) <= 2 && Math.abs(box.y - (h - box.height) / 2) <= 2, `${w}x${h}: not centred, ${JSON.stringify(box)}`);
    assert.deepEqual(await page.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, document.documentElement.scrollHeight <= innerHeight]), [true, true], `${w}x${h} scrolls`);
    assert.equal(await turnShown(page), false, `${w}x${h} should be playable`);
    assert.deepEqual(errors, []);
    await page.screenshot({ path: `playtest-out/mobile-${w}x${h}.png` });
    await ctx.close();
  }
  console.log('ok  the game fits and is centred on 3 phone and 3 tablet sizes');

  {
    const { ctx, page, errors, asked } = await open(844, 340);
    await untilMusic(page, (m) => m.status === 'ready', 'list');
    assert.equal(asked.length, 0, 'no track before the first tap');
    await page.touchscreen.tap(5, 170);
    await untilMusic(page, (m) => m.playing && m.volume > 0.2, 'one tap should start the music');
    assert.ok(asked.every((f) => f.endsWith('.ogg')), `${asked}`);
    await fight(page);
    assert.equal(await paused(page), false);
    await page.setViewportSize({ width: 390, height: 700 });
    await page.waitForFunction(() => window.game.scene.getScene('play').paused);
    assert.equal(await turnShown(page), true);
    await page.screenshot({ path: 'playtest-out/mobile-upright.png' });
    await page.setViewportSize({ width: 844, height: 340 });
    await page.waitForFunction(() => document.getElementById('turn').hidden);
    assert.equal(await paused(page), true, 'turning back leaves the player to resume');
    assert.deepEqual(errors, []);
    await ctx.close();
    console.log('ok  one tap starts the music; turning the phone upright pauses the fight');
  }

  {
    const { ctx, page, errors } = await open(844, 340);
    await fight(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.equal(await paused(page), true);
    assert.deepEqual(errors, []);
    await ctx.close();
    console.log('ok  leaving the page pauses the fight');
  }

  {
    const { ctx, page, errors, asked } = await open(844, 340, iphone);
    await untilMusic(page, (m) => m.status === 'ready', 'list');
    await page.touchscreen.tap(5, 170);
    await untilMusic(page, (m) => m.playing && Math.abs(m.volume - 0.25) < 0.02, 'iPhone: starts and fades in');
    assert.ok(asked.length > 0 && asked.every((f) => f.endsWith('.mp3')), `iPhone should get MP3: ${asked}`);
    const mute = () => page.evaluate(() => window.game.scene.getScene('play').sfx.toggleMute());
    await mute();
    await untilMusic(page, (m) => m.volume === 0, 'iPhone: mute');
    await mute();
    await untilMusic(page, (m) => Math.abs(m.volume - 0.25) < 0.02, 'iPhone: sound back');
    // More tracks than the pool has elements, none of them started by a tap
    for (let i = 2; i <= 6; i++) {
      await page.evaluate(() => window.game.scene.getScene('play').music.skip());
      await page.waitForFunction((n) => { const m = window.game.scene.getScene('play').music.snapshot(); return m.history.length === n && m.playing && !m.crossfading && m.position > 0.2; }, i, { timeout: 15000 });
    }
    const m = await music(page);
    assert.deepEqual([m.failed, m.unlocked], [[], true]);
    assert.equal(new Set(m.history).size, 6);
    assert.deepEqual(errors, []);
    await ctx.close();
    console.log('ok  imitated iPhone: MP3 files, working mute and volume, later tracks play without a tap');
  }
} finally { await browser.close(); await server.close(); }
