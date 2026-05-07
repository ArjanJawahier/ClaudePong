import { ARENA_RADIUS, BALL_RADIUS, GOAL_HALF_ANGLE } from './constants.js';

export function normalizeAngle(a) {
  return ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
}

export function angleBetween(a, b) {
  const diff = normalizeAngle(b - a);
  return diff > Math.PI ? diff - Math.PI * 2 : diff;
}

export function angleInSegment(angle, start, end) {
  angle = normalizeAngle(angle);
  start = normalizeAngle(start);
  end = normalizeAngle(end);
  if (start <= end) return angle >= start && angle <= end;
  return angle >= start || angle <= end;
}

export function stepBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
}

export function checkWallCollision(ball, players) {
  const dist = Math.sqrt(ball.x * ball.x + ball.y * ball.y);
  if (dist + BALL_RADIUS < ARENA_RADIUS) return null;

  const hitAngle = Math.atan2(ball.y, ball.x);
  const normAngle = normalizeAngle(hitAngle);

  for (const player of players) {
    if (!angleInSegment(normAngle, player.goalStart, player.goalEnd)) continue;

    if (player.eliminated) {
      reflectOffArcRandom(ball, hitAngle, 0);
      snapInsideArena(ball);
      return { type: 'stone', playerId: player.id };
    }

    const paddleMid = normalizeAngle(player.paddleAngle);
    const halfPaddle = player.paddleHalfWidth;
    if (angleInSegment(normAngle, paddleMid - halfPaddle, paddleMid + halfPaddle)) {
      reflectOffArc(ball, hitAngle, player.paddleTilt);
      snapInsideArena(ball);
      return { type: 'paddle', playerId: player.id };
    }

    return { type: 'goal', playerId: player.id };
  }

  // Not in any player's goal zone — stone wall
  reflectOffArcRandom(ball, hitAngle, 0);
  snapInsideArena(ball);
  return { type: 'stone', playerId: null };
}

function reflectOffArc(ball, hitAngle, tiltRad) {
  const nx = Math.cos(hitAngle + tiltRad);
  const ny = Math.sin(hitAngle + tiltRad);
  const dot = ball.vx * nx + ball.vy * ny;
  ball.vx -= 2 * dot * nx;
  ball.vy -= 2 * dot * ny;
}

function reflectOffArcRandom(ball, hitAngle, tiltRad) {
  const jitter = (Math.random() - 0.5) * 0.18; // ±~5.2°
  reflectOffArc(ball, hitAngle, tiltRad + jitter);
}

function snapInsideArena(ball) {
  const dist = Math.sqrt(ball.x * ball.x + ball.y * ball.y);
  const max = ARENA_RADIUS - BALL_RADIUS - 1;
  if (dist > max) {
    const scale = max / dist;
    ball.x *= scale;
    ball.y *= scale;
  }
}
