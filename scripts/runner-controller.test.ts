import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialRunnerView, mountRunner } from '../src/games/runner/controller'
import type { RunnerView } from '../src/games/runner/controller'
import { newRunnerRound } from '../src/games/runner/engine'
import type { RunnerRound } from '../src/games/runner/engine'
import { clearSavedRunner, readRunnerRecords, readRunnerRound } from '../src/games/runner/storage'
import type { GameStorage, JsonValue } from '../src/services/storage'

function memoryStorage(): GameStorage {
  const values = new Map<string, JsonValue>()
  let best = 0
  return {
    getSetting<T extends JsonValue>(key: string, fallback: T): T {
      return (values.has(key) ? structuredClone(values.get(key)) : fallback) as T
    },
    setSetting(key, value) { values.set(key, structuredClone(value)) },
    getHighScore: () => best,
    saveHighScore(score) { best = Math.max(best, score); return best },
    getCompletedLevels: () => [],
    completeLevel: () => [],
  }
}

function createHarness(storage = memoryStorage(), initial?: RunnerView) {
  let nextId = 0
  const callbacks = new Map<number, FrameRequestCallback>()
  const timers = new Map<number, () => void>()
  const windowTarget = Object.assign(new EventTarget(), {
    requestAnimationFrame(callback: FrameRequestCallback) {
      callbacks.set(++nextId, callback)
      return nextId
    },
    cancelAnimationFrame(id: number) {
      callbacks.delete(id)
    },
    setTimeout(callback: () => void) {
      timers.set(++nextId, callback)
      return nextId
    },
    clearTimeout(id: number) { timers.delete(id) },
  })
  const documentTarget = Object.assign(new EventTarget(), { hidden: false })
  class TestElement {
    constructor(readonly isButton = false) {}
    closest(selector: string) { return this.isButton && selector === 'button' ? this : null }
  }
  Object.assign(globalThis, { window: windowTarget, document: documentTarget, Element: TestElement })
  let visible = newRunnerRound(1)
  let currentView: RunnerView = initial ?? {
    round: visible, runId: 'test-run-1', records: readRunnerRecords(storage), countdown: null, milestone: null,
  }
  const sounds: string[] = []
  let publications = 0
  const controller = mountRunner({
    initial: currentView,
    storage,
    playSound: (effect) => sounds.push(effect),
    onFrame(round) { visible = round },
    onChange(view) { currentView = view; publications++ },
  })
  return {
    controller,
    storage,
    sounds,
    windowTarget,
    documentTarget,
    get round(): RunnerRound { return visible },
    get view() { return currentView },
    get publications() { return publications },
    get pendingFrames() { return callbacks.size },
    get pendingTimers() { return timers.size },
    timeout() {
      const pending = [...timers.values()]
      timers.clear()
      pending.forEach((callback) => callback())
    },
    finishCountdown() {
      for (let count = 0; count < 3; count++) this.timeout()
    },
    tick(timestamp: number) {
      const pending = [...callbacks.values()]
      callbacks.clear()
      pending.forEach((callback) => callback(timestamp))
    },
    key(type: 'keydown' | 'keyup', code: string, repeat = false, onButton = false) {
      const event = new Event(type, { cancelable: true })
      Object.defineProperties(event, { code: { value: code }, repeat: { value: repeat } })
      if (onButton) Object.defineProperty(event, 'target', { value: new TestElement(true) })
      windowTarget.dispatchEvent(event)
      return event
    },
    dispose() {
      controller.dispose()
      delete (globalThis as Record<string, unknown>).window
      delete (globalThis as Record<string, unknown>).document
      delete (globalThis as Record<string, unknown>).Element
    },
  }
}

test('holding a jump key never repeats after landing, and button focus keeps native key handling', () => {
  const harness = createHarness()
  try {
    harness.controller.startOrResume()
    const buttonEvent = harness.key('keydown', 'Space', false, true)
    assert.equal(buttonEvent.defaultPrevented, false)
    assert.equal(harness.round.player.velocity, 0)
    harness.key('keydown', 'ArrowDown', false, true)
    assert.equal(harness.round.player.ducking, true)
    harness.key('keyup', 'ArrowDown')
    harness.key('keydown', 'Space')
    assert.ok(harness.round.player.velocity > 0)
    for (let frame = 0; frame <= 54; frame++) harness.tick(frame * 1000 / 60)
    assert.equal(harness.round.player.height, 0)
    harness.key('keydown', 'Space', true)
    harness.key('keydown', 'Space')
    assert.equal(harness.round.player.velocity, 0)
    harness.key('keyup', 'Space')
    harness.key('keydown', 'Space')
    assert.ok(harness.round.player.velocity > 0)
  } finally {
    harness.dispose()
  }
})

