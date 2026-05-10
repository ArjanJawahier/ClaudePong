import Phaser from 'phaser';
import { socket } from '../socket.js';
import { DEV_PLAYER } from '@shared/dev.config.js';
import { CLASS_LIST } from '@shared/classes.js';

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

    this.add.text(cx, cy - 170, isJoining ? `Joining room: ${roomCode}` : 'Create or Join a Room', {
      fontSize: '18px', fill: '#888', fontFamily: 'monospace',
    }).setOrigin(0.5);

    this._createNameInput(cx, cy - 110);
    this._createClassPicker(cx, cy - 20);
    if (import.meta.env.DEV) this._applyDevDefaults();

    const btnText = isJoining ? 'JOIN GAME' : 'CREATE ROOM';
    const btn = this._createButton(cx, cy + 130, btnText);
    btn.on('pointerdown', () => {
      const name = this.nameValue?.trim() || 'Player';
      const paddleClass = this.selectedClass || CLASS_LIST[0].id;
      if (isJoining) {
        this._joinRoom(roomCode, name, paddleClass);
      } else {
        this._createRoom(name, paddleClass);
      }
    });

    if (!isJoining) {
      this.add.text(cx, cy + 180, 'or enter room code:', {
        fontSize: '14px', fill: '#555', fontFamily: 'monospace',
      }).setOrigin(0.5);
      this._createRoomCodeInput(cx, cy + 210);
    }
  }

  _drawTitle() {
    const cx = this.scale.width / 2;
    const title = this.add.text(cx, 60, 'CLAUDEPONG', {
      fontSize: '48px', fill: '#ffffff', fontFamily: 'monospace', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.tweens.add({
      targets: title,
      alpha: { from: 0.7, to: 1 },
      duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
    });
    this.add.text(cx, 110, 'circular multiplayer pong', {
      fontSize: '16px', fill: '#444', fontFamily: 'monospace',
    }).setOrigin(0.5);
  }

  _createNameInput(cx, y) {
    this.nameValue = '';
    this.activeInput = 'name';
    this.nameBorder = this.add.rectangle(cx, y, 282, 42, 0x00ffcc);
    this.add.rectangle(cx, y, 280, 40, 0x111111);
    this.nameText = this.add.text(cx, y, 'Enter name...', {
      fontSize: '18px', fill: '#555', fontFamily: 'monospace',
    }).setOrigin(0.5);
    const hit = this.add.rectangle(cx, y, 280, 40, 0x000000, 0).setInteractive();
    hit.on('pointerdown', () => this._setFocus('name'));

    this.input.keyboard.on('keydown', (e) => {
      if (this.activeInput === 'name') {
        if (e.key === 'Backspace') this.nameValue = this.nameValue.slice(0, -1);
        else if (e.key === 'Tab') { e.preventDefault?.(); this._setFocus('roomCode'); return; }
        else if (e.key.length === 1 && this.nameValue.length < 16) this.nameValue += e.key;
        this.nameText.setText(this.nameValue || 'Enter name...');
        this.nameText.setStyle({ fill: this.nameValue ? '#ffffff' : '#555' });
      }
    });
  }

  _setFocus(field) {
    this.activeInput = field;
    this.nameBorder?.setFillStyle(field === 'name' ? 0x00ffcc : 0x444444);
    this.roomCodeBorder?.setFillStyle(field === 'roomCode' ? 0x00ffcc : 0x333333);
  }

  _createClassPicker(cx, y) {
    this.selectedClass = CLASS_LIST[0].id;
    this.classCards = [];

    this.add.text(cx, y - 40, 'Choose class:', {
      fontSize: '14px', fill: '#888', fontFamily: 'monospace',
    }).setOrigin(0.5);

    const cardW = 180, cardH = 70, gap = 12;
    const totalW = CLASS_LIST.length * (cardW + gap) - gap;
    const startX = cx - totalW / 2;

    CLASS_LIST.forEach((cls, i) => {
      const cardX = startX + i * (cardW + gap) + cardW / 2;
      const cardY = y + 12;
      const colorInt = Phaser.Display.Color.HexStringToColor(cls.color).color;

      const border = this.add.rectangle(cardX, cardY, cardW + 4, cardH + 4, colorInt).setAlpha(i === 0 ? 1 : 0.25);
      const bg = this.add.rectangle(cardX, cardY, cardW, cardH, 0x111122).setInteractive();

      this.add.text(cardX, cardY - 16, cls.name.toUpperCase(), {
        fontSize: '15px', fill: cls.color, fontFamily: 'monospace', fontStyle: 'bold',
      }).setOrigin(0.5);

      this.add.text(cardX, cardY + 4, cls.description, {
        fontSize: '11px', fill: '#aaaaaa', fontFamily: 'monospace',
        wordWrap: { width: cardW - 10 },
      }).setOrigin(0.5, 0);

      bg.on('pointerdown', () => {
        this.selectedClass = cls.id;
        this.classCards.forEach((c, j) => c.border.setAlpha(j === i ? 1 : 0.25));
      });
      bg.on('pointerover', () => bg.setFillStyle(0x1a1a33));
      bg.on('pointerout', () => bg.setFillStyle(0x111122));

      this.classCards.push({ id: cls.id, border });
    });
  }

  _createRoomCodeInput(cx, y) {
    this.roomCodeValue = '';
    this.roomCodeBorder = this.add.rectangle(cx, y, 202, 38, 0x333333);
    this.add.rectangle(cx, y, 200, 36, 0x111111);
    this.roomCodeText = this.add.text(cx, y, '______', {
      fontSize: '22px', fill: '#666', fontFamily: 'monospace', letterSpacing: 8,
    }).setOrigin(0.5);
    const hit = this.add.rectangle(cx, y, 200, 36, 0x000000, 0).setInteractive();
    hit.on('pointerdown', () => this._setFocus('roomCode'));

    this.input.keyboard.on('keydown', (e) => {
      if (this.activeInput === 'roomCode') {
        if (e.key === 'Enter' && this.roomCodeValue.length === 6) {
          const name = this.nameValue?.trim() || 'Player';
          this._joinRoom(this.roomCodeValue, name, this.selectedClass || CLASS_LIST[0].id);
          return;
        }
        if (e.key === 'Tab') { e.preventDefault?.(); this._setFocus('name'); return; }
        if (e.key === 'Backspace') this.roomCodeValue = this.roomCodeValue.slice(0, -1);
        else if (e.key.length === 1 && /[A-Za-z0-9]/.test(e.key) && this.roomCodeValue.length < 6)
          this.roomCodeValue += e.key.toUpperCase();
        this.roomCodeText.setText(this.roomCodeValue.padEnd(6, '_'));
        this.roomCodeText.setStyle({ fill: this.roomCodeValue ? '#ffffff' : '#666' });
      }
    });
  }

  _createButton(cx, y, label) {
    const btn = this.add.rectangle(cx, y, 200, 44, 0x222222).setInteractive();
    this.add.rectangle(cx, y, 202, 46, 0x00ffcc).setDepth(-1);
    const text = this.add.text(cx, y, label, {
      fontSize: '18px', fill: '#00ffcc', fontFamily: 'monospace', fontStyle: 'bold',
    }).setOrigin(0.5);
    btn.on('pointerover', () => { btn.setFillStyle(0x00ffcc); text.setStyle({ fill: '#000000' }); });
    btn.on('pointerout', () => { btn.setFillStyle(0x222222); text.setStyle({ fill: '#00ffcc' }); });
    return btn;
  }

  _applyDevDefaults() {
    this.nameValue = DEV_PLAYER.name;
    this.nameText.setText(this.nameValue);
    this.nameText.setStyle({ fill: '#ffffff' });
  }

  _getOrCreateClientId() {
    let id = sessionStorage.getItem('pong_client_id');
    if (!id) { id = crypto.randomUUID(); sessionStorage.setItem('pong_client_id', id); }
    return id;
  }

  _createRoom(name, paddleClass) {
    const clientId = this._getOrCreateClientId();
    socket.emit('createRoom', { name, paddleClass, clientId }, (res) => {
      if (res.error) { console.error(res.error); return; }
      sessionStorage.setItem('pong_room_id', res.roomId);
      this.scene.start('LobbyScene', { ...res, name });
    });
  }

  _joinRoom(roomId, name, paddleClass) {
    const clientId = this._getOrCreateClientId();
    socket.emit('joinRoom', { roomId, name, paddleClass, clientId }, (res) => {
      if (res.error) { alert(res.error); return; }
      sessionStorage.setItem('pong_room_id', res.roomId);
      this.scene.start('LobbyScene', { ...res, name });
    });
  }

  _getRoomCodeFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const path = window.location.pathname.split('/');
    return params.get('room') || (path[1] === 'room' ? path[2] : null);
  }
}
