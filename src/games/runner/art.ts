import { duckHeight, duckWidth, groundY, playerWidth, playerX, standingHeight } from './engine'
import type { RunnerRound } from './engine'

export interface RunnerPalette {
  skyTop: string
  skyBottom: string
  sun: string
  sunGlow: string
  cloud: string
  farMountain: string
  nearMountain: string
  foothill: string
  ground: string
  groundShade: string
  groundHighlight: string
  grass: string
  lava: string
  lavaGlow: string
  rock: string
  rockLight: string
  rockShadow: string
  rockCrack: string
  steam: string
  steamShade: string
  dust: string
  ash: string
  character: string
  characterShadow: string
  characterOutline: string
  belly: string
  plates: string
}

export const runnerPalettes: Record<'dark' | 'light', RunnerPalette> = {
  dark: {
    skyTop: '#17243a', skyBottom: '#5c5360', sun: '#f4c58a', sunGlow: '#eaa775',
    cloud: '#b6a5b1', farMountain: '#49465e', nearMountain: '#393d50', foothill: '#303c44',
    ground: '#554641', groundShade: '#352f35', groundHighlight: '#a88364', grass: '#83937a',
    lava: '#f29b58', lavaGlow: '#d87343', rock: '#8d817a', rockLight: '#c3aa8b',
    rockShadow: '#554f57', rockCrack: '#514850', steam: '#e4eeeb', steamShade: '#a0bdc2',
    dust: '#c7a47d', ash: '#e0b596', character: '#f5b36e', characterShadow: '#c9764b',
    characterOutline: '#4e3432', belly: '#ffe0a3', plates: '#74c4b2',
  },
  light: {
    skyTop: '#c8e5e4', skyBottom: '#f8dfbd', sun: '#ffe8b0', sunGlow: '#ffd387',
    cloud: '#fff8df', farMountain: '#b6bdba', nearMountain: '#879c9a', foothill: '#607d76',
    ground: '#a67b58', groundShade: '#785842', groundHighlight: '#dfb97f', grass: '#85a66d',
    lava: '#ffb864', lavaGlow: '#e2773f', rock: '#908778', rockLight: '#c8b79a',
    rockShadow: '#69665f', rockCrack: '#665a4d', steam: '#f5fcf6', steamShade: '#8db5bb',
    dust: '#d8b185', ash: '#bd7e55', character: '#ed9d55', characterShadow: '#c46b3d',
    characterOutline: '#68402f', belly: '#ffe3a5', plates: '#448f82',
  },
}

function characterShape(context: CanvasRenderingContext2D, palette: RunnerPalette) {
  context.fillStyle = palette.character
  context.strokeStyle = palette.characterOutline
  context.lineWidth = 2
  context.lineJoin = 'round'
  context.lineCap = 'round'
}

function drawPlates(context: CanvasRenderingContext2D, palette: RunnerPalette, crouched: boolean) {
  context.fillStyle = palette.plates
  context.strokeStyle = palette.characterOutline
  context.lineWidth = 1.2
  const startY = crouched ? 8 : 20
  for (let plate = 0; plate < 3; plate++) {
    const x = crouched ? 5 + plate * 8 : 1 + plate * 4
    const y = crouched ? startY : startY + plate * 7
    context.beginPath()
    context.moveTo(x, y)
    context.lineTo(x - (crouched ? 3 : 6), y - 6)
    context.lineTo(x + 5, y - 2)
    context.closePath()
    context.fill()
    context.stroke()
  }
}

