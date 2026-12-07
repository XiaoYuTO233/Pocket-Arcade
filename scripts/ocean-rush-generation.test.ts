import assert from 'node:assert/strict'
import { test } from 'node:test'
import { oceanCruiseSpeed, oceanGeneration as rules, oceanPhysics as physics } from '../src/games/ocean-rush/config'
import { createOceanLoop } from '../src/games/ocean-rush/controller'
import { idleOceanInput, newOceanRound, stepOcean } from '../src/games/ocean-rush/engine'
import type { OceanRound } from '../src/games/ocean-rush/engine'
import { createOceanCourse, createOceanGenerator, nextOceanSegment, oceanPhase, oceanWarningTime,
  obstacleWarningAt, validateOceanLayout } from '../src/games/ocean-rush/generation'
import type { OceanGenerator, OceanSegment } from '../src/games/ocean-rush/generation'
import { beginOceanRoute, replayOceanSegment } from '../src/games/ocean-rush/route'
import type { OceanRouteState } from '../src/games/ocean-rush/route'

function context(generator: OceanGenerator, segment: OceanSegment, initial: OceanRouteState) {
  return { seed: generator.seed, phase: segment.phase, segment, initial }
}

function traceCourse(seed: number, phase: number | undefined, count: number, round: OceanRound, steer: -1 | 0 | 1, fastest: boolean) {
  const generator = createOceanGenerator(seed, phase)
  let initial = beginOceanRoute(round, steer)
  const check = (segment: OceanSegment) => {
    const actions: [number, number][] = []
    const replay = replayOceanSegment(initial, segment, fastest, (tick, steer) => actions.push([tick, steer]))
    if (!replay.exit) assert.fail(JSON.stringify({ ...context(generator, segment, initial), actions, final: replay.failure }))
    assert.equal(replay.exit.round.health, physics.maxHealth)
    initial = replay.exit
  }
  check(generator.tail)
  for (let i = 0; i < count; i++) check(nextOceanSegment(generator))
  return initial.round.distance
}

test('the same seed and phase serialize and restore to precisely the same layouts', () => {
  const first = createOceanGenerator(17, 3)
  const otherSeed = createOceanGenerator(18, 3)
  for (let index = 0; index < 10; index++) nextOceanSegment(first)
  const restored: OceanGenerator = JSON.parse(JSON.stringify(first))
  assert.deepEqual(restored, first)
  for (let index = 0; index < 32; index++) {
    const segment = nextOceanSegment(first)
    assert.deepEqual(nextOceanSegment(restored), segment)
    assert.notDeepEqual(nextOceanSegment(otherSeed).obstacles, segment.obstacles)
  }
  assert.notDeepEqual(nextOceanSegment(createOceanGenerator(0)), nextOceanSegment(createOceanGenerator(1)))
})

test('rejects a sealed waterway, unsafe warning, drift overlap and incompatible segment boundaries', () => {
  const parent = createOceanGenerator(1).tail
  const start = parent.end
  const left = { id: 10, kind: 'reef' as const, x: -8, distance: start + 15, width: 16, length: 4 }
  const right = { ...left, id: 11, x: 8 }
  const sealed: OceanSegment = {
    index: 1, phase: 0, start, end: start + 48, fromX: 0, targetX: 0, fallback: false,
    obstacles: [left, right].map((item) => ({ ...item, warningAt: obstacleWarningAt(item, 1.75) })),
  }
  assert.equal(validateOceanLayout(sealed, parent), false)
  const initial = beginOceanRoute({ ...newOceanRound(1), distance: start, speed: 28 })
  assert.ok(replayOceanSegment(initial, sealed, true).failure)
  const clearRock = { ...right, x: 8, width: 4 }
  const ordinary = { ...clearRock, warningAt: obstacleWarningAt(clearRock, 1.35) }
  assert.equal(validateOceanLayout({ ...sealed, obstacles: [ordinary] }, parent), true)
  assert.equal(validateOceanLayout({ ...sealed, obstacles: [{ ...ordinary, warningAt: ordinary.warningAt + .1 }] }, parent), false)
  const wood = { ...clearRock, id: 12, kind: 'driftwood' as const, x: 11.9, width: 2.4, phase: Math.PI }
  assert.equal(validateOceanLayout({
    ...sealed,
    obstacles: [clearRock, wood].map((item) => ({ ...item, warningAt: obstacleWarningAt(item, 1.75) })),
  }, parent), false)
  assert.equal(validateOceanLayout({ ...sealed, start: start + 1, obstacles: [] }, parent), false)
  assert.equal(validateOceanLayout({ ...sealed, fromX: 6, targetX: 6, obstacles: [] }, parent), false)
})

test('route honors the reaction budget and needs no pickup, shield or invulnerability', () => {
  const round = { ...newOceanRound(7), shield: true, invulnerableUntil: 999, lateralSpeed: 9 }
  const start = beginOceanRoute(round, 1)
  assert.equal(start.round.shield, false)
  assert.equal(start.round.invulnerableUntil, 0)
  const ticks: number[] = []
  const segment = createOceanGenerator(7, 2).tail
  const replay = replayOceanSegment({ ...start, round: { ...start.round, distance: segment.start } }, segment, true,
    (tick) => ticks.push(tick))
  assert.ok(replay.exit)
  assert.equal(ticks[0], 72)
  assert.ok(ticks.every((tick, index) => tick === 72 + index * 12))
})

