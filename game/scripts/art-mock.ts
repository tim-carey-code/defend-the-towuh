// Only for scripts/art-sheet.mjs: real Phaser, real loadArt, hand-placed scenes. Not part of the game.
import Phaser from 'phaser';
import { ART, artSprite, FLOOR_SLOTS, loadArt, pixelBolt, PX, snap } from '../src/art/index.ts';
import type { ArtKey } from '../src/art/index.ts';
import { ENEMIES, FLOORS } from '../src/sim/config.ts';
import type { EnemyKind, FloorKind } from '../src/sim/config.ts';
import { AIR_Y, FLOOR_H, floorY, FONT, GROUND, H, TOWER_L, TOWER_R, W } from '../src/scenes/layout.ts';

const mode = new URLSearchParams(location.search).get('mode') ?? 'fight';

class Mock extends Phaser.Scene {
  preload() { loadArt(this); }
  create() {
    const s = (key: ArtKey, x: number, y: number, frame = 0) => artSprite(this, key, x, y, frame);
    const text = (x: number, y: number, size: number, t: string, color = '#ffffff') =>
      this.add.text(x, y, t, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color });
    const fight = mode === 'fight';
    const floors: FloorKind[] = fight ? ['bowling', 'pizza', 'laundry', 'pigeon', 'pizza', 'laundry'] : mode === 'build' ? ['laundry', 'pizza', 'pigeon'] : [];

    s('bg_sky', 0, 0); s('bg_far', 0, GROUND - 120); s('bg_near', 0, GROUND); s('bg_street', 0, GROUND);
    if (!floors.length) s('lot', W / 2, GROUND);
    for (let i = floors.length + (floors.length ? 0 : 1); i < 6; i++) s('scaffold', TOWER_L, floorY(i) - FLOOR_H / 2).setAlpha(0.55);
    floors.forEach((k, i) => {
      const top = floorY(i) - FLOOR_H / 2;
      const over = fight && i === 1;
      s(`floor_${k}`, TOWER_L, top, over ? 1 : 0);
      text(TOWER_L + FLOOR_SLOTS.label.x, top + FLOOR_SLOTS.label.y, 13, FLOORS[k].name).setOrigin(0.5);
      const m = FLOOR_SLOTS.meter;
      const charge = [0.4, 0.8, 1, 1, 0, 1][i]!;
      this.add.rectangle(TOWER_L + m.x, top + m.y, snap(m.w * charge), m.h, charge === 1 ? 0xffe66d : 0xd1953a).setOrigin(0);
    });
    const top = GROUND - floors.length * FLOOR_H;
    if (floors.length) {
      s('roof', W / 2, top);
      const level = fight ? 1 : 0;
      const bottom = floorY(level) + FLOOR_H / 2 - 2;
      const x = TOWER_L + FLOOR_SLOTS.shaft.centre;
      this.add.image(x, snap(bottom - 32), 'elevator_car').setScale(PX);
      s('super', x, bottom - 8, fight ? 4 : 0);
      if (fight) s('overcharge', W / 2, floorY(1), 0);
      s('door', TOWER_R, GROUND, fight ? 1 : 0);
      s('door', TOWER_L, GROUND).setFlipX(true).setOrigin(1, 1);
    }
    const walk = (kind: EnemyKind, x: number, frame: number, hp = 1, flash = false) => {
      const y = kind === 'drone' ? AIR_Y : GROUND + 6;
      const e = s(kind, x, y, frame).setFlipX(x > W / 2);
      if (flash) e.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      if (hp < 1) {
        const by = kind === 'drone' ? y - 26 : y - ART[kind].h * PX - 4;
        this.add.rectangle(snap(x) - 18, by - 2, 36, 8, 0x14101f).setOrigin(0);
        this.add.rectangle(snap(x) - 16, by, snap(32 * hp), 4, 0x8ac926).setOrigin(0);
      }
    };
    if (fight) {
      walk('goon', 60, 0); walk('goon', 108, 1); walk('goon', 250, 2, 0.6); walk('mover', 180, 0, 0.8); walk('scooter', 340, 0); walk('scooter', 400, 2, 0.4);
      walk('drone', 120, 0); walk('drone', 330, 1, 0.5);
      walk('goon', 1190, 3); walk('goon', 1230, 1); walk('scooter', 1120, 1); walk('scooter', 1070, 3); walk('mover', 980, 2, 0.5); walk('goon', 900, 0, 0.3); walk('goon', 850, 2, 0.5, true);
      walk('drone', 1000, 1); walk('drone', 880, 0, 0.7);
      s('shot_pizza', 470, 480, 1); s('splat', 250, GROUND + 4, 1);
      s('shot_bowling', 790, 590, 0); s('impact', 980, GROUND - 24, 1);
      s('shot_pigeon', 460, 330, 0).setFlipX(true); s('shot_pigeon', 800, 335, 2); s('impact', 880, AIR_Y, 2);
      const g = this.add.graphics();
      const p0 = { x: TOWER_L, y: floorY(2) }, p1 = { x: 400, y: GROUND - 28 }, p2 = { x: 340, y: GROUND - 28 };
      for (const [a, b] of [[p0, p1], [p1, p2]] as const) {
        const pts = pixelBolt(a.x, a.y, b.x, b.y, 3);
        g.fillStyle(0x3fa7d6); for (const p of pts) g.fillRect(p.x - PX, p.y, PX * 3, PX * 2);
        g.fillStyle(0xeef1ea); for (const p of pts) g.fillRect(p.x, p.y, PX, PX);
      }
      s('shot_zap', 400, GROUND - 28, 0); s('shot_zap', 340, GROUND - 28, 1);
      s('coin', 866, 510, 0); text(880, 500, 15, '+$4', '#ffe66d');
    }

