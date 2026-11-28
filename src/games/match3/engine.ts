import type { MatchLevel } from './levels'

export const boardSize = 7
export const cellCount = boardSize * boardSize
export type MatchPhase = 'playing' | 'paused' | 'won' | 'lost'
export interface MatchRound {
  levelId: number
  board: number[]
  ice: number[]
  score: number
  movesLeft: number
  collected: number[]
  phase: MatchPhase
}
export interface MatchFrame { round: MatchRound; clearing: number[]; combo: number }
export interface MatchTurn { round: MatchRound; frames: MatchFrame[]; shuffled: boolean }

// 0..5: fruit; 6..11: horizontal stripe; 12..17: vertical stripe; 18: rainbow.
export const fruitKind = (gem: number) => gem === 18 ? -1 : gem % 6
export const isAdjacent = (a: number, b: number) =>
  Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= 0 && a < cellCount && b < cellCount &&
  Math.abs(Math.floor(a / boardSize) - Math.floor(b / boardSize)) + Math.abs(a % boardSize - b % boardSize) === 1

export function findRuns(board: readonly number[]) {
  const runs: { cells: number[]; horizontal: boolean }[] = []
  for (const horizontal of [true, false]) {
    for (let line = 0; line < boardSize; line++) {
      let start = 0
      for (let end = 1; end <= boardSize; end++) {
        const at = (position: number) => horizontal ? line * boardSize + position : position * boardSize + line
        const kind = fruitKind(board[at(start)])
        if (end < boardSize && kind >= 0 && fruitKind(board[at(end)]) === kind) continue
        if (kind >= 0 && end - start >= 3) runs.push({ cells: Array.from({ length: end - start }, (_, i) => at(start + i)), horizontal })
        start = end
      }
    }
  }
  return runs
}

function swapped(board: readonly number[], a: number, b: number) {
  const next = [...board]
  ;[next[a], next[b]] = [next[b], next[a]]
  return next
}

export function findPossibleMove(board: readonly number[]): [number, number] | null {
  for (let a = 0; a < cellCount; a++) {
    for (const b of [a + 1, a + boardSize]) {
      if (!isAdjacent(a, b)) continue
      if (board[a] >= 6 || board[b] >= 6 || findRuns(swapped(board, a, b)).length > 0) return [a, b]
    }
  }
  return null
}

export function createMatchBoard(colors: number, random = Math.random) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const board: number[] = []
    for (let cell = 0; cell < cellCount; cell++) {
      const allowed = Array.from({ length: colors }, (_, kind) => kind).filter((kind) => !(
        (cell % boardSize >= 2 && board[cell - 1] === kind && board[cell - 2] === kind) ||
        (cell >= boardSize * 2 && board[cell - boardSize] === kind && board[cell - boardSize * 2] === kind)
      ))
      board.push(allowed[Math.floor(random() * allowed.length)])
    }
    if (findPossibleMove(board)) return board
  }
  // Bounded fallback also supports constant random sources without hanging.
  const board = Array.from({ length: cellCount }, (_, cell) => (Math.floor(cell / boardSize) * 2 + cell % boardSize) % colors)
  board[0] = 0; board[1] = 1; board[2] = 0; board[8] = 0
  return board
}

export function newMatchRound(level: MatchLevel, random = Math.random): MatchRound {
  return { levelId: level.id, board: createMatchBoard(level.colors, random), ice: Array.from({ length: cellCount }, (_, cell) => level.ice.includes(cell) ? 1 : 0), score: 0, movesLeft: level.moves, collected: Array(6).fill(0), phase: 'playing' }
}

export function goalsMet(round: MatchRound, level: MatchLevel) {
  return round.score >= level.target && (!level.collect || round.collected[level.collect.kind] >= level.collect.count) && round.ice.every((value) => value === 0)
}

