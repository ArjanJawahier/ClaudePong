import Phaser from 'phaser';
import { socket } from '../socket.js';
import { sfxPaddleHit, sfxWallHit, sfxGoal, sfxEliminated, sfxCountdown, sfxGo } from '../audio.js';
import { ARENA_RADIUS as SERVER_ARENA_RADIUS, BALL_RADIUS, PADDLE_THICKNESS, PADDLE_INSET } from '@shared/constants.js';

const ARENA_RADIUS = 300;
const GLOW_COLOR = 0x00ffcc;
const STONE_COLOR = 0x888888;
const LABEL_RADIUS = ARENA_RADIUS + 52;
const COORD_SCALE = ARENA_RADIUS / SERVER_ARENA_RADIUS;

function _clipToCircle(x, y, cx, cy, r) {
  const dx = x - cx, dy = y - cy;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist <= r) return [x, y];
  return [cx + dx / dist * r, cy + dy / dist * r];
}

export class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }

  init(data) {
    this.roomId = data.roomId;
    this.isOwner = data.isOwner;
    this.myId = data.myId;
    this.settings = data.settings;
    this.players = data.players;
    this.gameState = null;
    this.rotationOffset = 0;

    this.wallGfx = null;
    this.paddleGfx = null;
    this.ballObjects = new Map();

    this.lastElimHash = null;
    this.lastPaddleHash = null;

    this.keys = null;
    this.lastInputSent = {};
    this._lastTiltSent = 0;
    this.hudLabels = [];
  }

  create() {
    const { width, height } = this.scale;
    this.arenaCenter = { x: width / 2, y: height / 2 };

    // Rotate field so this player's goal appears at the bottom (π/2)
    const myIndex = this.players.findIndex(p => p.id === this.myId);
    if (myIndex >= 0) {
      const myGoalCenter = myIndex * (Math.PI * 2 / this.players.length);
      this.rotationOffset = Math.PI / 2 - myGoalCenter;
    }

    this.input.setDefaultCursor('crosshair');
    this._drawDecorativeBackground();

    this.wallGfx = this.add.graphics().setDepth(1);
    this.paddleGfx = this.add.graphics().setDepth(2);

    this._setupHudLabels();
    this._setupInput();
    this._setupCountdown();
    this._registerSocketEvents();
  }

  _drawDecorativeBackground() {
    const { x, y } = this.arenaCenter;
    const bg = this.add.graphics().setDepth(0);
    bg.lineStyle(1, 0x001a1a, 0.4);
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
      const ra = a + this.rotationOffset;
      bg.beginPath();
      bg.moveTo(x, y);
      bg.lineTo(x + Math.cos(ra) * ARENA_RADIUS, y + Math.sin(ra) * ARENA_RADIUS);
      bg.strokePath();
    }
    bg.lineStyle(1, 0x002233, 0.3);
    bg.strokeCircle(x, y, ARENA_RADIUS * 0.5);
    bg.strokeCircle(x, y, ARENA_RADIUS * 0.25);
  }

  _setupHudLabels() {
    const { x: cx, y: cy } = this.arenaCenter;
    this.hudLabels = this.players.map((p, i) => {
      const goalCenter = i * (Math.PI * 2 / this.players.length);
      const displayAngle = goalCenter + this.rotationOffset;
      const lx = cx + Math.cos(displayAngle) * LABEL_RADIUS;
      const ly = cy + Math.sin(displayAngle) * LABEL_RADIUS;
      const nameText = this.add.text(lx, ly - 10, p.name.substring(0, 10), {
        fontSize: '12px', fill: '#ffffff', fontFamily: 'monospace',
      }).setOrigin(0.5, 1).setDepth(5);
      const heartsText = this.add.text(lx, ly + 2, '♥'.repeat(this.settings.lives), {
        fontSize: '11px', fill: '#ff4444', fontFamily: 'monospace',
      }).setOrigin(0.5, 0).setDepth(5);
      return { playerId: p.id, nameText, heartsText };
    });
  }

  _setupInput() {
    this.keys = this.input.keyboard.addKeys({
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      d: Phaser.Input.Keyboard.KeyCodes.D,
    });
  }

  _setupCountdown() {
    const { x, y } = this.arenaCenter;
    this.countdownText = this.add.text(x, y, '', {
      fontSize: '110px', fill: '#ffffff', fontFamily: 'monospace', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(10).setAlpha(0);
  }

  _registerSocketEvents() {
    socket.on('state', (state) => { this.gameState = state; });

    socket.on('events', (events) => {
      for (const e of events) this._handleEvent(e);
    });

    socket.on('gameOver', (data) => {
      socket.off('state');
      socket.off('events');
      socket.off('gameOver');
      this.time.delayedCall(600, () => {
        this.scene.start('EndScene', {
          roomId: this.roomId,
          isOwner: this.isOwner,
          stats: data.stats,
          winnerId: data.winnerId,
          players: this.players,
        });
      });
    });
  }

  _handleEvent(e) {
    switch (e.type) {
      case 'countdown': sfxCountdown(); this._showCountdown(e.value); break;
      case 'go': sfxGo(); this._showCountdown('GO!'); break;
      case 'paddleHit': sfxPaddleHit(); break;
      case 'wallHit': sfxWallHit(); break;
      case 'ballCollision': sfxPaddleHit(); break;
      case 'goal': if (e.playerId === this.myId) sfxGoal(); this._onGoal(e.playerId, e.livesLeft); break;
      case 'eliminated': sfxEliminated(); this._onEliminated(e.playerId); break;
    }
  }

  _showCountdown(val) {
    this.countdownText.setText(String(val)).setAlpha(1).setScale(1.4);
    this.tweens.add({
      targets: this.countdownText,
      alpha: 0, scaleX: 0.8, scaleY: 0.8,
      duration: 750, ease: 'Expo.easeOut',
    });
  }

  _onGoal(playerId, livesLeft) {
    const label = this.hudLabels.find(l => l.playerId === playerId);
    if (label) label.heartsText.setText('♥'.repeat(Math.max(0, livesLeft)));
    if (playerId === this.myId) this.cameras.main.flash(180, 255, 40, 40, true);
  }

  _onEliminated(playerId) {
    const label = this.hudLabels.find(l => l.playerId === playerId);
    if (label) {
      label.heartsText.setText('✕').setStyle({ fill: '#444444' });
      label.nameText.setStyle({ fill: '#444444' });
    }
  }

  update() {
    if (this.gameState) {
      this._updateWalls(this.gameState.players);
      this._updatePaddles(this.gameState.players);
      this._updateBalls(this.gameState.balls);
    }
    this._sendInput();
    this._sendMouseTilt();
  }

  _updateWalls(players) {
    const hash = players.map(p => p.eliminated ? '1' : '0').join('');
    if (hash === this.lastElimHash) return;
    this.lastElimHash = hash;

    const { x: cx, y: cy } = this.arenaCenter;
    const N = players.length;
    const R = this.rotationOffset;
    this.wallGfx.clear();

    for (let i = 0; i < N; i++) {
      const curr = players[i];
      const next = players[(i + 1) % N];
      const wallStart = curr.goalEnd;
      const wallLen = ((next.goalStart - wallStart) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (wallLen > 0.01) {
        this.wallGfx.lineStyle(4, STONE_COLOR, 0.9);
        this.wallGfx.beginPath();
        this.wallGfx.arc(cx, cy, ARENA_RADIUS, wallStart + R, wallStart + wallLen + R, false);
        this.wallGfx.strokePath();
      }
    }

    for (const p of players) {
      const pColor = Phaser.Display.Color.HexStringToColor(p.color || '#ffffff').color;
      if (p.eliminated) {
        this.wallGfx.lineStyle(4, STONE_COLOR, 0.9);
      } else {
        this.wallGfx.lineStyle(2, pColor, 0.25);
      }
      this.wallGfx.beginPath();
      this.wallGfx.arc(cx, cy, ARENA_RADIUS, p.goalStart + R, p.goalEnd + R, false);
      this.wallGfx.strokePath();
    }
  }

  _updatePaddles(players) {
    const hash = players.map(p =>
      p.eliminated ? 'x' : `${p.paddleAngle.toFixed(3)},${p.paddleTilt.toFixed(3)}`
    ).join('|');
    if (hash === this.lastPaddleHash) return;
    this.lastPaddleHash = hash;

    const { x: cx, y: cy } = this.arenaCenter;
    const R = this.rotationOffset;
    this.paddleGfx.clear();

    for (const p of players) {
      if (p.eliminated) continue;
      const pColor = Phaser.Display.Color.HexStringToColor(p.color || '#ffffff').color;
      const displayAngle = p.paddleAngle + R;
      const r = ARENA_RADIUS - PADDLE_INSET * COORD_SCALE;

      // Paddle center
      const midDist = Math.cos(p.paddleHalfWidth) * r;
      const px = cx + Math.cos(displayAngle) * midDist;
      const py = cy + Math.sin(displayAngle) * midDist;

      // Outward normal and tangent in screen-space
      const nx = Math.cos(displayAngle + p.paddleTilt);
      const ny = Math.sin(displayAngle + p.paddleTilt);
      const tx = -Math.sin(displayAngle + p.paddleTilt);
      const ty =  Math.cos(displayAngle + p.paddleTilt);

      const halfLen   = Math.sin(p.paddleHalfWidth) * r;
      const halfThick = (PADDLE_THICKNESS / 2) * COORD_SCALE;

      // 4 corners: front = toward center (-n), back = toward wall (+n)
      const flx = px - nx * halfThick - tx * halfLen;
      const fly = py - ny * halfThick - ty * halfLen;
      const frx = px - nx * halfThick + tx * halfLen;
      const fry = py - ny * halfThick + ty * halfLen;
      const brx = px + nx * halfThick + tx * halfLen;
      const bry = py + ny * halfThick + ty * halfLen;
      const blx = px + nx * halfThick - tx * halfLen;
      const bly = py + ny * halfThick - ty * halfLen;

      // Dark fill
      this.paddleGfx.fillStyle(0x112222, 0.85);
      this.paddleGfx.beginPath();
      this.paddleGfx.moveTo(flx, fly);
      this.paddleGfx.lineTo(frx, fry);
      this.paddleGfx.lineTo(brx, bry);
      this.paddleGfx.lineTo(blx, bly);
      this.paddleGfx.closePath();
      this.paddleGfx.fillPath();

      // Colored outline
      this.paddleGfx.lineStyle(2, pColor, 1);
      this.paddleGfx.beginPath();
      this.paddleGfx.moveTo(flx, fly);
      this.paddleGfx.lineTo(frx, fry);
      this.paddleGfx.lineTo(brx, bry);
      this.paddleGfx.lineTo(blx, bly);
      this.paddleGfx.closePath();
      this.paddleGfx.strokePath();

      // Front-face highlight (toward center)
      this.paddleGfx.lineStyle(3, 0xffffff, 0.45);
      this.paddleGfx.beginPath();
      this.paddleGfx.moveTo(flx, fly);
      this.paddleGfx.lineTo(frx, fry);
      this.paddleGfx.strokePath();
    }
  }

  _updateBalls(balls) {
    const { x: cx, y: cy } = this.arenaCenter;
    const cos = Math.cos(this.rotationOffset);
    const sin = Math.sin(this.rotationOffset);

    for (const [id, obj] of this.ballObjects) {
      if (!balls.find(b => b.id === id)) {
        obj.glow1.destroy();
        obj.glow2.destroy();
        obj.core.destroy();
        this.ballObjects.delete(id);
      }
    }

    for (const ball of balls) {
      const bx = cx + (ball.x * cos - ball.y * sin) * COORD_SCALE;
      const by = cy + (ball.x * sin + ball.y * cos) * COORD_SCALE;

      if (this.ballObjects.has(ball.id)) {
        const obj = this.ballObjects.get(ball.id);
        obj.glow1.setPosition(bx, by);
        obj.glow2.setPosition(bx, by);
        obj.core.setPosition(bx, by);
      } else {
        const glow1 = this.add.circle(bx, by, BALL_RADIUS * 2, GLOW_COLOR).setAlpha(0.42).setDepth(3);
        const glow2 = this.add.circle(bx, by, BALL_RADIUS * 1.2, GLOW_COLOR).setAlpha(0.82).setDepth(3);
        const core = this.add.circle(bx, by, BALL_RADIUS, 0xffffff).setDepth(3);
        this.ballObjects.set(ball.id, { glow1, glow2, core });
      }
    }
  }

  _sendInput() {
    const left = this.keys.left.isDown || this.keys.a.isDown;
    const right = this.keys.right.isDown || this.keys.d.isDown;
    if (left !== this.lastInputSent.left || right !== this.lastInputSent.right) {
      socket.emit('input', { left, right });
      this.lastInputSent = { ...this.lastInputSent, left, right };
    }
  }

  _sendMouseTilt() {
    const now = Date.now();
    if (now - this._lastTiltSent < 50) return;

    if (!this.gameState) return;
    const myState = this.gameState.players.find(p => p.id === this.myId);
    if (!myState) return;

    const { x: cx, y: cy } = this.arenaCenter;
    const displayAngle = myState.paddleAngle + this.rotationOffset;
    const px = cx + Math.cos(displayAngle) * (ARENA_RADIUS - PADDLE_INSET * COORD_SCALE);
    const py = cy + Math.sin(displayAngle) * (ARENA_RADIUS - PADDLE_INSET * COORD_SCALE);

    const relX = this.input.mousePointer.x - px;
    const relY = this.input.mousePointer.y - py;
    if (relX * relX + relY * relY < 100) return;

    // Project mouse offset onto paddle's inward-radial and tangential axes
    const radial = relX * (-Math.cos(displayAngle)) + relY * (-Math.sin(displayAngle));
    const tangential = relX * Math.cos(displayAngle + Math.PI / 2) + relY * Math.sin(displayAngle + Math.PI / 2);

    const maxTilt = ((this.settings.maxPaddleTilt || 45) * Math.PI) / 180;
    let tilt = Math.atan2(-tangential, Math.max(radial, 0.001));
    tilt = Math.max(-maxTilt, Math.min(maxTilt, tilt));

    if (Math.abs(tilt - (this.lastInputSent.tilt || 0)) > 0.01) {
      socket.emit('input', { tilt });
      this.lastInputSent.tilt = tilt;
      this._lastTiltSent = now;
    }
  }

  shutdown() {
    this.input.setDefaultCursor('default');
    socket.off('state');
    socket.off('events');
    socket.off('gameOver');
    for (const obj of this.ballObjects.values()) {
      obj.glow1.destroy();
      obj.glow2.destroy();
      obj.core.destroy();
    }
    this.ballObjects.clear();
  }
}
