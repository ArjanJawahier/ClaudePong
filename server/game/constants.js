export const TICK_RATE = 60;
export const ARENA_RADIUS = 400;
export const GOAL_HALF_ANGLE = Math.PI / 16;
export const BALL_RADIUS = 8;
export const DISCONNECT_GRACE_MS = 10000;
export const COUNTDOWN_SECONDS = 3;
export const BALL_RESPAWN_DELAY_MS = 2000;
export const BALL_STAGGER_DELAY_MS = 1000;
export const SPEED_TICK_INTERVAL_MS = 30000;

export const DEFAULTS = {
  lives: 3,
  ballCount: 1,
  ballSpeed: 300,
  speedEscalationRate: 0.05,
  speedEscalationCap: 2.0,
  paddleWidth: 60,
  paddleSpeed: 120,
  maxPaddleTilt: 45,
};
