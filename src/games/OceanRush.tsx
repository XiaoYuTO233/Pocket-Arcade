import { App as NativeApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { ArrowUp, CirclePause, Play, RotateCcw, RotateCw, Zap } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { GameProps } from './types'
import { readOceanMode, saveOceanMode } from './ocean-rush/challenge'
import type { OceanChallengeView } from './ocean-rush/challenge'
import { fixedStep } from './ocean-rush/config'
import { bindOceanInput } from './ocean-rush/controller'
import { idleOceanInput, newOceanRound, oceanScore } from './ocean-rush/engine'
import { oceanModeLabels } from './ocean-rush/modes'
import type { OceanModeId } from './ocean-rush/modes'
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

function raceTime(ticks: number) {
  return (ticks * fixedStep).toFixed(2)
}

function ChallengeRecords({ challenge }: { challenge: OceanChallengeView }) {
  const { id, best } = challenge
  return id === 'zigzag' ? (
    <dl className="ocean-game__records" aria-label="之字形纪录">
      <div><dt>最长连过</dt><dd>{best?.longest ?? 0} 门</dd></div>
      <div><dt>纪录局通过</dt><dd>{best?.passed ?? 0} 门</dd></div>
    </dl>
  ) : (
    <dl className="ocean-game__records" aria-label="赛道纪录">
      <div><dt>最佳用时</dt><dd>{best ? `${raceTime(best.ticks)} 秒` : '待完赛'}</dd></div>
      <div><dt>纪录局金币</dt><dd>{best?.coins ?? 0}</dd></div>
    </dl>
  )
}

export function OceanRush(props: GameProps) {
  const [mode, setMode] = useState(() => readOceanMode(props.storage))
  return <OceanSessionView key={mode} {...props} mode={mode} onMode={(id) => {
    saveOceanMode(props.storage, id)
    setMode(id)
  }} />
}

function OceanSessionView({
  game, storage, playSound, registerActiveRoundReset, mode, onMode,
}: GameProps & { mode: OceanModeId; onMode: (id: OceanModeId) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const jump = useRef<HTMLButtonElement>(null)
  const boost = useRef<HTMLButtonElement>(null)
  const sessionRef = useRef<ReturnType<typeof createOceanSession>>(null)
  const [landscape, setLandscape] = useState(() => matchMedia(landscapeQuery).matches)
  const [view, setView] = useState(initialView)
  const [selectingMode, setSelectingMode] = useState(false)
  const { phase, countdown, round, monster, records, challenge } = view
  const labels = oceanModeLabels[mode]
  const gates = challenge?.id === 'zigzag' ? challenge.gates : undefined
  const gateFeedback = gates && gates.lastTick > 0 && secondsLeft(gates.lastTick + 144, round.tick) > 0
    ? (gates.streak ? '通过检查门' : '漏门，连过已重置') : ''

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
      storage, playSound, newSeed, challenge: mode === 'endless' ? undefined : mode,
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
          markers: world.markers, activeGate: world.activeGate,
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
  }, [storage, playSound, registerActiveRoundReset, mode])

  function start() {
    sessionRef.current?.startOrResume()
    canvas.current?.focus({ preventScroll: true })
  }

  return (
    <section className="ocean-game" data-phase={phase} data-mode={mode} aria-label={game.title}>
      <canvas ref={canvas} tabIndex={-1} aria-label="冲浪水道" />
      <div className="ocean-game__hud" hidden={!landscape || phase === 'ready'} aria-label="本局状态">
        <span>距离 <strong aria-label="冲浪距离">{distance}</strong>{challenge ? ` / ${challenge.length}` : ''} m</span>
        {gates ? <>
          <span>检查门 <strong aria-label="已处理检查门">{gates.next}</strong> / {challenge?.gateCount}</span>
          <span>连过 <strong aria-label="当前连过">{gates.streak}</strong></span>
          <span>通过 <strong aria-label="本局通过">{gates.passed}</strong></span>
        </> : <>
          {challenge ? <span>用时 <strong aria-label="计时赛用时">{raceTime(round.tick)}</strong> 秒</span>
            : <span>分数 <strong>{score}</strong></span>}
          <span>金币 <strong>{round.coins}</strong></span>
          <span>生命 <strong>{round.health}</strong></span>
          <span>航速 <strong>{round.speed.toFixed(1)}</strong> m/s</span>
        </>}
      </div>
      <div className="ocean-game__deck" hidden={!active}>
        <div className="ocean-game__effects">
          {gateFeedback && <strong className="ocean-game__danger" role="status">{gateFeedback}</strong>}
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
            ) : selectingMode ? (
              <section className="ocean-game__mode-picker" aria-label="模式选择" onKeyDown={(event) => {
                if (event.code === 'Escape') {
                  event.stopPropagation()
                  setSelectingMode(false)
                }
                if (event.code === 'KeyP') event.stopPropagation()
              }}>
                <h1>选择模式</h1>
                <div className="ocean-game__mode-grid">
                  {(Object.keys(oceanModeLabels) as OceanModeId[]).map((id) => (
                    <button type="button" key={id} aria-pressed={mode === id} onClick={() => {
                      onMode(id)
                      setSelectingMode(false)
                    }}>
                      <strong>{oceanModeLabels[id].title}</strong><span>{oceanModeLabels[id].description}</span>
                    </button>
                  ))}
                </div>
                <button type="button" autoFocus onClick={() => setSelectingMode(false)}>返回当前模式</button>
              </section>
            ) : phase === 'countdown' ? (
              <div className="ocean-game__countdown" role="status" aria-label={`倒数 ${countdown}`}>{countdown}</div>
            ) : phase === 'finished' ? (
              <>
                <h1>{challenge ? (challenge.completed ? '完成赛道' : '未完赛') : '本局结束'}</h1>
                {gates ? <p>通过 {gates.passed} / {challenge?.gateCount} 门 · 最长连过 {gates.longest} 门</p>
                  : challenge ? <p>用时 {raceTime(round.tick)} 秒 · 金币 {round.coins}</p>
                    : <><p>滑行 {distance} 米 · {score} 分 · 金币 {round.coins}</p>
                      <p>用时 {Math.floor(round.tick * fixedStep)} 秒</p></>}
              </>
            ) : phase === 'paused' ? (
              <>
                <h1>游戏已暂停</h1>
                {gates ? <p>已处理 {gates.next} 门 · 连过 {gates.streak} 门</p>
                  : challenge ? <p>滑行 {distance} 米 · 用时 {raceTime(round.tick)} 秒</p>
                    : <p>滑行 {distance} 米 · {score} 分</p>}
              </>
            ) : (
              <>
                <Icon size={30} aria-hidden />
                <h1>{game.title} <small>{labels.title}</small></h1>
                <p>{mode === 'zigzag' ? '依次穿过旗门。漏过会重置连过次数，可继续挑战。'
                  : challenge ? '固定赛道，按完赛用时排名。用时相同则金币多者优先。'
                    : '拖动水面转向，用按钮跳跃和加速。键盘可用方向键、空格和 Shift。'}</p>
              </>
            )}
            {landscape && !selectingMode && phase !== 'countdown' && (
              <div className="ocean-game__actions">
                {phase === 'finished'
                  ? <button type="button" onClick={() => sessionRef.current?.restart()}><RotateCcw size={17} aria-hidden />再来一局</button>
                  : <button type="button" onClick={start}><Play size={17} aria-hidden />{phase === 'paused' ? '继续游戏' : '开始游戏'}</button>}
                <button type="button" onClick={() => setSelectingMode(true)}>切换模式</button>
              </div>
            )}
            {landscape && !selectingMode && (phase === 'ready' || phase === 'finished') && (challenge
              ? <ChallengeRecords challenge={challenge} />
              : <dl className="ocean-game__records" aria-label="无尽纪录">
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
