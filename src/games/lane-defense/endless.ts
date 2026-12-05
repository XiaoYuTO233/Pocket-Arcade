import { energyCap, units } from './balance'
import type { EnemyKind } from './balance'
import { expandedRoster } from './campaign'
import { newRound, ticksPerSecond } from './engine'
import type { Round } from './engine'
import type { Level, Spawn } from './levels'
import { canDeployOn, maps } from './maps'

export type EndlessRulesVersion = 1 | 2
export const currentEndlessRules: EndlessRulesVersion = 2

const threatIntroductions = [
  { kind: 'dash', wave: 2 },
  { kind: 'tank', wave: 3 },
  { kind: 'acid', wave: 4 },
  { kind: 'hopper', wave: 6 },
  { kind: 'brood', wave: 8 },
] as const
const threatPatterns = [
  ['dash', 'hopper', 'brood'],
  ['tank', 'acid', 'brood'],
] as const satisfies readonly (readonly EnemyKind[])[]

function waveRandom(seed: number, wave: number) {
  let state = (seed ^ Math.imul(wave, 0x9e3779b1)) >>> 0
  return (max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return (state >>> 12) % max
  }
}

function laneOrder(lanes: number, draw: (max: number) => number) {
  const order = Array.from({ length: lanes }, (_, lane) => lane)
  for (let i = order.length - 1; i > 0; i--) {
    const other = draw(i + 1)
    const lane = order[i]
    order[i] = order[other]
    order[other] = lane
  }
  return order
}

function legacyEndlessLevel(seed: number, wave: number): Level {
  const map = maps.legacyThreeLanes
  const draw = waveRandom(seed, wave)
  const order = laneOrder(map.lanes.length, draw)
  const gap = Math.max(34, 70 - wave * 3)
  const count = Math.min(13, 5 + Math.floor(wave * .8))
  const spawns: Spawn[] = Array.from({ length: count }, (_, i) => {
    const roll = draw(10)
    const kind: EnemyKind = wave >= 3 && roll < Math.min(3, Math.floor(wave / 2)) ? 'tank'
      : wave >= 2 && roll < 5 ? 'dash' : 'grub'
    return { tick: 100 + i * gap + draw(14), lane: order[i % order.length], kind, wave: 1 }
  })
  return { id: 0, name: '无尽守夜', hint: '每波结束可重新布阵；营地耐久与防守单位会保留。',
    map, startingEnergy: 180, available: ['sentry','shield','frost','lantern'], spawns }
}

export function endlessLevel(seed: number, wave: number, rules: EndlessRulesVersion = currentEndlessRules): Level {
  if (rules === 1) return legacyEndlessLevel(seed, wave)

  const { map, name, hint } = wave >= 8
    ? { map: maps.windCrown, name: '风啸树冠', hint: '顺风路的敌人会加速，留意开战后的预警。' }
    : wave >= 4
      ? { map: maps.mistBridge, name: '雾溪木桥', hint: '积水格无法布阵。先补上新增路线的防守。' }
      : { map: maps.mossCamp, name: '苔灯营地', hint: '先布阵再开战；每波结束保留营地和存活友军。' }
  const draw = waveRandom(seed, wave)
  const order = laneOrder(map.lanes.length, draw)
  const pattern = draw(threatPatterns.length)
  const pressureLanes = order.slice(0, pattern === 0 ? 2 : 1)
  const availableThreats = threatIntroductions.filter(({ kind, wave: first }) =>
    wave >= first && threatPatterns[pattern].some((enemy) => enemy === kind))
  const newThreat = threatIntroductions.find(({ wave: first }) => wave === first)
  const threatLimit = Math.min(4, Math.floor((wave + 1) / 2))
  const count = Math.min(18, 6 + wave)
  const gap = Math.max(38, 90 - (wave - 1) * 3)
  let remainingThreats = threatLimit
  let tick = 7 * ticksPerSecond
  const spawns: Spawn[] = Array.from({ length: count }, (_, index) => {
    const lane = order[index % order.length]
    let kind: EnemyKind = 'grub'
    if (index >= order.length && remainingThreats > 0 && pressureLanes.includes(lane)) {
      const threat = index === order.length && newThreat ? newThreat
        : availableThreats.length ? availableThreats[draw(availableThreats.length)] : undefined
      if (threat) {
        kind = threat.kind
        remainingThreats--
      }
    }
    const spawn = { tick, lane, kind, wave: 1 }
    tick += gap + draw(12)
    return spawn
  })

  return {
    id: 0, name: `无尽守夜 · ${name}`, hint, map, startingEnergy: 220, available: expandedRoster, spawns,
    flare: true, ...(map === maps.windCrown ? { windLanes: [pressureLanes[0]] } : {}),
  }
}

export function nextEndlessRound(previous: Round, level: Level): Round {
  if (previous.phase !== 'won') return previous
  const loadout = previous.loadout?.filter((kind) => level.available.includes(kind))
  const available = loadout?.length ? loadout : level.available
  const survivors: Round['units'] = []
  let refund = 0
  for (const { ward, ...unit } of previous.units) {
    if (!canDeployOn(level.map, unit.lane, unit.col) || !available.includes(unit.kind)) {
      refund += units[unit.kind].cost
      continue
    }
    const next = { ...unit, actionAt: Math.max(0, unit.actionAt - previous.tick) }
    const until = (ward?.until ?? 0) - previous.tick
    survivors.push(ward && until > 0 && level.available.includes('moth')
      ? { ...next, ward: { hp: ward.hp, until } } : next)
  }
  return {
    ...newRound(level), energy: Math.min(energyCap, previous.energy + 45 + refund), lives: previous.lives,
    units: survivors, ...(loadout?.length ? { loadout } : {}),
  }
}

export function removeEndlessUnit(round: Round, lane: number, col: number): Round {
  if (round.phase !== 'ready') return round
  const next = round.units.filter((unit) => unit.lane !== lane || unit.col !== col)
  return next.length === round.units.length ? round : { ...round, units: next }
}
