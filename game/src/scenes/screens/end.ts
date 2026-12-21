// How the run went: the tower floor by floor, the totals and the best run so far.
import type { Built, ScreenContext } from '../Screens.ts';
import { BEST_KEY, gotIn, isBetter, lesson, parseBest, resultOf } from '../../best.ts';
import type { Best } from '../../best.ts';
import { recall, remember } from '../../storage.ts';
import { FLOORS, TOWER_HP, WAVES } from '../../sim/config.ts';
import type { Run } from '../../sim/sim.ts';
import { floorStats, totalWaves } from '../../sim/sim.ts';
import { bestLine } from '../../progress.ts';
import { loadProgress, saveRun } from '../progressStore.ts';
import { sized, view } from '../layout.ts';
import { COLOR } from '../../ui/theme.ts';

// Kept per run: coming back from Credits must not compare the run with itself.
const judged = new WeakMap<Run, { best: Best; fresh: boolean; at: number }>();
const saved = new WeakMap<Run, { fresh: boolean; at: number }>(); // every run: saved to the progress once
const chimed = new WeakSet<Run>(); // a new best is announced by sound once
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

// Where things go. x2 is the right column, r1 and r2 the right edges of the two columns.
interface Layout {
  panel: [number, number, number, number]; title: [number, number]; head: [number, number]; // y and text size for the last two
  x1: number; r1: number; x2: number; r2: number; rows: number; step: number; name: number; small: number; barW: number; stats: number; line: number; stat: number; best: number;
}
const SMALL: Layout = { panel: [170, 60, 940, 600], title: [84, 46], head: [154, 20], x1: 210, r1: 600, x2: 680, r2: 1070, rows: 186, step: 62, name: 18, small: 15, barW: 230, stats: 190, line: 32, stat: 17, best: 404 };
const BIG: Layout = { panel: [50, 6, 1180, 708], title: [20, 50], head: [102, 26], x1: 84, r1: 600, x2: 680, r2: 1196, rows: 142, step: 92, name: 25, small: 21, barW: 300, stats: 142, line: 35, stat: 22, best: 366 };
const WIDE: Layout = { ...BIG, title: [10, 50], head: [86, 34], rows: 136, step: 94, name: 32, small: 28, barW: 270, stats: 132, line: 38, stat: 28, best: 366 };

