// Prints how each kind of simulated player does: node scripts/balance.mjs
// "trading" is the moving player who also sells and rebuilds before a wave once the tower is full.
// "upgrading" buys floor upgrades once the tower is full; "trading + upgrading" does both.
//   node scripts/balance.mjs          rows and one-choice comparisons (about 20 s)
//   node scripts/balance.mjs --sweep  also runs all 4,096 build orders per player type (about 1 minute)
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { playOn, playRun, replaceFloor, summary, tradeAndUpgrade, tradeForNextWave, upgradeSpare, upgradeWhenFull } from '../src/sim/bots.ts';
import { FLOOR_KINDS, MAX_FLOORS, SELL_REFUND, UPGRADE_COST_SHARE, UPGRADE_DAMAGE_BONUS } from '../src/sim/config.ts';
import { canUpgrade, upgradeCost, upgradeFloor } from '../src/sim/sim.ts';

// Every kind of player, by name, for the sweep.
const players = {
  'moving': (b) => playRun(b, 'moving'),
  'never rides': (b) => playRun(b, 'none'),
  'parked on 1': (b) => playRun(b, 'parked', 0),
  'trading': (b) => playRun(b, 'moving', 0, tradeForNextWave),
  'trading, never rides': (b) => playRun(b, 'none', 0, tradeForNextWave),
  'upgrading': (b) => playRun(b, 'moving', 0, upgradeWhenFull),
  'upgrading early': (b) => playRun(b, 'moving', 0, upgradeSpare),
  'upgrading, never rides': (b) => playRun(b, 'none', 0, upgradeWhenFull),
  'upgrading, parked on 1': (b) => playRun(b, 'parked', 0, upgradeWhenFull),
  'trading + upgrading': (b) => playRun(b, 'moving', 0, tradeAndUpgrade),
  'trading + upgrading, never rides': (b) => playRun(b, 'none', 0, tradeAndUpgrade),
};
if (!isMainThread) {
  const out = {};
  for (const name of workerData.names) {
    let wins = 0, hp = 0, gold = 0, tiers = 0;
    const byWave = [0, 0, 0, 0, 0];
    for (let n = 0; n < 4 ** MAX_FLOORS; n++) {
      const b = []; let x = n;
      for (let i = 0; i < MAX_FLOORS; i++) { b.push(FLOOR_KINDS[x % 4]); x = Math.floor(x / 4); }
      const r = players[name](b);
      if (r.phase === 'won') { wins++; hp += r.hp; } else byWave[r.wave]++;
      gold += r.gold; tiers += r.floors.reduce((t, f) => t + f.tier, 0);
    }
    out[name] = { wins, hp, gold, tiers, byWave };
  }
  parentPort.postMessage(out);
  process.exit(0);
}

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
  console.log('  upgrading', summary(playRun(b, 'moving', 0, upgradeWhenFull)));
  console.log('  trading + upgrading', summary(playRun(b, 'moving', 0, tradeAndUpgrade)));
  console.log('  upgrading, never rides', summary(playRun(b, 'none', 0, upgradeWhenFull)));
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

// Upgrade, swap or keep: health left after the wave, for one choice from a full tower holding spare gold.
console.log(`\nUpgrade vs swap vs keep, upgrade prices ${UPGRADE_COST_SHARE.join(' / ')} of cost, +${UPGRADE_DAMAGE_BONUS * 100}% damage each`);
const tally = { upgrade: 0, 'all upgrades': 0, swap: 0, keep: 0 };
for (const b of builds) {
  console.log(b.join(' > '));
  const before = [];
  playRun(b, 'moving', 0, (r) => { if (r.floors.length === MAX_FLOORS && r.wave >= 2) before.push(copy(r)); });
  for (const start of before) {
    const stay = healthAfter(start);
    const options = [];
    start.floors.forEach((f, level) => {
      if (canUpgrade(start, level)) {
        const run = copy(start);
        upgradeFloor(run, level);
        options.push({ hp: healthAfter(run), paid: upgradeCost(start, level), type: 'upgrade', name: `${f.kind} on ${level + 1} to tier ${f.tier + 1}` });
      }
      for (const kind of FLOOR_KINDS) {
        const run = copy(start);
        if (kind === f.kind || !replaceFloor(run, level, kind)) continue;
        options.push({ hp: healthAfter(run), paid: start.gold - run.gold, type: 'swap', name: `${f.kind} on ${level + 1} to ${kind}` });
      }
    });
    const spree = copy(start);
    upgradeWhenFull(spree);
    if (spree.gold < start.gold) options.push({ hp: healthAfter(spree), paid: start.gold - spree.gold, type: 'all upgrades', name: 'spend it all on upgrades' });
    options.sort((x, y) => y.hp - x.hp || x.paid - y.paid);
    const best = options[0];
    const ups = options.filter((o) => o.type === 'upgrade');
    const sw = options.filter((o) => o.type === 'swap');
    tally[!best || best.hp <= stay ? 'keep' : best.type]++;
    const avg = (xs) => xs.length ? (xs.reduce((t, o) => t + o.hp, 0) / xs.length).toFixed(1) : '-';
    console.log(`  wave ${start.wave + 1}, ${start.gold} gold: keep ${stay}. ` +
      `${ups.length} upgrades (avg ${avg(ups)}, ${ups.filter((o) => o.hp > stay).length} better, ${ups.filter((o) => o.hp < stay).length} worse), ` +
      `${sw.length} swaps (avg ${avg(sw)}, ${sw.filter((o) => o.hp > stay).length} better, ${sw.filter((o) => o.hp < stay).length} worse). ` +
      (options.find((o) => o.type === 'all upgrades') ? `All upgrades ${options.find((o) => o.type === 'all upgrades').hp}. ` : '') +
      (best ? `Best ${best.hp}: ${best.name} (costs ${best.paid})` : ''));
  }
}
console.log('Best single choice, per decision point:', JSON.stringify(tally));

if (process.argv.includes('--sweep')) {
  console.log('\nAll 4,096 build orders per player type (win %, health left when winning, gold left, upgrades bought, where losses ended)');
  const names = Object.keys(players);
  const groups = [[], [], [], []];
  names.forEach((n, i) => groups[i % 4].push(n));
  const parts = await Promise.all(groups.map((g) => new Promise((resolve) => {
    new Worker(new URL(import.meta.url), { workerData: { names: g } }).on('message', resolve);
  })));
  const all = Object.assign({}, ...parts);
  const total = 4 ** MAX_FLOORS;
  for (const name of names) {
    const r = all[name];
    console.log(`  ${name.padEnd(34)} win ${(100 * r.wins / total).toFixed(1).padStart(5)}%  hp ${(r.hp / Math.max(1, r.wins)).toFixed(1).padStart(4)}  ` +
      `gold ${Math.round(r.gold / total)}  upgrades ${(r.tiers / total).toFixed(1)}  lost in waves 1-5: ${r.byWave.join('/')}`);
  }
}
