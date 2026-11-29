import { archClearance, archHeight, groundY, worldHeight, worldWidth } from './engine'
import type { Obstacle, RunnerRound } from './engine'
import { drawRunnerCharacter, runnerPalettes } from './art'
import type { RunnerPalette } from './art'

let motionPreference: MediaQueryList | undefined

function wrap(value: number, period: number) {
  return ((value % period) + period) % period
}

function drawCloud(context: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  context.fillStyle = color
  context.beginPath()
  context.ellipse(x, y, size * 1.4, size * .45, 0, 0, Math.PI * 2)
  context.ellipse(x - size * .5, y - size * .3, size * .65, size * .5, 0, 0, Math.PI * 2)
  context.ellipse(x + size * .3, y - size * .45, size * .8, size * .65, 0, 0, Math.PI * 2)
  context.fill()
}

function drawVolcano(context: CanvasRenderingContext2D, x: number, time: number, palette: RunnerPalette) {
  context.fillStyle = palette.farMountain
  context.beginPath()
  context.moveTo(x - 166, 245)
  context.lineTo(x - 32, 111)
  context.lineTo(x - 18, 100)
  context.lineTo(x + 21, 100)
  context.lineTo(x + 37, 113)
  context.lineTo(x + 162, 245)
  context.closePath()
  context.fill()
  context.fillStyle = palette.nearMountain
  context.beginPath()
  context.moveTo(x + 21, 100)
  context.lineTo(x + 37, 113)
  context.lineTo(x + 162, 245)
  context.lineTo(x + 18, 245)
  context.lineTo(x + 2, 145)
  context.closePath()
  context.fill()
  context.strokeStyle = palette.lavaGlow
  context.lineWidth = 4
  context.lineCap = 'round'
  context.beginPath()
  context.moveTo(x - 17, 102)
  context.lineTo(x + 4, 109)
  context.lineTo(x + 20, 102)
  context.moveTo(x + 4, 110)
  context.lineTo(x + 13, 132)
  context.lineTo(x + 7, 150)
  context.stroke()
  context.fillStyle = palette.lava
  context.beginPath()
  context.ellipse(x + 1, 102, 19, 3, 0, 0, Math.PI * 2)
  context.fill()
  for (let puff = 4; puff >= 0; puff--) {
    const sway = Math.sin(time * .55 + puff) * 3
    context.globalAlpha = .12 + (4 - puff) * .045
    drawCloud(context, x + puff * 10 + sway, 89 - puff * 12, 9 + puff * 3, palette.cloud)
  }
  context.globalAlpha = 1
}

