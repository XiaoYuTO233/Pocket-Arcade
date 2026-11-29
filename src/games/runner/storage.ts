import type { GameStorage, JsonValue } from '../../services/storage'
import {
  acceleration, archHeight, fixedStep, gravity, jumpVelocity, maxSpeed,
  minimumObstacleSpacing, minimumRunway, playerX, startSpeed,
  steamActiveDistance, steamWarningDistance, worldWidth,
} from './engine'
import type { Obstacle, ObstacleKind, RunnerPhase, RunnerRound } from './engine'

export interface RunnerSavedRound {
  runId: string
  round: RunnerRound
}

export interface RunnerRecords {
  runs: number
  totalDistance: number
  best: number
}

interface StoredRecords {
  runs: number
  totalDistance: number
  finishedRunIds: string[]
}

const roundKey = 'round'
const recordsKey = 'records'
const maxRoundSeconds = 7 * 24 * 60 * 60
const maxRoundTicks = Math.floor(maxRoundSeconds / fixedStep)
const recentFinishedLimit = 64
const numericTolerance = 1e-7

function objectValue(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function nonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function validRunId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value)
}

function expectedDistance(ticks: number) {
  const accelerationPerTick = acceleration * fixedStep
  const acceleratingTicks = Math.min(ticks, Math.floor((maxSpeed - startSpeed) / accelerationPerTick))
  const acceleratingDistance = acceleratingTicks * startSpeed +
    accelerationPerTick * acceleratingTicks * (acceleratingTicks + 1) / 2
  return (acceleratingDistance + (ticks - acceleratingTicks) * maxSpeed) * fixedStep
}

function readObstacle(value: unknown): Obstacle | null {
  if (!objectValue(value)) return null
  const { id, kind, x, width, height, steamWarning, steamActive } = value
  if (!nonnegativeInteger(id) || id === 0 || typeof kind !== 'string' ||
    !['rock', 'gap', 'arch', 'steam'].includes(kind) || !finiteNumber(x) ||
    !nonnegativeInteger(width) || !finiteNumber(height) ||
    typeof steamWarning !== 'boolean' || typeof steamActive !== 'boolean') return null

  const dimensions: Record<ObstacleKind, [number, number, number]> = {
    rock: [38, 56, 48], gap: [80, 108, 0], arch: [64, 86, archHeight], steam: [38, 50, 72],
  }
  const [smallest, largest, expectedHeight] = dimensions[kind as ObstacleKind]
  if (width < smallest || width > largest || height !== expectedHeight ||
    x < -width - 50 || x > worldWidth + 60) return null

  const ahead = x - playerX
  const active = kind === 'steam' && ahead <= steamActiveDistance
  return {
    id, kind: kind as ObstacleKind, x, width, height,
    steamActive: active,
    steamWarning: kind === 'steam' && !active && ahead <= steamWarningDistance,
  }
}

