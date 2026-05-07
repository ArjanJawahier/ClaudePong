import Phaser from 'phaser';
import { JoinScene } from './scenes/JoinScene.js';
import { LobbyScene } from './scenes/LobbyScene.js';
import { GameScene } from './scenes/GameScene.js';
import { EndScene } from './scenes/EndScene.js';

const config = {
  type: Phaser.AUTO,
  width: 1024,
  height: 768,
  backgroundColor: '#000000',
  parent: 'game-container',
  scene: [JoinScene, LobbyScene, GameScene, EndScene],
  antialias: true,
};

new Phaser.Game(config);
