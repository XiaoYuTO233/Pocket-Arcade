import type { GameStorage, JsonValue } from '../../services/storage'
import { energyCap, enemyTypes, units } from './balance'
import type { EnemyKind, UnitKind } from './balance'
import { canOpenCampaignLevel, findCampaignLevel, isValidLoadout } from './campaign'
import { bossShiftTicks } from './engine'
import type { Round } from './engine'
import { endlessLevel } from './endless'
import { levels, mossCamp } from './levels'
import type { Level } from './levels'
import { canDeployOn, cellWidth } from './maps'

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
  const completed = storage.getCompletedLevels()
  if (value === 'endless') return levels.every(({ id }) => completed.includes(id)) ? value : null
  if (typeof value === 'number' && canOpenCampaignLevel(value, completed,
    value === mossCamp.id && readRound(storage, value) !== null)) return value
  const index = levels.findIndex(({ id }) => id === value)
  return index >= 0 && (index === 0 || completed.includes(levels[index - 1].id)) ? value : null
}

export function readRound(storage: GameStorage, mode: Mode): SavedRound | null {
  const value: unknown = storage.getSetting('round:' + mode, null)
  if (!object(value) || value.version !== 1 || !int(value.wave, 1, 1e9) ||
      !int(value.seed, 0, 0xffffffff)) return null
  const level = mode === 'endless' ? endlessLevel(value.seed, value.wave) : findCampaignLevel(mode)
  if (!level) return null
  const round = validateRound(value.round, level)
  return round ? { round, wave: value.wave, seed: value.seed } : null
}

export function validateRound(r: unknown, level: Level): Round | null {
  if (!object(r)) return null
  const { map, spawns } = level
  if (!int(r.tick, 0, 1e7) || !int(r.energy, 0, energyCap) || !int(r.lives, 0, 3) ||
      !int(r.cursor, 0, spawns.length) || !Array.isArray(r.units) || r.units.length > map.lanes.length * map.columns ||
      !Array.isArray(r.enemies) || r.enemies.length > r.cursor ||
      typeof r.phase !== 'string' || !['ready', 'playing', 'won', 'lost'].includes(r.phase)) return null
  const tick = r.tick
  const cursor = r.cursor
  let available = level.available
  if (r.loadout !== undefined) {
    if (!Array.isArray(r.loadout) || !r.loadout.every(isUnit) || !isValidLoadout(level, r.loadout)) return null
    available = r.loadout
  }
  if (spawns.filter((spawn) => spawn.tick <= tick).length !== cursor ||
      (r.phase === 'ready' && (tick !== 0 || cursor !== 0)) ||
      (r.phase === 'won' && (cursor !== spawns.length || r.enemies.length > 0)) ||
      ((r.phase === 'lost') !== (r.lives === 0))) return null
  const squares = new Set<string>()
  for (const u of r.units) {
    if (!object(u) || typeof u.lane !== 'number' || typeof u.col !== 'number' || !canDeployOn(map, u.lane, u.col) ||
        !isUnit(u.kind) || !available.includes(u.kind) || !int(u.hp, 1, units[u.kind].hp) ||
        !int(u.actionAt, 0, tick + 100) || squares.has(u.lane + ':' + u.col)) return null
    squares.add(u.lane + ':' + u.col)
  }
  const ids = new Set<number>()
  for (const e of r.enemies) {
    if (!object(e) || !int(e.id, 0, cursor - 1) || ids.has(e.id) || !isEnemy(e.kind)) return null
    const spawn = spawns[e.id]
    let lane = spawn.lane
    if (e.kind === 'boss') {
      const shifts = level.bossShifts ?? []
      if (!object(e.boss) || !int(e.boss.stage, 0, shifts.length) ||
          (e.boss.shiftAt !== 0 && (e.boss.stage === shifts.length ||
            !int(e.boss.shiftAt, tick + 1, tick + bossShiftTicks)))) return null
      lane = shifts[e.boss.stage - 1] ?? lane
    } else if (e.boss !== undefined) return null
    const path = map.lanes[lane]
    if (!path || e.lane !== lane || e.kind !== spawn.kind ||
        !int(e.x, path.camp * cellWidth + 1, path.entrance * cellWidth) ||
        !int(e.hp, 1, enemyTypes[e.kind].hp) || !int(e.biteAt, 0, tick + 20)) return null
    ids.add(e.id)
  }
  return r as unknown as Round
}

export function saveRound(storage: GameStorage, mode: Mode, value: SavedRound) {
  const { round, wave, seed } = value
  const { loadout, ...state } = round
  storage.setSetting('round:' + mode, { version: 1, round: {
    ...state, ...(loadout ? { loadout: [...loadout] } : {}),
    units: round.units.map((u) => ({ ...u })), enemies: round.enemies.map((e) => ({ ...e })),
  }, wave, seed } satisfies JsonValue)
}

export function clearSavedDefenseRound(storage: GameStorage) {
  const mode = getActiveMode(storage)
  if (mode !== null) storage.setSetting('round:' + mode, null)
}