function drawSky(context: CanvasRenderingContext2D, round: RunnerRound, palette: RunnerPalette, motion: boolean) {
  const sceneDistance = motion ? round.distance : 0
  const sky = context.createLinearGradient(0, 0, 0, groundY)
  sky.addColorStop(0, palette.skyTop)
  sky.addColorStop(1, palette.skyBottom)
  context.fillStyle = sky
  context.fillRect(0, 0, worldWidth, worldHeight)
  const glow = context.createRadialGradient(661, 62, 5, 661, 62, 87)
  glow.addColorStop(0, `${palette.sunGlow}44`)
  glow.addColorStop(1, `${palette.sunGlow}00`)
  context.fillStyle = glow
  context.fillRect(574, 0, 174, 149)
  context.fillStyle = palette.sun
  context.beginPath()
  context.arc(661, 62, 22, 0, Math.PI * 2)
  context.fill()

  const cloudOffset = wrap(sceneDistance * .025, 960)
  context.globalAlpha = .4
  for (let copy = -1; copy < 2; copy++) {
    const shift = copy * 960 - cloudOffset
    drawCloud(context, 92 + shift, 69, 22, palette.cloud)
    drawCloud(context, 327 + shift, 39, 15, palette.cloud)
    drawCloud(context, 808 + shift, 89, 26, palette.cloud)
  }
  context.globalAlpha = 1
  const volcanoOffset = wrap(sceneDistance * .045, 1100)
  const time = motion ? round.elapsed : 0
  for (let copy = -1; copy < 2; copy++) drawVolcano(context, 480 + copy * 1100 - volcanoOffset, time, palette)

  const ridgeOffset = wrap(sceneDistance * .09, 860)
  context.fillStyle = palette.nearMountain
  for (let copy = -1; copy < 2; copy++) {
    const x = copy * 860 - ridgeOffset
    context.beginPath()
    context.moveTo(x - 20, groundY)
    context.lineTo(x + 92, 208)
    context.lineTo(x + 171, 238)
    context.lineTo(x + 259, 189)
    context.lineTo(x + 365, 243)
    context.lineTo(x + 516, 214)
    context.lineTo(x + 669, 253)
    context.lineTo(x + 797, 221)
    context.lineTo(x + 880, groundY)
    context.closePath()
    context.fill()
  }
  const hillOffset = wrap(sceneDistance * .2, 350)
  context.fillStyle = palette.foothill
  for (let hill = -1; hill < 4; hill++) {
    const x = hill * 350 - hillOffset
    context.beginPath()
    context.moveTo(x, groundY)
    context.quadraticCurveTo(x + 85, 249, x + 172, 269)
    context.quadraticCurveTo(x + 257, 243, x + 350, groundY)
    context.closePath()
    context.fill()
  }
  if (!motion) return
  context.fillStyle = palette.ash
  for (let speck = 0; speck < 8; speck++) {
    const x = wrap(speck * 117 - round.distance * .15, worldWidth)
    const y = 37 + wrap(speck * 43 + round.elapsed * 7, 188)
    context.globalAlpha = .12 + (speck % 3) * .07
    context.fillRect(x, y, speck % 2 + 1, speck % 2 + 1)
  }
  context.globalAlpha = 1
}

function drawGround(context: CanvasRenderingContext2D, round: RunnerRound, palette: RunnerPalette) {
  context.fillStyle = palette.ground
  context.fillRect(0, groundY, worldWidth, worldHeight - groundY)
  context.fillStyle = palette.groundShade
  context.fillRect(0, groundY + 18, worldWidth, worldHeight - groundY - 18)
  const offset = wrap(round.distance, 96)
  for (let column = -1; column < 10; column++) {
    const x = column * 96 - offset
    context.fillStyle = palette.ground
    context.beginPath()
    context.moveTo(x, groundY + 22)
    context.lineTo(x + 42, groundY + 18)
    context.lineTo(x + 47, worldHeight)
    context.lineTo(x + 3, worldHeight)
    context.closePath()
    context.fill()
    context.strokeStyle = palette.groundHighlight
    context.globalAlpha = .25
    context.lineWidth = 1.5
    context.beginPath()
    context.moveTo(x + 53, groundY + 30)
    context.lineTo(x + 60, groundY + 46)
    context.lineTo(x + 52, groundY + 66)
    context.stroke()
    context.globalAlpha = 1
    context.fillStyle = palette.groundHighlight
    context.fillRect(x + 12, groundY + 8, 13, 2)
    context.fillRect(x + 68, groundY + 12, 7, 2)
    context.fillStyle = palette.grass
    context.fillRect(x + 32, groundY - 2, 20, 3)
  }
  context.fillStyle = palette.groundHighlight
  context.fillRect(0, groundY, worldWidth, 3)
}

