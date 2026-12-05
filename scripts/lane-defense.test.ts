import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newRound, place, step, tutorial } from '../src/games/lane-defense/engine'

test('first placement starts the tutorial, rejects invalid or duplicate cells, and charges once', () => {
  const start = newRound()
  assert.equal(step(start, tutorial), start)
  for (const [lane, col] of [[-1, 0], [1, 0], [0, 5], [0, 0.5]]) assert.equal(place(start, tutorial, lane, col), start)
  const next = place(start, tutorial, 0, 1)
  assert.equal(next.phase, 'playing')
  assert.equal(next.energy, 70)
  assert.equal(place(next, tutorial, 0, 1), next)
  const two = place(next, tutorial, 0, 3)
  assert.equal(place(two, tutorial, 0, 4), two)
})

test('two different simple tutorial openings clear without leaks', () => {
  for (const [a, b] of [[1, 3], [0, 4]]) {
    let round = place(place(newRound(), tutorial, 0, a), tutorial, 0, b)
    for (let i = 0; i < 900; i++) round = step(round, tutorial)
    assert.equal(round.phase, 'won')
    assert.equal(round.lives, 3)
    assert.equal(round.enemies.length, 0)
    assert.equal(step(round, tutorial), round)
  }
})

test('each unblocked enemy leaks once, losses stop further processing', () => {
  let round = { ...newRound(), phase: 'playing' as const }
  let result = step(round, tutorial)
  while (result.tick < 900 && result.phase === 'playing') result = step(result, tutorial)
  assert.equal(result.phase, 'lost')
  assert.equal(result.lives, 0)
  assert.equal(step(result, tutorial), result)
})
