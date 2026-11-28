export const puzzleSizes = [3, 4, 5] as const
export type PuzzleSize = typeof puzzleSizes[number]
export type PuzzlePhase = 'ready' | 'playing' | 'paused' | 'won'
export interface PuzzleRound {
  size: PuzzleSize
  tiles: number[]
  moves: number
  elapsedMs: number
  phase: PuzzlePhase
}

export function isPuzzleSize(value: unknown): value is PuzzleSize {
  return puzzleSizes.some((size) => size === value)
}

export function solvedTiles(size: PuzzleSize) {
  return Array.from({ length: size * size }, (_, index) => (index + 1) % (size * size))
}

export function isSolved(tiles: readonly number[]) {
  return tiles.every((value, index) => value === (index + 1) % tiles.length)
}

export function isPermutation(tiles: unknown, size: PuzzleSize): tiles is number[] {
  return Array.isArray(tiles) && tiles.length === size * size &&
    tiles.every((value) => Number.isInteger(value) && value >= 0 && value < size * size) &&
    new Set(tiles).size === tiles.length
}

export function isSolvable(tiles: readonly number[], size: PuzzleSize) {
  let inversions = 0
  for (let i = 0; i < tiles.length; i++) {
    for (let j = i + 1; j < tiles.length; j++) {
      if (tiles[i] !== 0 && tiles[j] !== 0 && tiles[i] > tiles[j]) inversions++
    }
  }
  const rowFromBottom = size - Math.floor(tiles.indexOf(0) / size)
  return size % 2 === 1 ? inversions % 2 === 0 : (inversions + rowFromBottom) % 2 === 1
}

export function adjacentCells(blank: number, size: PuzzleSize) {
  return [blank - size, blank + size, blank - 1, blank + 1].filter((cell) => (
    cell >= 0 && cell < size * size &&
    Math.abs(Math.floor(cell / size) - Math.floor(blank / size)) +
      Math.abs(cell % size - blank % size) === 1
  ))
}

export function newPuzzleRound(size: PuzzleSize, random = Math.random): PuzzleRound {
  const tiles = solvedTiles(size)
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  }
  if (!isSolvable(tiles, size)) {
    const [a, b] = tiles.flatMap((value, index) => value ? [index] : []).slice(0, 2)
    ;[tiles[a], tiles[b]] = [tiles[b], tiles[a]]
  }
  // A shuffle must never start on the winning board.
  if (isSolved(tiles)) {
    const blank = tiles.length - 1
    ;[tiles[blank - 1], tiles[blank]] = [tiles[blank], tiles[blank - 1]]
  }
  return { size, tiles, moves: 0, elapsedMs: 0, phase: 'ready' }
}

export function moveTile(round: PuzzleRound, value: number): PuzzleRound {
  if (round.phase === 'paused' || round.phase === 'won' || value === 0) return round
  const cell = round.tiles.indexOf(value)
  const blank = round.tiles.indexOf(0)
  if (!adjacentCells(blank, round.size).includes(cell)) return round
  const tiles = [...round.tiles]
  ;[tiles[cell], tiles[blank]] = [tiles[blank], tiles[cell]]
  return { ...round, tiles, moves: round.moves + 1, phase: isSolved(tiles) ? 'won' : 'playing' }
}

export function formatPuzzleTime(elapsedMs: number) {
  const totalSeconds = Math.floor(elapsedMs / 1000)
  const seconds = String(totalSeconds % 60).padStart(2, '0')
  const minutes = Math.floor(totalSeconds / 60)
  return minutes < 60 ? `${String(minutes).padStart(2, '0')}:${seconds}`
    : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${seconds}`
}
