import { acidShieldBite, beeHeavyDamage, energyCap, enemyTypes, frostRange, hatchlingHealth, hopDelay, hopDistance,
  incomePerSecond, lanternInterval, lanternPayout, mothCooldown, rangedAttacks, resinSplashDamage,
  resinSplashRadius, rootDuration, units, wardDuration, wardHealth, waveGrant } from './balance'
import type { EnemyKind, UnitKind } from './balance'
import { isValidLoadout } from './campaign'
import type { Level } from './levels'
import { tutorial } from './levels'
import { canDeployOn, cellWidth, cellX } from './maps'
import type { FlareState } from './items'
export { tutorial } from './levels'

export const tickMs = 50
export const ticksPerSecond = 1000 / tickMs
export const sentryCost = units.sentry.cost
export const windSpeedBonus = 1.2
export const bossShiftTicks = ticksPerSecond * 4

export interface Unit {
  lane: number; col: number; kind: UnitKind; hp: number; actionAt: number
  ward?: { hp: number; until: number }
}
export interface Enemy {
  id: number
  lane: number
  kind: EnemyKind
  x: number
  hp: number
  biteAt: number
  boss?: { stage: number; shiftAt: number }
  rootUntil?: number
  jumpAt?: number
}
export type BattleCue = { lane: number; x: number } & (
  | { kind: 'shot'; targetX: number; enemyId: number; weapon: UnitKind }
  | { kind: 'bite'; enemyId: number }
  | { kind: 'light'; amount: number }
  | { kind: 'root' | 'ward' }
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
  loadout?: readonly UnitKind[]
  flare?: FlareState
}

export function isSlowed(enemy: Enemy, defenders: readonly Unit[]): boolean {
  return defenders.some((unit) => unit.hp > 0 && unit.kind === 'frost' && unit.lane === enemy.lane &&
    Math.abs(cellX(unit.col) - enemy.x) <= frostRange)
}

export function newRound(level: Level = tutorial): Round {
  return { tick: 0, energy: level.startingEnergy, lives: 3, phase: 'ready', cursor: 0, units: [], enemies: [] }
}

export function chooseLoadout(round: Round, level: Level, loadout: readonly UnitKind[]): Round {
  if (round.phase !== 'ready' || round.units.length > 0 || !isValidLoadout(level, loadout)) return round
  return { ...round, loadout: [...loadout] }
}

export function place(round: Round, level: Level, lane: number, col: number, kind: UnitKind = 'sentry', autoStart = true): Round {
  if (round.phase !== 'ready' && round.phase !== 'playing') return round
  if (!canDeployOn(level.map, lane, col) || !(round.loadout ?? level.available).includes(kind) ||
      round.energy < units[kind].cost || round.units.some((unit) => unit.lane === lane && unit.col === col)) return round
  return { ...round, phase: autoStart ? 'playing' : round.phase, energy: round.energy - units[kind].cost,
    units: [...round.units, { lane, col, kind, hp: units[kind].hp,
      actionAt: round.tick + (kind === 'lantern' ? lanternInterval : 0) }] }
}

export function windLaneForWave(level: Level, wave: number): number | undefined {
  return level.windLanes?.[wave - 1]
}

function handleBossShift(enemy: Enemy, level: Level, tick: number): boolean {
  const { boss } = enemy
  if (!boss) return false
  const destination = level.bossShifts?.[boss.stage]
  if (destination === undefined) return false
  if (boss.shiftAt > 0) {
    if (tick >= boss.shiftAt) {
      const path = level.map.lanes[destination]
      enemy.lane = destination
      enemy.x = Math.max(path.camp * cellWidth + cellWidth / 2, Math.min(enemy.x, path.entrance * cellWidth))
      enemy.boss = { stage: boss.stage + 1, shiftAt: 0 }
      enemy.biteAt = tick + ticksPerSecond
    }
    return true
  }
  const threshold = enemyTypes.boss.hp * (2 - boss.stage) / 3
  if (enemy.hp > threshold) return false
  enemy.boss = { stage: boss.stage, shiftAt: tick + bossShiftTicks }
  return true
}

