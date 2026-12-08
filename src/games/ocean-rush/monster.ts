import { fixedStep, oceanCruiseSpeed, oceanGeneration as generation, oceanMonster as rules, oceanPhysics as physics } from './config'
import { idleOceanInput, moveOcean, resolveOceanDamage } from './engine'
import type { OceanAttack, OceanInput, OceanObstacle, OceanRound } from './engine'
import { oceanPhase } from './generation'

export interface OceanMonster {
  phase: 'waiting' | 'arrival' | 'chase' | 'warning' | 'lunge' | 'leave'
  serial: number
  x: number
  gap: number
  since: number
  until: number
  retryAt: number
}

export function newOceanMonster(): OceanMonster {
  return { phase: 'waiting', serial: 0, x: 0, gap: rules.startGap, since: 0, until: 0, retryAt: 0 }
}

export function oceanMonsterStrike(monster: OceanMonster): OceanAttack | undefined {
  return monster.phase === 'lunge' ? { id: -monster.serial, x: monster.x, width: rules.bandWidth } : undefined
}

const safetyMargin = generation.safetyMargin
const margin = { horizontalMargin: safetyMargin }
const reactionTicks = Math.round(generation.reactionSeconds / fixedStep)

export interface OceanEscape {
  warningTicks: number
  steer: -1 | 1
  steeringTicks: number
}

export function findOceanEscape(
  state: OceanRound,
  heldSteer: number,
  obstacles: readonly OceanObstacle[],
): OceanEscape | undefined {
  const initial: OceanRound = { ...state, health: physics.maxHealth, shield: false, invulnerableUntil: 0, hitIds: [] }
  const attack = { id: -1, x: state.x, width: rules.bandWidth }
  const rear = state.distance - physics.playerLength / 2
  const ahead = state.distance + physics.maxSpeed * fixedStep * (rules.warningTicks.at(-1)! + rules.lungeTicks + reactionTicks)
  const nearby = obstacles.filter((item) => item.distance + item.length / 2 >= rear
    && item.distance - item.length / 2 <= ahead + physics.playerLength / 2)
  const prefix = { ...idleOceanInput, steer: heldSteer }
  const step = (round: OceanRound, input: Readonly<OceanInput>, strike?: OceanAttack) =>
    resolveOceanDamage(round, moveOcean(round, input, nearby, margin), nearby, safetyMargin, strike)

  let reactionEnd = initial
  for (let i = 0; i < reactionTicks; i++) {
    reactionEnd = step(reactionEnd, prefix)
    if (reactionEnd.health !== initial.health) return undefined
  }
  const inward = state.x > 0 ? -1 : 1
  for (const warningTicks of rules.warningTicks) {
    for (const steer of [inward, -inward] as const) {
      const turn = { ...idleOceanInput, steer }
      for (const blocks of [4, 6, 9, 12, Infinity]) {
        const steeringTicks = blocks * generation.decisionTicks
        let round = reactionEnd
        const lungeEnds = warningTicks + rules.lungeTicks
        const afterAttack = lungeEnds + reactionTicks
        for (let offset = reactionTicks; offset < afterAttack; offset++) {
          const input = offset - reactionTicks < steeringTicks ? turn : idleOceanInput
          round = step(round, input, offset >= warningTicks && offset < lungeEnds ? attack : undefined)
          if (round.health !== initial.health) break
        }
        if (round.health === initial.health) return { warningTicks, steer: steer < 0 ? -1 : 1, steeringTicks }
      }
    }
  }
  return undefined
}

export function advanceOceanMonster(
  monster: OceanMonster,
  moved: OceanRound,
  steer: number,
  obstacles: readonly OceanObstacle[],
): OceanMonster {
  const { tick, distance } = moved
  const stage = oceanPhase(distance)
  const switchTo = (phase: OceanMonster['phase'], ticks: number) => ({
    ...monster, phase, since: tick, until: tick + ticks,
  })
  if (monster.phase === 'waiting') {
    if (distance < rules.startDistance || tick < monster.until) return monster
    return { ...switchTo('arrival', rules.arrivalTicks), serial: monster.serial + 1, x: moved.x, gap: rules.startGap }
  }
  if (monster.phase === 'warning') {
    return tick < monster.until ? monster : switchTo('lunge', rules.lungeTicks)
  }
  if (monster.phase === 'lunge') {
    return tick < monster.until ? monster : switchTo('leave', rules.leaveTicks)
  }
  if (monster.phase === 'leave') {
    return tick < monster.until ? monster : switchTo('waiting', rules.cooldownTicks[stage])
  }

  const follow = physics.lateralSpeed * fixedStep * .65
  const x = monster.x + Math.max(-follow, Math.min(follow, moved.x - monster.x))
  if (monster.phase === 'arrival') {
    return tick >= monster.until ? { ...switchTo('chase', rules.chaseTicks), x, retryAt: tick } : { ...monster, x }
  }
  if (tick >= monster.until) return { ...switchTo('leave', rules.leaveTicks), x }
  const enemySpeed = oceanCruiseSpeed(distance) + rules.pressure[stage]
  const gap = Math.max(rules.minimumGap, monster.gap + (moved.speed - enemySpeed) * fixedStep)
  if (gap > rules.minimumGap || tick < monster.retryAt) return { ...monster, x, gap }

  const escape = findOceanEscape(moved, steer, obstacles)
  if (!escape) return { ...monster, x, gap, retryAt: tick + rules.retryTicks }
  return { ...switchTo('warning', escape.warningTicks), x: moved.x, gap }
}
