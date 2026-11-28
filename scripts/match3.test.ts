import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cellCount, createMatchBoard, findPossibleMove, findRuns, fruitKind, goalsMet, isAdjacent, newMatchRound, resolveMatchSwap } from '../src/games/match3/engine'
import { matchLevels } from '../src/games/match3/levels'
import { clearSavedMatchRound, finishMatchLevel, readMatchBest, readMatchRound, saveMatchRound } from '../src/games/match3/storage'
import { mountMatch } from '../src/games/match3/controller'
import type { GameStorage, JsonValue } from '../src/services/storage'

let seed = 1527
const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
function memoryStorage() {
  const values = new Map<string, JsonValue>()
  let complete: number[] = [], high = 0
  return {
    getSetting: <T extends JsonValue>(key: string, fallback: T): T => (values.has(key) ? structuredClone(values.get(key)) : fallback) as T,
    setSetting: (key: string, value: JsonValue) => { values.set(key, structuredClone(value)) },
    getHighScore: () => high, saveHighScore: (score: number) => high = Math.max(high, score),
    getCompletedLevels: () => complete, completeLevel: (id: number) => complete = [...new Set([...complete, id])],
  } satisfies GameStorage
}
const patterned = () => Array.from({ length: cellCount }, (_, cell) => (Math.floor(cell / 7) * 2 + cell % 7) % 5)
function stripeFixture(length: number) {
  const round = newMatchRound(matchLevels[0], random)
  round.board = patterned()
  for (let i = 0; i < length; i++) round.board[i] = 0
  round.board[2] = 1; round.board[9] = 0
  if (length === 5) round.board[5] = 2
  assert.equal(findRuns(round.board).length, 0)
  return round
}

test('all 12 levels generate settled boards with legal swaps, including constant random sources', () => {
  assert.equal(new Set(matchLevels.map((level) => level.id)).size, 12)
  for (const level of matchLevels) {
    assert.equal(new Set(level.ice).size, level.ice.length)
    for (let i = 0; i < 40; i++) {
      const round = newMatchRound(level, random)
      assert.equal(round.board.length, 49)
      assert.equal(findRuns(round.board).length, 0)
      assert.ok(findPossibleMove(round.board))
      assert.ok(round.board.every((value) => value >= 0 && value < level.colors))
    }
  }
  for (const value of [0, .99999]) {
    const board = createMatchBoard(5, () => value)
    assert.equal(findRuns(board).length, 0)
    assert.ok(findPossibleMove(board))
  }
})

test('invalid swaps never spend moves, never mutate input and do not wrap rows', () => {
  const level = matchLevels[0], round = newMatchRound(level, random)
  const original = structuredClone(round)
  assert.equal(isAdjacent(6, 7), false)
  for (const [a, b] of [[6, 7], [-1, 0], [0, 49], [0, 0], [0, 2]]) assert.equal(resolveMatchSwap(round, level, a, b, random), null)
  let invalid = false
  for (let cell = 0; cell < 48; cell++) {
    if (isAdjacent(cell, cell + 1) && !resolveMatchSwap(round, level, cell, cell + 1, random)) invalid = true
  }
  assert.ok(invalid)
  assert.deepEqual(round, original)
})

test('four and five matches generate stripes and rainbows; specials chain and clear ice', () => {
  const level = matchLevels[0]
  const four = resolveMatchSwap(stripeFixture(4), level, 2, 9, random)!
  assert.equal(four.round.movesLeft, level.moves - 1)
  assert.ok(four.frames[1].round.board.some((value) => value >= 6 && value < 12))
  const five = resolveMatchSwap(stripeFixture(5), level, 2, 9, random)!
  assert.ok(five.frames[1].round.board.includes(18))
  const round = newMatchRound(level, random)
  round.board[0] = 6; round.board[1] = 18
  round.ice.fill(1)
  const blast = resolveMatchSwap(round, level, 0, 1, random)!
  assert.ok(blast.frames[0].clearing.includes(6))
  for (const cell of blast.frames[0].clearing) assert.equal(blast.frames[0].round.ice[cell], 0)
  round.board[0] = 18
  const double = resolveMatchSwap(round, level, 0, 1, random)!
  assert.equal(double.frames[0].clearing.length, 49)
  assert.ok(double.round.score >= 49 * 30)
})

test('score, collection and ice goals are all required; last-move wins take priority over failure', () => {
  const level = { ...matchLevels[0], target: 1, collect: { kind: 0, count: 1 }, ice: [0] }
  const round = stripeFixture(4)
  round.movesLeft = 1; round.ice[0] = 1
  assert.equal(goalsMet(round, level), false)
  const win = resolveMatchSwap(round, level, 2, 9, random)!
  assert.equal(win.round.movesLeft, 0)
  assert.equal(win.round.phase, 'won')
  assert.equal(win.round.ice[0], 0)
  const loss = resolveMatchSwap(round, { ...level, target: 1e8 }, 2, 9, random)!
  assert.equal(loss.round.phase, 'lost')
  assert.equal(resolveMatchSwap({ ...round, phase: 'paused' }, level, 2, 9, random), null)
})

