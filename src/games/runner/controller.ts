import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type { GameProps } from '../types'
import {
  advanceRunner,
  jumpRunner,
  newRunnerRound,
  pauseRunner,
  resumeRunner,
  runnerMetersFromScore,
  setRunnerDuck,
  startRunner,
} from './engine'
import type { RunnerRound } from './engine'
import { readRunnerRecords, readRunnerRound, recordRunnerFinish, saveRunnerRound } from './storage'
import type { RunnerRecords } from './storage'

export interface RunnerView {
  round: RunnerRound
  runId: string
  records: RunnerRecords
  countdown: number | null
  milestone: number | null
}

interface RunnerControllerOptions {
  initial: RunnerView
  storage: GameProps['storage']
  playSound: GameProps['playSound']
  onFrame: (round: RunnerRound) => void
  onChange: (view: RunnerView) => void
}

function createRun() {
  const runId = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  return { runId, round: newRunnerRound() }
}

export function initialRunnerView(storage: GameProps['storage']): RunnerView {
  const saved = readRunnerRound(storage) ?? createRun()
  return { ...saved, records: readRunnerRecords(storage), countdown: null, milestone: null }
}

export function mountRunner({ initial, storage, playSound, onFrame, onChange }: RunnerControllerOptions) {
  let { round, runId, records } = initial
  let disposed = false
  let animationFrame: number | undefined
  let countdownTimer: number | undefined
  let countdown: number | null = null
  let previousTime: number | null = null
  let lastPublication = round.elapsed
  let lastSave = round.elapsed
  let lastMilestone = Math.floor(runnerMetersFromScore(round.score) / 100)
  let milestone: number | null = null
  let milestoneUntil = 0
  let startingBest = records.best
  let recordAnnounced = false
  const duckSources = new Set<string>()
  const pressedKeys = new Set<string>()
  const listeners = new AbortController()

  function view(): RunnerView {
    return { round, runId, records, countdown, milestone }
  }

  function publish() {
    lastPublication = round.elapsed
    onFrame(round)
    onChange(view())
  }

  function checkpoint() {
    saveRunnerRound(storage, round, runId)
    records = { ...records, best: storage.saveHighScore(round.score) }
    lastSave = round.elapsed
  }

  function stopFrames() {
    if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame)
    animationFrame = undefined
    previousTime = null
  }

  function stopCountdown() {
    if (countdownTimer !== undefined) window.clearTimeout(countdownTimer)
    countdownTimer = undefined
    countdown = null
  }

  function clearHeldInputs() {
    duckSources.clear()
    pressedKeys.clear()
    round = setRunnerDuck(round, false)
  }

  function pause() {
    if (disposed || (round.phase !== 'playing' && countdown === null)) return
    stopFrames()
    stopCountdown()
    clearHeldInputs()
    round = pauseRunner(round)
    milestone = null
    checkpoint()
    publish()
  }

  function frame(timestamp: number) {
    animationFrame = undefined
    if (disposed || round.phase !== 'playing') return
    const delta = previousTime === null ? 0 : (timestamp - previousTime) / 1000
    previousTime = timestamp
    if (delta > 0.5) {
      pause()
      return
    }
    round = advanceRunner(round, delta)
    records = { ...records, best: Math.max(records.best, round.score) }
    onFrame(round)
    if (round.phase === 'lost') {
      clearHeldInputs()
      checkpoint()
      records = recordRunnerFinish(storage, round, runId)
      milestone = null
      playSound('runnerHit')
      publish()
      return
    }
    const reachedMilestone = Math.floor(runnerMetersFromScore(round.score) / 100)
    if (reachedMilestone > lastMilestone) {
      lastMilestone = reachedMilestone
      milestone = reachedMilestone * 100
      milestoneUntil = round.elapsed + 2
      playSound('runnerMilestone')
    }
    if (!recordAnnounced && startingBest > 0 && runnerMetersFromScore(round.score) > runnerMetersFromScore(startingBest)) {
      recordAnnounced = true
      playSound('runnerRecord')
    }
    if (milestone !== null && round.elapsed >= milestoneUntil) milestone = null
    if (round.elapsed - lastSave >= 0.5) checkpoint()
    if (round.elapsed - lastPublication >= 0.1) {
      lastPublication = round.elapsed
      onChange(view())
    }
    animationFrame = window.requestAnimationFrame(frame)
  }

  function beginFrames() {
    previousTime = null
    checkpoint()
    publish()
    animationFrame = window.requestAnimationFrame(frame)
  }

  function countdownStep() {
    countdownTimer = undefined
    if (disposed || countdown === null) return
    if (document.hidden) {
      pause()
      return
    }
    if (countdown > 1) {
      countdown--
      playSound('click')
      publish()
      countdownTimer = window.setTimeout(countdownStep, 1000)
    } else {
      countdown = null
      round = resumeRunner(round)
      beginFrames()
    }
  }

  function startOrResume() {
    if (disposed || document.hidden || round.phase === 'playing' || countdown !== null) return
    clearHeldInputs()
    if (round.phase === 'paused') {
      countdown = 3
      publish()
      countdownTimer = window.setTimeout(countdownStep, 1000)
      return
    }
    if (round.phase === 'lost') {
      const fresh = createRun()
      round = fresh.round
      runId = fresh.runId
      lastSave = 0
      lastMilestone = 0
      milestone = null
      startingBest = records.best
      recordAnnounced = false
    }
    round = startRunner(round)
    beginFrames()
  }

  function jump() {
    if (disposed || document.hidden || countdown !== null) return
    if (round.phase === 'ready' || round.phase === 'lost') startOrResume()
    if (round.phase !== 'playing') return
    const next = jumpRunner(round)
    if (next === round) return
    round = next
    playSound('runnerJump')
    checkpoint()
    publish()
  }

  function duck(source: string, held: boolean) {
    if (disposed) return
    if (held && (document.hidden || round.phase !== 'playing' || countdown !== null)) return
    if (held) duckSources.add(source)
    else duckSources.delete(source)
    const next = setRunnerDuck(round, duckSources.size > 0)
    if (next === round) return
    round = next
    checkpoint()
    publish()
  }

  window.addEventListener('keydown', (event) => {
    const target = event.target
    if (target instanceof Element) {
      if (target.closest('input, textarea, select, [contenteditable="true"]')) return
      if (target.closest('button') && ['Space', 'Enter'].includes(event.code)) return
    }
    const isJump = ['Space', 'ArrowUp', 'KeyW'].includes(event.code)
    const isDuck = ['ArrowDown', 'KeyS'].includes(event.code)
    const isPause = ['Escape', 'KeyP'].includes(event.code)
    if (!isJump && !isDuck && !isPause) return
    event.preventDefault()
    if (event.repeat || pressedKeys.has(event.code)) return
    pressedKeys.add(event.code)
    if (isJump) jump()
    if (isDuck) duck(`key:${event.code}`, true)
    if (isPause) {
      if (round.phase === 'playing' || countdown !== null) pause()
      else if (round.phase === 'paused') startOrResume()
    }
  }, { signal: listeners.signal })

  window.addEventListener('keyup', (event) => {
    pressedKeys.delete(event.code)
    if (['ArrowDown', 'KeyS'].includes(event.code)) duck(`key:${event.code}`, false)
  }, { signal: listeners.signal })
  window.addEventListener('blur', pause, { signal: listeners.signal })
  window.addEventListener('pagehide', pause, { signal: listeners.signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  }, { signal: listeners.signal })

  const nativeListener = Capacitor.isNativePlatform()
    ? App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) pause()
    }).catch(() => undefined)
    : undefined

  if (round.phase === 'lost') records = recordRunnerFinish(storage, round, runId)
  checkpoint()
  publish()
  return {
    startOrResume,
    jump,
    duck,
    pause,
    dispose(save = true) {
      if (disposed) return
      stopFrames()
      stopCountdown()
      clearHeldInputs()
      if (save) {
        round = pauseRunner(round)
        checkpoint()
      } else {
        storage.saveHighScore(round.score)
      }
      disposed = true
      listeners.abort()
      void nativeListener?.then((listener) => listener?.remove()).catch(() => {})
    },
  }
}
