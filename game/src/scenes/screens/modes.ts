// "Choose your game": the campaign, endless mode, or the original five waves, and the difficulty.
import type { Built, ScreenContext } from '../Screens.ts';
import { bestLine, campaignStars, hardOpen } from '../../progress.ts';
import { wavesFor } from '../../sim/config.ts';
import type { Difficulty, Mode } from '../../sim/config.ts';
import { COLOR } from '../../ui/theme.ts';
import { fit } from '../../ui/widgets.ts';
import type { Button } from '../../ui/widgets.ts';
import { loadProgress } from '../progressStore.ts';
import { sized } from '../layout.ts';

const MODES: { mode: Mode; name: string; about: string; short: string; color: 'green' | 'purple' }[] = [
  { mode: 'campaign', name: 'Campaign', about: '15 waves, three bosses, the tower grows to nine floors', short: '15 waves', color: 'green' },
  { mode: 'endless', name: 'Endless', about: 'Waves keep coming. How far can the building go?', short: 'No end', color: 'purple' },
  { mode: 'classic', name: 'Classic', about: 'The original five waves', short: '5 waves', color: 'purple' },
];

export function modesScreen({ ui, play, go, touch }: ScreenContext): Built {
  // Desktop and phone share the order and the words; only the sizes differ.
  const z = touch
    ? { panel: [120, 12, 1040, 696] as const, title: [640, 26, 40] as const, y: 92, step: 138, h: 92, size: sized(32, 40), sub: sized(21, 28), diff: [508, 92] as const, back: [606, 92] as const, w: 760, x: 260 }
    : { panel: [320, 70, 640, 590] as const, title: [640, 96, 32] as const, y: 168, step: 112, h: 64, size: 26, sub: 15, diff: [510, 50] as const, back: [576, 46] as const, w: 520, x: 380 };
  ui.panel(z.panel[0], z.panel[1], z.panel[2], z.panel[3]);
  ui.text(z.title[0], z.title[1], z.title[2], 'Choose your game', { ox: 0.5, color: COLOR.gold });
  const subs = MODES.map((_, i) => ui.text(z.x, z.y + i * z.step + z.h + 6, z.sub, '', { body: true, color: COLOR.dim }));
  const buttons: Button[] = MODES.map((m, i) => ui.button({
    x: z.x, y: z.y + i * z.step, w: z.w, h: z.h, size: z.size, text: m.name, color: m.color,
    onClick: () => go.begin({ mode: m.mode, difficulty: m.mode === 'classic' ? 'normal' : play.preferredDifficulty }),
  }));
  const diff = ui.button({
    x: z.x, y: z.diff[0], w: z.w, h: z.diff[1], size: Math.round(z.size * 0.8), text: 'Difficulty: Normal', color: 'blue',
    onClick: () => { if (hardOpen(loadProgress())) { play.preferredDifficulty = play.preferredDifficulty === 'hard' ? 'normal' : 'hard'; update(); } },
  });
  const back = ui.button({ x: z.x, y: z.back[0], w: z.w, h: z.back[1], size: Math.round(z.size * 0.8), text: 'Back', onClick: () => go.back() });
  const update = (): void => {
    const progress = loadProgress(); // read each time: another tab may have cleared the campaign since this screen came up
    const hard = play.preferredDifficulty === 'hard' && hardOpen(progress);
    if (!hardOpen(progress)) play.preferredDifficulty = 'normal';
    const d: Difficulty = hard ? 'hard' : 'normal';
    diff.setText(hardOpen(progress) ? `Difficulty: ${hard ? 'Hard' : 'Normal'}` : 'Hard unlocks when you clear the campaign');
    diff.setEnabled(hardOpen(progress));
    MODES.forEach((m, i) => {
      const stars = m.mode === 'campaign' ? campaignStars(progress) : 0;
      const line = bestLine(progress, m.mode, d, m.mode === 'campaign' ? wavesFor('campaign').length : 0);
      const starText = stars ? `${stars} of 3 stars` : '';
      // A phone has room for one line under each button, a desktop for two.
      if (touch) fit(subs[i]!, [m.short, line, starText].filter(Boolean).join('  -  '), z.w);
      else subs[i]!.setText(`${m.about}\n${line}${stars ? `   ${starText}` : ''}`);
    });
  };
  update();
  return { controls: [...buttons, diff, back], update };
}
