import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adjacentCells, formatPuzzleTime, isPermutation, isSolvable, isSolved, moveTile, newPuzzleRound, puzzleSizes, solvedTiles } from '../src/games/sliding/engine'
import type { PuzzleRound, PuzzleSize } from '../src/games/sliding/engine'
import { clearSavedPuzzle, readPuzzleRecords, readPuzzleRound, recordPuzzleWin, savePuzzleRound } from '../src/games/sliding/storage'
import { initialPuzzleView, mountPuzzle } from '../src/games/sliding/controller'
import type { GameStorage, JsonValue } from '../src/services/storage'

function memoryStorage() {
  const values = new Map<string, JsonValue>()
  return {
    getSetting: <T extends JsonValue>(key: string, fallback: T): T => (values.get(key) ?? fallback) as T,
    setSetting: (key: string, value: JsonValue) => { values.set(key, structuredClone(value)) },
    getHighScore: () => 0, saveHighScore: () => 0,
    getCompletedLevels: () => [], completeLevel: () => [],
  } satisfies GameStorage
}

function nearWin(size: PuzzleSize): PuzzleRound {
  const tiles = solvedTiles(size)
  const last = tiles.length - 1
  ;[tiles[last - 1], tiles[last]] = [tiles[last], tiles[last - 1]]
  return { size, tiles, moves: 0, elapsedMs: 0, phase: 'ready' }
}

test('all sizes generate valid, unsolved, solvable boards across 1500 seeded shuffles', () => {
  let seed = 23872
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32 }
  for (const size of puzzleSizes) {
    for (let i = 0; i < 500; i++) {
      const round = newPuzzleRound(size, random)
      assert.ok(isPermutation(round.tiles, size))
      assert.ok(isSolvable(round.tiles, size))
      assert.equal(isSolved(round.tiles), false)
      for (const cell of adjacentCells(round.tiles.indexOf(0), size)) {
        assert.ok(isSolvable(moveTile(round, round.tiles[cell]).tiles, size))
      }
    }
  }
})

test('parity rejects swapped numbered tiles for both odd and even widths', () => {
  for (const size of puzzleSizes) {
    const tiles = solvedTiles(size)
    assert.ok(isSolvable(tiles, size))
    ;[tiles[0], tiles[1]] = [tiles[1], tiles[0]]
    assert.equal(isSolvable(tiles, size), false)
    assert.ok(isSolvable(nearWin(size).tiles, size))
    assert.equal(isSolved(newPuzzleRound(size, () => 0.999999).tiles), false)
  }
})

test('moves are adjacent, never wrap rows, preserve input and stop after winning', () => {
  const round = nearWin(3)
  const before = structuredClone(round)
  assert.equal(moveTile(round, 1), round)
  assert.equal(moveTile(round, 0), round)
  assert.equal(moveTile(round, 99), round)
  const won = moveTile(round, 8)
  assert.equal(won.phase, 'won')
  assert.equal(won.moves, 1)
  assert.deepEqual(round, before)
  assert.deepEqual(won.tiles, solvedTiles(3))
  assert.equal(moveTile(won, 8), won)
  assert.equal(moveTile({ ...round, phase: 'paused' }, 8).moves, 0)
  assert.deepEqual(adjacentCells(3, 3), [0, 6, 4])
})

test('versioned saves resume paused and reject corrupt or impossible rounds', () => {
  const storage = memoryStorage()
  const playing = { ...nearWin(4), moves: 12, elapsedMs: 2345, phase: 'playing' as const }
  savePuzzleRound(storage, playing)
  assert.deepEqual(readPuzzleRound(storage), { ...playing, phase: 'paused' })
  for (const patch of [
    { version: 9 }, { size: 6 }, { tiles: [1, 1, 0] }, { moves: -1 }, { moves: 0.5 },
    { elapsedMs: Infinity }, { phase: 'won' }, { phase: ['playing'] },
    { phase: 'ready' }, { tiles: solvedTiles(4) }, { moves: 0 },
    { tiles: [2, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0] },
  ]) {
    storage.setSetting('round', { version: 1, ...playing, ...patch })
    assert.equal(readPuzzleRound(storage), null, JSON.stringify(patch))
  }
  savePuzzleRound(storage, moveTile(nearWin(3), 8))
  assert.equal(readPuzzleRound(storage)?.phase, 'won')
})

test('minimum records are independent per size and survive manual restart', () => {
  const storage = memoryStorage()
  const win = { ...nearWin(4), phase: 'won' as const, moves: 50, elapsedMs: 30000 }
  recordPuzzleWin(storage, win)
  recordPuzzleWin(storage, { ...win, moves: 60, elapsedMs: 20000 })
  recordPuzzleWin(storage, { ...win, moves: 40, elapsedMs: 40000 })
  clearSavedPuzzle(storage)
  assert.deepEqual(readPuzzleRecords(storage, 4), { wins: 3, bestMoves: 40, bestTime: 20000 })
  assert.deepEqual(readPuzzleRecords(storage, 3), { wins: 0, bestMoves: null, bestTime: null })
  assert.equal(readPuzzleRound(storage), null)
  assert.equal(formatPuzzleTime(3661000), '1:01:01')
})

test('controller pauses on background, saves on exit, records wins once and never restores a reset round', (t) => {
  const documentTarget = Object.assign(new EventTarget(), { hidden: false })
  const windowTarget = Object.assign(new EventTarget(), { setInterval: () => 1, clearInterval: () => {} })
  Object.assign(globalThis, { document: documentTarget, window: windowTarget })
  let now = 1000
  t.mock.method(performance, 'now', () => now)
  const storage = memoryStorage()
  const initial = { round: nearWin(3), records: readPuzzleRecords(storage, 3) }
  const controller = mountPuzzle({ initial, storage, playSound: () => {}, onChange: () => {} })
  controller.move(5)
  now += 2000
  documentTarget.hidden = true
  documentTarget.dispatchEvent(new Event('visibilitychange'))
  assert.equal(readPuzzleRound(storage)?.elapsedMs, 2000)
  assert.equal(readPuzzleRound(storage)?.phase, 'paused')
  controller.move(5)
  assert.equal(readPuzzleRound(storage)?.moves, 1)
  now += 9000
  documentTarget.hidden = false
  controller.resume()
  now += 1000
  controller.move(5)
  controller.move(8)
  assert.equal(readPuzzleRound(storage)?.phase, 'won')
  assert.equal(readPuzzleRecords(storage, 3).bestTime, 3000)
  controller.move(8)
  controller.dispose()
  const reopened = mountPuzzle({ initial: initialPuzzleView(storage), storage, playSound: () => {}, onChange: () => {} })
  assert.equal(readPuzzleRecords(storage, 3).wins, 1)
  reopened.newRound(5)
  assert.equal(readPuzzleRound(storage)?.size, 5)
  reopened.dispose(false)
  clearSavedPuzzle(storage)
  reopened.dispose()
  assert.equal(readPuzzleRound(storage), null)
  const savedOnExit = mountPuzzle({ initial, storage, playSound: () => {}, onChange: () => {} })
  savedOnExit.move(5)
  now += 1250
  savedOnExit.dispose()
  assert.equal(readPuzzleRound(storage)?.phase, 'paused')
  assert.equal(readPuzzleRound(storage)?.elapsedMs, 1250)
  delete (globalThis as Record<string, unknown>).document
  delete (globalThis as Record<string, unknown>).window
})
