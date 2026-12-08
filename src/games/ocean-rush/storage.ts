import type { GameStorage, JsonValue } from '../../services/storage'
import { fixedStep, oceanGeneration as generation, oceanPhysics as physics, oceanRewards } from './config'
import { keepOceanHitIds, oceanScore } from './engine'
import type { OceanRound } from './engine'
import { validateOceanLayout } from './generation'
import type { OceanHazard, OceanSegment } from './generation'
import type { OceanMonster } from './monster'
import type { OceanPickup } from './rewards'
import type { OceanWorldState } from './world'

export const oceanStorageKeys = {
  endless: { round: 'endless.round', records: 'endless.records' },
  'time-trial': { round: 'time-trial.round', records: 'time-trial.records' },
  zigzag: { round: 'zigzag.round', records: 'zigzag.records' },
} as const

const { round: roundKey, records: recordsKey } = oceanStorageKeys.endless
const version = { version: 1, mode: 'endless', configVersion: 1 } as const
const maxCheckpointBytes = 64 * 1024
const channelEdge = physics.waterWidth / 2
const maxAdvance = physics.maxSpeed * fixedStep

export interface OceanRecords {
  version: 1
  nextRoundSeq: number
  lastSettledRound: number
  bestScore: number
  furthestDistanceM: number
  completedRuns: number
  totalDistanceM: number
  totalCoins: number
}

export const initialOceanRecords: OceanRecords = {
  version: 1, nextRoundSeq: 1, lastSettledRound: 0, bestScore: 0,
  furthestDistanceM: 0, completedRuns: 0, totalDistanceM: 0, totalCoins: 0,
}

interface OceanFinish {
  ticks: number
  distance: number
  coins: number
  reason: 'health-depleted'
}