test('independent duck sources release correctly and pause clears held controls', () => {
  const harness = createHarness()
  try {
    harness.controller.startOrResume()
    harness.controller.duck('pointer:1', true)
    harness.controller.duck('pointer:2', true)
    harness.controller.duck('pointer:1', false)
    assert.equal(harness.round.player.ducking, true)
    harness.controller.duck('pointer:2', false)
    assert.equal(harness.round.player.ducking, false)
    harness.key('keydown', 'ArrowDown')
    harness.key('keydown', 'KeyS')
    harness.key('keyup', 'ArrowDown')
    assert.equal(harness.round.player.ducking, true)
    harness.controller.pause()
    assert.equal(harness.round.phase, 'paused')
    assert.equal(harness.round.player.duckHeld, false)
    harness.controller.startOrResume()
    harness.finishCountdown()
    harness.controller.duck('pointer:3', true)
    harness.controller.duck('pointer:3', false)
    assert.equal(harness.round.player.ducking, false)
  } finally {
    harness.dispose()
  }
})

test('background, lost window focus and a stalled frame pause instead of skipping obstacles', () => {
  const harness = createHarness()
  try {
    harness.controller.startOrResume()
    harness.tick(0)
    harness.tick(16)
    const distance = harness.round.distance
    harness.tick(900)
    assert.equal(harness.round.phase, 'paused')
    assert.equal(harness.round.distance, distance)
    assert.equal(harness.pendingFrames, 0)
    harness.controller.startOrResume()
    harness.windowTarget.dispatchEvent(new Event('blur'))
    assert.equal(harness.round.phase, 'paused')
    harness.controller.startOrResume()
    harness.documentTarget.hidden = true
    harness.documentTarget.dispatchEvent(new Event('visibilitychange'))
    assert.equal(harness.round.phase, 'paused')
    harness.controller.startOrResume()
    assert.equal(harness.round.phase, 'paused')
  } finally {
    harness.dispose()
  }
})

test('disposal cancels animation frames and all subsequent input and lifecycle events', () => {
  const harness = createHarness()
  harness.controller.startOrResume()
  assert.equal(harness.pendingFrames, 1)
  harness.controller.dispose()
  assert.equal(harness.pendingFrames, 0)
  const publications = harness.publications
  harness.key('keydown', 'Space')
  harness.key('keyup', 'ArrowDown')
  harness.windowTarget.dispatchEvent(new Event('blur'))
  harness.documentTarget.dispatchEvent(new Event('visibilitychange'))
  harness.controller.jump()
  harness.controller.duck('pointer:1', true)
  harness.controller.startOrResume()
  harness.tick(100)
  assert.equal(harness.publications, publications)
  harness.dispose()
})

test('continue counts down once with frozen physics, and background cancels all countdown callbacks', () => {
  const harness = createHarness()
  try {
    harness.controller.startOrResume()
    harness.tick(0)
    harness.tick(100)
    harness.controller.pause()
    const paused = structuredClone(harness.round)
    harness.controller.startOrResume()
    harness.controller.startOrResume()
    assert.equal(harness.view.countdown, 3)
    assert.equal(harness.pendingTimers, 1)
    assert.equal(harness.pendingFrames, 0)
    harness.controller.jump()
    harness.tick(1000)
    harness.timeout()
    assert.equal(harness.view.countdown, 2)
    assert.deepEqual(harness.round, paused)
    harness.documentTarget.hidden = true
    harness.documentTarget.dispatchEvent(new Event('visibilitychange'))
    assert.equal(harness.view.countdown, null)
    assert.equal(harness.pendingTimers, 0)
    harness.timeout()
    assert.equal(harness.round.phase, 'paused')
    harness.documentTarget.hidden = false
    harness.controller.startOrResume()
    harness.finishCountdown()
    assert.equal(harness.round.phase, 'playing')
    assert.equal(harness.round.ticks, paused.ticks)
    assert.equal(harness.pendingFrames, 1)
    harness.tick(5000)
    assert.equal(harness.round.ticks, paused.ticks)
    harness.tick(5017)
    assert.ok(harness.round.ticks > paused.ticks)
  } finally {
    harness.dispose()
  }
})

