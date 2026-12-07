import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/noto-sans-sc'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUp, Compass, Maximize2, Pause, Play, RotateCw, Waves, Zap } from 'lucide-react'
import { fixedStep } from './config'
import { bindOceanInput, createOceanLoop } from './controller'
import { newOceanRound, oceanObstacleX, oceanScore } from './engine'
import type { OceanRound } from './engine'
import { AudioService } from '../../services/audio'
import { StorageService } from '../../services/storage'
import { oceanSound, pulseTicks } from './effects'
import type { OceanPulse } from './effects'
import type { OceanMonster } from './monster'
import { createOceanWorld } from './world'
import type { OceanEvent } from './world'
import { topSpeed, warningDistance } from './projection'
import { createOceanRenderer } from './renderer'
import type { OceanVisual } from './renderer'
import './preview.css'

const requestedSeed = new URLSearchParams(location.search).get('seed')
const seedNumber = requestedSeed === null ? NaN : Number(requestedSeed)
const previewSeed = Number.isInteger(seedNumber) && seedNumber >= 0 && seedNumber <= 0xffffffff ? seedNumber : 42
const warningObjects: readonly OceanVisual[] = [
  { kind: 'buoy', x: -8.4, depth: warningDistance.standard, warning: true },
  { kind: 'driftwood', x: 4.5, depth: warningDistance.complex, warning: true },
  { kind: 'current', x: 10.4, depth: warningDistance.complex, warning: true },
  { kind: 'coin', x: -2, depth: 17 },
  { kind: 'coin', x: 0, depth: 23 },
  { kind: 'coin', x: 1.3, depth: 29 },
]

const monsterStatus: Partial<Record<OceanMonster['phase'], string>> = {
  arrival: '海怪出现', chase: '海怪逼近', warning: '海怪蓄势 · 横向离开警戒带', lunge: '冲刺中',
}

function readHud(round: OceanRound, monster?: OceanMonster) {
  return {
    speed: round.speed.toFixed(1),
    score: oceanScore(round),
    health: round.health,
    distance: Math.floor(round.distance),
    coins: round.coins,
    shield: round.shield,
    pickupBoost: Math.ceil(Math.max(0, round.pickupBoostUntil - round.tick) * fixedStep),
    magnet: Math.ceil(Math.max(0, round.magnetUntil - round.tick) * fixedStep),
    danger: monster && monsterStatus[monster.phase],
    boostSeconds: Math.ceil(Math.max(0, round.boostReadyAt - round.tick) * fixedStep),
  }
}

