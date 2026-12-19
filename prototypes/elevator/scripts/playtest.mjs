// Plays the real game in Chromium through clicks and key presses. Game state is only ever read;
// the one thing set directly is the clock speed, so whole runs finish quickly.
// Usage: npm run playtest [controls|sell|upgrade|shift|lose|win|small]   (no argument runs them all at once)
// Screenshots and reports go to playtest-out/.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { ART } from '../src/art/manifest.ts';
import { bestFloor } from '../src/sim/bots.ts';
import { FLOOR_KINDS, FLOORS, MAX_FLOORS, MAX_TIER, SELL_REFUND, START_GOLD, TOWER_HP, UPGRADE_COST_SHARE } from '../src/sim/config.ts';
import { CUES, PIGEON_SETS, SOUNDS } from '../src/scenes/audio.ts';
import { floorY, SELL_X, UPGRADE_X } from '../src/scenes/layout.ts';

const PARTS = ['controls', 'sell', 'upgrade', 'shift', 'lose', 'win', 'small'];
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
  page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.game?.scene.isActive('play') && window.game.scene.isActive('hud'));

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
  const card = (kind) => click(24 + FLOOR_KINDS.indexOf(kind) * 245 + 150, 664);

  const sellButton = (level) => click(SELL_X + 30, floorY(level));
  const upgradeButton = (level) => click(UPGRADE_X + 30, floorY(level));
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
  // What the HUD shows right now: text and where it is. Skips the end-of-run panel.
  const texts = () => page.evaluate(() => window.game.scene.getScene('hud').children.list
    .filter((o) => o.type === 'Text' && o.visible && o.text)
    .map((o) => { const { x, y, width, height } = o.getBounds(); return { text: o.text, x, y, width, height }; }));
  const showing = async (part) => (await texts()).filter((t) => t.text.includes(part)).length;
  const untilShowing = (part, count = 1, atStart = false) => page.waitForFunction(([p, n, start]) => window.game.scene.getScene('hud').children.list
    .filter((o) => o.type === 'Text' && o.visible && (start ? o.text.startsWith(p) : o.text.includes(p))).length === n, [part, count, atStart], { timeout: 5000 });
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
  const pigeonSet = () => page.evaluate(() => window.game.scene.getScene('play').sfx.pigeonSet.id);
  // Step through every pigeon sound once and end on the one we started with.
  const cyclePigeons = async (change, when) => {
    const start = await pigeonSet();
    const seen = [];
    for (const _ of PIGEON_SETS) {
      const before = await pigeonSet();
      await change();
      await page.waitForFunction((b) => window.game.scene.getScene('play').sfx.pigeonSet.id !== b, before, { timeout: 5000 });
      const now = await pigeonSet();
      seen.push(now);
      await untilShowing(`Pigeon: ${PIGEON_SETS.find((p) => p.id === now).label}`);
      await checkLayout(`${when}, pigeon ${now}`);
    }
    assert.deepEqual([...seen].sort(), PIGEON_SETS.map((p) => p.id).sort(), 'B should reach every pigeon sound');
    assert.equal(await pigeonSet(), start);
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
  const startWave = async () => { await page.keyboard.press('Space'); await until((r) => r.phase !== 'build'); };
  let s, a;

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
  const ready = () => page.waitForFunction(() => window.game?.scene.isActive('play') && window.game.scene.isActive('hud'));
  for (const want of [true, false]) {
    await page.keyboard.press('m');
    await muted(want);
    await page.reload();
    await ready();
    await page.mouse.click(5, 400); // browsers only start audio after a first input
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
  for (const k of ['m', 'b', '1']) await blocked.keyboard.press(k);
  await blocked.waitForFunction(() => window.game.scene.getScene('play').run.floors.length === 1);
  assert.deepEqual(crashes, [], 'no errors with storage blocked');
  await blocked.close();
  log('ok  all sounds loaded, M mutes and unmutes, remembered after a reload, works without storage');
  assert.ok(PIGEON_SETS.length > 1);
  await cyclePigeons(() => page.keyboard.press('b'), 'opening');
  const pb = (await texts()).find((t) => t.text.includes('Pigeon:'));
  await cyclePigeons(() => click(pb.x + pb.width / 2, pb.y + pb.height / 2), 'opening');
  assert.ok((await audio()).played.shot_pigeon >= PIGEON_SETS.length, 'switching plays the new sound once');
  log('ok  B and its button step through every pigeon sound');

  // 2. Build by clicking cards, swap, then start
  await card('pizza');
  await until((r) => r.floors.length === 1);
  await card('laundry');
  await until((r) => r.floors.length === 2);
  s = await state();
  assert.equal(s.gold, START_GOLD - FLOORS.pizza.cost - FLOORS.laundry.cost);
  await click(530 - 44, 604 - 66);
  await until((r) => r.floors[0].kind === 'laundry');
  await shot('02-built');
  await page.keyboard.press('Space');
  await until((r) => r.phase === 'fight');
  log('ok  build, swap, start');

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
  await cyclePigeons(() => page.keyboard.press('b'), 'paused');
  assert.equal((await state()).waveTime, frozen, 'switching sounds must not unpause');
  await shot('04-paused');
  await page.keyboard.press('p');
  await until((r, p) => !p.paused);
  await page.keyboard.press('f');
  await until((r, p) => p.speed === 2);
  await cyclePigeons(() => page.keyboard.press('b'), 'fight');
  log('ok  pause freezes the picture, 2x speed; pigeon sounds switch while paused and mid-fight');

  // Restart with shots in the air: nothing of the old fight may stay behind
  await until((r, p) => p.children.list.some((o) => o.texture?.key.startsWith('shot_')));
  await page.keyboard.press('r');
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
  await untilShowing('Sell $100', 2);
  await untilShowing('Need $', FLOOR_KINDS.length, true); // the build cards; the Upgrade buttons say it on a second line
  assert.equal(await showing('Full:'), 0, 'short of gold is not the same as full');
  await checkLayout('two new floors');
  let before = await state();
  await sellButton(0);
  await until((r) => r.floors.length === 1);
  s = await state();
  assert.equal(s.gold, before.gold + FLOORS.pizza.cost);
  assert.deepEqual(ids(s), [before.floors[1].id], 'the floor above drops down');
  await page.waitForTimeout(150);
  await shot('11-sold-unfought');
  assert.equal((await audio()).played.kill_pop, 1);
  await card('pizza');
  await until((r) => r.floors.length === 2);
  // The floor above drops under the pointer: a double-click must sell one floor, not both
  await page.waitForTimeout(400);
  await sellButton(0);
  await sellButton(0);
  await until((r) => r.floors.length < 2);
  await page.waitForTimeout(200);
  assert.equal((await state()).floors.length, 1, 'a double-click sells one new floor');
  await card('pizza');
  await until((r) => r.floors.length === 2);
  log('ok  unfought floor sells for a full refund, one per double-click');

  // No selling during a fight, paused or not
  await startWave();
  await untilShowing('Sell $', 0);
  before = await state();
  const tryBoth = async () => {
    for (const level of [0, 0, 1, 1]) { await sellButton(level); await page.waitForTimeout(350); }
    s = await state();
    assert.deepEqual([ids(s), s.gold], [ids(before), before.gold]);
  };
  await tryBoth();
  assert.equal(s.phase, 'fight');
  await page.keyboard.press('p');
  await until((r, p) => p.paused);
  await tryBoth();
  await page.keyboard.press('p');
  await until((r, p) => !p.paused);
  log('ok  nothing sells mid-fight');

  // A floor that fought asks first
  await fastClock();
  await until((r) => r.phase === 'build' && r.wave === 1, null, 60000);
  await untilShowing(`Sell $${refund('laundry')}`, 2);
  before = await state();
  const unsold = async (why) => { s = await state(); assert.deepEqual([ids(s), s.gold], [ids(before), before.gold], why); };
  const sure = `Sure? $${refund('laundry')}`;
  await sellButton(0);
  await untilShowing(sure);
  await checkLayout('confirming');
  await shot('12-confirm');
  await unsold('one click must not sell');
  await pointAway();
  await untilShowing('Sure?', 0);
  await sellButton(0);
  await untilShowing(sure);
  await page.waitForTimeout(1500);
  assert.equal(await showing('Sure?'), 1, 'the confirm should wait a moment');
  await untilShowing('Sure?', 0); // the pointer has not moved: this is the timeout
  await unsold('the confirm ran out');
  await page.mouse.dblclick(SELL_X + 30, floorY(0));
  await untilShowing(sure);
  await page.waitForTimeout(350);
  await unsold('a double-click must not sell');
  await sellButton(1);
  await page.waitForTimeout(150);
  await unsold('the confirm must not carry over to another floor');
  assert.equal(await showing('Sure?'), 1);
  // Building a floor changes the tower, so the next click has to ask again
  await page.keyboard.press(String(FLOOR_KINDS.indexOf('pizza') + 1));
  await until((r) => r.floors.length === 3);
  await untilShowing('Sure?', 0);
  before = await state();
  await page.waitForTimeout(350);
  await sellButton(1);
  await untilShowing(sure);
  await unsold('asks again after the tower changed');
  await pointAway();
  await untilShowing('Sure?', 0);
  log('ok  one click, a double-click, a timeout, leaving and a changed tower never sell');

  await sellButton(0);
  await untilShowing(sure);
  await page.waitForTimeout(350);
  await sellButton(0);
  await until((r) => r.floors.length === 2);
  s = await state();
  assert.equal(s.gold, before.gold + refund('laundry'));
  assert.deepEqual(ids(s), ids(before).slice(1), 'both floors above drop one level');
  await page.waitForTimeout(150);
  await shot('13-sold-fought');
  await page.waitForTimeout(350);
  before = await state();
  await sellButton(0); // the floor that dropped under the pointer
  await untilShowing(sure);
  await unsold('the floor that dropped in must ask for itself');
  await page.keyboard.press('r');
  await until((r) => r.wave === 0 && r.floors.length === 0);
  await untilShowing('Sure?', 0);
  log('ok  fought floor sells for part of its price on the second click');
  }


  if (part === 'upgrade') {
  const cost1 = upCost('pizza', 0), cost2 = upCost('pizza', 1);
  await card('pizza');
  await until((r) => r.floors.length === 1);
  s = await state();
  assert.equal(s.floors[0].tier, 0);
  assert.deepEqual((await marks(0)).badge[0], false, 'a plain floor has no tier plaque');
  await pointAway();
  await untilShowing(`Upgrade $${cost1}  ${'Wider splash'}`);
  await untilShowing(`Sell $${FLOORS.pizza.cost}`);
  await checkLayout('first floor with an upgrade button');
  // Pointing at the floor says what it is now and what the next upgrade does
  await page.mouse.move(600, floorY(0) - 10);
  await untilShowing('tier 0 of 2');
  await untilShowing(`Next upgrade ($${cost1}): Wider splash`);
  await checkLayout('hovering a floor');
  await shot('21-hover-info');
  await pointAway();
  await page.waitForTimeout(350);
  let heard = (await audio()).played;
  let before = await state();
  await upgradeButton(0);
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
  await upgradeButton(0);
  await page.waitForTimeout(200);
  assert.deepEqual([(await state()).gold, (await state()).floors[0].tier], [s.gold, 1], 'cannot upgrade without the gold');
  log('ok  first upgrade: price taken, tier plaque and border drawn, sound and label, hover info, greyed when short');

  // Nothing to buy mid-fight, and a click where the button was does nothing
  await startWave();
  await untilShowing('Upgrade $', 0);
  await upgradeButton(0);
  await page.waitForTimeout(200);
  assert.deepEqual([(await state()).gold, (await state()).floors[0].tier], [s.gold, 1], 'no upgrading mid-fight');
  await page.keyboard.press('p');
  await until((r, p) => p.paused);
  await upgradeButton(0);
  await page.waitForTimeout(200);
  assert.equal((await state()).floors[0].tier, 1, 'no upgrading while paused');
  await page.keyboard.press('p');
  await until((r, p) => !p.paused);

  // Earn the money for the second upgrade by playing, riding to the best floor
  await fastClock();
  const earn = async (enough) => {
    for (const t0 = Date.now(); Date.now() - t0 < 120_000;) {
      const r = await state();
      assert.ok(r.phase === 'build' || r.phase === 'fight', `run ended early: ${r.phase}`);
      if (r.phase === 'build') { if (enough(r)) return r; await startWave(); continue; }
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
  await page.waitForTimeout(400);
  await untilShowing(`Upgrade $${cost2}`);
  before = await state();
  heard = (await audio()).played;
  await upgradeButton(0);
  await until((r) => r.floors[0].tier === 2);
  s = await state();
  assert.equal(s.gold, before.gold - cost2);
  assert.deepEqual((await marks(0)).border[0], true);
  assert.ok((await marks(0)).border[1] >= 1, 'tier 2 has its own, gold border');
  assert.ok((await marks(0)).badge[1] >= 1, 'tier 2 has its own plaque');
  assert.ok((await audio()).played.overcharge_start > (heard.overcharge_start ?? 0), 'the last tier has the bigger sound');
  await page.waitForTimeout(150);
  await shot('23-upgraded-twice');
  // A third upgrade does not exist: the button is gone and a click there does nothing
  await page.waitForTimeout(400);
  await untilShowing('Upgrade $', 0);
  await upgradeButton(0);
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
  await click(530 - 44, 604 - 66);
  await until((r) => r.floors[0].kind === 'laundry');
  s = await state();
  assert.deepEqual(s.floors.map((f) => [f.kind, f.tier]), [['laundry', 0], ['pizza', MAX_TIER]], 'tier belongs to the floor, not the slot');
  assert.equal((await marks(0)).badge[0], false);
  assert.equal((await marks(1)).border[0], true);
  await pointAway();
  await untilShowing('Upgrade $');
  await checkLayout('after a swap');
  await shot('24-swapped');
  log('ok  a swap carries the upgrade with its floor');

  // Selling the upgraded floor refunds the upgrades too (70% for a floor that fought)
  before = await state();
  const worth = Math.floor(paidFor('pizza', MAX_TIER) * SELL_REFUND + 1e-9);
  await sellButton(1);
  await untilShowing(`Sure? $${worth}`);
  await page.waitForTimeout(350);
  await sellButton(1);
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
  await page.waitForTimeout(400);
  await untilShowing(`Upgrade $${upCost('pizza', 0)}`, 2, true);
  await sellButton(0);
  await untilShowing(sure);
  await page.waitForTimeout(350);
  await sellButton(0);
  await upgradeButton(0); // straight away: the laundromat has just dropped under this button
  await page.waitForTimeout(100);
  await until((r) => r.floors.length === 1);
  before = await state();
  await page.waitForTimeout(150);
  s = await state();
  assert.deepEqual([s.floors[0].kind, s.floors[0].tier, s.gold], ['laundry', 0, before.gold], 'a click meant for the sold floor must not upgrade the one that dropped');
  assert.equal(before.gold >= upCost('laundry', 0), true, 'it could have afforded it, so only the guard stopped it');
  // The guard is short: a little later the same button works
  await page.waitForTimeout(450);
  await upgradeButton(0);
  await until((r) => r.floors[0].tier === 1);
  assert.equal((await state()).gold, before.gold - upCost('laundry', 0));
  log('ok  an upgrade click right after a sale is ignored, then the button works again');

  // The effect of that upgrade is still on screen. Start the wave and pause: it must freeze, then finish later.
  await page.keyboard.press('Space');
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
  await page.waitForTimeout(200);
  await shot('05-lost');
  a = await audio();
  assert.ok(a.played.door_hit > 0, 'enemies reached the door: the door sound should have played');
  assert.ok(a.played.shot_laundry > 0 && a.played.shot_pizza > 0, 'floors fired');
  log(`ok  lost on wave ${lost.wave + 1} without riding; sounds played: ${JSON.stringify(a.played)}`);

  // 6. Restart in the same tab
  await page.keyboard.press('r');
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
      await untilShowing('Full: sell a floor first', FLOOR_KINDS.length);
      await untilShowing('Tower full: sell a floor to make room.');
      await checkLayout('full tower');
      await shot('14-full-tower');
      assert.ok(full.gold >= FLOORS.bowling.cost, 'rich enough to build, so only the full tower is in the way');
      await card('bowling');
      await page.waitForTimeout(150);
      assert.equal((await state()).floors.length, MAX_FLOORS);
      await sellButton(4);
      await untilShowing(`Sure? $${refund('pizza')}`);
      await page.waitForTimeout(350);
      await sellButton(4);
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
  await page.waitForTimeout(200);
  await shot('08-end');
  assert.equal(won.phase, 'won');
  assert.ok(traded, 'sold and rebuilt before the last wave');
  a = await audio();
  for (const n of CUES) assert.ok(a.played[n] > 0, `${n} never played during a full win`);
  log(`ok  won with ${won.hp}/${TOWER_HP} health, ${won.stats.rides} rides; every sound played: ${JSON.stringify(a.played)}`);

  writeFileSync(`${OUT}/report.json`, JSON.stringify({ browser: browser.version(), hp: won.hp, ...won.stats }, null, 2));
  // Restart by clicking the end-screen button
  await click(640, 460);
  await until((r) => r.phase === 'build' && r.wave === 0);
  log('ok  end-screen button restarts');
  }

  if (part === 'small') {
  // 8. Small laptop window
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.waitForTimeout(300);
  await card('pigeon');
  await until((r) => r.floors.length === 1);
  await page.waitForTimeout(400);
  await upgradeButton(0);
  await until((r) => r.floors[0].tier === 1);
  await card('pigeon');
  await until((r) => r.floors.length === 2);
  await page.waitForTimeout(1500); // the upgrade burst is over
  await pointAway();
  await checkLayout('small');
  assert.equal((await marks(0)).badge[0], true);
  await page.mouse.move(600 * 1024 / 1280, floorY(1) * 600 / 720);
  await untilShowing('tier 0 of 2');
  await checkLayout('small, hovering');
  await shot('26-small-hover');
  await pointAway();
  await shot('09-small-build');
  await page.keyboard.press('Space');
  await until((r) => r.enemies.some((e) => e.dist < 250));
  await shot('10-small-fight');
  log('ok  1024x600, controls still line up');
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
