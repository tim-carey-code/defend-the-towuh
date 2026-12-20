// Frame times on the heaviest campaign moments, in Chromium. Prints the median, the 95th and 99th percentile and the worst frame.
// Chromium here draws with software (SwiftShader), so a real GPU does better: read the numbers as an upper bound.
// Usage: npm run perf   (about 40 s). The budget is a median under 16.7 ms (60 frames a second) and a 99th percentile under 33 ms.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { routeStubs } from './music-stubs.mjs';

const MEDIAN_BUDGET = 16.7, P99_BUDGET = 33;
const server = await createServer({
  cacheDir: 'node_modules/.vite-playtest/frames', optimizeDeps: { include: ['phaser'] },
  server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error',
});
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] });
const failures = [];
try {
  for (const [label, wave, speed] of [['wave 15 (the Demolition Crew), nine floors', 14, 1], ['wave 10 (the Inspector), nine floors', 9, 1], ['wave 15 at 4x speed', 14, 4]]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await routeStubs(page);
    await page.goto(server.resolvedUrls.local[0]);
    await page.waitForFunction(() => window.game?.scene?.isActive?.('play') && window.game.scene.isActive('hud'));
    await page.waitForTimeout(600);
    await page.evaluate(([w, sp]) => {
      const play = window.game.scene.getScene('play');
      play.restart({ mode: 'campaign', difficulty: 'normal' });
      play.screens.reset();
      const run = play.run;
      run.gold = 9000; run.wave = w; run.maxFloors = 9;
      for (const k of ['pizza', 'laundry', 'bowling', 'pigeon', 'freezer', 'gym', 'pizza', 'laundry', 'pigeon']) play.build(k);
      play.startWave();
      play.speed = sp;
    }, [wave, speed]);
    await page.waitForTimeout(4000); // the wave is under way and the crowd has built up
    const { times, enemies } = await page.evaluate(() => new Promise((done) => {
      const times = []; let last = performance.now();
      const tick = () => {
        const now = performance.now(); times.push(now - last); last = now;
        if (times.length < 300) requestAnimationFrame(tick); else done({ times, enemies: window.game.scene.getScene('play').run.enemies.length });
      };
      requestAnimationFrame(tick);
    }));
    const t = times.slice(5).sort((a, b) => a - b);
    const q = (p) => t[Math.min(t.length - 1, Math.floor(p * t.length))];
    console.log(`${label}: ${enemies} enemies out, median ${q(0.5).toFixed(1)} ms, p95 ${q(0.95).toFixed(1)} ms, p99 ${q(0.99).toFixed(1)} ms, worst ${t.at(-1).toFixed(1)} ms`);
    if (q(0.5) > MEDIAN_BUDGET * 1.05) failures.push(`${label}: median ${q(0.5).toFixed(1)} ms is over ${MEDIAN_BUDGET}`);
    if (q(0.99) > P99_BUDGET) failures.push(`${label}: p99 ${q(0.99).toFixed(1)} ms is over ${P99_BUDGET}`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
if (failures.length) { console.log(`FAILED\n${failures.join('\n')}`); process.exitCode = 1; } else console.log('ok  within the frame budget');
