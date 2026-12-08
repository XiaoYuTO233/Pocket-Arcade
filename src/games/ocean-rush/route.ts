import { fixedStep, oceanGeneration as generation, oceanPhysics as physics } from './config'
import { idleOceanInput, stepOcean } from './engine'
import type { OceanObstacle, OceanRound } from './engine'

export interface OceanRouteSegment {
  start: number
  end: number
  targetX: number
  obstacles: readonly OceanObstacle[]
}

export interface OceanRouteState {
  round: OceanRound
  steer: -1 | 0 | 1
  /** First tick at which the player can respond to the warning. */
  reactAt: number
}

const replayMargin = { horizontalMargin: generation.safetyMargin }
const fastestReplay = { ...replayMargin, topSpeed: true }
const steeringInputs = [{ ...idleOceanInput, steer: -1 }, idleOceanInput, { ...idleOceanInput, steer: 1 }]

// Stopping prediction uses the same lateral braking as the simulation.
// The tolerance lets neutral steering settle without oscillating around the lane.
function routeSteer(round: OceanRound, targetX: number): -1 | 0 | 1 {
  const stop = round.x + round.lateralSpeed * Math.abs(round.lateralSpeed) / (2 * physics.lateralBraking)
  if (Math.abs(targetX - stop) <= 0.65) return 0
  return targetX > stop ? 1 : -1
}

export function beginOceanRoute(round: OceanRound, steer: -1 | 0 | 1 = 0): OceanRouteState {
  return {
    round: { ...round, health: physics.maxHealth, shield: false, invulnerableUntil: 0, hitIds: [] },
    steer,
    reactAt: round.tick + Math.round(generation.reactionSeconds / fixedStep),
  }
}

export function replayOceanSegment(
  initial: OceanRouteState,
  segment: OceanRouteSegment,
  topSpeed = false,
  onDecision?: (tick: number, steer: number) => void,
) {
  let { round, steer } = initial
  const options = topSpeed ? fastestReplay : replayMargin
  // A monotonic forward step and the speed floor bound the loop independently of the device.
  const stepLimit = Math.ceil((segment.end - round.distance) / (physics.minSpeed * fixedStep)) + 1
  for (let step = 0; round.distance < segment.end && step < stepLimit; step++) {
    if (round.tick >= initial.reactAt && (round.tick - initial.reactAt) % generation.decisionTicks === 0) {
      steer = routeSteer(round, segment.targetX)
      onDecision?.(round.tick, steer)
    }
    const next = stepOcean(round, steeringInputs[steer + 1], segment.obstacles, options)
    if (next.health !== round.health) return { failure: next, steer } as const
    round = next
  }
  if (round.distance < segment.end || Math.abs(round.x - segment.targetX) > generation.corridorHalfWidth
    || round.lateralSpeed !== 0 || steer !== 0) return { failure: round, steer } as const
  return { exit: { ...initial, round, steer } } as const
}
