import { App as NativeApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { ArrowUp, CirclePause, Play, RotateCcw, RotateCw, Zap } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { GameProps } from './types'
import { fixedStep } from './ocean-rush/config'
import { bindOceanInput } from './ocean-rush/controller'
import { idleOceanInput, newOceanRound, oceanScore } from './ocean-rush/engine'
import { newOceanMonster } from './ocean-rush/monster'
import { createOceanRenderer, oceanVisuals } from './ocean-rush/renderer'
import { createOceanQuality } from './ocean-rush/quality'
import { createOceanSession } from './ocean-rush/session'
import type { OceanView } from './ocean-rush/session'
import { initialOceanRecords } from './ocean-rush/storage'
import './ocean-rush/ocean-rush.css'

const landscapeQuery = '(orientation: landscape)'
const initialView: OceanView = { phase: 'ready', countdown: undefined, round: newOceanRound(0), monster: newOceanMonster(), records: initialOceanRecords }
const dangerText = {
  waiting: '', arrival: '海怪出现', chase: '海怪逼近',
  warning: '横向离开海怪的警戒带', lunge: '海怪冲刺', leave: '',
} as const

function newSeed() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0]
}

function secondsLeft(until: number, tick: number) {
  return Math.ceil(Math.max(0, until - tick) * fixedStep)
}

