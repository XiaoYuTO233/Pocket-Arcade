import { Blocks, Cherry, Footprints, Shield, Grid2X2, Grid3X3, Puzzle, Route, Waves } from 'lucide-react'
import fireflyArtwork from '../assets/firefly-watch.svg'
import mergeArtwork from '../assets/merge.png'
import oceanArtwork from '../assets/ocean-rush/lobby-cover.webp'
import snakeArtwork from '../assets/snake.png'
import blocksArtwork from '../assets/blocks.png'
import sudokuArtwork from '../assets/sudoku.png'
import { FallingBlocks } from './FallingBlocks'
import { clearSavedBlocks } from './blocks/storage'
import { Merge2048 } from './Merge2048'
import { clearSaved2048 } from './merge2048/board'
import { Snake } from './Snake'
import { Sudoku } from './Sudoku'
import { SlidingPuzzle } from './SlidingPuzzle'
import { clearSavedPuzzle } from './sliding/storage'
import { HappyMatch } from './HappyMatch'
import { clearSavedMatchRound } from './match3/storage'
import { LaneDefense } from './LaneDefense'
import { clearSavedDefenseRound } from './lane-defense/storage'
import { VolcanoRunner } from './VolcanoRunner'
import { OceanRush } from './OceanRush'
import { clearSavedOceanRound } from './ocean-rush/storage'
import { clearSavedRunner } from './runner/storage'
import type { GameModule } from './types'

export const gameRegistry: readonly GameModule[] = [
  { id: '2048', title: '2048', description: '合并数字方块，支持无限撤销', icon: Grid2X2, component: Merge2048, clearSavedRound: clearSaved2048, hasLevels: false, category: '数字益智', color: 'amber', artwork: mergeArtwork },
  { id: 'snake', title: '贪吃蛇', description: '收集食物，挑战经典与穿墙模式', icon: Route, component: Snake, hasLevels: false, category: '反应挑战', color: 'green', artwork: snakeArtwork },
  { id: 'blocks', title: '俄罗斯方块', description: '摆放下落方块，填满整行', icon: Blocks, component: FallingBlocks, clearSavedRound: clearSavedBlocks, hasLevels: false, category: '方块消除', color: 'blue', artwork: blocksArtwork },
  { id: 'sudoku', title: '数独闯关', description: '任选关卡，解开九宫格', icon: Grid3X3, component: Sudoku, hasLevels: true, category: '逻辑推理', color: 'purple', artwork: sudokuArtwork },
  { id: 'sliding-puzzle', title: '数字华容道', description: '滑动数字归位，挑战三种棋盘', icon: Puzzle, component: SlidingPuzzle, clearSavedRound: clearSavedPuzzle, hasLevels: false, category: '数字益智', color: 'amber' },
  { id: 'happy-match', title: '开心消消乐', description: '交换水果连消，挑战十二道关卡', icon: Cherry, component: HappyMatch, clearSavedRound: clearSavedMatchRound, hasLevels: true, category: '三消闯关', color: 'green' },
  { id: 'volcano-runner', title: '火山小跑龙', description: '跳过岩块裂缝，俯身穿过石拱', icon: Footprints, component: VolcanoRunner, clearSavedRound: clearSavedRunner, hasLevels: false, category: '跑酷挑战', color: 'amber' },
  { id: 'lane-defense', title: '萤火守夜', description: '夜林布阵，守住苔灯营地', icon: Shield, component: LaneDefense, clearSavedRound: clearSavedDefenseRound, hasLevels: true, category: '分路塔防', color: 'purple', artwork: fireflyArtwork, orientation: 'landscape' },
  { id: 'ocean-rush', title: '海上疾行', description: '横屏无尽冲浪，跳过浮木，沿途拾取金币并甩开海怪', icon: Waves, component: OceanRush, clearSavedRound: clearSavedOceanRound, hasLevels: false, category: '跑酷挑战', color: 'blue', artwork: oceanArtwork, orientation: 'landscape' },
]
