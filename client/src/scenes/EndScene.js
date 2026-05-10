import Phaser from 'phaser';
import { socket } from '../socket.js';

export class EndScene extends Phaser.Scene {
  constructor() { super('EndScene'); }

  init(data) {
    this.roomId = data.roomId;
    this.isOwner = data.isOwner;
    this.stats = data.stats;
    this.winnerId = data.winnerId;
    this.players = data.players;
    this.returnedCount = 0;
    this.totalPlayers = this.players.length;
  }

  create() {
    this._drawBackground();
    this._drawWinner();
    this._drawStats();
    this._drawReturnButton();
    this._registerSocketEvents();
  }

  _drawBackground() {
    const g = this.add.graphics();
    g.fillGradientStyle(0x000000, 0x000000, 0x110022, 0x110022, 1);
    g.fillRect(0, 0, this.scale.width, this.scale.height);
  }

  _drawWinner() {
    const cx = this.scale.width / 2;
    const winner = this.players.find(p => p.id === this.winnerId);
    const winnerName = winner ? winner.name : 'Nobody';

    this.add.text(cx, 50, 'GAME OVER', {
      fontSize: '42px', fill: '#ff4444', fontFamily: 'monospace', fontStyle: 'bold'
    }).setOrigin(0.5);

    this.add.text(cx, 110, `Winner: ${winnerName}`, {
      fontSize: '28px', fill: '#ffaa00', fontFamily: 'monospace', fontStyle: 'bold'
    }).setOrigin(0.5);

    if (winner) {
      const color = Phaser.Display.Color.HexStringToColor(winner.color || '#ffffff').color;
      const trophy = this.add.circle(cx, 160, 12, color);
      this.tweens.add({ targets: trophy, y: 155, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    this.add.text(cx, 185, `Duration: ${this.stats?.duration ?? 0}s`, {
      fontSize: '14px', fill: '#446666', fontFamily: 'monospace'
    }).setOrigin(0.5);
  }

  _drawStats() {
    const goals = this.stats?.goalsByPlayer || {};
    const order = this.stats?.eliminationOrder || [];

    this.add.text(60, 215, 'PLAYER STATS', { fontSize: '14px', fill: '#446666', fontFamily: 'monospace' });

    const sorted = [...this.players].sort((a, b) => {
      const oa = order.indexOf(a.id);
      const ob = order.indexOf(b.id);
      if (oa === -1 && ob === -1) return 0;
      if (oa === -1) return -1;
      if (ob === -1) return 1;
      return oa - ob;
    });

    sorted.forEach((p, i) => {
      const y = 240 + i * 40;
      const color = Phaser.Display.Color.HexStringToColor(p.color || '#ffffff').color;
      const goalsAgainst = goals[p.id] ?? 0;
      const place = order.indexOf(p.id);
      const placeStr = place === -1 ? '🏆 WINNER' : `#${order.length - place} out`;

      this.add.rectangle(80, y + 16, 12, 12, color);
      this.add.text(92, y + 8, p.name, { fontSize: '15px', fill: '#ffffff', fontFamily: 'monospace' });
      this.add.text(280, y + 8, `${goalsAgainst} goals against`, { fontSize: '13px', fill: '#888', fontFamily: 'monospace' });
      this.add.text(480, y + 8, placeStr, { fontSize: '13px', fill: place === -1 ? '#ffaa00' : '#666', fontFamily: 'monospace' });
    });
  }

  _drawReturnButton() {
    const cx = this.scale.width / 2;
    const cy = this.scale.height - 70;

    this.add.rectangle(cx, cy, 224, 52, 0x00ffcc);
    const btn = this.add.rectangle(cx, cy, 220, 48, 0x001133).setInteractive();
    const text = this.add.text(cx, cy, 'BACK TO LOBBY', {
      fontSize: '18px', fill: '#00ffcc', fontFamily: 'monospace', fontStyle: 'bold'
    }).setOrigin(0.5);

    btn.on('pointerover', () => { btn.setFillStyle(0x00ffcc); text.setStyle({ fill: '#000' }); });
    btn.on('pointerout', () => { btn.setFillStyle(0x001133); text.setStyle({ fill: '#00ffcc' }); });
    btn.on('pointerdown', () => {
      btn.disableInteractive();
      socket.emit('returnToLobby');
    });
  }

  _registerSocketEvents() {
    socket.on('youReturnedToLobby', (lobby) => {
      socket.off('youReturnedToLobby');
      this.scene.start('LobbyScene', {
        roomId: this.roomId,
        isOwner: this.isOwner,
        name: this.players.find(p => p.id === socket.id)?.name || '',
        color: this.players.find(p => p.id === socket.id)?.color || '#ffffff',
        lobby,
      });
    });
  }

  shutdown() {
    socket.off('youReturnedToLobby');
  }
}
