import type { Built, ScreenContext } from '../Screens.ts';
import { sized } from '../layout.ts';
import { reduceMotion, setReduceMotion } from '../../prefs.ts';
import { Row } from '../../ui/widgets.ts';
import type { RowOptions } from '../../ui/widgets.ts';

export function settingsScreen({ ui, play, go, touch }: ScreenContext): Built {
  const { music, sfx, tips } = play;
  if (touch) ui.panel(120, 12, 1040, 696); else ui.panel(310, 120, 660, 440);
  ui.text(touch ? 160 : 350, touch ? 28 : 142, touch ? 38 : 34, 'Settings');
  const row = (i: number, o: Omit<RowOptions, 'x' | 'y' | 'w'>) => new Row(ui, { ...(touch ? { x: 148, y: 122 + i * 112, w: 984, big: true } : { x: 344, y: 200 + i * 54, w: 592 }), ...o });
  const rows = [
    row(0, { label: 'Music', value: () => (music.status === 'none' ? 'Unavailable' : music.enabled ? 'On' : 'Off'), adjust: () => music.toggle() }),
    row(1, { label: 'Music volume', value: () => String(music.step), level: () => music.step, adjust: (by) => music.stepVolume(by) }),
    row(2, { label: 'All sound', value: () => (sfx.muted ? 'Muted' : 'On'), adjust: () => sfx.toggleMute() }),
    row(3, { label: 'Effects volume', value: () => String(sfx.step), level: () => sfx.step, adjust: (by) => { sfx.stepVolume(by); sfx.play('kill_pop'); } }),
    row(4, { label: 'Reduce motion', value: () => (reduceMotion() ? 'On' : 'Off'), adjust: () => setReduceMotion(!reduceMotion()) }),
  ];
  const again = ui.button({ ...(touch ? { x: 480, y: 20, w: 320, h: 92, size: sized(26, 32) } : { x: 344, y: 488, w: 286, h: 46 }), text: 'Show tips again', onClick: () => { again.setText(tips.reset(play.run) ? 'Tips are back on' : 'Tips return next run'); } });
  return {
    controls: [...rows, again, ui.button({ ...(touch ? { x: 812, y: 20, w: 320, h: 92, size: sized(28, 34) } : { x: 650, y: 488, w: 286, h: 46 }), text: 'Back', color: 'green', onClick: () => go.back() })],
    update: () => { for (const r of rows) r.draw(); },
  };
}
