import type { EnemyKind, UnitKind } from './balance'
import { chart, levels, mossCamp } from './levels'
import type { Level } from './levels'
import { maps } from './maps'

interface Chapter {
  readonly title: string
  readonly levels: readonly Level[]
}

const early: readonly UnitKind[] = ['sentry', 'shield']
const chilled: readonly UnitKind[] = [...early, 'frost']
const full = mossCamp.available

const legacyChapters: readonly Chapter[] = [
  {
    title: '苔灯营地',
    levels: [
      {
        id: 8, name: '林间初灯', hint: '萤火哨覆盖同路前方三格，先守住亮起预警的路线。',
        map: maps.mossCamp, startingEnergy: 170, available: early,
        spawns: chart(
          [[8, 0], [14, 1], [23, 2], [28, 0], [34, 1]],
          [[53, 2], [57, 0], [64, 1], [70, 2], [73, 1]],
          [[93, 0], [97, 1], [103, 2], [108, 0], [112, 2]],
        ),
      },
      {
        id: 9, name: '叶下疾行', hint: '飞奔虫接近很快，留出苔盾的部署位置。',
        map: maps.mossCamp, startingEnergy: 175, available: early,
        spawns: chart(
          [[8, 0], [14, 2], [19, 1], [32, 0, 'dash']],
          [[55, 0, 'dash'], [58, 2, 'dash'], [64, 1], [69, 0], [74, 2, 'dash']],
          [[95, 1, 'dash'], [96, 2], [102, 0, 'dash'], [106, 1, 'dash'], [113, 2, 'dash'], [121, 0]],
        ),
      },
      {
        id: 10, name: '霜露刻痕', hint: '寒露花已开放。让慢下来的重甲敌人多吃几发光弹。',
        map: maps.mossCamp, startingEnergy: 195, available: chilled,
        spawns: chart(
          [[8, 0], [13, 1], [20, 2], [29, 1, 'tank']],
          [[54, 0, 'dash'], [58, 2, 'tank'], [62, 1], [70, 0, 'tank'], [75, 2, 'dash']],
          [[98, 1, 'tank'], [99, 2, 'dash'], [104, 0, 'dash'], [111, 2, 'tank'], [117, 0, 'tank'], [125, 1]],
        ),
      },
      mossCamp,
    ],
  },
  {
    title: '雾溪木桥',
    levels: [
      {
        id: 11, name: '踏上木桥', hint: '积水格无法部署。敌人会经过积水，优先守住有预警的路线。',
        map: maps.mistBridge, startingEnergy: 220, available: full,
        spawns: chart(
          [[8, 0], [14, 3], [21, 1], [28, 2], [37, 0]],
          [[58, 1, 'tank'], [62, 3, 'dash'], [69, 2], [75, 0, 'dash'], [79, 2, 'tank']],
          [[100, 2, 'dash'], [105, 0, 'tank'], [108, 3], [111, 1, 'tank'], [119, 3, 'dash'], [127, 2]],
        ),
      },
      {
        id: 12, name: '涨水两岸', hint: '中间两路缺少前排格。把萤火哨放在靠营地一侧，或守在积水前方。',
        map: maps.mistBridge, startingEnergy: 220, available: full,
        spawns: chart(
          [[8, 1], [14, 2], [21, 0], [25, 3], [32, 1, 'dash']],
          [[57, 1, 'tank'], [59, 2, 'tank'], [65, 2, 'dash'], [68, 0], [73, 3, 'dash']],
          [[96, 3, 'tank'], [98, 1, 'dash'], [105, 2, 'tank'], [111, 0, 'dash'], [114, 1, 'tank'], [123, 3]],
        ),
      },
      {
        id: 13, name: '雾中追兵', hint: '快虫会追上前方的重甲虫。预留光能在受压路线补防。',
        map: maps.mistBridge, startingEnergy: 235, available: full,
        spawns: chart(
          [[8, 0], [12, 1], [17, 2], [22, 3], [33, 0, 'tank'], [37, 0, 'dash']],
          [[60, 3, 'tank'], [64, 3, 'dash'], [68, 1, 'tank'], [73, 1, 'dash'], [82, 2]],
          [[107, 2, 'tank'], [111, 2, 'dash'], [114, 0, 'dash'], [118, 1, 'tank'], [120, 3, 'dash'], [130, 0, 'tank']],
        ),
      },
      {
        id: 14, name: '双桥守望', hint: '四路都会受到重甲压力，留足光能应对最终夹击。',
        map: maps.mistBridge, startingEnergy: 240, available: full,
        spawns: chart(
          [[7, 1], [11, 0], [17, 3], [21, 2], [29, 2, 'dash']],
          [[51, 1, 'tank'], [54, 2, 'tank'], [57, 0, 'dash'], [63, 3, 'dash'], [69, 1, 'dash']],
          [[94, 0, 'tank'], [97, 3, 'tank'], [102, 2, 'dash'], [105, 1], [112, 0, 'dash']],
          [[134, 1, 'tank'], [134, 3, 'dash'], [139, 2, 'tank'], [143, 0, 'dash'], [146, 3, 'tank'], [153, 1, 'dash'], [161, 2]],
        ),
      },
    ],
  },
  {
    title: '风啸树冠',
    levels: [
      {
        id: 15, name: '第一阵风', hint: '顺风路的敌人移速提高 20%。每波开始前会提示下一路。',
        map: maps.windCrown, startingEnergy: 260, available: full, windLanes: [1, 3, 0],
        spawns: chart(
          [[8, 1], [13, 0], [18, 2], [24, 4], [29, 3], [36, 1, 'dash']],
          [[60, 3, 'dash'], [65, 2, 'tank'], [71, 0], [76, 4, 'dash'], [83, 3]],
          [[107, 0, 'dash'], [111, 1, 'tank'], [118, 4, 'tank'], [122, 2, 'dash'], [127, 3, 'dash'], [138, 0, 'tank']],
        ),
      },
      {
        id: 16, name: '枝梢逆袭', hint: '两侧都有快虫。阵风换路前，先确认新顺风路的火力。',
        map: maps.windCrown, startingEnergy: 265, available: full, windLanes: [4, 0, 2],
        spawns: chart(
          [[8, 4], [12, 3], [19, 2], [24, 1], [29, 0], [35, 4, 'dash']],
          [[58, 0, 'dash'], [60, 4, 'dash'], [66, 3, 'tank'], [73, 2], [78, 1, 'tank'], [82, 0, 'dash']],
          [[106, 2, 'tank'], [108, 2, 'dash'], [115, 4, 'tank'], [119, 0, 'dash'], [127, 3, 'dash'], [131, 1, 'tank']],
        ),
      },
      {
        id: 17, name: '五路风暴', hint: '积攒光能应对多路线同波重甲。寒露花能抵消部分顺风提速。',
        map: maps.windCrown, startingEnergy: 275, available: full, windLanes: [2, 1, 4, 3],
        spawns: chart(
          [[7, 2], [12, 0], [17, 4], [22, 1], [27, 3], [34, 2, 'dash']],
          [[59, 1, 'tank'], [61, 4, 'dash'], [65, 0, 'tank'], [72, 2, 'dash'], [76, 3, 'tank']],
          [[99, 4, 'dash'], [103, 2, 'tank'], [108, 4, 'tank'], [114, 1, 'dash'], [123, 0]],
          [[144, 3, 'tank'], [145, 2, 'dash'], [150, 0, 'tank'], [154, 1, 'tank'], [160, 4, 'dash'], [166, 3, 'dash']],
        ),
      },
      {
        id: 18, name: '枯枝巨蠹', hint: '首领两次蓄力换路。看到预警后，把火力补到它将前往的那一路。',
        map: maps.windCrown, startingEnergy: 285, available: full, windLanes: [0, 4, 1, 2], bossShifts: [3, 2],
        spawns: chart(
          [[7, 0], [11, 4], [17, 1], [23, 3], [29, 2], [35, 0, 'dash']],
          [[57, 4, 'dash'], [62, 0, 'tank'], [67, 2, 'tank'], [73, 3, 'dash'], [78, 1, 'tank']],
          [[102, 1, 'dash'], [106, 4, 'tank'], [113, 0, 'dash'], [117, 2, 'dash'], [126, 3, 'tank']],
          [[147, 1, 'boss'], [148, 2, 'dash'], [153, 4, 'dash'], [158, 0, 'tank'], [165, 3, 'dash']],
        ),
      },
    ],
  },
]

