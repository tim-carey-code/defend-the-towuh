// How the run went: the tower floor by floor, the totals and the best run so far.
import type { Built, ScreenContext } from '../Screens.ts';
import { BEST_KEY, isBetter, parseBest, resultOf } from '../../best.ts';
import type { Best } from '../../best.ts';
import { recall, remember } from '../../storage.ts';
import { FLOORS, TOWER_HP, WAVES } from '../../sim/config.ts';
import type { Run } from '../../sim/sim.ts';
import { COLOR } from '../../ui/theme.ts';

// Kept per run: coming back from Credits must not compare the run with itself.
const judged = new WeakMap<Run, { best: Best; fresh: boolean; at: number }>();
let kept: Best | null = null; // the best of this visit, for a browser that will not store it
function judge(run: Run): { best: Best; fresh: boolean; at: number } {
  const known = judged.get(run);
  if (known) return known;
  const now = resultOf(run);
  const saved = parseBest(recall(BEST_KEY));
  const old = saved && isBetter(saved, kept) ? saved : kept;
  const fresh = isBetter(now, old);
  const best = fresh ? now : old!;
  kept = best;
  if (fresh) remember(BEST_KEY, JSON.stringify(best));
  const out = { best, fresh, at: performance.now() };
  judged.set(run, out);
  return out;
}
const describe = (b: Best) => (b.won ? `Won with ${b.hp}/${TOWER_HP} health` : `Reached wave ${b.wave} of ${WAVES.length}`);

export function endScreen({ ui, play, go }: ScreenContext): Built {
  const { run } = play;
  const { best, fresh, at } = judge(run);
  const won = run.phase === 'won';
  const s = run.stats;
  ui.panel(170, 60, 940, 600);
  ui.text(640, 84, 46, won ? 'The Towuh stands!' : 'The Towuh fell', { ox: 0.5, color: won ? COLOR.gold : COLOR.bad });

  ui.text(210, 154, 20, 'Your tower', { color: COLOR.gold });
  const most = Math.max(1, ...run.floors.map((f) => f.damage));
  const bars = ui.add(ui.scene.add.graphics(), 1);
  const count = run.floors.length;
  [...run.floors].reverse().forEach((f, i) => {
    const y = 186 + i * 62;
    ui.art(`icon_${f.kind}`, 238, y + 28);
    ui.text(276, y + 2, 18, `${FLOORS[f.kind].name}`);
    ui.text(600, y + 3, 15, `${f.kills} stopped`, { body: true, ox: 1, color: COLOR.dim });
    for (let t = 0; t < f.tier; t++) ui.icon('star', 440 + t * 26, y + 13);
    bars.fillStyle(0x322b4e).fillRect(276, y + 28, 230, 14).fillStyle(FLOORS[f.kind].color).fillRect(276, y + 28, Math.round((230 * f.damage) / most / 2) * 2, 14);
    ui.text(600, y + 25, 15, `${Math.round(f.damage).toLocaleString('en-US')} dmg`, { body: true, ox: 1 });
  });
  if (!count) ui.text(210, 190, 16, 'No floors were standing.', { body: true, color: COLOR.dim });

  ui.text(680, 154, 20, 'This run', { color: COLOR.gold });
  const lines: [string, string][] = [
    ['Wave', `${run.wave + 1} of ${WAVES.length}`], ['Health left', `${run.hp} of ${TOWER_HP}`], ['Stopped', String(s.kills)], ['Got in', String(s.leaks)],
    ['Elevator rides', String(s.rides)], ['Boosted by the Super', `${Math.round((100 * s.overchargeTime) / Math.max(1, s.fightTime))}%`],
  ];
  lines.forEach(([k, v], i) => {
    ui.text(680, 190 + i * 32, 17, k, { body: true, color: COLOR.dim });
    ui.text(1070, 189 + i * 32, 19, v, { ox: 1 });
  });
  ui.text(680, 404, 20, 'Best run', { color: COLOR.gold });
  ui.text(680, 436, 18, describe(best));
  if (fresh) { ui.slice('ui_red', 930, 398, 140, 38, 5); ui.text(1000, 415, 19, 'New best!', { ox: 0.5, oy: 0.5 }); }
  // Keys mashed at the end of the fight must not skip the results.
  const ready = () => performance.now() - at > 1000;
  const controls = [
      ui.button({ x: 680, y: 498, w: 390, h: 60, size: 26, key: 'R', text: 'Play again', color: 'green', onClick: () => go.restart() }),
      ui.button({ x: 680, y: 574, w: 185, h: 46, text: 'Title screen', onClick: () => go.toTitle() }),
      ui.button({ x: 885, y: 574, w: 185, h: 46, text: 'Credits', onClick: () => go.open('credits') }),
  ];
  const wake = () => { for (const c of controls) c.setEnabled(ready()); };
  wake();
  return {
    controls, update: wake,
    key: (k) => { if (k !== 'r') return false; if (ready()) go.restart(); return true; },
  };
}
