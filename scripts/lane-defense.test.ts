import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enemyTypes } from '../src/games/lane-defense/balance'
import { newRound, place, step, tutorial } from '../src/games/lane-defense/engine'
import type { BattleCue } from '../src/games/lane-defense/engine'
import { cellWidth, cellX, defineMap } from '../src/games/lane-defense/maps'

test('first placement starts the tutorial, rejects invalid or duplicate cells, and charges once', () => {
  const start = newRound()
  assert.equal(step(start, tutorial), start)
  for (const [lane, col] of [[-1, 0], [1, 0], [0, 5], [0, 0.5]]) assert.equal(place(start, tutorial, lane, col), start)
  const next = place(start, tutorial, 0, 1)
  assert.equal(next.phase, 'playing')
  assert.equal(next.energy, 70)
  assert.equal(place(next, tutorial, 0, 1), next)
  const two = place(next, tutorial, 0, 3)
  assert.equal(place(two, tutorial, 0, 4), two)
})

test('two different simple tutorial openings clear without leaks', () => {
  for (const [a, b] of [[1, 3], [0, 4]]) {
    let round = place(place(newRound(), tutorial, 0, a), tutorial, 0, b)
    for (let i = 0; i < 900; i++) round = step(round, tutorial)
    assert.equal(round.phase, 'won')
    assert.equal(round.lives, 3)
    assert.equal(round.enemies.length, 0)
    assert.equal(step(round, tutorial), round)
  }
})

test('each unblocked enemy leaks once, losses stop further processing', () => {
  let round = { ...newRound(), phase: 'playing' as const }
  let result = step(round, tutorial)
  while (result.tick < 900 && result.phase === 'playing') result = step(result, tutorial)
  assert.equal(result.phase, 'lost')
  assert.equal(result.lives, 0)
  assert.equal(step(result, tutorial), result)
})

import { levels, mossCamp } from '../src/games/lane-defense/levels'
import type { Level } from '../src/games/lane-defense/levels'
import type { UnitKind } from '../src/games/lane-defense/balance'

type Order = [seconds: number, lane: number, col: number, kind: UnitKind]
function simulate(level: Level, orders: readonly Order[]) {
  let round = { ...newRound(level), phase: 'playing' as const } as ReturnType<typeof newRound>
  const queue = [...orders]
  const end = (level.spawns.at(-1)?.tick ?? 0) + 1400
  for (let frame = 0; frame < end && round.phase === 'playing'; frame++) {
    for (let i = queue.length - 1; i >= 0; i--) {
      const [seconds, lane, col, kind] = queue[i]
      if (round.tick < seconds * 20) continue
      const next = place(round, level, lane, col, kind)
      if (next !== round) { round = next; queue.splice(i, 1) }
    }
    round = step(round, level)
  }
  return round
}

const shot = (seconds: number, lane: number, col = 1): Order => [seconds, lane, col, 'sentry']
const guard = (seconds: number, lane: number): Order => [seconds, lane, 3, 'shield']
const frost = (seconds: number, lane: number): Order => [seconds, lane, 2, 'frost']
const bank = (seconds: number, lane: number): Order => [seconds, lane, 0, 'lantern']

test('all six authored levels can be cleared using units unlocked at that level', () => {
  const plans: Order[][] = [
    [shot(0,0)],
    [shot(0,0),shot(0,1)],
    [shot(0,0),shot(0,1),shot(0,2),guard(0,1),guard(20,0),guard(32,2)],
    [shot(0,0),shot(0,1),shot(0,2),frost(0,1),guard(24,0),guard(34,2)],
    [shot(0,0),shot(5,1),bank(0,2),shot(22,2),guard(27,1),guard(35,0),guard(43,2),
      shot(50,1,4),shot(55,0,4),shot(60,2,4)],
    [shot(0,0),shot(0,1),shot(0,2),guard(0,0),guard(20,1),guard(28,2),
      shot(42,0,2),shot(49,1,2),shot(55,2,2),frost(69,0),guard(74,1)],
  ]
  for (const [i, level] of levels.entries()) {
    const result = simulate(level, plans[i])
    assert.equal(result.phase, 'won', 'level ' + level.id + ' result: ' + JSON.stringify(result))
    assert.ok(result.lives >= 2, 'level ' + level.id + ' does not require perfect play')
  }
})

