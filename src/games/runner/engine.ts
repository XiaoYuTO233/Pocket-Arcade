export const worldWidth = 800
export const worldHeight = 360
export const groundY = 284
export const playerX = 116
export const playerWidth = 34
export const standingHeight = 52
export const duckWidth = 48
export const duckHeight = 26
export const archClearance = 34
export const archHeight = 180

export const gravity = 1900
export const jumpVelocity = 690
export const jumpDuration = 2 * jumpVelocity / gravity
export const startSpeed = 240
export const maxSpeed = 430
export const acceleration = 2.8
export const fixedStep = 1 / 120
export const maxFrameDelta = .25
export const reactionTime = .45
export const landingRecovery = .12
export const minimumRunway = maxSpeed * (jumpDuration + reactionTime + landingRecovery)
export const steamWarningDistance = 700
export const steamActiveDistance = 330

// Keep saved scores in their original units; ten score units represent one metre.
export function runnerMetersFromScore(score: number) {
  return Math.floor(score / 10)
}

export type RunnerPhase = 'ready' | 'playing' | 'paused' | 'lost'
export type ObstacleKind = 'rock' | 'gap' | 'arch' | 'steam'

export interface Obstacle {
  id: number
  kind: ObstacleKind
  x: number
  width: number
  height: number
  steamWarning: boolean
  steamActive: boolean
}

export interface RunnerPlayer {
  height: number
  velocity: number
  ducking: boolean
  duckHeld: boolean
}

export interface RunnerRound {
  phase: RunnerPhase
  elapsed: number
  distance: number
  score: number
  speed: number
  player: RunnerPlayer
  obstacles: Obstacle[]
  lostReason: string | null
  seed: number
  ticks: number
  accumulator: number
  nextObstacleDistance: number
  nextObstacleId: number
}

export function minimumObstacleSpacing(previousWidth: number) {
  return previousWidth + minimumRunway
}

export function newRunnerRound(seed = Math.floor(Math.random() * 2 ** 32)): RunnerRound {
  return {
    phase: 'ready',
    elapsed: 0,
    distance: 0,
    score: 0,
    speed: startSpeed,
    player: { height: 0, velocity: 0, ducking: false, duckHeld: false },
    obstacles: [],
    lostReason: null,
    seed: Number.isFinite(seed) ? Math.trunc(seed) >>> 0 : 1,
    ticks: 0,
    accumulator: 0,
    nextObstacleDistance: 0,
    nextObstacleId: 1,
  }
}

export function startRunner(round: RunnerRound): RunnerRound {
  return round.phase === 'ready' ? { ...round, phase: 'playing' } : round
}

export function pauseRunner(round: RunnerRound): RunnerRound {
  if (round.phase !== 'playing') return round
  return {
    ...round,
    phase: 'paused',
    accumulator: 0,
    player: { ...round.player, duckHeld: false },
  }
}

export function resumeRunner(round: RunnerRound): RunnerRound {
  return round.phase === 'paused' ? { ...round, phase: 'playing', accumulator: 0 } : round
}

export function jumpRunner(round: RunnerRound): RunnerRound {
  if (round.phase !== 'playing' || round.player.height !== 0 || round.player.velocity !== 0) return round
  return {
    ...round,
    player: { ...round.player, velocity: jumpVelocity, ducking: false },
  }
}

export function setRunnerDuck(round: RunnerRound, held: boolean): RunnerRound {
  if (round.phase !== 'playing') return round
  const ducking = crouchedPose(round, held)
  if (round.player.duckHeld === held && round.player.ducking === ducking) return round
  return { ...round, player: { ...round.player, duckHeld: held, ducking } }
}

function crouchedPose(round: RunnerRound, held: boolean) {
  if (round.player.height !== 0 || round.player.velocity !== 0) return false
  if (held) return true
  if (!round.player.ducking) return false

  // Releasing an input must not force the runner's head into a low ceiling.
  const standingLeft = playerX + 5
  const standingRight = playerX + playerWidth - 5
  return round.obstacles.some((obstacle) => obstacle.kind === 'arch' &&
    standingRight > obstacle.x + 5 && standingLeft < obstacle.x + obstacle.width - 5)
}

function randomValue(round: RunnerRound) {
  round.seed = (Math.imul(round.seed, 1664525) + 1013904223) >>> 0
  return round.seed / 2 ** 32
}

