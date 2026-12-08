import { fixedStep, oceanGeneration as generation, oceanMonster as rules, oceanPhysics as physics } from '../src/games/ocean-rush/config'
import { idleOceanInput } from '../src/games/ocean-rush/engine'
import type { OceanInput, OceanRound } from '../src/games/ocean-rush/engine'
import { findOceanEscape } from '../src/games/ocean-rush/monster'
import type { OceanEscape } from '../src/games/ocean-rush/monster'
import type { createOceanWorld } from '../src/games/ocean-rush/world'

export function createOceanPilot(stable: boolean) {
  let steer = 0
  let plan: OceanEscape | undefined
  let warningStart = 0
  return (round: OceanRound, world: ReturnType<typeof createOceanWorld>): OceanInput => {
    const enemy = world.monster
    if (stable && enemy.phase === 'warning' && enemy.since !== warningStart) {
      warningStart = enemy.since
      plan = findOceanEscape(round, steer, world.obstacles)
      if (!plan) throw new Error(`Seed ${round.seed} could not replay the warning at tick ${round.tick}`)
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
      steer = Math.abs(delta) <= (stable ? .65 : 2.9) ? 0 : Math.sign(delta)
    }
    return { ...idleOceanInput, steer, boost: !stable && !dodging && round.tick % 1380 === 120 }
  }
}
