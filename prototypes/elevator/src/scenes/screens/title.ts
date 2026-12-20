import type { Built, ScreenContext } from '../Screens.ts';
import { W } from '../layout.ts';

export function titleScreen({ ui, go }: ScreenContext): Built {
  ui.art('ui_logo', W / 2, 94);
  ui.text(W / 2, 272, 18, 'One building. Six floors. One very busy elevator.', { ox: 0.5, color: '#fff8cf' }).setShadow(0, 2, '#14101f', 0, true, true);
  const x = W / 2 - 120;
  return { controls: [
    ui.button({ x, y: 324, w: 240, h: 60, size: 28, text: 'Play', color: 'green', onClick: () => go.start() }),
    ui.button({ x, y: 398, w: 240, h: 48, size: 20, text: 'Settings', onClick: () => go.open('settings') }),
    ui.button({ x, y: 458, w: 240, h: 48, size: 20, text: 'Credits', onClick: () => go.open('credits') }),
  ] };
}