    // HUD sketch, same places as HudScene.
    this.add.rectangle(0, 0, W, 54, 0x14101f, 0.88).setOrigin(0);
    text(20, 13, 22, 'Floored  14/20'); this.add.rectangle(170, 21, 120, 12, 0x473d66).setOrigin(0); this.add.rectangle(170, 21, 84, 12, 0x8ac926).setOrigin(0);
    text(330, 13, 22, '$185', '#ffe66d'); s('coin', 314, 28, 0); text(W / 2, 13, 22, fight ? 'Wave 4 of 5   18 left' : 'Wave 4 of 5').setOrigin(0.5, 0);
    text(W - 520, 18, 16, 'M  Sound on      F  Speed 1x      P  Pause      R  Restart');
    if (fight) { text(W / 2, GROUND + 60, 18, 'W / S or click a floor: ride the elevator.   The floor you ride to fires faster until its charge runs out.', '#c9cfe6').setOrigin(0.5); return; }
    text(24, 74, 20, 'Coming next');
    (Object.keys(ENEMIES) as EnemyKind[]).forEach((k, i) => {
      s(k, 48, 172 + i * 62 - (k === "drone" ? 26 : 0)); text(94, 118 + i * 62, 17, `${ENEMIES[k].name} (${ENEMIES[k].blurb})\n4 from left, 3 from right`);
    });
    text(W - 24, 108, 17, 'Higher floors reach farther.\nLower floors hit harder.\nPoint at a floor to see its reach.', '#c9cfe6').setOrigin(1, 0).setAlign('right');
    (Object.keys(FLOORS) as FloorKind[]).forEach((k, i) => {
      const x = 24 + i * 245, y = GROUND + 60;
      this.add.rectangle(x, y - 42, 235, 84, 0x14101f).setOrigin(0).setStrokeStyle(3, FLOORS[k].color);
      s(`icon_${k}`, x + 34, y); text(x + 68, y - 31, 17, `${i + 1}  ${FLOORS[k].name}`); text(x + 68, y - 2, 16, `$${FLOORS[k].cost}  ${FLOORS[k].blurb}`, '#ffe66d');
    });
    this.add.rectangle(W - 135, GROUND + 60, 210, 44, 0x2f6238); text(W - 135, GROUND + 60, 20, 'SPACE  Start wave').setOrigin(0.5);
  }
  update() { if (this.game.loop.frame > 5) document.title = 'ready'; }
}
new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: W, height: H, backgroundColor: '#221d36', scene: [Mock], audio: { noAudio: true } });
