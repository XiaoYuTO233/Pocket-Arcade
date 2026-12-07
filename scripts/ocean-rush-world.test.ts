import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixedStep, oceanGeneration as generation, oceanHitboxes, oceanMonster as rules, oceanPhysics as physics, oceanRewards } from '../src/games/ocean-rush/config'
import { createOceanLoop } from '../src/games/ocean-rush/controller'
import { idleOceanInput, newOceanRound, oceanScore } from '../src/games/ocean-rush/engine'
import type { OceanInput, OceanObstacle } from '../src/games/ocean-rush/engine'
import { oceanSound } from '../src/games/ocean-rush/effects'
import { createOceanGenerator, nextOceanSegment } from '../src/games/ocean-rush/generation'
import { advanceOceanMonster, findOceanEscape, newOceanMonster, oceanMonsterStrike } from '../src/games/ocean-rush/monster'
import type { OceanEscape, OceanMonster } from '../src/games/ocean-rush/monster'
import { createOceanRewards, oceanRewardSlots } from '../src/games/ocean-rush/rewards'
import type { OceanPickup } from '../src/games/ocean-rush/rewards'
import { advanceOceanWorld, createOceanWorld } from '../src/games/ocean-rush/world'
import type { OceanEvent } from '../src/games/ocean-rush/world'

const base = newOceanRound(42)
const monster = newOceanMonster()
const pickup = (kind: OceanPickup['kind'], options: Partial<OceanPickup> = {}): OceanPickup =>
  ({ id: 1, kind, x: 0, distance: 0, ...options })

test('coin scoring, empty consumption and full-health recovery use swept contact', () => {
  const round = { ...base, health: 2, speed: 28 }
  const items = [pickup('coin', { distance: 1.05 }), pickup('heart', { id: 2 }), pickup('heart', { id: 3 })]
  const first = advanceOceanWorld(round, idleOceanInput, [], { monster, pickups: items })
  assert.equal(first.round.health, 3)
  assert.equal(first.round.coins, 1)
  assert.equal(oceanScore(first.round), 5)
  assert.deepEqual(first.pickups.map(({ id }) => id), [3])
  const later = advanceOceanWorld(first.round, idleOceanInput, [], first)
  assert.equal(later.round.coins, 1)
  assert.deepEqual(later.pickups.map(({ id }) => id), [3])
})

test('pickup boost starts on the next move, caps the target and expires after exactly two seconds', () => {
  const initial = { ...base, distance: 2500, speed: 22 }
  const waiting = { ...monster, until: 1000 }
  const first = advanceOceanWorld(initial, idleOceanInput, [], { monster: waiting, pickups: [pickup('boost', { distance: 2500 })] })
  assert.equal(first.round.speed, 22)
  assert.equal(first.round.pickupBoostUntil, 1 + oceanRewards.boostTicks)
  const second = advanceOceanWorld(first.round, { ...idleOceanInput, boost: true }, [], first)
  assert.equal(second.round.speed, 22 + physics.boostAcceleration * fixedStep)
  const events: OceanEvent[] = []
  const expiry = first.round.pickupBoostUntil
  const refreshed = advanceOceanWorld({ ...initial, speed: 28, pickupBoostUntil: expiry, tick: expiry - 1 },
    idleOceanInput, [], { monster: waiting, pickups: [pickup('boost', { distance: 2500 })] }, (event) => events.push(event))
  assert.equal(refreshed.round.speed, 28)
  assert.equal(refreshed.round.pickupBoostUntil, expiry + oceanRewards.boostTicks)
  assert.deepEqual(events.map(({ kind }) => kind), ['pickup'])
  const ended = advanceOceanWorld({ ...initial, speed: 28, tick: expiry - 1, pickupBoostUntil: expiry },
    idleOceanInput, [], { monster: waiting, pickups: [] }, (event) => events.push(event))
  assert.equal(ended.round.speed, 28)
  assert.equal(events.at(-1)?.kind, 'boostEnd')
  assert.ok(advanceOceanWorld(ended.round, idleOceanInput, [], ended).round.speed < 28)
})

