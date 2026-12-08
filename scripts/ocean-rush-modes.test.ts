import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GameStorage, JsonValue } from '../src/services/storage'
import { clearActiveOceanRound, createOceanChallenge, readOceanMode, saveOceanMode } from '../src/games/ocean-rush/challenge'
import { idleOceanInput, newOceanRound } from '../src/games/ocean-rush/engine'
import type { OceanRound } from '../src/games/ocean-rush/engine'
import { advanceOceanGates, betterOceanChallenge, initialOceanGates, oceanChallengeCourses } from '../src/games/ocean-rush/modes'
import type { OceanChallengeId, OceanChallengeResult } from '../src/games/ocean-rush/modes'

function memoryStorage(): GameStorage {
  const values = new Map<string, JsonValue>()
  return {
    getSetting: (key, fallback) => values.has(key) ? structuredClone(values.get(key)) as typeof fallback : fallback,
    setSetting: (key, value) => { values.set(key, structuredClone(value)) },
    getHighScore: () => 987,
    saveHighScore: () => assert.fail('A challenge must not change the lobby high score'),
    getCompletedLevels: () => [],
    completeLevel: () => [],
  }
}

function challenge(id: OceanChallengeId, storage = memoryStorage()) {
  return createOceanChallenge(storage, id, () => {}, () => {})
}

function steerTo(round: OceanRound, x: number, boost = false) {
  const command = ((x - round.x) * 3 - round.lateralSpeed) / 9
  return { ...idleOceanInput, steer: Math.max(-1, Math.min(1, command)), boost }
}

function finishTrial(id: 'harbor' | 'breakwater', boost: boolean) {
  const storage = memoryStorage()
  const game = challenge(id, storage)
  const seq = game.reserve()
  let round = game.initial
  for (let i = 0; i < 16000 && !game.isFinished(round); i++) {
    round = game.world.step(round, steerTo(round, -14, boost && round.tick >= round.boostReadyAt))
  }
  assert.equal(game.isFinished(round), true)
  assert.equal(round.health, 3)
  assert.ok(round.distance >= oceanChallengeCourses[id].length)
  assert.equal(game.world.monster.phase, 'waiting')
  game.finish(seq, round)
  assert.equal(challenge(id, storage).view(round).challenge.completed, true)
  assert.equal(challenge(id, storage).view(round).challenge.best?.ticks, round.tick)
  assert.equal(storage.getSetting(`time-trial.round.${id}`, null), null)
  assert.equal(storage.getHighScore(), 987)
  return round
}

test('both fixed tracks finish repeatably, and boosting improves time', () => {
  for (const id of ['harbor', 'breakwater'] as const) {
    const fast = finishTrial(id, true)
    assert.deepEqual(finishTrial(id, true), fast)
    assert.ok(finishTrial(id, false).tick > fast.tick)
  }
  assert.notDeepEqual(oceanChallengeCourses.harbor.obstacles, oceanChallengeCourses.breakwater.obstacles)
})

test('a gate interpolates the surfboard crossing and handles its clear opening', () => {
  const gates = oceanChallengeCourses.zigzag.gates
  const base = newOceanRound(0)
  const gate = gates[0]
  const from = { ...base, x: gate.x - 3.4, distance: gate.distance - 0.1 }
  const to = { ...base, x: gate.x - 2.6, distance: gate.distance + 0.1, tick: 1 }
  assert.equal(advanceOceanGates(gates, initialOceanGates, from, to).passed, 1)
  assert.equal(advanceOceanGates(gates, initialOceanGates, from, { ...to, x: gate.x - 3 }).passed, 0)
  assert.equal(advanceOceanGates(gates, initialOceanGates, from, { ...to, distance: gate.distance - 0.01 }), initialOceanGates)
})

test('zigzag can clear every gate and a missed gate resets only the active streak', () => {
  for (const missThird of [false, true]) {
    const storage = memoryStorage()
    const game = challenge('zigzag', storage)
    const seq = game.reserve()
    let round = game.initial
    const track = oceanChallengeCourses.zigzag
    for (let i = 0; i < 16000 && !game.isFinished(round); i++) {
      const index = game.world.activeGate
      const target = missThird && index === 2 ? 0 : track.gates[index]?.x ?? 0
      round = game.world.step(round, steerTo(round, target))
    }
    const { gates, completed } = game.view(round).challenge
    assert.equal(completed, true)
    assert.equal(gates.next, 16)
    assert.equal(gates.passed, missThird ? 15 : 16)
    assert.equal(gates.longest, missThird ? 13 : 16)
    game.finish(seq, round)
    assert.equal(challenge('zigzag', storage).view(round).challenge.best?.longest, gates.longest)
  }
})

