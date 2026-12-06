export const units = {
  sentry: { name: '萤火哨', cost: 50, hp: 36, detail: '攻击同一路前方的敌人' },
  shield: { name: '苔盾', cost: 35, hp: 120, detail: '挡住敌人，保护后排' },
  frost: { name: '寒露花', cost: 45, hp: 30, detail: '附近敌人减速约 25%，效果不叠加' },
  lantern: { name: '灯笼草', cost: 60, hp: 30, detail: '每 5 秒产出 10 光能' },
  resin: { name: '树脂炮', cost: 70, hp: 34, detail: '炮弹溅射同路附近敌人' },
  bee: { name: '破甲蜂', cost: 65, hp: 30, detail: '对甲虫和首领造成额外伤害' },
  root: { name: '根须索', cost: 30, hp: 1, detail: '一次性陷阱，缠住首个经过的敌人' },
  moth: { name: '织露蛾', cost: 50, hp: 28, detail: '为同路相邻友军织成短时护盾' },
} as const
export type UnitKind = keyof typeof units
export const enemyTypes = {
  grub: { name: '巡夜虫', hp: 30, speed: 25, bite: 7 },
  dash: { name: '飞奔虫', hp: 30, speed: 56, bite: 6 },
  tank: { name: '甲虫', hp: 100, speed: 17, bite: 12 },
  acid: { name: '蚀苔虫', hp: 65, speed: 22, bite: 8 },
  hopper: { name: '跳枝虫', hp: 38, speed: 43, bite: 8 },
  brood: { name: '抱卵虫', hp: 70, speed: 20, bite: 8 },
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
export const acidShieldBite = 24
export const hopDelay = 14
export const hopDistance = 800
export const rootDuration = 30
export const mothCooldown = 100
export const wardDuration = 80
export const wardHealth = 12
export const hatchlingHealth = 14

interface Attack {
  range: number
  damage: number
  interval: number
}

export const rangedAttacks: Partial<Record<UnitKind, Attack>> = {
  sentry: { range: sentryRange, damage: sentryDamage, interval: 20 },
  resin: { range: 2700, damage: 12, interval: 30 },
  bee: { range: 3300, damage: 7, interval: 20 },
}

export const resinSplashRadius = 800
export const resinSplashDamage = 8
export const beeHeavyDamage = 19
