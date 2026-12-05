import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enemyTypes, hatchlingHealth, hopDelay, hopDistance, rootDuration, wardDuration, wardHealth } from '../src/games/lane-defense/balance'
import { campaignLevels, canOpenCampaignLevel, chapters, findCampaignLevel } from '../src/games/lane-defense/campaign'
import { bossShiftTicks, chooseLoadout, newRound, place, step, tutorial } from '../src/games/lane-defense/engine'
import type { BattleCue, Round } from '../src/games/lane-defense/engine'
import type { UnitKind } from '../src/games/lane-defense/balance'
import { canDeployOn, cellWidth, cellX, defineMap } from '../src/games/lane-defense/maps'
import { activeFlareLane, canUseFlare, castFlare, flareCooldown, flareCost, flareDuration, upcomingEnemies } from '../src/games/lane-defense/items'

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

type Order = [seconds: number, lane: number, col: number, kind: UnitKind]
function simulate(level: Level, orders: readonly Order[], observe?: (round: Round) => void, loadout?: readonly UnitKind[]) {
  let round: Round = { ...(loadout ? chooseLoadout(newRound(level), level, loadout) : newRound(level)), phase: 'playing' }
  if (loadout) assert.deepEqual(round.loadout, loadout)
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
    observe?.(round)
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

test('legacy endless waves are reproducible, rotate lanes, and cap pressure at high rounds', () => {
  for (let seed = 0; seed < 20; seed++) {
    for (const number of [1, 2, 5, 99, 900]) {
      const wave = endlessLevel(seed, number, 1)
      assert.deepEqual(endlessLevel(seed, number, 1), wave)
      assert.ok(wave.spawns.length <= 13)
      assert.equal(new Set(wave.spawns.slice(0, 3).map((e) => e.lane)).size, 3)
      assert.ok(wave.spawns.every((spawn, i) => i === 0 || spawn.tick - wave.spawns[i - 1].tick >= 21))
    }
  }
  assert.notDeepEqual(endlessLevel(0, 4, 1).spawns, endlessLevel(1, 4, 1).spawns)
})

test('endless intermission preserves durability and cooldown, and preparing never advances time', () => {
  const first = endlessLevel(20, 1, 1)
  const next = endlessLevel(20, 2, 1)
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
  saveRound(storage, 'endless', { round: transitioned, seed: 20, wave: 2, endlessRules: 1 })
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

  const endless = endlessLevel(20, 2, 1)
  assert.deepEqual(endless.spawns.map(({ tick, lane, kind }) => [tick, lane, kind]), [
    [101, 1, 'dash'], [173, 0, 'dash'], [232, 2, 'dash'],
    [292, 1, 'grub'], [357, 0, 'dash'], [422, 2, 'grub'],
  ])
  const oldEndless = {
    wave: 2, seed: 20,
    round: {
      tick: 101, energy: 180, lives: 2, phase: 'playing', cursor: 1, units: [],
      enemies: [{ id: 0, lane: 1, kind: 'dash', x: 4944, hp: 30, biteAt: 101 }],
    },
  }
  for (const version of [1, 2]) {
    storage.setSetting('round:endless', { ...oldEndless, version, rules: 2 })
    const savedEndless = readRound(storage, 'endless')
    assert.ok(savedEndless)
    assert.equal(savedEndless.endlessRules, 1)
    assert.equal(step(savedEndless.round, endless).enemies[0].x, 4888)
    saveRound(storage, 'endless', savedEndless)
    assert.deepEqual(readRound(storage, 'endless'), savedEndless)
  }
})

test('expanded endless introduces each new map and threat with deterministic pressure limits', () => {
  const introductions = new Map([[2, 'dash'], [3, 'tank'], [4, 'acid'], [6, 'hopper'], [8, 'brood']])
  for (let seed = 0; seed < 20; seed++) {
    const met = new Set(['grub'])
    for (const number of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 99, 900]) {
      const level = endlessLevel(seed, number)
      const lanes = number >= 8 ? 5 : number >= 4 ? 4 : 3
      assert.equal(level.map.lanes.length, lanes)
      assert.equal(level.map.columns, lanes + 5)
      assert.deepEqual(endlessLevel(seed, number), level)
      assert.equal(new Set(level.spawns.slice(0, lanes).map((spawn) => spawn.lane)).size, lanes)
      assert.ok(level.spawns.length <= 18)
      const special = level.spawns.filter(({ kind }) => kind !== 'grub')
      assert.ok(special.length <= 4)
      assert.ok(new Set([...special.map(({ lane }) => lane), ...(level.windLanes ?? [])]).size <= 2)
      assert.ok(level.spawns.every((spawn, i) => i === 0 || spawn.tick - level.spawns[i - 1].tick >= 38))
      const newKind = introductions.get(number)
      if (newKind) {
        assert.ok(special.some(({ kind }) => kind === newKind))
        met.add(newKind)
      }
      assert.ok(level.spawns.every(({ kind }) => met.has(kind)))
    }
  }
  assert.notDeepEqual(endlessLevel(0, 10).spawns, endlessLevel(1, 10).spawns)
})

