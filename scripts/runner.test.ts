import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  acceleration, advanceRunner, archClearance, archHeight, duckHeight, fixedStep,
  jumpDuration, jumpRunner, jumpVelocity, landingRecovery, maxFrameDelta,
  maxSpeed, minimumRunway, newRunnerRound, pauseRunner, playerWidth, playerX,
  reactionTime, resumeRunner, runnerMetersFromScore, setRunnerDuck, startRunner, startSpeed,
  steamActiveDistance, steamWarningDistance, worldWidth,
} from '../src/games/runner/engine'
import type { Obstacle, ObstacleKind, RunnerRound } from '../src/games/runner/engine'

function emptyRun(seed = 123): RunnerRound {
  return { ...startRunner(newRunnerRound(seed)), nextObstacleDistance: Infinity }
}

function atMaxSpeed(round: RunnerRound): RunnerRound {
  const ticks = Math.ceil((maxSpeed - startSpeed) / acceleration / fixedStep)
  return { ...round, ticks, elapsed: ticks * fixedStep, speed: maxSpeed }
}

function obstacle(kind: ObstacleKind, x: number, width?: number): Obstacle {
  const heights = { rock: 48, gap: 0, arch: archHeight, steam: 72 }
  const widths = { rock: 56, gap: 108, arch: 86, steam: 50 }
  return {
    id: 1, kind, x, width: width ?? widths[kind], height: heights[kind],
    steamWarning: kind === 'steam', steamActive: false,
  }
}

function advanceFor(round: RunnerRound, seconds: number, rate = 60) {
  let next = round
  for (let frame = 0; frame < Math.round(seconds * rate); frame++) next = advanceRunner(next, 1 / rate)
  return next
}

function withoutAccumulator(round: RunnerRound) {
  const { accumulator: _accumulator, ...comparable } = round
  return comparable
}

test('displayed metres grow at a plausible rate and consistently rescale saved score units', () => {
  assert.equal(runnerMetersFromScore(advanceFor(emptyRun(), 1).score), 2)
  assert.equal(runnerMetersFromScore(advanceFor(emptyRun(), 10).score), 25)
  assert.equal(runnerMetersFromScore(advanceFor(emptyRun(), 30).score), 84)
  assert.equal(runnerMetersFromScore(advanceFor(emptyRun(), 35).score), 101)
  assert.equal(runnerMetersFromScore(999), 99)
  assert.equal(runnerMetersFromScore(1000), 100)
  assert.equal(runnerMetersFromScore(720), 72)
})

test('ready, start, pause, resume and new-round transitions preserve or reset the correct state', () => {
  const ready = newRunnerRound(42)
  assert.equal(ready.phase, 'ready')
  assert.equal(advanceRunner(ready, .1), ready)
  let round = advanceFor(startRunner(ready), .5)
  round = setRunnerDuck(round, true)
  const paused = pauseRunner(round)
  assert.equal(paused.phase, 'paused')
  assert.equal(paused.player.duckHeld, false)
  assert.equal(paused.player.ducking, true)
  assert.equal(paused.distance, round.distance)
  assert.equal(advanceRunner(paused, 20), paused)
  assert.equal(jumpRunner(paused), paused)
  const resumed = advanceRunner(resumeRunner(paused), fixedStep)
  assert.ok(resumed.distance > round.distance)
  assert.deepEqual(newRunnerRound(42), ready)
  assert.equal(ready.distance, 0)
})

test('jump follows a complete arc, ignores airborne re-triggering and does not automatically repeat', () => {
  const initial = emptyRun()
  const jumping = jumpRunner(initial)
  assert.equal(jumping.player.velocity, jumpVelocity)
  assert.equal(initial.player.velocity, 0)
  const airborne = advanceFor(jumping, .2)
  assert.ok(airborne.player.height > 80)
  assert.equal(jumpRunner(airborne), airborne)
  const landing = advanceFor(airborne, 1)
  assert.equal(landing.player.height, 0)
  assert.equal(landing.player.velocity, 0)
  assert.equal(advanceFor(landing, .5).player.height, 0)
  assert.equal(jumpRunner(landing).player.velocity, jumpVelocity)

  const duckJump = jumpRunner(setRunnerDuck(emptyRun(), true))
  assert.equal(duckJump.player.ducking, false)
  const duckLanding = advanceFor(duckJump, 1)
  assert.equal(duckLanding.player.ducking, true)
  assert.equal(setRunnerDuck(duckLanding, false).player.ducking, false)
})

