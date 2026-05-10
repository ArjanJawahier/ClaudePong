export { ARENA_RADIUS, BALL_RADIUS, PADDLE_THICKNESS, PADDLE_INSET } from '../../shared/constants.js';
import { DEV_TIMING, DEV_DEFAULTS } from '../../shared/dev.config.js';

const isDev = process.env.NODE_ENV !== 'production';

export const TICK_RATE = 60;
export const GOAL_HALF_ANGLE = Math.PI / 16;
export const DISCONNECT_GRACE_MS      = isDev ? DEV_TIMING.DISCONNECT_GRACE_MS      : 10000;
export const COUNTDOWN_SECONDS        = isDev ? DEV_TIMING.COUNTDOWN_SECONDS        : 3;
export const BALL_RESPAWN_DELAY_MS    = isDev ? DEV_TIMING.BALL_RESPAWN_DELAY_MS    : 2000;
export const BALL_STAGGER_DELAY_MS    = isDev ? DEV_TIMING.BALL_STAGGER_DELAY_MS    : 1000;
export const SPEED_TICK_INTERVAL_MS   = isDev ? DEV_TIMING.SPEED_TICK_INTERVAL_MS   : 30000;

const _prodDefaults = {
  lives: 3,
  ballCount: 1,
  ballSpeed: 600,
  speedEscalationRate: 0.05,
  speedEscalationCap: 2.0,
  paddleWidth: 40,
  paddleSpeed: 300,
  maxPaddleTilt: 60,
};

export const DEFAULTS = isDev ? { ..._prodDefaults, ...DEV_DEFAULTS } : _prodDefaults;

export const LIMITS = {
  lives:               [1, 20],
  ballCount:           [1, 10],
  ballSpeed:           [100, 5000],
  speedEscalationRate: [0, 0.5],
  speedEscalationCap:  [1, 5],
  paddleWidth:         [20, 200],
  paddleSpeed:         [50, 500],
  maxPaddleTilt:       [0, 90],
};
