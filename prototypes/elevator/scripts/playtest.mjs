// Plays the real game in Chromium through clicks and key presses. Game state is only ever read;
// the one thing set directly is the clock speed, so whole runs finish quickly.
// Usage: npm run playtest [controls|lose|win|small]   (no argument runs all four at once)
// Screenshots and reports go to playtest-out/.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { bestFloor } from '../src/sim/bots.ts';
import { FLOOR_KINDS, FLOORS, START_GOLD, TOWER_HP } from '../src/sim/config.ts';
import { SOUNDS } from '../src/scenes/audio.ts';

const PARTS = ['controls', 'lose', 'win', 'small'];
const part = process.argv[2];
if (!part) {
  const codes = await Promise.all(PARTS.map((p) => new Promise((done) =>
    spawn(process.execPath, [fileURLToPath(import.meta.url), p], { stdio: 'inherit' }).on('close', done))));
  process.exit(codes.some((c) => c !== 0) ? 1 : 0);
}
assert.ok(PARTS.includes(part), `unknown part ${part}`);

const OUT = 'playtest-out';
mkdirSync(OUT, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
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

  const fastClock = () => page.evaluate(() => { window.game.scene.getScene('play').speed = 4; });
  const playOut = async (onBuild, onFight) => {
    for (const t0 = Date.now(); Date.now() - t0 < 120_000;) {
      const r = await state();
      if (r.phase === 'won' || r.phase === 'lost') return r;
      if (r.phase === 'build') await onBuild(r); else await onFight(r);
    }
    throw new Error('run did not finish');
  };
  const startWave = async () => { await page.keyboard.press('Space'); await until((r) => r.phase !== 'build'); };
  let s, a;

  if (part === 'controls') {
  // 1. Opening
  s = await state();
  assert.equal(s.gold, START_GOLD);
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
  log('ok  all sounds loaded, M mutes and unmutes');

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
  await page.waitForTimeout(400);
  assert.equal((await state()).waveTime, frozen, 'pause must stop time');
  await shot('04-paused');
  await page.keyboard.press('p');
  await until((r, p) => !p.paused);
  await page.keyboard.press('f');
  await until((r, p) => p.speed === 2);
  log('ok  pause and 2x speed');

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
    await startWave();
  }, async (r) => {
    if (r.wave !== shotWave && r.waveTime > (r.wave === 4 ? 32 : 18)) { shotWave = r.wave; await shot(`07-fight-wave${r.wave + 1}`); }
    if (r.elevator.pos === r.elevator.target) {
      const gap = bestFloor(r) - r.elevator.target;
      for (let i = 0; i < Math.abs(gap); i++) await page.keyboard.press(gap > 0 ? 'w' : 's');
    }
    await page.waitForTimeout(40);
  });
  await page.waitForTimeout(200);
  await shot('08-end');
  assert.equal(won.phase, 'won');
  a = await audio();
  for (const n of SOUNDS) assert.ok(a.played[n] > 0, `${n} never played during a full win`);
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
  await card('bowling');
  await until((r) => r.floors.length === 1);
  await card('pizza');
  await until((r) => r.floors.length === 2);
  await page.waitForTimeout(100);
  await shot('09-small-build');
  await page.keyboard.press('Space');
  await until((r) => r.enemies.some((e) => e.dist < 250));
  await shot('10-small-fight');
  log('ok  1024x600, controls still line up');
  }

  assert.deepEqual(problems, []);
  log('ok  no browser errors');
} catch (e) {
  console.error('FAILED', e.message, problems);
  process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
