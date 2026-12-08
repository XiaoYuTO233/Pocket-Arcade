import { oceanGeneration as rules, oceanHitboxes, oceanPhysics as physics } from './config'
import { newOceanRound } from './engine'
import type { OceanObstacle } from './engine'
import { beginOceanRoute, replayOceanSegment } from './route'
import type { OceanRouteSegment, OceanRouteState } from './route'

const kinds = ['reef', 'buoy', 'driftwood', 'rocks', 'current'] as const
const playerHalfWidth = physics.playerWidth / 2
const playerHalfLength = physics.playerLength / 2
const halfWater = physics.waterWidth / 2

export type OceanHazard = OceanObstacle & { warningAt: number }
export interface OceanSegment extends OceanRouteSegment {
  index: number
  phase: number
  fromX: number
  fallback: boolean
  obstacles: readonly OceanHazard[]
}

export interface OceanGenerator {
  seed: number
  rng: number
  ordinal: number
  fixedPhase?: number
  tail: OceanSegment
  witness: OceanRouteState
}

export function oceanPhase(distance: number) {
  const next = rules.phases.findIndex(({ start }) => start > distance)
  return next === -1 ? rules.phases.length - 1 : Math.max(0, next - 1)
}

function random(generator: OceanGenerator) {
  // The course uses its own serializable 32-bit stream, including seed zero.
  generator.rng = (Math.imul(generator.rng, 1664525) + 1013904223) >>> 0
  return generator.rng / 0x100000000
}

function lateralReach(obstacle: OceanObstacle) {
  return obstacle.width / 2 + (obstacle.kind === 'driftwood' ? physics.driftAmplitude : 0)
}

export function obstacleWarningAt(obstacle: OceanObstacle, seconds: number) {
  return obstacle.distance - obstacle.length / 2 - playerHalfLength - physics.maxSpeed * seconds
}

export function oceanWarningTime(obstacle: OceanHazard) {
  return (obstacle.distance - obstacle.length / 2 - playerHalfLength - obstacle.warningAt) / physics.maxSpeed
}

function withWarning(obstacle: OceanObstacle, seconds: number, latest = Infinity): OceanHazard {
  return { ...obstacle, warningAt: Math.min(obstacleWarningAt(obstacle, seconds), latest) }
}

function complexWarning(obstacle: OceanObstacle, neighbors: readonly OceanObstacle[]) {
  return obstacle.kind === 'current' || obstacle.kind === 'rocks' || obstacle.kind === 'driftwood'
    || neighbors.some((other) => other.id !== obstacle.id && Math.abs(other.distance - obstacle.distance) < 5)
}

function overlaps(first: OceanObstacle, second: OceanObstacle) {
  return Math.abs(first.x - second.x) < lateralReach(first) + lateralReach(second) + rules.safetyMargin
    && Math.abs(first.distance - second.distance) < (first.length + second.length) / 2 + rules.safetyMargin
}

function clearsCorridor(obstacle: OceanObstacle, fromX: number, targetX: number) {
  const padding = lateralReach(obstacle) + playerHalfWidth + rules.safetyMargin + rules.corridorHalfWidth
  return obstacle.x + padding < Math.min(fromX, targetX) || obstacle.x - padding > Math.max(fromX, targetX)
}

export function validateOceanLayout(segment: OceanSegment, previous?: OceanSegment) {
  if (!(segment.end > segment.start) || !rules.lanes.some((x) => x === segment.fromX)
    || !rules.lanes.some((x) => x === segment.targetX) || Math.abs(segment.targetX - segment.fromX) > 6
    || (previous && (segment.start !== previous.end || segment.fromX !== previous.targetX))) return false
  const minimum = segment.fromX === segment.targetX ? rules.ordinaryWarning : rules.turnWarning
  const ids = new Set(previous?.obstacles.map(({ id }) => id))
  for (const [index, obstacle] of segment.obstacles.entries()) {
    if (![obstacle.x, obstacle.distance, obstacle.width, obstacle.length, obstacle.warningAt].every(Number.isFinite)
      || obstacle.width <= 0 || obstacle.length <= 0 || ids.has(obstacle.id)
      || Math.abs(obstacle.x) + lateralReach(obstacle) > halfWater
      || obstacle.distance - obstacle.length / 2 - playerHalfLength <= segment.start
      || obstacle.distance + obstacle.length / 2 + playerHalfLength >= segment.end
      || oceanWarningTime(obstacle) < Math.max(minimum,
        complexWarning(obstacle, segment.obstacles) ? rules.complexWarning : 0) - 1e-9
      || obstacle.distance - obstacle.warningAt > rules.visible
      || (segment.fromX !== segment.targetX && obstacle.warningAt > segment.start - rules.reactionSeconds * physics.maxSpeed)
      || !clearsCorridor(obstacle, segment.fromX, segment.targetX)
      || segment.obstacles.slice(0, index).some((other) => overlaps(obstacle, other))) return false
    ids.add(obstacle.id)
  }
  return true
}