test('unmount and reload restore the same session paused, with best and exact obstacle state', () => {
  const first = createHarness()
  const storage = first.storage
  first.controller.startOrResume()
  for (let frame = 0; frame <= 60; frame++) first.tick(frame * 1000 / 60)
  const previous = structuredClone(first.round)
  const runId = first.view.runId
  first.dispose()
  const initial = initialRunnerView(storage)
  assert.equal(initial.runId, runId)
  assert.equal(initial.round.phase, 'paused')
  assert.equal(initial.round.ticks, previous.ticks)
  assert.deepEqual(initial.round.obstacles, previous.obstacles)
  const reopened = createHarness(storage, initial)
  try {
    assert.equal(reopened.view.records.best, previous.score)
    reopened.controller.startOrResume()
    reopened.finishCountdown()
    assert.equal(reopened.round.score, previous.score)
    assert.equal(reopened.round.seed, previous.seed)
  } finally {
    reopened.dispose()
  }
})

test('reset disposal cannot write an old round back or erase the best, including during countdown', () => {
  const harness = createHarness()
  try {
    harness.controller.startOrResume()
    harness.tick(0)
    harness.tick(200)
    harness.controller.pause()
    harness.controller.startOrResume()
    assert.equal(harness.pendingTimers, 1)
    harness.controller.dispose(false)
    clearSavedRunner(harness.storage)
    harness.controller.dispose()
    harness.timeout()
    assert.equal(harness.pendingTimers, 0)
    assert.equal(readRunnerRound(harness.storage), null)
    assert.ok(harness.storage.getHighScore() > 0)
    const fresh = initialRunnerView(harness.storage)
    assert.equal(fresh.round.phase, 'ready')
    assert.equal(fresh.round.score, 0)
  } finally {
    harness.dispose()
  }
})

test('a finished run records once across reload and retry gets a new identity', () => {
  const first = createHarness()
  first.controller.startOrResume()
  for (let frame = 0; frame < 240 && first.round.phase === 'playing'; frame++) first.tick(frame * 1000 / 60)
  assert.equal(first.round.phase, 'lost')
  assert.equal(first.view.records.runs, 1)
  const score = first.round.score
  const runId = first.view.runId
  assert.equal(first.view.records.totalDistance, score)
  assert.ok(first.sounds.includes('runnerHit'))
  const storage = first.storage
  first.dispose()
  const reopened = createHarness(storage, initialRunnerView(storage))
  try {
    assert.equal(reopened.view.records.runs, 1)
    assert.equal(reopened.view.records.totalDistance, score)
    reopened.controller.startOrResume()
    assert.notEqual(reopened.view.runId, runId)
    assert.equal(reopened.view.records.runs, 1)
    assert.equal(reopened.round.score, 0)
  } finally {
    reopened.dispose()
  }
})

test('an immediate manual restart retains the latest distance before the periodic checkpoint', () => {
  const harness = createHarness()
  try {
    harness.controller.startOrResume()
    harness.tick(0)
    harness.tick(200)
    const score = harness.round.score
    assert.ok(score > 0)
    assert.equal(harness.storage.getHighScore(), 0)
    harness.controller.dispose(false)
    clearSavedRunner(harness.storage)
    assert.equal(harness.storage.getHighScore(), score)
    assert.equal(readRunnerRound(harness.storage), null)
    assert.equal(initialRunnerView(harness.storage).records.best, score)
  } finally {
    harness.dispose()
  }
})

test('only successful jumps sound and surpassing a previous best sounds once', () => {
  const storage = memoryStorage()
  storage.saveHighScore(5)
  const harness = createHarness(storage)
  try {
    harness.controller.startOrResume()
    harness.controller.jump()
    harness.controller.jump()
    for (let frame = 0; frame <= 60; frame++) harness.tick(frame * 1000 / 60)
    assert.equal(harness.sounds.filter((effect) => effect === 'runnerJump').length, 1)
    assert.equal(harness.sounds.filter((effect) => effect === 'runnerRecord').length, 1)
    assert.ok(harness.view.records.best > 5)
  } finally {
    harness.dispose()
  }
})