export function enemyMaxHp(enemy: Pick<Enemy, 'kind' | 'id'>, spawnCount: number): number {
  return enemy.id >= spawnCount ? hatchlingHealth : enemyTypes[enemy.kind].hp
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
    const enemy: Enemy = { id: cursor, lane, kind, x: lanes[lane].entrance * cellWidth, hp: enemyTypes[kind].hp, biteAt: tick }
    if (kind === 'boss') enemy.boss = { stage: 0, shiftAt: 0 }
    enemies.push(enemy)
    cursor++
  }
  const windLane = windLaneForWave(level, level.spawns[cursor - 1]?.wave ?? 0)
  const defenders = round.units.map((unit) => ({ ...unit }))
  for (const unit of defenders) {
    if (unit.ward && unit.ward.until <= tick) delete unit.ward
  }
  for (const unit of defenders) {
    if (unit.actionAt > tick) continue
    if (unit.kind === 'lantern') {
      const amount = Math.max(0, Math.min(lanternPayout, energyCap - energy))
      energy += lanternPayout
      unit.actionAt = tick + lanternInterval
      if (amount > 0) cue?.({ kind: 'light', lane: unit.lane, x: cellX(unit.col), amount })
    }
    if (unit.kind === 'moth') {
      const ally = defenders.find((other) => other.lane === unit.lane && Math.abs(other.col - unit.col) === 1 &&
        other.kind !== 'root' && !other.ward)
      if (ally) {
        ally.ward = { hp: wardHealth, until: tick + wardDuration }
        unit.actionAt = tick + mothCooldown
        cue?.({ kind: 'ward', lane: ally.lane, x: cellX(ally.col) })
      }
    }
    const attack = rangedAttacks[unit.kind]
    if (!attack) continue
    const x = cellX(unit.col)
    const targets = enemies.filter((enemy) => enemy.lane === unit.lane && enemy.hp > 0 && !enemy.boss?.shiftAt)
    const target = targets.reduce<Enemy | undefined>((best, enemy) =>
      enemy.x >= x && enemy.x - x <= attack.range && (!best || enemy.x < best.x) ? enemy : best, undefined)
    if (!target) continue
    target.hp -= unit.kind === 'bee' && (target.kind === 'tank' || target.kind === 'boss') ? beeHeavyDamage : attack.damage
    if (unit.kind === 'resin') {
      for (const enemy of targets) {
        if (enemy !== target && Math.abs(enemy.x - target.x) <= resinSplashRadius) enemy.hp -= resinSplashDamage
      }
    }
    unit.actionAt = tick + attack.interval
    cue?.({ kind: 'shot', lane: unit.lane, x, targetX: target.x, enemyId: target.id, weapon: unit.kind })
  }
  let lives = round.lives
  const hatchlings: Enemy[] = []
  const survivors = enemies.filter((enemy) => {
    if (enemy.rootUntil !== undefined && enemy.rootUntil <= tick) delete enemy.rootUntil
    if (enemy.hp <= 0) {
      cue?.({ kind: 'fallen-enemy', lane: enemy.lane, x: enemy.x, enemy: enemy.kind })
      if (enemy.kind === 'brood') {
        // Scheduled enemies keep their spawn indices. Each brood has two reserved child slots.
        for (const offset of [0, 1]) {
          hatchlings.push({
            id: level.spawns.length + enemy.id * 2 + offset, kind: 'grub', lane: enemy.lane,
            x: Math.min(enemy.x + offset * cellWidth / 5, lanes[enemy.lane].entrance * cellWidth),
            hp: hatchlingHealth, biteAt: tick,
          })
        }
      }
      return false
    }
    if (handleBossShift(enemy, level, tick) || enemy.rootUntil) return true
    const campX = lanes[enemy.lane].camp * cellWidth
    if (enemy.jumpAt) {
      if (tick >= enemy.jumpAt) {
        enemy.jumpAt = 0
        enemy.x = Math.max(campX + 1, enemy.x - hopDistance)
        enemy.biteAt = tick + ticksPerSecond
      }
      return true
    }
    const type = enemyTypes[enemy.kind]
    const speed = enemy.lane === windLane ? type.speed * windSpeedBonus : type.speed
    const forward = enemy.x - Math.floor(isSlowed(enemy, defenders) ? speed * .75 : speed)
    const obstacle = defenders.find((unit) => unit.kind !== 'root' && unit.hp > 0 && unit.lane === enemy.lane &&
      cellX(unit.col) <= enemy.x && cellX(unit.col) >= forward)
    const trap = defenders.find((unit) => unit.kind === 'root' && unit.hp > 0 && unit.lane === enemy.lane &&
      cellX(unit.col) <= enemy.x && cellX(unit.col) >= (obstacle ? cellX(obstacle.col) : forward))
    if (trap) {
      enemy.x = cellX(trap.col)
      trap.hp = 0
      enemy.rootUntil = tick + rootDuration
      cue?.({ kind: 'root', lane: enemy.lane, x: enemy.x })
      return true
    }
    enemy.x = obstacle ? cellX(obstacle.col) : forward
    if (obstacle && enemy.kind === 'hopper' && enemy.jumpAt === undefined) {
      enemy.jumpAt = tick + hopDelay
      return true
    }
    if (obstacle && enemy.biteAt <= tick) {
      const damage = enemy.kind === 'acid' && obstacle.kind === 'shield' ? acidShieldBite : type.bite
      const absorbed = Math.min(damage, obstacle.ward?.hp ?? 0)
      obstacle.hp -= damage - absorbed
      if (obstacle.ward) {
        const hp = obstacle.ward.hp - absorbed
        if (hp > 0) obstacle.ward = { ...obstacle.ward, hp }
        else delete obstacle.ward
      }
      enemy.biteAt = tick + ticksPerSecond
      cue?.({ kind: 'bite', lane: enemy.lane, x: enemy.x, enemyId: enemy.id })
      if (obstacle.hp <= 0) cue?.({ kind: 'fallen-unit', lane: obstacle.lane, x: enemy.x, unit: obstacle.kind })
    }
    if (enemy.x > campX) return true
    lives = Math.max(0, lives - 1)
    return false
  })
  survivors.push(...hatchlings)
  return { ...round, tick, energy: Math.min(energyCap, energy), lives, cursor, units: defenders.filter((u) => u.hp > 0),
    enemies: survivors, phase: lives === 0 ? 'lost'
      : cursor === level.spawns.length && survivors.length === 0 ? 'won' : 'playing' }
}
