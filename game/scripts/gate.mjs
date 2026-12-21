// Balance gate for "does riding the elevator matter?": node scripts/gate.mjs  (exits 1 if a condition fails)
// Plays every third build order that has at least one Pigeon Coop and one Bowling Alley (what the tips tell a player
// to build), with floor upgrades bought, as a rider, a rider who never moves, and a rider parked on each floor.
import { playRun, upgradeWhenFull } from '../src/sim/bots.ts';
import { FLOOR_KINDS, MAX_FLOORS } from '../src/sim/config.ts';

const builds = [];
for (let n = 0; n < 4 ** MAX_FLOORS; n += 3) {
  const b = []; let x = n;
  for (let i = 0; i < MAX_FLOORS; i++) { b.push(FLOOR_KINDS[x % 4]); x = Math.floor(x / 4); }
  if (b.includes('pigeon') && b.includes('bowling')) builds.push(b);
}
const rate = (play) => {
  let wins = 0; const rides = [];
  for (const b of builds) {
    const r = play(b);
    if (r.phase === 'won') wins++;
    if (r.stats.firstRideAt !== null) rides.push(r.stats.firstRideAt);
  }
  rides.sort((a, c) => a - c);
  return { win: wins / builds.length, ride: rides.length ? rides[rides.length >> 1] : null };
};
const smart = rate((b) => playRun(b, 'moving', 0, upgradeWhenFull));
const never = rate((b) => playRun(b, 'none', 0, upgradeWhenFull));
const parked = [0, 1, 2, 3, 4, 5].map((k) => rate((b) => playRun(b, 'parked', k, upgradeWhenFull)).win);
const meanParked = parked.reduce((a, c) => a + c, 0) / parked.length;
const pct = (v) => `${(100 * v).toFixed(1)}%`;
const checks = [
  [`smart rider beats a parked rider by 40+ points: ${pct(smart.win)} vs mean ${pct(meanParked)} = ${(100 * (smart.win - meanParked)).toFixed(1)} points`, smart.win - meanParked >= 0.4],
  [`never-rides wins under 15%: ${pct(never.win)}`, never.win < 0.15],
  [`smart rider's first ride within 30 s of the first fight: median ${smart.ride === null ? 'never' : smart.ride.toFixed(1) + ' s'}`, smart.ride !== null && smart.ride <= 30],
];
console.log(`${builds.length} builds`);
for (const [text, ok] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
