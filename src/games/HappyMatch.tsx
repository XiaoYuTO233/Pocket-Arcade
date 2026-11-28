import { Apple, ArrowLeft, ArrowRight, Cherry, Citrus, Flower2, Grape, Leaf, Lightbulb, LockKeyhole, Pause, Play, RotateCcw, Snowflake, Sparkles, Star, Trophy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { GameProps } from './types'
import { initialMatchView, mountMatch } from './match3/controller'
import { boardSize, fruitKind, matchStars } from './match3/engine'
import { matchLevels } from './match3/levels'
import type { MatchLevel } from './match3/levels'
import { clearSavedMatchRound, readActiveMatchLevel, readMatchBest, readMatchRound } from './match3/storage'
import './match3/match3.css'

const fruits = [Cherry, Apple, Citrus, Grape, Leaf, Flower2]
const fruitNames = ['樱桃', '苹果', '柑橘', '葡萄', '绿叶', '花朵']
function Fruit({ value }: { value: number }) {
  const Icon = value === 18 ? Sparkles : fruits[fruitKind(value)]
  return <><Icon aria-hidden />{value >= 6 && value < 18 && <span className="match-stripe" data-direction={value < 12 ? 'row' : 'column'} aria-hidden />}</>
}

function MatchPlay({ level, storage, playSound, registerActiveRoundReset, onLevels, onRetry, onNext }: GameProps & {
  level: MatchLevel; onLevels: () => void; onRetry: () => void; onNext?: () => void
}) {
  const [initial] = useState(() => initialMatchView(storage, level))
  const [view, setView] = useState(initial)
  const controller = useRef<ReturnType<typeof mountMatch> | null>(null)
  const gesture = useRef<{ id: number; cell: number; x: number; y: number } | null>(null)
  const suppressClickUntil = useRef(0)
  const board = useRef<HTMLDivElement>(null)
  const { round, busy, selected, hint, clearing } = view
  const paused = round.phase === 'paused'
  const terminal = round.phase === 'won' || round.phase === 'lost'
  const iceLeft = round.ice.reduce((sum, count) => sum + count, 0)
  const best = readMatchBest(storage, level.id)
  useEffect(() => {
    const active = mountMatch({ initial, level, storage, playSound, onChange: setView })
    controller.current = active
    const unregister = registerActiveRoundReset?.(() => active.dispose(false))
    return () => { unregister?.(); active.dispose(); controller.current = null }
  }, [initial, level, storage, playSound, registerActiveRoundReset])
  useEffect(() => { gesture.current = null }, [paused, busy])

  function tap(cell: number) { controller.current?.select(cell) }
  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || busy || paused || terminal) return
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-cell]')
    if (!target) return
    gesture.current = { id: event.pointerId, cell: Number(target.dataset.cell), x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const start = gesture.current
    gesture.current = null
    if (!start || start.id !== event.pointerId) return
    suppressClickUntil.current = performance.now() + 400
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 16) { tap(start.cell); return }
    const offset = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy) * boardSize
    controller.current?.swap(start.cell, start.cell + offset)
  }
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-cell]')
    if (!target) return
    const cell = Number(target.dataset.cell)
    const offsets: Record<string, number> = { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1 }
    if (!(event.key in offsets) || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    const next = cell + offsets[event.key]
    if (next < 0 || next >= 49 || (Math.abs(offsets[event.key]) === 1 && Math.floor(cell / 7) !== Math.floor(next / 7))) return
    if (event.shiftKey) controller.current?.swap(cell, next)
    else board.current?.querySelector<HTMLButtonElement>(`[data-cell="${next}"]`)?.focus()
  }

  return <>
    <div className="match-play-nav"><button type="button" className="match-button" onClick={onLevels}><ArrowLeft size={16} aria-hidden />选关</button><span>第 {level.id} 关 · {level.title}</span><button className="match-button" type="button" disabled={terminal} onClick={() => paused ? controller.current?.resume() : controller.current?.pause()}>{paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}{paused ? '继续' : '暂停'}</button></div>
    <div className="match-play-heading"><div className="card-category">交换 · 连消 · 收获快乐</div><h1 id="match-title">开心消消乐</h1></div>
    <div className="match-scoreline"><div><span>当前得分</span><strong aria-label="当前得分">{round.score.toLocaleString()}</strong></div><div className="match-moves"><strong aria-label="剩余步数">{round.movesLeft}</strong><span>剩余步数</span></div></div>
    <div className="match-goals" aria-label="本关目标">
      <div className="match-score-goal"><div><Trophy size={14} aria-hidden /><span>得分目标</span><strong>{Math.min(round.score, level.target)}/{level.target}</strong></div><progress max={level.target} value={Math.min(round.score, level.target)} aria-label="得分目标进度" /></div>
      {level.collect && <div className="match-collect-goal" data-kind={level.collect.kind}><Fruit value={level.collect.kind} /><strong>{Math.min(round.collected[level.collect.kind], level.collect.count)}/{level.collect.count}</strong><span>收集{fruitNames[level.collect.kind]}</span></div>}
      {level.ice.length > 0 && <div className="match-collect-goal"><Snowflake size={21} aria-hidden /><strong>{level.ice.length - iceLeft}/{level.ice.length}</strong><span>清除冰块</span></div>}
    </div>
    <div className="match-board-wrap">
      <div ref={board} className="match-board" style={{ visibility: paused ? 'hidden' : 'visible' }} aria-hidden={paused} aria-busy={busy} role="group" aria-label="7×7 三消棋盘" aria-describedby="match-help" onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerCancel={() => { gesture.current = null }} onLostPointerCapture={() => { gesture.current = null }} onKeyDown={keyDown}>
        {round.board.map((value, cell) => <button key={cell} type="button" className="match-cell" data-cell={cell} data-kind={value === 18 ? 'rainbow' : fruitKind(value)} data-selected={selected === cell} data-hint={hint.includes(cell)} data-clearing={clearing.includes(cell)} data-ice={round.ice[cell] > 0} disabled={paused || terminal} aria-disabled={busy || paused || terminal} tabIndex={cell === 0 ? 0 : -1} aria-pressed={selected === cell} aria-label={`第 ${Math.floor(cell / 7) + 1} 行第 ${cell % 7 + 1} 列，${value === 18 ? '彩虹球' : fruitNames[fruitKind(value)]}${value >= 6 && value < 18 ? value < 12 ? '，横向特效' : '，纵向特效' : ''}${round.ice[cell] ? '，有冰块' : ''}`} onClick={(event) => { if (event.detail === 0 || performance.now() >= suppressClickUntil.current) tap(cell) }}><Fruit value={value} />{round.ice[cell] > 0 && <Snowflake className="match-ice-icon" aria-hidden />}</button>)}
      </div>
      {paused && <div className="match-cover"><Pause size={32} aria-hidden /><strong>休息一下</strong><p>关卡进度已保存</p><button className="match-button match-primary" type="button" onClick={() => controller.current?.resume()}><Play size={17} aria-hidden />继续游戏</button></div>}
    </div>
    <div className="match-message" role="status"><Sparkles size={16} aria-hidden />{view.message}{busy && view.combo > 1 && <strong>×{view.combo}</strong>}</div>
    {terminal ? <div className="match-result" data-won={round.phase === 'won'}>
      <Trophy size={28} aria-hidden /><h2>{round.phase === 'won' ? '丰收啦，闯关成功！' : '就差一点，再试试吧'}</h2>
      {round.phase === 'won' && <div className="match-stars" aria-label={`获得 ${matchStars(round, level)} 颗星`}>{[1, 2, 3].map((star) => <Star key={star} size={25} fill={star <= matchStars(round, level) ? 'currentColor' : 'none'} />)}</div>}
      <p>本关得分 {round.score} · 最佳 {best.score}</p><div className="match-result-actions"><button className="match-button" type="button" onClick={() => { controller.current?.dispose(false); onRetry() }}><RotateCcw size={16} aria-hidden />再玩一次</button>{round.phase === 'won' && onNext && <button className="match-button match-primary" type="button" onClick={onNext}>下一关<ArrowRight size={16} aria-hidden /></button>}</div>
    </div> : <div className="match-tools"><button className="match-button" type="button" disabled={paused || busy} onClick={() => controller.current?.hint()}><Lightbulb size={18} aria-hidden />提示一步</button><span>四连出条纹，五连出彩虹</span></div>}
    <p className="match-help" id="match-help">点选两个相邻水果，或滑动水果交换位置。三连消除；交换条纹可清一行或一列，彩虹可清同色。冰块需在所在格消除。键盘方向键移动焦点，空格选中，Shift＋方向键交换。进度自动保存。</p>
  </>
}

