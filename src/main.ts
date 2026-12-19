import Phaser from 'phaser';
import { PHASER_CONFIG } from './config';
import { MainScene } from './scenes/MainScene';
import { MenuScene } from './scenes/MenuScene';
import { parseStartupParams } from './scenes/urlParams';
import './types/DebugHandle';

/**
 * Main entry point for Ants! game
 * Initializes Phaser with multi-touch support, parses optional startup URL flags,
 * and boots into either MenuScene or MainScene.
 */

const startup = parseStartupParams(window.location.search);

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: window.innerWidth || PHASER_CONFIG.CANVAS_WIDTH,
  height: window.innerHeight || PHASER_CONFIG.CANVAS_HEIGHT,
  parent: 'game-container',
  backgroundColor: PHASER_CONFIG.BACKGROUND_COLOR,
  scene: [],
  input: {
    // Support simultaneous multi-touch (required for 2-finger pinch-to-zoom on iPad)
    activePointers: 3,
  },
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
};

const game = new Phaser.Game(config);
game.scene.add('MenuScene', MenuScene, false);
game.scene.add('MainScene', MainScene, false);
game.scene.start(startup.scene, startup.config);
