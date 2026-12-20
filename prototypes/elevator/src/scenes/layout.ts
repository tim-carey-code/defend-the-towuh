import { MAX_FLOORS } from '../sim/config.ts';
import type { Side } from '../sim/config.ts';

export const W = 1280;
export const H = 720;
export const GROUND = 604;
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
export const floorButton = (i: number, count: number) => ({ x: W / 2 - count * 104 + 2 + i * 208, y: 620, w: 204, h: 94 });
export const AIR_Y = 300;
export const TOP_OF_TOWER = GROUND - MAX_FLOORS * FLOOR_H;

/** Centre line of a floor. Works for fractions, so the elevator can use it too. */
export const floorY = (level: number) => GROUND - FLOOR_H * (level + 0.5);
export const wallX = (side: Side) => (side === 1 ? TOWER_R : TOWER_L);
export const enemyX = (side: Side, dist: number) => wallX(side) + side * dist;
export const FEET_Y = GROUND + 2; // walkers stand here, or a little nearer to the camera
export const FONT = 'system-ui, "Segoe UI", sans-serif';
