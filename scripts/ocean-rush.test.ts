import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixedStep, oceanCruiseSpeed, oceanHitboxes, oceanPhysics as physics } from '../src/games/ocean-rush/config'
import { createOceanLoop, oceanTouchAxis } from '../src/games/ocean-rush/controller'
import { idleOceanInput, newOceanRound, oceanObstacleX, oceanScore, stepOcean } from '../src/games/ocean-rush/engine'
import type { OceanInput, OceanObstacle, OceanRound } from '../src/games/ocean-rush/engine'

function advance(round: OceanRound, ticks: number, input = idleOceanInput, obstacles: readonly OceanObstacle[] = []) {
  for (let i = 0; i < ticks; i++) round = stepOcean(round, input, obstacles)
  return round
}

function approximate(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) < 1e-8, `Expected ${value} to be near ${expected}`)
}

const steerRight = { ...idleOceanInput, steer: 1 }
const jump = { ...idleOceanInput, jump: true }
const boost = { ...idleOceanInput, boost: true }

test('cruise accelerates from launch and follows the continuous distance curve', () => {
  const start = newOceanRound(42)
  assert.equal(start.speed, 8)
  assert.equal(start.health, 3)
  assert.equal(start.shield, false)
  approximate(advance(start, 60).speed, 9.5)
  assert.deepEqual([0, 120, 240, 700, 1500, 2500, 3200].map(oceanCruiseSpeed), [10, 11.5, 13, 16, 20, 22, 22])
  assert.equal(stepOcean({ ...start, speed: 0 }, idleOceanInput, []).speed, 5)
  assert.equal(oceanScore({ ...start, distance: 12.99, coins: 3 }), 27)
})

test('turning uses ground and air acceleration, neutral drag and a body-safe edge', () => {
  const start = newOceanRound(42)
  const ground = advance(start, 24, steerRight)
  approximate(ground.lateralSpeed, 4.4)
  const air = advance(stepOcean(start, { ...jump, steer: 1 }, []), 23, steerRight)
  approximate(air.lateralSpeed, 2.2)
  approximate(advance(ground, 12).lateralSpeed, 2.8)
  assert.equal(advance(ground, 40).lateralSpeed, 0)
  const rightEdge = advance(start, 500, steerRight)
  assert.equal(rightEdge.x, 15.55)
  assert.equal(rightEdge.lateralSpeed, 0)
  const left = { ...idleOceanInput, steer: -1 }
  const towardCenter = stepOcean(rightEdge, left, [])
  assert.ok(towardCenter.x < rightEdge.x)
  assert.equal(advance(start, 500, left).x, -15.55)
  assert.equal(advance(start, 60, steerRight).lateralSpeed, 9)
})

test('jump reaches its ballistic apex then observes a full landing recovery', () => {
  const start = newOceanRound(42)
  const rising = stepOcean(start, jump, [])
  const nearPeak = advance(rising, 44)
  assert.ok(nearPeak.height > 0.96 && nearPeak.height < 0.97)
  assert.deepEqual(stepOcean(nearPeak, jump, []), stepOcean(nearPeak, idleOceanInput, []))
  const landing = advance(nearPeak, 45)
  assert.equal(landing.height, 0)
  assert.equal(landing.verticalSpeed, 0)
  assert.equal(landing.jumpReadyAt, 120)
  const waiting = advance(landing, 29)
  const rejected = stepOcean(waiting, jump, [])
  assert.equal(rejected.height, 0)
  assert.ok(stepOcean(rejected, jump, []).height > 0)
  assert.equal(advance(rejected, 240).height, 0)
})

test('active boost expires and cooldown uses the activation tick', () => {
  const start = { ...newOceanRound(42), distance: 2500, speed: 22 }
  const active = stepOcean(start, boost, [])
  assert.equal(active.activeBoostUntil, 168)
  assert.equal(active.boostReadyAt, 720)
  const peak = advance(active, 167)
  assert.equal(peak.speed, 27)
  const expired = stepOcean(peak, boost, [])
  approximate(expired.speed, 27 - 8 * fixedStep)
  assert.equal(expired.boostReadyAt, 720)
  const ready = advance(expired, 720 - expired.tick)
  assert.equal(ready.speed, 22)
  assert.equal(stepOcean(ready, boost, []).boostReadyAt, 1440)
})

