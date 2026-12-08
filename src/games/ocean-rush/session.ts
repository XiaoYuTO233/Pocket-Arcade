import type { SoundEffect } from '../../services/audio'
import type { GameStorage } from '../../services/storage'
import { createOceanChallenge } from './challenge'
import type { OceanChallengeView } from './challenge'
import { oceanPhysics } from './config'
import { createOceanLoop, oceanFrameLimitMs } from './controller'
import { oceanSound, pulseTicks } from './effects'
import type { OceanPulse } from './effects'
import { newOceanRound } from './engine'
import type { OceanInput, OceanRound } from './engine'
import type { OceanHazard } from './generation'
import type { OceanChallengeId, OceanCourseMark } from './modes'
import { clearSavedOceanRound, readOceanCheckpoint, readOceanRecords, reserveOceanRound, saveOceanCheckpoint, settleOceanRound } from './storage'
import type { OceanRecords } from './storage'
import { createOceanWorld } from './world'
import type { OceanEvent } from './world'

type OceanPhase = 'ready' | 'countdown' | 'playing' | 'paused' | 'finished'

export interface OceanView {
  phase: OceanPhase
  countdown: number | undefined
  round: OceanRound
  monster: ReturnType<typeof createOceanWorld>['monster']
  records: OceanRecords
  challenge?: OceanChallengeView
}

export interface OceanScene {
  sample: ReturnType<ReturnType<typeof createOceanLoop>['sample']>
  world: Pick<ReturnType<typeof createOceanWorld>, 'pickups' | 'monster'> & {
    obstacles: readonly OceanHazard[]
    markers?: readonly OceanCourseMark[]
    activeGate?: number
  }
  round: OceanRound
  pulses: readonly OceanPulse[]
}

interface OceanSessionOptions {
  storage: GameStorage
  playSound: (effect: SoundEffect) => void
  requestFrame: (callback: FrameRequestCallback) => number
  cancelFrame: (id: number) => void
  canPlay: () => boolean
  takeInput: () => OceanInput
  clearInput: () => void
  onView: (view: OceanView) => void
  onDraw: (scene: OceanScene) => void
  newSeed: () => number
  challenge?: OceanChallengeId
}

const countdownMs = 3000
const pauseAfterFrameGapMs = 1000
const checkpointTicks = 5 * oceanPhysics.ticksPerSecond
const hudTicks = oceanPhysics.ticksPerSecond / 10

function createEndlessSession(
  storage: GameStorage, newSeed: () => number, feedback: (event: OceanEvent, tick: number) => void,
) {
  const saved = readOceanCheckpoint(storage)
  const initial = saved?.round ?? newOceanRound(newSeed())
  let records = readOceanRecords(storage)
  let world = createOceanWorld(initial.seed, feedback, saved?.world)
  return {
    saved, initial,
    get world() { return world },
    newRound() {
      const round = newOceanRound(newSeed())
      world = createOceanWorld(round.seed, feedback)
      return round
    },
    reserve() { return reserveOceanRound(storage) },
    save(roundSeq: number, round: OceanRound) { saveOceanCheckpoint(storage, { roundSeq, round, world: world.snapshot() }) },
    clear(roundSeq: number) { clearSavedOceanRound(storage, roundSeq) },
    isFinished(round: OceanRound) { return round.health === 0 },
    finish(roundSeq: number, round: OceanRound) { records = settleOceanRound(storage, roundSeq, round) },
    view() { return { records } },
  }
}

