import Phaser from 'phaser';
import { HudScene } from './scenes/HudScene.ts';
import { PlayScene } from './scenes/PlayScene.ts';
import { H, W } from './scenes/layout.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#1b1d2e',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [PlayScene, HudScene],
});

// Lets the automated playtest read the game state. Stripped from production builds.
if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
