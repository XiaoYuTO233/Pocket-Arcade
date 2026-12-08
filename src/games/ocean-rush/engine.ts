import { fixedStep, oceanCruiseSpeed, oceanHitboxes, oceanPhysics as physics } from './config'

interface OceanBox {
  id: number
  x: number
  distance: number
  width: number
  length: number
}

export type OceanObstacle = OceanBox & (
  | { kind: 'reef' | 'buoy' | 'rocks' }
  | { kind: 'driftwood'; phase: number }
  | { kind: 'current'; direction: -1 | 1 }
)

export interface OceanInput {
  steer: number
  jump: boolean
  boost: boolean
}

export interface OceanRound {
  seed: number
  tick: number
  x: number
  distance: number
  lateralSpeed: number
  speed: number
  height: number
  verticalSpeed: number
  jumpReadyAt: number
  activeBoostUntil: number
  boostReadyAt: number
  pickupBoostUntil: number
  magnetUntil: number
  health: number
  shield: boolean
  invulnerableUntil: number
  hitIds: readonly number[]
  coins: number
}

const edge = (physics.waterWidth - physics.playerWidth) / 2
const halfWidth = physics.playerWidth / 2
const halfLength = physics.playerLength / 2

export const idleOceanInput: Readonly<OceanInput> = { steer: 0, jump: false, boost: false }

export function newOceanRound(seed: number): OceanRound {
  return {
    seed: seed >>> 0,
    tick: 0,
    x: 0,
    distance: 0,
    lateralSpeed: 0,
    speed: physics.startingSpeed,
    height: 0,
    verticalSpeed: 0,
    jumpReadyAt: 0,
    activeBoostUntil: 0,
    boostReadyAt: 0,
    pickupBoostUntil: 0,
    magnetUntil: 0,
    health: physics.maxHealth,
    shield: false,
    invulnerableUntil: 0,
    hitIds: [],
    coins: 0,
  }
}

export function oceanScore(round: Pick<OceanRound, 'distance' | 'coins'>) {
  return Math.floor(round.distance) + round.coins * physics.coinsScore
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max))
}

function approach(value: number, target: number, change: number) {
  return value + clamp(target - value, -change, change)
}

export function oceanObstacleX(obstacle: OceanObstacle, tick: number) {
  if (obstacle.kind !== 'driftwood') return obstacle.x
  const angle = tick * fixedStep / physics.driftPeriod * Math.PI * 2 + obstacle.phase
  return obstacle.x + Math.sin(angle) * physics.driftAmplitude
}

// Returns the portion of the step that lies inside one expanded box axis.
export function oceanAxisInterval(start: number, end: number, extent: number) {
  if (start === end) return Math.abs(start) <= extent ? { enter: 0, leave: 1 } : null
  const first = (-extent - start) / (end - start)
  const second = (extent - start) / (end - start)
  return { enter: Math.min(first, second), leave: Math.max(first, second) }
}

function jumpHeight(height: number, velocity: number, seconds: number) {
  return Math.max(0, height + velocity * seconds - physics.gravity * seconds ** 2 / 2)
}

function touchesObstacle(
  obstacle: Exclude<OceanObstacle, { kind: 'current' }>,
  start: OceanRound,
  end: OceanRound,
  jumpVelocity: number,
  margin: number,
) {
  const startDepth = start.distance - obstacle.distance
  const endDepth = end.distance - obstacle.distance
  const depthExtent = halfLength + obstacle.length / 2
  if (startDepth > depthExtent || endDepth < -depthExtent) return false
  const longitudinal = oceanAxisInterval(startDepth, endDepth, depthExtent)
  if (!longitudinal || longitudinal.enter > 1 || longitudinal.leave < 0) return false
  const lateral = oceanAxisInterval(
    start.x - oceanObstacleX(obstacle, start.tick), end.x - oceanObstacleX(obstacle, end.tick),
    halfWidth + obstacle.width / 2 + margin,
  )
  if (!lateral) return false
  const enter = Math.max(0, longitudinal.enter, lateral.enter)
  const leave = Math.min(1, longitudinal.leave, lateral.leave)
  if (enter > leave) return false

  // The arc is concave, so its lowest clearance over the overlap is at one of its ends.
  const clearance = oceanHitboxes[obstacle.kind].clearance
  if (clearance === Infinity) return true
  return Math.min(
    jumpHeight(start.height, jumpVelocity, enter * fixedStep),
    jumpHeight(start.height, jumpVelocity, leave * fixedStep),
  ) < clearance
}

export interface OceanStepOptions {
  /** Extra clearance used while replaying a candidate route. */
  horizontalMargin?: number
  /** Replays the same controls at the maximum supported forward speed. */
  topSpeed?: boolean
}

