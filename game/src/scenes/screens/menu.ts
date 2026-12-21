import { sized } from '../layout.ts';
import { fit } from '../../ui/widgets.ts';
import type { Built, ScreenContext } from '../Screens.ts';
import { BUILD } from '../../ui/build.ts';
import { COLOR } from '../../ui/theme.ts';
import { kindsFor } from '../../sim/config.ts';

const keys = (shops: number, classic: boolean): [string, string][] => [
  ['Esc', 'this menu'], ['W  S', 'ride the elevator'], [shops > 1 ? `1 to ${shops}` : '1', 'build a floor'], ['Space', 'start the wave'], ['Enter', 'floor panel, between waves'],
  ['U  X', 'upgrade, sell'], ['E  Q', 'move floor up, down'], ['F  R', 'speed, restart'], ...(classic ? [] : [['G', 'call the next wave early'] as [string, string]]),
  ['B  N', 'music back, next'], ['T  [  ]', 'music on or off, volume'], ['M  C', 'mute everything, credits'],
];

/** No keys to list, so the space goes to the music buttons that the touch top bar has no room for. */
function touchMenu({ ui, play, go }: ScreenContext): Built {
  const { music, sfx } = play;
  ui.panel(120, 12, 1040, 696);
  ui.text(160, 32, 42, 'Paused');
  const b = (i: number, text: string, onClick: () => void) =>
    ui.button({ x: 150, y: 104 + i * 118, w: 440, h: 108, size: sized(32, 38), text, color: i === 0 ? 'green' : 'purple', onClick });
  ui.text(650, sized(46, 36), sized(28, 36), 'Music', { color: COLOR.gold });
  const song = ui.text(650, sized(104, 92), sized(24, 30), '', { body: true });
  const artist = ui.text(650, sized(138, 134), sized(21, 28), '', { body: true, color: COLOR.dim });
  const m = (i: number, icon: 'prev' | 'pause' | 'next', onClick: () => void) => ui.button({ x: 650 + i * 160, y: 186, w: 150, h: 108, icon, onClick });
  const prev = m(0, 'prev', () => music.back()), onOff = m(1, 'pause', () => music.toggle()), next = m(2, 'next', () => music.skip());
  const mute = ui.button({ x: 650, y: 340, w: 470, h: 108, size: sized(28, 36), onClick: () => sfx.toggleMute() });
  // The build hash is for playtests: a public build should not show it.
  ui.text(650, 668, sized(18, 28), import.meta.env.DEV ? `Build ${BUILD}` : '', { body: true, oy: 0.5, color: COLOR.dim });
  const update = () => {
    const has = music.status === 'ready', { track } = music;
    fit(song, !has ? 'No music installed' : !music.enabled ? 'Music off' : track?.title ?? 'Music ready', 470);
    fit(artist, has && music.enabled && track ? `by ${track.artist}` : '', 470);
    onOff.setIcon(music.enabled ? 'pause' : 'play').setEnabled(has);
    for (const x of [prev, next]) x.setEnabled(has && music.enabled && !!track);
    mute.setText(sfx.muted ? 'Turn all sound on' : 'Mute all sound');
  };
  update();
  return {
    update,
    controls: [
      b(0, 'Resume', () => go.back()), b(1, 'Settings', () => go.open('settings')), b(2, 'Credits', () => go.open('credits')),
      b(3, 'Restart', () => go.askRestart()), b(4, 'Quit to title', () => go.askQuit()), prev, onOff, next, mute,
    ],
    key: (k) => { if (k === 'p') { go.back(); return true; } if (k === 'r') { go.askRestart(); return true; } return false; },
  };
}

export function menuScreen(c: ScreenContext): Built {
  if (c.touch) return touchMenu(c);
  const { ui, go } = c;
  ui.panel(260, 110, 760, 490); // tall enough for all twelve key rows
  ui.text(300, 136, 34, 'Paused');
  const b = (i: number, text: string, onClick: () => void) =>
    ui.button({ x: 300, y: 200 + i * 60, w: 260, h: 48, size: 20, text, color: i === 0 ? 'green' : 'purple', onClick });
  ui.text(620, 146, 22, 'Keys', { color: COLOR.gold });
  keys(kindsFor(c.play.run.mode, c.play.run.wave).length, c.play.run.mode === 'classic').forEach(([k, what], i) => {
    ui.text(620, 196 + i * 32, 18, k, { color: COLOR.gold });
    ui.text(720, 197 + i * 32, 16, what, { body: true });
  });
  return {
    controls: [
      b(0, 'Resume', () => go.back()),
      b(1, 'Settings', () => go.open('settings')),
      b(2, 'Credits', () => go.open('credits')),
      b(3, 'Restart', () => go.askRestart()),
      b(4, 'Quit to title', () => go.askQuit()),
    ],
    key: (k) => { if (k === 'p') { go.back(); return true; } if (k === 'r') { go.askRestart(); return true; } return false; },
  };
}
