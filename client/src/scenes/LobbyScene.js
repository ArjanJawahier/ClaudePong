import Phaser from 'phaser';
import { socket } from '../socket.js';

export class LobbyScene extends Phaser.Scene {
  constructor() { super('LobbyScene'); }

  init(data) {
    this.roomId = data.roomId;
    this.isOwner = data.isOwner;
    this.myName = data.name;
    this.myColor = data.color;
    this.lobby = data.lobby;
    this.settings = data.lobby?.settings || {};
    this.players = data.lobby?.players || [];
    this.returnedCount = 0;
    this.totalPlayers = 0;
  }

  create() {
    this._drawBackground();
    this._drawHeader();
    this._drawShareInfo();
    this._drawPlayerList();
    if (this.isOwner) this._drawSettingsPanel();
    this._drawStartButton();
    this._registerSocketEvents();
  }

  _drawBackground() {
    const g = this.add.graphics();
    g.fillGradientStyle(0x000000, 0x000000, 0x001122, 0x001122, 1);
    g.fillRect(0, 0, this.scale.width, this.scale.height);
  }

  _drawHeader() {
    this.add.text(this.scale.width / 2, 30, 'LOBBY', {
      fontSize: '36px', fill: '#00ffcc', fontFamily: 'monospace', fontStyle: 'bold'
    }).setOrigin(0.5);
  }

  _drawShareInfo() {
    const cx = this.scale.width / 2;
    const shareUrl = `${window.location.origin}?room=${this.roomId}`;

    this.add.text(cx - 110, 72, `Room: ${this.roomId}`, {
      fontSize: '14px', fill: '#00ffcc', fontFamily: 'monospace', fontStyle: 'bold',
    }).setOrigin(0.5);

    const btn = this.add.rectangle(cx + 80, 72, 130, 28, 0x003322).setInteractive();
    this.add.rectangle(cx + 80, 72, 132, 30, 0x00ffcc);
    const btnText = this.add.text(cx + 80, 72, 'COPY LINK', {
      fontSize: '13px', fill: '#00ffcc', fontFamily: 'monospace', fontStyle: 'bold',
    }).setOrigin(0.5);

    btn.on('pointerover', () => { btn.setFillStyle(0x00ffcc); btnText.setStyle({ fill: '#000000' }); });
    btn.on('pointerout', () => { btn.setFillStyle(0x003322); btnText.setStyle({ fill: '#00ffcc' }); });
    btn.on('pointerdown', () => {
      navigator.clipboard?.writeText(shareUrl).then(() => {
        btnText.setText('COPIED!');
        this.time.delayedCall(1500, () => btnText.setText('COPY LINK'));
      });
    });
  }

  _drawPlayerList() {
    if (this.playerListContainer) this.playerListContainer.destroy();
    this.playerListContainer = this.add.container(40, 110);
    this.add.text(40, 98, 'PLAYERS', { fontSize: '14px', fill: '#446666', fontFamily: 'monospace' });

    this.players.forEach((p, i) => {
      const y = i * 36;
      const color = Phaser.Display.Color.HexStringToColor(p.color || '#ffffff').color;
      this.playerListContainer.add(this.add.rectangle(140, y + 16, 260, 30, 0x0a1a1a));
      this.playerListContainer.add(this.add.rectangle(22, y + 16, 16, 16, color));
      this.playerListContainer.add(this.add.text(36, y + 8, p.name, {
        fontSize: '16px', fill: '#ffffff', fontFamily: 'monospace'
      }));
      if (p.id === this.lobby?.owner) {
        this.playerListContainer.add(this.add.text(256, y + 8, 'HOST', {
          fontSize: '12px', fill: '#ffaa00', fontFamily: 'monospace'
        }));
      }
    });
  }

