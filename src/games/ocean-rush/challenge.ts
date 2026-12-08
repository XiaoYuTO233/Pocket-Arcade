import type { SoundEffect } from '../../services/audio'
import type { GameStorage, JsonValue } from '../../services/storage'
import { oceanPhysics } from './config'
import { newOceanRound } from './engine'
import type { OceanInput, OceanRound } from './engine'
import { advanceOceanGates, betterOceanChallenge, initialOceanGates, oceanChallengeCourses } from './modes'
import type { OceanChallengeId, OceanChallengeResult, OceanCourseMark, OceanGateProgress, OceanModeId } from './modes'
import { newOceanMonster } from './monster'
import { clearSavedOceanRound, initialOceanRecords, integerBetween, oceanStorageKeys, record, validOceanRound } from './storage'
import { advanceOceanWorld } from './world'
import type { OceanEvent } from './world'

const selectionKey = 'mode'
const initialRecords = { nextRoundSeq: 1, lastSettledRound: 0, best: null } as const

interface ChallengeRecords {
  nextRoundSeq: number
  lastSettledRound: number
  best: OceanChallengeResult | null
}

export interface OceanChallengeView {
  id: OceanChallengeId
  length: number
  gateCount: number
  gates: OceanGateProgress
  best: OceanChallengeResult | null
  completed: boolean
}

export function readOceanMode(storage: GameStorage): OceanModeId {
  const id = storage.getSetting(selectionKey, null as JsonValue)
  return typeof id === 'string' && Object.hasOwn(oceanChallengeCourses, id) ? id as OceanChallengeId : 'endless'
}

export function saveOceanMode(storage: GameStorage, id: OceanModeId) {
  storage.setSetting(selectionKey, id)
}

function challengeKeys(id: OceanChallengeId) {
  if (id === 'zigzag') return oceanStorageKeys.zigzag
  const { round, records } = oceanStorageKeys['time-trial']
  return { round: `${round}.${id}`, records: `${records}.${id}` }
}

export function clearActiveOceanRound(storage: GameStorage) {
  const id = readOceanMode(storage)
  if (id === 'endless') clearSavedOceanRound(storage)
  else storage.setSetting(challengeKeys(id).round, null)
}