export function moveOcean(
  round: OceanRound,
  input: Readonly<OceanInput>,
  obstacles: readonly OceanObstacle[],
  options?: OceanStepOptions,
): OceanRound {
  if (round.health === 0) return round
  const tick = round.tick + 1
  const margin = options?.horizontalMargin ?? 0
  let { activeBoostUntil, boostReadyAt } = round
  if (input.boost && round.tick >= boostReadyAt) {
    activeBoostUntil = round.tick + physics.activeBoostTicks
    boostReadyAt = round.tick + physics.activeBoostCooldownTicks
  }

  let current: Extract<OceanObstacle, { kind: 'current' }> | undefined
  for (const obstacle of obstacles) {
    if (obstacle.kind === 'current'
      && Math.abs(obstacle.distance - round.distance) <= obstacle.length / 2 + halfLength
      && Math.abs(obstacle.x - round.x) <= obstacle.width / 2 + halfWidth + margin
      && (!current || obstacle.id < current.id)) current = obstacle
  }

  const cruise = oceanCruiseSpeed(round.distance) * (current ? physics.currentSpeedMultiplier : 1)
  const boost = Math.max(
    round.tick < activeBoostUntil ? physics.activeBoostSpeed : 0,
    round.tick < round.pickupBoostUntil ? physics.pickupBoostSpeed : 0,
  )
  const targetSpeed = Math.min(physics.maxSpeed, cruise + boost)
  const acceleration = round.speed > targetSpeed ? physics.forwardBraking
    : boost > 0 ? physics.boostAcceleration : physics.cruiseAcceleration
  const speed = options?.topSpeed ? physics.maxSpeed
    : clamp(approach(round.speed, targetSpeed, acceleration * fixedStep), physics.minSpeed, physics.maxSpeed)

  const jumping = input.jump && round.height === 0 && round.tick >= round.jumpReadyAt
  const verticalSpeed = jumping ? physics.jumpSpeed : round.verticalSpeed
  const height = jumpHeight(round.height, verticalSpeed, fixedStep)
  const landed = round.height > 0 && height === 0
  const steer = clamp(input.steer, -1, 1)
  const steering = steer === 0 ? physics.lateralBraking
    : jumping || round.height > 0 ? physics.airSteering : physics.groundSteering
  const drift = (current?.direction ?? 0) * physics.currentPush * fixedStep
  const lateralSpeed = clamp(
    approach(round.lateralSpeed, steer * physics.lateralSpeed, steering * fixedStep) + drift,
    -physics.lateralSpeed, physics.lateralSpeed,
  )
  const x = round.x + lateralSpeed * fixedStep

  return {
    ...round,
    tick,
    x: clamp(x, -edge, edge),
    distance: round.distance + speed * fixedStep,
    speed,
    lateralSpeed: (x >= edge && lateralSpeed > 0) || (x <= -edge && lateralSpeed < 0) ? 0 : lateralSpeed,
    height,
    verticalSpeed: height > 0 ? verticalSpeed - physics.gravity * fixedStep : 0,
    jumpReadyAt: landed ? tick + physics.landingRecoveryTicks : round.jumpReadyAt,
    activeBoostUntil,
    boostReadyAt,
  }
}

export interface OceanAttack {
  id: number
  x: number
  width: number
}

export function resolveOceanDamage(
  round: OceanRound,
  next: OceanRound,
  obstacles: readonly OceanObstacle[],
  margin = 0,
  attack?: OceanAttack,
): OceanRound {
  if (round.tick < round.invulnerableUntil) return next
  const jumpVelocity = round.height === 0 && next.height > 0 ? physics.jumpSpeed : round.verticalSpeed
  let hit: number | undefined
  if (attack && !round.hitIds.includes(attack.id)
    && Math.min(round.x, next.x) <= attack.x + attack.width / 2 + halfWidth + margin
    && Math.max(round.x, next.x) >= attack.x - attack.width / 2 - halfWidth - margin) hit = attack.id
  for (const obstacle of obstacles) {
    if (obstacle.kind !== 'current' && (hit === undefined || obstacle.id < hit)
      && !round.hitIds.includes(obstacle.id) && touchesObstacle(obstacle, round, next, jumpVelocity, margin)) hit = obstacle.id
  }
  if (hit === undefined) return next
  return {
    ...next,
    health: next.health - (next.shield ? 0 : 1),
    speed: next.shield ? next.speed : Math.max(physics.minSpeed, next.speed * physics.hitSpeedMultiplier),
    shield: false,
    invulnerableUntil: next.tick + physics.invulnerabilityTicks,
    hitIds: [...round.hitIds, hit],
  }
}

export function stepOcean(
  round: OceanRound,
  input: Readonly<OceanInput>,
  obstacles: readonly OceanObstacle[],
  options?: OceanStepOptions,
): OceanRound {
  if (round.health === 0) return round
  return resolveOceanDamage(round, moveOcean(round, input, obstacles, options), obstacles, options?.horizontalMargin)
}

export function keepOceanHitIds(
  hitIds: readonly number[], obstacles: readonly OceanObstacle[], monsterSerial: number,
): readonly number[] {
  if (hitIds.length === 0) return hitIds
  const active = new Set(obstacles.map(({ id }) => id))
  const seen = hitIds.filter((id) => id === -monsterSerial || active.has(id))
  return seen.length === hitIds.length ? hitIds : seen
}