test('finale supports distinct economy-first and defense-first openings without leaks', () => {
  const level = levels[5]
  const defense = [shot(0,0),shot(0,1),shot(0,2),guard(0,0),guard(20,1),guard(28,2),
    shot(42,0,2),shot(49,1,2),shot(55,2,2),guard(71,0),guard(75,1)]
  const economy = [bank(0,0),shot(0,0),shot(0,1),shot(14,2),guard(18,0),guard(21,1),
    guard(26,2),shot(32,1,2),shot(38,0,2),shot(43,2,2),guard(68,0),guard(69,1),guard(71,2)]
  for (const orders of [defense, economy]) {
    const result = simulate(level, orders)
    assert.equal(result.phase, 'won', JSON.stringify(result))
    assert.equal(result.lives, 3, JSON.stringify(result))
  }
  assert.equal(simulate(level, [shot(0,0)]).phase, 'lost')
})

test('lantern pays only after five seconds and returns its cost after 30 seconds', () => {
  const level: Level = { ...levels[5], spawns: [{tick: 10000,lane: 0,kind: 'grub',wave: 1}] }
  let baseline = { ...newRound(level), phase: 'playing' as const } as ReturnType<typeof newRound>
  let economy = place(newRound(level), level, 0, 0, 'lantern')
  for (let t = 1; t <= 600; t++) {
    baseline = step(baseline, level)
    economy = step(economy, level)
    if (t === 99) assert.equal(economy.energy, baseline.energy - 60)
    if (t === 100) assert.equal(economy.energy, baseline.energy - 50)
  }
  assert.equal(economy.energy, baseline.energy)
})

import { endlessLevel, nextEndlessRound, removeEndlessUnit } from '../src/games/lane-defense/endless'
import { clearSavedDefenseRound, getActiveMode, readRound, saveRound, validateRound } from '../src/games/lane-defense/storage'
import type { GameStorage, JsonValue } from '../src/services/storage'

function memoryStorage(): GameStorage {
  const values = new Map<string, JsonValue>()
  let completed: number[] = []
  let best = 0
  return {
    getSetting: (key, fallback) => (values.has(key) ? structuredClone(values.get(key)) : fallback) as typeof fallback,
    setSetting: (key, value) => { values.set(key, structuredClone(value)) },
    getCompletedLevels: () => completed,
    completeLevel: (level) => { completed = [...new Set([...completed, level])]; return completed },
    getHighScore: () => best,
    saveHighScore: (score) => best = Math.max(best, score),
  }
}

test('save and reload reproduce an in-progress round exactly; restart preserves other saves and records', () => {
  const storage = memoryStorage()
  storage.completeLevel(1)
  storage.setSetting('active-mode', 2)
  storage.setSetting('perfect:1', true)
  const level = levels[1]
  let round = place(place(newRound(level), level, 0, 1), level, 1, 2)
  for (let i = 0; i < 220; i++) round = step(round, level)
  saveRound(storage, 1, {round: newRound(), wave: 1, seed: 5})
  saveRound(storage, 2, {round, wave: 1, seed: 2})
  const restored = readRound(storage, 2)
  assert.equal(getActiveMode(storage), 2)
  assert.ok(restored)
  assert.deepEqual(restored.round, round)
  let resumed = restored.round
  for (let i = 0; i < 1300; i++) { round = step(round, level); resumed = step(resumed, level) }
  assert.deepEqual(resumed, round)
  clearSavedDefenseRound(storage)
  assert.equal(readRound(storage, 2), null)
  assert.ok(readRound(storage, 1))
  assert.deepEqual(storage.getCompletedLevels(), [1])
  assert.equal(storage.getSetting('perfect:1', false), true)
})

test('invalid snapshots and locked active routes are rejected', () => {
  const storage = memoryStorage()
  storage.setSetting('active-mode', 'endless')
  assert.equal(getActiveMode(storage), null)
  const round = place(newRound(), tutorial, 0, 0)
  round.units.push(round.units[0])
  saveRound(storage, 1, {round, wave: 1, seed: 1})
  assert.equal(readRound(storage, 1), null)
})

test('endless waves are reproducible, rotate lanes, and cap pressure at high rounds', () => {
  for (let seed = 0; seed < 20; seed++) {
    for (const number of [1, 2, 5, 99, 900]) {
      const wave = endlessLevel(seed, number)
      assert.deepEqual(endlessLevel(seed, number), wave)
      assert.ok(wave.spawns.length <= 13)
      assert.equal(new Set(wave.spawns.slice(0, 3).map((e) => e.lane)).size, 3)
      assert.ok(wave.spawns.every((spawn, i) => i === 0 || spawn.tick - wave.spawns[i - 1].tick >= 21))
    }
  }
  assert.notDeepEqual(endlessLevel(0, 4).spawns, endlessLevel(1, 4).spawns)
})