function OceanRushPreview() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const jump = useRef<HTMLButtonElement>(null)
  const boost = useRef<HTMLButtonElement>(null)
  const controls = useRef<{ togglePause(): void; toggleWarning(): void }>(null)
  const [paused, setPaused] = useState(true)
  const [warning, setWarning] = useState(false)
  const [hud, setHud] = useState(() => readHud(newOceanRound(previewSeed)))

  useEffect(() => {
    const element = canvas.current
    if (!element || !jump.current || !boost.current) return
    const renderer = createOceanRenderer(element)
    if (!renderer) return
    AudioService.setEnabled(StorageService.getPreferences().soundEnabled)
    let pulses: OceanPulse[] = []
    function feedback(event: OceanEvent, tick: number) {
      pulses.push({ event, tick })
      AudioService.play(oceanSound(event))
    }
    let world = createOceanWorld(previewSeed, feedback)
    const loop = createOceanLoop(newOceanRound(previewSeed), (round, input) => world.step(round, input))
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    const portrait = matchMedia('(orientation: portrait)')
    const listeners = new AbortController()
    let frameId = 0
    let playing = false
    let showWarning = false
    let lastHudTick = -1

    function publishHud() {
      lastHudTick = loop.round.tick
      setHud(readHud(loop.round, world.monster))
    }

    function draw() {
      const sample = loop.sample()
      pulses = pulses.filter(({ tick }) => sample.tick - tick < pulseTicks)
      renderer?.draw({
        distance: showWarning ? 0 : sample.distance,
        time: reducedMotion.matches || showWarning ? 0 : sample.tick * fixedStep,
        surferX: showWarning ? 0 : sample.x,
        lean: showWarning ? 0 : sample.lean,
        jump: showWarning ? 0 : sample.height,
        hit: !showWarning && loop.round.tick < loop.round.invulnerableUntil,
        reducedMotion: reducedMotion.matches,
        tick: sample.tick,
        monster: showWarning ? undefined : world.monster,
        shield: !showWarning && loop.round.shield,
        magnet: !showWarning && loop.round.tick < loop.round.magnetUntil,
        pulses: showWarning ? undefined : pulses,
        objects: showWarning ? warningObjects : [...world.obstacles.map((obstacle) => ({
          kind: obstacle.kind,
          x: oceanObstacleX(obstacle, sample.tick),
          depth: obstacle.distance - sample.distance,
          width: obstacle.width,
          length: obstacle.length,
          currentDirection: obstacle.kind === 'current' ? obstacle.direction : undefined,
          warning: sample.distance >= obstacle.warningAt && obstacle.distance >= sample.distance,
        })), ...world.pickups.map((pickup) => ({
          kind: pickup.kind, x: pickup.x, depth: pickup.distance - sample.distance,
        }))],
      })
    }

    function pause() {
      cancelAnimationFrame(frameId)
      playing = false
      loop.clearClock()
      input.clear()
      publishHud()
      setPaused(true)
      draw()
    }

    function frame(timestamp: number) {
      if (document.hidden || portrait.matches || !loop.frame(timestamp, input.take) || loop.round.health === 0) {
        pause()
        return
      }
      if (loop.round.tick - lastHudTick >= 12) publishHud()
      draw()
      frameId = requestAnimationFrame(frame)
    }

    function togglePause() {
      if (showWarning || portrait.matches || document.hidden) return
      if (playing) {
        pause()
        return
      }
      if (loop.round.health === 0) {
        world = createOceanWorld(previewSeed, feedback)
        pulses = []
        loop.reset(newOceanRound(previewSeed))
        publishHud()
      }
      AudioService.play('click')
      playing = true
      setPaused(false)
      frameId = requestAnimationFrame(frame)
    }

    function toggleWarning() {
      showWarning = !showWarning
      setWarning(showWarning)
      pause()
    }

    const input = bindOceanInput(element, jump.current, boost.current, () => playing, togglePause, listeners.signal)
    controls.current = { togglePause, toggleWarning }
    const resize = new ResizeObserver(() => {
      const bounds = element.getBoundingClientRect()
      renderer.resize(bounds.width, bounds.height, devicePixelRatio)
      draw()
    })
    resize.observe(element)
    const options = { signal: listeners.signal }
    window.addEventListener('blur', pause, options)
    window.addEventListener('pagehide', pause, options)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause()
    }, options)
    portrait.addEventListener('change', pause, options)
    reducedMotion.addEventListener('change', draw, options)
    return () => {
      cancelAnimationFrame(frameId)
      input.clear()
      resize.disconnect()
      listeners.abort()
      controls.current = null
    }
  }, [])

  const playLabel = hud.health === 0 ? '重开物理测试' : paused ? '开始或继续' : '暂停'
  const speed = warning ? topSpeed : hud.speed

  return (
    <main className="ocean-preview">
      <canvas ref={canvas} role="img" aria-label="海面、冲浪者和障碍物" />
      <header className="ocean-mast">
        <div className="ocean-brand">
          <span className="ocean-logo"><Waves size={23} aria-hidden="true" /></span>
          <div>
            <h1>海上疾行</h1>
            <span>Ocean Rush</span>
          </div>
        </div>
        <div className="ocean-hud">
          {!warning && <div className="ocean-speed"><span>分数</span><strong>{hud.score}</strong></div>}
          {!warning && <div className="ocean-speed"><span>生命</span><strong>{hud.health}</strong></div>}
          {!warning && <div className="ocean-speed"><span>距离</span><strong>{hud.distance} <small>m</small></strong></div>}
          {!warning && <div className="ocean-speed"><span>金币</span><strong>{hud.coins}</strong></div>}
          <div className="ocean-speed"><span>航速</span><strong>{speed} <small>m/s</small></strong></div>
        </div>
      </header>
      <footer className="ocean-controls">
        <div className="ocean-mode">
          <Compass size={19} aria-hidden="true" />
          {warning ? (
            <div><strong>预警视距</strong><span>普通 37.8 m · 复杂 49 m</span></div>
          ) : (
            <div><strong>{hud.danger ?? `种子 ${previewSeed}`}</strong>
              <span>{[hud.shield && '护盾', hud.pickupBoost > 0 && `拾取加速 ${hud.pickupBoost}s`,
                hud.magnet > 0 && `磁铁 ${hud.magnet}s`].filter(Boolean).join(' · ') || '拖动海面或用 ← / → 转向'}</span>
            </div>
          )}
        </div>
        <div className="ocean-actions">
          <button type="button" ref={jump} disabled={paused || warning} hidden={warning}>
            <ArrowUp size={17} aria-hidden="true" /> 跳跃
          </button>
          <button type="button" ref={boost} disabled={paused || warning} hidden={warning}>
            <Zap size={17} aria-hidden="true" /> 加速{hud.boostSeconds > 0 && ` ${hud.boostSeconds}s`}
          </button>
          <button type="button" aria-pressed={warning} onClick={() => controls.current?.toggleWarning()}>
            <Maximize2 size={17} aria-hidden="true" /> 预警校验
          </button>
          <button type="button" aria-label={playLabel} disabled={warning}
            onClick={(event) => {
              if (event.detail > 0) event.currentTarget.blur()
              controls.current?.togglePause()
            }}>
            {paused ? <Play size={19} aria-hidden="true" /> : <Pause size={19} aria-hidden="true" />}
          </button>
        </div>
      </footer>
      <section className="ocean-rotate">
        <RotateCw size={32} aria-hidden="true" />
        <h2>请旋转到横屏</h2>
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<OceanRushPreview />)