function drawGap(context: CanvasRenderingContext2D, obstacle: Obstacle, palette: RunnerPalette, time: number) {
  const { x, width } = obstacle
  context.fillStyle = palette.groundShade
  context.fillRect(x, groundY, width, worldHeight - groundY)
  const glow = context.createLinearGradient(0, groundY + 10, 0, worldHeight)
  glow.addColorStop(0, '#171b2900')
  glow.addColorStop(1, palette.lavaGlow)
  context.fillStyle = glow
  context.fillRect(x, groundY, width, worldHeight - groundY)
  context.fillStyle = palette.lava
  context.beginPath()
  context.moveTo(x, worldHeight)
  for (let point = 0; point <= 6; point++) {
    context.lineTo(x + width * point / 6, worldHeight - 13 + Math.sin(point + time * 2) * 2)
  }
  context.lineTo(x + width, worldHeight)
  context.closePath()
  context.fill()
  context.fillStyle = palette.rockShadow
  context.beginPath()
  context.moveTo(x - 3, groundY)
  context.lineTo(x + 6, groundY + 8)
  context.lineTo(x + 3, groundY + 32)
  context.lineTo(x + 9, worldHeight)
  context.lineTo(x - 4, worldHeight)
  context.closePath()
  context.fill()
  context.beginPath()
  context.moveTo(x + width, groundY)
  context.lineTo(x + width - 6, groundY + 12)
  context.lineTo(x + width - 3, groundY + 34)
  context.lineTo(x + width - 9, worldHeight)
  context.lineTo(x + width + 3, worldHeight)
  context.closePath()
  context.fill()
  context.fillStyle = palette.groundHighlight
  context.fillRect(x - 7, groundY, 7, 4)
  context.fillRect(x + width, groundY, 7, 4)
}

