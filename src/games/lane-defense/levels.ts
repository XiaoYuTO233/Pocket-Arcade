import type { EnemyKind, UnitKind } from './balance'
import { maps } from './maps'
import type { DefenseMap } from './maps'

export interface Spawn { tick: number; lane: number; kind: EnemyKind; wave: number }
export interface Level {
  id: number
  name: string
  hint: string
  map: DefenseMap
  startingEnergy: number
  available: readonly UnitKind[]
  spawns: readonly Spawn[]
}

type Pack = [seconds: number, lane: number, kind?: EnemyKind]
function chart(...waves: Pack[][]): Spawn[] {
  return waves.flatMap((wave, i) => wave.map(([seconds, lane, kind = 'grub']) =>
    ({ tick: seconds * 20, lane, kind, wave: i + 1 })))
    .sort((a, b) => a.tick - b.tick)
}

export const levels: readonly Level[] = [
  { id: 1, name: '点灯', hint: '萤火哨已选中。点一格放下，敌人从右边来。', map: maps.legacyOneLane,
    startingEnergy: 120, available: ['sentry'], spawns: chart(
      [[2,0],[7.5,0],[11.5,0]], [[16,0],[18,0],[20,0]]) },
  { id: 2, name: '两边来敌', hint: '萤火哨只打一条路。看右侧亮起的预警，两路都要照顾。', map: maps.legacyTwoLanes,
    startingEnergy: 120, available: ['sentry'], spawns: chart(
      [[4,0],[8,1],[15,0],[19,1]], [[26,1],[29,0],[30,1],[35,0]],
      [[45,0],[46,1],[50,0],[53,1],[54,1]]) },
  { id: 3, name: '挡住快虫', hint: '把苔盾摆在萤火哨右侧，挡住飞奔虫。', map: maps.legacyThreeLanes,
    startingEnergy: 185, available: ['sentry','shield'], spawns: chart(
      [[4,0],[7,1],[12,2],[17,1,'dash']], [[27,0,'dash'],[29,2],[33,1,'dash'],[37,2,'dash']],
      [[49,0],[50,1,'dash'],[53,2,'dash'],[56,0,'dash'],[58,1]]) },
  { id: 4, name: '拖住甲虫', hint: '寒露花让附近敌人走得更慢，给同路萤火哨多一点输出时间。', map: maps.legacyThreeLanes,
    startingEnergy: 195, available: ['sentry','shield','frost'], spawns: chart(
      [[4,0],[7,1],[12,2],[17,1,'tank']], [[28,0,'dash'],[33,2,'dash'],[38,0,'tank'],[46,1]],
      [[57,2,'tank'],[59,0,'dash'],[62,1,'dash'],[66,0,'tank'],[69,2],[71,1]]) },
  { id: 5, name: '先攒还是先守', hint: '灯笼草约 30 秒回本。前半场出怪慢，可以投资，但至少留下应急火力。', map: maps.legacyThreeLanes,
    startingEnergy: 166, available: ['sentry','shield','frost','lantern'], spawns: chart(
      [[6,0],[16,1],[25,0],[34,2]], [[45,1,'tank'],[47,2,'dash'],[51,0,'tank'],[55,2]],
      [[65,0,'dash'],[67,1,'tank'],[70,2,'tank'],[74,0,'dash'],[77,1,'dash'],[81,2]]) },
  { id: 6, name: '三路守夜', hint: '看预警补弱路。开局可以先产光，也可以先布满三路火力。', map: maps.legacyThreeLanes,
    startingEnergy: 190, available: ['sentry','shield','frost','lantern'], spawns: chart(
      [[6,0],[11,1],[17,2],[22,0,'dash']], [[32,1,'tank'],[36,2,'dash'],[40,0,'tank'],[46,2]],
      [[57,0,'dash'],[58,2,'tank'],[61,1,'tank'],[66,1,'dash'],[68,0]],
      [[80,1,'tank'],[80,2,'dash'],[83,0,'tank'],[86,2,'tank'],[86,1,'dash'],[91,0,'dash'],[95,2]]) },
]
export const tutorial = levels[0]

export const mossCamp: Level = {
  id: 7,
  name: '苔灯营地',
  hint: '先布阵，再开始守夜。用萤火哨守路，灯笼草可持续产光。',
  map: maps.mossCamp,
  startingEnergy: 160,
  available: ['sentry', 'shield', 'frost', 'lantern'],
  spawns: chart(
    [[6, 0], [10, 1], [19, 2], [26, 0], [30, 1]],
    [[43, 0, 'dash'], [45, 2, 'dash'], [49, 1, 'tank'], [53, 0], [55, 1, 'dash'], [60, 2], [65, 0, 'dash']],
    [[82, 0, 'tank'], [82, 2, 'dash'], [88, 2, 'tank'], [90, 1], [94, 0, 'dash'], [101, 1, 'dash'], [105, 2]],
    [[125, 1, 'tank'], [125, 0, 'dash'], [131, 0, 'tank'], [134, 2, 'dash'], [138, 1], [143, 2, 'tank'],
      [149, 1, 'dash'], [152, 0], [158, 1, 'tank'], [161, 0, 'dash'], [165, 2, 'dash']],
  ),
}

export function findCampaignLevel(id: number) {
  return id === mossCamp.id ? mossCamp : levels.find((level) => level.id === id)
}