test('rocks, the widest gaps and active steam can be cleared with one jump at every supported speed', () => {
  for (const speed of [startSpeed, 300, maxSpeed]) {
    for (const kind of ['rock', 'gap', 'steam'] as const) {
      const ticks = Math.ceil((speed - startSpeed) / acceleration / fixedStep)
      const round: RunnerRound = {
        ...emptyRun(), ticks, elapsed: ticks * fixedStep, speed,
        obstacles: [obstacle(kind, playerX + speed * .18 + playerWidth)],
      }
      const result = advanceFor(jumpRunner(round), 1.2)
      assert.equal(result.phase, 'playing', `${kind} at speed ${speed}: ${result.lostReason}`)
      assert.equal(result.player.height, 0)
      assert.ok(result.obstacles.length === 0 || result.obstacles[0].x + result.obstacles[0].width < playerX)
    }
  }
})

test('standing and ducking have distinct collision boxes, and ducking cannot cross gaps', () => {
  const arch = { ...emptyRun(), obstacles: [obstacle('arch', playerX + 65)] }
  assert.equal(advanceFor(arch, 1).phase, 'lost')
  assert.match(advanceFor(arch, 1).lostReason!, /石拱/)
  assert.equal(advanceFor(setRunnerDuck(arch, true), 1).phase, 'playing')
  assert.ok(duckHeight < archClearance)
  assert.equal(advanceFor(jumpRunner(arch), 1).phase, 'lost')

  const apexArch = {
    ...emptyRun(),
    player: { height: 125, velocity: 0, ducking: false, duckHeld: false },
    obstacles: [obstacle('arch', playerX)],
  }
  assert.equal(advanceRunner(apexArch, fixedStep).phase, 'lost')
  for (const kind of ['rock', 'gap'] as const) {
    const round = { ...emptyRun(), obstacles: [obstacle(kind, playerX + 65)] }
    const result = advanceFor(setRunnerDuck(round, true), 1)
    assert.equal(result.phase, 'lost')
    assert.match(result.lostReason!, kind === 'gap' ? /裂缝/ : /岩块/)
  }
})

test('steam gives an observable warning, then activates while still far enough away to react', () => {
  let round = atMaxSpeed(emptyRun())
  round.obstacles = [obstacle('steam', playerX + 500)]
  round = advanceRunner(round, fixedStep)
  assert.equal(round.obstacles[0].steamWarning, true)
  assert.equal(round.obstacles[0].steamActive, false)
  round = advanceFor(round, .5)
  assert.equal(round.obstacles[0].steamWarning, false)
  assert.equal(round.obstacles[0].steamActive, true)
  assert.ok(round.obstacles[0].x > playerX + 200)
  assert.ok((Math.min(steamWarningDistance, worldWidth - playerX) - steamActiveDistance) / maxSpeed >= reactionTime)
  assert.ok(steamActiveDistance / maxSpeed >= jumpDuration)
  const collision = advanceFor(round, 1)
  assert.equal(collision.phase, 'lost')
  assert.match(collision.lostReason!, /蒸汽/)
})

test('simulation is independent of 30, 60 and 144 Hz rendering and bounds delayed frames', () => {
  const initial = jumpRunner(emptyRun())
  const at30 = advanceFor(initial, 10, 30)
  const at60 = advanceFor(initial, 10, 60)
  const at144 = advanceFor(initial, 10, 144)
  assert.deepEqual(withoutAccumulator(at30), withoutAccumulator(at60))
  assert.deepEqual(withoutAccumulator(at60), withoutAccumulator(at144))
  assert.equal(at60.ticks, 1200)
  const normal = startRunner(newRunnerRound(725))
  assert.deepEqual(withoutAccumulator(advanceFor(normal, 5, 30)), withoutAccumulator(advanceFor(normal, 5, 144)))
  const delayed = advanceRunner(initial, 100)
  assert.ok(delayed.elapsed <= maxFrameDelta + fixedStep)
  assert.equal(delayed.ticks, 30)
  for (const delta of [0, -1, Infinity, NaN]) assert.equal(advanceRunner(initial, delta), initial)
  const input = structuredClone(normal)
  advanceRunner(normal, .1)
  assert.deepEqual(normal, input)
})