export function endScreen({ ui, play, go, touch }: ScreenContext): Built {
  const { run } = play;
  const classic = run.mode === 'classic';
  // The five-wave game keeps its own best-run record. The other modes keep progress (clears, stars, the endless best).
  if (!saved.has(run)) saved.set(run, { fresh: saveRun(run), at: performance.now() });
  const verdict = classic ? judge(run) : { best: null, fresh: saved.get(run)!.fresh, at: saved.get(run)!.at };
  if (run.mode === 'endless' && saved.get(run)!.fresh && !chimed.has(run)) { chimed.add(run); play.sfx.play('endless_best'); }
  const { best, fresh, at } = verdict;
  const total = totalWaves(run);
  const won = run.phase === 'won';
  const s = run.stats;
  const z = view.wide ? WIDE : touch ? BIG : SMALL;
  ui.panel(...z.panel);
  ui.text(640, ...z.title, won ? 'The building stands!' : 'Floored.', { ox: 0.5, color: won ? COLOR.gold : COLOR.bad });

  ui.text(z.x1, ...z.head, 'Your tower', { color: COLOR.gold });
  const most = Math.max(1, ...run.floors.map((f) => f.damage));
  const bars = ui.add(ui.scene.add.graphics(), 1);
  const count = run.floors.length;
  const bar = touch ? 38 : 28; // from the top of a row
  // Under the floors, after a loss to something the tower could not touch: the shop that would have stopped it.
  const learn = lesson(run);
  const note = learn ? ui.text(z.x1, 0, touch ? sized(22, 24) : 16, learn, { body: true, color: COLOR.gold, wrap: z.r1 - z.x1, oy: 1 }) : null;
  const room = note ? note.height + (touch ? 22 : 14) : 0; // its lines and a gap above them
  note?.setY(z.panel[1] + z.panel[3] - (touch ? 14 : 10));
  const step = Math.min(z.step, Math.floor((z.panel[1] + z.panel[3] - 24 - z.rows - room) / Math.max(count, 1))); // nine floors must fit too
  // A tall tower squeezes the rows: the two right-hand figures shrink and close up so that rows do not overlap.
  const small = Math.min(z.small, Math.floor(step * 0.38));
  const under = Math.min(touch ? sized(32, 42) : 25, step - small - 6); // the damage figure, from the top of a row
  [...run.floors].reverse().forEach((f, i) => {
    const y = z.rows + i * step;
    ui.art(`icon_${f.kind}`, z.x1 + 28, y + 28);
    ui.text(z.x1 + 66, y + 2, z.name, `${FLOORS[f.kind].name}`);
    // The Gym fires nothing: it says what it does instead of showing nothing stopped.
    const support = FLOORS[f.kind].support ? floorStats(f.kind, f.tier).supportRate : 0;
    ui.text(z.r1, y + 3, small, support ? 'neighbors fire' : `${f.kills} stopped`, { body: true, ox: 1, color: COLOR.dim });
    for (let t = 0; t < f.tier; t++) ui.icon('star', z.x1 + (touch ? sized(250, 268) : 230) + t * 26, y + 13);
    bars.fillStyle(0x322b4e).fillRect(z.x1 + 66, y + bar, z.barW, 14).fillStyle(FLOORS[f.kind].color).fillRect(z.x1 + 66, y + bar, Math.round((z.barW * f.damage) / most / 2) * 2, 14);
    ui.text(z.r1, y + under, small, support ? `${Math.round(100 * support)}% faster` : `${Math.round(f.damage).toLocaleString('en-US')} dmg`, { body: true, ox: 1 });
  });
  if (!count) ui.text(z.x1, z.stats, touch ? sized(22, 28) : 16, 'No floors were standing.', { body: true, color: COLOR.dim });

  ui.text(z.x2, ...z.head, 'This run', { color: COLOR.gold });
  const lines: [string, string][] = [
    ['Wave', Number.isFinite(total) ? `${Math.min(run.wave + 1, total)} of ${total}` : `${run.wave + 1}`], ['Health left', `${run.hp} of ${TOWER_HP}`], ['Unspent gold', `$${run.gold}`], ['Got in', gotIn(run)],
    ['Elevator rides', String(s.rides)], ['Boosted by the Super', `${Math.round((100 * s.overchargeTime) / Math.max(1, s.fightTime))}%`],
  ];
  lines.forEach(([k, v], i) => {
    ui.text(z.x2, z.stats + i * z.line, z.stat, k, { body: true, color: COLOR.dim });
    ui.text(z.r2, z.stats - 1 + i * z.line, z.stat + 2, v, { ox: 1 });
  });
  ui.text(z.x2, z.best, z.head[1], 'Best run', { color: COLOR.gold });
  ui.text(z.x2, z.best + (touch ? sized(38, 44) : 32), touch ? sized(24, 32) : 18, classic ? describe(best!) : bestLine(loadProgress(), run.mode, run.difficulty, Number.isFinite(total) ? total : 0));
  if (fresh) { const w = sized(140, 180), h = sized(38, 46); ui.slice('ui_red', z.r2 - w, z.best - 6, w, h, 5); ui.text(z.r2 - w / 2, z.best + h / 2 - 8, sized(19, 30), 'New best!', { ox: 0.5, oy: 0.5 }); }
  // Keys mashed at the end of the fight must not skip the results.
  const ready = () => performance.now() - at > 1000;
  const controls = [
      ui.button({ ...(touch ? { x: 680, y: 462, w: 516, h: 116, size: 40 } : { x: 680, y: 498, w: 390, h: 60, size: 26, key: 'R' }), text: 'Play again', color: 'green', onClick: () => go.restart() }),
      ui.button({ ...(touch ? { x: 680, y: 590, w: 254, h: 100, size: sized(26, 32) } : { x: 680, y: 574, w: 185, h: 46 }), text: 'Title screen', onClick: () => go.toTitle() }),
      ui.button({ ...(touch ? { x: 942, y: 590, w: 254, h: 100, size: sized(26, 32) } : { x: 885, y: 574, w: 185, h: 46 }), text: 'Credits', onClick: () => go.open('credits') }),
  ];
  const wake = () => { for (const c of controls) c.setEnabled(ready()); };
  wake();
  return {
    controls, update: wake,
    key: (k) => { if (k !== 'r') return false; if (ready()) go.restart(); return true; },
  };
}