export interface OceanCheckpoint {
  roundSeq: number
  round: OceanRound
  world: OceanWorldState
}

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function numberBetween(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

export function integerBetween(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return numberBetween(value, min, max) && Number.isSafeInteger(value)
}

export function validOceanRound(value: unknown): value is OceanRound {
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
    || !record(witness) || !validOceanRound(witness.round) || witness.round.seed !== round.seed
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

export function readOceanRecords(storage: GameStorage): OceanRecords {
  const entry = storage.getSetting(recordsKey, null as JsonValue)
  const saved = record(entry) && entry.version === 1
    && integerBetween(entry.lastSettledRound)
    && integerBetween(entry.nextRoundSeq, entry.lastSettledRound + 1)
    && integerBetween(entry.bestScore) && integerBetween(entry.furthestDistanceM)
    && integerBetween(entry.completedRuns, 0, entry.lastSettledRound)
    && integerBetween(entry.totalDistanceM, entry.furthestDistanceM) && integerBetween(entry.totalCoins)
    ? entry as unknown as OceanRecords
    : initialOceanRecords
  return { ...saved, bestScore: Math.max(saved.bestScore, Math.floor(storage.getHighScore())) }
}

function writeOceanRecords(storage: GameStorage, records: OceanRecords) {
  storage.setSetting(recordsKey, { ...records })
}

export function reserveOceanRound(storage: GameStorage) {
  const records = readOceanRecords(storage)
  writeOceanRecords(storage, { ...records, nextRoundSeq: records.nextRoundSeq + 1 })
  return records.nextRoundSeq
}

function currentCheckpoint(storage: GameStorage) {
  const entry = storage.getSetting(roundKey, null as JsonValue)
  return record(entry) && entry.version === version.version && entry.mode === version.mode
    && entry.configVersion === version.configVersion ? entry : undefined
}

export function clearSavedOceanRound(storage: GameStorage, roundSeq?: number) {
  if (roundSeq === undefined || currentCheckpoint(storage)?.roundSeq === roundSeq) storage.setSetting(roundKey, null)
}

function validFinish(value: unknown): value is OceanFinish {
  return record(value) && value.reason === 'health-depleted' && integerBetween(value.ticks, 1)
    && numberBetween(value.distance, 0, value.ticks * maxAdvance + .001)
    && integerBetween(value.coins, 0, Math.floor(Number.MAX_SAFE_INTEGER / physics.coinsScore))
    && integerBetween(oceanScore({ distance: value.distance, coins: value.coins }))
}

function settleFinish(storage: GameStorage, roundSeq: number, finish: OceanFinish) {
  let records = readOceanRecords(storage)
  if (roundSeq > records.lastSettledRound) {
    const distance = Math.floor(finish.distance)
    records = {
      ...records,
      nextRoundSeq: Math.max(records.nextRoundSeq, roundSeq + 1),
      lastSettledRound: roundSeq,
      bestScore: Math.max(records.bestScore, oceanScore(finish)),
      furthestDistanceM: Math.max(records.furthestDistanceM, distance),
      completedRuns: records.completedRuns + 1,
      totalDistanceM: Math.min(Number.MAX_SAFE_INTEGER, records.totalDistanceM + distance),
      totalCoins: Math.min(Number.MAX_SAFE_INTEGER, records.totalCoins + finish.coins),
    }
    writeOceanRecords(storage, records)
  }
  storage.saveHighScore(records.bestScore)
  clearSavedOceanRound(storage, roundSeq)
  return records
}

export function readOceanCheckpoint(storage: GameStorage): OceanCheckpoint | undefined {
  const entry = currentCheckpoint(storage)
  const roundSeq = entry?.roundSeq
  if (entry?.phase === 'terminal') {
    if (integerBetween(roundSeq, 1, Number.MAX_SAFE_INTEGER - 1) && validFinish(entry.finish)) {
      settleFinish(storage, roundSeq, entry.finish)
      return undefined
    }
    if (roundSeq === undefined && integerBetween(entry.score)) storage.saveHighScore(entry.score)
  }
  if (entry?.phase === 'active' && validOceanRound(entry.round) && validWorld(entry.world, entry.round)) {
    if (roundSeq === undefined) {
      const checkpoint = { roundSeq: reserveOceanRound(storage), round: entry.round, world: entry.world }
      saveOceanCheckpoint(storage, checkpoint)
      return checkpoint
    }
    const records = readOceanRecords(storage)
    if (integerBetween(roundSeq, records.lastSettledRound + 1, records.nextRoundSeq - 1)) {
      return { roundSeq, round: entry.round, world: entry.world }
    }
  }
  if (storage.getSetting(roundKey, null as JsonValue) !== null) clearSavedOceanRound(storage)
  return undefined
}

export function saveOceanCheckpoint(storage: GameStorage, { roundSeq, round, world }: OceanCheckpoint) {
  const records = readOceanRecords(storage)
  const current = currentCheckpoint(storage)
  if (roundSeq <= records.lastSettledRound || roundSeq >= records.nextRoundSeq
    || (integerBetween(current?.roundSeq, 1) && current.roundSeq > roundSeq)
    || (current?.roundSeq === roundSeq && (current.phase === 'terminal'
      || (record(current.round) && integerBetween(current.round.tick, round.tick + 1))))) return
  const hitIds = keepOceanHitIds(round.hitIds, world.course.segments.flatMap(({ obstacles }) => obstacles), world.monster.serial)
  const activeRound = { ...round, hitIds }
  const entry = { ...version, phase: 'active', roundSeq, round: activeRound, world }
  if (new TextEncoder().encode(JSON.stringify(entry)).length > maxCheckpointBytes) return
  storage.setSetting(roundKey, entry as unknown as JsonValue)
}

export function settleOceanRound(storage: GameStorage, roundSeq: number, round: OceanRound): OceanRecords {
  const records = readOceanRecords(storage)
  const current = currentCheckpoint(storage)
  if (round.health !== 0 || roundSeq <= records.lastSettledRound || roundSeq >= records.nextRoundSeq
    || (integerBetween(current?.roundSeq, 1) && current.roundSeq > roundSeq)) return records
  const finish: OceanFinish = { ticks: round.tick, distance: round.distance, coins: round.coins, reason: 'health-depleted' }
  if (!validFinish(finish)) return records
  storage.setSetting(roundKey, { ...version, phase: 'terminal', roundSeq, finish: { ...finish } })
  return settleFinish(storage, roundSeq, finish)
}
