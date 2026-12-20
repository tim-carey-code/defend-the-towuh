// One place for how the interface looks. Colours are from art/pixel/palette.json.
export const COLOR = {
  text: '#eef1ea', dim: '#a9b4c2', faint: '#8d7796', gold: '#ffe66d', good: '#b8f5c4', bad: '#ff8f7a', ink: '#14101f',
} as const;
export const BODY = 'system-ui, "Segoe UI", sans-serif'; // small text: easier to read than pixels
export const SIGN = '"Jersey 10", system-ui, sans-serif'; // titles, buttons and numbers
export const FONT_FILE = { key: 'Jersey 10', url: 'fonts/Jersey10.ttf' };
export const SIGN_SCALE = 1.2; // the sign font draws small for its size
/** Frames of ui_icons, in the order of art/pixel/ui.txt. */
export const ICON = { heart: 0, note: 1, prev: 2, next: 3, pause: 4, play: 5, menu: 6, up: 7, down: 8, star: 9, left: 10, right: 11 } as const;
export type IconName = keyof typeof ICON;
export const DEPTH = { hud: 0, tip: 50, screen: 1000 } as const;