export function createOceanSession(options: OceanSessionOptions) {
  const { storage, playSound, requestFrame, cancelFrame, canPlay, takeInput, clearInput, onView, onDraw, newSeed } = options
  const mode = options.challenge ? createOceanChallenge(storage, options.challenge, feedback, playSound)
    : createEndlessSession(storage, newSeed, feedback)
  const initial = mode.initial
  let phase: OceanPhase = mode.saved ? 'paused' : 'ready'
  let roundSeq = mode.saved?.roundSeq
  let frameId: number | undefined
  let disposed = false
  let countdown: number | undefined
  let countdownStart: number | undefined
  let previousFrame: number | undefined
  let lastHudTick = initial.tick
  let lastSaveTick = initial.tick
  let pulses: OceanPulse[] = []
  let importantEvent = false

  function feedback(event: OceanEvent, tick: number) {
    pulses.push({ event, tick })
    playSound(oceanSound(event))
    importantEvent ||= event.kind === 'hit' || event.kind === 'block' || (event.kind === 'pickup' && event.reward !== 'coin')
  }

  const loop = createOceanLoop(initial, (round, input) => mode.world.step(round, input))

  function view(): OceanView {
    return { phase, countdown, round: loop.round, monster: mode.world.monster, ...mode.view(loop.round) }
  }

  function draw() {
    if (disposed) return
    const sample = loop.sample()
    pulses = pulses.filter(({ tick }) => sample.tick - tick < pulseTicks)
    onDraw({ sample, round: loop.round, world: mode.world, pulses })
  }

  function publish() {
    lastHudTick = loop.round.tick
    onView(view())
    draw()
  }

  function checkpoint() {
    if (roundSeq !== undefined) mode.save(roundSeq, loop.round)
    lastSaveTick = loop.round.tick
    importantEvent = false
  }

  function stopClock() {
    if (frameId !== undefined) cancelFrame(frameId)
    frameId = undefined
    countdownStart = undefined
    previousFrame = undefined
    countdown = undefined
    loop.clearClock()
    clearInput()
  }

  function suspend() {
    if (disposed || (phase !== 'playing' && phase !== 'countdown')) return
    stopClock()
    phase = 'paused'
    checkpoint()
    publish()
  }

  function frame(timestamp: number) {
    frameId = undefined
    if (disposed || (phase !== 'playing' && phase !== 'countdown')) return
    const frameGap = previousFrame === undefined ? 0 : timestamp - previousFrame
    if (!canPlay() || frameGap >= pauseAfterFrameGapMs) {
      suspend()
      return
    }
    previousFrame = timestamp
    if (phase === 'countdown') {
      countdownStart ??= timestamp
      // Skip interrupted time just as the fixed-step loop does during play.
      if (frameGap > oceanFrameLimitMs + 0.000001) countdownStart += frameGap
      const remaining = Math.ceil((countdownMs - (timestamp - countdownStart)) / 1000)
      if (remaining <= 0) {
        countdown = undefined
        phase = 'playing'
        clearInput()
        loop.clearClock()
        publish()
      } else if (countdown !== remaining) {
        countdown = remaining
        playSound('click')
        publish()
      }
    } else {
      loop.frame(timestamp, takeInput)
      if (mode.isFinished(loop.round)) {
        stopClock()
        if (roundSeq !== undefined) mode.finish(roundSeq, loop.round)
        phase = 'finished'
        publish()
        return
      }
      const changed = importantEvent
      if (changed || loop.round.tick - lastSaveTick >= checkpointTicks) checkpoint()
      if (changed || loop.round.tick - lastHudTick >= hudTicks) publish()
      else draw()
    }
    frameId = requestFrame(frame)
  }

  function startOrResume() {
    if (disposed || !canPlay() || (phase !== 'ready' && phase !== 'paused')) return
    stopClock()
    roundSeq ??= mode.reserve()
    phase = 'countdown'
    countdown = 3
    checkpoint()
    playSound('click')
    publish()
    frameId = requestFrame(frame)
  }

  return {
    get view() { return view() },
    draw,
    startOrResume,
    suspend,
    togglePause() {
      if (phase === 'playing' || phase === 'countdown') suspend()
      else if (phase === 'paused') startOrResume()
    },
    restart() {
      if (disposed) return
      stopClock()
      if (roundSeq !== undefined) mode.clear(roundSeq)
      roundSeq = undefined
      loop.reset(mode.newRound())
      pulses = []
      importantEvent = false
      lastSaveTick = 0
      phase = 'ready'
      publish()
    },
    dispose(save = true) {
      if (disposed) return
      disposed = true
      stopClock()
      if (save && (phase === 'playing' || phase === 'countdown' || phase === 'paused')) checkpoint()
    },
  }
}