export function createOceanGenerator(seed: number, fixedPhase?: number): OceanGenerator {
  const phase = fixedPhase ?? 0
  const start = rules.phases[phase].start
  const hasTutorial = start === 0
  const tail: OceanSegment = {
    index: 0, phase, start, end: start + rules.openingLength, fromX: 0, targetX: 0, fallback: false,
    obstacles: hasTutorial ? [
      withWarning({ id: 1, kind: 'buoy', x: 5.4, distance: 42, ...dimensions('buoy') }, rules.ordinaryWarning),
      withWarning({ id: 2, kind: 'driftwood', x: -5.7, distance: 78, phase: 0, ...dimensions('driftwood') }, rules.complexWarning),
    ] : [],
  }
  const entry = beginOceanRoute({ ...newOceanRound(seed), distance: start, speed: physics.maxSpeed })
  const result = replayOceanSegment(entry, tail, true)
  if (!result.exit) throw new Error('Ocean Rush opening route failed its collision replay')
  return { seed: seed >>> 0, rng: seed >>> 0, ordinal: 1, fixedPhase, tail, witness: result.exit }
}

function drawKind(generator: OceanGenerator, weights: readonly number[]) {
  let roll = random(generator) * 100
  for (let i = 0; i < kinds.length; i++) {
    roll -= weights[i]
    if (roll < 0) return kinds[i]
  }
  return kinds[kinds.length - 1]
}

function dimensions(kind: OceanObstacle['kind']) {
  const { width, length } = oceanHitboxes[kind]
  return { width, length }
}

function obstaclesAt(generator: OceanGenerator, x: number, distance: number, id: number, phase: number): OceanObstacle[] {
  const kind = drawKind(generator, rules.phases[phase].weights)
  if (kind === 'driftwood') {
    return [{ id, kind, x, distance, phase: random(generator) * 2 * Math.PI, ...dimensions(kind) }]
  }
  if (kind === 'current') {
    return [{ id, kind, x, distance, direction: random(generator) < .5 ? -1 : 1, ...dimensions(kind) }]
  }
  if (kind !== 'rocks') return [{ id, kind, x, distance, ...dimensions(kind) }]

  const count = 2 + Math.floor(random(generator) * 3)
  const stones: OceanObstacle[] = []
  for (let i = 0; i < count; i++) {
    const width = 1.2 + random(generator) * 1.2
    const length = 1.5 + random(generator) * 1.5
    stones.push({
      kind, id: id + i,
      x: x + (i % 2 === 0 ? -1.35 : 1.35),
      distance: distance + (i < 2 ? -2 : 2),
      width, length,
    })
  }
  return stones
}