test('crossing to the bridge refunds flooded cells while preserving the loadout and live ward timers', () => {
  const bridge = endlessLevel(20, 4)
  const camp = endlessLevel(20, 3)
  const draft = chooseLoadout(newRound(camp), camp, ['sentry', 'shield', 'moth'])
  const covered = place(draft, camp, 0, 2, 'shield', false)
  const placed = place(covered, camp, 1, 3, 'sentry', false)
  const previous: Round = { ...placed, phase: 'won', tick: 500, energy: 60, lives: 2,
    flare: { lane: 0, until: 540, readyAt: 660 },
    units: [{ ...placed.units[0], hp: 83, actionAt: 521, ward: { hp: 5, until: 535 } }, placed.units[1]],
  }
  const next = nextEndlessRound(previous, bridge)
  assert.equal(next.energy, 155)
  assert.equal(next.lives, 2)
  assert.deepEqual(next.loadout, draft.loadout)
  assert.deepEqual(next.units, [{ ...previous.units[0], actionAt: 21, ward: { hp: 5, until: 35 } }])
  assert.equal(previous.units[0].ward?.until, 535)
  assert.equal(next.flare, undefined)
  assert.equal(nextEndlessRound({ ...previous, energy: 290 }, bridge).energy, 300)
  const storage = memoryStorage()
  saveRound(storage, 'endless', { round: next, seed: 20, wave: 4 })
  assert.equal(readRound(storage, 'endless')?.endlessRules, 2)
  assert.deepEqual(readRound(storage, 'endless')?.round, next)
})

