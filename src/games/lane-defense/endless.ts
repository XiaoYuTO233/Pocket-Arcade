import { energyCap } from './balance'
import type { EnemyKind } from './balance'
import { newRound } from './engine'
import type { Round } from './engine'
import type { Level, Spawn } from './levels'
import { canDeployOn, maps } from './maps'

export function endlessLevel(seed: number, wave: number): Level {
  const map = maps.legacyThreeLanes
  let state = (seed ^ Math.imul(wave, 0x9e3779b1)) >>> 0
  function draw(max: number) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return (state >>> 12) % max
  }
  const order = map.lanes.map((_, lane) => lane)
  for (let i = order.length - 1; i > 0; i--) { const j = draw(i + 1); [order[i], order[j]] = [order[j], order[i]] }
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

export function nextEndlessRound(previous: Round, level: Level): Round {
  if (previous.phase !== 'won') return previous
  const units = previous.units
    .filter(({ lane, col, kind }) => canDeployOn(level.map, lane, col) && level.available.includes(kind))
    .map((unit) => ({ ...unit, actionAt: Math.max(0, unit.actionAt - previous.tick) }))
  return { ...newRound(level), energy: Math.min(energyCap, previous.energy + 45), lives: previous.lives, units }
}

export function removeEndlessUnit(round: Round, lane: number, col: number): Round {
  if (round.phase !== 'ready') return round
  const next = round.units.filter((unit) => unit.lane !== lane || unit.col !== col)
  return next.length === round.units.length ? round : { ...round, units: next }
}
