// Prints the campaign as a spec for the tower-defense skill's curve checker:
//   node scripts/curve-spec.mjs > /tmp/campaign-curve.json
//   python3 ../.claude/skills/tower-defense/scripts/td_curve_check.py /tmp/campaign-curve.json
// The reference tower is one average shop (100 gold, 20 damage a second). Units are pixels and seconds, so kill_zone is a
// shop's range. Armor is the share of a hit an armored enemy shrugs off, counting that a Bowling Alley ignores it.
import { CAMPAIGN, ENEMIES, MODE_GOLD, START_GOLD } from '../src/sim/config.ts';

const spec = {
  start_gold: START_GOLD,
  tower: { cost: 100, dps: 20 },
  kill_zone: 240,
  efficiency: 0.6,
  waves: CAMPAIGN.map((w) => ({
    clear_bonus: Math.round(w.clearBonus * MODE_GOLD.campaign),
    groups: w.groups.map((g) => {
      const e = ENEMIES[g.kind];
      return { hp: e.hp, count: g.count, speed: e.speed, spacing: g.spacing, bounty: Math.round(e.bounty * MODE_GOLD.campaign), armor: e.armor > 0 ? 0.3 : 0 };
    }),
  })),
};
console.log(JSON.stringify(spec, null, 1));