export function OceanRush({ game, storage, playSound, registerActiveRoundReset }: GameProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const jump = useRef<HTMLButtonElement>(null)
  const boost = useRef<HTMLButtonElement>(null)
  const sessionRef = useRef<ReturnType<typeof createOceanSession>>(null)
  const [landscape, setLandscape] = useState(() => matchMedia(landscapeQuery).matches)
  const [view, setView] = useState(initialView)
  const { phase, countdown, round, monster, records } = view
  const playing = phase === 'playing'
  const active = landscape && playing
  const score = oceanScore(round)
  const distance = Math.floor(round.distance)
  const boostCooldown = secondsLeft(round.boostReadyAt, round.tick)
  const pickupBoost = secondsLeft(round.pickupBoostUntil, round.tick)
  const magnet = secondsLeft(round.magnetUntil, round.tick)
  const Icon = game.icon

  useLayoutEffect(() => {
    const surface = canvas.current
    if (!surface || !jump.current || !boost.current) return
    const renderer = createOceanRenderer(surface)
    if (!renderer) return

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    const orientation = matchMedia(landscapeQuery)
    const listeners = new AbortController()
    const quality = createOceanQuality()
    let playingFrame = false
    let nativeActive = true
    let input: ReturnType<typeof bindOceanInput> | undefined
    const session = createOceanSession({
      storage, playSound, newSeed,
      requestFrame: (handler) => window.requestAnimationFrame((timestamp) => {
        if (playingFrame && quality.observe(timestamp)) renderer.setQuality(quality.level)
        handler(timestamp)
      }),
      cancelFrame: (id) => window.cancelAnimationFrame(id),
      canPlay: () => orientation.matches && !document.hidden && nativeActive,
      takeInput: () => input?.take() ?? idleOceanInput,
      clearInput: () => input?.clear(),
      onView(next) {
        const playing = next.phase === 'playing'
        if (playingFrame !== playing) quality.resetClock()
        playingFrame = playing
        setView(next)
      },
      onDraw({ sample, world, round, pulses }) {
        renderer.draw({
          distance: sample.distance, surferX: sample.x, lean: sample.lean, jump: sample.height,
          time: reducedMotion.matches ? 0 : sample.tick * fixedStep, tick: sample.tick,
          hit: round.tick < round.invulnerableUntil, reducedMotion: reducedMotion.matches,
          monster: world.monster, pulses, shield: round.shield, magnet: round.tick < round.magnetUntil,
          objects: oceanVisuals(world.obstacles, world.pickups, sample.distance, sample.tick),
        })
      },
    })
    sessionRef.current = session
    input = bindOceanInput(surface, jump.current, boost.current, () => session.view.phase === 'playing',
      session.togglePause, listeners.signal)

    const opts = { signal: listeners.signal }
    const resize = new ResizeObserver(() => {
      const bounds = surface.getBoundingClientRect()
      renderer.resize(bounds.width, bounds.height, devicePixelRatio)
      session.draw()
    })
    resize.observe(surface)
    orientation.addEventListener('change', () => {
      setLandscape(orientation.matches)
      if (!orientation.matches) session.suspend()
      session.draw()
    }, opts)
    reducedMotion.addEventListener('change', session.draw, opts)
    window.addEventListener('blur', session.suspend, opts)
    window.addEventListener('pagehide', session.suspend, opts)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) session.suspend()
    }, opts)
    const nativeListener = Capacitor.isNativePlatform() ? NativeApp.addListener('appStateChange', ({ isActive }) => {
      nativeActive = isActive
      if (!isActive) session.suspend()
    }).catch(() => undefined) : undefined

    const unregister = registerActiveRoundReset?.(() => session.dispose(false))
    setLandscape(orientation.matches)
    setView(session.view)
    return () => {
      unregister?.()
      session.dispose()
      listeners.abort()
      resize.disconnect()
      void nativeListener?.then((listener) => listener?.remove())
      sessionRef.current = null
    }
  }, [storage, playSound, registerActiveRoundReset])

  function start() {
    sessionRef.current?.startOrResume()
    canvas.current?.focus({ preventScroll: true })
  }

  return (
    <section className="ocean-game" data-phase={phase} aria-label={game.title}>
      <canvas ref={canvas} tabIndex={-1} aria-label="冲浪水道" />
      <div className="ocean-game__hud" hidden={!landscape || phase === 'ready'} aria-label="本局状态">
        <span>距离 <strong aria-label="冲浪距离">{distance}</strong> m</span>
        <span>分数 <strong>{score}</strong></span>
        <span>金币 <strong>{round.coins}</strong></span>
        <span>生命 <strong>{round.health}</strong></span>
        <span>航速 <strong>{round.speed.toFixed(1)}</strong> m/s</span>
      </div>
      <div className="ocean-game__deck" hidden={!active}>
        <div className="ocean-game__effects">
          {dangerText[monster.phase] && <strong className="ocean-game__danger" role="status">{dangerText[monster.phase]}</strong>}
          {round.shield && <span>护盾</span>}
          {pickupBoost > 0 && <span>拾取加速 {pickupBoost}s</span>}
          {magnet > 0 && <span>磁铁 {magnet}s</span>}
        </div>
        <div className="ocean-game__controls">
          <button type="button" ref={jump} disabled={!active}><ArrowUp size={19} aria-hidden />跳跃</button>
          <button type="button" ref={boost} disabled={!active || boostCooldown > 0}>
            <Zap size={18} aria-hidden />加速{boostCooldown > 0 ? ` ${boostCooldown}s` : ''}
          </button>
          <button type="button" aria-label="暂停游戏" onClick={() => sessionRef.current?.suspend()}><CirclePause size={22} aria-hidden /></button>
        </div>
      </div>
      {(!landscape || !playing) && (
        <div className="ocean-game__overlay">
          <div className="ocean-game__panel">
            {!landscape ? (
              <>
                <RotateCw size={30} aria-hidden />
                <h1>请旋转到横屏</h1>
                <p>横屏后可开始或继续游戏</p>
              </>
            ) : phase === 'countdown' ? (
              <div className="ocean-game__countdown" role="status" aria-label={`倒数 ${countdown}`}>{countdown}</div>
            ) : phase === 'finished' ? (
              <>
                <h1>本局结束</h1>
                <p>滑行 {distance} 米 · {score} 分 · 金币 {round.coins}</p>
                <p>用时 {Math.floor(round.tick * fixedStep)} 秒</p>
                <button type="button" onClick={() => sessionRef.current?.restart()}><RotateCcw size={17} aria-hidden />再来一局</button>
              </>
            ) : phase === 'paused' ? (
              <>
                <h1>游戏已暂停</h1>
                <p>滑行 {distance} 米 · {score} 分</p>
                <button type="button" onClick={start}><Play size={17} aria-hidden />继续游戏</button>
              </>
            ) : (
              <>
                <Icon size={30} aria-hidden />
                <h1>{game.title} <small>无尽模式</small></h1>
                <p>拖动水面转向，用按钮跳跃和加速。键盘可用方向键、空格和 Shift。</p>
                <button type="button" onClick={start}><Play size={17} aria-hidden />开始游戏</button>
              </>
            )}
            {landscape && (phase === 'ready' || phase === 'finished') && (
              <dl className="ocean-game__records" aria-label="无尽纪录">
                <div><dt>最高分</dt><dd>{records.bestScore}</dd></div>
                <div><dt>最远距离</dt><dd>{records.furthestDistanceM} m</dd></div>
                <div><dt>累计局数</dt><dd>{records.completedRuns}</dd></div>
                <div><dt>累计距离</dt><dd>{records.totalDistanceM} m</dd></div>
                <div><dt>累计金币</dt><dd>{records.totalCoins}</dd></div>
              </dl>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