test('shield stacks to one and protects a same-step pickup before an obstacle collision', () => {
  const buoy: OceanObstacle = { id: 7, kind: 'buoy', x: 0, distance: .9, ...oceanHitboxes.buoy }
  const events: OceanEvent[] = []
  const first = advanceOceanWorld(base, idleOceanInput, [buoy], {
    monster, pickups: [pickup('shield'), pickup('shield', { id: 2 })],
  }, (event) => events.push(event))
  assert.equal(first.round.health, 3)
  assert.equal(first.round.shield, false)
  assert.deepEqual(first.round.hitIds, [7])
  assert.deepEqual(events.map(({ kind }) => kind), ['pickup', 'pickup', 'block'])
  assert.equal(oceanSound(events[2]), 'oceanBlock')
})

test('magnet attracts only in range, respects reef occlusion and refreshes its five-second timer', () => {
  const scene = [pickup('coin', { x: 2 }), pickup('coin', { id: 2, x: 4 })]
  const trigger = advanceOceanWorld(base, idleOceanInput, [], { monster, pickups: [pickup('magnet'), ...scene] })
  assert.equal(trigger.round.magnetUntil, 1 + oceanRewards.magnetTicks)
  assert.deepEqual(trigger.pickups, scene)
  const free = advanceOceanWorld(trigger.round, idleOceanInput, [], trigger)
  assert.ok(free.pickups[0].x < 2)
  assert.equal(free.pickups[1].x, 4)

  const wall: OceanObstacle = { id: 11, kind: 'reef', x: 1, distance: 0, length: .6, width: .2 }
  const blocked = advanceOceanWorld(trigger.round, idleOceanInput, [wall], trigger)
  assert.deepEqual(blocked.pickups, scene)
  const coinAcrossWall = pickup('coin', { x: .65 })
  const narrowWall = { ...wall, x: .58, width: .08 }
  const noTouch = advanceOceanWorld(base, idleOceanInput, [narrowWall], { monster, pickups: [coinAcrossWall] })
  assert.equal(noTouch.round.coins, 0)

  const expiry = trigger.round.magnetUntil
  const events: OceanEvent[] = []
  const refreshed = advanceOceanWorld({ ...base, tick: expiry - 1, magnetUntil: expiry }, idleOceanInput, [],
    { monster, pickups: [pickup('magnet')] }, (event) => events.push(event))
  assert.deepEqual(events.map(({ kind }) => kind), ['pickup'])
  assert.equal(refreshed.round.magnetUntil, expiry + oceanRewards.magnetTicks)
  advanceOceanWorld({ ...base, tick: expiry - 1, magnetUntil: expiry }, idleOceanInput, [],
    { monster, pickups: [] }, (event) => events.push(event))
  assert.equal(events.at(-1)?.kind, 'magnetEnd')
})

test('reward slots preserve stable seeded layouts, obstacle clearance, weighted types and support spacing', () => {
  const counts = { coin: 0, boost: 0, shield: 0, magnet: 0, heart: 0 }
  let offered = 0
  let side = 0
  const segments = 64
  const seeds = 48
  for (let seed = 1; seed <= seeds; seed++) {
    const generator = createOceanGenerator(seed)
    const reward = createOceanRewards(seed)
    const copy = createOceanRewards(seed)
    const opening = oceanRewardSlots(reward, generator.tail)
    assert.equal(opening.length, 4)
    assert.ok(opening.every((item) => item.kind === 'coin' && item.distance > 42 && item.distance < 78))
    let lastSupport: number | undefined
    for (let i = 0; i < segments; i++) {
      const segment = nextOceanSegment(generator)
      const slots = oceanRewardSlots(reward, segment)
      assert.deepEqual(oceanRewardSlots(copy, segment), slots)
      if (!slots.length) continue
      const { kind, distance } = slots[0]
      offered++
      counts[kind]++
      if (slots[0].x !== segment.targetX) side++
      assert.ok(slots.every((item) => item.kind === kind && item.distance > segment.start && item.distance < segment.end))
      assert.ok(kind === 'coin' ? slots.length >= 3 && slots.length <= 5 : slots.length === 1)
      if (kind === 'shield' || kind === 'heart') {
        if (lastSupport !== undefined) assert.ok(distance - lastSupport >= oceanRewards.supportSpacing[segment.phase])
        lastSupport = distance
      }
      for (const item of slots) for (const obstacle of segment.obstacles) {
        const envelope = obstacle.kind === 'driftwood' ? physics.driftAmplitude : 0
        assert.ok(Math.abs(item.x - obstacle.x) > obstacle.width / 2 + envelope + .8
          || Math.abs(item.distance - obstacle.distance) > obstacle.length / 2 + .95)
      }
    }
  }
  assert.ok(offered / (segments * seeds) > .6 && offered / (segments * seeds) < .7)
  assert.ok(counts.coin > counts.boost && counts.boost > counts.heart && Object.values(counts).every((count) => count > 30))
  assert.ok(side > offered * .10)
})

