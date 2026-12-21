// Pixel art: 640x360 logical pixels shown at exactly 2x. Sources are in art/pixel/, built by scripts/build-art.mjs.
import Phaser from 'phaser';
import { ART } from './manifest.ts';
import type { ArtDef, ArtKey } from './manifest.ts';

export { ART };
export type { ArtDef, ArtKey };

export const PX = 2; // canvas pixels per art pixel

/** Nearest position on the art grid. Use it for anything that moves. */
export const snap = (v: number) => Math.round(v / PX) * PX;

/** Where things go inside a floor module, in canvas pixels from its top left corner. */
export const FLOOR_SLOTS = {
  label: { x: 62, y: 13, w: 104, h: 14 }, // centre of the sign board, and the space inside it
  meter: { x: 8, y: 58, w: 164, h: 6 },
  shaft: { x: 176, w: 40, centre: 196 },
};

/** Call in preload(). Sheets get nearest-neighbour filtering as they arrive. */
export function loadArt(scene: Phaser.Scene): void {
  for (const key of Object.keys(ART) as ArtKey[]) {
    if (scene.textures.exists(key)) continue;
    const def: ArtDef = ART[key];
    // Per texture, not `pixelArt: true` in the game config: that would make the HUD text blocky too.
    scene.load.once(`filecomplete-spritesheet-${key}`, () => scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST));
    scene.load.spritesheet(key, def.file, { frameWidth: def.w, frameHeight: def.h });
  }
}

/** Frame of an animation at `time` seconds. The game's own clock drives every sprite, so pause and 2x speed just work. */
export function animFrame(key: ArtKey, time: number, name = 'play'): number {
  const a = (ART[key] as ArtDef).anims[name];
  return a ? a.start + (Math.floor(time * a.fps) % (a.end - a.start + 1)) : 0;
}

/** A sprite at 2x, on the art grid, with the origin from the manifest. */
export function artSprite(scene: Phaser.Scene, key: ArtKey, x: number, y: number, frame = 0): Phaser.GameObjects.Sprite {
  const def: ArtDef = ART[key];
  return scene.add.sprite(snap(x), snap(y), key, frame).setOrigin(def.originX, def.originY).setScale(PX);
}

/** Lightning between two points as art-pixel squares, for Graphics.fillRect(x, y, PX, PX). Same seed, same bolt. */
export function pixelBolt(x0: number, y0: number, x1: number, y1: number, seed: number): { x: number; y: number }[] {
  const steps = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / PX));
  const nx = -(y1 - y0), ny = x1 - x0, len = Math.hypot(nx, ny) || 1;
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Triangle waves give straight zigzag segments; they fade to nothing at both ends.
    const zig = (n: number) => Math.abs((((t * n + seed * 0.37) % 1) + 1) % 1 - 0.5) * 4 - 1;
    const off = (zig(len / 46) * 9 + zig(len / 17) * 4) * Math.min(1, t * 8, (1 - t) * 8);
    out.push({ x: snap(x0 + (x1 - x0) * t + (nx / len) * off), y: snap(y0 + (y1 - y0) * t + (ny / len) * off) });
  }
  return out;
}
