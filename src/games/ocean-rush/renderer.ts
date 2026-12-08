import type { OceanCourseMark } from './modes'
import { paintCoast, paintObject, paintSurfer, paintWarning } from './art'
import type { OceanObjectKind } from './art'
import { paintOceanMonster, paintOceanPulse } from './effects'
import { oceanObstacleX } from './engine'
import type { OceanHazard } from './generation'
import type { OceanPickup } from './rewards'
import type { OceanQuality } from './quality'
import type { OceanPulse } from './effects'
import type { OceanMonster } from './monster'
import { oceanCamera, project, viewDistance, waterWidth } from './projection'
import type { OceanCamera } from './projection'

export interface OceanVisual {
  kind: OceanObjectKind
  x: number
  depth: number
  width?: number
  length?: number
  currentDirection?: -1 | 1
  warning?: boolean
}

export function oceanVisuals(
  obstacles: readonly OceanHazard[], pickups: readonly OceanPickup[], distance: number, tick: number,
): OceanVisual[] {
  const result: OceanVisual[] = []
  for (const obstacle of obstacles) {
    const depth = obstacle.distance - distance
    if (!inView(depth, obstacle.length)) continue
    result.push({
      kind: obstacle.kind, x: oceanObstacleX(obstacle, tick), depth,
      width: obstacle.width, length: obstacle.length,
      currentDirection: obstacle.kind === 'current' ? obstacle.direction : undefined,
      warning: distance >= obstacle.warningAt && obstacle.distance >= distance,
    })
  }
  for (const pickup of pickups) {
    const depth = pickup.distance - distance
    if (inView(depth)) result.push({ kind: pickup.kind, x: pickup.x, depth })
  }
  return result
}

function inView(depth: number, length = 0) {
  return depth >= -length / 2 - .6 && depth <= viewDistance
}

export interface OceanFrame {
  distance: number
  time: number
  surferX: number
  lean: number
  jump: number
  hit: boolean
  reducedMotion: boolean
  objects: readonly OceanVisual[]
  tick: number
  monster?: OceanMonster
  pulses?: readonly OceanPulse[]
  shield?: boolean
  magnet?: boolean
  markers?: readonly OceanCourseMark[]
  activeGate?: number
}

const qualitySettings = {
  full: { pixels: 2_100_000, dpr: 2, ripples: 76, foam: 12, glints: 10 },
  balanced: { pixels: 1_200_000, dpr: 1.5, ripples: 48, foam: 8, glints: 6 },
  low: { pixels: 620_000, dpr: 1.05, ripples: 24, foam: 4, glints: 2 },
} as const

const ripples = Array.from({ length: 76 }, (_, index) => ({
  x: ((index * 17.27) % 74) - 37,
  depth: (index * 7.29) % (viewDistance + 4),
  width: 0.7 + (index % 7) * 0.54,
  bright: index % 4 === 0,
}))

function paintWake(ctx: CanvasRenderingContext2D, size: number, time: number, lean: number, particleCount: number) {
  ctx.save()
  ctx.scale(size / 100, size / 100)
  ctx.beginPath()
  ctx.moveTo(-3, 0)
  ctx.bezierCurveTo(-11, 13, -18, 30, -39 - lean * 14, 45)
  ctx.bezierCurveTo(-17, 37, 14, 26, 8, 0)
  ctx.fillStyle = 'rgba(183, 247, 237, .32)'
  ctx.fill()
  for (let i = 0; i < particleCount; i++) {
    const phase = (time * .9 + i / 12) % 1
    const sway = Math.sin(i * 3.8) * (3 + phase * 7)
    ctx.beginPath()
    ctx.ellipse(
      sway - phase * (22 + lean * 12), phase * 49,
      1.2 + phase * 3.5, .9 + phase * 1.1, -.2, 0, Math.PI * 2,
    )
    ctx.fillStyle = `rgba(227,255,248,${(1 - phase) * .89})`
    ctx.fill()
  }
  ctx.restore()
}

function paintChannel(ctx: CanvasRenderingContext2D, camera: OceanCamera) {
  const { width, height, horizon } = camera
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, horizon, width, height - horizon)
  ctx.clip()

  // Faint edge currents frame the swimmable channel.
  for (const side of [-1, 1]) {
    const near = project(camera, side * waterWidth / 2, 0)
    const far = project(camera, side * waterWidth / 2, viewDistance)
    const edge = side === 1 ? width : 0
    ctx.beginPath()
    ctx.moveTo(edge, horizon)
    ctx.lineTo(far.x, far.y)
    ctx.bezierCurveTo(far.x, far.y + 10, near.x, near.y - 45, near.x, near.y)
    ctx.lineTo(near.x + side * width * .07, height)
    ctx.lineTo(edge, height)
    ctx.fillStyle = 'rgba(107, 233, 219, .15)'
    ctx.fill()
  }

  ctx.restore()
}

