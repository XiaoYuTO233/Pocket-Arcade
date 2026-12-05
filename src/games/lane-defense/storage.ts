import type { GameStorage, JsonValue } from '../../services/storage'
import { energyCap, enemyTypes, units } from './balance'
import type { EnemyKind, UnitKind } from './balance'
import { columns } from './engine'
import type { Round } from './engine'
import { endlessLevel } from './endless'
import { levels } from './levels'

export type Mode = number | 'endless'
export interface SavedRound { round: Round; wave: number; seed: number }
const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const int = (value: unknown, min: number, max: number): value is number =>
  Number.isSafeInteger(value) && Number(value) >= min && Number(value) <= max
const isUnit = (v: unknown): v is UnitKind => typeof v === 'string' && Object.hasOwn(units, v)
const isEnemy = (v: unknown): v is EnemyKind => typeof v === 'string' && Object.hasOwn(enemyTypes, v)

export function getActiveMode(storage: GameStorage): Mode | null {
  const value = storage.getSetting('active-mode', null as Mode | null)
  if (value === 'endless') return levels.every(({id}) => storage.getCompletedLevels().includes(id)) ? value : null
  const index = levels.findIndex(({ id }) => id === value)
  return index >= 0 && (index === 0 || storage.getCompletedLevels().includes(levels[index - 1].id)) ? value : null
}

export function readRound(storage: GameStorage, mode: Mode): SavedRound | null {
  const value: unknown = storage.getSetting('round:' + mode, null)
  if (!object(value) || value.version !== 1 || !int(value.wave, 1, 1e9) ||
      !int(value.seed, 0, 0xffffffff) || !object(value.round)) return null
  const level = mode === 'endless' ? endlessLevel(value.seed, value.wave) : levels.find(({id}) => id === mode)
  if (!level) return null
  const r = value.round
  if (!int(r.tick, 0, 1e7) || !int(r.energy, 0, energyCap) || !int(r.lives, 0, 3) ||
      !int(r.cursor, 0, level.spawns.length) || !Array.isArray(r.units) || r.units.length > level.lanes * columns ||
      !Array.isArray(r.enemies) || r.enemies.length > r.cursor ||
      !['ready', 'playing', 'won', 'lost'].includes(String(r.phase))) return null
  const tick = r.tick
  const cursor = r.cursor
  if (level.spawns.filter((spawn) => spawn.tick <= tick).length !== cursor ||
      (r.phase === 'ready' && (tick !== 0 || cursor !== 0)) ||
      (r.phase === 'won' && (cursor !== level.spawns.length || r.enemies.length > 0)) ||
      ((r.phase === 'lost') !== (r.lives === 0))) return null
  const squares = new Set<string>()
  for (const u of r.units) {
    if (!object(u) || !int(u.lane, 0, level.lanes - 1) || !int(u.col, 0, columns - 1) ||
        !isUnit(u.kind) || !level.available.includes(u.kind) || !int(u.hp, 1, units[u.kind].hp) ||
        !int(u.actionAt, 0, tick + 100) || squares.has(u.lane + ':' + u.col)) return null
    squares.add(u.lane + ':' + u.col)
  }
  const ids = new Set<number>()
  for (const e of r.enemies) {
    if (!object(e) || !int(e.id, 0, cursor - 1) || ids.has(e.id) || !isEnemy(e.kind) ||
        e.lane !== level.spawns[e.id].lane || e.kind !== level.spawns[e.id].kind ||
        !int(e.x, 1, 5000) || !int(e.hp, 1, enemyTypes[e.kind].hp) || !int(e.biteAt, 0, tick + 20)) return null
    ids.add(e.id)
  }
  return { round: r as unknown as Round, wave: value.wave, seed: value.seed }
}

export function saveRound(storage: GameStorage, mode: Mode, value: SavedRound) {
  const { round, wave, seed } = value
  storage.setSetting('round:' + mode, { version: 1, round: {
    ...round, units: round.units.map((u) => ({ ...u })), enemies: round.enemies.map((e) => ({ ...e })),
  }, wave, seed } satisfies JsonValue)
}

export function clearSavedDefenseRound(storage: GameStorage) {
  const mode = getActiveMode(storage)
  if (mode !== null) storage.setSetting('round:' + mode, null)
}
