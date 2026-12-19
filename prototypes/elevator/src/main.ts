import Phaser from 'phaser';
import { HudScene } from './scenes/HudScene.ts';
import { PlayScene } from './scenes/PlayScene.ts';
import { H, W } from './scenes/layout.ts';
import { isTouchUi, onInterrupted } from './ui/device.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: W,
  height: H,
  backgroundColor: '#1b1d2e',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2 }, // two thumbs
  scene: [PlayScene, HudScene],
});

// A phone in a pocket, or turned upright, must not lose the fight. The player presses Pause to go on.
game.events.once(Phaser.Core.Events.READY, () => onInterrupted(() => {
  const play = game.scene.getScene('play') as PlayScene | null;
  if (play && !play.paused) play.togglePause(); // only pauses during a fight
}));
// Safari's toolbar slides in and out without always sending a window resize.
window.visualViewport?.addEventListener('resize', () => game.scale.refresh());
if (isTouchUi()) window.addEventListener('contextmenu', (e) => e.preventDefault()); // long press

// Lets the automated playtest read the game state. Stripped from production builds.
if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
