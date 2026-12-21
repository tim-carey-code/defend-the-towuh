import { TALLEST_TOWER } from '../sim/config.ts';
import type { Side } from '../sim/config.ts';

export const W = 1280;
export const H = 720;
export const GROUND = 604;
/**
 * MOCKUP: the wide phone layout. The canvas stays 720 high and is as wide as the phone allows.
 * HUD coordinates keep 0 to 1280 in the middle, so x runs from `left` to `right`.
 */
export const view = { wide: false, w: W, left: 0, right: W, k: 1 };
/** `k` is canvas pixels per layout unit, so the picture is drawn with the phone's own pixels instead of being stretched. */
export function fitView(boxW: number, boxH: number, pixelRatio: number): void {
  view.k = Math.min(2, Math.max(1, (boxH * pixelRatio) / H));
  view.w = Math.round(Math.min(1790, Math.max(W, (H * boxW) / Math.max(1, boxH))) / 2) * 2;
  view.left = (W - view.w) / 2;
  view.right = W - view.left;
}
export const WORLD = { zoom: 1.4, midY: 367 }; // shows y 110 to 624: from over the roof to the pavement
export const WIDE_CARD = { y: 152, step: 141, w: 354, h: 138, scale: 1.5 }; // build cards down the left side
/** Picks a size: the first normally, the second on a wide phone, where 28 is about 13 points and nothing should be smaller. */
export const sized = (normal: number, wide: number): number => (view.wide ? wide : normal);
export const WIDE_COLUMN = 508; // width of the right side, margin included
export const FLOOR_H = 66;
export const TOWER_W = 220;
export const TOWER_L = W / 2 - TOWER_W / 2;
export const TOWER_R = W / 2 + TOWER_W / 2;
export const SHAFT_W = 40;
export const PANEL = { x: 808, y: 76, w: 448, h: 440 }; // the floor panel, right of the tower
export const CARD = { x: 24, y: 618, step: 244, w: 236, h: 92 }; // the four build cards
/** The touch layout. A phone shows the game at a bit under half size, so 92 here is about 44 under the finger. */
export const TOUCH_BAR = 96; // height of the top bar
export const TOUCH_PANEL = { x: 772, y: 106, w: 496, h: 502 };
/** The floor buttons shown during a fight: a centred row under the street. */
export const floorButton = (i: number, count: number) => {
  const step = Math.min(208, Math.floor(1272 / Math.max(1, count))); // nine floors share the row
  return { x: Math.round(W / 2 - (count * step) / 2) + 2 + i * step, y: 620, w: step - 4, h: 94 };
};
export const AIR_Y = 300;
export const TOP_OF_TOWER = GROUND - TALLEST_TOWER * FLOOR_H;
/** Height of the roof art over the top floor: water tower, aerials and all. */
export const ROOF_H = 104;

/** Centre line of a floor. Works for fractions, so the elevator can use it too. */
export const floorY = (level: number) => GROUND - FLOOR_H * (level + 0.5);
export const wallX = (side: Side) => (side === 1 ? TOWER_R : TOWER_L);
export const enemyX = (side: Side, dist: number) => wallX(side) + side * dist;
export const FEET_Y = GROUND + 2; // walkers stand here, or a little nearer to the camera
export const FONT = 'system-ui, "Segoe UI", sans-serif';