function spawnObstacle(round: RunnerRound) {
  const kinds: ObstacleKind[] = ['rock']
  if (round.distance >= 1000) kinds.push('gap')
  if (round.distance >= 2500) kinds.push('arch')
  if (round.distance >= 4000) kinds.push('steam')
  const kind = kinds[Math.floor(randomValue(round) * kinds.length)]
  const widths = { rock: [38, 56], gap: [80, 108], arch: [64, 86], steam: [38, 50] }
  const [smallest, largest] = widths[kind]
  const width = smallest + Math.floor(randomValue(round) * (largest - smallest + 1))
  const height = { rock: 48, gap: 0, arch: archHeight, steam: 72 }[kind]
  round.obstacles.push({
    id: round.nextObstacleId++,
    kind,
    x: worldWidth + 60,
    width,
    height,
    steamWarning: false,
    steamActive: false,
  })
  round.nextObstacleDistance = round.distance + minimumObstacleSpacing(width) + randomValue(round) * 150
}

function collisionReason(round: RunnerRound, obstacle: Obstacle) {
  const { player } = round
  const width = player.ducking ? duckWidth : playerWidth
  if (obstacle.kind === 'gap') {
    const foot = playerX + width / 2
    if (foot > obstacle.x + 6 && foot < obstacle.x + obstacle.width - 6 && player.height < 10) {
      return '落入了裂缝，试着跳过缺口。'
    }
    return null
  }
  if (obstacle.kind === 'steam' && !obstacle.steamActive) return null

  // Inset both shapes so edge pixels do not count as an impact.
  const playerLeft = playerX + 5
  const playerRight = playerX + width - 5
  const playerTop = groundY - player.height - (player.ducking ? duckHeight - 3 : standingHeight - 4)
  const playerBottom = groundY - player.height - 4
  const obstacleTop = groundY - obstacle.height
  const obstacleBottom = obstacle.kind === 'arch' ? groundY - archClearance : groundY
  const overlap = playerRight > obstacle.x + 5 && playerLeft < obstacle.x + obstacle.width - 5 &&
    playerBottom > obstacleTop && playerTop < obstacleBottom
  if (!overlap) return null
  if (obstacle.kind === 'arch') return '碰到了石拱，按住下蹲通过。'
  if (obstacle.kind === 'steam') return '被蒸汽击中，看到白气后准备起跳。'
  return '撞到了岩块，试着提前起跳。'
}

function simulateStep(round: RunnerRound) {
  round.ticks++
  round.elapsed = round.ticks * fixedStep
  round.speed = Math.min(maxSpeed, startSpeed + acceleration * round.elapsed)
  const movement = round.speed * fixedStep
  round.distance += movement
  round.score = Math.floor(round.distance / 10)

  if (round.player.height > 0 || round.player.velocity > 0) {
    round.player.height += round.player.velocity * fixedStep - .5 * gravity * fixedStep * fixedStep
    round.player.velocity -= gravity * fixedStep
    if (round.player.height <= 0) {
      round.player.height = 0
      round.player.velocity = 0
    }
  }
  round.player.ducking = crouchedPose(round, round.player.duckHeld)

  for (const obstacle of round.obstacles) {
    obstacle.x -= movement
    if (obstacle.kind === 'steam') {
      const ahead = obstacle.x - playerX
      obstacle.steamActive = ahead <= steamActiveDistance
      obstacle.steamWarning = !obstacle.steamActive && ahead <= steamWarningDistance
    }
    const reason = collisionReason(round, obstacle)
    if (reason) {
      round.phase = 'lost'
      round.lostReason = reason
      round.player.duckHeld = false
      return
    }
  }
  round.obstacles = round.obstacles.filter((obstacle) => obstacle.x + obstacle.width >= -40)
  if (round.distance >= round.nextObstacleDistance) spawnObstacle(round)
}

export function advanceRunner(round: RunnerRound, deltaSeconds: number): RunnerRound {
  if (round.phase !== 'playing' || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return round
  const accumulated = round.accumulator + Math.min(deltaSeconds, maxFrameDelta)
  const steps = Math.floor((accumulated + 1e-10) / fixedStep)
  if (steps === 0) return { ...round, accumulator: accumulated }
  const next: RunnerRound = {
    ...round,
    player: { ...round.player },
    obstacles: round.obstacles.map((obstacle) => ({ ...obstacle })),
    accumulator: Math.max(0, accumulated - steps * fixedStep),
  }
  for (let step = 0; step < steps && next.phase === 'playing'; step++) simulateStep(next)
  if (next.phase === 'lost') next.accumulator = 0
  return next
}