export type CampaignRulesVersion = 1 | 2
export const currentCampaignRules: CampaignRulesVersion = 2

type Replacement = readonly [seconds: number, lane: number, kind: EnemyKind]
const waveReplacements: Partial<Record<number, readonly Replacement[]>> = {
  12: [[57, 1, 'acid'], [114, 1, 'acid']],
  13: [[37, 0, 'hopper'], [111, 2, 'hopper']],
  14: [[29, 2, 'hopper'], [54, 2, 'brood'], [97, 3, 'acid'], [146, 3, 'brood']],
  15: [[71, 0, 'acid'], [127, 3, 'hopper']],
  16: [[66, 3, 'brood'], [119, 0, 'hopper']],
  17: [[65, 0, 'acid'], [108, 4, 'brood'], [145, 2, 'hopper']],
  18: [[62, 0, 'acid'], [106, 4, 'brood'], [113, 0, 'hopper']],
}
export const expandedRoster: readonly UnitKind[] = [...full, 'resin', 'bee', 'root', 'moth']
const introductions: Partial<Record<number, string>> = {
  11: '积水格禁放。树脂炮可以同时击中同路聚在一起的敌人。',
  12: '蚀苔虫擅长啃穿苔盾。优先击退它，再用破甲蜂对付重甲。',
  13: '跳枝虫会蓄力跨过首个挡路友军。根须索可先缠住它。',
  14: '抱卵虫被击倒会孵出两只幼虫。选群伤清理，用织露蛾保护前排。',
}

