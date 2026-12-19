// Placeholder art: plain shapes, but each floor and enemy keeps its own colour and outline.
import Phaser from 'phaser';
import { ENEMIES, FLOORS } from '../sim/config.ts';
import type { EnemyKind, FloorKind, Side } from '../sim/config.ts';

type G = Phaser.GameObjects.Graphics;
const INK = 0x12131c;

export function drawFloorIcon(g: G, kind: FloorKind, x: number, y: number): void {
  const { color } = FLOORS[kind];
  g.lineStyle(3, INK, 1);
  switch (kind) {
    case 'pizza':
      g.fillStyle(0xffd166).fillTriangle(x - 15, y - 13, x + 15, y - 13, x, y + 17).strokeTriangle(x - 15, y - 13, x + 15, y - 13, x, y + 17);
      g.fillStyle(color).fillCircle(x - 5, y - 6, 3.5).fillCircle(x + 5, y - 5, 3.5).fillCircle(x, y + 4, 3);
      break;
    case 'laundry':
      g.fillStyle(0xf1f5f9).fillRect(x - 15, y - 16, 30, 32).strokeRect(x - 15, y - 16, 30, 32);
      g.fillStyle(color).fillCircle(x, y + 2, 9).strokeCircle(x, y + 2, 9);
      break;
    case 'bowling':
      g.fillStyle(0x2b2d42).fillCircle(x, y, 16).strokeCircle(x, y, 16);
      g.fillStyle(0xffffff).fillCircle(x - 4, y - 7, 2.5).fillCircle(x + 4, y - 7, 2.5).fillCircle(x, y - 1, 2.5);
      break;
    case 'pigeon':
      g.fillStyle(0xcbd5e1).fillEllipse(x - 2, y + 3, 28, 18).strokeEllipse(x - 2, y + 3, 28, 18);
      g.fillCircle(x + 11, y - 8, 7).strokeCircle(x + 11, y - 8, 7);
      g.fillStyle(0xf4a259).fillTriangle(x + 17, y - 10, x + 24, y - 7, x + 17, y - 5);
      break;
  }
}

/** `side` is where the enemy comes from, so it faces the other way. */
export function drawEnemy(g: G, kind: EnemyKind, x: number, y: number, side: Side, time: number): void {
  const { color } = ENEMIES[kind];
  const f = -side; // facing
  const bob = Math.sin(time * 9 + x * 0.05) * 2;
  g.lineStyle(3, INK, 1).fillStyle(color);
  switch (kind) {
    case 'goon':
      g.fillRect(x - 8, y - 8 + bob, 16, 24).strokeRect(x - 8, y - 8 + bob, 16, 24);
      g.fillCircle(x, y - 15 + bob, 8).strokeCircle(x, y - 15 + bob, 8);
      break;
    case 'scooter':
      g.fillTriangle(x - 12 * f, y + 6, x + 12 * f, y + 6, x + 4 * f, y - 16).strokeTriangle(x - 12 * f, y + 6, x + 12 * f, y + 6, x + 4 * f, y - 16);
      g.fillCircle(x + 5 * f, y - 19, 6).strokeCircle(x + 5 * f, y - 19, 6);
      g.fillStyle(0xffffff).fillCircle(x - 12, y + 11, 5).fillCircle(x + 12, y + 11, 5).strokeCircle(x - 12, y + 11, 5).strokeCircle(x + 12, y + 11, 5);
      break;
    case 'mover':
      g.fillRect(x - 18, y - 26, 36, 42).strokeRect(x - 18, y - 26, 36, 42);
      g.lineStyle(3, 0x5c677d, 1).lineBetween(x - 18, y - 12, x + 18, y - 12).lineBetween(x - 18, y + 2, x + 18, y + 2);
      break;
    case 'drone':
      g.fillRoundedRect(x - 13, y - 5 + bob, 26, 12, 4).strokeRoundedRect(x - 13, y - 5 + bob, 26, 12, 4);
      g.lineStyle(3, 0xffffff, 0.8).lineBetween(x - 24, y - 10 + bob, x - 8, y - 10 + bob).lineBetween(x + 8, y - 10 + bob, x + 24, y - 10 + bob);
      break;
  }
}
