// Film strips of a real fight, stepped frame by frame, for judging movement.
// Usage: node scripts/art-motion.mjs      Output: playtest-out/art/motion-*.png
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const OUT = `${root}playtest-out/art/`;
mkdirSync(OUT, { recursive: true });
const server = await createServer({ root, logLevel: 'error', cacheDir: `${OUT}.vite`, server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader', '--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.game?.scene.isActive('play') && window.game.scene.isActive('hud'));
  await page.evaluate(() => {
    const { game } = window;
    game.loop.stop(); // from here on this script turns the crank
    let now = game.loop.time;
    window.crank = (n, ms = 1000 / 60) => { for (let i = 0; i < n; i++) { now += ms; game.step(now, ms); } };
    window.play = game.scene.getScene('play');
  });
  const strips = {};
  const snapStrip = async (name, frames, every, clip, scale = 1) => {
    strips[name] = { clip, scale, shots: [] };
    for (let i = 0; i < frames; i++) {
      await page.evaluate((n) => window.crank(n), every);
      strips[name].shots.push((await page.screenshot({ clip })).toString('base64'));
    }
  };
  const setUp = (wave, floors) => page.evaluate(([w, kinds]) => {
    const { play } = window;
    play.screens.reset(); // the title screen, and the results of the last clip
    play.restart();
    play.run.wave = w;
    play.run.hp = 20;
    play.run.floors = kinds.map((kind, i) => ({ id: 1000 + i, kind, charge: 1, cooldown: 0, tier: 0, damage: 0, kills: 0, fought: false }));
    play.startWave();
  }, [wave, floors]);
  const until = (src) => page.evaluate((s) => {
    const test = new Function('run', 'play', `return ${s}`);
    for (let i = 0; i < 6000 && !test(window.play.run, window.play); i++) window.crank(1);
  }, src);

  await setUp(0, ['pizza']);
  await until('run.enemies.some((e) => e.dist < 440)');
  await snapStrip('walk-goon', 10, 5, { x: 40, y: 520, width: 130, height: 100 }, 2);
  await until("run.enemies.some((e) => e.dist < 200 && e.hp < 30)");
  await snapStrip('pizza', 12, 2, { x: 280, y: 430, width: 280, height: 190 });

  await setUp(1, ['laundry', 'bowling']);
  await until('run.enemies.some((e) => e.dist < 470)');
  await snapStrip('walk-scooter', 10, 3, { x: 1010, y: 520, width: 230, height: 100 }, 1);
  await until("run.enemies.some((e) => e.dist < 240)");
  await snapStrip('zap-and-bowling', 16, 2, { x: 740, y: 430, width: 280, height: 190 });

  await setUp(2, ['laundry']);
  await until('run.enemies.some((e) => e.kind === "mover" && e.dist < 420)');
  await snapStrip('walk-mover', 10, 5, { x: 60, y: 520, width: 130, height: 100 }, 2);
  await until("run.hp < 20");
  await snapStrip('door-hit', 12, 3, { x: 440, y: 470, width: 180, height: 150 });

  await setUp(3, ['bowling', 'pizza', 'pigeon', 'pigeon']);
  await page.evaluate(() => { window.play.run.elevator.target = 2; });
  await until('run.enemies.some((e) => e.kind === "drone" && e.dist < 330)');
  await snapStrip('pigeons-and-overcharge', 15, 2, { x: 160, y: 250, width: 380, height: 170 });

  await setUp(4, ['pizza', 'laundry', 'bowling', 'pigeon', 'pizza', 'laundry']);
  await page.evaluate(() => { window.play.run.elevator.target = 1; });
  await until('run.waveTime > 12 && run.elevator.pos === 1');
  await page.screenshot({ path: `${OUT}motion-wave5-a.png` });
  await until('run.waveTime > 33');
  await page.screenshot({ path: `${OUT}motion-wave5-b.png` });

  for (const [name, { clip, scale, shots }] of Object.entries(strips)) {
    const w = clip.width * scale;
    const columns = Math.min(shots.length, Math.floor(1560 / (w + 4)));
    await page.setViewportSize({ width: columns * (w + 4), height: 400 });
    await page.setContent(`<style>body{margin:0;background:#fff;display:flex;flex-wrap:wrap;align-items:flex-start;align-content:flex-start;gap:4px}img{flex:none;image-rendering:pixelated}</style>${shots.map((s) => `<img width=${w} src="data:image/png;base64,${s}">`).join('')}`);
    await page.screenshot({ path: `${OUT}motion-${name}.png`, fullPage: true });
  }
  if (problems.length) throw new Error(problems.join('\n'));
  console.log(`film strips in ${OUT}`);
} finally {
  await browser.close();
  await server.close();
}
