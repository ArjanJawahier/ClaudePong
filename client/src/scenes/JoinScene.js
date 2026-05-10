import Phaser from 'phaser';
import { socket } from '../socket.js';
import { DEV_PLAYER } from '@shared/dev.config.js';

const COLORS = ['#ff4444','#44aaff','#44ff88','#ffaa00','#ff44ff','#00ffff','#ff8844','#88ff44'];

export class JoinScene extends Phaser.Scene {
  constructor() { super('JoinScene'); }

  create() {
    socket.connect();

    const storedRoomId = sessionStorage.getItem('pong_room_id');
    const storedClientId = sessionStorage.getItem('pong_client_id');
    if (storedRoomId && storedClientId) {
      socket.emit('rejoinRoom', { roomId: storedRoomId, clientId: storedClientId }, (res) => {
        if (!res.error) {
          if (res.gameInProgress) {
            this.scene.start('GameScene', {
              roomId: res.roomId,
              isOwner: res.isOwner,
              myId: socket.id,
              settings: res.settings,
              players: res.players,
            });
          } else {
            this.scene.start('LobbyScene', { ...res });
          }
          return;
        }
        sessionStorage.removeItem('pong_room_id');
      });
    }

    const cx = this.scale.width / 2;
    const cy = this.scale.height / 2;

    this._drawTitle();

    const roomCode = this._getRoomCodeFromUrl();
    const isJoining = !!roomCode;

    this.add.text(cx, cy - 140, isJoining ? `Joining room: ${roomCode}` : 'Create or Join a Room', {
      fontSize: '18px', fill: '#888', fontFamily: 'monospace'
    }).setOrigin(0.5);

    this._createNameInput(cx, cy - 80);
    this._createColorPicker(cx, cy + 20);
    if (import.meta.env.DEV) this._applyDevDefaults();

    const btnText = isJoining ? 'JOIN GAME' : 'CREATE ROOM';
    const btn = this._createButton(cx, cy + 140, btnText);
    btn.on('pointerdown', () => {
      const name = this.nameValue?.trim() || 'Player';
      const color = this.selectedColor || COLORS[0];
      if (isJoining) {
        this._joinRoom(roomCode, name, color);
      } else {
        this._createRoom(name, color);
      }
    });

    if (!isJoining) {
      this.add.text(cx, cy + 190, 'or enter room code:', {
        fontSize: '14px', fill: '#555', fontFamily: 'monospace'
      }).setOrigin(0.5);
      this._createRoomCodeInput(cx, cy + 220);
    }
  }

