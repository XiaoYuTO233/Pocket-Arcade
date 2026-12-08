import { fixedStep, oceanPhysics as physics, oceanRewards as rules } from './config'
import { oceanAxisInterval } from './engine'
import type { OceanObstacle, OceanRound } from './engine'
import type { OceanSegment } from './generation'

export type OceanReward = keyof typeof rules.weights

export interface OceanPickup {
  id: number
  kind: OceanReward
  x: number
  distance: number
}

export interface OceanRewardState {
  rng: number
  lastSupport: number | null
}

const halfWidth = physics.playerWidth / 2
const halfLength = physics.playerLength / 2
const rewardKinds = Object.keys(rules.weights) as OceanReward[]
const isSupport = (kind: OceanReward) => kind === 'heart' || kind === 'shield'

export function createOceanRewards(seed: number): OceanRewardState {
  return { rng: (seed ^ 0x65bf1593) >>> 0, lastSupport: null }
}

function random(state: OceanRewardState) {
  state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0
  return state.rng / 0x100000000
}

export function oceanRewardSlots(state: OceanRewardState, segment: OceanSegment): readonly OceanPickup[] {
  if (segment.index === 0) {
    return segment.start === 0 ? [54, 56, 58, 60].map((distance, id) => ({ id, kind: 'coin', x: 0, distance })) : []
  }
  if (random(state) >= rules.chance) return []

  const center = segment.start + (segment.end - segment.start) * .65
  const allowed = rewardKinds.filter((kind) =>
    !isSupport(kind) || state.lastSupport === null || center - state.lastSupport >= rules.supportSpacing[segment.phase])
  let roll = random(state) * allowed.reduce((total, kind) => total + rules.weights[kind], 0)
  const kind = allowed.find((possible) => (roll -= rules.weights[possible]) < 0) ?? 'coin'
  const count = kind === 'coin' ? 3 + Math.floor(random(state) * 3) : 1
  const side = random(state) < .5 ? -1 : 1
  const risk = random(state) < .4
  const base = segment.targetX
  const choices = risk ? [base + side * 5.4, base - side * 5.4, base] : [base]
  for (const x of choices) {
    if (Math.abs(x) > physics.waterWidth / 2 - halfWidth) continue
    const group = Array.from({ length: count }, (_, i) => ({
      id: segment.index * 8 + i, kind, x, distance: center + (i - (count - 1) / 2) * 1.75,
    }))
    if (group.some((pickup) => segment.obstacles.some((obstacle) => {
      const drift = obstacle.kind === 'driftwood' ? physics.driftAmplitude : 0
      return Math.abs(pickup.x - obstacle.x) <= obstacle.width / 2 + drift + halfWidth + rules.pickupRadius
        && Math.abs(pickup.distance - obstacle.distance) <= obstacle.length / 2 + halfLength + rules.pickupRadius
    }))) continue
    if (isSupport(kind)) state.lastSupport = center
    return group
  }
  return []
}

function intersectsRange(
  x0: number, x1: number, extentX: number, z0: number, z1: number, extentZ: number,
) {
  if ((z0 > extentZ && z1 > extentZ) || (z0 < -extentZ && z1 < -extentZ)) return null
  const z = oceanAxisInterval(z0, z1, extentZ)
  if (!z || z.enter > 1 || z.leave < 0) return null
  const x = oceanAxisInterval(x0, x1, extentX)
  if (!x) return null
  const enter = Math.max(0, x.enter, z.enter)
  return enter <= Math.min(1, x.leave, z.leave) ? enter : null
}

function clearPickupPath(
  from: { x: number; distance: number },
  to: { x: number; distance: number },
  obstacles: readonly OceanObstacle[],
) {
  return !obstacles.some((rock) => (rock.kind === 'reef' || rock.kind === 'rocks')
    && intersectsRange(from.x - rock.x, to.x - rock.x, rock.width / 2,
      from.distance - rock.distance, to.distance - rock.distance, rock.length / 2) !== null)
}

function attractCoin(coin: OceanPickup, player: OceanRound, obstacles: readonly OceanObstacle[]) {
  const dx = player.x - coin.x
  const dz = player.distance - coin.distance
  if (Math.abs(dx) > rules.magnetRadius || Math.abs(dz) > rules.magnetRadius) return coin
  const distance = Math.hypot(dx, dz)
  if (distance > rules.magnetRadius || distance === 0 || !clearPickupPath(coin, player, obstacles)) return coin
  const portion = Math.min(1, rules.magnetSpeed * fixedStep / distance)
  return { ...coin, x: coin.x + dx * portion, distance: coin.distance + dz * portion }
}

export function collectOceanPickups(
  before: OceanRound, moved: OceanRound, pickups: readonly OceanPickup[], obstacles: readonly OceanObstacle[],
) {
  const remaining: OceanPickup[] = []
  const taken: OceanPickup[] = []
  let round = moved
  for (const original of pickups) {
    const pickup = original.kind === 'coin' && before.tick < before.magnetUntil
      ? attractCoin(original, moved, obstacles) : original
    const contact = intersectsRange(before.x - original.x, moved.x - pickup.x, halfWidth + rules.pickupRadius,
      before.distance - original.distance, moved.distance - pickup.distance, halfLength + rules.pickupRadius)
    if (contact === null || (pickup.kind === 'heart' && round.health >= physics.maxHealth)
      || !clearPickupPath(
        { x: before.x + (moved.x - before.x) * contact, distance: before.distance + (moved.distance - before.distance) * contact },
        { x: original.x + (pickup.x - original.x) * contact, distance: original.distance + (pickup.distance - original.distance) * contact },
        obstacles,
      )) {
      if (pickup.distance >= moved.distance - 2) remaining.push(pickup)
      continue
    }

    switch (pickup.kind) {
      case 'coin': round = { ...round, coins: round.coins + 1 }; break
      case 'boost': round = { ...round, pickupBoostUntil: round.tick + rules.boostTicks }; break
      case 'shield': round = { ...round, shield: true }; break
      case 'magnet': round = { ...round, magnetUntil: round.tick + rules.magnetTicks }; break
      case 'heart': round = { ...round, health: round.health + 1 }; break
    }
    taken.push(pickup)
  }
  return { round, remaining, taken }
}
