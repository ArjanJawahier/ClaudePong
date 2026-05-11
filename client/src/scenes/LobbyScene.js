import Phaser from 'phaser';
import { socket } from '../socket.js';
import { CLASS_LIST } from '@shared/classes.js';
import { LIMITS } from '@shared/constants.js';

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
    this.myPaddleClass = null;
    this.classCardBorders = [];
  }

  create() {
    this._drawBackground();
    this._drawHeader();
    this._drawShareInfo();
    this._drawPlayerList();
    this._initMyClass();
    this._drawClassPicker();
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

    this.add.rectangle(cx + 80, 72, 132, 30, 0x00ffcc);
    const btn = this.add.rectangle(cx + 80, 72, 130, 28, 0x003322).setInteractive();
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
      const clsCfg = CLASS_LIST.find(c => c.id === p.paddleClass);
      if (clsCfg) {
        this.playerListContainer.add(this.add.text(178, y + 10, clsCfg.name, {
          fontSize: '11px', fill: clsCfg.color, fontFamily: 'monospace',
        }));
      }
      if (p.id === this.lobby?.owner) {
        this.playerListContainer.add(this.add.text(256, y + 8, 'HOST', {
          fontSize: '12px', fill: '#ffaa00', fontFamily: 'monospace'
        }));
      }
    });
  }

  _initMyClass() {
    const me = this.players.find(p => p.id === socket.id);
    this.myPaddleClass = me?.paddleClass || 'blue';
  }

  _drawClassPicker() {
    const cardW = 110, cardH = 44, gap = 10, cols = 5;
    const startX = 40;
    const labelY = 402;
    const firstCardY = labelY + 20 + cardH / 2;

    this.add.text(startX, labelY, 'YOUR CLASS', {
      fontSize: '12px', fill: '#446666', fontFamily: 'monospace',
    });

    this.classCardBorders = [];
    CLASS_LIST.forEach((cls, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = startX + col * (cardW + gap) + cardW / 2;
      const cardY = firstCardY + row * (cardH + gap);
      const colorInt = Phaser.Display.Color.HexStringToColor(cls.color).color;
      const isSelected = cls.id === this.myPaddleClass;

      const border = this.add.rectangle(cx, cardY, cardW + 4, cardH + 4, colorInt)
        .setAlpha(isSelected ? 1 : 0.25);
      const bg = this.add.rectangle(cx, cardY, cardW, cardH, 0x0a1a1a).setInteractive();

      this.add.text(cx, cardY - 10, cls.name.toUpperCase(), {
        fontSize: '13px', fill: cls.color, fontFamily: 'monospace', fontStyle: 'bold',
      }).setOrigin(0.5);
      this.add.text(cx, cardY + 6, cls.description.split(';')[0].split(',')[0], {
        fontSize: '9px', fill: '#888888', fontFamily: 'monospace',
        wordWrap: { width: cardW - 10 },
      }).setOrigin(0.5);

      bg.on('pointerover', () => bg.setFillStyle(0x1a1a33));
      bg.on('pointerout', () => bg.setFillStyle(0x0a1a1a));
      bg.on('pointerdown', () => {
        if (cls.id === this.myPaddleClass) return;
        this.myPaddleClass = cls.id;
        socket.emit('changeClass', { paddleClass: cls.id });
        this._refreshClassPicker();
      });

      this.classCardBorders.push(border);
    });
  }

  _refreshClassPicker() {
    CLASS_LIST.forEach((cls, i) => {
      if (this.classCardBorders[i]) {
        this.classCardBorders[i].setAlpha(cls.id === this.myPaddleClass ? 1 : 0.25);
      }
    });
  }

  _drawSettingsPanel() {
    const panelX = 700;
    this.add.text(panelX, 98, 'SETTINGS', { fontSize: '14px', fill: '#446666', fontFamily: 'monospace' });

    const L = LIMITS;
    const arr = ([min, max]) => ({ min, max });
    const fields = [
      { key: 'arenaSlots',          label: 'Arena Slots', ...arr(L.arenaSlots),          step: 1,    dynamicMin: () => this.players.length + 1 },
      { key: 'lives',               label: 'Lives',       ...arr(L.lives),               step: 1    },
      { key: 'ballCount',           label: 'Balls',       ...arr(L.ballCount),           step: 1    },
      { key: 'ballSpeed',           label: 'Ball Speed',  ...arr(L.ballSpeed),           step: 50   },
      { key: 'speedEscalationRate', label: 'Speed Rate',  ...arr(L.speedEscalationRate), step: 0.01 },
      { key: 'speedEscalationCap',  label: 'Speed Cap',   ...arr(L.speedEscalationCap),  step: 0.5  },
      { key: 'paddleWidth',         label: 'Paddle Width',...arr(L.paddleWidth),          step: 10   },
      { key: 'paddleSpeed',         label: 'Paddle Speed',...arr(L.paddleSpeed),          step: 20   },
      { key: 'maxPaddleTilt',       label: 'Max Tilt °',  ...arr(L.maxPaddleTilt),       step: 5    },
    ];

    fields.forEach((f, i) => {
      const y = 118 + i * 42;
      this.add.text(panelX, y, f.label, { fontSize: '13px', fill: '#aaaaaa', fontFamily: 'monospace' });
      const val = this.settings[f.key] ?? 0;
      const valText = this.add.text(panelX + 300, y, this._fmt(val), {
        fontSize: '14px', fill: '#00ffcc', fontFamily: 'monospace'
      }).setOrigin(1, 0);

      const minus = this.add.text(panelX + 190, y, '[-]', { fontSize: '14px', fill: '#ff6666', fontFamily: 'monospace' })
        .setInteractive();
      const plus = this.add.text(panelX + 230, y, '[+]', { fontSize: '14px', fill: '#66ff66', fontFamily: 'monospace' })
        .setInteractive();

      const update = (dir) => {
        const effectiveMin = f.dynamicMin ? f.dynamicMin() : f.min;
        let v = (this.settings[f.key] ?? 0) + dir * f.step;
        v = Math.round(v / f.step) * f.step;
        v = Math.max(effectiveMin, Math.min(f.max, v));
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
    this.add.rectangle(cx, cy, 224, 52, 0x00ffcc);
    const btn = this.add.rectangle(cx, cy, 220, 48, 0x003322).setInteractive();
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
      const me = this.players.find(p => p.id === socket.id);
      if (me && me.paddleClass !== this.myPaddleClass) {
        this.myPaddleClass = me.paddleClass;
        this._refreshClassPicker();
      }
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
