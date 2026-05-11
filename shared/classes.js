export const CLASSES = {
  blue: {
    id: 'blue',
    name: 'Sticky',
    color: '#44aaff',
    description: 'Catch balls with MB1 and aim your shot',
    abilityDuration: 5000,
    abilityCooldown: 15000,
    maxPerFace: 3,
  },
  purple: {
    id: 'purple',
    name: 'Timekeeper',
    color: '#cc44ff',
    description: 'Slow nearby balls; hold MB1 to accelerate them',
    auraRadius: 80,
    slowFactor: 0.4,
    speedupMod: 1.8,
    abilityDuration: 5000,
  },
  red: {
    id: 'red',
    name: 'Bulwark',
    color: '#ff4444',
    description: 'Hold MB1 to expand your paddle',
    abilityDuration: 5000,
    abilityCooldown: 15000,
    sizeMultiplier: 2,
    hazeDuration: 100,
  },
};

export const CLASS_LIST = Object.values(CLASSES);
