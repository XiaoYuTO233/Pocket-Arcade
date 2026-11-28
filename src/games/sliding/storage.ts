import type { GameStorage, JsonValue } from '../../services/storage'
import { isPermutation, isPuzzleSize, isSolvable, isSolved } from './engine'
import type { PuzzleRound, PuzzleSize } from './engine'

export interface PuzzleRecords {
  wins: number
  bestMoves: number | null
  bestTime: number | null
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

export function readPuzzleRound(storage: GameStorage): PuzzleRound | null {
  const saved = storage.getSetting<JsonValue>('round', null)
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) || saved.version !== 1) return null
  const { size, tiles, moves, elapsedMs, phase } = saved
  if (!isPuzzleSize(size) || !isPermutation(tiles, size) || !isSolvable(tiles, size) ||
    !isCount(moves) || !isCount(elapsedMs) ||
    typeof phase !== 'string' || !['ready', 'playing', 'paused', 'won'].includes(phase)) return null
  const solved = isSolved(tiles)
  if ((phase === 'won') !== solved || (phase === 'ready' && (moves !== 0 || elapsedMs !== 0)) ||
    (phase !== 'ready' && moves === 0)) return null
  return { size, tiles: [...tiles], moves, elapsedMs,
    phase: phase === 'playing' ? 'paused' : phase as PuzzleRound['phase'] }
}

export function savePuzzleRound(storage: GameStorage, round: PuzzleRound) {
  storage.setSetting('round', { version: 1, ...round })
}

export function clearSavedPuzzle(storage: GameStorage) {
  storage.setSetting('round', null)
}

export function readPuzzleSize(storage: GameStorage): PuzzleSize {
  const saved = storage.getSetting<JsonValue>('size', 4)
  return isPuzzleSize(saved) ? saved : 4
}

export function readPuzzleRecords(storage: GameStorage, size: PuzzleSize): PuzzleRecords {
  const saved = storage.getSetting<JsonValue>(`records:${size}`, null)
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return { wins: 0, bestMoves: null, bestTime: null }
  }
  return {
    wins: isCount(saved.wins) ? saved.wins : 0,
    bestMoves: isCount(saved.bestMoves) && saved.bestMoves > 0 ? saved.bestMoves : null,
    bestTime: isCount(saved.bestTime) ? saved.bestTime : null,
  }
}

export function recordPuzzleWin(storage: GameStorage, round: PuzzleRound): PuzzleRecords {
  const previous = readPuzzleRecords(storage, round.size)
  const next = {
    wins: previous.wins + 1,
    bestMoves: previous.bestMoves === null ? round.moves : Math.min(previous.bestMoves, round.moves),
    bestTime: previous.bestTime === null ? round.elapsedMs : Math.min(previous.bestTime, round.elapsedMs),
  }
  storage.setSetting(`records:${round.size}`, next)
  return next
}