test('economy and splash lineups clear ten expanded endless waves without leaking', () => {
  const lineups: readonly (readonly [UnitKind, UnitKind, UnitKind, ...UnitKind[]])[] = [
    ['sentry', 'bee', 'shield', 'lantern', 'frost'],
    ['resin', 'sentry', 'moth', 'shield', 'root'],
  ]
  for (const loadout of lineups) {
    const [lead, reinforcement, support] = loadout
    const seed = 19
    let round = chooseLoadout(newRound(endlessLevel(seed, 1)), endlessLevel(seed, 1), loadout)
    for (let wave = 1; wave <= 10; wave++) {
      const level = endlessLevel(seed, wave)
      if (wave > 1) round = nextEndlessRound(round, level)
      const slots = level.map.lanes.map((_, lane) => [6, 5, 4, 3, 2, 1]
        .filter((col) => canDeployOn(level.map, lane, col)))
      if (loadout.includes('lantern')) round = place(round, level, 0, 0, 'lantern', false)
      for (let frame = 0; frame < 2600 && (round.phase === 'ready' || round.phase === 'playing'); frame++) {
        if (round.tick % 20 === 0) {
          for (const [lane, [front, middle, back, rear]] of slots.entries()) {
            if (!round.units.some((unit) => unit.lane === lane && (unit.kind === lead || unit.kind === reinforcement))) {
              round = place(round, level, lane, front, lead, false)
            }
            if (round.tick >= 160) round = place(round, level, lane, middle, reinforcement, false)
            if (round.tick >= 300) {
              round = place(round, level, lane, back, reinforcement, false)
              round = place(round, level, lane, rear, support, false)
            }
          }
        }
        round = step(round.phase === 'ready' ? { ...round, phase: 'playing' } : round, level)
      }
      assert.equal(round.phase, 'won', `${lead}, wave ${wave}`)
      assert.equal(round.lives, 3, `${lead}, wave ${wave}`)
    }
  }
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

test('Moss Camp sample saves restore before the first story chapter is completed', () => {
  const storage = memoryStorage()
  storage.setSetting('active-mode', mossCamp.id)
  assert.equal(getActiveMode(storage), null)
  const ready = place(newRound(mossCamp), mossCamp, 2, 7, 'sentry', false)
  assert.equal(ready.phase, 'ready')
  assert.equal(step(ready, mossCamp), ready)
  saveRound(storage, mossCamp.id, { round: ready, seed: 0, wave: 1 })
  assert.equal(getActiveMode(storage), mossCamp.id)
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

test('the twelve story levels unlock in order without absorbing tutorial or sample progress', () => {
  assert.deepEqual(chapters.map(({ levels: stages }) => stages.length), [4, 4, 4])
  assert.deepEqual(chapters.map(({ levels: [first] }) => [first.map.lanes.length, first.map.columns]), [[3, 8], [4, 9], [5, 10]])
  const ids = campaignLevels.map(({ id }) => id)
  assert.equal(new Set([...ids, ...levels.map(({ id }) => id)]).size, 18)
  assert.equal(canOpenCampaignLevel(11, [mossCamp.id]), false)
  const storage = memoryStorage()
  for (const [index, id] of ids.entries()) {
    storage.setSetting('active-mode', id)
    assert.equal(getActiveMode(storage), id)
    if (index + 1 < ids.length) {
      storage.setSetting('active-mode', ids[index + 1])
      assert.equal(getActiveMode(storage), null)
    }
    storage.completeLevel(id)
  }
  storage.setSetting('active-mode', 'endless')
  assert.equal(getActiveMode(storage), null)
})

function chapterOrders(level: Level, economy: boolean): Order[] {
  const { map } = level
  const useLight = economy && level.available.includes('lantern')
  const orders: Order[] = useLight ? [bank(0, 0)] : []
  for (const [lane] of map.lanes.entries()) {
    const cells = Array.from({ length: map.columns }, (_, col) => col)
      .filter((col) => canDeployOn(map, lane, col) && !(useLight && lane === 0 && col === 0))
    const lead = cells.findLast((col) => col <= map.columns - (economy && !useLight ? 3 : 4))!
    const rear = cells.findLast((col) => col < lead)!
    const front = cells.find((col) => col > lead)!
    const rest = cells.filter((col) => col !== lead && col !== rear && col !== front)
    orders.push(shot(useLight && lane === map.lanes.length - 1 ? 14 : 0, lane, lead))
    orders.push(shot(22 + lane * 8, lane, rear))
    orders.push([43 + lane * 8, lane, front, 'shield'])
    orders.push(shot(73 + lane * 9, lane, rest.at(-2)!))
    orders.push(shot(107 + lane * 8, lane, rest.at(-1)!))
  }
  return orders
}

function finaleOrders(economy: boolean): Order[] {
  const orders: Order[] = economy ? [bank(0, 0)] : []
  for (let lane = 0; lane < 5; lane++) orders.push(shot(economy && lane === 3 ? 12 : 0, lane, 5))
  for (const [i, lane] of [1, 3, 2, 0, 4].entries()) orders.push(shot(16 + 11 * i, lane, economy ? 3 : 6))
  for (const [i, lane] of [1, 3, 2].entries()) orders.push(shot(77 + 10 * i, lane, economy ? 6 : 9))
  for (const [i, lane] of [2, 3, 1, 4, 0].entries()) orders.push([110 + i * 8, lane, economy ? 9 : 8, 'shield'])
  return orders.reverse()
}

test('each story battle is beatable with two openings, with perfect runs for chapter finales', () => {
  for (const [index, level] of campaignLevels.entries()) {
    assert.ok(level.spawns.every(({ lane }) => lane >= 0 && lane < level.map.lanes.length))
    if (level.windLanes) {
      assert.equal(level.windLanes.length, level.spawns.at(-1)?.wave)
      assert.ok(level.windLanes.every((lane) => lane >= 0 && lane < level.map.lanes.length))
    }
    for (const economy of [false, true]) {
      const orders = level.bossShifts ? finaleOrders(economy) : chapterOrders(level, economy)
      const result = simulate(level, orders)
      assert.equal(result.phase, 'won', `level ${level.id}, economy ${economy}`)
      if ((index + 1) % 4 === 0) assert.equal(result.lives, 3, `finale ${level.id}, economy ${economy}`)
    }
  }
})

test('a selected loadout gates deployments and persists through restored battles', () => {
  const initial = newRound(mossCamp)
  assert.equal(chooseLoadout(initial, mossCamp, []), initial)
  assert.equal(chooseLoadout(initial, mossCamp, ['sentry', 'sentry']), initial)
  const ready = chooseLoadout(initial, mossCamp, ['sentry', 'frost'])
  assert.equal(place(ready, mossCamp, 0, 0, 'lantern'), ready)
  const active = place(ready, mossCamp, 0, 1, 'sentry')
  assert.equal(chooseLoadout(active, mossCamp, ['lantern']), active)
  const storage = memoryStorage()
  saveRound(storage, mossCamp.id, { round: step(active, mossCamp), wave: 1, seed: 0 })
  assert.deepEqual(readRound(storage, mossCamp.id)?.round.loadout, ['sentry', 'frost'])
  assert.equal(validateRound({ ...active, loadout: ['shield'] }, mossCamp), null)
})

test('wind increases movement on the announced lane and switches on the first spawn of the next wave', () => {
  const windy: Level = {
    ...chapters[2].levels[0],
    windLanes: [1, 0],
    spawns: [{ tick: 1, lane: 0, kind: 'grub', wave: 1 }, { tick: 1, lane: 1, kind: 'grub', wave: 1 },
      { tick: 2, lane: 0, kind: 'grub', wave: 2 }],
  }
  const first = step({ ...newRound(windy), phase: 'playing' }, windy)
  assert.deepEqual(first.enemies.map(({ x }) => x), [9975, 9970])
  const second = step(first, windy)
  assert.deepEqual(second.enemies.map(({ x }) => x), [9945, 9945, 9970])
})

test('the boss warns four seconds before both route changes and a warning survives reload', () => {
  const level = campaignLevels.at(-1)!
  const route = new Set<number>()
  const announced = new Set<number>()
  let warning: Round | undefined
  simulate(level, finaleOrders(true), (state) => {
    const foe = state.enemies.find(({ kind }) => kind === 'boss')
    if (!foe?.boss) return
    route.add(foe.lane)
    if (foe.boss.shiftAt > 0 && !announced.has(foe.boss.stage)) {
      announced.add(foe.boss.stage)
      assert.equal(foe.boss.shiftAt - state.tick, bossShiftTicks)
      warning ??= state
    }
  })
  assert.deepEqual([...route], [1, 3, 2])
  assert.deepEqual([...announced], [0, 1])
  assert.ok(warning)
  const storage = memoryStorage()
  saveRound(storage, level.id, { round: warning, wave: 1, seed: 0 })
  const restored = readRound(storage, level.id)
  assert.ok(restored)
  let live = warning
  let resumed = restored.round
  for (let count = 0; count < bossShiftTicks; count++) {
    live = step(live, level)
    resumed = step(resumed, level)
  }
  assert.deepEqual(resumed, live)
  assert.equal(resumed.enemies.find(({ kind }) => kind === 'boss')?.lane, 3)
})

const expandedBattle = findCampaignLevel(14)!

test('resin splashes its lane and the bee trades ordinary damage for heavy-target damage', () => {
  const weapons: Level = { ...expandedBattle, spawns: [] }
  let round = place(newRound(weapons), weapons, 0, 0, 'resin')
  round = place(round, weapons, 1, 0, 'bee')
  round = place(round, weapons, 2, 0, 'bee')
  round.enemies = [
    { id: 0, kind: 'grub', lane: 0, x: 1550, hp: 30, biteAt: 0 },
    { id: 1, kind: 'grub', lane: 0, x: 2350, hp: 30, biteAt: 0 },
    { id: 2, kind: 'grub', lane: 0, x: 2351, hp: 30, biteAt: 0 },
    { id: 3, kind: 'tank', lane: 1, x: 1550, hp: 100, biteAt: 0 },
    { id: 4, kind: 'grub', lane: 2, x: 1550, hp: 30, biteAt: 0 },
    { id: 5, kind: 'grub', lane: 3, x: 1550, hp: 30, biteAt: 0 },
  ]
  const fired = step(round, weapons)
  assert.deepEqual(fired.enemies.map(({ hp }) => hp), [18, 22, 30, 81, 23, 30])
  assert.deepEqual(fired.units.map(({ actionAt }) => actionAt), [31, 21, 21])
  assert.deepEqual(round.enemies.map(({ hp }) => hp), [30, 30, 30, 100, 30, 30])
})

test('moth wards absorb damage before durability and acid bites through unprotected moss', () => {
  const wardBattle: Level = { ...expandedBattle, spawns: [
    { kind: 'acid', tick: 1, wave: 1, lane: 0 },
    { kind: 'acid', tick: 1, wave: 1, lane: 1 },
    { kind: 'grub', tick: 1, wave: 1, lane: 3 },
  ] }
  let round = place(newRound(wardBattle), wardBattle, 0, 2, 'moth')
  round = place(round, wardBattle, 0, 3, 'shield')
  round = place(round, wardBattle, 1, 2, 'shield')
  round = place(round, wardBattle, 3, 2, 'moth')
  round = place(round, wardBattle, 3, 3, 'sentry')
  round = step(round, wardBattle)
  assert.deepEqual(round.units[1].ward, { hp: wardHealth, until: round.tick + wardDuration })
  const guarded = { ...round, enemies: round.enemies.map((enemy) => ({ ...enemy, x: cellX(enemy.lane === 1 ? 2 : 3) })) }
  const bitten = step(guarded, wardBattle)
  assert.equal(bitten.units[1].hp, 108)
  assert.equal(bitten.units[1].ward, undefined)
  assert.equal(bitten.units[2].hp, 96)
  assert.equal(bitten.units[4].hp, 36)
  assert.equal(bitten.units[4].ward?.hp, 5)
  assert.equal(guarded.units[4].ward?.hp, 12)
  assert.deepEqual(validateRound(bitten, wardBattle), bitten)
  assert.equal(validateRound({ ...bitten, units: bitten.units.map((unit) =>
    unit.ward ? { ...unit, ward: { ...unit.ward, until: bitten.tick } } : unit) }, wardBattle), null)
})

test('a trap is spent by the first enemy and the hopper jumps only once after warning', () => {
  const hopBattle: Level = { ...expandedBattle, spawns: [
    { kind: 'hopper', tick: 1, wave: 1, lane: 0 },
    { kind: 'grub', tick: 1, wave: 1, lane: 0 },
  ] }
  let round = place(newRound(hopBattle), hopBattle, 0, 7, 'root')
  round = place(round, hopBattle, 0, 6, 'shield')
  round = place(round, hopBattle, 0, 5, 'shield')
  round = step(round, hopBattle)
  round = { ...round, enemies: round.enemies.map((enemy) => ({ ...enemy, x: cellX(7) + 12 })) }
  round = step(round, hopBattle)
  const trappedAt = round.tick
  assert.equal(round.units.length, 2)
  assert.equal(round.enemies[0].rootUntil, trappedAt + rootDuration)
  assert.equal(round.enemies[1].rootUntil, undefined)
  assert.deepEqual(validateRound(round, hopBattle), round)
  while (round.tick < trappedAt + rootDuration - 1) round = step(round, hopBattle)
  assert.equal(round.enemies[0].x, cellX(7))
  while (!round.enemies[0].jumpAt && round.tick < 100) round = step(round, hopBattle)
  const jumpAt = round.enemies[0].jumpAt
  assert.equal(jumpAt, round.tick + hopDelay)
  assert.equal(round.enemies[0].x, cellX(6))
  assert.deepEqual(validateRound(round, hopBattle), round)
  while (round.tick < jumpAt!) round = step(round, hopBattle)
  assert.equal(round.enemies[0].x, cellX(6) - hopDistance)
  assert.equal(round.enemies[0].jumpAt, 0)
  while (round.enemies[0].x > cellX(5) && round.tick < 200) round = step(round, hopBattle)
  assert.equal(round.enemies[0].x, cellX(5))
  assert.equal(round.enemies[0].jumpAt, 0)
})

test('brood offspring keep a battle running and restore without duplicating their parent', () => {
  const broodBattle: Level = { ...expandedBattle, spawns: [{ kind: 'brood', tick: 1, wave: 1, lane: 0 }] }
  const opening = place(newRound(broodBattle), broodBattle, 0, 7, 'resin')
  const spawned = step(opening, broodBattle)
  const parent = { ...spawned.enemies[0], hp: 1 }
  const hatched = step({ ...spawned, enemies: [parent], units: [{ ...spawned.units[0], actionAt: 0 }] }, broodBattle)
  assert.equal(hatched.phase, 'playing')
  assert.deepEqual(hatched.enemies.map(({ id, kind, hp }) => [id, kind, hp]), [
    [1, 'grub', hatchlingHealth], [2, 'grub', hatchlingHealth],
  ])
  assert.deepEqual(validateRound(JSON.parse(JSON.stringify(hatched)), broodBattle), hatched)
  assert.equal(validateRound({ ...hatched, enemies: [parent, hatched.enemies[0]] }, broodBattle), null)
  assert.equal(validateRound({ ...hatched, enemies: [{ ...hatched.enemies[0], hp: hatchlingHealth + 1 }] }, broodBattle), null)
  assert.equal(simulate(broodBattle, [[0, 0, 7, 'resin']]).phase, 'won')
})

test('flare charges once, extends one lane’s forecast and keeps a simulation-clock cooldown', () => {
  const flareBattle: Level = { ...expandedBattle, spawns: [
    { kind: 'acid', tick: 81, wave: 1, lane: 1 },
    { kind: 'hopper', tick: 81, wave: 1, lane: 2 },
    { kind: 'grub', tick: 999, wave: 1, lane: 3 },
  ] }
  const ready = newRound(flareBattle)
  const battle: Round = { ...ready, phase: 'playing' }
  assert.equal(castFlare(ready, flareBattle, 1), ready)
  assert.equal(castFlare(battle, { ...flareBattle, flare: false }, 1), battle)
  assert.equal(castFlare(battle, flareBattle, -1), battle)
  assert.equal(castFlare(battle, flareBattle, 1.5), battle)
  assert.equal(castFlare(battle, flareBattle, flareBattle.map.lanes.length), battle)
  assert.equal(canUseFlare({ ...battle, energy: flareCost - 1 }, flareBattle), false)
  assert.equal(upcomingEnemies(battle, flareBattle).size, 0)
  const used = castFlare(battle, flareBattle, 1)
  assert.equal(used.energy, battle.energy - flareCost)
  assert.deepEqual([...upcomingEnemies(used, flareBattle)], [[1, 'acid']])
  assert.equal(castFlare(used, flareBattle, 2), used)
  assert.equal(activeFlareLane({ ...used, tick: flareDuration - 1 }), 1)
  assert.equal(activeFlareLane({ ...used, tick: flareDuration }), undefined)
  assert.equal(canUseFlare({ ...used, tick: flareCooldown - 1 }, flareBattle), false)
  assert.equal(canUseFlare({ ...used, tick: flareCooldown }, flareBattle), true)
  const storage = memoryStorage()
  saveRound(storage, expandedBattle.id, { round: used, wave: 1, seed: 0 })
  assert.deepEqual(readRound(storage, expandedBattle.id)?.round, used)
  assert.equal(validateRound({ ...used, flare: { ...used.flare, readyAt: 40 } }, flareBattle), null)
})

test('an older late-chapter save keeps its enemy table even after being written in the new format', () => {
  const prior = findCampaignLevel(12, 1)!
  const current = findCampaignLevel(12)!
  const replaced = prior.spawns.findIndex(({ tick }) => tick === 57 * 20)
  let snapshot: Round | undefined
  simulate(prior, chapterOrders(prior, true), (round) => {
    if (round.tick === prior.spawns[replaced].tick) snapshot = round
  })
  assert.ok(snapshot)
  assert.equal(snapshot.enemies.find(({ id }) => id === replaced)?.kind, 'tank')
  assert.equal(current.spawns[replaced].kind, 'acid')
  assert.equal(validateRound(snapshot, current), null)
  const storage = memoryStorage()
  storage.setSetting('round:12', JSON.parse(JSON.stringify({ version: 1, round: snapshot, wave: 1, seed: 0 })))
  const restored = readRound(storage, 12)
  assert.ok(restored)
  assert.equal(restored.rules, 1)
  assert.deepEqual(snapshot, restored.round)
  saveRound(storage, 12, restored)
  assert.equal(storage.getSetting('round:12', { version: 0 }).version, 2)
  assert.deepEqual(readRound(storage, 12), restored)
  const resumedLevel = findCampaignLevel(12, restored.rules)!
  assert.deepEqual(step(restored.round, resumedLevel), step(snapshot, prior))
})

test('two expanded five-unit lineups can defend the bridge finale without leaks', () => {
  const economy: Order[] = chapterOrders(expandedBattle, true).map((order) => {
    const [at, lane, col, kind] = order
    if (kind === 'sentry' && at === 0 && lane === 0) return [at, lane, col, 'resin']
    if (kind === 'sentry' && at === 22 && lane === 0) return [at, lane, col, 'bee']
    return order
  })
  const support: Order[] = chapterOrders(expandedBattle, false).map((order) => {
    const [at, lane, col, kind] = order
    if (kind === 'sentry' && at === 0 && lane === 0) return [at, lane, col, 'resin']
    if (kind === 'shield' && lane === 3) return [at, lane, col, 'moth']
    return order
  })
  support.unshift([33, 2, 7, 'root'])
  const plans = [
    { orders: economy, loadout: ['sentry', 'shield', 'lantern', 'resin', 'bee'], newKinds: ['resin', 'bee'] },
    { orders: support, loadout: ['sentry', 'shield', 'resin', 'root', 'moth'], newKinds: ['resin', 'root', 'moth'] },
  ] as const
  for (const { orders, loadout, newKinds } of plans) {
    const deployed = new Set<UnitKind>()
    const round = simulate(expandedBattle, orders, (state) => {
      for (const unit of state.units) deployed.add(unit.kind)
      assert.ok(validateRound(state, expandedBattle), `valid snapshot at tick ${state.tick}`)
    }, loadout)
    assert.equal(round.phase, 'won', loadout.join(', '))
    assert.equal(round.lives, 3, loadout.join(', '))
    for (const kind of newKinds) assert.ok(deployed.has(kind), kind)
  }
})
