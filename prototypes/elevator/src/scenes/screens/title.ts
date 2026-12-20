import type { Built, ScreenContext } from '../Screens.ts';
import { sized, W } from '../layout.ts';

export function titleScreen({ ui, go, touch }: ScreenContext): Built {
  ui.slice('ui_green', W / 2 - 130, 84, 260, 52, 5);
  ui.text(W / 2, 108, 28, 'Defend the', { ox: 0.5, oy: 0.5 });
  ui.art('ui_logo', W / 2, 142);
  ui.text(W / 2, sized(272, 268), sized(18, 30), 'One building. Six floors. One very busy elevator.', { ox: 0.5, color: '#fff8cf' }).setShadow(0, 2, '#14101f', 0, true, true);
  if (touch) return { controls: [
    ui.button({ x: W / 2 - 170, y: 320, w: 340, h: 104, size: 42, text: 'Play', color: 'green', onClick: () => go.start() }),
    ui.button({ x: W / 2 - 250, y: 440, w: 244, h: 94, size: sized(28, 34), text: 'Settings', onClick: () => go.open('settings') }),
    ui.button({ x: W / 2 + 6, y: 440, w: 244, h: 94, size: sized(28, 34), text: 'Credits', onClick: () => go.open('credits') }),
  ] };
  const x = W / 2 - 120;
  return { controls: [
    ui.button({ x, y: 324, w: 240, h: 60, size: 28, text: 'Play', color: 'green', onClick: () => go.start() }),
    ui.button({ x, y: 398, w: 240, h: 48, size: 20, text: 'Settings', onClick: () => go.open('settings') }),
    ui.button({ x, y: 458, w: 240, h: 48, size: 20, text: 'Credits', onClick: () => go.open('credits') }),
  ] };
}
