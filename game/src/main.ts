import Phaser from 'phaser';
import { HudScene } from './scenes/HudScene.ts';
import { PlayScene } from './scenes/PlayScene.ts';
import { fitView, H, view } from './scenes/layout.ts';
import { isTouchUi, isUprightPhone, isWidePhone, onInterrupted } from './ui/device.ts';

const box = document.getElementById('game')!;
view.wide = isWidePhone();
if (view.wide) fitView(box.clientWidth, box.clientHeight, devicePixelRatio);

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: Math.round(view.w * view.k),
  height: Math.round(H * view.k),
  backgroundColor: '#1b1d2e',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { activePointers: 2 }, // two thumbs
  scene: [PlayScene, HudScene],
});

// A phone in a pocket, or turned upright, must not lose the fight: the pause menu opens.
game.events.once(Phaser.Core.Events.READY, () => onInterrupted(() => {
  const play = game.scene.getScene('play') as PlayScene | null;
  if (play && !play.paused && play.run.phase === 'fight') play.screens.open('menu');
}));
// Safari's toolbar slides in and out without always sending a window resize.
window.visualViewport?.addEventListener('resize', () => game.scale.refresh());
// Wide phone layout: the canvas follows the shape of the screen as Safari's bars come and go.
if (view.wide) new ResizeObserver(() => {
  const { w, k } = view;
  if (!isUprightPhone()) fitView(box.clientWidth, box.clientHeight, devicePixelRatio);
  if (view.w === w && view.k === k) return;
  game.scale.setGameSize(Math.round(view.w * view.k), Math.round(H * view.k));
  (game.scene.getScene('play') as PlayScene | null)?.fitCamera();
  if (game.scene.isActive('hud')) game.scene.getScene('hud').scene.restart(); // open screens live in PlayScene
}).observe(box);
if (isTouchUi()) window.addEventListener('contextmenu', (e) => e.preventDefault()); // long press

// Lets the automated playtest read the game state. Stripped from production builds.
if (import.meta.env.DEV) (window as unknown as { game: Phaser.Game }).game = game;