test('endless intermission preserves durability and cooldown, and preparing never advances time', () => {
  const first = endlessLevel(20, 1)
  const next = endlessLevel(20, 2)
  const round = place(newRound(first), first, 0, 0, 'lantern', false)
  assert.equal(round.phase, 'ready')
  assert.equal(step(round, first), round)
  const finished = { ...round, tick: 80, lives: 2, phase: 'won' as const }
  const transitioned = nextEndlessRound(finished, next)
  assert.equal(transitioned.phase, 'ready')
  assert.equal(transitioned.lives, 2)
  assert.equal(transitioned.units[0].actionAt, 20)
  const removed = removeEndlessUnit(transitioned, 0, 0)
  assert.equal(removed.units.length, 0)
  assert.equal(removed.energy, transitioned.energy)
  const storage = memoryStorage()
  saveRound(storage, 'endless', { round: transitioned, seed: 20, wave: 2 })
  assert.deepEqual(readRound(storage, 'endless')?.round, transitioned)
})

const edgeLane = { camp: 0, entrance: 10 }
const wideLevel: Level = {
  ...levels[5],
  map: defineMap({
    id: 'test-wide',
    columns: 10,
    lanes: [edgeLane, edgeLane, edgeLane, edgeLane, { camp: 1, entrance: 9, blockedColumns: [5] }],
  }),
  spawns: [{ tick: 1, lane: 4, kind: 'grub', wave: 1 }],
}

test('map definitions reject invalid dimensions, boundaries and blocked cells', () => {
  assert.throws(() => defineMap({ ...wideLevel.map, columns: 0 }), /Invalid board dimensions/)
  assert.throws(() => defineMap({ ...wideLevel.map, lanes: [] }), /Invalid board dimensions/)
  assert.throws(() => defineMap({ ...wideLevel.map, lanes: [{ camp: 1, entrance: 11 }] }), /Invalid lane/)
  assert.throws(() => defineMap({ ...wideLevel.map, lanes: [{ camp: 2, entrance: 2 }] }), /Invalid lane/)
  assert.throws(() => defineMap({ ...wideLevel.map, lanes: [{ camp: 1, entrance: 9, blockedColumns: [9] }] }), /Invalid lane/)
})

test('wide maps deploy within each route and use configured entrances, collisions and camp boundaries', () => {
  const initial = newRound(wideLevel)
  for (const [lane, col] of [[-1, 0], [5, 0], [0, 10], [4, 0], [4, 5], [4, 9]]) {
    assert.equal(place(initial, wideLevel, lane, col), initial)
  }
  assert.equal(place(initial, wideLevel, 0, 9).units[0].col, 9)
  const guarded = place(initial, wideLevel, 4, 8, 'shield')
  const spawned = step(guarded, wideLevel)
  assert.ok(spawned.enemies[0].x > 8 * cellWidth)
  assert.ok(spawned.enemies[0].x < 9 * cellWidth)
  const speed = enemyTypes.grub.speed
  let next = spawned
  for (let i = 1; i < Math.ceil((9 * cellWidth - cellX(8)) / speed); i++) next = step(next, wideLevel)
  assert.equal(next.enemies[0].x, cellX(8))
  assert.ok(next.units[0].hp < guarded.units[0].hp)
  assert.equal(next.lives, 3)

  let unguarded = { ...initial, phase: 'playing' } as ReturnType<typeof newRound>
  const travelSteps = Math.ceil(8 * cellWidth / speed)
  for (let i = 1; i < travelSteps; i++) unguarded = step(unguarded, wideLevel)
  assert.ok(unguarded.enemies[0].x > cellWidth)
  assert.ok(unguarded.enemies[0].x <= cellWidth + speed)
  assert.equal(unguarded.lives, 3)
  const breached = step(unguarded, wideLevel)
  assert.equal(breached.enemies.length, 0)
  assert.equal(breached.lives, 2)
})

test('wide map snapshots accept valid distant tiles and reject blocked tiles and impossible enemy positions', () => {
  const active = step(place(newRound(wideLevel), wideLevel, 4, 8, 'shield'), wideLevel)
  assert.deepEqual(validateRound(structuredClone(active), wideLevel), active)
  assert.equal(validateRound({ ...active, units: [{ ...active.units[0], col: 5 }] }, wideLevel), null)
  for (const x of [1000, 9001]) {
    assert.equal(validateRound({ ...active, enemies: [{ ...active.enemies[0], x }] }, wideLevel), null)
  }
})

test('endless transitions retain only units deployable on the incoming map', () => {
  const previousLevel = levels[5]
  const first = place(newRound(previousLevel), previousLevel, 0, 0)
  const second = place(first, previousLevel, 2, 1, 'shield')
  const finished = { ...place(second, previousLevel, 0, 1), phase: 'won' as const }
  const restricted: Level = {
    ...wideLevel,
    map: defineMap({ id: 'test-restricted', columns: 5, lanes: [{ camp: 1, entrance: 5 }] }),
    spawns: [{ tick: 1, lane: 0, kind: 'grub', wave: 1 }],
  }
  const next = nextEndlessRound(finished, restricted)
  assert.deepEqual(next.units, [finished.units[2]])
  assert.equal(next.lives, finished.lives)
})

