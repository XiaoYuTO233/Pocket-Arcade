import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import type { GameProps } from '../types'
import { findPossibleMove, newMatchRound, resolveMatchSwap } from './engine'
import type { MatchRound } from './engine'
import type { MatchLevel } from './levels'
import { finishMatchLevel, readMatchRound, saveMatchRound } from './storage'

export interface MatchView {
  round: MatchRound
  selected: number | null
  hint: number[]
  clearing: number[]
  busy: boolean
  combo: number
  message: string
}

export function initialMatchView(storage: GameProps['storage'], level: MatchLevel): MatchView {
  return { round: readMatchRound(storage, level) ?? newMatchRound(level), selected: null, hint: [], clearing: [], busy: false, combo: 0, message: '交换相邻水果，三个相同即可消除。' }
}

export function mountMatch({ initial, level, storage, playSound, onChange }: {
  initial: MatchView; level: MatchLevel; storage: GameProps['storage']; playSound: GameProps['playSound']; onChange: (view: MatchView) => void
}) {
  let settled = initial.round
  let view = initial
  let disposed = false
  let timer: number | undefined
  const listeners = new AbortController()
  function publish(patch: Partial<MatchView>) { view = { ...view, ...patch }; onChange(view) }
  function stopAnimation() { if (timer !== undefined) window.clearTimeout(timer); timer = undefined }
  function pause() {
    if (disposed) return
    stopAnimation()
    if (settled.phase === 'playing') settled = { ...settled, phase: 'paused' }
    saveMatchRound(storage, settled)
    publish({ round: settled, selected: null, hint: [], clearing: [], busy: false })
  }
  function swap(a: number, b: number) {
    if (disposed || document.hidden || view.busy || settled.phase !== 'playing') return
    const result = resolveMatchSwap(settled, level, a, b)
    if (!result) { publish({ selected: null, hint: [], message: '这一步没有形成三连，不扣步数。' }); playSound('click'); return }
    settled = result.round
    // Persist the entire resolved turn before animation; leaving midway never loses a move.
    finishMatchLevel(storage, settled, level)
    storage.saveHighScore(settled.score)
    saveMatchRound(storage, settled)
    let index = 0
    function frame() {
      if (disposed) return
      const current = result!.frames[index++]
      if (!current) {
        timer = undefined
        publish({ round: settled, selected: null, hint: [], clearing: [], busy: false,
          message: settled.phase === 'won' ? '目标达成，闯关成功！' : settled.phase === 'lost' ? '步数用完了，再试一次吧。' : result!.shuffled ? '暂无可用交换，已自动整理棋盘。' : '继续寻找下一组水果吧。' })
        return
      }
      publish({ round: current.round, selected: null, hint: [], busy: true, clearing: current.clearing, combo: current.combo,
        message: current.combo > 1 ? `${current.combo} 连消！` : '消除成功！' })
      if (current.clearing.length) playSound('merge')
      timer = window.setTimeout(frame, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 30 : 160)
    }
    frame()
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause() }, { signal: listeners.signal })
  window.addEventListener('pagehide', pause, { signal: listeners.signal })
  const nativeListener = Capacitor.isNativePlatform()
    ? App.addListener('appStateChange', ({ isActive }) => { if (!isActive) pause() }).catch(() => undefined) : undefined
  saveMatchRound(storage, settled)
  return {
    swap, pause,
    select(cell: number) {
      if (disposed || document.hidden || view.busy || settled.phase !== 'playing' || cell < 0 || cell >= 49) return
      if (view.selected === cell) { publish({ selected: null, hint: [] }); return }
      if (view.selected !== null) {
        const a = view.selected
        const adjacent = Math.abs(Math.floor(a / 7) - Math.floor(cell / 7)) + Math.abs(a % 7 - cell % 7) === 1
        if (adjacent) { swap(a, cell); return }
      }
      publish({ selected: cell, hint: [] })
      playSound('click')
    },
    resume() {
      if (disposed || document.hidden || settled.phase !== 'paused') return
      settled = { ...settled, phase: 'playing' }
      saveMatchRound(storage, settled)
      publish({ round: settled, message: '欢迎回来，继续你的挑战。' })
      playSound('click')
    },
    hint() {
      if (disposed || document.hidden || view.busy || settled.phase !== 'playing') return
      publish({ hint: findPossibleMove(settled.board) ?? [], selected: null, message: '试着交换发光的两个水果。' })
      playSound('click')
    },
    dispose(save = true) {
      if (disposed) return
      if (save) { if (settled.phase === 'playing') settled = { ...settled, phase: 'paused' }; saveMatchRound(storage, settled) }
      disposed = true
      stopAnimation()
      listeners.abort()
      void nativeListener?.then((listener) => listener?.remove()).catch(() => {})
    },
  }
}
