import { ArrowDown, ArrowUp, Flag, Pause, Play, Trophy, Wind } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { GameProps } from './types'
import { drawRunner } from './runner/canvas'
import { initialRunnerView, mountRunner } from './runner/controller'
import { runnerMetersFromScore, startSpeed } from './runner/engine'
import './runner/runner.css'

export function VolcanoRunner({ game, storage, playSound, registerActiveRoundReset }: GameProps) {
  const [initial] = useState(() => initialRunnerView(storage))
  const [view, setView] = useState(initial)
  const { round, records, countdown, milestone } = view
  const canvas = useRef<HTMLCanvasElement>(null)
  const visibleRound = useRef(initial.round)
  const controller = useRef<ReturnType<typeof mountRunner> | null>(null)
  const playing = round.phase === 'playing'
  const isBest = round.phase === 'lost' && round.score > 0 && round.score >= records.best
  const Icon = game.icon

  useLayoutEffect(() => {
    const active = mountRunner({
      initial,
      storage,
      playSound,
      onFrame(next) {
        visibleRound.current = next
        if (canvas.current) drawRunner(canvas.current, next)
      },
      onChange: setView,
    })
    controller.current = active
    const unregister = registerActiveRoundReset?.(() => active.dispose(false))
    return () => {
      unregister?.()
      active.dispose()
      controller.current = null
    }
  }, [initial, storage, playSound, registerActiveRoundReset])

  useEffect(() => {
    const surface = canvas.current
    if (!surface) return
    const redraw = () => drawRunner(surface, visibleRound.current)
    const resize = new ResizeObserver(redraw)
    resize.observe(surface)
    const theme = new MutationObserver(redraw)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    motion.addEventListener('change', redraw)
    return () => {
      resize.disconnect()
      theme.disconnect()
      motion.removeEventListener('change', redraw)
    }
  }, [])

  function startOrResume() {
    controller.current?.startOrResume()
    canvas.current?.focus({ preventScroll: true })
  }

  function pressDuck(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    controller.current?.duck(`pointer:${event.pointerId}`, true)
  }

  function releaseDuck(event: PointerEvent<HTMLButtonElement>) {
    controller.current?.duck(`pointer:${event.pointerId}`, false)
  }

  function duckKey(event: KeyboardEvent<HTMLButtonElement>, held: boolean) {
    if (!['Space', 'Enter'].includes(event.code)) return
    event.preventDefault()
    if (held && event.repeat) return
    controller.current?.duck(`button:${event.code}`, held)
  }

  function jumpKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (!['Space', 'Enter'].includes(event.code)) return
    event.preventDefault()
    if (!event.repeat) controller.current?.jump()
  }

  const title = round.phase === 'ready' ? '准备出发' : round.phase === 'paused' ? '已暂停' : `跑过 ${runnerMetersFromScore(round.score)} 米`
  const action = round.phase === 'ready' ? '开始游戏' : round.phase === 'paused' ? '继续游戏' : '再跑一次'

  return (
    <section className="game-layout runner-game" data-color={game.color} aria-labelledby="runner-title">
      <div className="game-heading runner-heading">
        <div className="game-heading-icon"><Icon size={25} aria-hidden /></div>
        <h1 id="runner-title">{game.title}</h1>
      </div>
      <div className="runner-stats" aria-label="奔跑纪录">
        <div><span>本次距离</span><strong aria-label="奔跑距离">{runnerMetersFromScore(round.score).toLocaleString()}<small>米</small></strong></div>
        <div><span><Trophy size={14} aria-hidden />最高纪录</span><strong aria-label="最高纪录">{runnerMetersFromScore(records.best).toLocaleString()}<small>米</small></strong></div>
      </div>
      <div className="runner-speed"><Wind size={15} aria-hidden /><span>速度 {(round.speed / startSpeed).toFixed(2)}×</span><span>点按画面也能跳跃</span></div>
      <div className="runner-playfield" data-phase={round.phase} data-ducking={round.player.ducking} data-countdown={countdown ?? undefined}>
        <canvas
          ref={canvas}
          className="runner-canvas"
          role="img"
          tabIndex={0}
          aria-label="小恐龙跑过火山岛的画面，点按跳跃"
          aria-describedby="runner-help"
          onPointerDown={(event) => {
            if (event.isPrimary && event.button === 0 && playing) controller.current?.jump()
          }}
        />
        {milestone !== null && playing && <div className="runner-milestone" role="status"><Flag size={17} aria-hidden />跑过 {milestone} 米</div>}
        {!playing && (
          <div className="runner-overlay">
            {countdown !== null ? (
              <div className="runner-countdown" role="status" aria-label={`准备继续，${countdown}`}>
                <span>准备继续</span><strong key={countdown}>{countdown}</strong>
                <button type="button" onClick={() => controller.current?.pause()}>取消继续</button>
              </div>
            ) : (
              <div className="runner-dialog">
                <h2>{isBest && <Trophy size={20} aria-hidden />}{title}</h2>
                {round.phase === 'paused' && <p>本局已保存 · 继续前有 3 秒准备时间</p>}
                {isBest && <p className="runner-best-badge">本机最佳</p>}
                <button className="runner-action" type="button" onClick={startOrResume}><Play size={18} aria-hidden />{action}</button>
              </div>
            )}
          </div>
        )}
      </div>
      <p className="runner-status" role="status">
        {round.phase === 'lost' ? round.lostReason : '跳过岩块、裂缝和蒸汽，按住下蹲穿过石拱。'}
      </p>
      <div className="runner-controls" role="group" aria-label="跑酷操作">
        <button
          className="runner-control runner-jump"
          type="button"
          disabled={!playing}
          onPointerDown={(event) => { if (event.button === 0) controller.current?.jump() }}
          onClick={(event) => { if (event.detail === 0) controller.current?.jump() }}
          onKeyDown={jumpKey}
          onKeyUp={(event) => { if (['Space', 'Enter'].includes(event.code)) event.preventDefault() }}
        ><ArrowUp size={24} aria-hidden /><span>跳跃</span></button>
        <button
          className="runner-control"
          type="button"
          disabled={!playing}
          aria-pressed={round.player.ducking}
          onPointerDown={pressDuck}
          onPointerUp={releaseDuck}
          onPointerCancel={releaseDuck}
          onLostPointerCapture={releaseDuck}
          onKeyDown={(event) => duckKey(event, true)}
          onKeyUp={(event) => duckKey(event, false)}
          onBlur={() => {
            controller.current?.duck('button:Space', false)
            controller.current?.duck('button:Enter', false)
          }}
        ><ArrowDown size={24} aria-hidden /><span>按住下蹲</span></button>
        <button className="runner-control runner-pause" type="button" disabled={!playing} onClick={() => controller.current?.pause()} aria-label="暂停游戏"><Pause size={21} aria-hidden /></button>
      </div>
      <div className="runner-records" aria-label="累计奔跑纪录">
        <div><span>完成奔跑</span><strong>{records.runs.toLocaleString()} 次</strong></div>
        <div><span>累计距离</span><strong>{runnerMetersFromScore(records.totalDistance).toLocaleString()} 米</strong></div>
      </div>
      <p className="runner-help" id="runner-help">空格、↑ 或 W 跳跃，↓ 或 S 下蹲，P 或 Esc 暂停。离开后可继续本局，重新开始保留纪录。</p>
    </section>
  )
}