function drawEye(context: CanvasRenderingContext2D, x: number, y: number, hurt: boolean) {
  context.strokeStyle = '#49352f'
  context.lineWidth = 1.8
  if (hurt) {
    context.beginPath()
    context.moveTo(x - 2, y - 2)
    context.lineTo(x + 2, y + 2)
    context.moveTo(x + 2, y - 2)
    context.lineTo(x - 2, y + 2)
    context.stroke()
    return
  }
  context.fillStyle = '#fff8df'
  context.beginPath()
  context.ellipse(x, y, 3.4, 4.2, 0, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#29313b'
  context.beginPath()
  context.arc(x + 1, y + .6, 1.9, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#fff8df'
  context.fillRect(x + .5, y - 1.4, 1, 1)
}

function drawStandingCharacter(context: CanvasRenderingContext2D, round: RunnerRound, palette: RunnerPalette, motion: boolean) {
  const airborne = round.player.height > 0 || round.player.velocity > 0
  const hurt = round.phase === 'lost'
  const stride = motion && round.phase === 'playing' && !airborne ? Math.sin(round.elapsed * 24) : 0
  characterShape(context, palette)

  // A tapered tail and teal plates distinguish this island runner.
  context.beginPath()
  context.moveTo(10, 28)
  context.quadraticCurveTo(-3, 29, -18, 20)
  context.quadraticCurveTo(-11, 38, 6, 41)
  context.closePath()
  context.fill()
  context.stroke()
  drawPlates(context, palette, false)

  characterShape(context, palette)
  context.beginPath()
  context.moveTo(8, 17)
  context.bezierCurveTo(-3, 22, -2, 37, 6, 43)
  context.quadraticCurveTo(18, 49, 28, 39)
  context.lineTo(30, 15)
  context.closePath()
  context.fill()
  context.stroke()
  context.fillStyle = palette.belly
  context.beginPath()
  context.ellipse(19, 35, 8, 10, .25, 0, Math.PI * 2)
  context.fill()

  characterShape(context, palette)
  context.beginPath()
  context.roundRect(16, 1.5, 29, 23, 7)
  context.fill()
  context.stroke()
  context.fillStyle = palette.belly
  context.beginPath()
  context.roundRect(30, 17, 13, 5, 2)
  context.fill()
  drawEye(context, 34, 9, hurt)
  context.fillStyle = palette.characterShadow
  context.beginPath()
  context.arc(29, 15, 2.2, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = palette.characterOutline
  context.fillRect(41, 8, 1.6, 1.6)

  context.strokeStyle = palette.characterOutline
  context.lineWidth = 4.5
  context.beginPath()
  context.moveTo(25, 29)
  context.lineTo(32 + stride * 2, hurt ? 21 : 31)
  context.stroke()
  context.strokeStyle = palette.characterShadow
  context.lineWidth = 2.5
  context.stroke()

  for (const side of [-1, 1]) {
    const hipX = side < 0 ? 9 : playerWidth - 10
    const footX = airborne ? hipX - 3 : hipX + stride * side * 4
    const footY = airborne ? 44 : standingHeight - Math.max(0, stride * side) * 6
    context.strokeStyle = palette.characterOutline
    context.lineWidth = 7
    context.beginPath()
    context.moveTo(hipX, 40)
    context.lineTo(footX, footY - 2)
    context.lineTo(footX + 4, footY - 2)
    context.stroke()
    context.strokeStyle = palette.characterShadow
    context.lineWidth = 4.5
    context.stroke()
  }
}

function drawCrouchedCharacter(context: CanvasRenderingContext2D, round: RunnerRound, palette: RunnerPalette, motion: boolean) {
  const stride = motion && round.phase === 'playing' ? Math.sin(round.elapsed * 24) : 0
  characterShape(context, palette)
  context.beginPath()
  context.moveTo(9, 13)
  context.quadraticCurveTo(-3, 15, -16, 7)
  context.quadraticCurveTo(-8, 23, 8, 23)
  context.closePath()
  context.fill()
  context.stroke()
  drawPlates(context, palette, true)
  characterShape(context, palette)
  context.beginPath()
  context.roundRect(0, 9, duckWidth - 3, 15, 8)
  context.fill()
  context.stroke()
  context.fillStyle = palette.belly
  context.beginPath()
  context.ellipse(26, 19, 12, 4, 0, 0, Math.PI * 2)
  context.fill()
  characterShape(context, palette)
  context.beginPath()
  context.roundRect(32, 1, 27, 17, 6)
  context.fill()
  context.stroke()
  drawEye(context, 48, 7, round.phase === 'lost')
  context.fillStyle = palette.belly
  context.fillRect(46, 13, 10, 3)
  context.strokeStyle = palette.characterOutline
  context.lineWidth = 4
  for (const side of [-1, 1]) {
    const x = side < 0 ? 10 : 35
    context.beginPath()
    context.moveTo(x, 22)
    context.lineTo(x + stride * side * 3, duckHeight - 1)
    context.lineTo(x + 5 + stride * side * 3, duckHeight - 1)
    context.stroke()
  }
}

function drawDust(context: CanvasRenderingContext2D, round: RunnerRound, palette: RunnerPalette) {
  if (round.phase !== 'playing' || round.player.height > 0) return
  context.fillStyle = palette.dust
  for (let particle = 0; particle < 4; particle++) {
    const age = (round.elapsed * 2.8 + particle * .23) % 1
    context.globalAlpha = (1 - age) * .45
    context.beginPath()
    context.ellipse(playerX - 10 - age * 32, groundY - 4 - age * 11, 4 + age * 3, 2 + age * 2, 0, 0, Math.PI * 2)
    context.fill()
  }
  context.globalAlpha = 1
}

function drawImpact(context: CanvasRenderingContext2D, round: RunnerRound) {
  if (round.phase !== 'lost') return
  const x = playerX + 51
  const y = groundY - round.player.height - (round.player.ducking ? 20 : 40)
  context.strokeStyle = '#ffe2a1'
  context.lineWidth = 2.8
  context.lineCap = 'round'
  for (let ray = 0; ray < 5; ray++) {
    const angle = -1.4 + ray * .65
    context.beginPath()
    context.moveTo(x + Math.cos(angle) * 8, y + Math.sin(angle) * 8)
    context.lineTo(x + Math.cos(angle) * 14, y + Math.sin(angle) * 14)
    context.stroke()
  }
}

export function drawRunnerCharacter(context: CanvasRenderingContext2D, round: RunnerRound, palette: RunnerPalette, motion: boolean) {
  context.fillStyle = '#171b292c'
  context.beginPath()
  const shadowScale = 1 - Math.min(1, round.player.height / 150) * .45
  context.ellipse(playerX + 20, groundY + 3, 27 * shadowScale, 5 * shadowScale, 0, 0, Math.PI * 2)
  context.fill()
  if (motion) drawDust(context, round, palette)
  context.save()
  const height = round.player.ducking ? duckHeight : standingHeight
  context.translate(playerX, groundY - round.player.height - height)
  if (round.phase === 'lost') {
    context.translate(17, height * .55)
    context.rotate(-.12)
    context.translate(-17, -height * .55)
  }
  if (round.player.ducking) drawCrouchedCharacter(context, round, palette, motion)
  else drawStandingCharacter(context, round, palette, motion)
  context.restore()
  drawImpact(context, round)
}
