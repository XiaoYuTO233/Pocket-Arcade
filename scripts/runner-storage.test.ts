import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GameStorage, JsonValue } from '../src/services/storage'
import {
  advanceRunner, fixedStep, jumpRunner, newRunnerRound, pauseRunner, playerWidth,
  playerX, resumeRunner, setRunnerDuck, startRunner,
} from '../src/games/runner/engine'
import type { RunnerRound } from '../src/games/runner/engine'
import {
  clearSavedRunner, readRunnerRecords, readRunnerRound, recordRunnerFinish, saveRunnerRound,
} from '../src/games/runner/storage'

function memoryStorage() {
  const values = new Map<string, JsonValue>()
  let best = 0
  return {
    getSetting<T extends JsonValue>(key: string, fallback: T): T {
      return (values.has(key) ? structuredClone(values.get(key)) : fallback) as T
    },
    setSetting(key: string, value: JsonValue) { values.set(key, structuredClone(value)) },
    getHighScore: () => best,
    saveHighScore: (value: number) => best = Math.max(best, value),
    getCompletedLevels: () => [],
    completeLevel: () => [],
  } satisfies GameStorage
}

function advanceFor(round: RunnerRound, seconds: number) {
  let next = round
  for (let frame = 0; frame < Math.round(seconds * 60); frame++) next = advanceRunner(next, 1 / 60)
  return next
}

function courseMoment(predicate: (round: RunnerRound) => boolean) {
  let round = startRunner(newRunnerRound(725))
  const jumped = new Set<number>()
  for (let frame = 0; frame < 120 * 60; frame++) {
    const nearest = round.obstacles.find((obstacle) => obstacle.x + obstacle.width > playerX - 20)
    round = setRunnerDuck(round, nearest?.kind === 'arch' && nearest.x < playerX + round.speed * .3 + 60)
    if (nearest && nearest.kind !== 'arch' && !jumped.has(nearest.id) && round.player.height === 0 &&
      nearest.x - playerX <= round.speed * .18 + playerWidth) {
      jumped.add(nearest.id)
      round = jumpRunner(round)
    }
    round = advanceRunner(round, 1 / 60)
    assert.equal(round.phase, 'playing')
    if (predicate(round)) return round
  }
  throw new Error('Requested course moment was not generated')
}

test('versioned snapshots preserve physics, random state and pending spawn while restoring paused', () => {
  const storage = memoryStorage()
  const original = advanceRunner(jumpRunner(startRunner(newRunnerRound(42))), .202)
  saveRunnerRound(storage, original, 'a2a9a4c5-60d4-4d98-8c0e-2e8ddc8082f2')
  const restored = readRunnerRound(storage)!
  assert.equal(restored.runId, 'a2a9a4c5-60d4-4d98-8c0e-2e8ddc8082f2')
  assert.equal(restored.round.phase, 'paused')
  assert.equal(restored.round.accumulator, original.accumulator)
  assert.equal(restored.round.seed, original.seed)
  assert.equal(restored.round.nextObstacleDistance, original.nextObstacleDistance)
  assert.equal(restored.round.player.height, original.player.height)
  assert.equal(restored.round.player.velocity, original.player.velocity)
  assert.equal(restored.round.player.duckHeld, false)
  const expected = advanceFor(resumeRunner(pauseRunner(original)), 1)
  const actual = advanceFor(resumeRunner(restored.round), 1)
  assert.deepEqual(actual, expected)
  assert.equal(original.phase, 'playing')
  saveRunnerRound(storage, newRunnerRound(99), 'm1r0x4dm-a3bcq8tdxw')
  assert.equal(readRunnerRound(storage)?.round.phase, 'ready')
})

test('restored grounded crouch safely survives releasing input and resuming under a stone arch', () => {
  const storage = memoryStorage()
  const underArch = courseMoment((round) => round.player.ducking && round.obstacles.some((obstacle) =>
    obstacle.kind === 'arch' && obstacle.x < playerX && obstacle.x + obstacle.width > playerX + playerWidth))
  assert.equal(underArch.player.duckHeld, true)
  saveRunnerRound(storage, underArch, 'under-arch')
  const restored = readRunnerRound(storage)!.round
  assert.equal(restored.player.duckHeld, false)
  assert.equal(restored.player.ducking, true)
  const safe = advanceFor(resumeRunner(restored), .6)
  assert.equal(safe.phase, 'playing')
  assert.equal(safe.player.ducking, false)
  assert.deepEqual(safe, advanceFor(resumeRunner(pauseRunner(underArch)), .6))
})

