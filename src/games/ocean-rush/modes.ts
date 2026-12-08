import { oceanGeneration, oceanHitboxes, oceanPhysics } from './config'
import type { OceanRound } from './engine'
import { obstacleWarningAt } from './generation'
import type { OceanHazard } from './generation'
import type { OceanPickup } from './rewards'

export interface OceanCourseMark {
  kind: 'gate' | 'finish'
  distance: number
  x: number
  width: number
}

interface ChallengeCourse {
  seed: number
  length: number
  obstacles: readonly OceanHazard[]
  pickups: readonly OceanPickup[]
  gates: readonly OceanCourseMark[]
}

type FixedHazard = readonly [distance: number, x: number, kind: 'buoy' | 'reef' | 'rocks' | 'driftwood']
type FixedPickup = readonly [distance: number, x: number, kind: OceanPickup['kind']]

function buildCourse(seed: number, length: number, hazards: readonly FixedHazard[], rewards: readonly FixedPickup[],
  gates: readonly OceanCourseMark[] = []): ChallengeCourse {
  const obstacles = hazards.map(([distance, x, kind], index): OceanHazard => {
    const box = oceanHitboxes[kind]
    const base = { id: index + 1, kind, distance, x, width: box.width, length: box.length }
    const obstacle = kind === 'driftwood' ? { ...base, kind, phase: 0 } : { ...base, kind }
    const warning = kind === 'buoy' ? oceanGeneration.ordinaryWarning : oceanGeneration.complexWarning
    return { ...obstacle, warningAt: obstacleWarningAt(obstacle, warning) }
  })
  const pickups = rewards.map(([distance, x, kind], index) => ({ id: index + 1, distance, x, kind }))
  return { seed, length, obstacles, pickups, gates }
}

function coins(start: number, x: number, count = 3): FixedPickup[] {
  return Array.from({ length: count }, (_, index) => [start + index * 3, x, 'coin'])
}

const zigzagGates: OceanCourseMark[] = [-4, 4, -5, 5, -6, 6, -6, 6, -7, 7, -7, 7, -8, 8, -8, 8]
  .map((x, index) => ({ kind: 'gate', x, distance: 40 + index * 34, width: index < 4 ? 7 : index < 10 ? 6 : 5 }))

export const oceanChallengeCourses = {
  harbor: buildCourse(2719, 440, [
    [82, 0, 'buoy'], [130, -5, 'reef'], [164, 4, 'driftwood'], [201, 0, 'rocks'],
    [250, 7, 'reef'], [286, -7, 'rocks'], [325, 0, 'driftwood'], [374, 5, 'buoy'], [402, -5, 'reef'],
  ], [
    ...coins(45, 0), ...coins(108, 5), [158, -5, 'boost'], ...coins(223, -5),
    [274, 3, 'shield'], ...coins(301, 4), [351, -4, 'boost'], ...coins(402, 5),
  ]),
  breakwater: buildCourse(5167, 680, [
    [84, 0, 'reef'], [122, -7, 'rocks'], [144, 7, 'buoy'], [179, 4, 'driftwood'],
    [216, -3, 'reef'], [244, 5, 'reef'], [280, 0, 'buoy'], [318, -8, 'driftwood'],
    [355, 6, 'rocks'], [391, 0, 'reef'], [422, -6, 'rocks'], [453, 7, 'reef'],
    [489, 0, 'driftwood'], [527, -4, 'reef'], [565, 4, 'driftwood'],
    [603, 0, 'rocks'], [634, 8, 'reef'],
  ], [
    ...coins(44, 0), [105, 6, 'boost'], ...coins(156, -5), [212, 5, 'shield'],
    ...coins(258, -5), [331, 2, 'boost'], ...coins(371, -5), [448, -2, 'shield'],
    ...coins(477, 6), [544, 3, 'boost'], ...coins(584, -6), ...coins(646, 0),
  ]),
  zigzag: buildCourse(8381, 576, [], [], zigzagGates),
} as const

export type OceanChallengeId = keyof typeof oceanChallengeCourses
export type OceanModeId = 'endless' | OceanChallengeId

export const oceanModeLabels: Record<OceanModeId, { title: string; description: string }> = {
  endless: { title: '无尽模式', description: '躲避礁石与海怪，挑战更远距离' },
  harbor: { title: '计时赛 · 港湾', description: '440 米，绕开障碍并冲过终点' },
  breakwater: { title: '计时赛 · 防波堤', description: '680 米，障碍更密集' },
  zigzag: { title: '之字形', description: '按顺序穿过 16 道检查门' },
}

export interface OceanGateProgress {
  next: number
  passed: number
  streak: number
  longest: number
  lastTick: number
}

export const initialOceanGates: OceanGateProgress = { next: 0, passed: 0, streak: 0, longest: 0, lastTick: 0 }

export function advanceOceanGates(
  gates: readonly OceanCourseMark[], progress: OceanGateProgress, from: OceanRound, to: OceanRound,
) {
  const gate = gates[progress.next]
  if (!gate || to.distance < gate.distance || to.distance <= from.distance) return progress
  // Fixed steps advance less than a metre, so only one marker can be crossed.
  const fraction = (gate.distance - from.distance) / (to.distance - from.distance)
  const x = from.x + (to.x - from.x) * fraction
  const passed = Math.abs(x - gate.x) + oceanPhysics.playerWidth / 2 <= gate.width / 2
  const streak = passed ? progress.streak + 1 : 0
  return {
    next: progress.next + 1, passed: progress.passed + Number(passed), streak,
    longest: Math.max(progress.longest, streak), lastTick: to.tick,
  }
}

export interface OceanChallengeResult {
  ticks: number
  coins: number
  passed: number
  longest: number
  completed: boolean
}

export function betterOceanChallenge(id: OceanChallengeId, result: OceanChallengeResult, best: OceanChallengeResult | null) {
  if (id === 'zigzag') {
    return !best || result.longest > best.longest || (result.longest === best.longest
      && (result.passed > best.passed || (result.passed === best.passed && result.completed && !best.completed)))
  }
  return result.completed && (!best || result.ticks < best.ticks
    || (result.ticks === best.ticks && result.coins > best.coins))
}