test('existing version 1 campaign and endless saves still resume on their original maps', () => {
  const storage = memoryStorage()
  storage.setSetting('round:1', {
    version: 1, wave: 1, seed: 9,
    round: {
      tick: 40, energy: 74, lives: 3, phase: 'playing', cursor: 1,
      units: [{ lane: 0, col: 0, kind: 'sentry', hp: 36, actionAt: 0 }],
      enemies: [{ id: 0, lane: 0, kind: 'grub', x: 4975, hp: 30, biteAt: 40 }],
    },
  })
  const campaign = readRound(storage, 1)
  assert.ok(campaign)
  assert.equal(step(campaign.round, tutorial).enemies[0].x, 4950)

  const endless = endlessLevel(20, 2)
  assert.deepEqual(endless.spawns.map(({ tick, lane, kind }) => [tick, lane, kind]), [
    [101, 1, 'dash'], [173, 0, 'dash'], [232, 2, 'dash'],
    [292, 1, 'grub'], [357, 0, 'dash'], [422, 2, 'grub'],
  ])
  storage.setSetting('round:endless', {
    version: 1, wave: 2, seed: 20,
    round: {
      tick: 101, energy: 180, lives: 2, phase: 'playing', cursor: 1, units: [],
      enemies: [{ id: 0, lane: 1, kind: 'dash', x: 4944, hp: 30, biteAt: 101 }],
    },
  })
  const savedEndless = readRound(storage, 'endless')
  assert.ok(savedEndless)
  assert.equal(step(savedEndless.round, endless).enemies[0].x, 4888)
})

test('Moss Camp supports different openings while requiring more than an opening deployment', () => {
  const economy: Order[] = [
    shot(0, 0, 2), shot(0, 1, 2), bank(0, 0), shot(15, 2, 2), guard(28, 1), [40, 2, 3, 'frost'],
    shot(43, 0, 5), shot(50, 1, 1), shot(60, 2, 5), [80, 0, 4, 'shield'], shot(100, 1, 5), [125, 2, 4, 'shield'],
  ]
  const firepower: Order[] = [
    shot(0, 0, 2), shot(0, 1, 2), shot(0, 2, 2), [22, 1, 4, 'shield'], [42, 2, 3, 'frost'],
    shot(60, 0, 5), [79, 2, 4, 'shield'], shot(96, 1, 5), shot(122, 2, 5), [138, 0, 4, 'shield'],
  ]
  for (const orders of [economy, firepower]) {
    const result = simulate(mossCamp, orders)
    assert.equal(result.phase, 'won')
    assert.equal(result.lives, 3)
  }
  assert.equal(simulate(mossCamp, firepower.slice(0, 3)).phase, 'lost')
})

test('Moss Camp is available before the old campaign and restores preparation and combat', () => {
  const storage = memoryStorage()
  storage.setSetting('active-mode', mossCamp.id)
  assert.equal(getActiveMode(storage), mossCamp.id)
  const ready = place(newRound(mossCamp), mossCamp, 2, 7, 'sentry', false)
  assert.equal(ready.phase, 'ready')
  assert.equal(step(ready, mossCamp), ready)
  saveRound(storage, mossCamp.id, { round: ready, seed: 0, wave: 1 })
  assert.deepEqual(readRound(storage, mossCamp.id)?.round, ready)
  let playing = { ...ready, phase: 'playing' } as ReturnType<typeof newRound>
  for (let i = 0; i < 150; i++) playing = step(playing, mossCamp)
  assert.ok(playing.enemies[0].x > 5000)
  saveRound(storage, mossCamp.id, { round: playing, seed: 0, wave: 1 })
  const resumed = readRound(storage, mossCamp.id)
  assert.ok(resumed)
  assert.deepEqual(step(resumed.round, mossCamp), step(playing, mossCamp))
})

test('battle visuals report combat events without changing simulation state', () => {
  const sentry = place(newRound(mossCamp), mossCamp, 0, 5)
  const lantern = place(sentry, mossCamp, 0, 0, 'lantern')
  let withCues = place(lantern, mossCamp, 1, 7, 'shield')
  let withoutCues = withCues
  const events: BattleCue[] = []
  for (let i = 0; i < 360; i++) {
    withCues = step(withCues, mossCamp, (event) => events.push(event))
    withoutCues = step(withoutCues, mossCamp)
  }
  assert.deepEqual(withCues, withoutCues)
  const kinds = new Set(events.map(({ kind }) => kind))
  for (const kind of ['shot', 'light', 'bite', 'fallen-enemy'] as const) assert.ok(kinds.has(kind), kind)
})
