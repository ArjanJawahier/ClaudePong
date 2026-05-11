import { ARENA_RADIUS, PADDLE_THICKNESS, PADDLE_INSET } from './constants.js';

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

const SUBSTEP_COUNT = 16;
const SUBSTEP_THRESHOLD = 80;

export function stepBall(ball, dt) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
}

export function stepBallWithCollision(ball, dt, players) {
  const r = Math.sqrt(ball.x * ball.x + ball.y * ball.y);

  if (r + ball.radius >= ARENA_RADIUS) {
    const result = checkWallCollision(ball, players);
    if (result) return result;
  }

  if (r < ARENA_RADIUS - ball.radius - SUBSTEP_THRESHOLD) {
    stepBall(ball, dt);
    return null;
  }

  const subDt = dt / SUBSTEP_COUNT;
  for (let i = 0; i < SUBSTEP_COUNT; i++) {
    stepBall(ball, subDt);
    const result = checkWallCollision(ball, players);
    if (result) return result;
  }
  return null;
}

export function checkWallCollision(ball, players) {
  const dist = Math.sqrt(ball.x * ball.x + ball.y * ball.y);
  const hitAngle = Math.atan2(ball.y, ball.x);
  const normAngle = normalizeAngle(hitAngle);

  // Check rect (paddle) collisions for all non-eliminated players
  for (const player of players) {
    if (player.eliminated) continue;
    const result = checkRectCollision(ball, player);
    if (result) return result;
  }

  if (dist + ball.radius < ARENA_RADIUS) return null;

  // Goal corner + side-wall collisions.
  // Each goal opening has two corner points (at goalStart/goalEnd * ARENA_RADIUS) and two
  // radial side walls. The corner detection (circle-vs-point) handles the transition zone
  // where side wall meets outer arc. The side wall detection handles balls that have
  // crossed the angular boundary into the stone wall zone. Both also reflect the outward
  // radial component so the ball can't escape through the goal zone after bouncing.
  for (const player of players) {
    if (player.eliminated) continue;

    // goalEnd corner
    const geCx = ARENA_RADIUS * Math.cos(player.goalEnd);
    const geCy = ARENA_RADIUS * Math.sin(player.goalEnd);
    const dcGe = Math.sqrt((ball.x - geCx) ** 2 + (ball.y - geCy) ** 2);
    if (dcGe < ball.radius && dcGe > 0) {
      const cnx = (ball.x - geCx) / dcGe;
      const cny = (ball.y - geCy) / dcGe;
      const vdot = ball.vx * cnx + ball.vy * cny;
      if (vdot < 0) {
        ball.vx -= 2 * vdot * cnx;
        ball.vy -= 2 * vdot * cny;
        ball.x += cnx * (ball.radius * 2 - dcGe);
        ball.y += cny * (ball.radius * 2 - dcGe);
        if (ball.x * Math.sin(player.goalEnd) - ball.y * Math.cos(player.goalEnd) <= 0) {
          const rdot = ball.vx * Math.cos(hitAngle) + ball.vy * Math.sin(hitAngle);
          if (rdot > 0) { ball.vx -= 2 * rdot * Math.cos(hitAngle); ball.vy -= 2 * rdot * Math.sin(hitAngle); }
          const snapR = ARENA_RADIUS - PADDLE_INSET - PADDLE_THICKNESS - ball.radius;
          const curR = Math.sqrt(ball.x * ball.x + ball.y * ball.y);
          if (curR > snapR) { ball.x *= snapR / curR; ball.y *= snapR / curR; }
        }
        return { type: 'stone', playerId: null };
      }
    }

    // goalEnd side wall (stone wall is at angles > goalEnd)
    const geNx =  Math.sin(player.goalEnd);
    const geNy = -Math.cos(player.goalEnd);
    const geD = ball.x * geNx + ball.y * geNy; // >0 in goal zone, <0 in stone wall zone
    if (Math.abs(geD) < ball.radius && dist >= ARENA_RADIUS - ball.radius) {
      const vdot = ball.vx * geNx + ball.vy * geNy;
      if (vdot < 0) {
        ball.vx -= 2 * vdot * geNx;
        ball.vy -= 2 * vdot * geNy;
        if (geD < 0) {
          const rdot = ball.vx * Math.cos(hitAngle) + ball.vy * Math.sin(hitAngle);
          if (rdot > 0) { ball.vx -= 2 * rdot * Math.cos(hitAngle); ball.vy -= 2 * rdot * Math.sin(hitAngle); }
        }
        if (geD > 0) {
          ball.x += (ball.radius * 2 - geD) * geNx;
          ball.y += (ball.radius * 2 - geD) * geNy;
        } else {
          ball.x -= geD * geNx;
          ball.y -= geD * geNy;
        }
        return { type: 'stone', playerId: null };
      }
    }

    // goalStart corner
    const gsCx = ARENA_RADIUS * Math.cos(player.goalStart);
    const gsCy = ARENA_RADIUS * Math.sin(player.goalStart);
    const dcGs = Math.sqrt((ball.x - gsCx) ** 2 + (ball.y - gsCy) ** 2);
    if (dcGs < ball.radius && dcGs > 0) {
      const cnx = (ball.x - gsCx) / dcGs;
      const cny = (ball.y - gsCy) / dcGs;
      const vdot = ball.vx * cnx + ball.vy * cny;
      if (vdot < 0) {
        ball.vx -= 2 * vdot * cnx;
        ball.vy -= 2 * vdot * cny;
        ball.x += cnx * (ball.radius * 2 - dcGs);
        ball.y += cny * (ball.radius * 2 - dcGs);
        if (ball.x * (-Math.sin(player.goalStart)) + ball.y * Math.cos(player.goalStart) <= 0) {
          const rdot = ball.vx * Math.cos(hitAngle) + ball.vy * Math.sin(hitAngle);
          if (rdot > 0) { ball.vx -= 2 * rdot * Math.cos(hitAngle); ball.vy -= 2 * rdot * Math.sin(hitAngle); }
          const snapR = ARENA_RADIUS - PADDLE_INSET - PADDLE_THICKNESS - ball.radius;
          const curR = Math.sqrt(ball.x * ball.x + ball.y * ball.y);
          if (curR > snapR) { ball.x *= snapR / curR; ball.y *= snapR / curR; }
        }
        return { type: 'stone', playerId: null };
      }
    }

    // goalStart side wall (stone wall is at angles < goalStart)
    const gsNx = -Math.sin(player.goalStart);
    const gsNy =  Math.cos(player.goalStart);
    const gsD = ball.x * gsNx + ball.y * gsNy; // >0 in goal zone, <0 in stone wall zone
    if (Math.abs(gsD) < ball.radius && dist >= ARENA_RADIUS - ball.radius) {
      const vdot = ball.vx * gsNx + ball.vy * gsNy;
      if (vdot < 0) {
        ball.vx -= 2 * vdot * gsNx;
        ball.vy -= 2 * vdot * gsNy;
        if (gsD <= 0) {
          const rdot = ball.vx * Math.cos(hitAngle) + ball.vy * Math.sin(hitAngle);
          if (rdot > 0) { ball.vx -= 2 * rdot * Math.cos(hitAngle); ball.vy -= 2 * rdot * Math.sin(hitAngle); }
        }
        if (gsD > 0) {
          ball.x += (ball.radius * 2 - gsD) * gsNx;
          ball.y += (ball.radius * 2 - gsD) * gsNy;
        } else {
          ball.x -= gsD * gsNx;
          ball.y -= gsD * gsNy;
        }
        return { type: 'stone', playerId: null };
      }
    }
  }

  // Ball only reaches here if it passed through all paddles (goal or stone wall)
  const radialDot = ball.vx * Math.cos(hitAngle) + ball.vy * Math.sin(hitAngle);
  if (radialDot <= 0) {
    // Ball already moving inward or tangentially — no snap, let physics carry it in.
    // Snapping here would teleport balls that just bounced off a side wall back into
    // the arena before they've had a chance to travel naturally.
    return null;
  }

  for (const player of players) {
    if (player.eliminated) {
      reflectOffArcRandom(ball, hitAngle, 0);
      snapInsideArena(ball);
      return { type: 'stone', playerId: player.id };
    }

    if (!angleInSegment(normAngle, player.goalStart, player.goalEnd)) continue;

    // Goal only when ball has traveled past the paddle back face
    const goalDepth = player.paddleHalfWidth * ARENA_RADIUS + PADDLE_THICKNESS / 2;
    if (dist >= ARENA_RADIUS + goalDepth) {
      return { type: 'goal', playerId: player.id };
    }

    // Ball is between wall and goal line — let it continue outward
    return null;
  }

  // Stone wall between goals
  reflectOffArcRandom(ball, hitAngle, 0);
  snapInsideArena(ball);
  return { type: 'stone', playerId: null };
}