test('the larger boost wins and speed stays within the global limit', () => {
  const start = { ...newOceanRound(42), distance: 2500, speed: 27.99, pickupBoostUntil: 240 }
  const overlap = stepOcean(start, boost, [])
  assert.equal(overlap.speed, physics.maxSpeed)
  assert.equal(overlap.pickupBoostUntil, 240)
  assert.equal(advance(overlap, 239).speed, 28)
  approximate(stepOcean(advance(overlap, 239), idleOceanInput, []).speed, 28 - 8 * fixedStep)
})

test('current adds lateral push and modifies cruise before boost', () => {
  const zone: OceanObstacle = { id: 1, kind: 'current', direction: -1, x: 0, distance: 2500, ...oceanHitboxes.current }
  const start = { ...newOceanRound(42), distance: 2500, speed: 24 }
  const inZone = stepOcean(start, boost, [zone])
  approximate(inZone.speed, 24 - 8 * fixedStep)
  approximate(inZone.lateralSpeed, -5 * fixedStep)
  assert.equal(inZone.health, 3)
  const clear = stepOcean({ ...inZone, x: 9 }, idleOceanInput, [zone])
  assert.ok(clear.speed > inZone.speed)
  assert.equal(clear.lateralSpeed, 0)
  const saturated = stepOcean({ ...start, lateralSpeed: -9 }, { ...idleOceanInput, steer: -1 }, [zone])
  assert.equal(saturated.lateralSpeed, -9)
})

test('a swept corner makes contact even though neither endpoint overlaps both axes', () => {
  const obstacle: OceanObstacle = { id: 1, kind: 'rocks', x: 0, distance: 9.42, width: .02, length: .02 }
  const start = { ...newOceanRound(42), x: -.464, lateralSpeed: 9, distance: 10, speed: 28 }
  const after = stepOcean(start, steerRight, [obstacle])
  assert.equal(after.health, 2)
  assert.deepEqual(after.hitIds, [1])
  const lateralMiss = stepOcean({ ...start, x: -.48 }, steerRight, [obstacle])
  assert.equal(lateralMiss.health, 3)
})

test('low obstacles need clearance throughout the contact window and reefs always block', () => {
  const wood: OceanObstacle = { id: 1, kind: 'driftwood', x: 0, distance: 10, phase: 0, ...oceanHitboxes.driftwood }
  const threshold = { ...newOceanRound(42), distance: 10, height: 0.49, verticalSpeed: 5.2 }
  const insufficient = stepOcean(threshold, idleOceanInput, [wood])
  assert.ok(insufficient.height > .5)
  assert.equal(insufficient.health, 2)
  const descent = stepOcean({ ...threshold, height: .51, verticalSpeed: -4.5 }, idleOceanInput, [wood])
  assert.equal(descent.health, 2)
  const clear = { ...threshold, height: .7, verticalSpeed: 0 }
  assert.equal(stepOcean(clear, idleOceanInput, [wood]).health, 3)
  const reef: OceanObstacle = { id: 2, kind: 'reef', x: 0, distance: 10, ...oceanHitboxes.reef }
  assert.equal(stepOcean(clear, idleOceanInput, [reef]).health, 2)
  approximate(oceanObstacleX(wood, 90), 1.1)
  approximate(oceanObstacleX(wood, 270), -1.1)
})