function drawRock(context: CanvasRenderingContext2D, obstacle: Obstacle, palette: RunnerPalette) {
  const { x, width, height } = obstacle
  const top = groundY - height
  context.fillStyle = palette.rockShadow
  context.beginPath()
  context.ellipse(x + width / 2, groundY + 2, width * .56, 4, 0, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = palette.rock
  context.strokeStyle = palette.rockShadow
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(x + 1, groundY)
  context.lineTo(x + 5, top + height * .28)
  context.lineTo(x + width * .42, top + 1)
  context.lineTo(x + width * .79, top + 5)
  context.lineTo(x + width - 3, top + height * .48)
  context.lineTo(x + width, groundY)
  context.closePath()
  context.fill()
  context.stroke()
  context.fillStyle = palette.rockLight
  context.beginPath()
  context.moveTo(x + 5, top + height * .28)
  context.lineTo(x + width * .42, top + 1)
  context.lineTo(x + width * .79, top + 5)
  context.lineTo(x + width * .56, top + height * .4)
  context.closePath()
  context.fill()
  context.strokeStyle = palette.rockCrack
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(x + width * .58, top + height * .38)
  context.lineTo(x + width * .43, top + height * .65)
  context.lineTo(x + width * .58, groundY - 4)
  context.stroke()
}

function drawArch(context: CanvasRenderingContext2D, obstacle: Obstacle, palette: RunnerPalette) {
  const { x, width } = obstacle
  const top = groundY - archHeight
  const bottom = groundY - archClearance
  context.fillStyle = palette.rockShadow
  context.beginPath()
  context.roundRect(x, top, width, bottom - top, [7, 11, 3, 3])
  context.fill()
  context.fillStyle = palette.rock
  context.beginPath()
  context.moveTo(x + 3, top + 8)
  context.lineTo(x + width * .65, top + 3)
  context.lineTo(x + width - 4, top + 22)
  context.lineTo(x + width - 4, bottom - 8)
  context.lineTo(x + 4, bottom - 5)
  context.closePath()
  context.fill()
  context.strokeStyle = palette.rockLight
  context.lineWidth = 3
  context.beginPath()
  context.moveTo(x + 5, bottom - 5)
  context.lineTo(x + width - 5, bottom - 7)
  context.stroke()
  context.strokeStyle = palette.rockCrack
  context.lineWidth = 2
  for (let seam = 1; seam < 4; seam++) {
    const y = top + seam * (bottom - top) / 4
    context.beginPath()
    context.moveTo(x + 4, y)
    context.lineTo(x + width * .45, y + 4)
    context.lineTo(x + width - 4, y - 2)
    context.stroke()
  }
  context.fillStyle = palette.grass
  context.fillRect(x + 7, top + 1, width * .4, 5)
  context.fillRect(x + 12, top - 2, 5, 4)
  context.strokeStyle = '#e5e2b8'
  context.lineWidth = 3
  context.lineCap = 'round'
  for (let chevron = 0; chevron < 2; chevron++) {
    const y = bottom - 28 + chevron * 10
    context.beginPath()
    context.moveTo(x + width / 2 - 8, y)
    context.lineTo(x + width / 2, y + 6)
    context.lineTo(x + width / 2 + 8, y)
    context.stroke()
  }
}

function drawSteam(context: CanvasRenderingContext2D, obstacle: Obstacle, palette: RunnerPalette, time: number) {
  const { x, width, height, steamActive, steamWarning } = obstacle
  context.fillStyle = palette.rockShadow
  context.beginPath()
  context.ellipse(x + width / 2, groundY - 1, width * .61, 6, 0, 0, Math.PI * 2)
  context.fill()
  context.strokeStyle = palette.rockLight
  context.lineWidth = 3
  context.beginPath()
  context.ellipse(x + width / 2, groundY - 4, width * .46, 3.5, 0, 0, Math.PI * 2)
  context.stroke()
  if (!steamActive && !steamWarning) return
  const steamHeight = steamActive ? height : 24
  context.strokeStyle = palette.steamShade
  context.globalAlpha = steamActive ? .6 : .45
  context.lineCap = 'round'
  context.lineWidth = steamActive ? 12 : 5
  for (let stream = 0; stream < 3; stream++) {
    const streamX = x + width * (stream + 1) / 4
    const sway = Math.sin(time * 7 + stream) * (steamActive ? 4 : 2)
    context.beginPath()
    context.moveTo(streamX, groundY - 9)
    context.bezierCurveTo(streamX - 5, groundY - steamHeight * .4, streamX + 5 + sway, groundY - steamHeight * .65, streamX + sway, groundY - steamHeight + 5)
    context.stroke()
  }
  context.globalAlpha = steamActive ? .85 : .65
  context.fillStyle = palette.steam
  for (let puff = 0; puff < (steamActive ? 5 : 2); puff++) {
    const y = groundY - 13 - puff * (steamHeight - 20) / (steamActive ? 4 : 2)
    const center = x + width / 2 + Math.sin(time * 5 + puff * 1.8) * 7
    context.beginPath()
    context.ellipse(center, y, width * .24, steamActive ? 8 : 5, 0, 0, Math.PI * 2)
    context.fill()
  }
  context.globalAlpha = 1
  if (steamWarning && !steamActive) {
    context.fillStyle = '#f4bf74'
    context.beginPath()
    context.arc(x + width / 2, groundY - 43, 9, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#65432c'
    context.font = 'bold 15px sans-serif'
    context.textAlign = 'center'
    context.fillText('!', x + width / 2, groundY - 38)
  }
}

function drawObstacle(context: CanvasRenderingContext2D, obstacle: Obstacle, palette: RunnerPalette, time: number) {
  if (obstacle.kind === 'gap') drawGap(context, obstacle, palette, time)
  else if (obstacle.kind === 'arch') drawArch(context, obstacle, palette)
  else if (obstacle.kind === 'steam') drawSteam(context, obstacle, palette, time)
  else drawRock(context, obstacle, palette)
}

export function drawRunner(canvas: HTMLCanvasElement, round: RunnerRound) {
  const displayWidth = canvas.clientWidth
  if (!displayWidth) return
  const resolution = Math.round(displayWidth * Math.min(3, window.devicePixelRatio || 1))
  const resolutionHeight = Math.round(resolution * worldHeight / worldWidth)
  if (canvas.width !== resolution || canvas.height !== resolutionHeight) {
    canvas.width = resolution
    canvas.height = resolutionHeight
  }
  const context = canvas.getContext('2d')
  if (!context) return
  motionPreference ??= window.matchMedia('(prefers-reduced-motion: reduce)')
  const motion = !motionPreference.matches
  const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'
  const palette = runnerPalettes[theme]
  const time = motion ? round.elapsed : 0
  context.setTransform(resolution / worldWidth, 0, 0, resolutionHeight / worldHeight, 0, 0)
  context.lineJoin = 'round'
  drawSky(context, round, palette, motion)
  drawGround(context, round, palette)
  for (const obstacle of round.obstacles) drawObstacle(context, obstacle, palette, time)
  drawRunnerCharacter(context, round, palette, motion)
}