  _drawSettingsPanel() {
    const panelX = 420;
    this.add.text(panelX, 98, 'SETTINGS', { fontSize: '14px', fill: '#446666', fontFamily: 'monospace' });

    const fields = [
      { key: 'lives', label: 'Lives', min: 1, max: 10, step: 1 },
      { key: 'ballCount', label: 'Balls', min: 1, max: 5, step: 1 },
      { key: 'ballSpeed', label: 'Ball Speed', min: 100, max: 800, step: 50 },
      { key: 'speedEscalationRate', label: 'Speed Rate', min: 0, max: 0.2, step: 0.01 },
      { key: 'speedEscalationCap', label: 'Speed Cap', min: 1, max: 4, step: 0.5 },
      { key: 'paddleWidth', label: 'Paddle Width', min: 20, max: 120, step: 10 },
      { key: 'paddleSpeed', label: 'Paddle Speed', min: 40, max: 400, step: 20 },
      { key: 'maxPaddleTilt', label: 'Max Tilt °', min: 0, max: 60, step: 5 },
    ];

    fields.forEach((f, i) => {
      const y = 118 + i * 42;
      this.add.text(panelX, y, f.label, { fontSize: '13px', fill: '#aaaaaa', fontFamily: 'monospace' });
      const val = this.settings[f.key] ?? 0;
      const valText = this.add.text(panelX + 280, y, this._fmt(val), {
        fontSize: '14px', fill: '#00ffcc', fontFamily: 'monospace'
      }).setOrigin(1, 0);

      const minus = this.add.text(panelX + 190, y, '[-]', { fontSize: '14px', fill: '#ff6666', fontFamily: 'monospace' })
        .setInteractive();
      const plus = this.add.text(panelX + 230, y, '[+]', { fontSize: '14px', fill: '#66ff66', fontFamily: 'monospace' })
        .setInteractive();

      const update = (dir) => {
        let v = (this.settings[f.key] ?? 0) + dir * f.step;
        v = Math.round(v / f.step) * f.step;
        v = Math.max(f.min, Math.min(f.max, v));
        this.settings[f.key] = v;
        valText.setText(this._fmt(v));
        socket.emit('updateSettings', { [f.key]: v });
      };
      minus.on('pointerdown', () => update(-1));
      plus.on('pointerdown', () => update(1));
    });
  }

  _fmt(v) {
    return Number.isInteger(v) ? String(v) : v.toFixed(2);
  }

  _drawStartButton() {
    if (!this.isOwner) {
      this.add.text(this.scale.width / 2, this.scale.height - 60, 'Waiting for host to start...', {
        fontSize: '16px', fill: '#446666', fontFamily: 'monospace'
      }).setOrigin(0.5);
      return;
    }

    const cx = this.scale.width / 2;
    const cy = this.scale.height - 60;
    const btn = this.add.rectangle(cx, cy, 220, 48, 0x003322).setInteractive();
    const border = this.add.rectangle(cx, cy, 224, 52, 0x00ffcc);
    const text = this.add.text(cx, cy, 'START GAME', {
      fontSize: '22px', fill: '#00ffcc', fontFamily: 'monospace', fontStyle: 'bold'
    }).setOrigin(0.5);

    btn.on('pointerover', () => { btn.setFillStyle(0x00ffcc); text.setStyle({ fill: '#000' }); });
    btn.on('pointerout', () => { btn.setFillStyle(0x003322); text.setStyle({ fill: '#00ffcc' }); });
    btn.on('pointerdown', () => {
      const minPlayers = import.meta.env.DEV ? 1 : 2;
      if (this.players.length < minPlayers) { alert('Need at least 2 players!'); return; }
      socket.emit('startGame');
    });
  }

  _registerSocketEvents() {
    socket.on('lobbyUpdate', (lobby) => {
      this.lobby = lobby;
      this.players = lobby.players;
      this.settings = lobby.settings;
      this._drawPlayerList();
    });

    socket.on('settingsUpdate', (settings) => {
      this.settings = settings;
    });

    socket.on('ownerChanged', ({ newOwner }) => {
      if (socket.id === newOwner) {
        this.isOwner = true;
        this.scene.restart({ roomId: this.roomId, isOwner: true, name: this.myName, color: this.myColor, lobby: this.lobby });
      }
    });

    socket.on('gameStart', (data) => {
      socket.off('lobbyUpdate');
      socket.off('settingsUpdate');
      socket.off('ownerChanged');
      socket.off('gameStart');
      this.scene.start('GameScene', {
        roomId: this.roomId,
        isOwner: this.isOwner,
        myId: socket.id,
        settings: data.settings,
        players: data.players,
      });
    });

    socket.on('allReturnedToLobby', (lobby) => {
      this.lobby = lobby;
      this.players = lobby.players;
      this.settings = lobby.settings;
      this._drawPlayerList();
    });

    socket.on('lobbyReturnUpdate', ({ returned, total }) => {
      this.returnedCount = returned;
      this.totalPlayers = total;
      if (this.returnText) this.returnText.setText(`${returned}/${total} returned to lobby`);
      else {
        this.returnText = this.add.text(this.scale.width / 2, this.scale.height - 110, `${returned}/${total} returned to lobby`, {
          fontSize: '14px', fill: '#446666', fontFamily: 'monospace'
        }).setOrigin(0.5);
      }
    });
  }

  shutdown() {
    socket.off('lobbyUpdate');
    socket.off('settingsUpdate');
    socket.off('ownerChanged');
    socket.off('gameStart');
    socket.off('allReturnedToLobby');
    socket.off('lobbyReturnUpdate');
  }
}
