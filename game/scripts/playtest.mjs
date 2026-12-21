// Plays the real game in Chromium through clicks and key presses. Game state is only ever read;
// the one thing set directly is the clock speed, so whole runs finish quickly.
// Usage: npm run playtest [controls|sell|upgrade|shift|lose|win|campaign|small|music|music2|credits|screens|tips|recorder]   (no argument runs them all at once)
// Screenshots and reports go to playtest-out/.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { ART } from '../src/art/manifest.ts';
import { lesson } from '../src/best.ts';
import { bestFloor } from '../src/sim/bots.ts';
import { FLOOR_KINDS, FLOORS, MAX_FLOORS, MAX_TIER, SELL_REFUND, START_GOLD, TOWER_HP, UPGRADE_COST_SHARE } from '../src/sim/config.ts';
import { CUES, SOUNDS } from '../src/scenes/audio.ts';
import { CARD, floorY, PANEL } from '../src/scenes/layout.ts';
import { routeStubs, stubTracks } from './music-stubs.mjs';

const PARTS = ['controls', 'win', 'sell', 'upgrade', 'shift', 'lose', 'campaign', 'small', 'music', 'music2', 'credits', 'screens', 'tips', 'recorder'];
const REAL_MUSIC = process.env.MUSIC_REAL === '1'; // run against public/music instead of the stand-in tones
const part = process.argv[2];
if (!part) {
  const waiting = [...PARTS];
  const codes = [];
  const worker = async () => {
    for (let p = waiting.shift(); p; p = waiting.shift()) {
      const args = [fileURLToPath(import.meta.url), p];
      codes.push(await new Promise((done) => spawn(process.execPath, args, { stdio: 'inherit' }).on('close', done)));
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker)); // at most four browsers at once
  process.exit(codes.some((c) => c !== 0) ? 1 : 0);
}
assert.ok(PARTS.includes(part), `unknown part ${part}`);