test('distance drives score and difficulty, while speed stops increasing at its cap', () => {
  const early = advanceFor(emptyRun(), 10)
  const late = advanceFor(emptyRun(), 100)
  assert.ok(early.speed > startSpeed && early.speed < maxSpeed)
  assert.equal(late.speed, maxSpeed)
  assert.equal(late.score, Math.floor(late.distance / 10))
  assert.ok(late.score > early.score)
})

test('releasing duck or pausing beneath an arch preserves head clearance until the ceiling passes', () => {
  let round = setRunnerDuck(emptyRun(), true)
  round = { ...round, obstacles: [obstacle('arch', playerX - 12)] }
  round = advanceRunner(round, fixedStep)
  assert.equal(round.phase, 'playing')
  const released = setRunnerDuck(round, false)
  assert.equal(released.player.duckHeld, false)
  assert.equal(released.player.ducking, true)
  const paused = pauseRunner(released)
  assert.equal(paused.player.ducking, true)
  assert.equal(paused.player.duckHeld, false)
  const resumed = advanceRunner(resumeRunner(paused), fixedStep)
  assert.equal(resumed.phase, 'playing')
  assert.equal(resumed.player.ducking, true)
  const cleared = advanceFor(resumed, .6)
  assert.equal(cleared.phase, 'playing')
  assert.equal(cleared.player.ducking, false)
  assert.equal(cleared.player.duckHeld, false)

  const pausedWhileHeld = pauseRunner(round)
  assert.equal(pausedWhileHeld.player.duckHeld, false)
  assert.equal(pausedWhileHeld.player.ducking, true)
  assert.equal(advanceFor(resumeRunner(pausedWhileHeld), .6).phase, 'playing')
  const outside = setRunnerDuck(setRunnerDuck(emptyRun(), true), false)
  assert.equal(outside.player.ducking, false)
})

function playWithSingleActions(seed: number) {
  let round = startRunner(newRunnerRound(seed))
  const jumped = new Set<number>()
  const generated = new Map<number, { front: number; width: number; kind: ObstacleKind }>()
  const kinds = new Set<ObstacleKind>()
  for (let frame = 0; frame < 120 * 60; frame++) {
    const nearest = round.obstacles.find((item) => item.x + item.width > playerX - 20)
    const needsDuck = nearest?.kind === 'arch' && nearest.x < playerX + round.speed * .3 + 60
    round = setRunnerDuck(round, needsDuck)
    if (nearest && nearest.kind !== 'arch' && !jumped.has(nearest.id) &&
      nearest.x - playerX <= round.speed * .18 + playerWidth && round.player.height === 0) {
      jumped.add(nearest.id)
      round = jumpRunner(round)
    }
    round = advanceRunner(round, 1 / 60)
    assert.equal(round.phase, 'playing', `seed ${seed}, frame ${frame}, obstacle ${nearest?.kind}: ${round.lostReason}`)
    for (const item of round.obstacles) {
      if (generated.has(item.id)) continue
      generated.set(item.id, { front: round.distance + item.x, width: item.width, kind: item.kind })
      kinds.add(item.kind)
    }
  }
  const list = [...generated.values()]
  for (let i = 1; i < list.length; i++) {
    const runway = list[i].front - list[i - 1].front - list[i - 1].width
    assert.ok(runway >= minimumRunway - 1e-6, `seed ${seed}: runway ${runway}`)
    assert.ok(runway / maxSpeed >= jumpDuration + reactionTime + landingRecovery - 1e-6)
  }
  assert.equal(round.speed, maxSpeed)
  return { round, list, kinds }
}

test('seeded courses remain passable through all obstacle combinations and maximum speed', () => {
  const allKinds = new Set<ObstacleKind>()
  for (const seed of [0, 1, 2, 7, 42, 99, 725, 1527, 65535, 0xffffffff]) {
    const result = playWithSingleActions(seed)
    result.kinds.forEach((kind) => allKinds.add(kind))
    assert.ok(result.list.length >= 50)
    assert.ok(result.round.score > 4000)
  }
  assert.equal(allKinds.size, 4)
  assert.deepEqual(playWithSingleActions(123).round, playWithSingleActions(123).round)
  assert.notDeepEqual(playWithSingleActions(123).list, playWithSingleActions(124).list)
})
