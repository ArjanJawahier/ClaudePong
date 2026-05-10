import { stepBallWithCollision, resolveBallCollisions } from './Physics.js';
import {
  ARENA_RADIUS, BALL_RESPAWN_DELAY_MS,
  BALL_STAGGER_DELAY_MS, COUNTDOWN_SECONDS, SPEED_TICK_INTERVAL_MS, DEFAULTS, GOAL_HALF_ANGLE
} from './constants.js';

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

    this.players = playerList.map((p, i) => {
      const goalCenter = i * (Math.PI * 2 / playerList.length);
      const goalStart = goalCenter - GOAL_HALF_ANGLE;
      const goalEnd = goalCenter + GOAL_HALF_ANGLE;
      const paddleHalfAngle = (this.settings.paddleWidth / ARENA_RADIUS) / 2;
      this.stats.goalsByPlayer[p.id] = 0;
      return {
        id: p.id,
        name: p.name,
        color: p.color,
        lives: this.settings.lives,
        eliminated: false,
        eliminatedAt: null,
        goalCenter,
        goalStart,
        goalEnd,
        paddleAngle: goalCenter,
        paddleHalfWidth: paddleHalfAngle,
        paddleTilt: 0,
        input: { left: false, right: false },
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
    };
  }

  tick(dt) {
    this.events = [];

    if (this.phase === 'countdown') {
      this._tickCountdown(dt);
      return;
    }
    if (this.phase !== 'playing') return;

    this._tickSpeed(dt);
    this._tickPaddles(dt);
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
    for (const p of this.players) {
      if (p.eliminated) continue;
      let delta = 0;
      if (p.input.left) delta += angularSpeed * dt;
      if (p.input.right) delta -= angularSpeed * dt;
      if (delta !== 0) {
        const half = p.paddleHalfWidth;
        const min = p.goalStart + half;
        const max = p.goalEnd - half;
        p.paddleAngle = Math.max(min, Math.min(max, p.paddleAngle + delta));
      }
    }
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

  _tickBalls(dt) {
    for (const ball of this.balls) {
      if (!ball.active) continue;
      const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      const targetSpeed = this.settings.ballSpeed * this.speedMultiplier;
      if (Math.abs(speed - targetSpeed) > 1) {
        const scale = targetSpeed / speed;
        ball.vx *= scale;
        ball.vy *= scale;
      }
      const result = stepBallWithCollision(ball, dt, this.players);
      if (!result) continue;

      if (result.type === 'goal') {
        this._handleGoal(ball, result.playerId);
      } else {
        this.events.push({ type: result.type === 'paddle' ? 'paddleHit' : 'wallHit', playerId: result.playerId, ballId: ball.id });
      }
    }

    for (const ev of resolveBallCollisions(this.balls)) this.events.push(ev);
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
  }

  snapshot() {
    return {
      phase: this.phase,
      countdownValue: this.countdownValue,
      speedMultiplier: this.speedMultiplier,
      balls: this.balls.filter(b => b.active).map(b => ({ id: b.id, x: b.x, y: b.y })),
      players: this.players.map(p => ({
        id: p.id, name: p.name, color: p.color,
        lives: p.lives, eliminated: p.eliminated,
        goalCenter: p.goalCenter, goalStart: p.goalStart, goalEnd: p.goalEnd,
        paddleAngle: p.paddleAngle, paddleHalfWidth: p.paddleHalfWidth,
        paddleTilt: p.paddleTilt,
      })),
    };
  }
}