  _drawTitle() {
    const cx = this.scale.width / 2;
    const title = this.add.text(cx, 60, 'CLAUDEPONG', {
      fontSize: '48px', fill: '#ffffff', fontFamily: 'monospace', fontStyle: 'bold'
    }).setOrigin(0.5);

    this.tweens.add({
      targets: title,
      alpha: { from: 0.7, to: 1 },
      duration: 1200,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.add.text(cx, 110, 'circular multiplayer pong', {
      fontSize: '16px', fill: '#444', fontFamily: 'monospace'
    }).setOrigin(0.5);
  }

  _createNameInput(cx, y) {
    this.nameValue = '';
    const bg = this.add.rectangle(cx, y, 280, 40, 0x111111).setInteractive();
    this.add.rectangle(cx, y, 282, 42, 0x444444);
    this.add.rectangle(cx, y, 280, 40, 0x111111);

    this.nameText = this.add.text(cx, y, 'Enter name...', {
      fontSize: '18px', fill: '#555', fontFamily: 'monospace'
    }).setOrigin(0.5);

    this.input.keyboard.on('keydown', (e) => {
      if (e.key === 'Backspace') {
        this.nameValue = this.nameValue.slice(0, -1);
      } else if (e.key.length === 1 && this.nameValue.length < 16) {
        this.nameValue += e.key;
      }
      this.nameText.setText(this.nameValue || 'Enter name...');
      this.nameText.setStyle({ fill: this.nameValue ? '#ffffff' : '#555' });
    });
  }

  _createColorPicker(cx, y) {
    this.selectedColor = COLORS[0];
    this.add.text(cx, y - 24, 'Choose color:', {
      fontSize: '14px', fill: '#888', fontFamily: 'monospace'
    }).setOrigin(0.5);

    const swatchSize = 28;
    const gap = 8;
    const totalW = COLORS.length * (swatchSize + gap) - gap;
    const startX = cx - totalW / 2;

    this.colorSwatches = [];
    COLORS.forEach((color, i) => {
      const x = startX + i * (swatchSize + gap) + swatchSize / 2;
      const border = this.add.rectangle(x, y + 10, swatchSize + 4, swatchSize + 4, 0xffffff).setAlpha(i === 0 ? 1 : 0);
      const swatch = this.add.rectangle(x, y + 10, swatchSize, swatchSize, Phaser.Display.Color.HexStringToColor(color).color)
        .setInteractive();
      swatch.on('pointerdown', () => {
        this.selectedColor = color;
        this.colorSwatches.forEach((s, j) => s.border.setAlpha(j === i ? 1 : 0));
      });
      swatch.on('pointerover', () => swatch.setScale(1.15));
      swatch.on('pointerout', () => swatch.setScale(1));
      this.colorSwatches.push({ swatch, border });
    });
  }

  _createRoomCodeInput(cx, y) {
    this.roomCodeValue = '';
    this.add.rectangle(cx, y, 200, 36, 0x111111);
    this.add.rectangle(cx, y, 202, 38, 0x333333);
    this.roomCodeText = this.add.text(cx, y, '______', {
      fontSize: '22px', fill: '#666', fontFamily: 'monospace', letterSpacing: 8
    }).setOrigin(0.5);

    this.input.keyboard.on('keydown', (e) => {
      if (e.key === 'Enter' && this.roomCodeValue.length === 6) {
        const name = this.nameValue?.trim() || 'Player';
        const color = this.selectedColor || COLORS[0];
        this._joinRoom(this.roomCodeValue, name, color);
        return;
      }
      if (e.key === 'Backspace') {
        this.roomCodeValue = this.roomCodeValue.slice(0, -1);
      } else if (e.key.length === 1 && /[A-Za-z0-9]/.test(e.key) && this.roomCodeValue.length < 6) {
        this.roomCodeValue += e.key.toUpperCase();
      }
      const display = this.roomCodeValue.padEnd(6, '_');
      this.roomCodeText.setText(display);
      this.roomCodeText.setStyle({ fill: this.roomCodeValue ? '#ffffff' : '#666' });
    });
  }

  _createButton(cx, y, label) {
    const btn = this.add.rectangle(cx, y, 200, 44, 0x222222).setInteractive();
    this.add.rectangle(cx, y, 202, 46, 0x00ffcc).setDepth(-1);
    const text = this.add.text(cx, y, label, {
      fontSize: '18px', fill: '#00ffcc', fontFamily: 'monospace', fontStyle: 'bold'
    }).setOrigin(0.5);
    btn.on('pointerover', () => { btn.setFillStyle(0x00ffcc); text.setStyle({ fill: '#000000' }); });
    btn.on('pointerout', () => { btn.setFillStyle(0x222222); text.setStyle({ fill: '#00ffcc' }); });
    return btn;
  }

  _applyDevDefaults() {
    this.nameValue = DEV_PLAYER.name;
    this.nameText.setText(this.nameValue);
    this.nameText.setStyle({ fill: '#ffffff' });
    const idx = COLORS.indexOf(DEV_PLAYER.color);
    if (idx !== -1) {
      this.selectedColor = DEV_PLAYER.color;
      this.colorSwatches.forEach((s, j) => s.border.setAlpha(j === idx ? 1 : 0));
    }
  }

  _getOrCreateClientId() {
    let id = sessionStorage.getItem('pong_client_id');
    if (!id) {
      id = crypto.randomUUID();
      sessionStorage.setItem('pong_client_id', id);
    }
    return id;
  }

  _createRoom(name, color) {
    const clientId = this._getOrCreateClientId();
    socket.emit('createRoom', { name, color, clientId }, (res) => {
      if (res.error) { console.error(res.error); return; }
      sessionStorage.setItem('pong_room_id', res.roomId);
      this.scene.start('LobbyScene', { ...res, name, color });
    });
  }

  _joinRoom(roomId, name, color) {
    const clientId = this._getOrCreateClientId();
    socket.emit('joinRoom', { roomId, name, color, clientId }, (res) => {
      if (res.error) { alert(res.error); return; }
      sessionStorage.setItem('pong_room_id', res.roomId);
      this.scene.start('LobbyScene', { ...res, name, color });
    });
  }

  _getRoomCodeFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const path = window.location.pathname.split('/');
    return params.get('room') || (path[1] === 'room' ? path[2] : null);
  }
}