function checkRectCollision(ball, player) {
  const { paddleAngle, paddleHalfWidth, paddleTilt } = player;
  const halfThick = PADDLE_THICKNESS / 2;

  const R = ARENA_RADIUS - PADDLE_INSET;
  const Mx = R * Math.cos(paddleHalfWidth) * Math.cos(paddleAngle);
  const My = R * Math.cos(paddleHalfWidth) * Math.sin(paddleAngle);

  // Outward normal (toward wall) and tangent (along paddle width)
  const nx = Math.cos(paddleAngle + paddleTilt);
  const ny = Math.sin(paddleAngle + paddleTilt);
  const tx = -Math.sin(paddleAngle + paddleTilt);
  const ty =  Math.cos(paddleAngle + paddleTilt);

  const halfLen = R * Math.sin(paddleHalfWidth);

  // 4 edges: center offset from rect center, outward normal, halfspan along edge tangent
  const edges = [
    { cox: -nx * halfThick, coy: -ny * halfThick, enx: -nx, eny: -ny, span: halfLen   }, // front (toward center)
    { cox:  nx * halfThick, coy:  ny * halfThick, enx:  nx, eny:  ny, span: halfLen   }, // back  (toward wall)
    { cox: -tx * halfLen,   coy: -ty * halfLen,   enx: -tx, eny: -ty, span: halfThick }, // left cap
    { cox:  tx * halfLen,   coy:  ty * halfLen,   enx:  tx, eny:  ty, span: halfThick }, // right cap
  ];

  for (let fi = 0; fi < edges.length; fi++) {
    const e = edges[fi];
    const ex = Mx + e.cox;
    const ey = My + e.coy;

    // Signed distance: positive = ball is outside the rectangle on this face
    const d = (ball.x - ex) * e.enx + (ball.y - ey) * e.eny;
    if (d < -ball.radius || d > ball.radius) continue;

    const velDot = ball.vx * e.enx + ball.vy * e.eny;
    if (velDot >= 0) continue; // moving away from this face

    // Check projection within the edge's halfspan (edge tangent = rotate normal 90°)
    const etx = -e.eny;
    const ety =  e.enx;
    const proj = (ball.x - ex) * etx + (ball.y - ey) * ety;
    if (Math.abs(proj) > e.span) continue;

    // Reflect off this face's normal
    ball.vx -= 2 * velDot * e.enx;
    ball.vy -= 2 * velDot * e.eny;

    // Push ball flush to the outside of this face
    ball.x += e.enx * (ball.radius - d);
    ball.y += e.eny * (ball.radius - d);

    return { type: 'paddle', playerId: player.id, faceIndex: fi, offset: proj };
  }

  return null;
}

