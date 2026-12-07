import type { GameStorage, JsonValue } from '../../services/storage'
import { fixedStep, oceanGeneration as generation, oceanPhysics as physics, oceanRewards } from './config'
import { oceanScore } from './engine'
import type { OceanRound } from './engine'
import { validateOceanLayout } from './generation'
import type { OceanHazard, OceanSegment } from './generation'
import type { OceanMonster } from './monster'
import type { OceanPickup } from './rewards'
import type { OceanWorldState } from './world'

const roundKey = 'endless.round'
const version = { version: 1, mode: 'endless', configVersion: 1 } as const
const maxCheckpointBytes = 64 * 1024
const channelEdge = physics.waterWidth / 2
const maxAdvance = physics.maxSpeed * fixedStep

export interface OceanCheckpoint {
  round: OceanRound
  world: OceanWorldState
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function numberBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function integerBetween(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return numberBetween(value, min, max) && Number.isSafeInteger(value)
}

function validRound(value: unknown): value is OceanRound {
  if (!record(value) || !integerBetween(value.seed, 0, 0xffffffff) || !integerBetween(value.tick)
    || !numberBetween(value.distance, 0, value.tick * maxAdvance + 0.001)
    || !numberBetween(value.x, -channelEdge, channelEdge)
    || !numberBetween(value.speed, physics.minSpeed, physics.maxSpeed)
    || !numberBetween(value.lateralSpeed, -physics.lateralSpeed, physics.lateralSpeed)
    || !numberBetween(value.height, 0, 1) || !numberBetween(value.verticalSpeed, -6, physics.jumpSpeed)
    || !integerBetween(value.health, 1, physics.maxHealth) || !integerBetween(value.coins)
    || typeof value.shield !== 'boolean' || !Array.isArray(value.hitIds) || value.hitIds.length > 256
    || !value.hitIds.every((id) => integerBetween(id, Number.MIN_SAFE_INTEGER) && id !== 0)) return false
  const timers: [unknown, number][] = [
    [value.jumpReadyAt, physics.landingRecoveryTicks],
    [value.activeBoostUntil, physics.activeBoostTicks],
    [value.boostReadyAt, physics.activeBoostCooldownTicks],
    [value.pickupBoostUntil, oceanRewards.boostTicks],
    [value.magnetUntil, oceanRewards.magnetTicks],
    [value.invulnerableUntil, physics.invulnerabilityTicks],
  ]
  const tick = value.tick
  return timers.every(([timer, duration]) => integerBetween(timer, 0, tick + duration))
}

function validHazard(value: unknown): value is OceanHazard {
  if (!record(value) || !integerBetween(value.id, 1) || !numberBetween(value.x, -channelEdge, channelEdge)
    || !numberBetween(value.distance, 0, Number.MAX_SAFE_INTEGER) || !numberBetween(value.warningAt, -72, Number.MAX_SAFE_INTEGER)
    || !numberBetween(value.width, .01, 5) || !numberBetween(value.length, .01, 12)) return false
  switch (value.kind) {
    case 'reef': case 'buoy': case 'rocks': return true
    case 'driftwood': return numberBetween(value.phase, 0, 2 * Math.PI)
    case 'current': return value.direction === -1 || value.direction === 1
    default: return false
  }
}

function validSegment(value: unknown, ordinal: number): value is OceanSegment {
  return record(value) && integerBetween(value.index, 0, ordinal - 1)
    && integerBetween(value.phase, 0, generation.phases.length - 1)
    && numberBetween(value.start, 0, Number.MAX_SAFE_INTEGER)
    && numberBetween(value.end, value.start + 1, value.start + generation.openingLength)
    && numberBetween(value.fromX, -channelEdge, channelEdge) && numberBetween(value.targetX, -channelEdge, channelEdge)
    && typeof value.fallback === 'boolean' && Array.isArray(value.obstacles)
    && value.obstacles.length < 90 && value.obstacles.every(validHazard)
}

function validPickup(value: unknown, maxDistance: number): value is OceanPickup {
  return record(value) && integerBetween(value.id) && typeof value.kind === 'string'
    && Object.hasOwn(oceanRewards.weights, value.kind) && numberBetween(value.x, -channelEdge, channelEdge)
    && numberBetween(value.distance, 0, maxDistance)
}

function validMonster(value: unknown, tick: number): value is OceanMonster {
  return record(value) && typeof value.phase === 'string'
    && ['waiting', 'arrival', 'chase', 'warning', 'lunge', 'leave'].includes(value.phase)
    && integerBetween(value.serial) && (value.phase === 'waiting' || value.serial > 0)
    && numberBetween(value.x, -channelEdge, channelEdge) && numberBetween(value.gap, 0, 1000)
    && integerBetween(value.since, 0, tick) && integerBetween(value.until, value.since, tick + 3600)
    && integerBetween(value.retryAt, 0, tick + 24)
}

function validWorld(value: unknown, round: OceanRound): value is OceanWorldState {
  if (!record(value) || !record(value.course) || !record(value.rewards) || !validMonster(value.monster, round.tick)) return false
  const { course, rewards, pickups } = value
  const { rng, ordinal, segments, witness, prunedAt } = course
  if (!integerBetween(rng, 0, 0xffffffff) || !integerBetween(ordinal, 1) || !numberBetween(prunedAt, 0, round.distance)
    || !Array.isArray(segments) || segments.length === 0 || segments.length > 12
    || !segments.every((segment) => validSegment(segment, ordinal))
    || !record(witness) || !validRound(witness.round) || witness.round.seed !== round.seed
    || !integerBetween(witness.reactAt, 0, witness.round.tick) || witness.steer !== 0
    || !integerBetween(rewards.rng, 0, 0xffffffff)) return false
  const tail = segments.at(-1) as OceanSegment
  if (tail.index !== ordinal - 1 || !numberBetween(witness.round.distance, tail.end, tail.end + maxAdvance + 0.001)
    || !numberBetween(round.distance, 0, tail.end - generation.lookahead + maxAdvance + .001)
    || !segments.every((segment, index) =>
      (!index || segment.index === segments[index - 1].index + 1) && validateOceanLayout(segment, segments[index - 1]))) return false
  if (rewards.lastSupport !== null && !numberBetween(rewards.lastSupport, 0, tail.end)) return false
  return Array.isArray(pickups) && pickups.length <= 60 && pickups.every((pickup) => validPickup(pickup, tail.end))
    && new Set(pickups.map((pickup) => pickup.id)).size === pickups.length
}

export function clearSavedOceanRound(storage: GameStorage) {
  storage.setSetting(roundKey, null)
}

export function readOceanCheckpoint(storage: GameStorage): OceanCheckpoint | undefined {
  const entry = storage.getSetting(roundKey, null as JsonValue)
  if (!record(entry) || entry.version !== version.version || entry.mode !== version.mode || entry.configVersion !== version.configVersion) {
    if (entry !== null) clearSavedOceanRound(storage)
    return undefined
  }
  if (entry.phase === 'terminal' && integerBetween(entry.score)) storage.saveHighScore(entry.score)
  if (entry.phase === 'active' && validRound(entry.round) && validWorld(entry.world, entry.round)) {
    return { round: entry.round, world: entry.world }
  }
  clearSavedOceanRound(storage)
  return undefined
}

export function saveOceanCheckpoint(storage: GameStorage, { round, world }: OceanCheckpoint) {
  const activeIds = new Set(world.course.segments.flatMap(({ obstacles }) => obstacles.map(({ id }) => id)))
  if (world.monster.serial > 0) activeIds.add(-world.monster.serial)
  const activeRound = { ...round, hitIds: round.hitIds.filter((id) => activeIds.has(id)) }
  const entry = { ...version, phase: 'active', round: activeRound, world }
  if (new TextEncoder().encode(JSON.stringify(entry)).length > maxCheckpointBytes) return
  storage.setSetting(roundKey, entry as unknown as JsonValue)
}

export function settleOceanRound(storage: GameStorage, round: OceanRound) {
  const score = oceanScore(round)
  storage.setSetting(roundKey, { ...version, phase: 'terminal', score })
  const best = storage.saveHighScore(score)
  clearSavedOceanRound(storage)
  return best
}
