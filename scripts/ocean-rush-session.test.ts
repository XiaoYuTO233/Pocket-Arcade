import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GameStorage, JsonValue } from '../src/services/storage'
import { idleOceanInput, newOceanRound, oceanScore } from '../src/games/ocean-rush/engine'
import { createOceanSession } from '../src/games/ocean-rush/session'
import { clearSavedOceanRound, oceanStorageKeys, readOceanCheckpoint, readOceanRecords, reserveOceanRound, saveOceanCheckpoint, settleOceanRound } from '../src/games/ocean-rush/storage'
import { createOceanWorld } from '../src/games/ocean-rush/world'

function memoryStorage() {
  const values = new Map<string, JsonValue>()
  let best = 0
  let writes = 0
  const storage: GameStorage = {
    getHighScore: () => best,
    saveHighScore: (score) => best = Math.max(score, best),
    getCompletedLevels: () => [],
    completeLevel: () => [],
    getSetting: (key, fallback) => values.has(key) ? structuredClone(values.get(key)) as typeof fallback : fallback,
    setSetting(key, value) { values.set(key, structuredClone(value)); writes++ },
  }
  return { storage, get writes() { return writes } }
}

function mockSession(storage = memoryStorage().storage, seed = 2) {
  const pending = new Map<number, FrameRequestCallback>()
  let last = 0
  let now = 0
  let canPlay = true
  let nextSeed = seed
  let clearCount = 0
  let steer = 0
  const session = createOceanSession({
    storage,
    playSound: () => {},
    requestFrame: (callback) => { pending.set(++last, callback); return last },
    cancelFrame: (id) => { pending.delete(id) },
    canPlay: () => canPlay,
    takeInput: () => ({ ...idleOceanInput, steer }),
    clearInput: () => {
      steer = 0
      clearCount++
    },
    onView: () => {},
    onDraw: () => {},
    newSeed: () => nextSeed++,
  })

  function frame(delta = 1000 / 60) {
    now += delta
    const callbacks = [...pending.values()]
    pending.clear()
    for (const callback of callbacks) callback(now)
  }

  return {
    session, frame, pending,
    setCanPlay: (next: boolean) => { canPlay = next },
    setSteer: (next: number) => { steer = next },
    get clearCount() { return clearCount },
  }
}

function runFrames(game: ReturnType<typeof mockSession>, count: number) {
  for (let i = 0; i < count; i++) game.frame()
}

test('a fresh start and every continue use a three-second countdown with frozen physics', () => {
  const game = mockSession()
  game.setCanPlay(false)
  game.session.startOrResume()
  assert.equal(game.session.view.phase, 'ready')
  game.setCanPlay(true)
  game.session.startOrResume()
  assert.equal(game.session.view.countdown, 3)
  runFrames(game, 100)
  assert.equal(game.session.view.countdown, 2)
  assert.equal(game.session.view.round.tick, 0)
  runFrames(game, 83)
  assert.equal(game.session.view.phase, 'playing')
  const active = game.session.view.round.tick
  runFrames(game, 30)
  assert.ok(game.session.view.round.tick > active)
  game.session.suspend()
  const frozen = game.session.view.round
  assert.ok(game.clearCount >= 3)
  runFrames(game, 180)
  assert.equal(game.session.view.round, frozen)
  game.session.togglePause()
  runFrames(game, 179)
  assert.equal(game.session.view.phase, 'countdown')
  assert.equal(game.session.view.round, frozen)
})

test('a brief foreground frame gap neither advances the round nor drops held steering', () => {
  const game = mockSession()
  game.session.startOrResume()
  runFrames(game, 185)
  game.setSteer(1)
  runFrames(game, 6)
  const before = game.session.view.round
  const clearCount = game.clearCount

  game.frame(133)
  assert.equal(game.session.view.phase, 'playing')
  assert.equal(game.session.view.round, before)
  assert.equal(game.clearCount, clearCount)

  runFrames(game, 3)
  assert.ok(game.session.view.round.x > before.x)
  assert.ok(game.session.view.round.lateralSpeed > before.lateralSpeed)
})

test('a brief foreground frame gap does not shorten the countdown', () => {
  const game = mockSession()
  game.session.startOrResume()
  runFrames(game, 176)
  game.frame(200)
  assert.equal(game.session.view.phase, 'countdown')
  assert.equal(game.session.view.countdown, 1)
  assert.equal(game.session.view.round.tick, 0)
  runFrames(game, 10)
  assert.equal(game.session.view.phase, 'playing')
})