export function resolveMatchSwap(round: MatchRound, level: MatchLevel, a: number, b: number, random = Math.random): MatchTurn | null {
  if (round.phase !== 'playing' || round.movesLeft <= 0 || !isAdjacent(a, b)) return null
  let board = swapped(round.board, a, b)
  let runs = findRuns(board)
  let triggered = [a, b].filter((cell) => board[cell] >= 6)
  if (runs.length === 0 && triggered.length === 0) return null
  const frames: MatchFrame[] = []
  let current: MatchRound = { ...round, board, ice: [...round.ice], collected: [...round.collected], movesLeft: round.movesLeft - 1 }
  let combo = 0
  let shuffled = false
  while (runs.length || triggered.length) {
    combo++
    const cleared = new Set(runs.flatMap(({ cells }) => cells))
    triggered.forEach((cell) => cleared.add(cell))
    const created = new Map<number, number>()
    for (const run of runs) {
      if (run.cells.length < 4) continue
      const candidates = [b, a, ...run.cells].filter((cell) => run.cells.includes(cell) && board[cell] < 6 && !created.has(cell))
      const anchor = candidates[0]
      if (anchor !== undefined) created.set(anchor, run.cells.length >= 5 ? 18 : (run.horizontal ? 6 : 12) + fruitKind(board[anchor]))
    }
    const activated = new Set<number>()
    const queue = [...cleared]
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i]
      if (board[cell] < 6 || activated.has(cell)) continue
      activated.add(cell)
      let blast: number[]
      if (board[cell] === 18) {
        const other = cell === a ? b : a
        const targetKind = triggered.includes(cell) ? fruitKind(board[other]) : Math.floor(random() * level.colors)
        blast = Array.from({ length: cellCount }, (_, index) => index).filter((index) => targetKind < 0 || fruitKind(board[index]) === targetKind)
      } else if (board[cell] < 12) {
        blast = Array.from({ length: boardSize }, (_, col) => Math.floor(cell / boardSize) * boardSize + col)
      } else {
        blast = Array.from({ length: boardSize }, (_, row) => row * boardSize + cell % boardSize)
      }
      for (const index of blast) if (!cleared.has(index)) { cleared.add(index); queue.push(index) }
    }
    const collected = [...current.collected]
    for (const cell of cleared) { const kind = fruitKind(board[cell]); if (kind >= 0) collected[kind]++ }
    current = { ...current, board, collected, ice: current.ice.map((value, cell) => cleared.has(cell) ? 0 : value), score: current.score + cleared.size * 30 * combo }
    frames.push({ round: current, clearing: [...cleared], combo })
    const next = [...board]
    for (let col = 0; col < boardSize; col++) {
      const remaining: number[] = []
      for (let row = boardSize - 1; row >= 0; row--) {
        const cell = row * boardSize + col
        if (created.has(cell)) remaining.push(created.get(cell)!)
        else if (!cleared.has(cell)) remaining.push(board[cell])
      }
      for (let row = boardSize - 1; row >= 0; row--) next[row * boardSize + col] = remaining[boardSize - 1 - row] ?? Math.floor(random() * level.colors)
    }
    board = next
    current = { ...current, board }
    frames.push({ round: current, clearing: [], combo })
    runs = findRuns(board)
    triggered = []
    if (combo >= 32 && runs.length) { board = createMatchBoard(level.colors, random); current = { ...current, board }; runs = []; shuffled = true }
  }
  const phase = goalsMet(current, level) ? 'won' : current.movesLeft === 0 ? 'lost' : 'playing'
  if (phase === 'playing' && !findPossibleMove(board)) { board = createMatchBoard(level.colors, random); shuffled = true }
  return { round: { ...current, board, phase }, frames, shuffled }
}

export function matchStars(round: MatchRound, level: MatchLevel) {
  return round.phase !== 'won' ? 0 : 1 + Number(round.movesLeft >= Math.ceil(level.moves * .2)) + Number(round.movesLeft >= Math.ceil(level.moves * .4))
}