test('steam warning and active flags are derived from geometry instead of trusting saved flags', () => {
  const storage = memoryStorage()
  const activeSteam = courseMoment((round) => round.obstacles.some((obstacle) => obstacle.kind === 'steam' && obstacle.steamActive && obstacle.x > playerX + 200))
  const tampered = structuredClone(activeSteam)
  for (const obstacle of tampered.obstacles) {
    obstacle.steamWarning = false
    obstacle.steamActive = false
  }
  saveRunnerRound(storage, tampered, 'steam-active')
  assert.deepEqual(readRunnerRound(storage)!.round.obstacles, activeSteam.obstacles)
  const nonSteam = advanceFor(startRunner(newRunnerRound(1)), .2)
  nonSteam.obstacles[0].steamWarning = true
  nonSteam.obstacles[0].steamActive = true
  saveRunnerRound(storage, nonSteam, 'rock-flags')
  assert.equal(readRunnerRound(storage)!.round.obstacles[0].steamActive, false)
  assert.equal(readRunnerRound(storage)!.round.obstacles[0].steamWarning, false)
})

test('late maximum-speed snapshots and terminal collisions remain valid after long simulation', () => {
  const storage = memoryStorage()
  const late = courseMoment((round) => round.elapsed > 90 && round.player.height > 20)
  saveRunnerRound(storage, late, 'late-run')
  const restored = readRunnerRound(storage)!
  assert.ok(restored)
  assert.deepEqual(advanceFor(resumeRunner(restored.round), .2), advanceFor(resumeRunner(pauseRunner(late)), .2))
  const lost = advanceFor(resumeRunner(restored.round), 10)
  assert.equal(lost.phase, 'lost')
  saveRunnerRound(storage, lost, 'late-run')
  assert.equal(readRunnerRound(storage)?.round.phase, 'lost')
})

test('malformed envelopes, physics values and inconsistent phases fall back to no saved round', () => {
  const storage = memoryStorage()
  const round = advanceFor(jumpRunner(startRunner(newRunnerRound(123))), .2)
  const envelope = { version: 1, runId: 'snapshot', round }
  for (const malformed of [null, [], 1, 'save', {}, { ...envelope, version: 2 },
    { ...envelope, runId: '' }, { ...envelope, runId: 'x'.repeat(129) }, { ...envelope, runId: 'a\nb' },
    { ...envelope, round: null }]) {
    storage.setSetting('round', malformed as unknown as JsonValue)
    assert.equal(readRunnerRound(storage), null)
  }
  const invalidRounds: unknown[] = [
    { ...round, phase: ['playing'] }, { ...round, phase: 'ready' }, { ...round, phase: 'lost' },
    { ...round, lostReason: 'unexpected' }, { ...round, ticks: -1 }, { ...round, ticks: .5 },
    { ...round, elapsed: round.elapsed + 1 }, { ...round, ticks: 100_000_000 },
    { ...round, distance: round.distance + 20 }, { ...round, score: round.score + 1 },
    { ...round, score: Infinity }, { ...round, speed: 600 }, { ...round, speed: NaN },
    { ...round, seed: -1 }, { ...round, seed: 2 ** 32 },
    { ...round, accumulator: fixedStep * 2 }, { ...round, accumulator: -.1 },
    { ...round, nextObstacleDistance: round.distance + 3000 }, { ...round, nextObstacleDistance: -1 },
    { ...round, nextObstacleId: 1 }, { ...round, nextObstacleId: 0 },
    { ...round, player: null }, { ...round, player: { ...round.player, height: -1 } },
    { ...round, player: { ...round.player, height: 500 } },
    { ...round, player: { ...round.player, velocity: 2000 } },
    { ...round, player: { ...round.player, velocity: 0 } },
    { ...round, player: { ...round.player, ducking: true } },
    { ...round, player: { ...round.player, duckHeld: 'true' } },
    { ...round, obstacles: null }, { ...round, obstacles: Array(5).fill(round.obstacles[0]) },
    { ...round, obstacles: [] }, { ...round, obstacles: [round.obstacles[0], round.obstacles[0]] },
  ]
  for (const invalid of invalidRounds) {
    storage.setSetting('round', { ...envelope, round: invalid } as unknown as JsonValue)
    assert.equal(readRunnerRound(storage), null, JSON.stringify(invalid))
  }
  for (const patch of [{ id: 0 }, { id: 99 }, { kind: 'lava' }, { x: 900 }, { x: -200 },
    { width: 30 }, { width: 80 }, { height: 49 }, { steamActive: 1 }]) {
    storage.setSetting('round', { ...envelope, round: { ...round, obstacles: [{ ...round.obstacles[0], ...patch }] } } as unknown as JsonValue)
    assert.equal(readRunnerRound(storage), null, JSON.stringify(patch))
  }
})