export function HappyMatch(props: GameProps) {
  const { game, storage, playSound } = props
  const [selected, setSelected] = useState(() => readActiveMatchLevel(storage))
  const [attempt, setAttempt] = useState(0)
  const completed = new Set(storage.getCompletedLevels())
  const Icon = game.icon
  function start(level: MatchLevel) {
    const saved = readMatchRound(storage, level)
    if (saved?.phase === 'won' || saved?.phase === 'lost') storage.setSetting(`round:${level.id}`, null)
    storage.setSetting('active-level', level.id)
    setSelected(level); setAttempt((value) => value + 1); playSound('enter')
  }
  return <section className="game-layout match-game" data-color={game.color} aria-labelledby="match-title">
    {selected ? <MatchPlay {...props} key={`${selected.id}:${attempt}`} level={selected} onLevels={() => { storage.setSetting('active-level', null); setSelected(null); playSound('click') }} onRetry={() => { clearSavedMatchRound(storage); setAttempt((value) => value + 1); playSound('restart') }} onNext={selected.id < matchLevels.length ? () => start(matchLevels[selected.id]) : undefined} /> : <>
      <div className="game-heading match-heading"><div className="game-heading-icon"><Icon size={25} aria-hidden /></div><div><div className="card-category">缤纷果园 · 三消闯关</div><h1 id="match-title">{game.title}</h1></div></div>
      <div className="match-intro"><div className="match-intro-fruits" aria-hidden><Cherry /><Apple /><Citrus /><Grape /></div><h2>交换一下，快乐连消</h2><p>在有限步数内收集水果、融化冰块。<br />四连、五连还能获得强力特效。</p><span>已通关 {completed.size}/{matchLevels.length} 关</span></div>
      <div className="match-levels" aria-label="关卡选择">{matchLevels.map((level) => {
        const unlocked = level.id === 1 || completed.has(level.id - 1) || completed.has(level.id)
        const best = readMatchBest(storage, level.id)
        const saved = readMatchRound(storage, level)
        return <button key={level.id} type="button" className="match-level" disabled={!unlocked} onClick={() => start(level)}>
          <span className="match-level-top"><strong>第 {level.id} 关</strong>{!unlocked ? <LockKeyhole size={16} aria-hidden /> : saved?.phase === 'paused' ? <Play size={16} aria-hidden /> : <ArrowRight size={16} aria-hidden />}</span><span className="match-level-title">{level.title}</span><span className="match-level-goal">{level.moves} 步 · 目标 {level.target} 分</span><span className="match-stars" aria-label={`${best.stars} 星`}>{[1, 2, 3].map((star) => <Star key={star} size={15} fill={star <= best.stars ? 'currentColor' : 'none'} />)}</span><span className="match-level-status">{!unlocked ? '通关上一关解锁' : saved?.phase === 'paused' ? '已保存 · 继续挑战' : best.score ? `最佳 ${best.score} 分` : level.ice.length ? '冰块挑战' : level.collect ? '水果收集' : '得分挑战'}</span>
        </button>
      })}</div>
    </>}
  </section>
}