test('collision order is stable and protection, shield and used IDs obey their boundaries', () => {
  const rock: OceanObstacle = { id: 5, kind: 'rocks', x: 0, distance: 0, width: 2, length: 80 }
  const start = { ...newOceanRound(42), shield: true }
  const shielded = stepOcean(start, idleOceanInput, [rock, { ...rock, id: 3 }])
  assert.equal(shielded.health, 3)
  assert.equal(shielded.shield, false)
  assert.deepEqual(shielded.hitIds, [3])
  assert.equal(shielded.invulnerableUntil, 151)
  approximate(shielded.speed, 8 + 3 * fixedStep)
  const elapsed = advance(shielded, 150, idleOceanInput, [rock])
  assert.equal(elapsed.health, 3)
  const hit = stepOcean(elapsed, idleOceanInput, [rock])
  assert.equal(hit.health, 2)
  approximate(hit.speed, stepOcean(elapsed, idleOceanInput, []).speed * .65)
  assert.equal(advance(hit, 160, idleOceanInput, [rock, { ...rock, id: 3 }]).health, 2)
  const terminal = stepOcean({ ...start, speed: 5, health: 1, shield: false }, idleOceanInput, [rock])
  assert.equal(terminal.health, 0)
  assert.equal(terminal.speed, 5)
  assert.equal(stepOcean(terminal, jump, [rock]), terminal)
})

test('30, 60 and 120 Hz replay the same seeds, per-tick inputs, contacts and scores', () => {
  function replay(hz: number, seed: number) {
    const mixed = Math.imul(seed, 0x9e3779b1) >>> 0
    const phase = mixed / 2 ** 32 * 2 * Math.PI
    const obstacles: OceanObstacle[] = [
      { id: 1, kind: 'driftwood', phase, x: 2.1, distance: 11, ...oceanHitboxes.driftwood },
      { id: 2, kind: 'reef', x: 0, distance: 29, ...oceanHitboxes.reef },
      { id: 3, kind: 'rocks', x: -5, distance: 45, ...oceanHitboxes.rocks },
    ]
    const loop = createOceanLoop(newOceanRound(seed), (round, input) => stepOcean(round, input, obstacles))
    const trace: OceanRound[] = []
    function input(tick: number): OceanInput {
      trace.push(loop.round)
      return {
        steer: tick < 45 ? 1 : tick < 140 ? 0 : tick < 195 ? -1 : 0,
        jump: tick === 70,
        boost: tick === 5,
      }
    }
    for (let i = 0; i <= 4 * hz; i++) assert.equal(loop.frame(i * 1000 / hz, input), true)
    assert.ok(trace.some((state) => state.height > .9))
    assert.ok(loop.round.hitIds.includes(2))
    assert.equal(loop.round.tick, 480)
    return { round: loop.round, trace, score: oceanScore(loop.round) }
  }
  for (const seed of [42, 98765]) {
    const expected = replay(120, seed)
    assert.deepEqual(replay(60, seed), expected)
    assert.deepEqual(replay(30, seed), expected)
  }
})

test('the accumulator bounds each frame and discards time across a pause', () => {
  const loop = createOceanLoop(newOceanRound(42), (round, input) => stepOcean(round, input, []))
  const input = () => steerRight
  loop.frame(0, input)
  loop.frame(100, input)
  assert.equal(loop.round.tick, 12)
  const beforeGap = loop.round
  assert.equal(loop.frame(201, input), false)
  assert.equal(loop.round, beforeGap)
  assert.equal(loop.sample().x, beforeGap.x)
  loop.frame(400, input)
  assert.equal(loop.round.tick, 12)
  loop.frame(413, input)
  assert.equal(loop.round.tick, 13)
  assert.ok(loop.sample().x > beforeGap.x && loop.sample().x < loop.round.x)
  loop.clearClock()
  loop.frame(1500, input)
  assert.equal(loop.round.tick, 13)
})

test('touch steering respects dead zone, sign and the greater full-axis distance', () => {
  assert.equal(oceanTouchAxis(8, 900), 0)
  assert.equal(oceanTouchAxis(-8, 900), 0)
  assert.equal(oceanTouchAxis(58, 900), .5)
  assert.equal(oceanTouchAxis(-28, 300), -.5)
  assert.equal(oceanTouchAxis(200, 900), 1)
})