function makeCandidate(generator: OceanGenerator, skeleton: OceanSegment): OceanSegment {
  const { rows, occupancy } = rules.phases[skeleton.phase]
  const oldLane = rules.lanes.findIndex((x) => x === skeleton.fromX)
  const length = skeleton.end - skeleton.start
  const turn = length >= 48 && random(generator) < 0.48
  const side = random(generator) < 0.5 ? -1 : 1
  const nextLane = oldLane + side
  const targetX = turn ? rules.lanes[nextLane] ?? rules.lanes[oldLane - side] : skeleton.fromX
  const slots = rows.filter((depth) => depth + 7 <= length).flatMap((depth) => rules.lanes.map((x) => ({
    depth, x, priority: random(generator), dx: (random(generator) - 0.5) * 0.7, dz: (random(generator) - 0.5) * 0.7,
  }))).sort((a, b) => a.priority - b.priority)
  const targetCount = Math.round(slots.length * occupancy)
  const obstacles: OceanObstacle[] = []
  let occupied = 0
  for (const [index, slot] of slots.entries()) {
    if (occupied >= targetCount) break
    const distance = skeleton.start + slot.depth + slot.dz
    const group = obstaclesAt(generator, slot.x + slot.dx, distance, skeleton.index * 128 + index * 4, skeleton.phase)
    if (group.some((item) => !clearsCorridor(item, skeleton.fromX, targetX)
      || obstacles.some((other) => overlaps(item, other)))) continue
    obstacles.push(...group)
    occupied++
  }
  const shifting = targetX !== skeleton.fromX
  const latest = shifting ? skeleton.start - rules.reactionSeconds * physics.maxSpeed : Infinity
  const warned = obstacles.map((item) => {
    const time = shifting ? rules.turnWarning
      : complexWarning(item, obstacles) ? rules.complexWarning : rules.ordinaryWarning
    return withWarning(item, time, latest)
  })
  return { ...skeleton, targetX, obstacles: warned }
}

export function nextOceanSegment(generator: OceanGenerator): OceanSegment {
  const start = generator.tail.end
  const phase = generator.fixedPhase ?? oceanPhase(start)
  const phaseEnd = generator.fixedPhase === undefined ? rules.phases[phase + 1]?.start ?? Infinity : Infinity
  const end = Math.min(phaseEnd, start + rules.phases[phase].length)
  const skeleton: OceanSegment = {
    index: generator.ordinal, phase, start, end,
    fromX: generator.tail.targetX, targetX: generator.tail.targetX, fallback: false, obstacles: [],
  }
  for (let attempt = 0; attempt < rules.candidateLimit; attempt++) {
    const segment = makeCandidate(generator, skeleton)
    if (!segment.obstacles.length || !validateOceanLayout(segment, generator.tail)) continue
    const replay = replayOceanSegment(generator.witness, segment, true)
    if (replay.exit) {
      generator.ordinal++
      generator.tail = segment
      generator.witness = replay.exit
      return segment
    }
  }

  const fallback = { ...skeleton, fallback: true }
  const replay = replayOceanSegment(generator.witness, fallback, true)
  if (!validateOceanLayout(fallback, generator.tail) || !replay.exit) throw new Error('Ocean Rush invalid transition')
  generator.ordinal++
  generator.tail = fallback
  generator.witness = replay.exit
  return fallback
}

export interface OceanCourseState {
  rng: number
  ordinal: number
  witness: OceanRouteState
  segments: readonly OceanSegment[]
  prunedAt: number
}

function unpassedHazards(obstacles: readonly OceanHazard[], distance: number) {
  return obstacles.filter((item) => item.distance + item.length / 2 + playerHalfLength >= distance - 2)
}

export function createOceanCourse(seed: number, onSegment?: (segment: OceanSegment) => void, restored?: OceanCourseState) {
  const generator: OceanGenerator = restored ? {
    seed, rng: restored.rng, ordinal: restored.ordinal, witness: restored.witness, tail: restored.segments.at(-1)!,
  } : createOceanGenerator(seed)
  let segments = restored?.segments ?? [generator.tail]
  let prunedAt = restored?.prunedAt ?? 0
  let obstacles = unpassedHazards(segments.flatMap((segment) => segment.obstacles), prunedAt)
  if (!restored) onSegment?.(generator.tail)
  return {
    get obstacles() { return obstacles },
    get segments() { return segments },
    snapshot(): OceanCourseState {
      return { rng: generator.rng, ordinal: generator.ordinal, witness: generator.witness, segments, prunedAt }
    },
    update(distance: number) {
      while (generator.tail.end < distance + rules.lookahead) {
        const segment = nextOceanSegment(generator)
        prunedAt = distance
        segments = [...segments.filter((item) => item.end >= distance - 2), segment]
        obstacles = [...unpassedHazards(obstacles, distance), ...segment.obstacles]
        onSegment?.(segment)
      }
      return obstacles
    },
  }
}
