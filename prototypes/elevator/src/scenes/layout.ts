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
export const SELL_X = TOWER_R + 34; // left edge of the sell buttons, clear of the door's awning
export const UPGRADE_X = SELL_X + 150; // left edge of the upgrade buttons, a gap after Sell
export const AIR_Y = 300;
export const TOP_OF_TOWER = GROUND - MAX_FLOORS * FLOOR_H;

/** Centre line of a floor. Works for fractions, so the elevator can use it too. */
export const floorY = (level: number) => GROUND - FLOOR_H * (level + 0.5);
export const wallX = (side: Side) => (side === 1 ? TOWER_R : TOWER_L);
export const enemyX = (side: Side, dist: number) => wallX(side) + side * dist;
export const FEET_Y = GROUND + 2; // walkers stand here, or a little nearer to the camera
export const FONT = 'system-ui, "Segoe UI", sans-serif';