test('time trial records reject DNF and compare ticks then coins, while zigzag ranks streaks', () => {
  const best: OceanChallengeResult = { completed: true, ticks: 1000, coins: 5, passed: 0, longest: 0 }
  assert.equal(betterOceanChallenge('harbor', { ...best, ticks: 999, completed: false }, best), false)
  assert.equal(betterOceanChallenge('harbor', { ...best, ticks: 999, coins: 0 }, best), true)
  assert.equal(betterOceanChallenge('harbor', { ...best, coins: 6 }, best), true)
  assert.equal(betterOceanChallenge('harbor', { ...best, ticks: 1001, coins: 20 }, best), false)
  const zig = { ...best, coins: 0, passed: 12, longest: 5 }
  assert.equal(betterOceanChallenge('zigzag', { ...zig, passed: 10, longest: 6 }, zig), true)
  assert.equal(betterOceanChallenge('zigzag', { ...zig, passed: 13, longest: 5 }, zig), true)
})

test('challenge checkpoints restore the fixed course, pickups and next gate', () => {
  for (const id of ['harbor', 'zigzag'] as const) {
    const storage = memoryStorage()
    const game = challenge(id, storage)
    const seq = game.reserve()
    let round = game.initial
    for (let i = 0; i < 850; i++) round = game.world.step(round, steerTo(round, id === 'zigzag' ? -4 : 0))
    game.save(seq, round)
    const restored = challenge(id, storage)
    assert.equal(restored.saved?.roundSeq, seq)
    assert.deepEqual(restored.saved?.round, round)
    assert.deepEqual(restored.world.pickups, game.world.pickups)
    assert.deepEqual(restored.view(round).challenge.gates, game.view(round).challenge.gates)
    for (let i = 0; i < 400; i++) {
      const input = steerTo(round, 4)
      const next = restored.world.step(round, input)
      round = game.world.step(round, input)
      assert.deepEqual(next, round)
    }
  }
})

test('mode selection, session checkpoints and top reset stay isolated per course', () => {
  const storage = memoryStorage()
  assert.equal(readOceanMode(storage), 'endless')
  storage.setSetting('endless.round', { legacy: true })
  for (const id of ['harbor', 'breakwater', 'zigzag'] as const) {
    const game = challenge(id, storage)
    game.save(game.reserve(), game.initial)
  }
  saveOceanMode(storage, 'harbor')
  assert.equal(readOceanMode(storage), 'harbor')
  clearActiveOceanRound(storage)
  assert.equal(challenge('harbor', storage).saved, undefined)
  assert.ok(challenge('breakwater', storage).saved)
  assert.ok(challenge('zigzag', storage).saved)
  assert.deepEqual(storage.getSetting('endless.round', null as JsonValue), { legacy: true })
  assert.equal(storage.getSetting('time-trial.records.breakwater', null as JsonValue) !== null, true)
  assert.equal(storage.getSetting('endless.records', null), null)
})

test('terminal recovery merges once and older sessions cannot replace a newer checkpoint', () => {
  const storage = memoryStorage()
  const original = challenge('harbor', storage)
  const staleSeq = original.reserve()
  const newer = challenge('harbor', storage)
  const seq = newer.reserve()
  newer.save(seq, newer.initial)
  original.save(staleSeq, original.initial)
  assert.equal(challenge('harbor', storage).saved?.roundSeq, seq)
  const entry = { version: 1, course: 'harbor', phase: 'terminal', roundSeq: seq,
    result: { completed: true, ticks: 3600, coins: 1, passed: 0, longest: 0 } }
  for (let i = 0; i < 2; i++) {
    storage.setSetting('time-trial.round.harbor', entry)
    const current = challenge('harbor', storage)
    assert.deepEqual(current.view(current.initial).challenge.best, entry.result)
    assert.equal(storage.getSetting('time-trial.round.harbor', null), null)
  }
  assert.equal(challenge('breakwater', storage).view(newer.initial).challenge.best, null)
})

test('invalid mode selections and wrong-course checkpoints fall back safely', () => {
  const storage = memoryStorage()
  storage.setSetting('mode', 'constructor')
  assert.equal(readOceanMode(storage), 'endless')
  const game = challenge('harbor', storage)
  const seq = game.reserve()
  game.save(seq, { ...game.initial, seed: oceanChallengeCourses.breakwater.seed })
  assert.equal(challenge('harbor', storage).saved, undefined)
  assert.equal(storage.getSetting('time-trial.round.harbor', null), null)
})
