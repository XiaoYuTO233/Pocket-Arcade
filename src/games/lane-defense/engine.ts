import { energyCap, enemyTypes, frostRange, incomePerSecond, lanternInterval, lanternPayout,
  sentryDamage, sentryRange, units, waveGrant } from './balance'
import type { EnemyKind, UnitKind } from './balance'
import type { Level } from './levels'
import { tutorial } from './levels'
export { tutorial } from './levels'

export const columns = 5
export const tickMs = 50
export const ticksPerSecond = 1000 / tickMs
export const cellWidth = 1000
export const cellX = (col: number) => col * cellWidth + cellWidth / 2
export const sentryCost = units.sentry.cost

export interface Unit { lane: number; col: number; kind: UnitKind; hp: number; actionAt: number }
export interface Enemy { id: number; lane: number; kind: EnemyKind; x: number; hp: number; biteAt: number }
export interface Round {
  tick: number
  energy: number
  lives: number
  phase: 'ready' | 'playing' | 'won' | 'lost'
  cursor: number
  units: Unit[]
  enemies: Enemy[]
}
export function newRound(level: Level = tutorial): Round {
  return { tick: 0, energy: level.startingEnergy, lives: 3, phase: 'ready', cursor: 0, units: [], enemies: [] }
}

export function place(round: Round, level: Level, lane: number, col: number, kind: UnitKind = 'sentry', autoStart = true): Round {
  if (round.phase !== 'ready' && round.phase !== 'playing') return round
  if (!Number.isInteger(lane) || lane < 0 || lane >= level.lanes ||
      !Number.isInteger(col) || col < 0 || col >= columns || !level.available.includes(kind) ||
      round.energy < units[kind].cost || round.units.some((unit) => unit.lane === lane && unit.col === col)) return round
  return { ...round, phase: autoStart ? 'playing' : round.phase, energy: round.energy - units[kind].cost,
    units: [...round.units, { lane, col, kind, hp: units[kind].hp,
      actionAt: round.tick + (kind === 'lantern' ? lanternInterval : 0) }] }
}

export function step(round: Round, level: Level): Round {
  if (round.phase !== 'playing') return round
  const tick = round.tick + 1
  const enemies = round.enemies.map((enemy) => ({ ...enemy }))
  let energy = round.energy + (tick % ticksPerSecond === 0 ? incomePerSecond : 0)
  let cursor = round.cursor
  while (cursor < level.spawns.length && level.spawns[cursor].tick <= tick) {
    const { lane, kind, wave } = level.spawns[cursor]
    if (wave > 1 && level.spawns[cursor - 1]?.wave !== wave) energy += waveGrant
    enemies.push({ id: cursor, lane, kind, x: columns * cellWidth, hp: enemyTypes[kind].hp, biteAt: tick })
    cursor++
  }
  const defenders = round.units.map((unit) => ({ ...unit }))
  for (const unit of defenders) {
    if (unit.actionAt > tick) continue
    if (unit.kind === 'lantern') {
      energy += lanternPayout
      unit.actionAt = tick + lanternInterval
    }
    if (unit.kind !== 'sentry') continue
    const x = cellX(unit.col)
    const target = enemies.reduce<Enemy | undefined>((best, enemy) =>
      enemy.lane === unit.lane && enemy.hp > 0 && enemy.x >= x && enemy.x - x <= sentryRange &&
      (!best || enemy.x < best.x) ? enemy : best, undefined)
    if (target) { target.hp -= sentryDamage; unit.actionAt = tick + ticksPerSecond }
  }
  let lives = round.lives
  const survivors = enemies.filter((enemy) => {
    if (enemy.hp <= 0) return false
    const type = enemyTypes[enemy.kind]
    const slowed = defenders.some((unit) => unit.hp > 0 && unit.kind === 'frost' && unit.lane === enemy.lane &&
      Math.abs(cellX(unit.col) - enemy.x) <= frostRange)
    const forward = enemy.x - (slowed ? Math.floor(type.speed * .75) : type.speed)
    const obstacle = defenders.find((unit) => unit.hp > 0 && unit.lane === enemy.lane &&
      cellX(unit.col) <= enemy.x && cellX(unit.col) >= forward)
    enemy.x = obstacle ? cellX(obstacle.col) : forward
    if (obstacle && enemy.biteAt <= tick) { obstacle.hp -= type.bite; enemy.biteAt = tick + ticksPerSecond }
    if (enemy.x > 0) return true
    lives = Math.max(0, lives - 1)
    return false
  })
  return { tick, energy: Math.min(energyCap, energy), lives, cursor, units: defenders.filter((u) => u.hp > 0),
    enemies: survivors, phase: lives === 0 ? 'lost'
      : cursor === level.spawns.length && survivors.length === 0 ? 'won' : 'playing' }
}