const OUT = 'playtest-out';
mkdirSync(OUT, { recursive: true });
// The parts run at once: a shared cache makes their servers trip over each other and reload the page mid-run,
// and so would watching for file changes.
const server = await createServer({
  cacheDir: `node_modules/.vite-playtest/${part}`, optimizeDeps: { include: ['phaser'] },
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
});
const problems = [];
const log = (msg) => console.log(`[${part}] ${msg}`);

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  // Music requests the game cancels itself (a skipped or freed track) are not failures.
  page.on('requestfailed', (r) => { if (!(new URL(r.url()).pathname.startsWith('/music/') && r.failure()?.errorText === 'net::ERR_ABORTED')) problems.push(`request failed: ${r.url()}`); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
  const askedMusic = REAL_MUSIC ? [] : await routeStubs(page); // every part gets the same short stand-in tones
  await page.goto(server.resolvedUrls.local[0] + (part === 'recorder' ? '?playtest' : ''));
  await page.waitForFunction(() => window.game?.scene?.isActive?.('play') && window.game.scene.isActive('hud'));

  // Every picture loaded, at the size the manifest promises. The dev server answers a missing file
  // with a web page and status 200, so the request checks above would not notice.
  const art = await page.evaluate((keys) => Object.fromEntries(keys.map((k) => {
    const t = window.game.textures.exists(k) && window.game.textures.get(k);
    return [k, t ? `${t.source[0].width}x${t.source[0].height}, ${t.frameTotal - 1} frames, filter ${t.source[0].scaleMode}` : 'missing'];
  })), Object.keys(ART));
  for (const [k, d] of Object.entries(ART)) assert.equal(art[k], `${d.w * d.frames}x${d.h}, ${d.frames} frames, filter 1`, `art ${k}`);

  const state = () => page.evaluate(() => {
    const p = window.game.scene.getScene('play');
    return { ...JSON.parse(JSON.stringify(p.run)), paused: p.paused, speed: p.speed };
  });
  const until = (fn, arg, timeout = 20000) => page.waitForFunction(
    ([src, a]) => new Function('run', 'play', 'a', `return (${src})(run, play, a)`)(
      window.game.scene.getScene('play').run, window.game.scene.getScene('play'), a),
    [fn.toString(), arg], { timeout });
  // Game coordinates to page coordinates, whatever size the canvas is shown at.
  const click = async (x, y) => {
    const box = await page.locator('canvas').boundingBox();
    await page.mouse.click(box.x + (x * box.width) / 1280, box.y + (y * box.height) / 720);
  };
  const audio = () => page.evaluate((names) => {
    const p = window.game.scene.getScene('play');
    return { played: { ...p.sfx.played }, muted: p.sfx.muted, loaded: names.filter((n) => window.game.cache.audio.exists(n)) };
  }, SOUNDS);
  const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
  const card = (kind) => click(CARD.x + FLOOR_KINDS.indexOf(kind) * CARD.step + 150, 664);

  // The floor panel: click a floor to open it, then its buttons.
  const mid = PANEL.x + PANEL.w / 2;
  const panel = {
    sell: () => click(mid, PANEL.y + 402), upgrade: () => click(mid, PANEL.y + 246), close: () => click(PANEL.x + PANEL.w - 31, PANEL.y + 34),
    up: () => click(PANEL.x + 130, PANEL.y + 325), down: () => click(PANEL.x + PANEL.w - 110, PANEL.y + 325),
  };
  const selected = () => page.evaluate(() => window.game.scene.getScene('play').selectedLevel);
  const untilSelected = (level) => until((_r, p, l) => p.selectedLevel === l, level, 5000);
  const pick = async (level) => { await click(600, floorY(level)); await untilSelected(level); await page.waitForTimeout(350); };
  const top = (pg = page) => pg.evaluate(() => window.game.scene.getScene('play').screens.top);
  const untilTop = (id, pg = page) => pg.waitForFunction((i) => window.game.scene.getScene('play').screens.top === i, id, { timeout: 5000 });
  const ready = (pg = page) => pg.waitForFunction(() => window.game?.scene?.isActive?.('play') && window.game.scene.isActive('hud'));
  /** From the title into the game, by the Play button. */
  const enter = async (pg = page) => { await untilTop('title', pg); await pg.keyboard.press('Enter'); await untilTop('modes', pg); for (const k of ['ArrowDown', 'ArrowDown', 'Enter']) await pg.keyboard.press(k); await untilTop(null, pg); await pg.waitForTimeout(250); };
  /** R asks first while a run is going: the second button is the one that restarts. */
  const restart = async () => { await page.keyboard.press('r'); await untilTop('restart'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); await untilTop(null); await page.waitForTimeout(250); };
  const upCost = (kind, tier) => Math.round(FLOORS[kind].cost * UPGRADE_COST_SHARE[tier]);
  const paidFor = (kind, tier) => FLOORS[kind].cost + Array.from({ length: tier }, (_, t) => upCost(kind, t)).reduce((a, b) => a + b, 0);
  // What is drawn on a floor for its tier: plaque and border sprites, whether shown and which frame.
  const marks = (level) => page.evaluate((l) => {
    const p = window.game.scene.getScene('play');
    return { badge: [p.badges[l].visible, Number(p.badges[l].frame.name)], border: [p.tierFrames[l].visible, Number(p.tierFrames[l].frame.name)] };
  }, level);
  const pointAway = () => page.mouse.move(5, 300);
  const refund = (kind) => Math.floor(FLOORS[kind].cost * SELL_REFUND + 1e-9);
  const ids = (r) => r.floors.map((f) => f.id);
  // What can be read right now: the open screen's text, or the HUD's when none is open.
  const texts = (pg = page) => pg.evaluate(() => {
    const all = window.game.scene.getScene('hud').children.list.filter((o) => o.type === 'Text' && o.visible && o.text);
    const screen = all.filter((o) => o.depth >= 1000);
    return (screen.length ? screen : all).map((o) => { const { x, y, width, height } = o.getBounds(); return { text: o.text, x, y, width, height }; });
  });
  const showing = async (part) => (await texts()).filter((t) => t.text.includes(part)).length;
  const untilShowing = async (part, count = 1, atStart = false) => {
    for (const t0 = Date.now(); Date.now() - t0 < 5000; await page.waitForTimeout(30)) {
      if ((await texts()).filter((t) => (atStart ? t.text.startsWith(part) : t.text.includes(part))).length === count) return;
    }
    throw new Error(`waited for ${count} x "${part}", showing: ${(await texts()).map((t) => t.text).join(' | ')}`);
  };
  const checkLayout = async (when) => {
    const all = await texts();
    for (const [i, t] of all.entries()) {
      assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.width <= 1280 && t.y + t.height <= 720, `${when}: "${t.text}" is cut off`);
      for (const u of all.slice(i + 1)) {
        assert.ok(t.x + t.width <= u.x || u.x + u.width <= t.x || t.y + t.height <= u.y || u.y + u.height <= t.y,
          `${when}: "${t.text}" overlaps "${u.text}"`);
      }
    }
  };
  const fastClock = () => page.evaluate(() => { window.game.scene.getScene('play').speed = 4; });
  const playOut = async (onBuild, onFight) => {
    for (const t0 = Date.now(); Date.now() - t0 < 120_000;) {
      const r = await state();
      if (r.phase === 'won' || r.phase === 'lost') return r;
      if (r.phase === 'build') await onBuild(r); else await onFight(r);
    }
    throw new Error('run did not finish');
  };
  // Everything the game scene is showing: what, which frame, where.
  const picture = () => page.evaluate(() => window.game.scene.getScene('play').children.list
    .map((o) => [o.type, o.texture?.key, o.frame?.name, o.x, o.y, o.alpha, o.visible, o.tintMode]));
  const startWave = async () => { await until((_r, p) => p.canStart); await page.keyboard.press('Space'); await until((r) => r.phase !== 'build'); };
  let s, a;

  if (part !== 'music' && part !== 'screens' && part !== 'campaign') await enter();

  if (part === 'controls') {
  // 1. Opening
  s = await state();
  assert.equal(s.gold, START_GOLD);
  const atStart = (await picture()).length;
  await shot('01-opening');
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  assert.equal((await state()).phase, 'build', 'must not start with no floors');

  // Every sound file loaded, and M toggles mute (also reflected on the HUD button)
  a = await audio();
  assert.deepEqual(a.loaded, [...SOUNDS], 'every sound should have loaded');
  assert.equal(a.muted, false);
  const muted = (want) => page.waitForFunction((m) => window.game.scene.getScene('play').sfx.muted === m, want, { timeout: 5000 });
  await page.keyboard.press('m');
  await muted(true);
  await page.waitForTimeout(150);
  await shot('00-muted');
  await page.keyboard.press('m');
  await muted(false);
  // The choice survives a reload, both ways, and two quick presses cancel out
  for (const want of [true, false]) {
    await page.keyboard.press('m');
    await muted(want);
    await page.reload();
    await ready();
    await enter(); // browsers only start audio after a first input
    await page.waitForTimeout(200);
    assert.equal((await audio()).muted, want, `muted should still be ${want} after a reload`);
    assert.equal(await page.evaluate(() => window.game.sound.mute), want, 'the sound itself agrees with the button');
  }
  await page.keyboard.press('m');
  await page.keyboard.press('m');
  await page.waitForTimeout(150);
  assert.equal((await audio()).muted, false, 'two quick presses cancel out');
  // A browser that blocks site data still gets a working game
  const blocked = await browser.newPage();
  const crashes = [];
  blocked.on('pageerror', (e) => crashes.push(e.message));
  await blocked.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }));
  await blocked.goto(server.resolvedUrls.local[0]);
  await blocked.waitForFunction(() => window.game?.scene.isActive('play') && window.game.scene.isActive('hud'));
  await enter(blocked);
  for (const k of ['m', 'b', '1']) await blocked.keyboard.press(k);
  await blocked.waitForFunction(() => window.game.scene.getScene('play').run.floors.length === 1);
  assert.deepEqual(crashes, [], 'no errors with storage blocked');
  await blocked.close();
  log('ok  all sounds loaded, M mutes and unmutes, remembered after a reload, works without storage');
  // 2. Build by clicking cards, swap, then start
  await card('pizza');
  await until((r) => r.floors.length === 1);
  await card('laundry');
  await until((r) => r.floors.length === 2);
  s = await state();
  assert.equal(s.gold, START_GOLD - FLOORS.pizza.cost - FLOORS.laundry.cost);
  await pick(0);
  await shot('02-built');
  await panel.up();
  await until((r) => r.floors[0].kind === 'laundry');
  await page.keyboard.press('Space');
  await until((r) => r.phase === 'fight');
  assert.equal(await selected(), -1, 'starting the wave closes the panel');
  log('ok  build, move, start');

  // 3. Ride with a key, then by clicking a floor
  await page.keyboard.press('w');
  await until((r) => r.elevator.target === 1);
  await until((r) => r.elevator.pos === 1);
  await click(600, 604 - 33);
  await until((r) => r.elevator.target === 0 && r.elevator.pos === 0);
  await until((r) => r.stats.overchargeTime > 0.3);
  await shot('03-overcharge');
  log('ok  ride by key and click, overcharge fires');

  // 4. Pause freezes the fight; speed toggles
  await page.keyboard.press('p');
  await until((r, p) => p.paused);
  const frozen = (await state()).waveTime;
  await page.waitForTimeout(150);
  const still = await picture();
  assert.ok(still.length > atStart, 'enemies should be on screen by now');
  await page.waitForTimeout(400);
  assert.deepEqual(await picture(), still, 'pause must freeze every sprite, shot and label');
  assert.equal((await state()).waveTime, frozen, 'pause must stop time');
  await shot('04-paused');
  await page.keyboard.press('p');
  await until((r, p) => !p.paused);
  await page.keyboard.press('f');
  await until((r, p) => p.speed === 2);
  log('ok  pause freezes the picture, 2x speed');

  // Restart with shots in the air: nothing of the old fight may stay behind
  await until((r, p) => p.children.list.some((o) => o.texture?.key.startsWith('shot_')));
  await page.keyboard.press('r');
  await untilTop('restart');
  await page.keyboard.press('Enter'); // the first button keeps playing
  await untilTop(null);
  assert.equal((await state()).phase, 'fight', 'a stray R and Enter lose nothing');
  await restart();
  await until((r) => r.phase === 'build' && r.floors.length === 0);
  await page.waitForTimeout(400);
  assert.equal((await picture()).length, atStart, 'restart must clear enemies, shots and labels');
  log('ok  restart mid-fight clears the screen');

  }

  if (part === 'sell') {
  // A floor that has not fought sells on one click for the full price
  await card('pizza');
  await until((r) => r.floors.length === 1);
  await card('laundry');
  await until((r) => r.floors.length === 2);
  await untilShowing('Need $', FLOOR_KINDS.length, true);
  assert.equal(await showing('Full:'), 0, 'short of gold is not the same as full');
  assert.equal(await showing('Sell $'), 0, 'nothing to sell until a floor is picked');
  await checkLayout('two new floors');
  // The panel opens on a click, and closes by its x, by Esc and by a click on nothing
  for (const close of [panel.close, () => page.keyboard.press('Escape'), () => click(480, 300)]) {
    await pick(0);
    await untilShowing('Sell $100');
    await close();
    await untilSelected(-1);
    await untilShowing('Sell $', 0);
  }
  assert.equal(await top(), null, 'that Esc closed the panel and did not open the menu');
  await pick(0);
  await checkLayout('floor panel');
  let before = await state();
  await panel.sell();
  await until((r) => r.floors.length === 1);
  s = await state();
  assert.equal(s.gold, before.gold + FLOORS.pizza.cost);
  assert.deepEqual(ids(s), [before.floors[1].id], 'the floor above drops down');
  assert.equal(await selected(), -1, 'the panel closes with its floor');
  await page.waitForTimeout(150);
  await shot('11-sold-unfought');
  assert.equal((await audio()).played.kill_pop, 1);
  await page.mouse.dblclick(CARD.x + 150, 664);
  await until((r) => r.floors.length === 2);
  await page.waitForTimeout(150);
  assert.equal((await state()).floors.length, 2, 'a double-click on a shop builds one floor');
  await pick(0);
  await page.mouse.dblclick(mid, PANEL.y + 402);
  await until((r) => r.floors.length < 2);
  await page.waitForTimeout(200);
  assert.equal((await state()).floors.length, 1, 'a double-click sells one new floor');
  await card('pizza');
  await until((r) => r.floors.length === 2);
  log('ok  the panel opens and closes three ways; an unfought floor sells for a full refund, one per double-click');

  // No panel and no selling during a fight, paused or not
  await startWave();
  before = await state();
  const tryAll = async () => {
    for (const level of [0, 1]) { await click(600, floorY(level)); await page.waitForTimeout(100); await panel.sell(); await page.waitForTimeout(350); await panel.sell(); }
    for (const k of ['x', 'u', 'e', 'q']) await page.keyboard.press(k);
    await page.waitForTimeout(150);
    s = await state();
    assert.deepEqual([ids(s), s.gold, s.floors.map((f) => f.tier)], [ids(before), before.gold, [0, 0]]);
    assert.equal(await selected(), -1, 'no panel in a fight');
  };
  await tryAll();
  assert.equal(s.phase, 'fight');
  await page.keyboard.press('p');
  await untilTop('menu');
  for (const k of ['x', 'u', 'e', 'q', '1']) await page.keyboard.press(k);
  await page.keyboard.press('p');
  await untilTop(null);
  s = await state();
  assert.deepEqual([ids(s), s.gold >= before.gold], [ids(before), true]);
  log('ok  no panel and nothing sells mid-fight');

  // Space pressed as the wave ends must not start the next one
  await fastClock();
  await until((r) => r.phase === 'build' && r.wave === 1, null, 60000);
  for (let i = 0; i < 5; i++) { await page.keyboard.press('Space'); await page.waitForTimeout(60); }
  assert.equal((await state()).phase, 'build', 'the build phase cannot be skipped by accident');
  // A floor that fought asks first
  before = await state();
  const unsold = async (why) => { s = await state(); assert.deepEqual([ids(s), s.gold], [ids(before), before.gold], why); };
  const sure = `Sure? $${refund('laundry')}`;
  await pick(0);
  await untilShowing(`Sell $${refund('laundry')}`);
  await panel.sell();
  await untilShowing(sure);
  await checkLayout('confirming');
  await shot('12-confirm');
  await unsold('one click must not sell');
  await pointAway();
  await untilShowing('Sure?', 0);
  await panel.sell();
  await untilShowing(sure);
  await page.waitForTimeout(1500);
  assert.equal(await showing('Sure?'), 1, 'the confirm should wait a moment');
  await untilShowing('Sure?', 0); // the pointer has not moved: this is the timeout
  await unsold('the confirm ran out');
  await page.mouse.dblclick(mid, PANEL.y + 402);
  await untilShowing(sure);
  await page.waitForTimeout(350);
  await unsold('a double-click must not sell');
  await page.keyboard.press('w'); // the panel moves on to the other floor
  await untilSelected(1);
  await untilShowing('Sure?', 0);
  await page.waitForTimeout(350);
  await panel.sell();
  await untilShowing(sure);
  await unsold('the confirm must not carry over to another floor');
  // Building a floor changes the tower, so the next click has to ask again
  await page.keyboard.press(String(FLOOR_KINDS.indexOf('pizza') + 1));
  await until((r) => r.floors.length === 3);
  await untilShowing('Sure?', 0);
  before = await state();
  await page.waitForTimeout(350);
  await panel.sell();
  await untilShowing(sure);
  await unsold('asks again after the tower changed');
  await pointAway();
  await untilShowing('Sure?', 0);
  log('ok  one click, a double-click, a timeout, leaving and a changed tower never sell');

  // The keys do the same: X asks, X again sells
  await pick(0);
  await pointAway();
  await page.keyboard.press('x');
  await untilShowing(sure);
  await page.waitForTimeout(350);
  await page.keyboard.press('x');
  await until((r) => r.floors.length === 2);
  s = await state();
  assert.equal(s.gold, before.gold + refund('laundry'));
  assert.deepEqual(ids(s), ids(before).slice(1), 'both floors above drop one level');
  await shot('13-sold-fought');
  before = await state();
  await page.waitForTimeout(350);
  await page.keyboard.press('x'); // nothing is selected: this only opens the panel
  await untilSelected(before.elevator.target);
  await unsold('X with no panel open only opens it');
  await restart();
  assert.equal((await state()).floors.length, 0);
  assert.equal(await selected(), -1);
  log('ok  fought floor sells for part of its price on the second click or key');
  }


  if (part === 'upgrade') {
  const cost1 = upCost('pizza', 0), cost2 = upCost('pizza', 1);
  await card('pizza');
  await until((r) => r.floors.length === 1);
  s = await state();
  assert.equal(s.floors[0].tier, 0);
  assert.deepEqual((await marks(0)).badge[0], false, 'a plain floor has no tier plaque');
  // The panel says what the floor is now and what the next upgrade does
  await pick(0);
  await untilShowing('Tier 0 of 2');
  await untilShowing(`Upgrade $${cost1}`);
  await untilShowing('Wider splash, 5% more damage');
  await untilShowing('to 80'); // splash radius 60 to 80
  await checkLayout('first floor panel');
  await shot('21-panel');
  await pointAway();
  let heard = (await audio()).played;
  let before = await state();
  await panel.upgrade();
  await until((r) => r.floors[0].tier === 1);
  s = await state();
  assert.equal(s.gold, before.gold - cost1, 'the price came out of the gold');
  assert.equal(s.floors[0].kind, 'pizza');
  assert.deepEqual(await marks(0), { badge: [true, 0], border: [true, 0] }, 'tier 1 shows on the floor');
  assert.ok((await audio()).played.elevator_ding > (heard.elevator_ding ?? 0), 'an upgrade has a sound');
  await page.waitForFunction(() => window.game.scene.getScene('play').children.list.some((o) => o.type === 'Text' && o.visible && o.text.startsWith('Upgraded')), null, { timeout: 5000 });
  await page.waitForTimeout(120);
  await shot('22-upgraded-once');
  await untilShowing(`Need $${cost2 - s.gold} more`);
  await checkLayout('second upgrade out of reach');
  // Too poor: the greyed button must not spend anything
  await page.waitForTimeout(350);
  await panel.upgrade();
  await page.waitForTimeout(200);
  assert.deepEqual([(await state()).gold, (await state()).floors[0].tier], [s.gold, 1], 'cannot upgrade without the gold');
  log('ok  first upgrade: price taken, tier plaque and border drawn, sound and label, before and after numbers, greyed when short');

  // Nothing to buy mid-fight, and a click where the button was does nothing
  await startWave();
  await untilShowing('Upgrade $', 0);
  await panel.upgrade();
  await page.keyboard.press('u');
  await page.waitForTimeout(200);
  assert.deepEqual([(await state()).gold, (await state()).floors[0].tier], [s.gold, 1], 'no upgrading mid-fight');

  // Earn the money for the second upgrade by playing, riding to the best floor
  await fastClock();
  const earn = async (enough) => {
    for (const t0 = Date.now(); Date.now() - t0 < 120_000;) {
      const r = await state();
      assert.ok(r.phase === 'build' || r.phase === 'fight', `run ended early: ${r.phase}`);
      // This helper earns gold, it does not test survival: top health up so the busier early waves cannot end the run.
      if (r.phase === 'build') { if (enough(r)) return r; await page.evaluate(() => { const { run } = window.game.scene.getScene('play'); run.hp = Math.max(run.hp, 14); }); await startWave(); continue; }
      if (r.elevator.pos === r.elevator.target) {
        const gap = bestFloor(r) - r.elevator.target;
        for (let i = 0; i < Math.abs(gap); i++) await page.keyboard.press(gap > 0 ? 'w' : 's');
      }
      await page.waitForTimeout(40);
    }
    throw new Error('never earned enough');
  };
  await earn((r) => r.gold >= cost2);
  await page.keyboard.press('f');
  await until((r, p) => p.speed === 1);
  await page.keyboard.press('Enter'); // opens the panel on the Super's floor
  await untilSelected(0);
  await page.waitForTimeout(400);
  await untilShowing(`Upgrade $${cost2}`);
  before = await state();
  heard = (await audio()).played;
  await page.keyboard.press('u');
  await until((r) => r.floors[0].tier === 2);
  s = await state();
  assert.equal(s.gold, before.gold - cost2);
  assert.deepEqual((await marks(0)).border[0], true);
  assert.ok((await marks(0)).border[1] >= 1, 'tier 2 has its own, gold border');
  assert.ok((await marks(0)).badge[1] >= 1, 'tier 2 has its own plaque');
  assert.ok((await audio()).played.overcharge_start > (heard.overcharge_start ?? 0), 'the last tier has the bigger sound');
  await page.waitForTimeout(150);
  await shot('23-upgraded-twice');
  // A third upgrade does not exist
  await page.waitForTimeout(400);
  await untilShowing('Upgrade $', 0);
  await untilShowing('Fully upgraded');
  await panel.upgrade();
  await page.keyboard.press('u');
  await page.waitForTimeout(250);
  assert.deepEqual([(await state()).gold, (await state()).floors[0].tier], [s.gold, MAX_TIER], 'no third upgrade');
  log('ok  second upgrade works, a third is impossible, nothing sold mid-fight');

  // Upgrades stay with the floor through a swap
  await fastClock();
  await earn((r) => r.gold >= FLOORS.laundry.cost);
  await page.keyboard.press('f');
  await until((r, p) => p.speed === 1);
  await card('laundry');
  await until((r) => r.floors.length === 2);
  await page.waitForTimeout(350);
  await pick(0);
  await page.keyboard.press('q'); // already at the bottom
  await page.waitForTimeout(100);
  assert.equal((await state()).floors[0].kind, 'pizza');
  await page.keyboard.press('e');
  await until((r) => r.floors[0].kind === 'laundry');
  assert.equal(await selected(), 1, 'the selection follows the floor up');
  await panel.up(); // already at the top
  await page.waitForTimeout(100);
  await panel.down();
  await until((r) => r.floors[0].kind === 'pizza');
  assert.equal(await selected(), 0, 'and down');
  await panel.up();
  await until((r) => r.floors[0].kind === 'laundry');
  s = await state();
  assert.deepEqual(s.floors.map((f) => [f.kind, f.tier]), [['laundry', 0], ['pizza', MAX_TIER]], 'tier belongs to the floor, not the slot');
  assert.equal((await marks(0)).badge[0], false);
  assert.equal((await marks(1)).border[0], true);
  await pointAway();
  await untilShowing('Fully upgraded');
  await checkLayout('after a swap');
  await shot('24-swapped');
  log('ok  Move up and Move down, by button and key, carry the upgrade and the selection with the floor');

  // Selling the upgraded floor refunds the upgrades too (70% for a floor that fought)
  before = await state();
  const worth = Math.floor(paidFor('pizza', MAX_TIER) * SELL_REFUND + 1e-9);
  await panel.sell();
  await untilShowing(`Sure? $${worth}`);
  await page.waitForTimeout(350);
  await panel.sell();
  await until((r) => r.floors.length === 1);
  s = await state();
  assert.equal(s.gold, before.gold + worth, 'refund includes what the upgrades cost');
  assert.equal(s.floors[0].kind, 'laundry');
  log(`ok  an upgraded floor sells back $${worth}`);
  }

  if (part === 'shift') {
  // Two floors that fought; selling the lower one drops the upper into its slot, under the pointer
  await card('pizza');
  await until((r) => r.floors.length === 1);
  await card('laundry');
  await until((r) => r.floors.length === 2);
  await fastClock();
  await startWave();
  await until((r) => r.phase === 'build' && r.wave === 1, null, 60000);
  await page.keyboard.press('f');
  await until((r, p) => p.speed === 1);
  s = await state();
  assert.deepEqual(s.floors.map((f) => [f.kind, f.tier, f.fought]), [['pizza', 0, true], ['laundry', 0, true]]);
  const sure = `Sure? $${refund('pizza')}`;
  let before;
  await pick(0);
  await panel.sell();
  await untilShowing(sure);
  await page.waitForTimeout(350);
  await panel.sell();
  await panel.upgrade(); // straight away: the laundromat has just dropped into that slot
  await until((r) => r.floors.length === 1);
  before = await state();
  await page.waitForTimeout(150);
  s = await state();
  assert.deepEqual([s.floors[0].kind, s.floors[0].tier, s.gold], ['laundry', 0, before.gold], 'a click meant for the sold floor must not upgrade the one that dropped');
  assert.equal(before.gold >= upCost('laundry', 0), true, 'it could have afforded it');
  // A double-click on Upgrade buys one tier, even with gold for both
  await pick(0);
  await page.mouse.dblclick(mid, PANEL.y + 246);
  await until((r) => r.floors[0].tier === 1);
  await page.waitForTimeout(150);
  assert.deepEqual([(await state()).floors[0].tier, (await state()).gold], [1, before.gold - upCost('laundry', 0)]);
  log('ok  an upgrade click right after a sale does nothing, and a double-click buys one tier');

  // The effect of that upgrade is still on screen. Start the wave and pause: it must freeze, then finish later.
  await startWave();
  await page.keyboard.press('p');
  await until((r, p) => r.phase === 'fight' && p.paused);
  const floating = (await page.evaluate(() => window.game.scene.getScene('play').children.list.filter((o) => o.type === 'Text' && o.text.startsWith('Upgraded')).map((o) => [o.text, o.y, o.alpha])));
  assert.equal(floating.length, 1, 'the Upgraded label is still up when the fight starts');
  await page.waitForTimeout(300);
  const still = await picture();
  await page.waitForTimeout(700);
  assert.deepEqual(await picture(), still, 'pause freezes the upgrade effect');
  await shot('25-paused-effect');
  await page.keyboard.press('p');
  await until((r, p) => !p.paused);
  await page.waitForFunction(() => !window.game.scene.getScene('play').children.list.some((o) => o.type === 'Text' && o.text.startsWith('Upgraded')), null, { timeout: 5000 });
  log('ok  the upgrade effect freezes on pause and ends afterwards');
  }

  if (part === 'lose') {
  // 5. Lose on purpose: two floors, then never ride or build again
  await card('laundry');
  await until((r) => r.floors.length === 1);
  await card('pizza');
  await until((r) => r.floors.length === 2);
  await fastClock();
  const lost = await playOut(startWave, () => page.waitForTimeout(200));
  assert.equal(lost.phase, 'lost');
  assert.equal(lost.hp, 0);
  await untilTop('end');
  for (const k of ['r', 'Space', 'Enter', 'r']) await page.keyboard.press(k);
  assert.equal(await top(), 'end', 'keys mashed as the fight ends do not skip the results');
  await page.waitForTimeout(1100);
  await untilShowing('Floored.');
  await untilShowing('New best!');
  await checkLayout('lost');
  // Two floors and no Bowling Alley or Pigeon Coop: the results say which shop would have stopped what got in
  const learn = lesson(lost);
  assert.ok(learn, 'a lesson for a tower with no counters');
  await untilShowing(learn);
  await shot('05-lost');
  a = await audio();
  assert.ok(a.played.door_hit > 0, 'enemies reached the door: the door sound should have played');
  assert.ok(a.played.shot_laundry > 0 && a.played.shot_pizza > 0, 'floors fired');
  log(`ok  lost on wave ${lost.wave + 1} without riding ("${learn}"); sounds played: ${JSON.stringify(a.played)}`);

  // 6. Restart in the same tab. The run is over, so R does not ask
  await page.keyboard.press('r');
  await untilTop(null);
  await until((r) => r.phase === 'build');
  s = await state();
  assert.deepEqual([s.hp, s.gold, s.wave, s.floors.length, s.stats.kills, s.enemies.length], [TOWER_HP, START_GOLD, 0, 0, 0, 0]);
  log('ok  restart is clean');

  }

  if (part === 'win') {
  // 7. Win by building with number keys and riding with W/S
  const plan = ['pizza', 'laundry', 'bowling', 'pigeon', 'pizza', 'laundry'];
  let shotWave = -1;
  let traded = false;
  await fastClock();
  const won = await playOut(async (r) => {
    let { gold } = r;
    for (let n = r.floors.length; n < plan.length && gold >= FLOORS[plan[n]].cost; n++) {
      await page.keyboard.press(String(FLOOR_KINDS.indexOf(plan[n]) + 1));
      await until((run, _p, want) => run.floors.length === want, n + 1);
      gold -= FLOORS[plan[n]].cost;
    }
    await page.waitForTimeout(100);
    if (r.wave === 3) await shot('06-build-wave4');
    if (r.wave === 4) {
      // Full tower before the last wave: sell a floor, build a different one
      const full = await state();
      assert.equal(full.floors.length, MAX_FLOORS, 'this plan should fill the tower by now');
      await untilShowing('Full: sell a floor', FLOOR_KINDS.length);
      await pick(4);
      await checkLayout('full tower');
      await shot('14-full-tower');
      assert.ok(full.gold >= FLOORS.bowling.cost, 'rich enough to build, so only the full tower is in the way');
      await card('bowling');
      await page.waitForTimeout(150);
      assert.equal((await state()).floors.length, MAX_FLOORS);
      await panel.sell();
      await untilShowing(`Sure? $${refund('pizza')}`);
      await page.waitForTimeout(350);
      await panel.sell();
      await until((run, _p, want) => run.floors.length === want, MAX_FLOORS - 1);
      await untilShowing('Full:', 0);
      await page.waitForTimeout(100);
      await shot('15-full-tower-sold');
      await card('bowling');
      await until((run, _p, want) => run.floors.length === want, MAX_FLOORS);
      const after = await state();
      assert.equal(after.gold, full.gold + refund('pizza') - FLOORS.bowling.cost);
      assert.deepEqual(after.floors.map((f) => f.kind), ['pizza', 'laundry', 'bowling', 'pigeon', 'laundry', 'bowling']);
      await pointAway();
      traded = true;
    }
    await startWave();
  }, async (r) => {
    if (r.wave !== shotWave && r.waveTime > (r.wave === 4 ? 32 : 18)) { shotWave = r.wave; await checkLayout(`fight ${r.wave + 1}`); await shot(`07-fight-wave${r.wave + 1}`); }
    if (r.elevator.pos === r.elevator.target) {
      const gap = bestFloor(r) - r.elevator.target;
      for (let i = 0; i < Math.abs(gap); i++) await page.keyboard.press(gap > 0 ? 'w' : 's');
    }
    await page.waitForTimeout(40);
  });
  await untilTop('end');
  await page.waitForTimeout(1100);
  await untilShowing('The building stands!');
  await untilShowing(' stopped', MAX_FLOORS);
  await checkLayout('won');
  await shot('08-end');
  assert.equal(won.phase, 'won');
  assert.ok(traded, 'sold and rebuilt before the last wave');
  a = await audio();
  for (const n of CUES) assert.ok(a.played[n] > 0, `${n} never played during a full win`);
  log(`ok  won with ${won.hp}/${TOWER_HP} health, ${won.stats.rides} rides; every sound played: ${JSON.stringify(a.played)}`);

  writeFileSync(`${OUT}/report.json`, JSON.stringify({ browser: browser.version(), hp: won.hp, ...won.stats }, null, 2));
  // Restart by clicking the end-screen button
  await click(875, 528);
  await until((r) => r.phase === 'build' && r.wave === 0);
  assert.equal(await top(), null);
  log('ok  end-screen button restarts');
  }

  if (part === 'campaign') {
  // The campaign through the real screens. To save minutes, the run is moved to the late waves by setting the wave,
  // the gold and the tower height directly (what the sim would reach by itself); everything after that is real input.
  await untilTop('title');
  await page.keyboard.press('Enter');
  await untilTop('modes');
  await untilShowing('Choose your game');
  await untilShowing('Hard unlocks when you clear the campaign');
  await checkLayout('modes');
  await shot('70-modes');
  await page.keyboard.press('Enter'); // Campaign is the first button
  await untilTop(null);
  await page.waitForTimeout(250);
  s = await state();
  assert.deepEqual([s.mode, s.difficulty, s.maxFloors], ['campaign', 'normal', 6]);
  await untilShowing('1/15');
  await page.evaluate(() => { const p = window.game.scene.getScene('play'); p.run.wave = 12; p.run.maxFloors = 9; p.run.gold = 6000; });
  // Six shops are on offer by now: build nine floors with the number keys, two of them the new shops.
  for (const [i, k] of ['1', '2', '3', '4', '5', '6', '1', '2', '4'].entries()) { await page.keyboard.press(k); await until((r, _p, n) => r.floors.length === n, i + 1); }
  s = await state();
  assert.ok(s.floors.some((f) => f.kind === 'freezer') && s.floors.some((f) => f.kind === 'gym'), 'keys 5 and 6 build Cold Storage and the Gym');
  const names = (await texts()).map((t) => t.text);
  assert.ok(names.includes('Cold Storage') && names.includes('Gym'), `both new shops have a card: ${names.join(' | ')}`);
  await page.waitForTimeout(600);
  // Nine floors are shown from further away so the roof is still under the top bar.
  const view = await page.evaluate(() => { const p = window.game.scene.getScene('play'), c = p.cameras.main; return { zoom: c.zoom, roof: (p.roof.getBounds().y - c.worldView.y) * c.zoom }; });
  assert.ok(view.zoom < 0.9 && view.zoom > 0.6, `zoomed out for nine floors: ${view.zoom}`);
  assert.ok(view.roof >= 56, `the roof is under the top bar: ${view.roof}`);
  await checkLayout('campaign build');
  await shot('71-campaign-nine-floors');
  // A fight: the early call appears once the last enemy has spawned, and G takes it.
  await fastClock();
  await startWave();
  await until((r) => r.spawnQueue.length === 0 && r.enemies.length > 0, undefined, 60000);
  await untilShowing('Next wave now');
  await shot('72-early-call');
  await page.keyboard.press('g');
  await until((r) => r.stats.earlyCalls === 1);
  log('ok  campaign: choose-your-game screen, six shops, nine floors shown from further away, early call');
  // Play on until it ends either way. The results show the wave out of fifteen, and the progress is saved.
  const ended = await playOut(startWave, () => page.waitForTimeout(200));
  await untilTop('end');
  await page.waitForTimeout(1100);
  await untilShowing('of 15', 2); // the wave, and the best run
  await checkLayout('campaign results');
  await shot('73-campaign-results');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('floored-progress')));
  assert.equal(saved.v, 2);
  assert.ok(saved.campaign.normal.bestWave >= 13 || saved.campaign.normal.cleared, `progress saved: ${JSON.stringify(saved)}`);
  log(`ok  campaign ${ended.phase} on wave ${ended.wave + 1}, results and saved progress`);
  }

  if (part === 'small') {
  // 8. Small laptop window
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.waitForTimeout(300);
  await card('pigeon');
  await until((r) => r.floors.length === 1);
  await click(600, floorY(0));
  await untilSelected(0);
  await page.waitForTimeout(350);
  await panel.upgrade();
  await until((r) => r.floors[0].tier === 1);
  await card('pigeon');
  await until((r) => r.floors.length === 2);
  await page.waitForTimeout(1500); // the upgrade burst is over
  await checkLayout('small');
  assert.equal((await marks(0)).badge[0], true);
  await shot('26-small-panel');
  await panel.close();
  await untilSelected(-1);
  await pointAway();
  await shot('09-small-build');
  await page.keyboard.press('Space');
  await until((r) => r.enemies.some((e) => e.dist < 250));
  await shot('10-small-fight');
  log('ok  1024x600, controls still line up');
  }

  // ---- Music. State is read through the debug hook; nothing here listens for sound. ----
  const musicNow = (pg = page) => pg.evaluate(() => window.game.scene.getScene('play').music.snapshot());
  const untilMusic = (fn, arg, timeout = 15000, pg = page) => pg.waitForFunction(
    ([src, a]) => new Function('m', 'a', `return (${src})(m, a)`)(window.game.scene.getScene('play').music.snapshot(), a),
    [fn.toString(), arg], { timeout });
  const stubIds = stubTracks.map((t) => t.id);
  // A fresh browser context (so its own storage) with the stand-in tones, or the variation given.
  const freshPage = async ({ tracksJson, missing, init, size } = {}) => {
    const ctx = await browser.newContext({ viewport: size ?? { width: 1280, height: 720 } });
    const pg = await ctx.newPage();
    const errors = [];
    pg.on('pageerror', (e) => errors.push(e.message));
    if (init) await pg.addInitScript(init);
    const asked = REAL_MUSIC ? [] : await routeStubs(pg, { tracksJson, missing });
    await pg.goto(server.resolvedUrls.local[0]);
    await ready(pg);
    return { ctx, pg, errors, asked };
  };
  const press = async (pg, key, times = 1) => { for (let i = 0; i < times; i++) await pg.keyboard.press(key); };

  if (part === 'music') {
    // 1. Nothing sounds, and no track file is fetched, before the first input
    await untilMusic((m) => m.status === 'ready');
    let m = await musicNow();
    assert.deepEqual([m.trackId, m.playing, m.unlocked], [null, false, false]);
    if (!REAL_MUSIC) assert.deepEqual([...m.tracks].sort(), stubIds);
    assert.equal(await top(), 'title');
    await page.waitForTimeout(400);
    assert.ok(!askedMusic.some((n) => n.endsWith('.ogg')), `no track file before input, but asked for ${askedMusic}`);
    await shot('30-music-waiting');
    // 2. The first click starts a shuffled track; only it and the next one are fetched
    await page.mouse.click(5, 400);
    await untilMusic((m) => m.playing && m.trackId);
    m = await musicNow();
    assert.equal(m.history.length, 1);
    await untilMusic((m) => m.preloaded && m.preloaded !== m.trackId);
    m = await musicNow();
    // The player can name the next track a moment before its request gets here.
    if (!REAL_MUSIC) for (let i = 0; i < 100 && new Set(askedMusic.filter((n) => n.endsWith('.ogg'))).size < 2; i++) await page.waitForTimeout(30);
    if (!REAL_MUSIC) assert.deepEqual([...new Set(askedMusic.filter((n) => n.endsWith('.ogg')))].sort(), [...new Set([...m.history, m.preloaded])].map((i) => `${i}.ogg`).sort(), `only the current and the next track are fetched: ${askedMusic} vs ${JSON.stringify(m)}`);
    await untilMusic((m) => Math.abs(m.volume - 0.25) < 0.02, null, 8000); // the default step 5 is 0.25 once faded in
    await enter();
    await untilShowing(m.title.slice(0, 8));
    await checkLayout('music playing');
    log('ok  music waits for the first input, then plays one shuffled track and reads ahead one');

    // 3. It plays on to the next track by itself, and that is the track it had read ahead
    const first = m.trackId, upNext = m.preloaded;
    if (!REAL_MUSIC) {
      await untilMusic((m, id) => m.trackId !== id && m.playing, first, 14000);
      m = await musicNow();
      assert.equal(m.trackId, upNext, 'the track read ahead is the one that plays');
      assert.equal(m.history.length, 2);
      log('ok  advances to the next track when one ends');
    }

    // 4. N skips; a fast run of N plays every track once before any repeats
    const skip = async () => { const t = (await musicNow()).trackId; await page.keyboard.press('n'); await untilMusic((m, id) => m.trackId !== id && m.playing, t, 20000); };
    for (let i = 0; i < Math.min(7, stubIds.length - 1); i++) await skip();
    m = await musicNow();
    const distinct = new Set(m.history.slice(0, m.tracks.length)).size;
    assert.equal(distinct, Math.min(m.history.length, m.tracks.length), `no repeat before every track played: ${m.history}`);
    for (let i = 1; i < m.history.length; i++) assert.notEqual(m.history[i], m.history[i - 1]);
    await press(page, 'n', 2); // two in the same instant must not break anything
    await page.waitForTimeout(300);
    assert.equal((await musicNow()).playing, true);
    log(`ok  N skips; order so far ${m.history.join(' ')}`);

    // 4b. B goes back through the same tracks, N forward again through them, and only then on to new ones
    {
      const now = async () => (await musicNow()).trackId;
      const go = async (key, want) => { await page.keyboard.press(key); await untilMusic((m, id) => m.trackId === id && m.playing, want, 20000); };
      await skip(); await skip(); await skip();
      const played = (await musicNow()).history.slice(-3);
      assert.equal(await now(), played[2]);
      await go('b', played[1]);
      await go('b', played[0]);
      await go('n', played[1]);
      const button = async (hint) => { const b = { back: 1026, on: 1066, next: 1106 }[hint]; await click(b, 28); };
      await button('back'); await untilMusic((m, id) => m.trackId === id && m.playing, played[0], 20000);
      await button('next'); await untilMusic((m, id) => m.trackId === id && m.playing, played[1], 20000);
      await go('n', played[2]);
      // Later than 3 seconds in, Back starts the same track over
      for (let i = 0; i < 40 && (await musicNow()).duration < 7.5; i++) { await skip(); await untilMusic((m) => m.duration > 0); } // the short tones end too soon
      const id = await now(), count = (await musicNow()).history.length;
      await untilMusic((m) => m.position > 3.1, null, 8000);
      await page.keyboard.press('b');
      await untilMusic((m) => m.position < 1.5, null, 5000);
      assert.deepEqual([await now(), (await musicNow()).history.length], [id, count], 'the same track, from the start');
      await untilMusic((m) => m.playing && m.position > 0.1);
      await page.mouse.move(5, 300);
      log('ok  Back plays the previous track, Next retraces, and Back late in a track restarts it');
    }

    // 5. Volume: keys and buttons, clamped, shown on the HUD
    await untilMusic((m) => m.volume > 0.2, null, 6000);
    await page.keyboard.press(']');
    await untilShowing('Volume 6/10');
    await untilMusic((m) => Math.abs(m.volume - 0.36) < 0.03, null, 6000);
    await press(page, '[', 2);
    await untilShowing('Volume 4/10');
    await press(page, ']', 1);
    await untilShowing('Volume 5/10');
    await press(page, ']', 12);
    await untilShowing('Volume 10/10');
    await press(page, '[', 14);
    await untilShowing('Volume 0/10');
    await untilMusic((m) => m.volume < 0.005 && m.playing, null, 6000);
    assert.equal((await musicNow()).playing, true, 'volume 0 is silent but not stopped');
    await press(page, ']', 6);
    await untilShowing('Volume 6/10');
    assert.equal(await page.evaluate(() => localStorage.getItem('floored-music-volume')), '6');
    await untilMusic((m) => Math.abs(m.volume - 0.36) < 0.03, null, 6000);
    await checkLayout('music volume');
    log('ok  [ ] change the volume (0 to 10, squared), clamped and saved');

    // 6. T turns music off and on at the same place in the track
    await untilMusic((m) => m.position > 0.2 && m.duration - m.position > 3.8, null, 20000); // not about to change track by itself
    const at = await musicNow();
    await page.keyboard.press('t');
    await untilMusic((m) => !m.playing && m.volume < 0.005);
    const off = await musicNow();
    assert.deepEqual([off.enabled, off.trackId], [false, at.trackId]);
    await untilShowing('Music off');
    await page.waitForTimeout(600);
    assert.ok(Math.abs((await musicNow()).position - off.position) < 0.2, 'off means stopped, not running silent');
    await checkLayout('music off');
    await shot('31-music-off');
    await page.keyboard.press('n');
    await page.waitForTimeout(300);
    assert.equal((await musicNow()).trackId, at.trackId, 'N does nothing while the music is off');
    await page.keyboard.press('t');
    await untilMusic((m) => m.playing && m.enabled);
    const on = await musicNow();
    // The stand-in tracks last 5 to 8 s. On a busy machine the fade-out can play most of what was left, and a track
    // stopped in its last seconds rightly crossfades on to the next one when the music comes back.
    if (off.duration - off.position > 3) {
      assert.equal(on.trackId, at.trackId, 'back on at the same track');
      assert.ok(on.position >= off.position - 0.1, 'and the same place, not the start');
    } else log(`note: stopped ${(off.duration - off.position).toFixed(1)} s from the end of a stand-in track, so it moved on`);
    await untilMusic((m) => Math.abs(m.volume - 0.36) < 0.03, null, 6000);
    log('ok  T stops and resumes music in place; N is ignored while off');

    // 7. M mutes the music too (it keeps its place), pause turns it down, restart leaves it alone
    await page.keyboard.press('m');
    await untilMusic((m) => m.volume < 0.005);
    assert.equal((await musicNow()).playing, true);
    await untilShowing('Muted: press M');
    await checkLayout('music muted');
    await page.keyboard.press('m');
    await untilMusic((m) => Math.abs(m.volume - 0.36) < 0.03, null, 6000);
    await card('pizza');
    await until((r) => r.floors.length === 1);
    await startWave();
    await page.keyboard.press('p');
    await until((r, p) => p.paused);
    await untilMusic((m) => Math.abs(m.volume - 0.36 * 0.35) < 0.02, null, 6000);
    assert.equal((await musicNow()).playing, true, 'music plays on while paused');
    await shot('32-music-paused');
    await page.keyboard.press('p');
    await untilMusic((m) => Math.abs(m.volume - 0.36) < 0.03, null, 6000);
    // Far enough from the end of the track that it cannot change by itself during the next half second.
    await untilMusic((m) => m.position > 0.3 && m.duration - m.position > 4.2 && m.volume > 0.3, null, 20000);
    const mid = await musicNow();
    await restart();
    await until((r) => r.phase === 'build' && r.floors.length === 0);
    await page.waitForTimeout(300);
    const after = await musicNow();
    assert.equal(after.trackId, mid.trackId, 'R does not change the song');
    assert.ok(after.position > mid.position, 'R does not restart it');
    assert.equal(after.history.length, mid.history.length);
    log('ok  M mutes music, pause turns it down and keeps it playing, a restart leaves it alone');

    // 8. Layout at both sizes: build phase with the hover panel, then a fight (the full tower is checked by the sell part)
    await page.mouse.move(5, 300);
    for (let i = 0; i < 2; i++) { await card(FLOOR_KINDS[i]); await until((r, _p, n) => r.floors.length === n, i + 1); }
    await page.waitForTimeout(500);
    await pick(1);
    await untilShowing('Tier 0 of 2');
    await checkLayout('music, hovering');
    await shot('33-music-1280');
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.waitForTimeout(300);
    await checkLayout('music, small');
    await shot('34-music-1024');
    await pointAway();
    await startWave();
    await until((r) => r.enemies.length > 0);
    await checkLayout('music, fight, small');
    await shot('36-music-fight-1024');
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(300);
    await checkLayout('music, fight');
    await shot('37-music-fight-1280');
    log('ok  music strip clears every other HUD text at 1280x720 and 1024x600');
  }

  if (part === 'music2') {
    // 1. T and volume survive a reload; a second reload keeps them
    {
      const { ctx, pg, errors } = await freshPage();
      await untilMusic((m) => m.status === 'ready', null, 15000, pg);
      await pg.mouse.click(5, 400);
      await untilMusic((m) => m.playing, null, 15000, pg);
      await press(pg, ']', 3);
      await press(pg, 't');
      await untilMusic((m) => !m.enabled && m.step === 8, null, 15000, pg);
      assert.deepEqual(await pg.evaluate(() => [localStorage.getItem('floored-music-on'), localStorage.getItem('floored-music-volume')]), ['0', '8']);
      await pg.reload();
      await ready(pg);
      await untilMusic((m) => m.status === 'ready', null, 15000, pg);
      await pg.mouse.click(5, 400);
      await pg.waitForTimeout(1200);
      const m = await musicNow(pg);
      assert.deepEqual([m.enabled, m.step, m.playing, m.trackId], [false, 8, false, null], 'still off, still 8, after a reload');
      await enter(pg);
      assert.ok((await texts(pg)).some((t) => t.text === 'Music off'));
      await press(pg, 't');
      await untilMusic((m) => m.playing && m.enabled, null, 15000, pg);
      assert.equal(await pg.evaluate(() => localStorage.getItem('floored-music-on')), '1');
      assert.deepEqual(errors, []);
      await ctx.close();
      log('ok  T and the volume are remembered after a reload');
    }
    // 2. Junk in storage, storage that throws, and storage that is full
    const junk = () => { localStorage.setItem('floored-music-volume', 'loud'); localStorage.setItem('floored-music-on', 'banana'); };
    const throwing = () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    const full = () => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; };
    await Promise.all([['junk values', junk], ['blocked storage', throwing], ['full storage', full]].map(async ([name, init]) => {
      const { ctx, pg, errors } = await freshPage({ init });
      await untilMusic((m) => m.status === 'ready', null, 15000, pg);
      const m = await musicNow(pg);
      assert.deepEqual([m.enabled, m.step], [true, 5], `${name}: defaults`);
      await pg.mouse.click(5, 400);
      await untilMusic((m) => m.playing, null, 15000, pg);
      await press(pg, ']'); await press(pg, '[', 2); await press(pg, 'm', 2); await press(pg, 't', 2); await press(pg, 'n');
      await untilMusic((m) => m.step === 4 && m.enabled && m.history.length >= 2, null, 15000, pg);
      await enter(pg);
      await press(pg, '1');
      await pg.waitForFunction(() => window.game.scene.getScene('play').run.floors.length === 1);
      assert.deepEqual(errors, [], `${name}: no errors`);
      await ctx.close();
    }));
    log('ok  junk, blocked and full storage: defaults, no errors, music and the game both work');

    // 3. A broken or missing track list leaves a working game and no music
    const lists = [
      ['404', null], ['not JSON', '<html>oops</html>'], ['empty file', ''], ['wrong shape', '{"tracks":"nope"}'],
      ['no tracks', { version: 1, tracks: [] }], ['junk entries', { tracks: [null, 5, {}] }],
    ];
    await Promise.all(lists.map(async ([name, tracksJson]) => {
      const { ctx, pg, errors } = await freshPage({ tracksJson });
      await untilMusic((m) => m.status === 'none', null, 15000, pg);
      await pg.mouse.click(5, 400);
      await press(pg, 't'); await press(pg, 'n'); await press(pg, 'b'); await press(pg, ']'); await press(pg, 't');
      await pg.waitForTimeout(300);
      const m = await musicNow(pg);
      assert.deepEqual([m.playing, m.trackId], [false, null], `${name}: no music`);
      assert.ok((await texts(pg)).some((t) => t.text === 'Credits'), `${name}: the credits button is still there`);
      await enter(pg);
      await press(pg, '1');
      await pg.waitForFunction(() => window.game.scene.getScene('play').run.floors.length === 1);
      await press(pg, 'Space');
      await pg.waitForFunction(() => window.game.scene.getScene('play').run.phase === 'fight');
      assert.deepEqual(errors, [], `${name}: no errors`);
      if (name === 'not JSON') await pg.screenshot({ path: `${OUT}/35-music-none.png` });
      await ctx.close();
    }));
    log('ok  missing, empty or broken tracks.json: no music, no errors, game plays');

    // 4. Tracks that will not load are skipped and play carries on. Side by side with the next check: both mostly wait
    const skipsBroken = async () => {
      const missing = ['stub1.ogg', 'stub2.ogg', 'stub3.ogg', 'stub4.ogg', 'stub5.ogg', 'stub6.ogg'];
      const { ctx, pg, errors } = await freshPage({ missing });
      await untilMusic((m) => m.status === 'ready', null, 15000, pg);
      await pg.mouse.click(5, 400);
      await untilMusic((m) => m.playing && ['stub7', 'stub8'].includes(m.trackId), null, 20000, pg);
      for (let i = 0; i < 4; i++) { await press(pg, 'n'); await pg.waitForTimeout(250); }
      await untilMusic((m) => m.playing && ['stub7', 'stub8'].includes(m.trackId), null, 20000, pg);
      const m = await musicNow(pg);
      assert.ok(m.failed.length >= 1 && m.failed.every((id) => missing.includes(`${id}.ogg`)), `only broken files fail: ${m.failed}`);
      assert.deepEqual(errors, []);
      await ctx.close();
      const gone = stubTracks.map((t) => t.file);
      const all = await freshPage({ missing: gone });
      await untilMusic((m) => m.status === 'ready', null, 15000, all.pg);
      await all.pg.mouse.click(5, 400);
      await untilMusic((m) => m.status === 'none' && m.failed.length === 8, null, 20000, all.pg);
      assert.equal((await musicNow(all.pg)).playing, false);
      await enter(all.pg);
      await press(all.pg, '1');
      await all.pg.waitForFunction(() => window.game.scene.getScene('play').run.floors.length === 1);
      gone.length = 0; // the files are back, and nothing tells the page
      await untilMusic((m) => m.playing && m.failed.length === 0, null, 60000, all.pg);
      assert.deepEqual(all.errors, []);
      await all.ctx.close();
      log('ok  tracks that fail to load are skipped; if all fail the music stays off until a later retry works');
    };

    // A lost connection mid-session: reading ahead does not burn through the list, and music returns with the connection
    const survivesDrop = async () => {
      const gone = [];
      const { ctx, pg, errors } = await freshPage({ missing: gone });
      await untilMusic((m) => m.status === 'ready', null, 15000, pg);
      await pg.mouse.click(5, 400);
      // Fully read ahead, not just asked for
      await pg.waitForFunction(() => { const { music } = window.game.scene.getScene('play'); return music.playing && music.pre?.el.readyState === 4; }, null, { timeout: 20000 });
      gone.push(...stubTracks.map((t) => t.file));
      await ctx.setOffline(true);
      await press(pg, 'n'); // onto the track already read ahead; the one after it cannot load
      await untilMusic((m) => m.failed.length >= 1, null, 5000, pg);
      await pg.waitForTimeout(1000);
      assert.equal((await musicNow(pg)).failed.length, 1, 'a second offline costs one track, not all');
      await untilMusic((m) => m.status === 'none', null, 30000, pg);
      gone.length = 0;
      await ctx.setOffline(false);
      await untilMusic((m) => m.status === 'ready' && m.playing && m.failed.length === 0, null, 5000, pg);
      assert.deepEqual(errors, []);
      await ctx.close();
      log('ok  music comes back after a lost connection');
    };
    await Promise.all([skipsBroken(), survivesDrop()]);

    // 5. Fresh sessions shuffle differently. A list that names a first track opens every session with it.
    const playSession = async (opts) => {
      const { ctx, pg } = await freshPage(opts);
      await untilMusic((m) => m.status === 'ready', null, 15000, pg);
      await pg.mouse.click(5, 400);
      await untilMusic((m) => m.playing, null, 15000, pg);
      for (let i = 0; i < stubIds.length - 1; i++) { const t = (await musicNow(pg)).trackId; await press(pg, 'n'); await untilMusic((m, id) => m.trackId !== id, t, 15000, pg); }
      const order = (await musicNow(pg)).history;
      await ctx.close();
      return order;
    };
    const opener = REAL_MUSIC ? 'dragged-through-hellfire' : 'stub3';
    const [sessions, opened] = await Promise.all([
      Promise.all([1, 2, 3, 4].map(() => playSession())),
      Promise.all([1, 2, 3, 4].map(() => playSession({ tracksJson: { version: 1, first: opener, tracks: stubTracks } }))),
    ]);
    for (const order of sessions) assert.deepEqual([...order].sort(), REAL_MUSIC ? [...order].sort() : stubIds, 'each session plays every track once');
    assert.ok(new Set(sessions.map((o) => o.join())).size >= 2, `four fresh sessions gave the same order: ${sessions[0]}`);
    if (REAL_MUSIC) assert.ok(sessions.every((o) => o[0] === opener), `every session opens with ${opener}: ${sessions.map((o) => o[0])}`);
    else assert.ok(new Set(sessions.map((o) => o[0])).size >= 2, 'with no first track named, the first track varies between sessions');
    for (const order of opened) assert.equal(order[0], opener, `a named first track opens the session: ${order}`);
    if (!REAL_MUSIC) assert.ok(new Set(opened.map((o) => o[1])).size >= 2, `after the first track the shuffle varies: ${opened.map((o) => o.join('>')).join(' | ')}`);
    log(`ok  fresh sessions shuffle differently (${sessions.map((o) => o.join('>')).join(' | ')})`);
    log(`ok  a named first track opens every session, then the shuffle takes over (${opened.map((o) => o.join('>')).join(' | ')})`);
  }

  if (part === 'credits') {
    await untilMusic((m) => m.status === 'ready');
    const tracks = await page.evaluate(() => window.game.scene.getScene('play').music.tracks);
    assert.ok(tracks.length >= 1);
    if (!REAL_MUSIC) assert.deepEqual(tracks.map((t) => t.id), stubIds);
    // What the credits screen shows: its own texts only (the HUD underneath keeps drawing).
    const creditTexts = () => page.evaluate(() => window.game.scene.getScene('hud').children.list
      .filter((o) => o.type === 'Text' && o.visible && o.depth >= 1000)
      .map((o) => { const b = o.getBounds(); return { text: o.text, x: b.x, y: b.y, width: b.width, height: b.height }; }));
    const checkCredits = async (when) => {
      const all = await creditTexts();
      for (const [i, t] of all.entries()) {
        assert.ok(t.x >= 0 && t.y >= 0 && t.x + t.width <= 1280 && t.y + t.height <= 720, `${when}: "${t.text}" is cut off`);
        for (const u of all.slice(i + 1)) assert.ok(t.x + t.width <= u.x || u.x + u.width <= t.x || t.y + t.height <= u.y || u.y + u.height <= t.y, `${when}: "${t.text}" overlaps "${u.text}"`);
      }
      return all.map((t) => t.text);
    };
    const creditsOpen = () => page.evaluate(() => window.game.scene.getScene('play').screens.top === 'credits');
    const untilCredits = (open) => page.waitForFunction((o) => (window.game.scene.getScene('play').screens.top === 'credits') === o, open, { timeout: 5000 });
    const pageNumber = async () => Number(/Page (\d+) of (\d+)/.exec((await creditTexts()).map((t) => t.text).join('\n'))?.[1]);
    const pageCount = async () => Number(/Page (\d+) of (\d+)/.exec((await creditTexts()).map((t) => t.text).join('\n'))?.[2]);
    const everything = () => page.evaluate(() => {
      const p = window.game.scene.getScene('play');
      return { ...JSON.parse(JSON.stringify(p.run)), paused: p.paused, speed: p.speed, muted: p.sfx.muted, music: p.music.snapshot().enabled };
    });

    // 1. A tower with two floors, then the C key opens the screen over the build phase
    await card('pizza'); await until((r) => r.floors.length === 1);
    await card('laundry'); await until((r) => r.floors.length === 2);
    await page.waitForTimeout(400);
    await pointAway();
    const before = await everything();
    await page.keyboard.press('c');
    await untilCredits(true);
    const flags = await page.evaluate(() => { const p = window.game.scene.getScene('play'); return p.paused; });
    assert.equal(flags, true, 'the game stands still behind the credits');
    // Every track is listed, with title, artist, licence and source, across the pages
    const seen = new Set();
    const total = await pageCount();
    assert.ok(total >= 2, 'music pages plus the sound and art page');
    let sfxPage = '';
    for (let i = 0; i < total; i++) {
      assert.equal(await pageNumber(), i + 1);
      const lines = await checkCredits(`credits page ${i + 1}`);
      for (const l of lines) seen.add(l);
      if (i === 0) await shot('40-credits-1');
      if (i === total - 1) { sfxPage = lines.join('\n'); await shot('41-credits-last'); }
      await page.keyboard.press('ArrowRight');
    }
    assert.equal(await pageNumber(), 1, 'the pages wrap round');
    for (const t of tracks) {
      for (const [what, value] of [['title', t.title], ['artist', t.artist], ['licence', t.license], ['source', t.sourceUrl]]) {
        assert.ok([...seen].some((l) => l.includes(value)), `credits list the ${what} of ${t.id}: ${value}`);
      }
    }
    assert.ok(/Stable Audio/.test(sfxPage) && /Pixelorama/.test(sfxPage), 'sound effects and art tools are credited');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await pageNumber(), total, 'Prev goes back round to the last page');
    log(`ok  credits list all ${tracks.length} tracks (title, artist, licence, source) over ${total} pages, plus sound effects and art`);

    // 2. Clicks and keys on the screen reach nothing underneath
    const spots = [[174, 664], [419, 664], [664, 664], [909, 664], [960, 664], [640, 500], [640, 560], [820, 560], [820, floorY(0)], [880, floorY(1)], [486, 538], [640, 100], [60, 60], [1220, 670]];
    for (const [x, y] of spots) { await click(x, y); await page.waitForTimeout(40); }
    await page.mouse.wheel(0, 300);
    for (const k of ['r', 'p', 'f', 'u', 'x', 'e', 'q', '1', '2', '3', '4', 'w', 's', 'ArrowUp']) await page.keyboard.press(k);
    await page.waitForTimeout(600);
    assert.equal(await creditsOpen(), true, 'clicking inside the screen does not close it');
    assert.deepEqual({ ...(await everything()), paused: false }, before, 'nothing underneath reacted (the game is held paused meanwhile)');
    log('ok  clicks and keys on the credits screen change nothing underneath');

    // 3. Closing: by C, by Esc, by the button, by a click outside, each leaving the game as it was
    await page.keyboard.press('c'); await untilCredits(false);
    assert.deepEqual(await everything(), before);
    await page.keyboard.press('c'); await untilCredits(true);
    await page.keyboard.press('Escape'); await untilCredits(false);
    assert.deepEqual(await everything(), before);
    // The button on the HUD
    const byMenu = async () => { await click(1234, 28); await untilTop('menu'); const cb = (await texts()).find((t) => t.text === 'Credits'); await click(cb.x + cb.width / 2, cb.y + cb.height / 2); };
    await byMenu();
    await untilCredits(true);
    const closeBtn = (await creditTexts()).find((t) => t.text.includes('Close'));
    await click(closeBtn.x + closeBtn.width / 2, closeBtn.y + closeBtn.height / 2);
    await untilTop('menu'); // back to the screen it was opened from
    await page.keyboard.press('Escape'); await untilTop(null);
    await page.waitForTimeout(250);
    assert.deepEqual(await everything(), before, 'Close button');
    // A click on the dark margin closes it, and must not reach the HUD button or build card under that spot
    for (const [x, y, what] of [[30, 700, 'the Pizzeria card'], [1255, 27, 'Menu'], [1164, 27, 'Speed'], [1066, 27, 'Music'], [40, 120, 'the wave board']]) {
      await page.keyboard.press('c'); await untilCredits(true);
      await click(x, y);
      await untilCredits(false);
      await page.waitForTimeout(300);
      assert.deepEqual(await everything(), before, `the closing click did not fall through to ${what}`);
    }
    // And the click that opened it did not close it again (opened by the button above, still open for a moment)
    await byMenu();
    await page.waitForTimeout(400);
    assert.equal(await creditsOpen(), true, 'opening with a click leaves it open');
    await page.keyboard.press('Escape'); await untilTop('menu');
    await page.keyboard.press('Escape'); await untilTop(null);
    log('ok  C, Esc, Close and a click outside all close it; nothing underneath reacts');

    // 4. In a fight it holds the fight, and gives it back in the same state
    await page.keyboard.press('Space');
    await until((r) => r.phase === 'fight');
    await until((r) => r.enemies.length > 0);
    const w1 = (await state()).waveTime;
    await page.keyboard.press('c'); await untilCredits(true);
    await page.waitForTimeout(500);
    const frozenAt = (await state()).waveTime;
    await page.waitForTimeout(400);
    assert.equal((await state()).waveTime, frozenAt, 'the fight is frozen behind the credits');
    assert.ok(frozenAt >= w1);
    for (const [x, y] of [[640, floorY(0)], [600, floorY(1)]]) await click(x, y);
    await page.waitForTimeout(100);
    assert.equal((await state()).elevator.target, 0, 'no ride from a click on the screen');
    await page.keyboard.press('Escape'); await untilCredits(false);
    await until((r, p) => !p.paused);
    await until((r, _p, t) => r.waveTime > t + 0.3, frozenAt);
    // Already paused before: stays paused after
    await page.keyboard.press('p'); await until((r, p) => p.paused);
    await page.keyboard.press('c'); await untilCredits(true);
    await page.keyboard.press('c'); await untilCredits(false);
    assert.equal((await state()).paused, true, 'a paused game is still paused after the credits');
    await page.keyboard.press('p'); await until((r, p) => !p.paused);
    await page.keyboard.press('c'); await untilCredits(true);
    await page.keyboard.press('r'); await page.keyboard.press('r');
    await page.waitForTimeout(200);
    assert.equal((await state()).floors.length, 2, 'R on the credits screen does not restart');
    await page.keyboard.press('c'); await untilCredits(false);
    log('ok  credits freeze a fight and return it intact; paused stays paused; R and P do nothing on it');

    // 5. No music installed: the screen still opens with the sound and art credits
    // 6. Small window
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.waitForTimeout(300);
    await page.keyboard.press('c'); await untilCredits(true);
    await checkCredits('credits small');
    await shot('42-credits-1024');
    await page.keyboard.press('ArrowLeft');
    await checkCredits('credits small, last page');
    await shot('43-credits-last-1024');
    await page.keyboard.press('Escape'); await untilCredits(false);
    log('ok  credits fit at 1024x600');

    if (!REAL_MUSIC) {
      const { ctx, pg, errors } = await freshPage({ tracksJson: null });
      await untilMusic((m) => m.status === 'none', null, 15000, pg);
      await press(pg, 'c');
      await pg.waitForFunction(() => window.game.scene.getScene('play').screens.top === 'credits', null, { timeout: 5000 });
      const lines = await pg.evaluate(() => window.game.scene.getScene('hud').children.list.filter((o) => o.type === 'Text' && o.depth >= 1000).map((o) => o.text));
      assert.ok(lines.some((l) => l.includes('Stable Audio')) && lines.some((l) => l.includes('Page 1 of 1')), 'sound and art credits without music');
      await press(pg, 'Escape');
      assert.deepEqual(errors, []);
      await ctx.close();
      log('ok  credits still open with no music installed');
    }
  }

  if (part === 'screens') {
    const p = (fn) => page.evaluate(fn);
    const key = async (...ks) => { for (const k of ks) { await page.keyboard.press(k); await page.waitForTimeout(40); } };
    const focus = () => p(() => window.game.scene.getScene('play').screens.focus);
    // Title: game keys do nothing here, and the HUD is hidden
    await untilTop('title');
    await checkLayout('title');
    await shot('50-title');
    await key('1', '2', 'Escape', 'r', 'p', 'u', 'x');
    assert.deepEqual([await top(), (await state()).floors.length], ['title', 0]);
    assert.equal(await p(() => window.game.scene.getScene('hud').children.list.filter((o) => o.type === 'Text' && o.visible && o.depth < 1000).length), 0, 'no HUD text under the title');
    // Settings by keyboard alone, every control, and back to the button it was opened from
    await key('ArrowDown', 'Enter');
    await untilTop('settings');
    await checkLayout('settings');
    await shot('51-settings');
    const sound = () => p(() => { const { sfx, music } = window.game.scene.getScene('play'); return { music: music.enabled, vol: music.step, muted: sfx.muted, sfx: sfx.step, reduce: window.game.scene.getScene('play').reduceMotion, real: window.game.sound.volume }; });
    assert.deepEqual(await sound(), { music: true, vol: 5, muted: false, sfx: 10, reduce: false, real: 1 });
    await key('Enter', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowRight');
    let now = await sound();
    assert.deepEqual([now.music, now.vol, now.muted, now.sfx, now.reduce], [false, 7, true, 7, true]);
    assert.ok(Math.abs(now.real - 0.49) < 0.01, `effects volume reaches the sound system: ${now.real}`);
    for (const want of ['Off', 'Muted']) await untilShowing(want);
    await untilShowing('On', 1, true);
    await key('ArrowLeft');
    assert.equal((await sound()).reduce, false, 'the arrow turns reduce motion back off');
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp'); // the focus wraps round and never gets lost
    assert.equal(await focus(), (4 + 7 * 2 - 12) % 7);
    // The same controls with the mouse: the arrows, and a click on the volume bar
    const right = 936 - 27, left = 936 - 291, row = (i) => 222 + i * 54;
    await click(right, row(0)); await click(left, row(2)); await click(right, row(4));
    await click(674 + 16 * 3 - 8, row(1)); await click(674 + 16 * 10 - 8, row(3));
    now = await sound();
    assert.deepEqual([now.music, now.vol, now.muted, now.sfx, now.reduce], [true, 3, false, 10, true]);
    await page.reload();
    await ready();
    now = await sound();
    assert.deepEqual([now.music, now.vol, now.muted, now.sfx, now.reduce], [true, 3, false, 10, true], 'settings survive a reload');
    await key('ArrowDown', 'Enter'); await untilTop('settings');
    await key('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowLeft'); // put reduce motion back for the rest of the run
    assert.equal((await sound()).reduce, false);
    await key('Escape'); await untilTop('title');
    assert.equal(await focus(), 1, 'back on the Settings button');
    log('ok  title and settings work by keyboard alone and by mouse, and settings are remembered');

    // Play by mouse, then the pause menu
    await click(640, 354);
    await untilTop('modes');
    await click(640, 425); // Classic
    await untilTop(null);
    await page.waitForTimeout(250);
    await key('1', '2');
    await startWave();
    await until((r) => r.enemies.length > 0);
    await key('Escape');
    await untilTop('menu');
    const t = (await state()).waveTime;
    await checkLayout('menu');
    await shot('52-menu');
    await page.waitForTimeout(300);
    assert.equal((await state()).waveTime, t, 'the menu freezes the fight');
    // A double-click on Resume must not also ride to the floor behind it
    const before = (await state()).elevator.target;
    await page.mouse.dblclick(430, 224);
    await untilTop(null);
    await page.waitForTimeout(100);
    assert.equal((await state()).elevator.target, before);
    // Restart and Quit both ask, and the safe answer is the first one
    for (const [downs, id] of [[3, 'restart'], [4, 'quit']]) {
      await key('Escape'); await untilTop('menu');
      await key(...Array(downs).fill('ArrowDown'), 'Enter');
      await untilTop(id);
      await checkLayout(id);
      await key('Enter');
      await untilTop('menu');
      assert.equal(await focus(), downs, 'back on the button that asked');
      await key('Escape'); await untilTop(null);
      assert.equal((await state()).floors.length, 2);
    }
    await shot('53-back-in-fight');
    await key('r'); await untilTop('restart'); await shot('54-confirm'); await key('Escape'); await untilTop(null);
    await key('Escape'); await untilTop('menu');
    await key('ArrowUp', 'Enter'); await untilTop('quit');
    await key('ArrowRight', 'Enter'); await untilTop('title');
    assert.deepEqual([(await state()).floors.length, (await state()).phase], [0, 'build'], 'quitting ends the run');
    // With nothing to lose, R and Quit do not ask
    await key('ArrowUp', 'ArrowUp', 'ArrowUp');
    await key('Enter'); await untilTop('modes'); await key('ArrowDown', 'ArrowDown', 'Enter'); await untilTop(null); // Play, then Classic
    await key('Escape'); await untilTop('menu'); await key('ArrowUp', 'Enter'); await untilTop('title');
    log('ok  menu, restart and quit by keyboard; a running game is never lost without a yes');

    // Best run: kept over a reload, "New best!" only when it is one
    const finish = async (won, hp) => {
      await untilTop(null);
      await page.evaluate(([w, h]) => { const { run } = window.game.scene.getScene('play'); run.phase = w ? 'won' : 'lost'; run.hp = h; run.wave = w ? 4 : 2; }, [won, hp]);
      await page.keyboard.press('Escape');
      assert.notEqual(await top(), 'menu', 'no pause menu over a finished run');
      assert.equal(await top(), null, 'still waiting for the results');
      await page.keyboard.press('r');
      assert.equal((await state()).phase, won ? 'won' : 'lost', 'R before the results show does not throw them away');
      await untilTop('end');
      await page.waitForTimeout(1100);
    };
    const playClassic = async () => { await key('Enter'); await untilTop('modes'); await key('ArrowDown', 'ArrowDown', 'Enter'); };
    await playClassic();
    await finish(true, 12);
    await untilShowing('New best!'); await untilShowing('Won with 12/20 health');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('floored-best')).hp), 12, 'the best run is saved');
    await key('c'); await untilTop('credits'); await key('Escape'); await untilTop('end');
    await untilShowing('New best!'); // still, after a look at the credits
    await key('Escape'); assert.equal(await top(), 'end', 'Esc does not close the results');
    await key('r'); await finish(false, 0);
    await untilShowing('New best!', 0); await untilShowing('Won with 12/20 health');
    await page.reload(); await ready(); await playClassic(); await finish(true, 15);
    await untilShowing('New best!'); await untilShowing('Won with 15/20 health');
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(300);
    await shot('55-end-1920');
    await key('ArrowDown', 'Enter'); await untilTop('title');
    await shot('56-title-1920');
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.waitForTimeout(300);
    await shot('57-title-1024');
    log('ok  best run is kept and only beaten by a better one');

    // Other keyboard layouts: the French 1 key types "&", the Russian W key types "ц"
    await playClassic(); await untilTop(null); await page.waitForTimeout(250);
    const typed = (k, keyCode) => page.evaluate((init) => {
      for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { ...init, bubbles: true, cancelable: true }));
    }, { key: k, keyCode });
    await typed('&', 49); await until((r) => r.floors.length === 1);
    await typed('é', 50); await until((r) => r.floors.length === 2);
    assert.equal((await state()).elevator.target, 0);
    await typed('ц', 87); await until((r) => r.elevator.target === 1);
    log('ok  shortcuts work on French and Russian layouts');
  }

  if (part === 'tips') {
    const tip = { build: 'Pick a shop', start: 'Start the wave', ride: 'press W and S, to ride', manage: 'upgrade, move or sell it', second: 'Build a second shop' };
    const only = async (id) => { for (const [k, text] of Object.entries(tip)) await untilShowing(text, k === id ? 1 : 0); await checkLayout(`tip ${id}`); };
    await only('build');
    await shot('60-tip-build');
    await card('laundry'); await until((r) => r.floors.length === 1);
    await only('second');
    // The mouse is still on the card it bought: its sign stays down until the mouse moves, and then no tip lies under it
    await untilShowing('If built as', 0);
    await page.mouse.move(CARD.x + FLOOR_KINDS.indexOf('pizza') * CARD.step + 100, 660); await untilShowing('If built as'); await only('second');
    await page.mouse.move(CARD.x + 3 * CARD.step + 100, 660); await untilShowing('Hits flyers only'); await only(null);
    await page.mouse.move(5, 300); await untilShowing('If built as', 0); await only('second');
    await card('pizza'); await until((r) => r.floors.length === 2);
    await only('start');
    await startWave();
    await only('ride');
    await shot('61-tip-ride');
    await page.keyboard.press('w');
    await only(null);
    await page.keyboard.press('s');
    await fastClock();
    await until((r) => r.phase === 'build' && r.wave === 1, null, 60000);
    await only('manage');
    await shot('62-tip-manage');
    await pick(0);
    await only(null);
    await page.reload(); await ready(); await enter();
    await page.waitForTimeout(200);
    await only(null);
    log('ok  five tips, each gone once done, and none after a reload');
    // Settings brings them back; Skip tips ends them all
    await page.keyboard.press('Escape'); await untilTop('menu');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await untilTop('settings');
    await click(487, 510);
    await untilShowing('Tips are back on');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await untilTop(null);
    await page.waitForTimeout(250);
    await only('build');
    await click(24 + 440 - 48, 520 + 28);
    await only(null);
    await card('pizza'); await until((r) => r.floors.length === 1);
    await only(null);
    await startWave();
    await page.waitForTimeout(150);
    await only(null);
    log('ok  tips can be brought back and skipped');
  }

  if (part === 'recorder') {
    const button = page.locator('#playtest-log-button'), panel = page.locator('#playtest-log');
    assert.equal(await button.isVisible(), false, 'the log button stays away mid-game');
    await card('laundry'); await until((r) => r.floors.length === 1);
    await card('pizza'); await until((r) => r.floors.length === 2);
    await startWave();
    await page.waitForTimeout(400);
    await page.keyboard.press('w'); await until((r) => r.stats.rides === 1);
    await page.waitForTimeout(300);
    await page.keyboard.press('s'); await until((r) => r.stats.rides === 2);
    assert.equal(await button.isVisible(), false, 'the log button stays away mid-fight');
    await page.keyboard.press('Escape'); await untilTop('menu');
    await button.waitFor({ state: 'visible', timeout: 2000 });
    await button.click();
    assert.equal(await top(), 'menu', 'pressing the log button leaves the pause menu up');
    const text = await panel.locator('textarea').inputValue();
    for (const line of ['Run 1 started: Classic', 'Built the first floor: Laundromat', 'Pressed Start wave for the first time', 'First elevator ride', '(the ride tip was up)', 'Rode again with no tip on show', 'Opened the pause menu', 'rides 2 (1 with no tip on show)', 'desktop layout']) {
      assert.ok(text.includes(line), `the log says "${line}":\n${text}`);
    }
    // Keys typed in the panel stay there: Escape would close the pause menu underneath.
    await panel.locator('textarea').press('Escape');
    await page.waitForTimeout(150);
    assert.equal(await top(), 'menu', 'a key in the log panel did not reach the game');
    await shot('70-playtest-log');
    await panel.getByRole('button', { name: 'Close' }).click();
    assert.equal(await panel.isVisible(), false);
    await button.waitFor({ state: 'visible', timeout: 2000 });
    await page.keyboard.press('Escape'); await untilTop(null);
    await button.waitFor({ state: 'hidden', timeout: 2000 });
    log('ok  the playtest log notes the sheet\'s moments and shows only on the pause menu and results');
    const plain = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await plain.goto(server.resolvedUrls.local[0]); await ready(plain);
    await plain.waitForTimeout(500);
    assert.equal(await plain.locator('#playtest-log-button').count(), 0, 'no recorder without ?playtest');
    await plain.close();
    log('ok  no recorder without ?playtest');
  }

  assert.deepEqual(problems, []);
  log('ok  no browser errors');
} catch (e) {
  console.error('FAILED', e.message, problems, (e.stack ?? '').split('\n').filter((l) => l.includes('playtest.mjs')).slice(0, 2).join(' '));
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
