// Dev config — edit freely. Active only in dev (server: NODE_ENV !== 'production', client: import.meta.env.DEV).
export const DEV_SERVER_PORT = 3002;

// Auto-fills the join screen so you don't retype on every refresh.
export const DEV_PLAYER = {
  name: 'Dev',
  color: '#44aaff',
};

// Timing overrides — reduces waiting during iteration.
export const DEV_TIMING = {
  COUNTDOWN_SECONDS: 2,           // default: 3
  BALL_RESPAWN_DELAY_MS: 300,     // default: 2000
  BALL_STAGGER_DELAY_MS: 200,     // default: 1000
  DISCONNECT_GRACE_MS: 2000,      // default: 10000
  SPEED_TICK_INTERVAL_MS: 10000,  // default: 30000
};

// Lobby settings defaults when creating a room.
export const DEV_DEFAULTS = {
  lives: 100,
  ballCount: 120,
  ballSpeed: 300,
  speedEscalationRate: 0.05,
  speedEscalationCap: 2.0,
  paddleWidth: 100,
  paddleSpeed: 300,
  maxPaddleTilt: 60,
};
