import { Check, Clock3, Footprints, Pause, Play, Shuffle, Trophy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import type { GameProps } from './types'
import { initialPuzzleView, mountPuzzle } from './sliding/controller'
import { adjacentCells, formatPuzzleTime, puzzleSizes } from './sliding/engine'
import type { PuzzleSize } from './sliding/engine'
import './sliding/sliding.css'

const sizeNames = { 3: '入门', 4: '经典', 5: '挑战' }

function NewRoundDialog({ size, onConfirm, onCancel }: {
  size: PuzzleSize
  onConfirm: () => void
  onCancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog ref={dialog} className="sliding-dialog" aria-labelledby="sliding-new-title" onCancel={onCancel}>
      <h2 id="sliding-new-title">开始 {size}×{size} 新局？</h2>
      <p>当前盘面将被替换，最佳纪录会保留。</p>
      <div className="sliding-dialog-actions">
        <button className="sliding-button" type="button" onClick={onCancel} autoFocus>继续当前局</button>
        <button className="sliding-button sliding-primary" type="button" onClick={onConfirm}>开始新局</button>
      </div>
    </dialog>
  )
}

export function SlidingPuzzle({ game, storage, playSound, registerActiveRoundReset }: GameProps) {
  const [initial] = useState(() => initialPuzzleView(storage))
  const [view, setView] = useState(initial)
  const [pendingSize, setPendingSize] = useState<PuzzleSize | null>(null)
  const controller = useRef<ReturnType<typeof mountPuzzle> | null>(null)
  const gesture = useRef<{ id: number; value: number; x: number; y: number } | null>(null)
  const suppressClickUntil = useRef(0)
  const { round, records } = view
  const { size, tiles, phase } = round
  const blank = tiles.indexOf(0)
  const movable = adjacentCells(blank, size)
  const correctCount = tiles.filter((value, cell) => value !== 0 && value === cell + 1).length
  const Icon = game.icon

  useEffect(() => {
    const active = mountPuzzle({ initial, storage, playSound, onChange: setView })
    controller.current = active
    // Stop without saving before App clears the round and remounts this component.
    const unregister = registerActiveRoundReset?.(() => active.dispose(false))
    return () => {
      unregister?.()
      active.dispose()
      controller.current = null
    }
  }, [initial, storage, playSound, registerActiveRoundReset])

  useEffect(() => { gesture.current = null }, [phase, size])

  function requestNew(size: PuzzleSize) {
    if (round.moves > 0 && phase !== 'won') {
      controller.current?.pause()
      setPendingSize(size)
    } else {
      controller.current?.newRound(size)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const offsets: Record<string, number> = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 }
    if (!(event.key in offsets) || event.altKey || event.metaKey || event.ctrlKey) return
    event.preventDefault()
    if (event.repeat || (phase !== 'ready' && phase !== 'playing')) return
    const cell = blank + offsets[event.key]
    if (movable.includes(cell)) controller.current?.move(tiles[cell])
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || (phase !== 'ready' && phase !== 'playing')) return
    const tile = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-tile]')
    if (!tile) return
    gesture.current = { id: event.pointerId, value: Number(tile.dataset.tile), x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current
    gesture.current = null
    if (!start || start.id !== event.pointerId) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) {
      // Pointer capture retargets clicks to the board, so handle taps here too.
      suppressClickUntil.current = performance.now() + 400
      controller.current?.move(start.value)
      return
    }
    suppressClickUntil.current = performance.now() + 400
    const cell = tiles.indexOf(start.value)
    const direction = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * size
    if (cell + direction === blank && movable.includes(cell)) controller.current?.move(start.value)
  }

  const status = phase === 'ready' ? '点击空格旁的数字开始，第一步后计时。'
    : phase === 'paused' ? '已暂停，继续后恢复计时。'
      : phase === 'won' ? '拼好了！所有数字已按顺序归位。' : '按从左到右、从上到下的顺序排列数字。'

  return (
    <section className="game-layout sliding-game" data-color={game.color} aria-labelledby="sliding-title">
      <div className="game-heading sliding-heading">
        <div className="game-heading-icon"><Icon size={25} aria-hidden /></div>
        <div><div className="card-category">数字益智 · 步步归位</div><h1 id="sliding-title">{game.title}</h1></div>
      </div>

      <div className="sliding-sizes" role="group" aria-label="棋盘难度">
        {puzzleSizes.map((option) => (
          <button key={option} type="button" aria-pressed={size === option} onClick={() => {
            if (size !== option) requestNew(option)
          }}><strong>{option}×{option}</strong><span>{sizeNames[option]}</span></button>
        ))}
      </div>

      <div className="game-stats sliding-stats">
        <div><Footprints size={17} aria-hidden /><span>步数</span><strong aria-label="当前步数">{round.moves}</strong></div>
        <div><Clock3 size={17} aria-hidden /><span>用时</span><strong aria-label="当前用时">{formatPuzzleTime(round.elapsedMs)}</strong></div>
      </div>

      <div className="sliding-board-wrap">
        <div
          className="sliding-board"
          role="group"
          aria-label={`${size}×${size} 数字华容道棋盘`}
          aria-describedby="sliding-help"
          tabIndex={phase === 'paused' ? -1 : 0}
          style={{ '--puzzle-size': size } as CSSProperties}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { gesture.current = null }}
          onLostPointerCapture={() => { gesture.current = null }}
        >
          <div className="sliding-board-inner" style={{ visibility: phase === 'paused' ? 'hidden' : 'visible' }}>
            <div className="sliding-slots" aria-hidden>{tiles.map((_, cell) => <span key={cell} />)}</div>
            {tiles.map((value, cell) => value !== 0 && (
              <button
                key={value}
                className="sliding-tile"
                type="button"
                data-tile={value}
                data-movable={movable.includes(cell) && phase !== 'won'}
                data-correct={value === cell + 1}
                disabled={phase === 'paused' || phase === 'won'}
                tabIndex={movable.includes(cell) ? 0 : -1}
                aria-label={`数字 ${value}，第 ${Math.floor(cell / size) + 1} 行第 ${cell % size + 1} 列${movable.includes(cell) ? '，可移动' : ''}`}
                style={{ left: `${cell % size * 100 / size}%`, top: `${Math.floor(cell / size) * 100 / size}%` }}
                onClick={(event) => {
                  if (event.detail === 0 || performance.now() >= suppressClickUntil.current) controller.current?.move(value)
                }}
              >{value}<span className="sliding-correct-dot" aria-hidden /></button>
            ))}
          </div>
        </div>
        {phase === 'paused' && (
          <div className="sliding-pause-cover">
            <Pause size={32} aria-hidden /><strong>休息一下</strong><p>盘面已保存，随时接着玩</p>
            <button className="sliding-button sliding-primary" type="button" onClick={() => controller.current?.resume()}>
              <Play size={18} aria-hidden /> 继续游戏
            </button>
          </div>
        )}
      </div>

      <div className="sliding-progress"><span><Check size={15} aria-hidden /> 已归位 {correctCount}/{tiles.length - 1}</span><span>空格留在右下角</span></div>
      <p className="sliding-status" role="status">{status}</p>

      {phase === 'won' && (
        <div className="sliding-victory">
          <Trophy size={25} aria-hidden /><div><h2>挑战成功</h2><p>{round.moves} 步 · {formatPuzzleTime(round.elapsedMs)} · 再试试刷新纪录吧</p></div>
        </div>
      )}

      <div className="sliding-actions">
        <button className="sliding-button" type="button" onClick={() => requestNew(size)}><Shuffle size={17} aria-hidden />{phase === 'won' ? '再来一局' : '换一局'}</button>
        <button className="sliding-button" type="button" disabled={phase === 'ready' || phase === 'won'} onClick={() => {
          if (phase === 'paused') controller.current?.resume()
          else { controller.current?.pause(); playSound('click') }
        }}>{phase === 'paused' ? <Play size={17} aria-hidden /> : <Pause size={17} aria-hidden />}{phase === 'paused' ? '继续' : '暂停'}</button>
      </div>

      <div className="sliding-records" aria-label="当前难度最佳纪录">
        <div className="sliding-records-title"><Trophy size={15} aria-hidden /><span>{size}×{size} 最佳纪录</span><small>通关 {records.wins} 次</small></div>
        <div className="sliding-record-values"><span>最少步数 <strong>{records.bestMoves ?? '—'}</strong></span><span>最短用时 <strong>{records.bestTime === null ? '—' : formatPuzzleTime(records.bestTime)}</strong></span></div>
      </div>
      <p className="sliding-help" id="sliding-help">点按或朝空格滑动相邻方块，将数字依次归位。键盘方向键移动空格。进度自动保存，切到后台会暂停。</p>

      {pendingSize !== null && <NewRoundDialog size={pendingSize} onCancel={() => setPendingSize(null)} onConfirm={() => {
        controller.current?.newRound(pendingSize)
        setPendingSize(null)
      }} />}
    </section>
  )
}
