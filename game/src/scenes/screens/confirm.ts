import type { Built, ScreenContext } from '../Screens.ts';
import { sized } from '../layout.ts';
import { COLOR } from '../../ui/theme.ts';

/** Cancel comes first, so a stray Enter or Space does no harm. */
export function confirmScreen({ ui, go, touch }: ScreenContext, title: string, body: string, yes: string, onYes: () => void): Built {
  if (touch) {
    ui.panel(340, 200, 600, 290);
    ui.text(640, 226, 40, title, { ox: 0.5 });
    ui.text(640, 296, sized(24, 30), body, { ox: 0.5, body: true, color: COLOR.dim });
    return { controls: [
      ui.button({ x: 364, y: 366, w: 268, h: 98, size: sized(30, 36), text: 'Go back', color: 'green', onClick: () => go.back() }),
      ui.button({ x: 648, y: 366, w: 268, h: 98, size: sized(30, 36), text: yes, color: 'red', onClick: onYes }),
    ] };
  }
  ui.panel(400, 250, 480, 210);
  ui.text(640, 280, 30, title, { ox: 0.5 });
  ui.text(640, 326, 17, body, { ox: 0.5, body: true, color: COLOR.dim });
  return { controls: [
    ui.button({ x: 440, y: 376, w: 190, h: 50, size: 20, text: 'Go back', color: 'green', onClick: () => go.back() }),
    ui.button({ x: 650, y: 376, w: 190, h: 50, size: 20, text: yes, color: 'red', onClick: onYes }),
  ] };
}