function reflectOffArcRandom(ball, hitAngle, tiltRad) {
  const jitter = (Math.random() - 0.5) * 0.18;
  const nx = Math.cos(hitAngle + tiltRad + jitter);
  const ny = Math.sin(hitAngle + tiltRad + jitter);
  const dot = ball.vx * nx + ball.vy * ny;
  if (dot > 0) {
    ball.vx -= 2 * dot * nx;
    ball.vy -= 2 * dot * ny;
  }
}

function snapInsideArena(ball) {
  const dist = Math.sqrt(ball.x * ball.x + ball.y * ball.y);
  const max = ARENA_RADIUS - ball.radius - 2;
  if (dist > max) {
    const scale = max / dist;
    ball.x *= scale;
    ball.y *= scale;
  }
}

export function resolveBallCollisions(balls) {
  const events = [];

  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (!a.active) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (!b.active) continue;
      if (a.stuck && b.stuck) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      const pairDiam = a.radius + b.radius;
      if (distSq >= pairDiam * pairDiam || distSq === 0) continue;

      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = pairDiam - dist;

      const aGrown = (a.growthLevel || 0) > 0;
      const bGrown = (b.growthLevel || 0) > 0;

      if (a.stuck) {
        // a immovable — reflect b off a
        const dot = b.vx * (-nx) + b.vy * (-ny);
        if (dot > 0) { b.vx -= 2 * dot * (-nx); b.vy -= 2 * dot * (-ny); }
        b.x += nx * overlap;
        b.y += ny * overlap;
        b.speedMod = 1.0;
      } else if (b.stuck) {
        // b immovable — reflect a off b
        const dot = a.vx * nx + a.vy * ny;
        if (dot > 0) { a.vx -= 2 * dot * nx; a.vy -= 2 * dot * ny; }
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        a.speedMod = 1.0;
      } else if (aGrown && !bGrown) {
        // grown a immovable — small b reflects off it
        const dot = b.vx * (-nx) + b.vy * (-ny);
        if (dot > 0) { b.vx -= 2 * dot * (-nx); b.vy -= 2 * dot * (-ny); }
        b.x += nx * overlap;
        b.y += ny * overlap;
        b.speedMod = 1.0;
      } else if (bGrown && !aGrown) {
        // grown b immovable — small a reflects off it
        const dot = a.vx * nx + a.vy * ny;
        if (dot > 0) { a.vx -= 2 * dot * nx; a.vy -= 2 * dot * ny; }
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        a.speedMod = 1.0;
      } else {
        // elastic: both normal or both grown
        const dvx = a.vx - b.vx;
        const dvy = a.vy - b.vy;
        const dot = dvx * nx + dvy * ny;
        if (dot <= 0) continue;
        a.vx -= dot * nx; a.vy -= dot * ny;
        b.vx += dot * nx; b.vy += dot * ny;
        a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5;
        a.speedMod = 1.0;
        b.speedMod = 1.0;
      }

      events.push({ type: 'ballCollision', ballIds: [a.id, b.id] });
    }
  }
  return events;
}