test('portrait, inactivity and a prolonged frame gap leave the run paused until a new countdown', () => {
  const game = mockSession()
  game.session.startOrResume()
  runFrames(game, 40)
  game.setCanPlay(false)
  game.frame()
  assert.equal(game.session.view.phase, 'paused')
  assert.equal(game.session.view.round.tick, 0)
  game.setCanPlay(true)
  runFrames(game, 100)
  assert.equal(game.session.view.phase, 'paused')
  game.session.startOrResume()
  runFrames(game, 220)
  const tick = game.session.view.round.tick
  assert.ok(tick > 0)
  game.frame(1000)
  assert.equal(game.session.view.phase, 'paused')
  assert.equal(game.session.view.round.tick, tick)
  assert.equal(game.pending.size, 0)
})

test('five-second checkpoint, quit, reload and top reset preserve or clear the appropriate run', () => {
  const fake = memoryStorage()
  const game = mockSession(fake.storage)
  fake.storage.saveHighScore(880)
  game.session.startOrResume()
  runFrames(game, 510)
  assert.ok(readOceanCheckpoint(fake.storage)!.round.tick >= 600)
  const before = game.session.view.round
  game.session.dispose()
  const restored = mockSession(fake.storage, 41)
  assert.equal(restored.session.view.phase, 'paused')
  assert.deepEqual(restored.session.view.round, before)
  assert.equal(restored.session.view.records.bestScore, 880)
  restored.session.startOrResume()
  runFrames(restored, 40)
  const stale = [...restored.pending.values()]
  restored.session.dispose(false)
  clearSavedOceanRound(fake.storage)
  const writes = fake.writes
  restored.session.dispose()
  for (const frame of stale) frame(100_000)
  assert.equal(fake.writes, writes)
  assert.equal(mockSession(fake.storage).session.view.phase, 'ready')
  assert.equal(fake.storage.getHighScore(), 880)
})

test('a checkpoint restores random streams, moving pickups and a locked monster across future segments', () => {
  const { storage } = memoryStorage()
  const world = createOceanWorld(2)
  let round = newOceanRound(2)
  let steer = 0
  while (world.monster.phase !== 'warning' && round.tick < 5000 && round.health > 0) {
    if (round.tick % 12 === 0) {
      const goal = world.segments.find(({ end }) => end > round.distance)?.targetX ?? 0
      const delta = goal - round.x - round.lateralSpeed * Math.abs(round.lateralSpeed) / 32
      steer = Math.abs(delta) <= .65 ? 0 : Math.sign(delta)
    }
    round = world.step(round, { ...idleOceanInput, steer })
  }
  assert.equal(world.monster.phase, 'warning')
  saveOceanCheckpoint(storage, { roundSeq: reserveOceanRound(storage), round, world: world.snapshot() })
  const saved = readOceanCheckpoint(storage)
  assert.ok(saved)
  assert.deepEqual(saved.round, round)
  const resumed = createOceanWorld(saved.round.seed, undefined, saved.world)
  assert.deepEqual(resumed.obstacles, world.obstacles)
  assert.deepEqual(resumed.snapshot(), world.snapshot())
  let recovered = saved.round
  for (let i = 0; i < 1200 && round.health > 0; i++) {
    const input = { ...idleOceanInput, steer: i < 80 ? -steer : 0, boost: i === 118 }
    round = world.step(round, input)
    recovered = resumed.step(recovered, input)
    assert.deepEqual(recovered, round)
  }
  assert.deepEqual(resumed.snapshot(), world.snapshot())
})

test('a damaged or unsupported save recovers to the start and leaves the high score', () => {
  const { storage } = memoryStorage()
  storage.saveHighScore(123)
  const world = createOceanWorld(3)
  const round = newOceanRound(3)
  saveOceanCheckpoint(storage, { roundSeq: reserveOceanRound(storage), round, world: world.snapshot() })
  const valid = storage.getSetting('endless.round', null as JsonValue)
  assert.ok(valid && typeof valid === 'object' && !Array.isArray(valid))
  for (const invalid of [
    { ...valid, mode: 'invalid' },
    { ...valid, configVersion: 77 },
    { ...valid, round: { ...round, x: 100000 } },
    { ...valid, world: { ...world.snapshot(), course: { ...world.snapshot().course, segments: [] } } },
  ]) {
    storage.setSetting('endless.round', invalid as JsonValue)
    assert.equal(mockSession(storage).session.view.phase, 'ready')
    assert.equal(storage.getSetting('endless.round', null), null)
    assert.equal(storage.getHighScore(), 123)
  }
})

