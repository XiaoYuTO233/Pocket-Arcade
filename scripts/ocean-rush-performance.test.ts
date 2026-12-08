import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { GameStorage, JsonValue } from '../src/services/storage'
import { createOceanLoop } from '../src/games/ocean-rush/controller'
import { keepOceanHitIds, newOceanRound } from '../src/games/ocean-rush/engine'
import { createOceanQuality } from '../src/games/ocean-rush/quality'
import { readOceanCheckpoint, reserveOceanRound, saveOceanCheckpoint } from '../src/games/ocean-rush/storage'
import { createOceanWorld } from '../src/games/ocean-rush/world'
import type { OceanEvent } from '../src/games/ocean-rush/world'
import { createOceanPilot } from './ocean-rush-pilot'

test('quality reduces after sustained slow frames and recovers one tier at a time', () => {
  const quality = createOceanQuality()
  let time = 0
  quality.observe(time)
  for (let i = 0; i < 20; i++) quality.observe(time += 1000 / 30)
  assert.equal(quality.level, 'full')
  for (let i = 0; i < 7; i++) quality.observe(time += 1000 / 30)
  assert.equal(quality.level, 'balanced')
  for (let i = 0; i < 25; i++) quality.observe(time += 1000 / 30)
  assert.equal(quality.level, 'low')
  for (let i = 0; i < 245; i++) quality.observe(time += 1000 / 60)
  assert.equal(quality.level, 'balanced')
  for (let i = 0; i < 245; i++) quality.observe(time += 1000 / 60)
  assert.equal(quality.level, 'full')
  quality.observe(time += 130)
  assert.equal(quality.level, 'balanced')
  quality.resetClock()
  quality.observe(time += 25_000)
  assert.equal(quality.level, 'balanced')
})

test('15 Hz, 60 Hz and adaptive quality produce identical deterministic rules', () => {
  function play(rate: number) {
    const rows: OceanEvent[] = []
    const world = createOceanWorld(3, (event) => rows.push(event))
    const pilot = createOceanPilot(true)
    const loop = createOceanLoop(newOceanRound(3), world.step)
    const quality = createOceanQuality()
    for (let frame = 0; frame <= 60 * rate; frame++) {
      const timestamp = frame * 1000 / rate
      quality.observe(timestamp)
      assert.equal(loop.frame(timestamp, () => pilot(loop.round, world)), true)
    }
    return { round: loop.round, state: world.snapshot(), events: rows, quality: quality.level }
  }
  const { quality: high, ...fast } = play(60)
  const { quality: low, ...slow } = play(15)
  assert.equal(high, 'full')
  assert.equal(low, 'low')
  assert.ok(fast.round.distance > 600)
  assert.ok(fast.events.some(({ kind }) => kind === 'monsterWarning'))
  assert.deepEqual(slow, fast)
})

test('hit history only retains live objects and the current encounter', () => {
  const scene = [{ id: 7, kind: 'buoy' as const, length: 1, width: 1, distance: 20, x: 0 }]
  assert.deepEqual(keepOceanHitIds([4, 7, -1, -2], scene, 2), [7, -2])
  const retained = [7, -2]
  assert.equal(keepOceanHitIds(retained, scene, 2), retained)
  const world = createOceanWorld(3)
  const round = { ...newOceanRound(3), distance: 1, tick: 70, hitIds: [222, -4] }
  assert.deepEqual(world.step(round, createOceanPilot(true)(round, world)).hitIds, [])
})

test('twelve seeded runs measure 15-minute retention, collisions and checkpoint continuity at top difficulty', () => {
  const maxTicks = 15 * 60 * 120
  const peak = { hazards: 0, pickups: 0, segments: 0, hitIds: 0, snapshotBytes: 0 }
  let survivors = 0
  let totalWarnings = 0
  let impacts = 0
  let actualHits = 0
  let pickups = 0
  let minutes = 0
  const distance: number[] = []

  for (let seed = 1; seed <= 12; seed++) {
    const pilot = createOceanPilot(true)
    const observe = (event: OceanEvent) => {
      if (event.kind === 'monsterWarning') totalWarnings++
      if (event.kind === 'block' || event.kind === 'hit') impacts++
      if (event.kind === 'hit') actualHits++
      if (event.kind === 'pickup') pickups++
    }
    let world = createOceanWorld(seed, observe)
    let round = newOceanRound(seed)
    const stored = new Map<string, JsonValue>()
    const storage: GameStorage = {
      getHighScore: () => 0, saveHighScore: (n) => n, getCompletedLevels: () => [], completeLevel: () => [],
      getSetting: (key, fallback) => structuredClone(stored.get(key) ?? fallback) as typeof fallback,
      setSetting: (key, value) => { stored.set(key, structuredClone(value)) },
    }
    const roundSeq = reserveOceanRound(storage)
    while (round.health > 0 && round.tick < maxTicks) {
      round = world.step(round, pilot(round, world))
      if (round.health === 0 || round.tick % 120 === 0) {
        peak.hazards = Math.max(peak.hazards, world.obstacles.length)
        peak.pickups = Math.max(peak.pickups, world.pickups.length)
        peak.segments = Math.max(peak.segments, world.segments.length)
        peak.hitIds = Math.max(peak.hitIds, round.hitIds.length)
      }
      if (round.health > 0 && round.tick % 36000 === 0) {
        const snapshot = world.snapshot()
        saveOceanCheckpoint(storage, { roundSeq, round, world: snapshot })
        peak.snapshotBytes = Math.max(peak.snapshotBytes, new TextEncoder().encode(JSON.stringify(stored.get('endless.round'))).length)
        const saved = readOceanCheckpoint(storage)
        assert.ok(saved, `seed ${seed}, tick ${round.tick}`)
        assert.deepEqual(saved, { roundSeq, round, world: snapshot })
        world = createOceanWorld(saved.round.seed, observe, saved.world)
        round = saved.round
      }
    }
    if (round.tick === maxTicks) survivors++
    minutes += round.tick / (60 * 120)
    distance.push(Math.floor(round.distance))
  }
  assert.ok(survivors >= 1)
  assert.ok(totalWarnings > 0 && impacts >= actualHits && pickups > 0)
  assert.ok(peak.segments <= 6 && peak.hazards <= 120 && peak.pickups <= 30 && peak.hitIds <= 12)
  assert.ok(peak.snapshotBytes > 0 && peak.snapshotBytes < 64 * 1024)
  console.log(JSON.stringify({ seeds: 12, survivors, distance, totalWarnings, impacts, actualHits, pickups,
    simulatedMinutes: Number(minutes.toFixed(2)), peak }))
})
