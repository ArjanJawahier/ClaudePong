import Phaser from 'phaser';
import { socket } from '../socket.js';
import { sfxPaddleHit, sfxWallHit, sfxGoal, sfxEliminated, sfxCountdown, sfxGo } from '../audio.js';

const ARENA_RADIUS = 280;
const BALL_RADIUS = 8;
const GLOW_COLOR = 0x00ffcc;
const STONE_COLOR = 0x888888;
const LABEL_RADIUS = ARENA_RADIUS + 52;
const COORD_SCALE = ARENA_RADIUS / 400;

export class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }

  init(data) {
    this.roomId = data.roomId;
    this.isOwner = data.isOwner;
    this.myId = data.myId;
    this.settings = data.settings;
    this.players = data.players;
    this.gameState = null;

    // Render layers
    this.wallGfx = null;
    this.paddleGfx = null;
    this.ballObjects = new Map(); // id -> { glow1, glow2, core }

    // Change-detection hashes to avoid unnecessary redraws
    this.lastElimHash = null;
    this.lastPaddleHash = null;

    this.keys = null;
    this.lastInputSent = {};
    this.hudLabels = [];
  }

  create() {
    const { width, height } = this.scale;
    this.arenaCenter = { x: width / 2, y: height / 2 };

    this._drawDecorativeBackground();

    // Wall layer redrawn only on elimination
    this.wallGfx = this.add.graphics().setDepth(1);
    // Paddle layer redrawn only when paddle positions change
    this.paddleGfx = this.add.graphics().setDepth(2);
    // Ball objects live at depth 3 — no clear/redraw, just position updates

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
      bg.beginPath();
      bg.moveTo(x, y);
      bg.lineTo(x + Math.cos(a) * ARENA_RADIUS, y + Math.sin(a) * ARENA_RADIUS);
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
      const lx = cx + Math.cos(goalCenter) * LABEL_RADIUS;
      const ly = cy + Math.sin(goalCenter) * LABEL_RADIUS;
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
      case 'goal': sfxGoal(); this._onGoal(e.playerId, e.livesLeft); break;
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
    this.cameras.main.flash(180, 255, 40, 40, true);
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

  // Only redraws when a player gets eliminated
  _updateWalls(players) {
    const hash = players.map(p => p.eliminated ? '1' : '0').join('');
    if (hash === this.lastElimHash) return;
    this.lastElimHash = hash;

    const { x: cx, y: cy } = this.arenaCenter;
    const N = players.length;
    this.wallGfx.clear();

    // Stone arcs between goal zones
    for (let i = 0; i < N; i++) {
      const curr = players[i];
      const next = players[(i + 1) % N];
      const wallStart = curr.goalEnd;
      const wallLen = ((next.goalStart - wallStart) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (wallLen > 0.01) {
        this.wallGfx.lineStyle(10, STONE_COLOR, 0.9);
        this.wallGfx.beginPath();
        this.wallGfx.arc(cx, cy, ARENA_RADIUS, wallStart, wallStart + wallLen, false);
        this.wallGfx.strokePath();
      }
    }

    // Per-player: goal zone outline or eliminated stone wall
    for (const p of players) {
      const pColor = Phaser.Display.Color.HexStringToColor(p.color || '#ffffff').color;
      if (p.eliminated) {
        this.wallGfx.lineStyle(10, STONE_COLOR, 0.9);
      } else {
        this.wallGfx.lineStyle(2, pColor, 0.25);
      }
      this.wallGfx.beginPath();
      this.wallGfx.arc(cx, cy, ARENA_RADIUS, p.goalStart, p.goalEnd, false);
      this.wallGfx.strokePath();
    }
  }

  // Only redraws when paddle positions/tilts change
  _updatePaddles(players) {
    const hash = players.map(p =>
      p.eliminated ? 'x' : `${p.paddleAngle.toFixed(3)},${p.paddleTilt.toFixed(3)}`
    ).join('|');
    if (hash === this.lastPaddleHash) return;
    this.lastPaddleHash = hash;

    const { x: cx, y: cy } = this.arenaCenter;
    this.paddleGfx.clear();

    for (const p of players) {
      if (p.eliminated) continue;
      const pColor = Phaser.Display.Color.HexStringToColor(p.color || '#ffffff').color;
      const ps = p.paddleAngle - p.paddleHalfWidth;
      const pe = p.paddleAngle + p.paddleHalfWidth;

      this.paddleGfx.lineStyle(10, pColor, 1);
      this.paddleGfx.beginPath();
      this.paddleGfx.arc(cx, cy, ARENA_RADIUS - 5, ps, pe, false);
      this.paddleGfx.strokePath();

      this.paddleGfx.lineStyle(3, 0xffffff, 0.3);
      this.paddleGfx.beginPath();
      this.paddleGfx.arc(cx, cy, ARENA_RADIUS - 5, ps, pe, false);
      this.paddleGfx.strokePath();

      if (p.id === this.myId && Math.abs(p.paddleTilt) > 0.02) {
        const mx = cx + Math.cos(p.paddleAngle) * (ARENA_RADIUS - 5);
        const my = cy + Math.sin(p.paddleAngle) * (ARENA_RADIUS - 5);
        const ia = p.paddleAngle + Math.PI + p.paddleTilt;
        this.paddleGfx.lineStyle(2, 0xffffff, 0.5);
        this.paddleGfx.beginPath();
        this.paddleGfx.moveTo(mx, my);
        this.paddleGfx.lineTo(mx + Math.cos(ia) * 18, my + Math.sin(ia) * 18);
        this.paddleGfx.strokePath();
      }
    }
  }

  // Update ball positions using game objects — no clear/redraw, no flicker
  _updateBalls(balls) {
    const { x: cx, y: cy } = this.arenaCenter;

    // Destroy objects for balls that no longer exist
    for (const [id, obj] of this.ballObjects) {
      if (!balls.find(b => b.id === id)) {
        obj.glow1.destroy();
        obj.glow2.destroy();
        obj.core.destroy();
        this.ballObjects.delete(id);
      }
    }

    for (const ball of balls) {
      const bx = cx + ball.x * COORD_SCALE;
      const by = cy + ball.y * COORD_SCALE;

      if (this.ballObjects.has(ball.id)) {
        const obj = this.ballObjects.get(ball.id);
        obj.glow1.setPosition(bx, by);
        obj.glow2.setPosition(bx, by);
        obj.core.setPosition(bx, by);
      } else {
        const glow1 = this.add.circle(bx, by, BALL_RADIUS * 3.2, GLOW_COLOR).setAlpha(0.12).setDepth(3);
        const glow2 = this.add.circle(bx, by, BALL_RADIUS * 2, GLOW_COLOR).setAlpha(0.22).setDepth(3);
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
    const { x: cx, y: cy } = this.arenaCenter;
    const mx = this.input.mousePointer.x - cx;
    const my = this.input.mousePointer.y - cy;
    if (Math.sqrt(mx * mx + my * my) < 10) return;

    const mouseAngle = Math.atan2(my, mx);
    const myPaddleAngle = this._getMyPaddleAngle();
    const maxTilt = ((this.settings.maxPaddleTilt || 45) * Math.PI) / 180;
    let tilt = mouseAngle - myPaddleAngle;
    while (tilt > Math.PI) tilt -= Math.PI * 2;
    while (tilt < -Math.PI) tilt += Math.PI * 2;
    tilt = Math.max(-maxTilt, Math.min(maxTilt, tilt));

    if (Math.abs(tilt - (this.lastInputSent.tilt || 0)) > 0.01) {
      socket.emit('input', { tilt });
      this.lastInputSent.tilt = tilt;
    }
  }

  _getMyPaddleAngle() {
    if (!this.gameState) return 0;
    const p = this.gameState.players.find(pl => pl.id === this.myId);
    return p ? p.paddleAngle : 0;
  }

  shutdown() {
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
