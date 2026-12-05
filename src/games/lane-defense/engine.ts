import { energyCap, enemyTypes, frostRange, incomePerSecond, lanternInterval, lanternPayout,
  sentryDamage, sentryRange, units, waveGrant } from './balance'
import type { EnemyKind, UnitKind } from './balance'
import type { Level } from './levels'
import { tutorial } from './levels'
import { canDeployOn, cellWidth, cellX } from './maps'
export { tutorial } from './levels'

export const tickMs = 50
export const ticksPerSecond = 1000 / tickMs
export const sentryCost = units.sentry.cost

export interface Unit { lane: number; col: number; kind: UnitKind; hp: number; actionAt: number }
export interface Enemy { id: number; lane: number; kind: EnemyKind; x: number; hp: number; biteAt: number }
export type BattleCue = { lane: number; x: number } & (
  | { kind: 'shot'; targetX: number; enemyId: number }
  | { kind: 'bite'; enemyId: number }
  | { kind: 'light'; amount: number }
  | { kind: 'fallen-enemy'; enemy: EnemyKind }
  | { kind: 'fallen-unit'; unit: UnitKind }
)
export interface Round {
  tick: number
  energy: number
  lives: number
  phase: 'ready' | 'playing' | 'won' | 'lost'
  cursor: number
  units: Unit[]
  enemies: Enemy[]
}

export function isSlowed(enemy: Enemy, defenders: readonly Unit[]): boolean {
  return defenders.some((unit) => unit.hp > 0 && unit.kind === 'frost' && unit.lane === enemy.lane &&
    Math.abs(cellX(unit.col) - enemy.x) <= frostRange)
}

export function newRound(level: Level = tutorial): Round {
  return { tick: 0, energy: level.startingEnergy, lives: 3, phase: 'ready', cursor: 0, units: [], enemies: [] }
}

export function place(round: Round, level: Level, lane: number, col: number, kind: UnitKind = 'sentry', autoStart = true): Round {
  if (round.phase !== 'ready' && round.phase !== 'playing') return round
  if (!canDeployOn(level.map, lane, col) || !level.available.includes(kind) ||
      round.energy < units[kind].cost || round.units.some((unit) => unit.lane === lane && unit.col === col)) return round
  return { ...round, phase: autoStart ? 'playing' : round.phase, energy: round.energy - units[kind].cost,
    units: [...round.units, { lane, col, kind, hp: units[kind].hp,
      actionAt: round.tick + (kind === 'lantern' ? lanternInterval : 0) }] }
}

export function step(round: Round, level: Level, cue?: (event: BattleCue) => void): Round {
  if (round.phase !== 'playing') return round
  const { lanes } = level.map
  const tick = round.tick + 1
  const enemies = round.enemies.map((enemy) => ({ ...enemy }))
  let energy = round.energy + (tick % ticksPerSecond === 0 ? incomePerSecond : 0)
  let cursor = round.cursor
  while (cursor < level.spawns.length && level.spawns[cursor].tick <= tick) {
    const { lane, kind, wave } = level.spawns[cursor]
    if (wave > 1 && level.spawns[cursor - 1]?.wave !== wave) energy += waveGrant
    enemies.push({ id: cursor, lane, kind, x: lanes[lane].entrance * cellWidth, hp: enemyTypes[kind].hp, biteAt: tick })
    cursor++
  }
  const defenders = round.units.map((unit) => ({ ...unit }))
  for (const unit of defenders) {
    if (unit.actionAt > tick) continue
    if (unit.kind === 'lantern') {
      const amount = Math.max(0, Math.min(lanternPayout, energyCap - energy))
      energy += lanternPayout
      unit.actionAt = tick + lanternInterval
      if (amount > 0) cue?.({ kind: 'light', lane: unit.lane, x: cellX(unit.col), amount })
    }
    if (unit.kind !== 'sentry') continue
    const x = cellX(unit.col)
    const target = enemies.reduce<Enemy | undefined>((best, enemy) =>
      enemy.lane === unit.lane && enemy.hp > 0 && enemy.x >= x && enemy.x - x <= sentryRange &&
      (!best || enemy.x < best.x) ? enemy : best, undefined)
    if (target) {
      target.hp -= sentryDamage
      unit.actionAt = tick + ticksPerSecond
      cue?.({ kind: 'shot', lane: unit.lane, x, targetX: target.x, enemyId: target.id })
    }
  }
  let lives = round.lives
  const survivors = enemies.filter((enemy) => {
    if (enemy.hp <= 0) {
      cue?.({ kind: 'fallen-enemy', lane: enemy.lane, x: enemy.x, enemy: enemy.kind })
      return false
    }
    const type = enemyTypes[enemy.kind]
    const forward = enemy.x - (isSlowed(enemy, defenders) ? Math.floor(type.speed * .75) : type.speed)
    const obstacle = defenders.find((unit) => unit.hp > 0 && unit.lane === enemy.lane &&
      cellX(unit.col) <= enemy.x && cellX(unit.col) >= forward)
    enemy.x = obstacle ? cellX(obstacle.col) : forward
    if (obstacle && enemy.biteAt <= tick) {
      obstacle.hp -= type.bite
      enemy.biteAt = tick + ticksPerSecond
      cue?.({ kind: 'bite', lane: enemy.lane, x: enemy.x, enemyId: enemy.id })
      if (obstacle.hp <= 0) cue?.({ kind: 'fallen-unit', lane: obstacle.lane, x: enemy.x, unit: obstacle.kind })
    }
    if (enemy.x > lanes[enemy.lane].camp * cellWidth) return true
    lives = Math.max(0, lives - 1)
    return false
  })
  return { tick, energy: Math.min(energyCap, energy), lives, cursor, units: defenders.filter((u) => u.hp > 0),
    enemies: survivors, phase: lives === 0 ? 'lost'
      : cursor === level.spawns.length && survivors.length === 0 ? 'won' : 'playing' }
}
