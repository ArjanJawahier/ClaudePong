let ctx = null;

function getCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  return ctx;
}

function beep(freq, duration, type = 'square', vol = 0.15) {
  const c = getCtx();
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.connect(gain);
  gain.connect(c.destination);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, c.currentTime);
  gain.gain.setValueAtTime(vol, c.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
  osc.start(c.currentTime);
  osc.stop(c.currentTime + duration);
}

export function sfxPaddleHit() { beep(440, 0.08, 'square', 0.12); }
export function sfxWallHit() { beep(220, 0.1, 'sawtooth', 0.1); }
export function sfxGoal() { beep(180, 0.3, 'sawtooth', 0.2); beep(120, 0.5, 'square', 0.15); }
export function sfxEliminated() {
  const c = getCtx();
  [400, 300, 200, 100].forEach((f, i) => {
    setTimeout(() => beep(f, 0.15, 'sawtooth', 0.2), i * 120);
  });
}
export function sfxCountdown() { beep(660, 0.12, 'square', 0.18); }
export function sfxGo() { beep(880, 0.25, 'square', 0.22); }