function paintSeaSurface(
  ctx: CanvasRenderingContext2D, camera: OceanCamera, distance: number, rippleCount: number, glintCount: number,
) {
  const { width, height, horizon } = camera
  const phase = distance % (viewDistance + 4)
  for (let i = 0; i < rippleCount; i++) {
    const ripple = ripples[i]
    const depth = (ripple.depth - phase + viewDistance + 4) % (viewDistance + 4)
    const point = project(camera, ripple.x, depth)
    const radius = ripple.width * point.scale
    ctx.beginPath()
    ctx.moveTo(point.x - radius, point.y + 1)
    ctx.quadraticCurveTo(point.x, point.y - radius * .18, point.x + radius, point.y)
    ctx.strokeStyle = ripple.bright ? 'rgba(207,255,240,.52)' : 'rgba(202,250,244,.23)'
    ctx.lineWidth = Math.max(1, point.scale * .13)
    ctx.stroke()
    if (ripple.bright) {
      ctx.beginPath()
      ctx.moveTo(point.x - radius * .6, point.y + 5)
      ctx.quadraticCurveTo(point.x, point.y + 2, point.x + radius * .46, point.y + 4)
      ctx.strokeStyle = 'rgba(12,100,149,.17)'
      ctx.stroke()
    }
  }

  // Sun glints are deliberately broken up across the moving surface.
  for (let i = 0; i < glintCount; i++) {
    const fraction = ((i * 6.1 + distance * .16) % 61) / 61
    const radius = width * (.005 + fraction * .016)
    ctx.beginPath()
    ctx.ellipse(width * .745 + Math.sin(i * 2.8) * radius * .8,
      horizon + fraction * height * .35, radius, Math.max(.55, fraction * 1.3), 0, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(255,249,200,${.34 * (1 - fraction)})`
    ctx.fill()
  }
}

function paintBackdrop(ctx: CanvasRenderingContext2D, camera: OceanCamera) {
  const { width, height, horizon } = camera
  const sky = ctx.createLinearGradient(0, 0, 0, horizon + 25)
  sky.addColorStop(0, '#6bc6da')
  sky.addColorStop(.58, '#a2e1e5')
  sky.addColorStop(1, '#e2f7d8')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, horizon + 1)
  const sea = ctx.createLinearGradient(0, horizon, 0, height)
  sea.addColorStop(0, '#8cd3cf')
  sea.addColorStop(.25, '#48bec5')
  sea.addColorStop(.64, '#219cb7')
  sea.addColorStop(1, '#106a9c')
  ctx.fillStyle = sea
  ctx.fillRect(0, horizon, width, height - horizon)
  paintCoast(ctx, camera)
  paintChannel(ctx, camera)
}

function paintCourseMarks(ctx: CanvasRenderingContext2D, camera: OceanCamera, frame: OceanFrame) {
  if (!frame.markers) return
  for (let index = frame.markers.length - 1; index >= 0; index--) {
    const mark = frame.markers[index]
    const depth = mark.distance - frame.distance
    if (depth < -0.6 || depth > viewDistance) continue
    const left = project(camera, mark.x - mark.width / 2, depth)
    const right = project(camera, mark.x + mark.width / 2, depth)
    const width = right.x - left.x
    const height = Math.max(12, left.scale * 4)
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineWidth = Math.max(2, height / 8)
    if (mark.kind === 'finish') {
      const cells = 12
      for (let cell = 0; cell < cells; cell++) {
        ctx.fillStyle = cell % 2 === 0 ? '#fff8da' : '#19394a'
        ctx.fillRect(left.x + width * cell / cells, left.y - 4, width / cells + 0.4, 8)
      }
    } else {
      ctx.globalAlpha = index === frame.activeGate ? 1 : 0.5
      ctx.strokeStyle = index === frame.activeGate ? '#fbe38b' : '#ccf8ed'
      ctx.beginPath()
      ctx.moveTo(left.x, left.y)
      ctx.lineTo(right.x, right.y)
      ctx.stroke()
    }
    ctx.fillStyle = '#ffe38d'
    for (const post of [left, right]) {
      ctx.strokeStyle = '#f8ffea'
      ctx.beginPath()
      ctx.moveTo(post.x, post.y)
      ctx.lineTo(post.x, post.y - height)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(post.x, post.y - height)
      ctx.lineTo(post.x + height * (post === left ? 0.55 : -0.55), post.y - height * 0.83)
      ctx.lineTo(post.x, post.y - height * 0.66)
      ctx.fill()
    }
    ctx.restore()
  }
}

export function createOceanRenderer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  const backdrop = canvas.ownerDocument.createElement('canvas')
  const background = backdrop.getContext('2d', { alpha: false })

  let camera = oceanCamera(1, 1)
  let ready = false
  let deviceRatio = 1
  let quality: OceanQuality = 'full'

  function fitCanvas(surface: HTMLCanvasElement, context: CanvasRenderingContext2D, ratio: number) {
    surface.width = Math.max(1, Math.round(camera.width * ratio))
    surface.height = Math.max(1, Math.round(camera.height * ratio))
    context.setTransform(surface.width / camera.width, 0, 0, surface.height / camera.height, 0, 0)
  }

  const fitForeground = () => {
    const settings = qualitySettings[quality]
    fitCanvas(canvas, ctx, Math.min(deviceRatio, settings.dpr, Math.sqrt(settings.pixels / (camera.width * camera.height))))
  }

  return {
    resize(width: number, height: number, dpr: number) {
      if (width <= 0 || height <= 0 || (ready && width === camera.width && height === camera.height && dpr === deviceRatio)) return
      camera = oceanCamera(width, height)
      deviceRatio = dpr
      fitForeground()
      if (background) {
        fitCanvas(backdrop, background, Math.min(1, Math.sqrt(450_000 / (width * height))))
        paintBackdrop(background, camera)
      }
      ready = true
    },

    setQuality(next: OceanQuality) {
      if (next === quality) return
      quality = next
      if (ready) fitForeground()
    },

    draw(frame: OceanFrame) {
      if (!ready) return
      const { width, height } = camera
      const settings = qualitySettings[quality]
      if (background) ctx.drawImage(backdrop, 0, 0, width, height)
      else paintBackdrop(ctx, camera)
      paintSeaSurface(ctx, camera, frame.distance,
        frame.reducedMotion ? Math.min(32, settings.ripples) : settings.ripples, settings.glints)

      paintCourseMarks(ctx, camera, frame)
      const visible = frame.objects
        .filter((item) => inView(item.depth, item.length))
        .sort((a, b) => b.depth - a.depth)
      for (const item of visible) {
        if (item.kind !== 'current' || !item.width || !item.length) continue
        const near = Math.max(0, item.depth - item.length / 2)
        const far = item.depth + item.length / 2
        const left = item.x - item.width / 2
        const right = item.x + item.width / 2
        const corners = [project(camera, left, far), project(camera, right, far),
          project(camera, right, near), project(camera, left, near)]
        ctx.beginPath()
        ctx.moveTo(corners[0].x, corners[0].y)
        for (const corner of corners.slice(1)) ctx.lineTo(corner.x, corner.y)
        ctx.closePath()
        ctx.fillStyle = 'rgba(171,250,214,.23)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(236,255,220,.61)'
        ctx.stroke()
      }
      for (const item of visible) {
        const point = project(camera, item.x, item.depth)
        ctx.save()
        ctx.translate(point.x, point.y)
        paintObject(ctx, item.kind, point.scale, frame.time, item.width, item.currentDirection)
        if (item.warning) paintWarning(ctx, item.kind, item.currentDirection)
        ctx.restore()
      }

      if (frame.monster) paintOceanMonster(ctx, camera, frame.monster, frame.tick, frame.reducedMotion)
      for (const pulse of frame.pulses ?? []) paintOceanPulse(ctx, camera, pulse, frame.distance, frame.tick, frame.reducedMotion || quality === 'low')
      const surfer = project(camera, frame.surferX, 0)
      const surferSize = Math.max(49, Math.min(126, height * .25))
      ctx.save()
      ctx.translate(surfer.x, surfer.y)
      paintWake(ctx, surferSize, frame.time, frame.lean, frame.reducedMotion ? 4 : settings.foam)
      if (frame.hit) {
        ctx.beginPath()
        ctx.ellipse(0, 0, surferSize * .31, surferSize * .11, 0, 0, Math.PI * 2)
        ctx.strokeStyle = '#ffe295'
        ctx.lineWidth = 2
        ctx.stroke()
      }
      if (frame.shield || frame.magnet) {
        ctx.beginPath()
        ctx.ellipse(0, -surferSize * .14, surferSize * .43, surferSize * .32, 0, 0, 2 * Math.PI)
        ctx.strokeStyle = frame.shield ? '#bbff9e' : '#e3bafe'
        ctx.lineWidth = 2
        if (!frame.shield) ctx.setLineDash([5, 4])
        ctx.stroke()
        ctx.setLineDash([])
      }
      paintSurfer(ctx, surferSize, frame.lean, frame.time, frame.jump)
      ctx.restore()
    },
  }
}
