import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type { GameProps } from '../types'
import { moveTile, newPuzzleRound } from './engine'
import type { PuzzleRound, PuzzleSize } from './engine'
import { readPuzzleRecords, readPuzzleRound, readPuzzleSize, recordPuzzleWin, savePuzzleRound } from './storage'
import type { PuzzleRecords } from './storage'

export interface PuzzleView {
  round: PuzzleRound
  records: PuzzleRecords
}

export function initialPuzzleView(storage: GameProps['storage']): PuzzleView {
  const round = readPuzzleRound(storage) ?? newPuzzleRound(readPuzzleSize(storage))
  return { round, records: readPuzzleRecords(storage, round.size) }
}

export function mountPuzzle({ initial, storage, playSound, onChange }: {
  initial: PuzzleView
  storage: GameProps['storage']
  playSound: GameProps['playSound']
  onChange: (view: PuzzleView) => void
}) {
  let { round, records } = initial
  let startedAt: number | null = null
  let disposed = false
  const listeners = new AbortController()

  function snapshot(): PuzzleRound {
    return startedAt === null ? round : { ...round, elapsedMs: Math.floor(performance.now() - startedAt) }
  }

  function publish() {
    savePuzzleRound(storage, snapshot())
    onChange({ round: snapshot(), records })
  }

  function pause() {
    if (disposed || round.phase !== 'playing') return
    round = { ...snapshot(), phase: 'paused' }
    startedAt = null
    publish()
  }

  const timer = window.setInterval(() => {
    if (round.phase === 'playing') publish()
  }, 500)

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause()
  }, { signal: listeners.signal })
  window.addEventListener('pagehide', pause, { signal: listeners.signal })
  const nativeListener = Capacitor.isNativePlatform()
    ? App.addListener('appStateChange', ({ isActive }) => { if (!isActive) pause() }).catch(() => undefined)
    : undefined
  publish()

  return {
    pause,
    resume() {
      if (disposed || document.hidden || round.phase !== 'paused') return
      round = { ...round, phase: 'playing' }
      startedAt = performance.now() - round.elapsedMs
      playSound('click')
      publish()
    },
    move(value: number) {
      if (disposed || document.hidden) return
      const current = snapshot()
      const next = moveTile(current, value)
      if (next === current) return
      if (round.phase === 'ready') startedAt = performance.now()
      round = next
      if (round.phase === 'won') {
        startedAt = null
        records = recordPuzzleWin(storage, round)
      }
      publish()
      playSound(round.phase === 'won' ? 'merge' : 'click')
    },
    newRound(size: PuzzleSize) {
      if (disposed) return
      round = newPuzzleRound(size)
      records = readPuzzleRecords(storage, size)
      startedAt = null
      storage.setSetting('size', size)
      playSound('restart')
      publish()
    },
    dispose(save = true) {
      if (disposed) return
      if (save) {
        const current = snapshot()
        savePuzzleRound(storage, { ...current, phase: current.phase === 'playing' ? 'paused' : current.phase })
      }
      disposed = true
      window.clearInterval(timer)
      listeners.abort()
      void nativeListener?.then((listener) => listener?.remove()).catch(() => {})
    },
  }
}
