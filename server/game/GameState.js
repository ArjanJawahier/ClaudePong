import { stepBallWithCollision, resolveBallCollisions } from './Physics.js';
import {
  ARENA_RADIUS, BALL_RADIUS, BALL_RESPAWN_DELAY_MS,
  BALL_STAGGER_DELAY_MS, COUNTDOWN_SECONDS, SPEED_TICK_INTERVAL_MS,
  DEFAULTS, PADDLE_INSET, PADDLE_THICKNESS,
} from './constants.js';
import { CLASSES } from '../../shared/classes.js';

export class GameState {
  constructor(settings, playerList) {
    this.settings = { ...DEFAULTS, ...settings };
    this.phase = 'countdown';
    this.countdownValue = COUNTDOWN_SECONDS;
    this.countdownTimer = 0;
    this.balls = [];
    this._nextBallId = 1;
    this.ballSpawnQueue = 0;
    this.ballSpawnTimer = 0;
    this.respawnQueue = [];
    this.speedMultiplier = 1.0;
    this.speedTimer = 0;
    this.events = [];
    this.stats = {
      startTime: Date.now(),
      goalsByPlayer: {},
      eliminationOrder: [],
    };

    const arenaSlots = Math.max(playerList.length, Math.min(16, this.settings.arenaSlots || 16));
    const goalHalfAngle = Math.PI / arenaSlots;

    this.players = playerList.map((p, i) => {
      const goalCenter = i * (Math.PI * 2 / playerList.length);
      const goalStart = goalCenter - goalHalfAngle;
      const goalEnd = goalCenter + goalHalfAngle;
      const basePaddleHalfWidth = (this.settings.paddleWidth / ARENA_RADIUS) / 2;
      this.stats.goalsByPlayer[p.id] = 0;
      const cls = CLASSES[p.paddleClass] || CLASSES.blue;
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        paddleClass: p.paddleClass || 'blue',
        lives: this.settings.lives,
        eliminated: false,
        eliminatedAt: null,
        goalCenter,
        goalStart,
        goalEnd,
        paddleAngle: goalCenter,
        basePaddleHalfWidth,
        paddleHalfWidth: basePaddleHalfWidth,
        paddleTilt: 0,
        input: { left: false, right: false },
        mb1: false,
        abilityTimer: cls.abilityDuration || 0,
        abilityCooldown: 0,
        abilityActive: false,
        stuckBalls: [],  // [{ballId, faceIndex, offset}] — Blue only
        expanded: false, // Red only
        stunTimer: 0,
      };
    });
  }

  _makeBall(speed) {
    const angle = Math.random() * Math.PI * 2;
    return {
      id: this._nextBallId++,
      x: 0, y: 0,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      active: true,
      stuck: false,
      stuckPlayerId: null,
      speedMod: 1.0,
      boomerangOwnerId: null,
      boomerangAngle: null,
      radius: BALL_RADIUS,
      growthLevel: 0,
      wallHitStreak: 0,
    };
  }

  tick(dt) {
    this.events = [];
    if (this.phase === 'countdown') { this._tickCountdown(dt); return; }
    if (this.phase !== 'playing') return;
    this._tickSpeed(dt);
    this._tickPaddles(dt);
    this._tickAbilities(dt);
    this._tickBallSpawn(dt);
    this._tickRespawns();
    this._tickBalls(dt);
    this._checkWinner();
  }

  _tickCountdown(dt) {
    this.countdownTimer += dt;
    if (this.countdownTimer >= 1) {
      this.countdownTimer -= 1;
      this.countdownValue--;
      if (this.countdownValue <= 0) {
        this.phase = 'playing';
        this.ballSpawnQueue = this.settings.ballCount;
        this.events.push({ type: 'go' });
      } else {
        this.events.push({ type: 'countdown', value: this.countdownValue });
      }
    }
  }

  _tickSpeed(dt) {
    this.speedTimer += dt * 1000;
    if (this.speedTimer >= SPEED_TICK_INTERVAL_MS) {
      this.speedTimer -= SPEED_TICK_INTERVAL_MS;
      const cap = this.settings.speedEscalationCap;
      this.speedMultiplier = Math.min(this.speedMultiplier + this.settings.speedEscalationRate, cap);
    }
  }

  _tickPaddles(dt) {
    const angularSpeed = this.settings.paddleSpeed / ARENA_RADIUS;
    const dtMs = dt * 1000;
    for (const p of this.players) {
      if (p.eliminated) continue;
      if (p.stunTimer > 0) {
        p.stunTimer = Math.max(0, p.stunTimer - dtMs);
        continue;
      }
      let delta = 0;
      if (p.input.left) delta += angularSpeed * dt;
      if (p.input.right) delta -= angularSpeed * dt;
      if (delta !== 0) {
        const half = p.basePaddleHalfWidth;
        const min = p.goalStart + half;
        const max = p.goalEnd - half;
        p.paddleAngle = Math.max(min, Math.min(max, p.paddleAngle + delta));
      }
    }
  }

  _tickAbilities(dt) {
    const dtMs = dt * 1000;
    for (const p of this.players) {
      if (p.eliminated) continue;
      if (p.paddleClass === 'blue')        this._tickBlue(p, dtMs);
      else if (p.paddleClass === 'red')    this._tickRed(p, dtMs);
      else if (p.paddleClass === 'purple') this._tickPurple(p, dtMs);
      else if (p.paddleClass === 'orange') this._tickOrange(p, dtMs);
      else if (p.paddleClass === 'green')  this._tickGreen(p, dtMs);
    }
  }

  _tickPurple(p, dtMs) {
    const cls = CLASSES.purple;
    if (p.mb1 && p.abilityTimer > 0) {
      p.abilityActive = true;
      p.abilityTimer = Math.max(0, p.abilityTimer - dtMs);
      if (p.abilityTimer === 0) p.abilityActive = false;
    } else {
      p.abilityActive = false;
      p.abilityTimer = Math.min(cls.abilityDuration, p.abilityTimer + dtMs * 0.5);
    }
  }

  _tickBlue(p, dtMs) {
    const cls = CLASSES.blue;
    if (p.mb1) {
      const canStart = p.abilityTimer >= 500;
      if (p.abilityActive || canStart) {
        p.abilityActive = true;
        p.abilityTimer = Math.max(0, p.abilityTimer - dtMs);
        if (p.abilityTimer === 0) p.abilityActive = false;
      } else {
        p.abilityActive = false;
        p.abilityTimer = Math.min(cls.abilityDuration, p.abilityTimer + dtMs * 0.5);
      }
      this._updateStuckBallPositions(p);
    } else {
      p.abilityActive = false;
      p.abilityTimer = Math.min(cls.abilityDuration, p.abilityTimer + dtMs * 0.5);
      if (p.stuckBalls.length > 0) this._releaseStuckBalls(p);
    }
  }

  _tickGreen(p, dtMs) {
    const cls = CLASSES.green;
    if (p.mb1 && (p.abilityActive || p.abilityTimer >= 500)) {
      p.abilityActive = true;
      p.abilityTimer = Math.max(0, p.abilityTimer - dtMs);
      if (p.abilityTimer === 0) p.abilityActive = false;
    } else {
      p.abilityActive = false;
      p.abilityTimer = Math.min(cls.abilityDuration, p.abilityTimer + dtMs * 0.5);
    }
  }

  _tickOrange(p, dtMs) {
    const cls = CLASSES.orange;
    if (p.mb1 && (p.abilityActive || p.abilityTimer >= 500)) {
      p.abilityActive = true;
      p.abilityTimer = Math.max(0, p.abilityTimer - dtMs);
      if (p.abilityTimer === 0) p.abilityActive = false;
    } else {
      p.abilityActive = false;
      p.abilityTimer = Math.min(cls.abilityDuration, p.abilityTimer + dtMs * 0.5);
    }
  }

  _tickRed(p, dtMs) {
    const cls = CLASSES.red;
    if (p.mb1 && (p.expanded || p.abilityTimer >= 500)) {
      if (!p.expanded) p.expanded = true;
      p.paddleHalfWidth = p.basePaddleHalfWidth * cls.sizeMultiplier;
      p.abilityTimer = Math.max(0, p.abilityTimer - dtMs);
      if (p.abilityTimer === 0) {
        p.expanded = false;
        p.paddleHalfWidth = p.basePaddleHalfWidth;
      }
    } else {
      if (p.expanded) {
        p.expanded = false;
        p.paddleHalfWidth = p.basePaddleHalfWidth;
      }
      p.abilityTimer = Math.min(cls.abilityDuration, p.abilityTimer + dtMs * 0.5);
    }
  }

  _updateStuckBallPositions(p) {
    for (const sb of p.stuckBalls) {
      const ball = this.balls.find(b => b.id === sb.ballId);
      if (!ball || !ball.active) continue;
      const pos = this._stuckBallPosition(p, sb.faceIndex, sb.offset);
      ball.x = pos.x;
      ball.y = pos.y;
      ball.vx = 0;
      ball.vy = 0;
    }
  }

  _stuckBallPosition(p, faceIndex, offset) {
    const { paddleAngle, paddleTilt, paddleHalfWidth } = p;
    const R = ARENA_RADIUS - PADDLE_INSET;
    const Mx = R * Math.cos(paddleHalfWidth) * Math.cos(paddleAngle);
    const My = R * Math.cos(paddleHalfWidth) * Math.sin(paddleAngle);
    const halfThick = PADDLE_THICKNESS / 2;
    const halfLen = R * Math.sin(paddleHalfWidth);
    const nx = Math.cos(paddleAngle + paddleTilt);
    const ny = Math.sin(paddleAngle + paddleTilt);
    const tx = -Math.sin(paddleAngle + paddleTilt);
    const ty =  Math.cos(paddleAngle + paddleTilt);
    const edges = [
      { cox: -nx * halfThick, coy: -ny * halfThick, enx: -nx, eny: -ny },
      { cox:  nx * halfThick, coy:  ny * halfThick, enx:  nx, eny:  ny },
      { cox: -tx * halfLen,   coy: -ty * halfLen,   enx: -tx, eny: -ty },
      { cox:  tx * halfLen,   coy:  ty * halfLen,   enx:  tx, eny:  ty },
    ];
    const e = edges[faceIndex];
    const ex = Mx + e.cox, ey = My + e.coy;
    const etx = -e.eny, ety = e.enx;
    return {
      x: ex + BALL_RADIUS * e.enx + offset * etx,
      y: ey + BALL_RADIUS * e.eny + offset * ety,
    };
  }

  _releaseStuckBalls(p) {
    const nx = Math.cos(p.paddleAngle + p.paddleTilt);
    const ny = Math.sin(p.paddleAngle + p.paddleTilt);
    const speed = this.settings.ballSpeed * this.speedMultiplier;
    for (const sb of p.stuckBalls) {
      const ball = this.balls.find(b => b.id === sb.ballId);
      if (!ball || !ball.active) continue;
      ball.stuck = false;
      ball.stuckPlayerId = null;
      ball.vx = -nx * speed;
      ball.vy = -ny * speed;
      ball.speedMod = 1.0;
    }
    p.stuckBalls = [];
  }

  _tryStickBall(p, ball, faceIndex, offset) {
    const faceBalls = p.stuckBalls.filter(sb => sb.faceIndex === faceIndex);
    if (faceBalls.length >= CLASSES.blue.maxPerFace) return false;
    ball.stuck = true;
    ball.stuckPlayerId = p.id;
    ball.vx = 0;
    ball.vy = 0;
    p.stuckBalls.push({ ballId: ball.id, faceIndex, offset });
    return true;
  }

  _tickBalls(dt) {
    const purplePlayers = this.players.filter(p => !p.eliminated && p.paddleClass === 'purple');

    for (const ball of this.balls) {
      if (!ball.active || ball.stuck) continue;

      // Purple aura
      let inSlowZone = false;
      for (const p of purplePlayers) {
        const cls = CLASSES.purple;
        const R = ARENA_RADIUS - PADDLE_INSET;
        const ax = R * Math.cos(p.paddleHalfWidth) * Math.cos(p.paddleAngle);
        const ay = R * Math.cos(p.paddleHalfWidth) * Math.sin(p.paddleAngle);
        const dx = ball.x - ax, dy = ball.y - ay;
        if (dx * dx + dy * dy > cls.auraRadius * cls.auraRadius) continue;
        if (p.mb1 && p.abilityActive) {
          ball.speedMod = cls.speedupMod;
        } else {
          inSlowZone = true;
          const spd = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
          const target = this.settings.ballSpeed * this.speedMultiplier * cls.slowFactor;
          if (spd > target && spd > 0) { ball.vx *= target / spd; ball.vy *= target / spd; }
        }
      }

      // Boomerang curve — steer toward owner's wall, preserving speed
      if (ball.boomerangOwnerId !== null) {
        const curveFactor = CLASSES.orange.curveFactor;
        const wx = Math.cos(ball.boomerangAngle);
        const wy = Math.sin(ball.boomerangAngle);
        const spd = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
        ball.vx += wx * curveFactor * dt;
        ball.vy += wy * curveFactor * dt;
        const newSpd = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
        if (newSpd > 0 && spd > 0) { ball.vx *= spd / newSpd; ball.vy *= spd / newSpd; }
      }

      // Speed normalization (skipped for slow-zone balls — already handled above)
      if (!inSlowZone) {
        const spd = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
        const target = this.settings.ballSpeed * this.speedMultiplier * ball.speedMod;
        if (spd > 0 && Math.abs(spd - target) > 1) { ball.vx *= target / spd; ball.vy *= target / spd; }
      }

      const result = stepBallWithCollision(ball, dt, this.players);
      if (!result) { ball.wallHitStreak = 0; continue; }

      if (result.type === 'goal') {
        ball.wallHitStreak = 0;
        this._handleGoal(ball, result.playerId);
      } else if (result.type === 'paddle') {
        ball.wallHitStreak = 0;
        ball.speedMod = 1.0;
        const hitter = this.players.find(p => p.id === result.playerId);
        if (hitter && hitter.paddleClass === 'blue' && hitter.abilityActive && hitter.mb1) {
          this._tryStickBall(hitter, ball, result.faceIndex, result.offset);
        }
        if (hitter && hitter.paddleClass === 'orange' && hitter.abilityActive) {
          ball.boomerangOwnerId = hitter.id;
          ball.boomerangAngle = hitter.goalCenter;
        } else if (ball.boomerangOwnerId !== null && result.playerId !== ball.boomerangOwnerId) {
          ball.boomerangOwnerId = null;
          ball.boomerangAngle = null;
        }
        const enlargerHit = hitter && hitter.paddleClass === 'green' && hitter.abilityActive;
        if (enlargerHit) {
          const cls = CLASSES.green;
          if (ball.growthLevel < cls.maxGrowthLevel) {
            ball.growthLevel++;
            ball.radius = BALL_RADIUS * Math.pow(cls.sizeMultiplier, ball.growthLevel);
            this.events.push({ type: 'ballGrown', ballId: ball.id, growthLevel: ball.growthLevel });
          }
        } else if (ball.growthLevel > 0) {
          const stunDuration = ball.growthLevel * CLASSES.green.stunPerLevel;
          ball.growthLevel = 0;
          ball.radius = BALL_RADIUS;
          this.events.push({ type: 'ballShrunk', ballId: ball.id });
          if (hitter) {
            hitter.stunTimer = stunDuration;
            this.events.push({ type: 'stunned', playerId: hitter.id, duration: stunDuration });
          }
        }
        this.events.push({ type: 'paddleHit', playerId: result.playerId, ballId: ball.id });
      } else {
        ball.wallHitStreak++;
        if (ball.wallHitStreak >= 3) {
          ball.active = false;
          this.events.push({ type: 'ballExplode', ballId: ball.id, x: ball.x, y: ball.y });
          this.respawnQueue.push({ deadBallId: ball.id, spawnAt: Date.now() + BALL_RESPAWN_DELAY_MS });
          continue;
        }
        ball.speedMod = 1.0;
        this.events.push({ type: 'wallHit', playerId: result.playerId, ballId: ball.id });
      }
    }

    for (const ev of resolveBallCollisions(this.balls)) this.events.push(ev);
  }

  _tickBallSpawn(dt) {
    if (this.ballSpawnQueue <= 0) return;
    this.ballSpawnTimer -= dt * 1000;
    if (this.ballSpawnTimer <= 0) {
      const speed = this.settings.ballSpeed * this.speedMultiplier;
      const ball = this._makeBall(speed);
      this.balls.push(ball);
      this.ballSpawnQueue--;
      this.ballSpawnTimer = BALL_STAGGER_DELAY_MS;
      this.events.push({ type: 'ballSpawn', ballId: ball.id });
    }
  }

  _tickRespawns() {
    const now = Date.now();
    this.respawnQueue = this.respawnQueue.filter(entry => {
      if (now < entry.spawnAt) return true;
      this.balls = this.balls.filter(b => b.id !== entry.deadBallId);
      const speed = this.settings.ballSpeed * this.speedMultiplier;
      const newBall = this._makeBall(speed);
      this.balls.push(newBall);
      this.events.push({ type: 'ballSpawn', ballId: newBall.id });
      return false;
    });
  }

  _handleGoal(ball, playerId) {
    const player = this.players.find(p => p.id === playerId);
    if (!player || player.eliminated) return;
    player.lives--;
    this.stats.goalsByPlayer[playerId]++;
    this.events.push({ type: 'goal', playerId, livesLeft: player.lives });

    if (player.lives <= 0) {
      player.eliminated = true;
      player.eliminatedAt = Date.now();
      this.stats.eliminationOrder.push(playerId);
      this.events.push({ type: 'eliminated', playerId });
      if (player.paddleClass === 'blue' && player.stuckBalls.length > 0) {
        this._releaseStuckBalls(player);
      }
      if (player.paddleClass === 'orange') {
        for (const ball of this.balls) {
          if (ball.boomerangOwnerId === player.id) {
            ball.boomerangOwnerId = null;
            ball.boomerangAngle = null;
          }
        }
      }
    }

    ball.active = false;
    this.events.push({ type: 'ballDespawn', ballId: ball.id });
    this.respawnQueue.push({ deadBallId: ball.id, spawnAt: Date.now() + BALL_RESPAWN_DELAY_MS });
  }

  _checkWinner() {
    const alive = this.players.filter(p => !p.eliminated);
    if (alive.length <= 1) {
      this.phase = 'ended';
      const winner = alive[0] || null;
      this.events.push({
        type: 'gameOver',
        winnerId: winner ? winner.id : null,
        stats: this._buildStats(),
      });
    }
  }

  _buildStats() {
    return {
      duration: Math.floor((Date.now() - this.stats.startTime) / 1000),
      goalsByPlayer: this.stats.goalsByPlayer,
      eliminationOrder: this.stats.eliminationOrder,
      players: this.players.map(p => ({ id: p.id, name: p.name, color: p.color, lives: p.lives })),
    };
  }

  applyInput(playerId, input) {
    const p = this.players.find(pl => pl.id === playerId);
    if (!p || p.eliminated) return;
    if (input.left !== undefined) p.input.left = !!input.left;
    if (input.right !== undefined) p.input.right = !!input.right;
    if (input.tilt !== undefined) {
      const maxTilt = (this.settings.maxPaddleTilt * Math.PI) / 180;
      p.paddleTilt = Math.max(-maxTilt, Math.min(maxTilt, Number(input.tilt) || 0));
    }
    if (input.mb1 !== undefined) p.mb1 = !!input.mb1;
  }

  snapshot() {
    return {
      phase: this.phase,
      countdownValue: this.countdownValue,
      speedMultiplier: this.speedMultiplier,
      balls: this.balls.filter(b => b.active).map(b => ({
        id: b.id, x: b.x, y: b.y,
        stuck: b.stuck,
        stuckPlayerId: b.stuckPlayerId,
        boomerangOwnerId: b.boomerangOwnerId,
        growthLevel: b.growthLevel,
        radius: b.radius,
      })),
      players: this.players.map(p => ({
        id: p.id, name: p.name, color: p.color,
        lives: p.lives, eliminated: p.eliminated,
        goalCenter: p.goalCenter, goalStart: p.goalStart, goalEnd: p.goalEnd,
        paddleAngle: p.paddleAngle, paddleHalfWidth: p.paddleHalfWidth,
        paddleTilt: p.paddleTilt,
        paddleClass: p.paddleClass,
        mb1: p.mb1,
        abilityActive: p.abilityActive,
        abilityTimer: p.abilityTimer,
        abilityCooldown: p.abilityCooldown,
        expanded: p.expanded,
        stunTimer: p.stunTimer,
      })),
    };
  }
}