test('replays continuous routes from both edges, airborne and recovering across the four speed profiles', () => {
  const edge = (physics.waterWidth - physics.playerWidth) / 2
  const entrances: { pose: Partial<OceanRound>; steer: -1 | 0 | 1 }[] = [
    { pose: {}, steer: 0 },
    { pose: { x: edge, lateralSpeed: 9 }, steer: 1 },
    { pose: { x: edge, lateralSpeed: -9 }, steer: -1 },
    { pose: { x: -edge, lateralSpeed: -9 }, steer: -1 },
    { pose: { x: -edge, lateralSpeed: 9 }, steer: 1 },
    { pose: { height: .85, verticalSpeed: 1.2, lateralSpeed: -4 }, steer: 0 },
    { pose: { jumpReadyAt: 24, lateralSpeed: 4 }, steer: 0 },
  ]
  for (const [phase, { start }] of rules.phases.entries()) {
    const cruise = oceanCruiseSpeed(start)
    const profiles = [
      { speed: cruise, fastest: false, pickupBoostUntil: 0 },
      { speed: 28, fastest: true, pickupBoostUntil: 0 },
      { speed: 5, fastest: false, pickupBoostUntil: 0 },
      { speed: Math.min(28, cruise + 6), fastest: false, pickupBoostUntil: 100 },
    ]
    for (const { pose, steer } of entrances) {
      for (const { fastest, ...speed } of profiles) {
        const round = { ...newOceanRound(127), distance: start, ...pose, ...speed }
        assert.ok(traceCourse(127, phase, 5, round, steer, fastest) > start + 300)
      }
    }
  }
})

test('a live course crosses each stage at its boundary and keeps published hazards unchanged', () => {
  const generator = createOceanGenerator(99)
  const seen = new Set<number>()
  const kinds = new Set<string>()
  let previous = generator.tail
  assert.ok(previous.obstacles.every((item) => item.distance - item.length / 2 > 36))
  for (let index = 0; index < 72; index++) {
    const next = nextOceanSegment(generator)
    assert.equal(next.phase, oceanPhase(next.start))
    assert.ok(validateOceanLayout(next, previous))
    seen.add(next.start)
    for (const item of next.obstacles) kinds.add(item.kind)
    previous = next
  }
  for (const stage of rules.phases.slice(1)) assert.ok(seen.has(stage.start))
  assert.equal(kinds.size, 5)
  const entry = newOceanRound(99)
  assert.ok(traceCourse(99, undefined, 50, entry, 0, false) > 2500)

  const course = createOceanCourse(99)
  assert.equal(course.update(1), course.update(2))
  const published = course.obstacles.slice()
  course.update(40)
  for (const item of published) assert.equal(course.obstacles.find(({ id }) => id === item.id), item)
  course.update(420)
  assert.ok(course.obstacles.length < 110)
  assert.ok(course.obstacles.every((item) => item.distance + item.length / 2 > 410))
  assert.ok(course.obstacles.every((item) => item.distance < 420 + rules.lookahead + 64))
})

test('the live procedural course is independent of display frame timing', () => {
  function play(hz: number) {
    const course = createOceanCourse(127)
    const loop = createOceanLoop(newOceanRound(127), (round, input) => stepOcean(round, input, course.update(round.distance)))
    for (let i = 0; i <= 15 * hz; i++) {
      loop.frame(i * 1000 / hz, (tick) => ({ ...idleOceanInput, jump: tick === 880, boost: tick === 100 }))
    }
    return { round: loop.round, obstacles: course.obstacles }
  }
  assert.deepEqual(play(30), play(120))
})

const full = process.argv.includes('--full')
const requestedPhase = process.env.OCEAN_TEST_PHASE
const seedCount = full ? 1024 : 64
const segmentCount = full ? 64 : 32
for (let phase = 0; phase < rules.phases.length; phase++) {
  if (requestedPhase !== undefined && phase !== Number(requestedPhase)) continue
  test(`phase ${phase + 1} certifies ${seedCount} seeds × ${segmentCount} segments`, () => {
    let fallback = 0
    let shifts = 0
    let maxWarning = 0
    let hazards = 0
    let minRouteMeters = Infinity
    for (let seed = 1; seed <= seedCount; seed++) {
      const generator = createOceanGenerator(seed, phase)
      // A separate replay starts from the opening exit and follows the published chain.
      let { tail: previous, witness: initial } = generator
      const startDistance = initial.round.distance
      for (let index = 0; index < segmentCount; index++) {
        const segment = nextOceanSegment(generator)
        if (!validateOceanLayout(segment, previous)) assert.fail(JSON.stringify(context(generator, segment, initial)))
        const replay = replayOceanSegment(initial, segment, true)
        if (!replay.exit) {
          const actions: [number, number][] = []
          replayOceanSegment(initial, segment, true, (tick, steer) => actions.push([tick, steer]))
          assert.fail(JSON.stringify({ ...context(generator, segment, initial), actions, final: replay.failure }))
        }
        initial = replay.exit
        previous = segment
        if (segment.fallback) fallback++
        if (segment.fromX !== segment.targetX) shifts++
        hazards += segment.obstacles.length
        for (const item of segment.obstacles) maxWarning = Math.max(maxWarning, oceanWarningTime(item))
      }
      minRouteMeters = Math.min(minRouteMeters, initial.round.distance - startDistance)
    }
    const accepted = seedCount * segmentCount
    assert.ok(fallback / accepted < .05, `${fallback} fallback segments in ${accepted}`)
    assert.ok(shifts / accepted > .25, `Only ${shifts} transitions in ${accepted}`)
    assert.ok(hazards > accepted * 3)
    console.log(JSON.stringify({ phase: phase + 1, accepted, fallback, shifts, hazards, maxWarning, certifiedHits: 0, minRouteMeters }))
  })
}