export function createOceanChallenge(
  storage: GameStorage, id: OceanChallengeId, emit: (event: OceanEvent, tick: number) => void,
  playSound: (effect: SoundEffect) => void,
) {
  const course = oceanChallengeCourses[id]
  const keys = challengeKeys(id)
  const version = { version: 1, course: id } as const
  const gateCount = course.gates.length
  const coinCount = course.pickups.filter(({ kind }) => kind === 'coin').length
  const markers: readonly OceanCourseMark[] = [...course.gates,
    { kind: 'finish', distance: course.length, x: 0, width: oceanPhysics.waterWidth - 1 }]
  const monster = newOceanMonster()
  let pickups = course.pickups
  let gates = initialOceanGates

  function validResult(value: unknown): value is OceanChallengeResult {
    return record(value) && typeof value.completed === 'boolean' && integerBetween(value.ticks, 1)
      && integerBetween(value.coins, 0, coinCount) && integerBetween(value.passed, 0, gateCount)
      && integerBetween(value.longest, 0, value.passed)
  }

  function readRecords(): ChallengeRecords {
    const entry = storage.getSetting(keys.records, null as JsonValue)
    if (!record(entry) || entry.version !== version.version || entry.course !== id
      || !integerBetween(entry.lastSettledRound, 0, Number.MAX_SAFE_INTEGER - 2)
      || !integerBetween(entry.nextRoundSeq, entry.lastSettledRound + 1, Number.MAX_SAFE_INTEGER - 1)
      || (entry.best !== null && (!validResult(entry.best) || (id !== 'zigzag' && !entry.best.completed)))) return initialRecords
    return { nextRoundSeq: entry.nextRoundSeq, lastSettledRound: entry.lastSettledRound, best: entry.best }
  }

  function writeRecords(records: ChallengeRecords) {
    storage.setSetting(keys.records, { ...version, ...records, best: records.best ? { ...records.best } : null })
  }

  function current() {
    const entry = storage.getSetting(keys.round, null as JsonValue)
    return record(entry) && entry.version === version.version && entry.course === id ? entry : undefined
  }

  function clear(roundSeq: number) {
    if (current()?.roundSeq === roundSeq) storage.setSetting(keys.round, null)
  }

  function settle(roundSeq: number, result: OceanChallengeResult) {
    const records = readRecords()
    if (roundSeq > records.lastSettledRound && roundSeq < records.nextRoundSeq) {
      const best = betterOceanChallenge(id, result, records.best) ? result : records.best
      writeRecords({ ...records, lastSettledRound: roundSeq, best })
    }
    clear(roundSeq)
  }

  function validProgress(value: unknown, round: OceanRound): value is OceanGateProgress {
    const crossed = course.gates.filter(({ distance }) => distance <= round.distance).length
    return record(value) && value.next === crossed && integerBetween(value.passed, 0, crossed)
      && integerBetween(value.longest, 0, value.passed) && integerBetween(value.streak, 0, value.longest)
      && integerBetween(value.lastTick, crossed > 0 ? 1 : 0, crossed > 0 ? round.tick : 0)
  }

  function restore() {
    const entry = current()
    if (!entry || !integerBetween(entry.roundSeq, 1)) return undefined
    const { roundSeq, round } = entry
    const records = readRecords()
    if (entry.phase === 'terminal' && validResult(entry.result)) settle(roundSeq, entry.result)
    if (entry.phase === 'active' && roundSeq === records.nextRoundSeq - 1 && roundSeq > records.lastSettledRound
      && validOceanRound(round) && round.seed === course.seed && round.distance < course.length
      && round.coins <= coinCount && round.magnetUntil === 0
      && validProgress(entry.gates, round) && Array.isArray(entry.pickups)) {
      const ids = new Set(entry.pickups)
      if (ids.size === entry.pickups.length && [...ids].every((id) => integerBetween(id, 1, course.pickups.length))) {
        pickups = course.pickups.filter(({ id }) => ids.has(id))
        gates = entry.gates
        return { roundSeq, round }
      }
    }
    clear(roundSeq)
    return undefined
  }

  const saved = restore()
  let best = readRecords().best
  const world = {
    obstacles: course.obstacles, monster, markers,
    get activeGate() { return gates.next },
    get pickups() { return pickups },
    step(round: OceanRound, input: Readonly<OceanInput>) {
      if (round.health === 0 || round.distance >= course.length) return round
      const next = advanceOceanWorld(round, input, course.obstacles, { pickups, monster },
        (event) => emit(event, round.tick + 1), false)
      pickups = next.pickups
      const progress = advanceOceanGates(course.gates, gates, round, next.round)
      if (progress !== gates) playSound(progress.streak ? 'oceanCoin' : 'oceanFade')
      gates = progress
      return next.round
    },
  }

  function ownsRound(roundSeq: number) {
    const records = readRecords()
    return roundSeq === records.nextRoundSeq - 1 && roundSeq > records.lastSettledRound
  }

  return {
    saved, initial: saved?.round ?? newOceanRound(course.seed), world, clear,
    newRound() {
      pickups = course.pickups
      gates = initialOceanGates
      return newOceanRound(course.seed)
    },
    reserve() {
      const records = readRecords()
      writeRecords({ ...records, nextRoundSeq: records.nextRoundSeq + 1 })
      return records.nextRoundSeq
    },
    save(roundSeq: number, round: OceanRound) {
      const existing = current()
      if (!ownsRound(roundSeq) || (existing?.roundSeq === roundSeq
        && (existing.phase === 'terminal' || (record(existing.round) && integerBetween(existing.round.tick, round.tick + 1))))) return
      storage.setSetting(keys.round, { ...version, phase: 'active', roundSeq, round: { ...round, hitIds: [...round.hitIds] },
        gates: { ...gates }, pickups: pickups.map(({ id }) => id) })
    },
    isFinished(round: OceanRound) { return round.health === 0 || round.distance >= course.length },
    finish(roundSeq: number, round: OceanRound) {
      if (!ownsRound(roundSeq)) return
      const result: OceanChallengeResult = { ticks: round.tick, coins: round.coins, passed: gates.passed,
        longest: gates.longest, completed: round.health > 0 && round.distance >= course.length }
      storage.setSetting(keys.round, { ...version, phase: 'terminal', roundSeq, result: { ...result } })
      settle(roundSeq, result)
      best = readRecords().best
      if (result.completed) playSound('enter')
    },
    view(round: OceanRound): { records: typeof initialOceanRecords; challenge: OceanChallengeView } {
      return { records: initialOceanRecords, challenge: { id, length: course.length, gateCount, gates, best,
        completed: round.health > 0 && round.distance >= course.length } }
    },
  }
}