test('hundreds of guided turns settle without free moves or dead ends and preserve bounds', () => {
  for (const level of matchLevels) {
    let round = newMatchRound(level, random)
    while (round.phase === 'playing') {
      const previous = structuredClone(round)
      const move = findPossibleMove(round.board)!
      const result = resolveMatchSwap(round, level, ...move, random)!
      assert.deepEqual(round, previous)
      round = result.round
      assert.equal(round.movesLeft, previous.movesLeft - 1)
      assert.ok(round.score > previous.score)
      assert.equal(findRuns(round.board).length, 0)
      assert.ok(round.board.every((value) => value === 18 || (value >= 0 && value <= 17 && fruitKind(value) < level.colors)))
      assert.ok(round.collected.every((count, kind) => count >= previous.collected[kind]))
      assert.ok(round.ice.every((value, cell) => value <= previous.ice[cell]))
      if (round.phase === 'playing') assert.ok(findPossibleMove(round.board))
    }
  }
  const pathological = resolveMatchSwap(stripeFixture(4), matchLevels[0], 2, 9, () => 0)!
  assert.ok(pathological.frames.length <= 64)
  assert.equal(findRuns(pathological.round.board).length, 0)
})

test('saves validate structure and phase; restarting one level preserves records and other rounds', () => {
  const storage = memoryStorage(), level = matchLevels[0], round = newMatchRound(level, random)
  saveMatchRound(storage, round)
  assert.equal(readMatchRound(storage, level)?.phase, 'paused')
  for (const patch of [{ version: 2 }, { levelId: 2 }, { board: [0] }, { board: Array(49).fill(0) }, { ice: Array(49).fill(1) }, { collected: [-1, 0, 0, 0, 0, 0] }, { phase: ['playing'] }, { phase: 'won' }, { phase: 'lost' }, { movesLeft: 0 }, { movesLeft: level.moves + 1 }, { score: -1 }]) {
    storage.setSetting('round:1', { version: 1, ...round, ...patch })
    assert.equal(readMatchRound(storage, level), null, JSON.stringify(patch))
  }
  saveMatchRound(storage, newMatchRound(matchLevels[1], random))
  finishMatchLevel(storage, { ...round, phase: 'won', score: 1500 }, level)
  finishMatchLevel(storage, { ...round, phase: 'won', movesLeft: 1, score: 1200 }, level)
  assert.deepEqual(readMatchBest(storage, 1), { score: 1500, stars: 3 })
  storage.setSetting('active-level', 1)
  clearSavedMatchRound(storage)
  assert.equal(readMatchRound(storage, level), null)
  assert.ok(readMatchRound(storage, matchLevels[1]))
  assert.deepEqual(storage.getCompletedLevels(), [1])
  assert.equal(readMatchBest(storage, 1).score, 1500)
})

test('animation saves the settled outcome immediately; pause, disposal and restart cancel all frames', () => {
  const timers = new Map<number, () => void>()
  let id = 0
  const documentTarget = Object.assign(new EventTarget(), { hidden: false })
  const windowTarget = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }), setTimeout: (fn: () => void) => { timers.set(++id, fn); return id }, clearTimeout: (key: number) => timers.delete(key) })
  Object.assign(globalThis, { document: documentTarget, window: windowTarget })
  const storage = memoryStorage(), level = { ...matchLevels[0], target: 1 }
  let publications = 0
  const round = stripeFixture(4)
  const controller = mountMatch({ initial: { round, selected: null, hint: [], clearing: [], busy: false, combo: 0, message: '' }, level, storage, playSound: () => {}, onChange: () => publications++ })
  controller.swap(2, 9)
  assert.equal(readMatchRound(storage, level)?.phase, 'won')
  assert.deepEqual(storage.getCompletedLevels(), [1])
  assert.equal(timers.size, 1)
  controller.dispose(false)
  assert.equal(timers.size, 0)
  storage.setSetting('active-level', 1)
  clearSavedMatchRound(storage)
  controller.dispose()
  assert.equal(readMatchRound(storage, level), null)
  const active = mountMatch({ initial: { round, selected: null, hint: [], clearing: [], busy: false, combo: 0, message: '' }, level: matchLevels[0], storage, playSound: () => {}, onChange: () => publications++ })
  active.swap(2, 9)
  documentTarget.hidden = true
  documentTarget.dispatchEvent(new Event('visibilitychange'))
  assert.equal(timers.size, 0)
  assert.ok(['paused', 'won'].includes(readMatchRound(storage, matchLevels[0])!.phase))
  active.dispose()
  const last = publications
  documentTarget.dispatchEvent(new Event('visibilitychange'))
  assert.equal(publications, last)
  delete (globalThis as Record<string, unknown>).document
  delete (globalThis as Record<string, unknown>).window
})
