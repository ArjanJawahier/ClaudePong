let ctx = null;
let masterNode = null;

function getCtx() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 10;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.1;
    masterNode = ctx.createGain();
    masterNode.gain.value = 0.7;
    masterNode.connect(compressor);
    compressor.connect(ctx.destination);
  }
  return ctx;
}

function beep(freq, duration, type = 'triangle', vol = 0.15) {
  const c = getCtx();
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.connect(gain);
  gain.connect(masterNode);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, c.currentTime);
  gain.gain.setValueAtTime(vol, c.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
  osc.start(c.currentTime);
  osc.stop(c.currentTime + duration);
}

export function sfxPaddleHit() { beep(440, 0.06, 'triangle', 0.1); }
export function sfxWallHit() { beep(220, 0.08, 'triangle', 0.08); }
export function sfxGoal() { beep(180, 0.3, 'triangle', 0.16); beep(120, 0.5, 'triangle', 0.12); }
export function sfxEliminated() {
  [400, 300, 200, 100].forEach((f, i) => {
    setTimeout(() => beep(f, 0.15, 'triangle', 0.16), i * 120);
  });
}
export function sfxCountdown() { beep(660, 0.12, 'triangle', 0.15); }
export function sfxGo() { beep(880, 0.25, 'triangle', 0.18); }