function expandLevel(level: Level): Level {
  if (level.id < 11) return level
  const replacements = waveReplacements[level.id] ?? []
  return {
    ...level,
    hint: introductions[level.id] ?? level.hint,
    available: expandedRoster.slice(0, full.length + Math.min(4, level.id - 10)),
    flare: true,
    spawns: level.spawns.map((spawn) => {
      const replacement = replacements.find(([seconds, lane]) => spawn.tick === seconds * 20 && spawn.lane === lane)
      return replacement ? { ...spawn, kind: replacement[2] } : spawn
    }),
  }
}

export const chapters = legacyChapters.map((chapter) => ({ ...chapter, levels: chapter.levels.map(expandLevel) }))
export const campaignLevels = chapters.flatMap(({ levels: chapterLevels }) => chapterLevels)
const legacyCampaign = legacyChapters.flatMap(({ levels: chapterLevels }) => chapterLevels)

export function findCampaignLevel(id: number, rules: CampaignRulesVersion = currentCampaignRules) {
  const campaign = rules === 1 ? legacyCampaign : campaignLevels
  return campaign.find((level) => level.id === id) ?? levels.find((level) => level.id === id)
}

export function canOpenCampaignLevel(id: number, completed: readonly number[], hasMossCampSave = false) {
  const index = campaignLevels.findIndex((level) => level.id === id)
  return index >= 0 && (completed.includes(id) || (id === mossCamp.id && hasMossCampSave) ||
    campaignLevels.slice(0, index).every((level) => completed.includes(level.id)))
}

export const maxLoadoutSize = 5

export function defaultLoadout(level: Level): UnitKind[] {
  return level.available.slice(0, maxLoadoutSize)
}

export function usesLoadout(level: Level): boolean {
  return level.available.length > maxLoadoutSize || campaignLevels.findIndex(({ id }) => id === level.id) >= 3
}

export function isValidLoadout(level: Level, loadout: readonly UnitKind[]): boolean {
  return loadout.length > 0 && loadout.length <= maxLoadoutSize &&
    new Set(loadout).size === loadout.length && loadout.every((kind) => level.available.includes(kind))
}
