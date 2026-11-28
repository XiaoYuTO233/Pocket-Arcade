export interface MatchLevel {
  id: number
  title: string
  colors: number
  moves: number
  target: number
  collect: { kind: number; count: number } | null
  ice: number[]
}

const iceCells = [16, 18, 30, 32, 24, 22, 26, 10, 12, 36, 38, 8, 40, 14, 34, 20, 28, 2, 46, 6]
const settings = [
  [20, 900, -1, 0, 0], [22, 1200, 0, 12, 0], [24, 1600, 1, 15, 0],
  [25, 1800, -1, 0, 7], [26, 2200, 2, 18, 8], [26, 2500, 3, 20, 9],
  [28, 2800, 4, 20, 0], [28, 3000, -1, 0, 12], [30, 3300, 5, 22, 10],
  [30, 3600, 0, 25, 14], [32, 4000, 1, 28, 16], [34, 4500, 2, 30, 20],
]
const titles = ['果园初见', '樱桃时光', '苹果派对', '薄冰初融', '柑橘花园', '葡萄小径', '清新绿意', '冰晶迷宫', '繁花盛开', '缤纷果篮', '甜蜜挑战', '丰收庆典']

export const matchLevels: readonly MatchLevel[] = settings.map(([moves, target, kind, count, ice], index) => ({
  id: index + 1, title: titles[index], colors: index < 6 ? 5 : 6, moves, target,
  collect: kind < 0 ? null : { kind, count }, ice: iceCells.slice(0, ice),
}))
