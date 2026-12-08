import { keepOceanHitIds, moveOcean, resolveOceanDamage } from './engine'
import type { OceanInput, OceanObstacle, OceanRound } from './engine'
import { createOceanCourse } from './generation'
import type { OceanCourseState } from './generation'
import { advanceOceanMonster, newOceanMonster, oceanMonsterStrike } from './monster'
import type { OceanMonster } from './monster'
import { collectOceanPickups, createOceanRewards, oceanRewardSlots } from './rewards'
import type { OceanPickup, OceanReward, OceanRewardState } from './rewards'

type OceanEventPoint = { x: number; distance: number }
export type OceanEvent = OceanEventPoint & (
  | { kind: 'pickup'; reward: OceanReward }
  | { kind: 'boostEnd' | 'magnetEnd' | 'monsterArrival' | 'monsterWarning' }
  | { kind: 'block' | 'hit'; source: 'monster' | 'obstacle' }
)

interface OceanContacts {
  pickups: readonly OceanPickup[]
  monster: OceanMonster
}

export function advanceOceanWorld(
  round: OceanRound,
  input: Readonly<OceanInput>,
  obstacles: readonly OceanObstacle[],
  scene: OceanContacts,
  emit?: (event: OceanEvent) => void,
  monsterEnabled = true,
) {
  if (round.health === 0) return { round, pickups: scene.pickups, monster: scene.monster }
  const moved = moveOcean(round, input, obstacles)
  // The escape starts at the end of this step, with any new effect already available.
  const collected = collectOceanPickups(round, moved, scene.pickups, obstacles)
  const strike = monsterEnabled ? oceanMonsterStrike(scene.monster) : undefined
  const after = resolveOceanDamage(round, collected.round, obstacles, 0, strike)
  const monster = monsterEnabled && after.health > 0 ? advanceOceanMonster(scene.monster, after, input.steer, obstacles) : scene.monster

  if (emit) {
    const { x, distance } = after
    for (const pickup of collected.taken) emit({ kind: 'pickup', reward: pickup.kind, x: pickup.x, distance: pickup.distance })
    if (round.tick < round.pickupBoostUntil && after.tick >= after.pickupBoostUntil) emit({ kind: 'boostEnd', x, distance })
    if (round.tick < round.magnetUntil && after.tick >= after.magnetUntil) emit({ kind: 'magnetEnd', x, distance })
    if (after.hitIds !== round.hitIds) {
      const source = strike?.id === after.hitIds.at(-1) ? 'monster' : 'obstacle'
      emit({ kind: collected.round.shield ? 'block' : 'hit', source, x, distance })
    }
    if (monster.phase !== scene.monster.phase) {
      if (monster.phase === 'arrival') emit({ kind: 'monsterArrival', x: monster.x, distance })
      if (monster.phase === 'warning') emit({ kind: 'monsterWarning', x: monster.x, distance })
    }
  }
  return { round: after, pickups: collected.remaining, monster }
}

export interface OceanWorldState extends OceanContacts {
  course: OceanCourseState
  rewards: OceanRewardState
}

export function createOceanWorld(
  seed: number,
  emit?: (event: OceanEvent, tick: number) => void,
  restored?: OceanWorldState,
) {
  const rewards = restored ? { ...restored.rewards } : createOceanRewards(seed)
  let pickups: readonly OceanPickup[] = restored?.pickups ?? []
  const course = createOceanCourse(seed, (segment) => { pickups = [...pickups, ...oceanRewardSlots(rewards, segment)] }, restored?.course)
  let monster = restored?.monster ?? newOceanMonster()

  return {
    get obstacles() { return course.obstacles },
    get segments() { return course.segments },
    get pickups() { return pickups },
    get monster() { return monster },
    snapshot(): OceanWorldState { return { course: course.snapshot(), rewards: { ...rewards }, pickups, monster } },
    step(round: OceanRound, input: Readonly<OceanInput>) {
      if (round.health === 0) return round
      const published = course.obstacles
      const obstacles = course.update(round.distance)
      const hitIds = obstacles === published ? round.hitIds : keepOceanHitIds(round.hitIds, obstacles, monster.serial)
      const current = hitIds === round.hitIds ? round : { ...round, hitIds }
      const next = advanceOceanWorld(current, input, obstacles, { pickups, monster }, emit && ((event) => emit(event, round.tick + 1)))
      pickups = next.pickups
      const encounterChanged = monster.serial !== next.monster.serial
      monster = next.monster
      if (!encounterChanged) return next.round
      const activeHits = keepOceanHitIds(next.round.hitIds, obstacles, monster.serial)
      return activeHits === next.round.hitIds ? next.round : { ...next.round, hitIds: activeHits }
    },
  }
}