test('ending a run saves its score, the end-screen restart clears the run, and interrupted settlement is idempotent', () => {
  const { storage } = memoryStorage()
  const game = mockSession(storage, 3)
  game.session.startOrResume()
  for (let frame = 0; frame < 12000 && game.session.view.phase !== 'finished'; frame++) game.frame()
  const view = game.session.view
  assert.equal(view.phase, 'finished')
  assert.equal(view.round.health, 0)
  assert.equal(oceanScore(view.round), storage.getHighScore())
  assert.equal(view.records.completedRuns, 1)
  assert.equal(view.records.furthestDistanceM, Math.floor(view.round.distance))
  assert.equal(view.records.totalCoins, view.round.coins)
  assert.equal(storage.getSetting('endless.round', null), null)
  game.session.restart()
  assert.equal(game.session.view.phase, 'ready')
  assert.equal(game.session.view.round.tick, 0)
  assert.notEqual(game.session.view.round.seed, view.round.seed)
  const score = storage.getHighScore() + 12
  storage.setSetting('endless.round', { version: 1, mode: 'endless', configVersion: 1, phase: 'terminal', score })
  assert.equal(mockSession(storage).session.view.records.bestScore, score)
  assert.equal(mockSession(storage).session.view.records.bestScore, score)
  assert.equal(storage.getSetting('endless.round', null), null)
})

test('legacy active checkpoints acquire a stable round number without changing their contents', () => {
  const { storage } = memoryStorage()
  const round = newOceanRound(8)
  const world = createOceanWorld(8).snapshot()
  storage.setSetting('endless.round', { version: 1, mode: 'endless', configVersion: 1, phase: 'active', round, world } as unknown as JsonValue)
  const first = readOceanCheckpoint(storage)
  assert.deepEqual(first, { roundSeq: 1, round, world })
  assert.deepEqual(readOceanCheckpoint(storage), first)
  assert.equal(reserveOceanRound(storage), 2)
})

test('terminal replay finishes interrupted writes and never credits a round twice', () => {
  const { storage } = memoryStorage()
  const roundSeq = reserveOceanRound(storage)
  const terminal = {
    version: 1, mode: 'endless', configVersion: 1, phase: 'terminal', roundSeq,
    finish: { ticks: 2400, distance: 120.5, coins: 4, reason: 'health-depleted' },
  }
  storage.setSetting('endless.round', terminal)
  assert.equal(readOceanCheckpoint(storage), undefined)
  const settled = readOceanRecords(storage)
  assert.deepEqual(settled, {
    version: 1, nextRoundSeq: 2, lastSettledRound: 1,
    bestScore: oceanScore(terminal.finish), furthestDistanceM: 120,
    completedRuns: 1, totalDistanceM: 120, totalCoins: 4,
  })
  storage.setSetting('endless.round', terminal)
  assert.equal(readOceanCheckpoint(storage), undefined)
  assert.deepEqual(readOceanRecords(storage), settled)
  assert.equal(storage.getHighScore(), settled.bestScore)
  assert.equal(storage.getSetting('endless.round', null), null)
})

test('an old round cannot overwrite, clear or settle over a newer checkpoint', () => {
  const { storage } = memoryStorage()
  const old = { roundSeq: reserveOceanRound(storage), round: newOceanRound(1), world: createOceanWorld(1).snapshot() }
  const next = { roundSeq: reserveOceanRound(storage), round: newOceanRound(2), world: createOceanWorld(2).snapshot() }
  saveOceanCheckpoint(storage, next)
  saveOceanCheckpoint(storage, old)
  clearSavedOceanRound(storage, old.roundSeq)
  settleOceanRound(storage, old.roundSeq, { ...old.round, health: 0, tick: 1 })
  assert.deepEqual(readOceanCheckpoint(storage), next)
  assert.equal(readOceanRecords(storage).completedRuns, 0)
})

test('endless play and reset isolate the reserved storage keys for each future mode', () => {
  const { storage } = memoryStorage()
  for (const mode of ['time-trial', 'zigzag'] as const) {
    storage.setSetting(oceanStorageKeys[mode].round, { mode, tick: 100 })
    storage.setSetting(oceanStorageKeys[mode].records, { mode, best: 7 })
  }
  const { session } = mockSession(storage)
  session.startOrResume()
  session.restart()
  for (const mode of ['time-trial', 'zigzag'] as const) {
    assert.deepEqual(storage.getSetting(oceanStorageKeys[mode].round, null), { mode, tick: 100 })
    assert.deepEqual(storage.getSetting(oceanStorageKeys[mode].records, null), { mode, best: 7 })
  }
})
