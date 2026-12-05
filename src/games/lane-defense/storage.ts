import type { GameStorage, JsonValue } from '../../services/storage'
import { energyCap, enemyTypes, hopDelay, rootDuration, units, wardDuration, wardHealth } from './balance'
import type { EnemyKind, UnitKind } from './balance'
import { canOpenCampaignLevel, currentCampaignRules, findCampaignLevel, isValidLoadout } from './campaign'
import type { CampaignRulesVersion } from './campaign'
import { bossShiftTicks, enemyMaxHp, ticksPerSecond } from './engine'
import type { Round } from './engine'
import { flareCooldown, flareDuration } from './items'
import { currentEndlessRules, endlessLevel } from './endless'
import type { EndlessRulesVersion } from './endless'
import { levels, mossCamp } from './levels'
import type { Level } from './levels'
import { canDeployOn, cellWidth } from './maps'

export type Mode = number | 'endless'
export interface SavedRound {
  round: Round
  wave: number
  seed: number
  rules: CampaignRulesVersion
  endlessRules?: EndlessRulesVersion
}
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
  if (!object(value) || !int(value.wave, 1, 1e9) || !int(value.seed, 0, 0xffffffff)) return null
  const rules = value.version === 1 ? 1 : value.version === 2 ? value.rules : undefined
  if (rules !== 1 && rules !== 2) return null
  let endlessRules: EndlessRulesVersion | undefined
  if (mode === 'endless') {
    const stored = value.version === 1 || value.endlessRules === undefined ? 1 : value.endlessRules
    if (stored !== 1 && stored !== 2) return null
    endlessRules = stored
  }
  const level = mode === 'endless' ? endlessLevel(value.seed, value.wave, endlessRules) : findCampaignLevel(mode, rules)
  if (!level) return null
  const round = validateRound(value.round, level)
  return round ? { round, wave: value.wave, seed: value.seed, rules, ...(endlessRules ? { endlessRules } : {}) } : null
}

export function validateRound(r: unknown, level: Level): Round | null {
  if (!object(r)) return null
  const { map, spawns } = level
  if (!int(r.tick, 0, 1e7) || !int(r.energy, 0, energyCap) || !int(r.lives, 0, 3) ||
      !int(r.cursor, 0, spawns.length) || !Array.isArray(r.units) || r.units.length > map.lanes.length * map.columns ||
      !Array.isArray(r.enemies) || r.enemies.length > r.cursor * 2 ||
      typeof r.phase !== 'string' || !['ready', 'playing', 'won', 'lost'].includes(r.phase)) return null
  const tick = r.tick
  const cursor = r.cursor
  if (r.flare !== undefined && (!level.flare || r.phase === 'ready' ||
      !object(r.flare) || !int(r.flare.lane, 0, map.lanes.length - 1) ||
      !int(r.flare.until, flareDuration, tick + flareDuration) ||
      r.flare.readyAt !== r.flare.until + flareCooldown - flareDuration)) return null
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
    if (u.ward !== undefined && (!level.available.includes('moth') || u.kind === 'root' ||
        !object(u.ward) || !int(u.ward.until, tick + 1, tick + wardDuration) ||
        !int(u.ward.hp, 1, wardHealth))) return null
    squares.add(u.lane + ':' + u.col)
  }
  const ids = new Set<number>()
  const broodParents = new Set<number>()
  for (const e of r.enemies) {
    if (!object(e) || !int(e.id, 0, spawns.length + cursor * 2 - 1) || ids.has(e.id) || !isEnemy(e.kind)) return null
    const hatchling = e.id >= spawns.length
    const spawnIndex = hatchling ? Math.floor((e.id - spawns.length) / 2) : e.id
    if (spawnIndex >= cursor) return null
    const spawn = spawns[spawnIndex]
    if (hatchling) {
      if (spawn.kind !== 'brood') return null
      broodParents.add(spawnIndex)
    }
    let lane = spawn.lane
    if (e.kind === 'boss') {
      const shifts = level.bossShifts ?? []
      if (!object(e.boss) || !int(e.boss.stage, 0, shifts.length) ||
          (e.boss.shiftAt !== 0 && (e.boss.stage === shifts.length ||
            !int(e.boss.shiftAt, tick + 1, tick + bossShiftTicks)))) return null
      lane = shifts[e.boss.stage - 1] ?? lane
    } else if (e.boss !== undefined) return null
    const path = map.lanes[lane]
    if (!path || e.lane !== lane || e.kind !== (hatchling ? 'grub' : spawn.kind) ||
        !int(e.x, path.camp * cellWidth + 1, path.entrance * cellWidth) ||
        !int(e.hp, 1, enemyMaxHp({ id: e.id, kind: e.kind }, spawns.length)) ||
        !int(e.biteAt, 0, tick + ticksPerSecond)) return null
    if (e.rootUntil !== undefined && (!level.available.includes('root') ||
        !int(e.rootUntil, tick + 1, tick + rootDuration))) return null
    if (e.jumpAt !== undefined && (e.kind !== 'hopper' ||
        (e.jumpAt !== 0 && !int(e.jumpAt, tick + 1, tick + hopDelay)))) return null
    ids.add(e.id)
  }
  if ([...broodParents].some((id) => ids.has(id))) return null
  return r as unknown as Round
}

export function saveRound(storage: GameStorage, mode: Mode, value: Omit<SavedRound, 'rules'> & { rules?: CampaignRulesVersion }) {
  const { round, wave, seed, rules = currentCampaignRules, endlessRules = currentEndlessRules } = value
  const { loadout, flare, ...state } = round
  storage.setSetting('round:' + mode, { version: 2, rules, round: {
    ...state, ...(loadout ? { loadout: [...loadout] } : {}), ...(flare ? { flare: { ...flare } } : {}),
    units: round.units.map((u) => ({ ...u })), enemies: round.enemies.map((e) => ({ ...e })),
  }, wave, seed, ...(mode === 'endless' ? { endlessRules } : {}) } satisfies JsonValue)
}

export function clearSavedDefenseRound(storage: GameStorage) {
  const mode = getActiveMode(storage)
  if (mode !== null) storage.setSetting('round:' + mode, null)
}
