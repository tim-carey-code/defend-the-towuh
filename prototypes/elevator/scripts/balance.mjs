// Prints how each kind of simulated player does: node scripts/balance.mjs
// "trading" is the moving player who also sells and rebuilds before a wave once the tower is full.
import { playOn, playRun, replaceFloor, summary, tradeForNextWave } from '../src/sim/bots.ts';
import { FLOOR_KINDS, MAX_FLOORS, SELL_REFUND } from '../src/sim/config.ts';

const builds = [
  ['pizza', 'laundry', 'bowling', 'pigeon', 'pizza', 'laundry'],
  ['laundry', 'pizza', 'bowling', 'pigeon', 'bowling', 'pigeon'],
  ['bowling', 'pizza', 'pigeon', 'laundry', 'laundry', 'bowling'],
  ['pizza', 'pizza', 'pizza', 'pizza', 'pizza', 'pizza'],
  ['laundry', 'laundry', 'laundry', 'laundry', 'laundry', 'laundry'],
  ['bowling', 'bowling', 'bowling', 'pigeon', 'bowling', 'bowling'],
];
for (const b of builds) {
  console.log(b.join(' > '));
  console.log('  none    ', summary(playRun(b, 'none')));
  for (let i = 0; i < 4; i++) console.log(`  parked ${i}`, summary(playRun(b, 'parked', i)));
  console.log('  moving  ', summary(playRun(b, 'moving')));
  console.log('  trading ', summary(playRun(b, 'moving', 0, tradeForNextWave)));
  console.log('  trading, never rides', summary(playRun(b, 'none', 0, tradeForNextWave)));
}

// What one swap does to a full tower, judged by health left after the next wave (0 is a loss).
console.log(`\nOne swap with a full tower, refund ${SELL_REFUND}: health left after that wave`);
const copy = (run) => structuredClone(run);
function healthAfter(start) {
  let hp;
  const end = playOn(copy(start), [], 'moving', 0, (r) => { if (r.wave > start.wave) hp ??= r.hp; });
  return hp ?? end.hp;
}
for (const b of builds) {
  console.log(b.join(' > '));
  const before = [];
  playRun(b, 'moving', 0, (r) => { if (r.floors.length === MAX_FLOORS) before.push(copy(r)); });
  for (const start of before) {
    const stay = healthAfter(start);
    const swaps = [];
    start.floors.forEach((f, level) => {
      for (const kind of FLOOR_KINDS) {
        const run = copy(start);
        if (kind === f.kind || !replaceFloor(run, level, kind)) continue;
        swaps.push({ hp: healthAfter(run), paid: start.gold - run.gold, name: `${f.kind} on ${level + 1} to ${kind}` });
      }
    });
    swaps.sort((x, y) => y.hp - x.hp || x.paid - y.paid);
    const [best, worst] = [swaps[0], swaps.at(-1)];
    console.log(`  wave ${start.wave + 1}, ${start.gold} gold: keep ${stay}. ${swaps.length} swaps affordable, ` +
      `${swaps.filter((s) => s.hp > stay).length} better, ${swaps.filter((s) => s.hp < stay).length} worse. ` +
      (best ? `Best ${best.hp} (${best.name}, costs ${best.paid}), worst ${worst.hp} (${worst.name})` : ''));
  }
}
