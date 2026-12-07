import { paintCoast, paintObject, paintSurfer, paintWarning } from './art'
import type { OceanObjectKind } from './art'
import { paintOceanMonster, paintOceanPulse } from './effects'
import { oceanObstacleX } from './engine'
import type { OceanHazard } from './generation'
import type { OceanPickup } from './rewards'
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
  return [
    ...obstacles.map((obstacle) => ({
      kind: obstacle.kind, x: oceanObstacleX(obstacle, tick), depth: obstacle.distance - distance,
      width: obstacle.width, length: obstacle.length,
      currentDirection: obstacle.kind === 'current' ? obstacle.direction : undefined,
      warning: distance >= obstacle.warningAt && obstacle.distance >= distance,
    })),
    ...pickups.map((pickup) => ({ kind: pickup.kind, x: pickup.x, depth: pickup.distance - distance })),
  ]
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
}

const ripples = Array.from({ length: 76 }, (_, index) => ({
  x: ((index * 17.27) % 74) - 37,
  depth: (index * 7.29) % (viewDistance + 4),
  width: 0.7 + (index % 7) * 0.54,
  bright: index % 4 === 0,
}))

function paintWake(ctx: CanvasRenderingContext2D, size: number, time: number, lean: number, reducedMotion: boolean) {
  ctx.save()
  ctx.scale(size / 100, size / 100)
  ctx.beginPath()
  ctx.moveTo(-3, 0)
  ctx.bezierCurveTo(-11, 13, -18, 30, -39 - lean * 14, 45)
  ctx.bezierCurveTo(-17, 37, 14, 26, 8, 0)
  ctx.fillStyle = 'rgba(183, 247, 237, .32)'
  ctx.fill()
  for (let i = 0; i < (reducedMotion ? 4 : 12); i++) {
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

function paintWater(ctx: CanvasRenderingContext2D, camera: OceanCamera, distance: number) {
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

  const phase = distance % (viewDistance + 4)
  for (const ripple of ripples) {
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
  for (let i = 0; i < 10; i++) {
    const fraction = ((i * 6.1 + distance * .16) % 61) / 61
    const radius = width * (.005 + fraction * .016)
    ctx.beginPath()
    ctx.ellipse(width * .745 + Math.sin(i * 2.8) * radius * .8,
      horizon + fraction * height * .35, radius, Math.max(.55, fraction * 1.3), 0, 0, Math.PI * 2)
    ctx.fillStyle = `rgba(255,249,200,${.34 * (1 - fraction)})`
    ctx.fill()
  }
  ctx.restore()
}

export function createOceanRenderer(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null

  let camera = oceanCamera(1, 1)
  let sky: CanvasGradient | undefined
  let sea: CanvasGradient | undefined

  return {
    resize(width: number, height: number, dpr: number) {
      if (width <= 0 || height <= 0) return
      const pixelRatio = Math.min(dpr, 2, Math.sqrt(2_100_000 / (width * height)))
      canvas.width = Math.max(1, Math.round(width * pixelRatio))
      canvas.height = Math.max(1, Math.round(height * pixelRatio))
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
      camera = oceanCamera(width, height)
      sky = ctx.createLinearGradient(0, 0, 0, camera.horizon + 25)
      sky.addColorStop(0, '#6bc6da')
      sky.addColorStop(.58, '#a2e1e5')
      sky.addColorStop(1, '#e2f7d8')
      sea = ctx.createLinearGradient(0, camera.horizon, 0, height)
      sea.addColorStop(0, '#8cd3cf')
      sea.addColorStop(.25, '#48bec5')
      sea.addColorStop(.64, '#219cb7')
      sea.addColorStop(1, '#106a9c')
    },

    draw(frame: OceanFrame) {
      if (!sky || !sea) return
      const { width, height, horizon } = camera
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, width, horizon + 1)
      ctx.fillStyle = sea
      ctx.fillRect(0, horizon, width, height - horizon)
      paintCoast(ctx, camera)
      paintWater(ctx, camera, frame.distance)

      const visible = frame.objects
        .filter((item) => item.depth >= -(item.length ?? 0) / 2 - .6 && item.depth <= viewDistance)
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
      for (const pulse of frame.pulses ?? []) paintOceanPulse(ctx, camera, pulse, frame.distance, frame.tick, frame.reducedMotion)
      const surfer = project(camera, frame.surferX, 0)
      const surferSize = Math.max(49, Math.min(126, height * .25))
      ctx.save()
      ctx.translate(surfer.x, surfer.y)
      paintWake(ctx, surferSize, frame.time, frame.lean, frame.reducedMotion)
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