test('finished run IDs make restoring a lost game idempotent and repair interrupted finish recording', () => {
  const storage = memoryStorage()
  const lost = advanceFor(startRunner(newRunnerRound(42)), 5)
  assert.equal(lost.phase, 'lost')
  saveRunnerRound(storage, lost, 'run-first')
  assert.equal(readRunnerRound(storage)?.round.phase, 'lost')
  assert.deepEqual(readRunnerRecords(storage), { runs: 0, totalDistance: 0, best: 0 })
  const first = recordRunnerFinish(storage, lost, 'run-first')
  assert.deepEqual(first, { runs: 1, totalDistance: lost.score, best: lost.score })
  assert.deepEqual(recordRunnerFinish(storage, readRunnerRound(storage)!.round, 'run-first'), first)
  assert.deepEqual(recordRunnerFinish(storage, startRunner(newRunnerRound(7)), 'unfinished'), first)
  assert.deepEqual(recordRunnerFinish(storage, lost, 'run-second'), { runs: 2, totalDistance: lost.score * 2, best: lost.score })

  const interrupted = memoryStorage()
  interrupted.setSetting('records', { version: 1, runs: 1, totalDistance: lost.score, finishedRunIds: ['interrupted'] })
  assert.deepEqual(recordRunnerFinish(interrupted, lost, 'interrupted'), { runs: 1, totalDistance: lost.score, best: lost.score })
})

test('clearing only the round retains live high score, completed-run totals and unrelated settings', () => {
  const storage = memoryStorage()
  const live = advanceFor(startRunner(newRunnerRound(42)), 1)
  storage.saveHighScore(500)
  storage.setSetting('option', 'keep')
  saveRunnerRound(storage, live, 'live')
  const lost = advanceFor(live, 5)
  recordRunnerFinish(storage, lost, 'finished')
  const records = readRunnerRecords(storage)
  clearSavedRunner(storage)
  assert.equal(readRunnerRound(storage), null)
  assert.equal(storage.getSetting('option', ''), 'keep')
  assert.deepEqual(readRunnerRecords(storage), records)
  assert.equal(records.best, 500)
  storage.setSetting('records', { version: 9, runs: -1, totalDistance: 'bad', finishedRunIds: [] })
  assert.deepEqual(readRunnerRecords(storage), { runs: 0, totalDistance: 0, best: 500 })
})

test('the finished-ID ledger is bounded and repeat restores of the current run stay idempotent', () => {
  const storage = memoryStorage()
  const lost = advanceFor(startRunner(newRunnerRound(725)), 5)
  for (let run = 0; run < 100; run++) recordRunnerFinish(storage, lost, `run-${run}`)
  const records = readRunnerRecords(storage)
  assert.equal(records.runs, 100)
  assert.equal(records.totalDistance, lost.score * 100)
  assert.equal((storage.getSetting<JsonValue>('records', null) as { finishedRunIds: string[] }).finishedRunIds.length, 64)
  assert.deepEqual(recordRunnerFinish(storage, lost, 'run-99'), records)
})
