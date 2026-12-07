import type { SoundEffect } from '../../services/audio'
import { oceanMonster as rules } from './config'
import type { OceanMonster } from './monster'
import { project } from './projection'
import type { OceanCamera } from './projection'
import type { OceanEvent } from './world'

const effectSounds = {
  pickup: 'oceanPickup',
  boostEnd: 'oceanFade',
  magnetEnd: 'oceanFade',
  block: 'oceanBlock',
  hit: 'oceanHit',
  monsterArrival: 'oceanWake',
  monsterWarning: 'oceanWarning',
} satisfies Record<OceanEvent['kind'], SoundEffect>

export function oceanSound(event: OceanEvent): SoundEffect {
  return event.kind === 'pickup' && event.reward === 'coin' ? 'oceanCoin' : effectSounds[event.kind]
}

export interface OceanPulse {
  event: OceanEvent
  tick: number
}

export const pulseTicks = 48

function halo(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, color: string) {
  ctx.beginPath()
  ctx.ellipse(x, y, width, height, 0, 0, 2 * Math.PI)
  ctx.strokeStyle = color
  ctx.stroke()
}

function paintBand(ctx: CanvasRenderingContext2D, camera: OceanCamera, x: number, striking: boolean) {
  const half = rules.bandWidth / 2
  const nearLeft = project(camera, x - half, -9)
  const nearRight = project(camera, x + half, -9)
  const farLeft = project(camera, x - half, 22)
  const farRight = project(camera, x + half, 22)
  ctx.beginPath()
  ctx.moveTo(nearLeft.x, nearLeft.y)
  ctx.lineTo(farLeft.x, farLeft.y)
  ctx.lineTo(farRight.x, farRight.y)
  ctx.lineTo(nearRight.x, nearRight.y)
  ctx.closePath()
  ctx.fillStyle = striking ? '#ff714ca0' : '#eb694660'
  ctx.fill()
  ctx.strokeStyle = '#ffdd9e'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.save()
  ctx.clip()
  ctx.setLineDash([5, 5])
  for (let depth = -7; depth < 22; depth += 3) {
    const left = project(camera, x - half, depth)
    const right = project(camera, x + half, depth + 2)
    ctx.beginPath()
    ctx.moveTo(left.x, left.y)
    ctx.lineTo(right.x, right.y)
    ctx.stroke()
  }
  ctx.restore()
}

export function paintOceanMonster(
  ctx: CanvasRenderingContext2D, camera: OceanCamera, monster: OceanMonster, tick: number, reducedMotion: boolean,
) {
  if (monster.phase === 'waiting') return
  ctx.save()
  if (monster.phase === 'warning' || monster.phase === 'lunge') paintBand(ctx, camera, monster.x, monster.phase === 'lunge')

  const progress = Math.max(0, Math.min(1, (tick - monster.since) / (monster.until - monster.since)))
  const depth = monster.phase === 'lunge' && !reducedMotion ? -6 + 22 * progress : -Math.min(7, monster.gap)
  const position = project(camera, monster.x, depth)
  ctx.translate(position.x, position.y)
  if (monster.phase === 'leave') ctx.globalAlpha = 1 - progress
  if (monster.phase === 'arrival') ctx.globalAlpha = .5 + progress * .5
  const scale = Math.min(1.32, position.scale / 20)
  ctx.scale(scale, scale)
  const foam = reducedMotion ? 0 : Math.sin(tick / 12) * 3
  ctx.lineWidth = 2.3
  halo(ctx, 0, 0, 25 + foam, 7, '#defbe2')
  halo(ctx, 0, 5, 34 + foam, 8, '#7ceee4')
  if (monster.phase !== 'arrival' || progress > .4) {
    ctx.beginPath()
    ctx.moveTo(-31, -4)
    ctx.quadraticCurveTo(-16, -8, -10, -24)
    ctx.quadraticCurveTo(0, -33, 12, -24)
    ctx.quadraticCurveTo(18, -7, 32, -4)
    ctx.quadraticCurveTo(22, 10, 0, 3)
    ctx.quadraticCurveTo(-21, 10, -31, -4)
    ctx.closePath()
    ctx.fillStyle = '#12495d'
    ctx.fill()
    ctx.strokeStyle = '#70dcc3'
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-12, -13)
    ctx.quadraticCurveTo(1, -29, 13, -12)
    ctx.lineTo(4, -17)
    ctx.lineTo(0, -8)
    ctx.lineTo(-5, -17)
    ctx.closePath()
    ctx.fillStyle = '#6badd0'
    ctx.fill()
    for (const eye of [-8, 8]) {
      ctx.beginPath()
      ctx.ellipse(eye, -9, 2.4, 2.8, 0, 0, 2 * Math.PI)
      ctx.fillStyle = '#ffe38d'
      ctx.fill()
    }
  }
  ctx.restore()
}

const pickupColors = { coin: '#ffe483', boost: '#8ef6ff', shield: '#aeff97', magnet: '#ecb1ff', heart: '#ffc0b3' }

export function paintOceanPulse(
  ctx: CanvasRenderingContext2D, camera: OceanCamera, pulse: OceanPulse, distance: number, tick: number, reducedMotion: boolean,
) {
  const step = (tick - pulse.tick) / pulseTicks
  if (step < 0 || step >= 1) return
  const depth = Math.max(-6, pulse.event.distance - distance)
  const point = project(camera, pulse.event.x, depth)
  const event = pulse.event
  const color = event.kind === 'pickup' ? pickupColors[event.reward] : event.kind === 'hit' ? '#ff937a'
    : event.kind === 'block' ? '#b5ff9c' : '#e6f9f3'
  ctx.save()
  ctx.globalAlpha = 1 - step
  ctx.lineWidth = 2.4
  const radius = reducedMotion ? 17 : 9 + 28 * step
  halo(ctx, point.x, point.y, radius, radius * .4, color)
  if (!reducedMotion && event.kind === 'pickup') {
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(point.x + side * radius * .6, point.y - radius * .8, 2.5, 0, 2 * Math.PI)
      ctx.fillStyle = color
      ctx.fill()
    }
  }
  ctx.restore()
}
