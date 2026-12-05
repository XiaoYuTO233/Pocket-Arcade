export const units = {
  sentry: { name: '萤火哨', cost: 50, hp: 36, detail: '攻击同一路前方的敌人' },
  shield: { name: '苔盾', cost: 35, hp: 120, detail: '挡住敌人，保护后排' },
  frost: { name: '寒露花', cost: 45, hp: 30, detail: '附近敌人减速约 25%，效果不叠加' },
  lantern: { name: '灯笼草', cost: 60, hp: 30, detail: '每 5 秒产出 10 光能' },
} as const
export type UnitKind = keyof typeof units
export const enemyTypes = {
  grub: { name: '巡夜虫', hp: 30, speed: 25, bite: 7 },
  dash: { name: '飞奔虫', hp: 30, speed: 56, bite: 6 },
  tank: { name: '甲虫', hp: 100, speed: 17, bite: 12 },
  boss: { name: '枯枝巨蠹', hp: 360, speed: 17, bite: 18 },
} as const
export type EnemyKind = keyof typeof enemyTypes
export const energyCap = 300
export const incomePerSecond = 2
export const waveGrant = 12
export const sentryRange = 3000
export const sentryDamage = 10
export const frostRange = 2500
export const lanternInterval = 100
export const lanternPayout = 10
