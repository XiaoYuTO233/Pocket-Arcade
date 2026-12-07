import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/noto-sans-sc'
import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Compass, Maximize2, Pause, Play, RotateCw, Waves } from 'lucide-react'
import { topSpeed, warningDistance } from './projection'
import { createOceanRenderer } from './renderer'
import type { OceanVisual } from './renderer'
import './preview.css'

const displaySpeed = 14
const sceneLength = 100
const sampleObjects: readonly OceanVisual[] = [
  { kind: 'reef', x: -10, depth: 21 },
  { kind: 'buoy', x: 6.3, depth: 16 },
  { kind: 'driftwood', x: 9.4, depth: 33 },
  { kind: 'rocks', x: -7.5, depth: 40 },
  { kind: 'current', x: 10, depth: 57 },
  { kind: 'coin', x: -2.7, depth: 11 },
  { kind: 'coin', x: -2.25, depth: 15 },
  { kind: 'coin', x: -1.5, depth: 19 },
  { kind: 'boost', x: 3, depth: 30 },
  { kind: 'shield', x: -7, depth: 52 },
  { kind: 'magnet', x: 6, depth: 61 },
  { kind: 'heart', x: -9, depth: 71 },
]

const warningObjects: readonly OceanVisual[] = [
  { kind: 'buoy', x: -8.4, depth: warningDistance.standard },
  { kind: 'driftwood', x: 4.5, depth: warningDistance.complex },
  { kind: 'current', x: 10.4, depth: warningDistance.complex },
  { kind: 'coin', x: -2, depth: 17 },
  { kind: 'coin', x: 0, depth: 23 },
  { kind: 'coin', x: 1.3, depth: 29 },
]

function OceanRushPreview() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [warning, setWarning] = useState(false)
  const clock = useRef({ time: 0, distance: 0 })
  const speed = warning ? topSpeed : displaySpeed

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const renderer = createOceanRenderer(element)
    if (!renderer) return

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
    const portrait = matchMedia('(orientation: portrait)')
    let frameId = 0
    let last: number | undefined
    const scene = clock.current

    function draw() {
      const { time, distance } = scene
      const objects = warning ? warningObjects : sampleObjects.map((object) => ({
        ...object,
        depth: (object.depth - (distance % sceneLength) + sceneLength) % sceneLength,
      }))
      const phase = time % 7
      renderer?.draw({
        distance,
        time: reducedMotion.matches ? 0 : time,
        surferX: warning || reducedMotion.matches ? 0 : Math.sin(time * .8) * 2.7,
        lean: warning || reducedMotion.matches ? 0 : Math.cos(time * .8),
        jump: warning || reducedMotion.matches || phase < 4.4 || phase > 5.16 ? 0 : Math.sin((phase - 4.4) / .76 * Math.PI),
        reducedMotion: reducedMotion.matches,
        objects,
      })
    }

    function step(timestamp: number) {
      const delta = last === undefined ? 0 : Math.min(.05, (timestamp - last) / 1000)
      last = timestamp
      scene.time += delta
      scene.distance += delta * speed
      draw()
      frameId = requestAnimationFrame(step)
    }

    function updatePlayback() {
      cancelAnimationFrame(frameId)
      last = undefined
      if (!paused && !portrait.matches && !document.hidden) frameId = requestAnimationFrame(step)
      else draw()
    }

    function fit() {
      const bounds = element?.getBoundingClientRect()
      if (!bounds) return
      renderer?.resize(bounds.width, bounds.height, devicePixelRatio)
      draw()
    }

    const resize = new ResizeObserver(fit)
    resize.observe(element)
    document.addEventListener('visibilitychange', updatePlayback)
    portrait.addEventListener('change', updatePlayback)
    reducedMotion.addEventListener('change', draw)
    fit()
    updatePlayback()
    return () => {
      cancelAnimationFrame(frameId)
      resize.disconnect()
      document.removeEventListener('visibilitychange', updatePlayback)
      portrait.removeEventListener('change', updatePlayback)
      reducedMotion.removeEventListener('change', draw)
    }
  }, [speed, paused, warning])

  return (
    <main className="ocean-preview">
      <canvas ref={canvas} role="img" aria-label="海面透视、冲浪者和障碍物的画面预览" />
      <header className="ocean-mast">
        <div className="ocean-brand">
          <span className="ocean-logo"><Waves size={23} aria-hidden="true" /></span>
          <div>
            <h1>海上疾行</h1>
            <span>Ocean Rush</span>
          </div>
        </div>
        <div className="ocean-speed" aria-label={`预览航速每秒 ${speed} 米`}>
          <span>航速</span>
          <strong>{speed} <small>m/s</small></strong>
        </div>
      </header>
      <footer className="ocean-controls">
        <div className="ocean-mode" aria-live="polite">
          <Compass size={19} aria-hidden="true" />
          {warning ? (
            <div><strong>预警视距</strong><span>普通 37.8 m · 复杂 49 m</span></div>
          ) : (
            <div><strong>画面预览</strong><span>检验横屏视域与动效</span></div>
          )}
        </div>
        <div className="ocean-actions">
          <button type="button" aria-pressed={warning} onClick={() => setWarning((value) => !value)}>
            <Maximize2 size={17} aria-hidden="true" /> 预警校验
          </button>
          <button type="button" aria-label={paused ? '播放动画' : '暂停动画'}
            onClick={() => setPaused((value) => !value)}>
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