function readRound(value: unknown): RunnerRound | null {
  if (!objectValue(value)) return null
  const { phase, elapsed, distance, score, speed, player, obstacles, lostReason,
    seed, ticks, accumulator, nextObstacleDistance, nextObstacleId } = value
  if (typeof phase !== 'string' || !['ready', 'playing', 'paused', 'lost'].includes(phase) ||
    !nonnegativeInteger(ticks) || ticks > maxRoundTicks || !finiteNumber(elapsed) ||
    Math.abs(elapsed - ticks * fixedStep) > numericTolerance ||
    !finiteNumber(distance) || distance < 0 || !nonnegativeInteger(score) ||
    score !== Math.floor(distance / 10) || !finiteNumber(speed) ||
    Math.abs(speed - Math.min(maxSpeed, startSpeed + acceleration * elapsed)) > numericTolerance ||
    !nonnegativeInteger(seed) || seed > 0xffffffff || !finiteNumber(accumulator) ||
    accumulator < 0 || accumulator >= fixedStep + numericTolerance ||
    !finiteNumber(nextObstacleDistance) || nextObstacleDistance < 0 ||
    !nonnegativeInteger(nextObstacleId) || nextObstacleId < 1 || nextObstacleId > ticks + 1 ||
    !objectValue(player) || !Array.isArray(obstacles) || obstacles.length > 4) return null

  const expected = expectedDistance(ticks)
  if (Math.abs(distance - expected) > Math.max(.0001, expected * 1e-8)) return null
  const { height, velocity, ducking, duckHeld } = player
  const maximumHeight = jumpVelocity * jumpVelocity / (2 * gravity)
  if (!finiteNumber(height) || height < 0 || height > maximumHeight + numericTolerance ||
    !finiteNumber(velocity) || velocity < -jumpVelocity - gravity * fixedStep || velocity > jumpVelocity ||
    typeof ducking !== 'boolean' || typeof duckHeld !== 'boolean' ||
    (ducking && (height !== 0 || velocity !== 0)) ||
    (height === 0 && velocity !== 0 && velocity !== jumpVelocity) ||
    (height > 0 && Math.abs(velocity * velocity + 2 * gravity * height - jumpVelocity * jumpVelocity) > .1)) return null
  if (phase === 'lost' ? typeof lostReason !== 'string' || lostReason.length === 0 || lostReason.length > 200 : lostReason !== null) return null

  const parsedObstacles: Obstacle[] = []
  for (const obstacle of obstacles) {
    const parsed = readObstacle(obstacle)
    if (!parsed) return null
    const previous = parsedObstacles.at(-1)
    if (parsed.id >= nextObstacleId || (previous && (parsed.id <= previous.id ||
      parsed.x - previous.x - previous.width < minimumRunway - maxSpeed * fixedStep - numericTolerance))) return null
    if ((parsed.kind === 'gap' && distance < 1000) || (parsed.kind === 'arch' && distance < 2500) ||
      (parsed.kind === 'steam' && distance < 4000)) return null
    parsedObstacles.push(parsed)
  }

  const last = parsedObstacles.at(-1)
  if (ticks === 0) {
    if (parsedObstacles.length !== 0 || nextObstacleId !== 1 || nextObstacleDistance !== 0 || phase === 'lost') return null
  } else {
    if (!last || last.id !== nextObstacleId - 1) return null
    const spawnDistance = distance + last.x - (worldWidth + 60)
    const spacingRandomness = nextObstacleDistance - spawnDistance - minimumObstacleSpacing(last.width)
    if (spacingRandomness < -maxSpeed * fixedStep - numericTolerance ||
      spacingRandomness > 150 + maxSpeed * fixedStep + numericTolerance ||
      nextObstacleDistance < distance - maxSpeed * fixedStep - numericTolerance) return null
  }

  if (phase === 'ready' && (ticks !== 0 || accumulator !== 0 || height !== 0 || velocity !== 0 || ducking || duckHeld)) return null
  return {
    phase: phase === 'playing' ? 'paused' : phase as RunnerPhase,
    elapsed, distance, score, speed,
    player: { height, velocity, ducking, duckHeld: false },
    obstacles: parsedObstacles,
    lostReason: lostReason as string | null,
    seed, ticks, accumulator, nextObstacleDistance, nextObstacleId,
  }
}

export function readRunnerRound(storage: GameStorage): RunnerSavedRound | null {
  const saved = storage.getSetting<JsonValue>(roundKey, null)
  if (!objectValue(saved) || saved.version !== 1 || !validRunId(saved.runId)) return null
  const round = readRound(saved.round)
  return round ? { runId: saved.runId, round } : null
}

export function saveRunnerRound(storage: GameStorage, round: RunnerRound, runId: string) {
  storage.setSetting(roundKey, {
    version: 1, runId,
    round: { ...round, player: { ...round.player }, obstacles: round.obstacles.map((obstacle) => ({ ...obstacle })) },
  })
}

export function clearSavedRunner(storage: GameStorage) {
  storage.setSetting(roundKey, null)
}

function readStoredRecords(storage: GameStorage): StoredRecords {
  const saved = storage.getSetting<JsonValue>(recordsKey, null)
  if (!objectValue(saved) || saved.version !== 1 || !nonnegativeInteger(saved.runs) ||
    !nonnegativeInteger(saved.totalDistance) || !Array.isArray(saved.finishedRunIds) ||
    saved.finishedRunIds.length > recentFinishedLimit || saved.finishedRunIds.length > saved.runs ||
    !saved.finishedRunIds.every(validRunId) || new Set(saved.finishedRunIds).size !== saved.finishedRunIds.length) {
    return { runs: 0, totalDistance: 0, finishedRunIds: [] }
  }
  return { runs: saved.runs, totalDistance: saved.totalDistance, finishedRunIds: [...saved.finishedRunIds] }
}

export function readRunnerRecords(storage: GameStorage): RunnerRecords {
  const { runs, totalDistance } = readStoredRecords(storage)
  const best = storage.getHighScore()
  return { runs, totalDistance, best: nonnegativeInteger(best) ? best : 0 }
}

export function recordRunnerFinish(storage: GameStorage, round: RunnerRound, runId: string): RunnerRecords {
  if (round.phase !== 'lost' || !validRunId(runId) || !nonnegativeInteger(round.score) ||
    !finiteNumber(round.distance) || round.score !== Math.floor(round.distance / 10)) return readRunnerRecords(storage)
  const previous = readStoredRecords(storage)
  storage.saveHighScore(round.score)
  if (previous.finishedRunIds.includes(runId)) return readRunnerRecords(storage)
  const totalDistance = Math.min(Number.MAX_SAFE_INTEGER, previous.totalDistance + round.score)
  storage.setSetting(recordsKey, {
    version: 1,
    runs: Math.min(Number.MAX_SAFE_INTEGER, previous.runs + 1),
    totalDistance,
    finishedRunIds: [...previous.finishedRunIds, runId].slice(-recentFinishedLimit),
  })
  return readRunnerRecords(storage)
}
