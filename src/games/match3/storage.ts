import type { GameStorage, JsonValue } from '../../services/storage'
import { cellCount, findPossibleMove, findRuns, fruitKind, goalsMet, matchStars } from './engine'
import type { MatchRound } from './engine'
import { matchLevels } from './levels'
import type { MatchLevel } from './levels'

export interface MatchBest { score: number; stars: number }
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000
const roundKey = (id: number) => `round:${id}`

export function readActiveMatchLevel(storage: GameStorage) {
  const id = storage.getSetting<JsonValue>('active-level', null)
  return matchLevels.find((level) => level.id === id) ?? null
}

export function clearSavedMatchRound(storage: GameStorage) {
  const level = readActiveMatchLevel(storage)
  if (level) storage.setSetting(roundKey(level.id), null)
}

export function readMatchRound(storage: GameStorage, level: MatchLevel): MatchRound | null {
  const saved = storage.getSetting<JsonValue>(roundKey(level.id), null)
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) || saved.version !== 1) return null
  const { levelId, board, ice, score, movesLeft, collected, phase } = saved
  if (levelId !== level.id || !Array.isArray(board) || board.length !== cellCount ||
    !board.every((gem) => typeof gem === 'number' && Number.isInteger(gem) && gem >= 0 && gem <= 18 && (gem === 18 || fruitKind(gem) < level.colors)) ||
    !Array.isArray(ice) || ice.length !== cellCount || !ice.every((value, cell) => (value === 0 || value === 1) && (value === 0 || level.ice.includes(cell))) ||
    !isCount(score) || !isCount(movesLeft) || movesLeft > level.moves ||
    !Array.isArray(collected) || collected.length !== 6 || !collected.every(isCount) ||
    typeof phase !== 'string' || !['playing', 'paused', 'won', 'lost'].includes(phase) || findRuns(board as number[]).length) return null
  const round: MatchRound = { levelId: level.id, board: board as number[], ice: ice as number[], score, movesLeft, collected: collected as number[], phase: phase === 'playing' ? 'paused' : phase as MatchRound['phase'] }
  if ((phase === 'won') !== goalsMet(round, level) || (phase === 'lost') !== (movesLeft === 0 && !goalsMet(round, level))) return null
  if ((phase === 'playing' || phase === 'paused') && !findPossibleMove(round.board)) return null
  return round
}

export function saveMatchRound(storage: GameStorage, round: MatchRound) {
  storage.setSetting(roundKey(round.levelId), { version: 1, ...round })
}

export function readMatchBest(storage: GameStorage, levelId: number): MatchBest {
  const saved = storage.getSetting<JsonValue>(`best:${levelId}`, null)
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return { score: 0, stars: 0 }
  return { score: isCount(saved.score) ? saved.score : 0, stars: isCount(saved.stars) && saved.stars <= 3 ? saved.stars : 0 }
}

export function finishMatchLevel(storage: GameStorage, round: MatchRound, level: MatchLevel) {
  if (round.phase !== 'won') return
  const previous = readMatchBest(storage, level.id)
  storage.setSetting(`best:${level.id}`, { score: Math.max(previous.score, round.score), stars: Math.max(previous.stars, matchStars(round, level)) })
  storage.completeLevel(level.id)
}