test('monster time gates and stages lock the attack band until the cooldown begins', () => {
  const player = { ...base, distance: 239.99, speed: 13, x: 6, tick: 1000 }
  assert.equal(advanceOceanMonster(monster, player, 0, []).phase, 'waiting')
  const arrival = advanceOceanMonster(monster, { ...player, distance: 240 }, 0, [])
  assert.equal(arrival.phase, 'arrival')
  assert.equal(arrival.gap, 14)
  assert.equal(arrival.until, arrival.since + 72)
  const chase = advanceOceanMonster(arrival, { ...player, distance: 242, tick: arrival.until }, 0, [])
  assert.equal(chase.phase, 'chase')
  const fast = advanceOceanMonster(chase, { ...player, speed: 28, distance: 242, tick: chase.since + 1 }, 0, [])
  assert.ok(fast.gap > chase.gap)
  const slower = advanceOceanMonster(chase, { ...player, speed: 8, distance: 242, tick: chase.since + 1 }, 0, [])
  assert.ok(slower.gap < chase.gap)
  const warning = advanceOceanMonster({ ...chase, gap: 4 }, { ...player, distance: 252, tick: chase.since + 1 }, 0, [])
  assert.equal(warning.phase, 'warning')
  assert.equal(warning.x, 6)
  assert.ok(warning.until - warning.since >= 180)
  const lunge = advanceOceanMonster(warning, { ...player, x: -12, distance: 268, tick: warning.until }, 0, [])
  assert.deepEqual(oceanMonsterStrike(lunge), { id: -1, x: 6, width: 4 })
  assert.equal(lunge.until, warning.until + 44)
  const leaving = advanceOceanMonster(lunge, { ...player, x: -10, distance: 700, tick: lunge.until }, 0, [])
  assert.equal(oceanMonsterStrike(leaving), undefined)
  const waiting = advanceOceanMonster(leaving, { ...player, distance: 701, tick: leaving.until }, 0, [])
  assert.equal(waiting.phase, 'waiting')
  assert.equal(waiting.until - leaving.until, 2880)
})

test('escape replays reaction and wall collisions, suppressing a boxed-in monster attack', () => {
  const player = { ...base, distance: 280, x: 15.55, lateralSpeed: -9, speed: 18, height: .8, verticalSpeed: 2 }
  const escape = findOceanEscape(player, 1, [])
  assert.ok(escape)
  assert.equal(escape.steer, -1)
  const wall: OceanObstacle = { id: 1, kind: 'reef', x: 0, distance: 299, width: 32, length: 3 }
  assert.equal(findOceanEscape(player, 1, [wall]), undefined)
  const chase: OceanMonster = { ...monster, phase: 'chase', serial: 1, x: player.x, gap: 4, until: 10 }
  const blocked = advanceOceanMonster(chase, { ...player, tick: 1, speed: 8 }, 1, [wall])
  assert.equal(blocked.phase, 'chase')
  assert.equal(blocked.retryAt, 1 + rules.retryTicks)
  const timedOut = advanceOceanMonster(blocked, { ...player, tick: 10 }, 1, [wall])
  assert.equal(timedOut.phase, 'leave')
})

test('the lunge respects locked width, hits in the air and shares shield and one-hit rules', () => {
  const lunge: OceanMonster = { ...monster, phase: 'lunge', serial: 2, x: 0, until: 44 }
  const air = { ...base, height: .9 }
  const hit = advanceOceanWorld(air, idleOceanInput, [], { monster: lunge, pickups: [] })
  assert.equal(hit.round.health, 2)
  assert.deepEqual(hit.round.hitIds, [-2])
  const repeat = advanceOceanWorld({ ...hit.round, invulnerableUntil: 0 }, idleOceanInput, [], hit)
  assert.equal(repeat.round.health, 2)
  const outside = advanceOceanWorld({ ...air, x: 2.451 }, idleOceanInput, [], { monster: lunge, pickups: [] })
  assert.equal(outside.round.health, 3)
  const shielded = advanceOceanWorld(air, idleOceanInput, [], { monster: lunge, pickups: [pickup('shield')] })
  assert.equal(shielded.round.shield, false)
  assert.equal(shielded.round.health, 3)
})

