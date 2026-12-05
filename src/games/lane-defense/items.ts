import type { EnemyKind } from './balance'
import type { Round } from './engine'
import type { Level } from './levels'

export const flareCost = 15
export const flareDuration = 280
export const flareCooldown = 400
export const enemyWarningTicks = 60
export const flareWarningExtra = 40

export interface FlareState {
  lane: number
  until: number
  readyAt: number
}

export function canUseFlare(round: Round, level: Level): boolean {
  return Boolean(level.flare) && round.phase === 'playing' && round.energy >= flareCost &&
    (round.flare?.readyAt ?? 0) <= round.tick
}

export function castFlare(round: Round, level: Level, lane: number): Round {
  if (!canUseFlare(round, level) || !Number.isInteger(lane) || lane < 0 || lane >= level.map.lanes.length) return round
  return {
    ...round,
    energy: round.energy - flareCost,
    flare: { lane, until: round.tick + flareDuration, readyAt: round.tick + flareCooldown },
  }
}

export function activeFlareLane(round: Round): number | undefined {
  return round.flare && round.flare.until > round.tick ? round.flare.lane : undefined
}

export function upcomingEnemies(round: Round, level: Level): ReadonlyMap<number, EnemyKind> {
  const warnings = new Map<number, EnemyKind>()
  if (round.phase === 'won' || round.phase === 'lost') return warnings
  const litLane = activeFlareLane(round)
  for (let i = round.cursor; i < level.spawns.length; i++) {
    const spawn = level.spawns[i]
    const remaining = spawn.tick - round.tick
    if (remaining > enemyWarningTicks + flareWarningExtra) break
    const lead = enemyWarningTicks + (spawn.lane === litLane ? flareWarningExtra : 0)
    if (remaining <= lead && !warnings.has(spawn.lane)) warnings.set(spawn.lane, spawn.kind)
  }
  return warnings
}
