import type { Built, ScreenContext } from '../Screens.ts';
import { COLOR } from '../../ui/theme.ts';

const KEYS: [string, string][] = [
  ['Esc', 'this menu'], ['W  S', 'ride the elevator'], ['1 to 4', 'build a floor'], ['Space', 'start the wave'], ['Enter', 'floor panel, between waves'],
  ['U  X', 'upgrade, sell'], ['E  Q', 'move floor up, down'], ['F  R', 'speed, restart'],
  ['B  N', 'music back, next'], ['T  [  ]', 'music on or off, volume'], ['M  C', 'mute everything, credits'],
];

export function menuScreen({ ui, go }: ScreenContext): Built {
  ui.panel(260, 110, 760, 460);
  ui.text(300, 136, 34, 'Paused');
  const b = (i: number, text: string, onClick: () => void) =>
    ui.button({ x: 300, y: 200 + i * 60, w: 260, h: 48, size: 20, text, color: i === 0 ? 'green' : 'purple', onClick });
  ui.text(620, 146, 22, 'Keys', { color: COLOR.gold });
  KEYS.forEach(([k, what], i) => {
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
