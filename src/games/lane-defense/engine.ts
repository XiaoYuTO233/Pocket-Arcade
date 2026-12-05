export const columns = 5
export const tickMs = 50
export const sentryCost = 50
const cellWidth = 1000

export interface Spawn { tick: number; lane: number }
export interface Level { id: number; lanes: number; spawns: readonly Spawn[] }
export const tutorial: Level = { id: 1, lanes: 1, spawns: [
  { tick: 40, lane: 0 }, { tick: 150, lane: 0 }, { tick: 230, lane: 0 },
  { tick: 320, lane: 0 }, { tick: 360, lane: 0 }, { tick: 400, lane: 0 },
] }

interface Sentry { lane: number; col: number; nextShot: number }
interface Enemy { id: number; lane: number; x: number; hp: number }
export interface Round {
  tick: number
  energy: number
  lives: number
  phase: 'ready' | 'playing' | 'won' | 'lost'
  cursor: number
  sentries: Sentry[]
  enemies: Enemy[]
}

export function newRound(): Round {
  return { tick: 0, energy: 120, lives: 3, phase: 'ready', cursor: 0, sentries: [], enemies: [] }
}

export function place(round: Round, level: Level, lane: number, col: number): Round {
  if (round.phase !== 'ready' && round.phase !== 'playing') return round
  if (!Number.isInteger(lane) || lane < 0 || lane >= level.lanes ||
      !Number.isInteger(col) || col < 0 || col >= columns || round.energy < sentryCost ||
      round.sentries.some((unit) => unit.lane === lane && unit.col === col)) return round
  return { ...round, phase: 'playing', energy: round.energy - sentryCost,
    sentries: [...round.sentries, { lane, col, nextShot: round.tick }] }
}

export function step(round: Round, level: Level): Round {
  if (round.phase !== 'playing') return round
  const tick = round.tick + 1
  const enemies = round.enemies.map((enemy) => ({ ...enemy }))
  let cursor = round.cursor
  while (cursor < level.spawns.length && level.spawns[cursor].tick <= tick) {
    enemies.push({ id: cursor, lane: level.spawns[cursor].lane, x: columns * cellWidth, hp: 30 })
    cursor++
  }
  const sentries = round.sentries.map((unit) => {
    if (unit.nextShot > tick) return unit
    const x = unit.col * cellWidth + cellWidth / 2
    const target = enemies.reduce<Enemy | undefined>((best, enemy) =>
      enemy.lane === unit.lane && enemy.hp > 0 && enemy.x >= x && enemy.x - x <= 3000 &&
      (!best || enemy.x < best.x) ? enemy : best, undefined)
    if (!target) return unit
    target.hp -= 10
    return { ...unit, nextShot: tick + 20 }
  })
  let lives = round.lives
  const survivors = enemies.filter((enemy) => {
    if (enemy.hp <= 0) return false
    enemy.x -= 25
    if (enemy.x > 0) return true
    lives = Math.max(0, lives - 1)
    return false
  })
  return { tick, energy: round.energy + (tick % 20 === 0 ? 2 : 0), lives, cursor, sentries,
    enemies: survivors, phase: lives === 0 ? 'lost'
      : cursor === level.spawns.length && survivors.length === 0 ? 'won' : 'playing' }
}
