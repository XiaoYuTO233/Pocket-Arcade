export const oceanPhysics = {
  ticksPerSecond: 120,
  maxStepsPerFrame: 12,
  waterWidth: 32,
  playerWidth: 0.9,
  playerLength: 1.2,
  startingSpeed: 8,
  minSpeed: 5,
  maxSpeed: 28,
  cruiseAcceleration: 3,
  boostAcceleration: 8,
  forwardBraking: 8,
  lateralSpeed: 9,
  groundSteering: 22,
  airSteering: 11,
  lateralBraking: 16,
  jumpSpeed: 5.2,
  gravity: 14,
  landingRecoveryTicks: 30,
  activeBoostTicks: 168,
  activeBoostCooldownTicks: 720,
  activeBoostSpeed: 5,
  pickupBoostSpeed: 6,
  maxHealth: 3,
  hitSpeedMultiplier: 0.65,
  invulnerabilityTicks: 150,
  coinsScore: 5,
  currentSpeedMultiplier: 0.85,
  currentPush: 5,
  driftAmplitude: 1.1,
  driftPeriod: 3,
} as const

export const fixedStep = 1 / oceanPhysics.ticksPerSecond

const cruiseCurve = [
  { distance: 0, speed: 10 },
  { distance: 240, speed: 13 },
  { distance: 700, speed: 16 },
  { distance: 1500, speed: 20 },
  { distance: 2500, speed: 22 },
] as const

export function oceanCruiseSpeed(distance: number) {
  for (let i = 1; i < cruiseCurve.length; i++) {
    const start = cruiseCurve[i - 1]
    const end = cruiseCurve[i]
    if (distance < end.distance) {
      return start.speed + (end.speed - start.speed) * (distance - start.distance) / (end.distance - start.distance)
    }
  }
  return cruiseCurve[cruiseCurve.length - 1].speed
}

export const oceanHitboxes = {
  reef: { width: 4.8, length: 6, clearance: Infinity },
  buoy: { width: 0.8, length: 0.8, clearance: 0.32 },
  driftwood: { width: 2.4, length: 1.1, clearance: 0.5 },
  rocks: { width: 2.4, length: 3, clearance: Infinity },
  current: { width: 5, length: 12 },
} as const

export const oceanSteering = { deadZone: 8, minFullAxis: 48, fullAxisWidthRatio: 0.12 } as const

export const oceanGeneration = {
  lookahead: 112,
  visible: 72,
  reactionSeconds: 0.6,
  decisionTicks: 12,
  ordinaryWarning: 1.35,
  complexWarning: 1.75,
  turnWarning: 2,
  safetyMargin: 0.25,
  corridorHalfWidth: 1.6,
  candidateLimit: 8,
  openingLength: 112,
  lanes: [-12, -6, 0, 6, 12],
  phases: [
    { start: 0, length: 48, rows: [10, 24, 38], occupancy: 0.30, weights: [10, 65, 25, 0, 0] },
    { start: 240, length: 48, rows: [10, 24, 38], occupancy: 0.45, weights: [20, 35, 25, 15, 5] },
    { start: 700, length: 64, rows: [10, 24, 38, 52], occupancy: 0.60, weights: [22, 22, 24, 22, 10] },
    { start: 1500, length: 64, rows: [10, 24, 38, 52], occupancy: 0.70, weights: [24, 14, 22, 25, 15] },
  ],
} as const

export const oceanRewards = {
  chance: .65,
  weights: { coin: 68, boost: 12, shield: 8, magnet: 8, heart: 4 },
  supportSpacing: [100, 100, 140, 140],
  boostTicks: 240,
  magnetTicks: 600,
  magnetRadius: 3.5,
  magnetSpeed: 12,
  pickupRadius: .35,
} as const

export const oceanMonster = {
  startDistance: 240,
  arrivalTicks: 72,
  chaseTicks: 1440,
  retryTicks: 24,
  warningTicks: [180, 216, 252],
  lungeTicks: 44,
  leaveTicks: 54,
  startGap: 14,
  minimumGap: 4,
  bandWidth: 4,
  pressure: [0, 1.2, 1.8, 2.4],
  cooldownTicks: [0, 3600, 2880, 2160],
} as const
