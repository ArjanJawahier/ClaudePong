import Phaser from 'phaser';
import { socket } from '../socket.js';
import { sfxPaddleHit, sfxWallHit, sfxGoal, sfxEliminated, sfxCountdown, sfxGo } from '../audio.js';
import { ARENA_RADIUS as SERVER_ARENA_RADIUS, BALL_RADIUS, PADDLE_THICKNESS, PADDLE_INSET } from '@shared/constants.js';
import { CLASSES } from '@shared/classes.js';

const ARENA_RADIUS = 300;
const GLOW_COLOR = 0x00ffcc;
const STONE_COLOR = 0x888888;
const LABEL_RADIUS = ARENA_RADIUS + 52;
const COORD_SCALE = ARENA_RADIUS / SERVER_ARENA_RADIUS;
const PURPLE_AURA_R = CLASSES.purple.auraRadius * COORD_SCALE;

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
    this.effectGfx = null;
    this.ballObjects = new Map();

    this.lastElimHash = null;

    this.keys = null;
    this.lastInputSent = {};
    this._lastTiltSent = 0;
    this.hudLabels = [];

    // Per-player haze state for Red animation
    this.hazeStates = new Map();    // playerId → { elapsed, duration, expanding, halfWidth }
    this.prevExpanded = new Map();  // playerId → bool

    // Per-ball haze state for Enlarger animation
    this.ballHazeStates = new Map();  // ballId → { elapsed, duration, growing, fromR, toR }
    this.prevBallRadius = new Map();  // ballId → prev display radius

    this.abilityBar = null;

    // Interpolation state
    this.currState = null;
    this.prevState = null;
    this.currStateTime = 0;
    this.prevStateTime = 0;
    this.currBallMap = new Map();
    this.prevBallMap = new Map();
    this.colorCache = new Map();  // playerId → colorInt
  }

  create() {
    const { width, height } = this.scale;
    this.arenaCenter = { x: width / 2, y: height / 2 };

    for (const p of this.players) {
      this.colorCache.set(p.id, Phaser.Display.Color.HexStringToColor(p.color || '#ffffff').color);
    }

    const myIndex = this.players.findIndex(p => p.id === this.myId);
    if (myIndex >= 0) {
      const myGoalCenter = myIndex * (Math.PI * 2 / this.players.length);
      this.rotationOffset = Math.PI / 2 - myGoalCenter;
    }

    this.input.setDefaultCursor('crosshair');
    this._drawDecorativeBackground();

    this.wallGfx   = this.add.graphics().setDepth(1);
    this.effectGfx = this.add.graphics().setDepth(1.5);
    this.paddleGfx = this.add.graphics().setDepth(2);

    this._setupHudLabels();
    this._setupInput();
    this._setupCountdown();
    this._createAbilityBarHUD();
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

    this.input.on('pointerdown', (ptr) => {
      if (ptr.leftButtonDown() && !this.lastInputSent.mb1) {
        socket.emit('input', { mb1: true });
        this.lastInputSent.mb1 = true;
      }
    });
    this.input.on('pointerup', (ptr) => {
      if (!ptr.leftButtonDown() && this.lastInputSent.mb1) {
        socket.emit('input', { mb1: false });
        this.lastInputSent.mb1 = false;
      }
    });
  }

  _setupCountdown() {
    const { x, y } = this.arenaCenter;
    this.countdownText = this.add.text(x, y, '', {
      fontSize: '110px', fill: '#ffffff', fontFamily: 'monospace', fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(10).setAlpha(0);
  }

  _registerSocketEvents() {
    socket.on('state', (state) => {
      this.prevState = this.currState;
      this.prevStateTime = this.currStateTime;
      this.prevBallMap = this.currBallMap;
      this.currState = state;
      this.gameState = state;
      this.currStateTime = Date.now();
      this.currBallMap = new Map(state.balls.map(b => [b.id, b]));
    });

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

  _interpolateState(alpha) {
    if (!this.prevState || alpha >= 1) return this.currState;
    return {
      phase: this.currState.phase,
      countdownValue: this.currState.countdownValue,
      speedMultiplier: this.currState.speedMultiplier,
      players: this.currState.players.map((curr, i) => {
        const prev = this.prevState.players[i];
        if (!prev || curr.eliminated) return curr;
        return {
          ...curr,
          paddleAngle: prev.paddleAngle + alpha * (curr.paddleAngle - prev.paddleAngle),
          paddleHalfWidth: prev.paddleHalfWidth + alpha * (curr.paddleHalfWidth - prev.paddleHalfWidth),
          paddleTilt: prev.paddleTilt + alpha * (curr.paddleTilt - prev.paddleTilt),
        };
      }),
      balls: this.currState.balls.map(curr => {
        const prev = this.prevBallMap.get(curr.id);
        if (!prev || curr.stuck) return curr;
        return {
          ...curr,
          x: prev.x + alpha * (curr.x - prev.x),
          y: prev.y + alpha * (curr.y - prev.y),
        };
      }),
    };
  }

  _handleEvent(e) {
    switch (e.type) {
      case 'countdown':      sfxCountdown(); this._showCountdown(e.value); break;
      case 'go':             sfxGo(); this._showCountdown('GO!'); break;
      case 'paddleHit':      sfxPaddleHit(); break;
      case 'wallHit':        sfxWallHit(); break;
      case 'ballExplode': {
        sfxWallHit();
        const { x: cx, y: cy } = this.arenaCenter;
        const cos = Math.cos(this.rotationOffset), sin = Math.sin(this.rotationOffset);
        const bx = cx + (e.x * cos - e.y * sin) * COORD_SCALE;
        const by = cy + (e.x * sin + e.y * cos) * COORD_SCALE;
        const flash = this.add.circle(bx, by, 10, 0xffffff).setAlpha(1).setDepth(5);
        this.tweens.add({
          targets: flash, scaleX: 5, scaleY: 5, alpha: 0,
          duration: 280, ease: 'Expo.easeOut',
          onComplete: () => flash.destroy(),
        });
        break;
      }
      case 'ballCollision':  sfxPaddleHit(); break;
      case 'goal':           if (e.playerId === this.myId) sfxGoal(); this._onGoal(e.playerId, e.livesLeft); break;
      case 'eliminated':     sfxEliminated(); this._onEliminated(e.playerId); break;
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

  update(time, delta) {
    if (this.currState) {
      const elapsed = Date.now() - this.currStateTime;
      const interval = this.prevStateTime ? (this.currStateTime - this.prevStateTime) : 50;
      const alpha = Math.min(1, elapsed / interval);
      const rs = this._interpolateState(alpha);
      this._updateWalls(rs.players);
      this._updatePaddles(rs.players);
      this._updateEffects(rs.players, rs.balls, delta);
      this._updateBalls(rs.balls, rs.players);
      this._updateAbilityBar();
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

    // Goal-side walls (goalposts) and back arc for each player
    const goalOuterR = ARENA_RADIUS + PADDLE_INSET * COORD_SCALE;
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

      // Goalposts: radial lines extending outward from the arena circle
      if (!p.eliminated) {
        this.wallGfx.lineStyle(3, STONE_COLOR, 0.8);
        for (const angle of [p.goalStart + R, p.goalEnd + R]) {
          this.wallGfx.beginPath();
          this.wallGfx.moveTo(cx + Math.cos(angle) * ARENA_RADIUS, cy + Math.sin(angle) * ARENA_RADIUS);
          this.wallGfx.lineTo(cx + Math.cos(angle) * goalOuterR, cy + Math.sin(angle) * goalOuterR);
          this.wallGfx.strokePath();
        }
      }
    }
  }

  _updatePaddles(players) {
    const { x: cx, y: cy } = this.arenaCenter;
    const R = this.rotationOffset;
    this.paddleGfx.clear();

    for (const p of players) {
      if (p.eliminated) continue;
      const pColor = this.colorCache.get(p.id) || 0xffffff;
      const displayAngle = p.paddleAngle + R;
      const r = ARENA_RADIUS - PADDLE_INSET * COORD_SCALE;

      const midDist = Math.cos(p.paddleHalfWidth) * r;
      const px = cx + Math.cos(displayAngle) * midDist;
      const py = cy + Math.sin(displayAngle) * midDist;

      const nx = Math.cos(displayAngle + p.paddleTilt);
      const ny = Math.sin(displayAngle + p.paddleTilt);
      const tx = -Math.sin(displayAngle + p.paddleTilt);
      const ty =  Math.cos(displayAngle + p.paddleTilt);

      const halfLen   = Math.sin(p.paddleHalfWidth) * r;
      const halfThick = (PADDLE_THICKNESS / 2) * COORD_SCALE;

      const flx = px - nx * halfThick - tx * halfLen;
      const fly = py - ny * halfThick - ty * halfLen;
      const frx = px - nx * halfThick + tx * halfLen;
      const fry = py - ny * halfThick + ty * halfLen;
      const brx = px + nx * halfThick + tx * halfLen;
      const bry = py + ny * halfThick + ty * halfLen;
      const blx = px + nx * halfThick - tx * halfLen;
      const bly = py + ny * halfThick - ty * halfLen;

      this.paddleGfx.fillStyle(0x112222, 0.85);
      this.paddleGfx.beginPath();
      this.paddleGfx.moveTo(flx, fly);
      this.paddleGfx.lineTo(frx, fry);
      this.paddleGfx.lineTo(brx, bry);
      this.paddleGfx.lineTo(blx, bly);
      this.paddleGfx.closePath();
      this.paddleGfx.fillPath();

      this.paddleGfx.lineStyle(2, pColor, 1);
      this.paddleGfx.beginPath();
      this.paddleGfx.moveTo(flx, fly);
      this.paddleGfx.lineTo(frx, fry);
      this.paddleGfx.lineTo(brx, bry);
      this.paddleGfx.lineTo(blx, bly);
      this.paddleGfx.closePath();
      this.paddleGfx.strokePath();

      this.paddleGfx.lineStyle(3, 0xffffff, 0.45);
      this.paddleGfx.beginPath();
      this.paddleGfx.moveTo(flx, fly);
      this.paddleGfx.lineTo(frx, fry);
      this.paddleGfx.strokePath();
    }
  }

  _updateEffects(players, balls, delta) {
    this.effectGfx.clear();
    const { x: cx, y: cy } = this.arenaCenter;
    const R = this.rotationOffset;
    const basePaddleHalfWidth = (this.settings.paddleWidth / SERVER_ARENA_RADIUS) / 2;

    for (const p of players) {
      if (p.eliminated) continue;

      // Purple: pulsing aura circle
      if (p.paddleClass === 'purple') {
        const displayAngle = p.paddleAngle + R;
        const r = ARENA_RADIUS - PADDLE_INSET * COORD_SCALE;
        const midDist = Math.cos(p.paddleHalfWidth) * r;
        const ax = cx + Math.cos(displayAngle) * midDist;
        const ay = cy + Math.sin(displayAngle) * midDist;
        const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 300);
        const auraColor = p.mb1 ? 0xff88ff : 0xcc44ff;
        this.effectGfx.lineStyle(2, auraColor, 0.15 + 0.25 * pulse);
        this.effectGfx.strokeCircle(ax, ay, PURPLE_AURA_R);
        this.effectGfx.lineStyle(1, auraColor, 0.08 + 0.12 * pulse);
        this.effectGfx.strokeCircle(ax, ay, PURPLE_AURA_R * 0.7);
      }

      // Red: haze animation on expand/shrink transitions
      if (p.paddleClass === 'red') {
        const wasExpanded = this.prevExpanded.get(p.id);
        if (wasExpanded !== p.expanded) {
          const expandedHalfWidth = basePaddleHalfWidth * CLASSES.red.sizeMultiplier;
          this.hazeStates.set(p.id, {
            elapsed: 0,
            duration: CLASSES.red.hazeDuration,
            expanding: p.expanded,
            halfWidth: expandedHalfWidth,
          });
          this.prevExpanded.set(p.id, p.expanded);
        }

        const haze = this.hazeStates.get(p.id);
        if (haze && haze.elapsed < haze.duration) {
          haze.elapsed += delta;
          const t = Math.min(haze.elapsed / haze.duration, 1);
          const alpha = haze.expanding ? (1 - t) * 0.6 : (1 - t) * 0.4;

          const displayAngle = p.paddleAngle + R;
          const r = ARENA_RADIUS - PADDLE_INSET * COORD_SCALE;
          const midDist = Math.cos(haze.halfWidth) * r;
          const hx = cx + Math.cos(displayAngle) * midDist;
          const hy = cy + Math.sin(displayAngle) * midDist;
          const nx = Math.cos(displayAngle + p.paddleTilt);
          const ny = Math.sin(displayAngle + p.paddleTilt);
          const tx = -Math.sin(displayAngle + p.paddleTilt);
          const ty =  Math.cos(displayAngle + p.paddleTilt);
          const halfLen   = Math.sin(haze.halfWidth) * r;
          const halfThick = (PADDLE_THICKNESS / 2) * COORD_SCALE * CLASSES.red.sizeMultiplier;

          this.effectGfx.lineStyle(6, 0xff4444, alpha);
          this.effectGfx.beginPath();
          this.effectGfx.moveTo(hx - nx * halfThick - tx * halfLen, hy - ny * halfThick - ty * halfLen);
          this.effectGfx.lineTo(hx - nx * halfThick + tx * halfLen, hy - ny * halfThick + ty * halfLen);
          this.effectGfx.lineTo(hx + nx * halfThick + tx * halfLen, hy + ny * halfThick + ty * halfLen);
          this.effectGfx.lineTo(hx + nx * halfThick - tx * halfLen, hy + ny * halfThick - ty * halfLen);
          this.effectGfx.closePath();
          this.effectGfx.strokePath();
        }
      }

      // Green: stun ring on paddle
      if (p.stunTimer > 0) {
        const displayAngle = p.paddleAngle + R;
        const r = ARENA_RADIUS - PADDLE_INSET * COORD_SCALE;
        const midDist = Math.cos(p.paddleHalfWidth) * r;
        const sx = cx + Math.cos(displayAngle) * midDist;
        const sy = cy + Math.sin(displayAngle) * midDist;
        const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 120);
        this.effectGfx.lineStyle(3, 0xffff00, 0.5 + 0.5 * pulse);
        this.effectGfx.strokeCircle(sx, sy, 18 + pulse * 6);
      }
    }

    // Enlarger: ball grow/shrink haze rings
    const cos = Math.cos(this.rotationOffset);
    const sin = Math.sin(this.rotationOffset);
    for (const ball of balls) {
      const displayR = (ball.radius || BALL_RADIUS) * COORD_SCALE;
      const prevR = this.prevBallRadius.get(ball.id);
      if (prevR !== undefined && Math.abs(prevR - displayR) > 0.5) {
        this.ballHazeStates.set(ball.id, {
          elapsed: 0,
          duration: CLASSES.green.hazeDuration,
          growing: displayR > prevR,
          fromR: prevR,
          toR: displayR,
        });
      }
      this.prevBallRadius.set(ball.id, displayR);

      const haze = this.ballHazeStates.get(ball.id);
      if (haze && haze.elapsed < haze.duration) {
        haze.elapsed += delta;
        const t = Math.min(haze.elapsed / haze.duration, 1);
        const alpha = (1 - t) * 0.75;
        const bx = cx + (ball.x * cos - ball.y * sin) * COORD_SCALE;
        const by = cy + (ball.x * sin + ball.y * cos) * COORD_SCALE;
        const ringR = haze.growing
          ? haze.toR * (1 + t * 0.5)
          : haze.fromR * (1 + t * 0.3);
        this.effectGfx.lineStyle(5, 0x44ff88, alpha);
        this.effectGfx.strokeCircle(bx, by, ringR);
      }
    }
  }

  _updateBalls(balls, players) {
    const { x: cx, y: cy } = this.arenaCenter;
    const cos = Math.cos(this.rotationOffset);
    const sin = Math.sin(this.rotationOffset);

    const activeIds = new Set(balls.map(b => b.id));
    for (const [id, obj] of this.ballObjects) {
      if (!activeIds.has(id)) {
        obj.glow1.destroy();
        obj.glow2.destroy();
        obj.core.destroy();
        this.ballObjects.delete(id);
      }
    }

    for (const ball of balls) {
      const bx = cx + (ball.x * cos - ball.y * sin) * COORD_SCALE;
      const by = cy + (ball.x * sin + ball.y * cos) * COORD_SCALE;

      let glowColor = GLOW_COLOR;
      let coreColor = 0xffffff;
      if (ball.stuck && ball.stuckPlayerId) {
        const c = this.colorCache.get(ball.stuckPlayerId);
        if (c !== undefined) { glowColor = c; coreColor = c; }
      } else if (ball.boomerangOwnerId) {
        glowColor = 0xff8800;
        coreColor = 0xff8800;
      } else if (ball.growthLevel > 0) {
        glowColor = 0x44ff88;
        coreColor = 0x44ff88;
      }

      const displayR = (ball.radius || BALL_RADIUS) * COORD_SCALE;

      if (this.ballObjects.has(ball.id)) {
        const obj = this.ballObjects.get(ball.id);
        obj.glow1.setPosition(bx, by).setFillStyle(glowColor).setRadius(displayR * 2);
        obj.glow2.setPosition(bx, by).setFillStyle(glowColor).setRadius(displayR * 1.2);
        obj.core.setPosition(bx, by).setFillStyle(coreColor).setRadius(displayR);
      } else {
        const glow1 = this.add.circle(bx, by, displayR * 2, glowColor).setAlpha(0.42).setDepth(3);
        const glow2 = this.add.circle(bx, by, displayR * 1.2, glowColor).setAlpha(0.82).setDepth(3);
        const core  = this.add.circle(bx, by, displayR, coreColor).setDepth(3);
        this.ballObjects.set(ball.id, { glow1, glow2, core });
      }
    }
  }

  _createAbilityBarHUD() {
    const me = this.players.find(p => p.id === this.myId);
    if (!me) return;
    const cls = CLASSES[me.paddleClass];
    if (!cls || !cls.abilityDuration) return;

    const { width, height } = this.scale;
    const cx = width / 2;
    const barY = height - 60;
    const barW = 200, barH = 8;
    const colorInt = Phaser.Display.Color.HexStringToColor(cls.color).color;

    this.add.rectangle(cx, barY, barW + 6, barH + 6, 0x111111).setDepth(10);
    this.add.rectangle(cx, barY, barW, barH, 0x222222).setDepth(10);
    const fill = this.add.rectangle(cx - barW / 2, barY, barW, barH, colorInt)
      .setOrigin(0, 0.5).setDepth(10);
    const label = this.add.text(cx, barY - 14, `${cls.name.toUpperCase()}  [MB1]`, {
      fontSize: '11px', fill: cls.color, fontFamily: 'monospace',
    }).setOrigin(0.5).setDepth(10);
    const timerText = this.add.text(cx + barW / 2 + 8, barY, '', {
      fontSize: '11px', fill: '#aaaaaa', fontFamily: 'monospace',
    }).setOrigin(0, 0.5).setDepth(10);

    this.abilityBar = { cls, fill, label, timerText, barW, barH, colorInt };
  }

  _updateAbilityBar() {
    if (!this.abilityBar) return;
    const me = this.gameState.players.find(p => p.id === this.myId);
    if (!me) return;

    const { cls, fill, timerText, barW, barH, colorInt } = this.abilityBar;

    if (me.abilityCooldown > 0) {
      const pct = 1 - me.abilityCooldown / cls.abilityCooldown;
      fill.setSize(barW * pct, barH).setFillStyle(0x444444);
      timerText.setText(`${(me.abilityCooldown / 1000).toFixed(1)}s`).setStyle({ fill: '#555555' });
    } else {
      const pct = me.abilityTimer / cls.abilityDuration;
      const tooLow = me.abilityTimer < 500 && !me.abilityActive;
      fill.setSize(barW * pct, barH).setFillStyle(tooLow ? 0x553333 : colorInt);
      timerText.setText(`${(me.abilityTimer / 1000).toFixed(1)}s`)
        .setStyle({ fill: tooLow ? '#664444' : '#aaaaaa' });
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

    const radial     = relX * (-Math.cos(displayAngle)) + relY * (-Math.sin(displayAngle));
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
    if (this.lastInputSent.mb1) {
      socket.emit('input', { mb1: false });
    }
    for (const obj of this.ballObjects.values()) {
      obj.glow1.destroy();
      obj.glow2.destroy();
      obj.core.destroy();
    }
    this.ballObjects.clear();
    this.hazeStates.clear();
    this.prevExpanded.clear();
    this.ballHazeStates.clear();
    this.prevBallRadius.clear();
    this.currBallMap.clear();
    this.prevBallMap.clear();
    this.colorCache.clear();
  }
}
