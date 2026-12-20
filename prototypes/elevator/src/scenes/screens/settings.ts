import type { Built, ScreenContext } from '../Screens.ts';
import { Row } from '../../ui/widgets.ts';
import type { RowOptions } from '../../ui/widgets.ts';

export function settingsScreen({ ui, play, go }: ScreenContext): Built {
  const { music, sfx, tips } = play;
  ui.panel(310, 120, 660, 440);
  ui.text(350, 142, 34, 'Settings');
  const row = (i: number, o: Omit<RowOptions, 'x' | 'y' | 'w'>) => new Row(ui, { x: 344, y: 200 + i * 54, w: 592, ...o });
  const rows = [
    row(0, { label: 'Music', value: () => (music.status === 'none' ? 'Unavailable' : music.enabled ? 'On' : 'Off'), adjust: () => music.toggle() }),
    row(1, { label: 'Music volume', value: () => String(music.step), level: () => music.step, adjust: (by) => music.stepVolume(by) }),
    row(2, { label: 'All sound', value: () => (sfx.muted ? 'Muted' : 'On'), adjust: () => sfx.toggleMute() }),
    row(3, { label: 'Effects volume', value: () => String(sfx.step), level: () => sfx.step, adjust: (by) => { sfx.stepVolume(by); sfx.play('kill_pop'); } }),
    row(4, { label: 'Pigeon sound', value: () => sfx.pigeonSet.label, adjust: (by) => sfx.cyclePigeonSet(by) }),
  ];
  const again = ui.button({ x: 344, y: 488, w: 286, h: 46, text: 'Show tips again', onClick: () => { again.setText(tips.reset(play.run) ? 'Tips are back on' : 'Tips return next run'); } });
  return {
    controls: [...rows, again, ui.button({ x: 650, y: 488, w: 286, h: 46, text: 'Back', color: 'green', onClick: () => go.back() })],
    update: () => { for (const r of rows) r.draw(); },
  };
}