test('world course and effects replay identically under 30 and 120 Hz frame scheduling', () => {
  function play(hz: number) {
    const events: OceanEvent[] = []
    const world = createOceanWorld(45, (event) => events.push(event))
    const loop = createOceanLoop(base, world.step)
    for (let i = 0; i <= 20 * hz; i++) loop.frame(i * 1000 / hz, () => idleOceanInput)
    return { round: loop.round, monster: world.monster, pickups: world.pickups, events }
  }
  const run = play(120)
  assert.ok(run.round.coins >= 4)
  assert.ok(run.events.some((event) => event.kind === 'pickup' && event.reward === 'coin'))
  assert.deepEqual(play(30), run)
})

test('seeded stable and novice profiles exercise rewards and monster pressure after a safe tutorial', () => {
  const summaries = []
  for (const stable of [true, false]) {
    const counts = { obstacle: 0, monster: 0, warnings: 0, coins: 0, boost: 0, shield: 0, heart: 0, magnet: 0 }
    const distances: number[] = []
    let fallback = 0
    let segmentCount = 0
    for (let seed = 1; seed <= 12; seed++) {
      let steer = 0
      let plan: OceanEscape | undefined
      let warningStart = 0
      let hazardInTutorial = false
      let latestSegment = -1
      const world = createOceanWorld(seed, (event) => {
        if (event.kind === 'hit' || event.kind === 'block') counts[event.source]++
        if (event.kind === 'hit' && event.distance <= generation.openingLength) hazardInTutorial = true
        if (event.kind === 'monsterWarning') counts.warnings++
        if (event.kind === 'pickup') {
          const key = event.reward === 'coin' ? 'coins' : event.reward
          counts[key]++
        }
      })
      let round = newOceanRound(seed)
      while (round.health > 0 && round.distance < 1600) {
        const enemy = world.monster
        if (stable && enemy.phase === 'warning' && enemy.since !== warningStart) {
          warningStart = enemy.since
          plan = findOceanEscape(round, steer, world.obstacles)
          assert.ok(plan)
        }
        const reaction = Math.round(generation.reactionSeconds / fixedStep)
        const elapsed = round.tick - warningStart - reaction
        const dodging = plan !== undefined && elapsed < plan.warningTicks + rules.lungeTicks
        if (plan && dodging && elapsed >= 0) {
          steer = elapsed < plan.steeringTicks ? plan.steer : 0
        } else if (!dodging && round.tick % (stable ? generation.decisionTicks : generation.decisionTicks * 2) === 0) {
          plan = undefined
          const decisionDistance = round.distance - (stable ? 0 : 8)
          const target = world.segments.find((segment) => segment.end > decisionDistance)?.targetX ?? 0
          const stop = round.x + round.lateralSpeed * Math.abs(round.lateralSpeed) / (2 * physics.lateralBraking)
          const delta = target - stop
          const deadZone = stable ? .65 : 2.9
          steer = Math.abs(delta) <= deadZone ? 0 : Math.sign(delta)
        }
        const input: OceanInput = { ...idleOceanInput, steer, boost: !stable && !dodging && round.tick % 1380 === 120 }
        round = world.step(round, input)
        for (const segment of world.segments) if (segment.index > latestSegment) {
          latestSegment = segment.index
          segmentCount++
          if (segment.fallback) fallback++
        }
      }
      assert.equal(hazardInTutorial, false, `seed ${seed}`)
      distances.push(Math.floor(round.distance))
    }
    assert.ok(fallback / segmentCount < .05)
    distances.sort((a, b) => a - b)
    summaries.push({ profile: stable ? 'stable' : 'novice', counts, fallback, segmentCount,
      reachedLimit: distances.filter((distance) => distance >= 1600).length,
      shortest: distances[0], median: (distances[5] + distances[6]) / 2, longest: distances[11],
      obstacleContactsPerKm: +(1000 * counts.obstacle / distances.reduce((sum, value) => sum + value, 0)).toFixed(2),
      monsterHitRate: counts.warnings ? +(counts.monster / counts.warnings).toFixed(3) : 0 })
  }
  assert.ok(summaries[0].counts.warnings > 0)
  assert.ok(summaries[1].counts.monster > 0)
  assert.ok(summaries[0].median >= summaries[1].median)
  console.log(JSON.stringify(summaries))
})
