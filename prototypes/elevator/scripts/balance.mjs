// Prints how each kind of simulated player does: node scripts/balance.mjs
import { playRun, summary } from '../src/sim/bots.ts';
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
}
