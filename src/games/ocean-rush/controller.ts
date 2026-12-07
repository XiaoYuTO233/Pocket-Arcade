import { fixedStep, oceanPhysics as physics, oceanSteering } from './config'
import { stepOcean } from './engine'
import type { OceanInput, OceanObstacle, OceanRound } from './engine'

const maxFrameDelta = physics.maxStepsPerFrame * fixedStep
const timeEpsilon = 1e-9

export function createOceanLoop(
  initial: OceanRound,
  obstacles: readonly OceanObstacle[] | ((round: OceanRound) => readonly OceanObstacle[]),
) {
  let round = initial
  let previous = initial
  let lastTimestamp: number | undefined
  let remainder = 0

  function clearClock() {
    lastTimestamp = undefined
    remainder = 0
    previous = round
  }

  return {
    get round() { return round },
    reset(next: OceanRound) {
      round = next
      clearClock()
    },
    clearClock,
    frame(timestampMs: number, inputAtStep: (tick: number) => Readonly<OceanInput>) {
      const delta = lastTimestamp === undefined ? 0 : (timestampMs - lastTimestamp) / 1000
      if (delta > maxFrameDelta + timeEpsilon) {
        clearClock()
        return false
      }
      lastTimestamp = timestampMs
      remainder += delta
      for (let steps = 0; steps < physics.maxStepsPerFrame && round.health > 0
        && remainder + timeEpsilon >= fixedStep; steps++) {
        previous = round
        const scene = typeof obstacles === 'function' ? obstacles(round) : obstacles
        round = stepOcean(round, inputAtStep(round.tick), scene)
        remainder = Math.max(0, remainder - fixedStep)
      }
      if (round.health === 0) clearClock()
      return true
    },
    sample() {
      const fraction = remainder / fixedStep
      const mix = (from: number, to: number) => from + (to - from) * fraction
      return {
        tick: mix(previous.tick, round.tick),
        distance: mix(previous.distance, round.distance),
        x: mix(previous.x, round.x),
        lean: mix(previous.lateralSpeed, round.lateralSpeed) / physics.lateralSpeed,
        height: mix(previous.height, round.height),
      }
    },
  }
}

const leftKeys = ['ArrowLeft', 'KeyA']
const rightKeys = ['ArrowRight', 'KeyD']
const jumpKeys = ['Space', 'KeyW']
const boostKeys = ['ShiftLeft', 'ShiftRight']
const steeringKeys = [...leftKeys, ...rightKeys]
const gameKeys = [...steeringKeys, ...jumpKeys, ...boostKeys]

type OceanAction = 'jump' | 'boost'

export function oceanTouchAxis(offset: number, width: number) {
  const { deadZone, minFullAxis, fullAxisWidthRatio } = oceanSteering
  const fullAxis = Math.max(minFullAxis, width * fullAxisWidthRatio)
  const magnitude = Math.max(0, Math.abs(offset) - deadZone)
  return magnitude === 0 ? 0 : Math.sign(offset) * Math.min(1, magnitude / (fullAxis - deadZone))
}

export function bindOceanInput(
  steeringSurface: HTMLElement,
  jumpButton: HTMLButtonElement,
  boostButton: HTMLButtonElement,
  isPlaying: () => boolean,
  togglePause: () => void,
  signal: AbortSignal,
) {
  const options = { signal }
  const heldKeys = new Set<string>()
  const pending = new Map<number | OceanAction, OceanAction>()
  let steering: { id: number; startX: number; offset: number } | undefined

  function clear() {
    heldKeys.clear()
    pending.clear()
    const id = steering?.id
    steering = undefined
    if (id !== undefined && steeringSurface.hasPointerCapture(id)) steeringSurface.releasePointerCapture(id)
  }

  window.addEventListener('keydown', (event) => {
    const target = event.target
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (!event.repeat) {
        event.preventDefault()
        togglePause()
      }
      return
    }
    if (!isPlaying() || !gameKeys.includes(event.code)) return
    if (event.code === 'Space' && target instanceof Element && target.closest('button')) return
    event.preventDefault()
    if (event.repeat || heldKeys.has(event.code)) return
    heldKeys.add(event.code)
    if (jumpKeys.includes(event.code)) pending.set('jump', 'jump')
    if (boostKeys.includes(event.code)) pending.set('boost', 'boost')
  }, options)

  window.addEventListener('keyup', (event) => heldKeys.delete(event.code), options)
  steeringSurface.addEventListener('pointerdown', (event) => {
    if (!isPlaying() || steering || event.button !== 0) return
    steering = { id: event.pointerId, startX: event.clientX, offset: 0 }
    steeringSurface.setPointerCapture(event.pointerId)
  }, options)
  steeringSurface.addEventListener('pointermove', (event) => {
    if (steering && steering.id === event.pointerId) steering.offset = event.clientX - steering.startX
  }, options)
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    steeringSurface.addEventListener(name, (event) => {
      if (steering?.id === event.pointerId) steering = undefined
    }, options)
  }

  function bindButton(button: HTMLButtonElement, action: OceanAction) {
    const pointers = new Set<number>()
    button.addEventListener('pointerdown', (event) => {
      if (!isPlaying() || event.button !== 0) return
      event.preventDefault()
      pointers.add(event.pointerId)
      pending.set(event.pointerId, action)
      button.setPointerCapture(event.pointerId)
    }, options)
    button.addEventListener('pointerup', (event) => pointers.delete(event.pointerId), options)
    for (const name of ['pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(name, (event) => {
        if (pointers.delete(event.pointerId)) pending.delete(event.pointerId)
      }, options)
    }
    button.addEventListener('click', (event) => {
      if (event.detail === 0 && isPlaying()) pending.set(action, action)
    }, options)
    return () => {
      for (const id of pointers) {
        if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
      }
      pointers.clear()
    }
  }

  const clearJump = bindButton(jumpButton, 'jump')
  const clearBoost = bindButton(boostButton, 'boost')

  return {
    clear() {
      clear()
      clearJump()
      clearBoost()
    },
    take(): OceanInput {
      const left = leftKeys.some((key) => heldKeys.has(key))
      const right = rightKeys.some((key) => heldKeys.has(key))
      const steer = left || right ? Number(right) - Number(left)
        : steering ? oceanTouchAxis(steering.offset, steeringSurface.clientWidth) : 0
      const actions = [...pending.values()]
      pending.clear()
      return { steer, jump: actions.includes('jump'), boost: actions.includes('boost') }
    },
  }
}
