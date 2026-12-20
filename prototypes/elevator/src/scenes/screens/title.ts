import type { Built, ScreenContext } from '../Screens.ts';
import { W } from '../layout.ts';

export function titleScreen({ ui, go }: ScreenContext): Built {
  ui.slice('ui_green', W / 2 - 130, 84, 260, 52, 5);
  ui.text(W / 2, 108, 28, 'Defend the', { ox: 0.5, oy: 0.5 });
  ui.art('ui_logo', W / 2, 142);
  ui.text(W / 2, 272, 18, 'One building. Six floors. One very busy elevator.', { ox: 0.5, color: '#fff8cf' }).setShadow(0, 2, '#14101f', 0, true, true);
  const x = W / 2 - 120;
  return { controls: [
    ui.button({ x, y: 324, w: 240, h: 60, size: 28, text: 'Play', color: 'green', onClick: () => go.start() }),
    ui.button({ x, y: 398, w: 240, h: 48, size: 20, text: 'Settings', onClick: () => go.open('settings') }),
    ui.button({ x, y: 458, w: 240, h: 48, size: 20, text: 'Credits', onClick: () => go.open('credits') }),
  ] };
}
