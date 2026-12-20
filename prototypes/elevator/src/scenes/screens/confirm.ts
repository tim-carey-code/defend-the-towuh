import type { Built, ScreenContext } from '../Screens.ts';
import { COLOR } from '../../ui/theme.ts';

/** Cancel comes first, so a stray Enter or Space does no harm. */
export function confirmScreen({ ui, go }: ScreenContext, title: string, body: string, yes: string, onYes: () => void): Built {
  ui.panel(400, 250, 480, 210);
  ui.text(640, 280, 30, title, { ox: 0.5 });
  ui.text(640, 326, 17, body, { ox: 0.5, body: true, color: COLOR.dim });
  return { controls: [
    ui.button({ x: 440, y: 376, w: 190, h: 50, size: 20, text: 'Go back', color: 'green', onClick: () => go.back() }),
    ui.button({ x: 650, y: 376, w: 190, h: 50, size: 20, text: yes, color: 'red', onClick: onYes }),
  ] };
}
