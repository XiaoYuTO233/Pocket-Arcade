# 口袋街机开发者指引

口袋街机是一个用 React、TypeScript、Vite 和 Capacitor 构建的离线 Android 小游戏合集。大厅和游戏路由共享同一份注册表。新增游戏时，创建接收 `GameProps` 的组件，再把它加入 `gameRegistry`。修改已有游戏时，从对应的注册项定位组件、存档和样式。

## 本地运行

在仓库根目录运行开发命令。使用 Node.js 20.19 及以上的 20.x 版本，或 Node.js 22.12 及以上版本。

```sh
npm ci
npm run dev
```

按终端显示的地址打开大厅。`npm run typecheck` 检查类型，`npm run build` 检查类型并生成 `dist/`，`npm run preview` 预览生产构建。涉及资源加载或离线行为时，用生产构建复查，因为内容安全策略在构建时注入。 [构建脚本](../package.json) · [Vite 配置](../vite.config.ts)

## 项目结构

```text
Pocket-Arcade/                      Android 合集的项目根目录
├── index.html                  WebView 与开发服务器使用的 HTML 入口
├── src/
│   ├── main.tsx                挂载 React，引入本地字体和全局样式
│   ├── App.tsx                 应用状态、路由和游戏生命周期
│   ├── styles.css              主题、布局和组件共用样式
│   ├── components/
│   │   ├── AppHeader.tsx        返回、重开、音效和主题按钮
│   │   └── Lobby.tsx            读取注册表并生成游戏卡片
│   ├── games/
│   │   ├── types.ts            GameModule 与 GameProps
│   │   ├── registry.ts         游戏注册表
│   │   ├── Merge2048.tsx       2048 界面与控制器挂载
│   │   ├── merge2048/          2048 棋盘逻辑、存档和专用样式
│   │   ├── Sudoku.tsx          数独选关页与游戏入口
│   │   ├── sudoku/             数独棋盘、输入、计时和通关记录
│   │   ├── FallingBlocks.tsx   俄罗斯方块棋盘、计分栏和触控界面
│   │   ├── blocks/             俄罗斯方块规则、计时和自动存档
│   │   ├── Snake.tsx           贪吃蛇的 Canvas 棋盘、模式与触控界面
│   │   ├── snake/              贪吃蛇规则、计时、绘制和专用样式
│   │   ├── SlidingPuzzle.tsx   数字华容道棋盘、难度与触控界面
│   │   ├── sliding/            华容道规则、存档、计时和专用样式
│   │   ├── HappyMatch.tsx      开心消消乐选关、棋盘与触控界面
│   │   ├── match3/             三消规则、十二关配置、存档和动画控制
│   │   ├── VolcanoRunner.tsx   火山小跑龙界面与输入
│   │   ├── runner/             跑酷物理、原创绘制、存档和控制器
│   │   └── PlaceholderGame.tsx 共用预览页，供未完成的游戏使用
│   ├── data/sudokuLevels.ts    数独关卡题库
│   ├── services/
│   │   ├── navigation.ts       哈希路由和返回大厅
│   │   ├── storage.ts          按游戏隔离的本地存储
│   │   └── audio.ts            Web Audio 音效合成
│   └── assets/                 随应用打包的插图
├── public/licenses/            随应用分发的第三方许可
├── docs/                       开发者文档
├── scripts/verify-sudoku.mjs   数独题库校验
├── scripts/sliding.test.ts     数字华容道规则、存档与生命周期测试
├── scripts/match3.test.ts      三消、特效、关卡和动画存档测试
├── scripts/runner*.test.ts     跑酷物理、存档和控制器测试
├── vite.config.ts              前端构建、相对路径和离线策略
├── capacitor.config.ts         Android WebView 打包配置
├── android/                    原生外壳、Gradle、清单和图标
├── pocket-arcade-release.apk   仓库分发的轮换签名正式安装包
└── pocket-arcade-debug.apk     仓库分发的调试安装包
```

原生外壳通过 Capacitor 从本地资源加载前端。修改合集里的 2048 时，从 `src/games/Merge2048.tsx` 开始。 [合集入口](../src/main.tsx) · [独立 2048](https://github.com/XiaoYuTO233/2048-Unlimited-Undo-Edition/blob/main/index.html)

## 注册接口和应用状态

### GameModule 和 GameProps

注册表的数组顺序决定大厅卡片顺序，当前卡片数量由 `gameRegistry.length` 得出。每项用 `GameModule` 描述，游戏组件接收同一份 `GameProps`。 [接口定义](../src/games/types.ts) · [注册表](../src/games/registry.ts)

| `GameModule` 字段 | 用途 |
| --- | --- |
| `id` | 稳定且唯一的游戏标识。路由、React 组件标识和存档命名空间均依赖它。建议用简短的小写英文和连字符。 |
| `title` | 大厅卡片标题，组件也可直接显示它。 |
| `description` | 大厅卡片上的一句玩法说明。 |
| `icon` | 本地 `lucide-react` 图标组件。没有插图时，大厅用它绘制卡片图案。 |
| `component` | 接收 `GameProps` 的 React 组件。应用匹配路由后会挂载这个组件。 |
| `hasLevels` | 是否为关卡型游戏。共用预览页用它决定是否显示通关数，正式游戏自行实现关卡选择和解锁规则。 |
| `category` | 大厅卡片上的分类名称。 |
| `artwork?` | 卡片插图，可传入从 `src/assets/` 导入的本地文件。 |
| `color?` | 卡片和游戏页的配色，可用 `amber`、`green`、`blue` 或 `purple`。大厅默认用 `purple`。 |
| `clearSavedRound?` | 手动重开时同步清理本局存档。应用在重新挂载组件前调用它。临时状态完全在组件内的游戏可省略。 |

| `GameProps` 字段 | 用途 |
| --- | --- |
| `game` | 当前注册项，组件可读取标题、图标、分类和配色。 |
| `storage` | 已绑定当前 `game.id` 的 `GameStorage` 实例。 |
| `playSound(effect)` | 播放 `SoundEffect` 指定的合成音效，遵循全局音效设置。 |
| `registerActiveRoundReset?` | 注册当前关卡的重开清理回调，返回注销函数。数独用它在手动重开时清除所选关卡的暂停存档。 |

### 路由和生命周期

1. 大厅的 `onOpenGame(id)` 调用 `openGame(id)`。它写入 `#/games/<id>`，并发出 `hashchange`。应用用 `gameHash(id)` 在注册表中匹配游戏。新注册项会自动出现在大厅，并可以通过对应哈希进入。
2. 回到大厅会卸载游戏组件。导航记录带 `pocketArcadeFromLobby` 时调用浏览器返回，否则跳转到 `lobbyHash`（`#/`）。Android 系统返回键在游戏页回大厅，在大厅退出应用。
3. 点「重新开始」时，应用调用已注册的当前关卡重开清理回调和游戏的 `clearSavedRound(storage)`，再递增 `round` 并以新的 React `key` 挂载游戏。游戏组件的初始状态和副作用会重新初始化。 [导航服务](../src/services/navigation.ts) · [应用入口](../src/App.tsx)

| `App.tsx` 变量 | 用途 |
| --- | --- |
| `preferences` | 全局主题和音效开关，从 `StorageService` 初始化，修改后立即保存。 |
| `round` | 手动重开的计数器，构成组件 `key` 的一部分。 |
| `hash` | 当前路由哈希，由 `useSyncExternalStore` 订阅。空哈希或未注册路由会显示大厅。 |
| `game`、`gameId`、`Game` | 当前注册项、它的 ID 和要挂载的组件。 |
| `storage` | 当前游戏的存储接口，按 `gameId` 建立并复用。 |
| `main`、`previousGameId` | 主区域引用和上次渲染的游戏 ID，用于切页后移动焦点并滚回顶部。 |

顶部导航的 `inGame` 控制返回和重开按钮的显示。事件由应用传入，`onBack` 负责导航，`onRestart` 负责重开，`onToggleSound` 和 `onToggleTheme` 分别切换全局设置。 [顶部导航](../src/components/AppHeader.tsx)

### 全局主题和音效

`preferences.theme` 接受 `dark` 或 `light`，默认 `dark`。`applyTheme()` 更新根节点的 `data-theme` 和页面的 `theme-color`。`preferences.soundEnabled` 默认开启，通过 `AudioService.setEnabled()` 同步给音效服务。 [全局样式](../src/styles.css) · [音效服务](../src/services/audio.ts)

| 变量 | 用途 |
| --- | --- |
| `--page`、`--header`、`--surface`、`--raised` | 页面、顶部导航、卡片和凸起交互区域的背景色。 |
| `--ink`、`--subtle`、`--quiet` | 主文字、辅助文字和低强调标签颜色。 |
| `--line`、`--accent`、`--accent-surface`、`--focus` | 分隔边线、强调色、强调面和键盘焦点颜色。 |
| `--shell-width`、`--header-height` | 大厅与导航的内容最大宽度，以及顶部导航的最小高度。俄罗斯方块用导航高度计算底部触控区位置。 |
| `--card-ink`、`--card-light-ink` | 游戏卡片的强调色及浅色主题下的分类文字颜色。 |
| `--card-deep`、`--card-glow`、`--dot` | 游戏插图区的底色、渐变颜色和点阵颜色，由 `data-color` 决定。 |
| `patterns`、`SoundEffect` | 音效名到频率序列的映射及其键名类型。通用音效为 `click`、`merge`、`enter`、`restart`，跑酷增加 `runnerJump`、`runnerHit`、`runnerMilestone`、`runnerRecord`。 |
| `enabled`、`context`、`output` | 音效开关、按需建立的 `AudioContext` 和控制总音量的 `GainNode`。 |

## 存档和关卡

游戏通过 `GameProps.storage` 读写数据。存储服务用 `pocket-arcade:v1` 作为 `prefix`，全局设置使用 `preferencesKey`，每个游戏使用由 ID 生成的 `gameKey`，并把最高分、关卡和自定义设置分别写到 `scoreKey`、`levelsKey` 和 `settingKey(key)`。写入失败时，`temporaryValues` 会在本次应用运行内保留值，关闭应用后需要依赖成功写入的本地存储。 [存储实现](../src/services/storage.ts)

| 接口 | 用途 |
| --- | --- |
| `getHighScore()` | 返回当前游戏的最高分，缺少有效记录时返回 `0`。 |
| `saveHighScore(score)` | 只有更高的有效分数才会保存，返回更新后的最高分。 |
| `getCompletedLevels()` | 返回按数字升序排列、去重的已完成关卡编号。 |
| `completeLevel(level)` | 记录一个从 `1` 开始的整数关卡编号，返回已完成的关卡列表。 |
| `getSetting(key, fallback)` | 读取自定义值，缺失或解析失败时使用 `fallback`。泛型提供编译期类型，游戏负责校验存档内容。已保存的 `null` 会原样返回。 |
| `setSetting(key, value)` | 写入 `JsonValue`，包含字符串、数字、布尔值、`null`、可序列化数组和对象。 |

把本局进度、长期记录和选项存放在各自的字段里。例如用 `round` 保存本局进度，用 `saveHighScore()` 保存纪录。手动重开只清除本局进度。需要续局时，在每次确认操作后保存完整状态，使退出时仍能读取最后一步。复杂存档可带 `version` 字段，修改格式时兼容或迁移已有版本。已发布游戏的 `id` 应保持稳定，以便读取原有存档。

关卡型游戏将 `hasLevels` 设为 `true`，进入页面时读取 `getCompletedLevels()`，确认过关后调用 `completeLevel(level)`。注册表负责入口，关卡数据、通关判断和解锁条件由游戏组件管理。

## 接入新游戏

下面的点按计分游戏演示大厅注册、音效、最高分、退出续局和手动重开。

### 创建游戏组件

在 `src/games/TapScore.tsx` 中写入以下代码。`roundKey` 标识本局进度。每次点按同时更新本局分数和纪录，重开时将本局进度置为 `null`。

```tsx
import { useState } from 'react'
import type { GameStorage, JsonValue } from '../services/storage'
import type { GameProps } from './types'

const roundKey = 'round'

function loadScore(storage: GameStorage) {
  const saved = storage.getSetting<JsonValue>(roundKey, null)
  return typeof saved === 'number' && Number.isSafeInteger(saved) && saved >= 0 ? saved : 0
}

export function clearTapScoreRound(storage: GameStorage) {
  storage.setSetting(roundKey, null)
}

export function TapScore({ game, storage, playSound }: GameProps) {
  const [score, setScore] = useState(() => loadScore(storage))
  const [best, setBest] = useState(() => storage.getHighScore())
  const Icon = game.icon

  function scoreTap() {
    const nextScore = score + 1
    storage.setSetting(roundKey, nextScore)
    setScore(nextScore)
    setBest(storage.saveHighScore(nextScore))
    playSound('click')
  }

  return (
    <section className="game-layout" data-color={game.color} aria-labelledby="tap-score-title">
      <div className="game-heading">
        <div className="game-heading-icon"><Icon size={24} aria-hidden /></div>
        <h1 id="tap-score-title">{game.title}</h1>
      </div>
      <div className="game-stats" aria-label="得分记录">
        <div><span>当前得分</span><strong>{score}</strong></div>
        <div><span>最高分</span><strong>{best}</strong></div>
      </div>
      <button className="preview-button" type="button" onClick={scoreTap}>点按得分</button>
    </section>
  )
}
```

### 注册到大厅

在 `src/games/registry.ts` 加入组件、回调和图标的导入。

```ts
import { MousePointer2 } from 'lucide-react'
import { clearTapScoreRound, TapScore } from './TapScore'
```

保留已有游戏，将这一项加入 `gameRegistry` 数组。位置决定大厅展示顺序。

```ts
export const gameRegistry: readonly GameModule[] = [
  // 已有注册项
  {
    id: 'tap-score',
    title: '点按计分',
    description: '每次点按增加一分',
    icon: MousePointer2,
    component: TapScore,
    clearSavedRound: clearTapScoreRound,
    hasLevels: false,
    category: '计分',
    color: 'green',
  },
]
```

### 验证新模块

运行 `npm run build`，然后在大厅打开「点按计分」。点按两次后，返回大厅再打开同一游戏，当前得分和最高分都应为 `2`。点顶部「重新开始」，当前得分应回到 `0`，最高分仍为 `2`。预览生产构建时也可用 `#/games/tap-score` 直接进入。

正式游戏有计时器、全局监听或动画帧时，在 React effect 的清理函数里取消它们。将游戏专用样式限制在本模块的容器下。可复用 `.game-layout`、`.game-heading`、`.game-stats` 及主题变量，避免样式影响大厅和其他游戏。

## 修改已有功能

| 修改目标 | 源码入口 |
| --- | --- |
| 游戏标题、插图和卡片顺序 | [registry.ts](../src/games/registry.ts) |
| 大厅卡片布局 | [Lobby.tsx](../src/components/Lobby.tsx) |
| 返回和重开逻辑 | [App.tsx](../src/App.tsx) · [navigation.ts](../src/services/navigation.ts) |
| 顶部按钮界面 | [AppHeader.tsx](../src/components/AppHeader.tsx) |
| 主题、间距和响应式布局 | [styles.css](../src/styles.css) |
| 音效音高和节奏 | `patterns` 和 `playNotes()` · [audio.ts](../src/services/audio.ts) |
| 最高分、关卡进度和通用存储格式 | [storage.ts](../src/services/storage.ts) |
| 贪吃蛇方向输入、规则和绘制 | [Snake.tsx](../src/games/Snake.tsx) · [engine.ts](../src/games/snake/engine.ts) · [canvas.ts](../src/games/snake/canvas.ts) |
| 数字华容道棋盘、触控和存档 | [SlidingPuzzle.tsx](../src/games/SlidingPuzzle.tsx) · [engine.ts](../src/games/sliding/engine.ts) · [storage.ts](../src/games/sliding/storage.ts) |
| 开心消消乐关卡、特效和存档 | [HappyMatch.tsx](../src/games/HappyMatch.tsx) · [engine.ts](../src/games/match3/engine.ts) · [levels.ts](../src/games/match3/levels.ts) |
| 俄罗斯方块棋盘、按钮和样式 | [FallingBlocks.tsx](../src/games/FallingBlocks.tsx) · [blocks.css](../src/games/blocks/blocks.css) |
| 数独选关、填格和计时 | [Sudoku.tsx](../src/games/Sudoku.tsx) · [PlaySudoku.tsx](../src/games/sudoku/PlaySudoku.tsx) · [progress.ts](../src/games/sudoku/progress.ts) |

### 2048 的状态和输入

`Merge2048.tsx` 显示得分、棋盘、撤销和胜负提示。`board.ts` 管理规则、手势、动画和存档。`board.css` 管理棋盘和方块展示。组件用 `useLayoutEffect` 调用 `mount2048()`，在卸载时调用 `dispose()` 以移除监听、取消待执行定时器并清理方块节点。 [界面组件](../src/games/Merge2048.tsx) · [棋盘控制器](../src/games/merge2048/board.ts) · [棋盘样式](../src/games/merge2048/board.css)

| 变量 | 用途 |
| --- | --- |
| `BOARD_SIZE`、`padding`、`gap`、`tileStep` | 棋盘阶数和百分比定位参数。底格和方块共享 `tilePosition(row, column)`，调整尺寸时应一起检查。 |
| `target`、`slideTime` | 胜利阈值 `2048` 和移动动画收尾时间 `120` 毫秒。动画时长应和 `board.css` 对齐。 |
| `vectors`、`keyDirections` | 四个方向在行列坐标中的步长，以及方向键和 WASD 到移动方向的映射。 |
| `cells`、`initialView` | React 界面用到的底格位置和挂载前的初始显示数据。 |
| `board`、`tileLayer`、`controller` | 接收手势的棋盘根节点、方块 DOM 容器、控制器实例。 |
| `grid`、`round`、`history` | 内存棋盘、当前得分与胜负标记、可撤销快照栈。内存棋盘的方块带 DOM 引用，快照中只存数字和状态。 |
| `best`、`moves` | 最高分和本次挂载内的有效移动计数，后者用于给得分动画提供变化的 `key`。 |
| `drag`、`pending` | 当前指针 ID、起点和是否已触发移动，以及待收尾动画的定时器、被吸收方块、合并方块和新方块。 |
| `view`、`onChange` | `view` 是 React 显示用的 `BoardView`，控制器通过 `onChange` 发布它。 |
| `BoardView.score`、`best`、`undoCount` | 当前分数、最高分、可撤销步数。 |
| `BoardView.phase`、`gained`、`moves` | 界面阶段（`playing`、`won`、`over`）、本步新增分和得分动画标识。 |

`resolveMove()` 从移动方向一侧遍历棋盘，用 `merged` 保证每块每步最多合并一次。它返回 `slides`、`absorbed`、`merged` 和 `gained`。只有产生有效变化时，`move()` 才把移动前的快照推入 `history`，增加分数并生成新方块。`hasMoves()` 判断还有没有空格或相邻同值方块，`settle()` 收尾动画并同步方块 DOM。

修改滑动手势时，从 `pointerdown`、`pointermove` 和 `pointerup` 监听入手。`directionForDrag(dx, dy)` 比较水平和垂直位移，优先采用位移较大的轴。`drag.moved` 让同一次手势最多触发一步。

### 2048 的续局和重开

| 存档字段或函数 | 用途 |
| --- | --- |
| `saveKey` | `round`，经过 2048 的存储命名空间后是 `pocket-arcade:v1:game:2048:setting:round`。 |
| `version`、`current`、`history` | 存档格式版本（当前为 `1`）、当前快照、用于跨次进入继续撤销的历史快照。 |
| `Snapshot.grid` | 棋盘数字矩阵，`0` 表示空格。 |
| `Snapshot.round` | 本局的 `score`、是否达成 2048 的 `won`、是否选择继续的 `keepPlaying` 和是否已结束的 `over`。 |
| `readSavedRound()`、`restoreRound()` | 校验存档并恢复棋盘及分数。当前快照无效时开新局，历史无效时恢复当前棋盘并使用空撤销栈。 |
| `saveRound()` | 新开局、有效移动、撤销和点击继续后的持久化入口。有效移动先保存最终棋盘，再等待动画收尾。 |
| `clearSaved2048()` | 注册表传给 `clearSavedRound` 的回调。重开时清空本局存档，最高分沿用独立的最高分键。 |
| `readBest()` | 读取最高分。独立版旧键 `game2048.best` 在同源可读时会并入新纪录。 |

修改规则或存档结构时，检查达成目标后继续、结束后撤销、动画中返回、退出后重新打开，以及手动重开保留最高分。这些流程共用同一组快照和状态字段。

## 新增数独关卡

将新题插入 `sudokuLevels` 数组中对应的星级位置，保持难度由低到高。选关页可进入任意一关，选关页和游玩页按数组位置显示关卡号，结算页的「下一关」也沿用这个顺序。已有 `levelId` 对应玩家的通关、最佳用时和暂停存档，发布后请保持它与题目对应。 [题库](../src/data/sudokuLevels.ts)

| 字段 | 填写要求 |
| --- | --- |
| `levelId` | 尚未使用的正整数 ID，例如 `11`。这个值用于存档。 |
| `title` | 显示在关卡卡片和游玩页面上的名称。 |
| `difficulty` | `1` 到 `5` 的整数星级。 |
| `puzzle` | 从左到右、从上到下排列的 81 位数字字符串，`0` 表示空格。 |
| `solution` | 同顺序的 81 位完整答案，每个位置只允许 `1` 到 `9`。 |

下面是新增关卡的对象格式。将两个占位字符串换成本关的实际数字，再按星级插入数组。

```json
{
  "levelId": 11,
  "title": "新关卡名称",
  "difficulty": 3,
  "puzzle": "此处填写 81 位题面数字",
  "solution": "此处填写 81 位答案数字"
}
```

在仓库根目录运行题库校验。

```sh
npm run verify:sudoku
```

校验脚本独立计算解数，再从题面用逻辑技巧逐步推出答案。它会检查题目去重、ID 唯一、星级顺序及答案一致性。当前星级的逻辑技巧上限依次为显性唯一、隐性唯一、区块排除、显性数对和 X-Wing。 [校验脚本](../scripts/verify-sudoku.mjs)

首次出题参考了 Norvig 的校验方法和 HoDoKu 的技巧分级。 [Norvig 数独题库与求解方法](https://www.norvig.com/sudoku.html) · [HoDoKu 推理技巧](https://hodoku.sourceforge.net/en/techniques.php)

新增的五道入门题取自 David Radcliffe 发布的 CC0 题库第 2 版，原题 ID 标在源码中。三道一星题补充了给定数，再按本项目的技巧规则重新验证。 [David Radcliffe 的数独题库](https://www.kaggle.com/datasets/radcliffe/3-million-sudoku-puzzles-with-ratings)

游玩时，`givens` 是题目给定值，`values` 是当前棋盘，`notes` 是每格的候选位掩码，`selected` 是选中格的下标。`correctCounts` 按答案统计每个数字正确就位的次数。完成后用 `storage.completeLevel(levelId)` 记录进度，用 `best-time:<levelId>` 记录耗时最短的毫秒值。 [游玩组件](../src/games/sudoku/PlaySudoku.tsx) · [关卡记录](../src/games/sudoku/progress.ts)

暂停时以 `paused-round:<levelId>` 保存盘面、候选笔记和已用时间。再次选中该关会停在遮挡的棋盘上，点「继续」后清除这份暂停存档并恢复计时。顶部「重新开始」只清除当前关卡的暂停存档。 [暂停存档](../src/games/sudoku/storage.ts)

## 俄罗斯方块规则和存档

棋盘显示 20 行、10 列，`hiddenRows` 在顶端提供两行旋转空间。`board` 存已锁定的方块，`active` 记录当前方块的种类、朝向和坐标，`queue` 是七袋随机生成的待出块序列。`landingPiece()` 同时用于计算幽灵投影和硬降终点。 [棋盘规则](../src/games/blocks/engine.ts)

| 变量或函数 | 用途 |
| --- | --- |
| `standardKicks`、`longKicks` | SRS 旋转偏移表，其中 `longKicks` 用于 I 块，O 块旋转时占格保持原样。 |
| `lineScores`、`blockLevel()` | 一到四行的固定得分和每十行升一级的规则。 |
| `gravityInterval()`、`fallElapsed` | 普通下落间隔与距离下一次下落的已用毫秒数。 |
| `lockDelay`、`lockElapsed`、`lockResets` | 触底后的 500 毫秒锁定窗口、已用时间和触底调整次数。每块最多因调整重置 15 次。 |
| `held`、`repeatDelay`、`repeatInterval` | 用指针 ID 跟踪长按。左右连续移动的初始延迟为 145 毫秒，重复间隔为 50 毫秒。 |

控制器处理帧更新、按键和后台暂停，把有盘面变化的状态保存到 `blocks` 游戏的 `round` 设置，并在恢复旧局时等待玩家点击「继续游戏」。手动重开通过 `clearSavedBlocks()` 清理本局状态。改动保存结构时更新格式校验并处理旧局兼容性。 [控制器](../src/games/blocks/controller.ts) · [存档](../src/games/blocks/storage.ts)

棋盘的滑动输入在 `FallingBlocks.tsx` 处理。`swipe` 保存指针、起点与锁定的方向，`swipeSteps()` 用棋盘格宽把位移换成步数。横向和向下滑动通过 `moveBy()` 应用移动。硬降由底部按键触发。暂停、指针取消或当前方块锁定后，已有手势随即清除。 [触控界面](../src/games/FallingBlocks.tsx)

## 贪吃蛇规则和输入

`gridSize` 决定 Canvas 正方形网格大小，`body[0]` 是蛇头。`advanceSnake()` 按方向推进一格。在经典模式中越界结束，在穿墙模式中越界时坐标循环到对侧。食物从空格中选取，吃到食物后 `score` 加一，并用 `moveInterval()` 缩短下一步等待时间。 [规则](../src/games/snake/engine.ts)

`turns` 最多缓存两个转向。十字键和画布滑动都调用 `turn()`，由 `canTurn()` 拦截反向输入。每次移动只消耗一个排队方向。暂停时清除计时器和输入队列，继续时基于当前盘面重新计时。模式使用 `snake` 的 `mode` 设置，最高分通过 `GameStorage` 保存。 [控制器](../src/games/snake/controller.ts)

`drawSnake()` 根据画布显示宽度和设备像素比绘制网格、蛇身及食物。盘面变化、容器尺寸变化和主题切换都会重绘。游戏使用单个 Canvas 绘制棋盘。 [绘制](../src/games/snake/canvas.ts)

### 移速和计时

`moveInterval(score)` 根据已吃食物数计算下一步的等待毫秒数。`schedule()` 每移动一步后读取新的分数，并用这个间隔设置下一次计时器，所以吃到食物后从下一步开始加速。 [速度计算](../src/games/snake/engine.ts) · [计时器](../src/games/snake/controller.ts)

| 变量 | 用途 |
| --- | --- |
| `previousStartInterval`、`previousStartSpeed` | 初版的开局间隔为 210 毫秒，基准速度为 `1000 / 210` 格每秒。 |
| `previousSpeed` | 初版在当前分数下的速度，按照 `1000 / Math.max(80, 210 - score * 8)` 换算为格每秒。 |
| `startSpeed` | 当前开局速度，取初版基准速度的一半。 |
| `foodSpeed` | 当前由食物累计增加的速度，取初版当前速度与初版开局速度之差的三分之二。 |

当前速度为 `startSpeed + foodSpeed`，每格间隔为 `1000 / (startSpeed + foodSpeed)`。开局为 420 毫秒，吃到第一个食物后约为 398.93 毫秒。从第 17 个食物起，每格间隔稳定在约 132.63 毫秒，约每秒 7.54 格。经典和穿墙模式共用这一速度曲线。

## 数字华容道规则和存档

入口是 `src/games/SlidingPuzzle.tsx`，注册 ID 为 `sliding-puzzle`，哈希入口为 `#/games/sliding-puzzle`。`sliding/engine.ts` 管理 3、4、5 阶数字排列、相邻移动、胜利判断和时间格式化。新局使用 Fisher–Yates 洗牌，再通过逆序数与空格行位置校正奇偶性，保证盘面可解；完成盘面不会作为新局出现。一次点按或滑动只移动一个与空格相邻的方块，方向键移动空格，第一步有效移动后开始计时。

`sliding/controller.ts` 管理 `ready`、`playing`、`paused` 和 `won` 四个阶段。使用单调时钟累计有效游玩时间，每次移动及每半秒保存一次；返回大厅、页面隐藏和原生后台事件都会暂停。离开时释放计时器、页面监听与 Capacitor 监听。顶部重开前通过 `registerActiveRoundReset` 停止旧控制器且不回写，再由 `clearSavedPuzzle()` 清除本局，避免卸载时覆盖已清空的存档。

`sliding/storage.ts` 将带 `version: 1` 的盘面保存到 `round`，包括 `size`、`tiles`、`moves`、`elapsedMs` 和 `phase`。读取时校验排列完整性、可解性、计数和阶段一致性，损坏存档会回退到新局。运行中的存档恢复为暂停状态。`size` 保存所选棋盘阶数，`records:<size>` 分别保存该阶数的通关次数、最少步数和最短毫秒数。后两者取更小值，不使用通用最高分接口。重开仅清除 `round`，不删除难度或纪录；恢复已完成盘面不会重复累计通关。

运行 `npm run verify:sliding` 检查 1500 个固定种子随机盘面、移动边界、奇偶性、存档校验、最小纪录、后台暂停及手动重开。触控、键盘和样式修改后，应在生产预览中复查三种尺寸、深浅主题、续局、通关和换局确认。

## 开心消消乐规则和存档

入口是 `src/games/HappyMatch.tsx`，注册 ID 为 `happy-match`，哈希入口为 `#/games/happy-match`。`match3/levels.ts` 定义十二关的稳定 ID、配色数量、初始步数、目标分、收集目标和冰块位置。第 1 关默认开放，其余需通关上一关。后续新增关卡时保留已有 ID 与题目对应，避免影响存档。

`match3/engine.ts` 使用 7×7 棋盘，数值 `0..5` 表示六种水果，`6..11` 表示对应颜色的横向条纹，`12..17` 表示纵向条纹，`18` 表示彩虹。`findRuns()` 扫描横纵连续同色，`resolveMatchSwap()` 校验相邻交换并一次计算完整连消：清除、特效连锁、冰块清除、下落、补充和目标判定。四连留下条纹，五连留下彩虹；交换特效也可直接激活。每层连消按清除格数乘以 30 再乘连消层数计分。无效交换不扣步数；最后一步达标优先判定胜利。新棋盘没有预先匹配且至少有一步可用交换，死局自动重新整理。随机生成和连消均有次数上限及稳定棋盘回退，避免异常随机源导致死循环。

`match3/controller.ts` 在动画开始前保存完整回合结果，并记录通关、最高分与星级；界面再按帧显示消除。动画期间锁定交换，暂停或退出时取消动画并采用已结算状态，避免丢步或重复计分。卸载清理计时器、页面与原生监听。顶部重开和结算页重玩会先 `dispose(false)`，再清除本局，防止旧控制器在卸载时把旧盘面写回。

`match3/storage.ts` 按 `round:<levelId>` 保存 `version: 1` 的完整盘面、冰块、累计收集、得分、剩余步数和阶段。读取时校验棋盘数值、稳定状态、阶段与目标的一致性，运行中的存档恢复为暂停；无效存档开新局。`active-level` 保存上次关卡，`best:<levelId>` 保存最佳分与最多星数，通关使用通用的 `completeLevel()`。返回选关保留该关存档并清空活动关卡。重开只清除活动关卡的本局，各关纪录和解锁状态保留。

运行 `npm run verify:match3` 检查十二关初盘、无效交换、四连五连、特效连锁、收集和冰块目标、最后一步通关、连续回合、异常存档、动画退出与重开。修改交互后，在生产构建中复查点按、滑动、键盘、暂停续局、胜负重玩、下一关、关卡解锁、深浅主题及手机窄屏。

## 火山小跑龙规则和存档

入口为 `src/games/VolcanoRunner.tsx`，注册 ID 为 `volcano-runner`，哈希入口为 `#/games/volcano-runner`。`runner/engine.ts` 使用 800×360 世界坐标和 1/120 秒固定步长，支持自动奔跑、跳跃、下蹲、岩块、裂缝、石拱和蒸汽。岩块、裂缝与蒸汽需要跳跃，石拱需要下蹲。蒸汽按与角色的距离预警和激活。速度从 240 增长至上限 430，内部 `score` 每十个世界单位加一，界面通过 `runnerMetersFromScore()` 将每十分换算为一米，即每 100 个世界单位计一米。开局约每秒 2.4 米，最高每秒 4.3 米，约 35 秒达到 100 米。存档和最高分继续保存原始分值，历史纪录、结算及累计距离使用同一换算，百米提示也按显示米数触发。障碍间距包含完整跳跃、落地恢复和反应时间。石拱下松开下蹲或暂停后恢复时，会保留安全蹲姿，头顶空间足够后再站起。

`runner/controller.ts` 管理 RAF、独立触点和键盘输入来源、暂停与三秒恢复倒计时。倒计时期间物理与计分冻结，取消、后台事件或卸载会清除倒计时。长帧超过半秒会暂停。每半秒模拟时间及输入、暂停、退出和结算时保存快照。顶部重开先调用 `dispose(false)` 保留最新最高纪录并停止回调，再由注册项的 `clearSavedRunner()` 清空本局，避免旧控制器在卸载时覆盖新状态。

`runner/storage.ts` 的 `round` 设置存放 `version: 1`、稳定的 `runId` 及完整 `RunnerRound`，包括角色物理、障碍、随机种子、待生成距离、模拟步数和时间。读取时校验物理一致性和障碍结构，运行中的局恢复为暂停，清除按住输入但保留安全蹲姿。损坏存档回退至新局。`records` 保存完成次数、累计原始分值和最近 64 个完成 ID，最高纪录的原始分值使用通用最高分接口。恢复已结算局不会重复累计，重开保留长期记录。

`runner/art.ts` 和 `runner/canvas.ts` 提供原创小恐龙姿态、火山与多层地景、地形滚动、障碍预警及粒子绘制。所有资源本地绘制，配色跟随主题，减少动态效果设置会关闭装饰性运动。音效通过 `GameProps.playSound` 接入全局开关。

`npm run verify:runner` 执行 28 项物理、存档和控制器检查，覆盖 30/60/144 Hz、最高速度下的各类障碍、长时间随机序列、石拱下暂停恢复、损坏快照、倒计时取消、即时重开保留最高分和重复结算。交互修改后应复查手机点按、长按取消、键盘焦点、关闭页面再进入、深浅主题与离线运行。

## 萤火守夜开发与内容接入

当前分支包含六道战役关、四种友军、三种敌人和无尽模式。棋盘固定为五列，战役逐步开放一至三路。游戏注册 ID 为 `lane-defense`，路由为 `#/games/lane-defense`。下文的地图配置、道具、原创贴图和横屏布局是后续改造的接入方案。

| 文件 | 职责 |
| --- | --- |
| [balance.ts](../src/games/lane-defense/balance.ts) | 定义 `units`、`enemyTypes`、光能和技能数值。`UnitKind` 与 `EnemyKind` 从配置键推导。 |
| [engine.ts](../src/games/lane-defense/engine.ts) | `place()` 校验并结算部署，`step()` 每 50 ms 推进一步。战斗规则和状态独立于渲染。 |
| [levels.ts](../src/games/lane-defense/levels.ts) | 维护战役关卡、初始光能、可用友军和编排好的出怪表。 |
| [endless.ts](../src/games/lane-defense/endless.ts) | 由种子和波数复现无尽出怪。波间保留营地耐久、剩余光能和存活友军，并换算友军剩余冷却。 |
| [storage.ts](../src/games/lane-defense/storage.ts) | 读取、校验和保存活动关卡、战斗快照及无尽种子。 |
| [LaneDefense.tsx](../src/games/LaneDefense.tsx) · [lane-defense.css](../src/games/lane-defense/lane-defense.css) | 管理选关、输入、预警、渲染、后台暂停、存档和结算。 |
| [lane-defense.test.ts](../scripts/lane-defense.test.ts) | 通过实际的部署和步进接口验证通关路线、经济、续局和无尽生成。 |

### 新增友军、敌人和波次

1. **友军**使用稳定的种类 ID，在 `balance.ts` 的 `units` 中登记名称、费用、耐久和说明。若有攻击或支援能力，先定义目标、作用范围、触发条件、冷却、状态叠加规则，再接入 `engine.ts`。部署资格、费用和占格由 `place()` 判定，攻击、产光和状态持续时间由 `step()` 结算。随后在对应关卡的 `available` 开放该单位，并接入单位卡和场上贴图。若无尽模式也开放该单位，同步更新无尽的可用阵容及波间状态。
2. **敌人**在 `enemyTypes` 登记生命、每步位移和攻击数据，再将 ID 加入 `levels.ts` 的出怪表。普通移动、拦截和漏怪复用现有逻辑，冲锋、破甲、跳格或分裂等行为在 `step()` 中实现。更新场上贴图和右侧预警，并用一关教学展示它的前摇与应对方式。加入无尽时同时设置最低出现波数、出现频率和同波数量上限，复查固定种子的结果。
3. **关卡**在 `levels.ts` 追加新的正整数 `id`，保留旧关 ID 与解锁顺序。`chart()` 接收按波分组的 `[秒数, 路索引, 敌人 ID?]`，路索引从 `0` 开始，省略敌人 ID 时使用 `grub`。每波按开场后的时间编排，前一波的最后一次出怪应早于下一波的第一次出怪，确保波次预警与光能奖励对应。调整 `startingEnergy`、`available` 和教学提示，再为该关在测试中补一条可通关的布阵序列。当前逐关测试的布阵序列按关卡顺序排列，追加关卡时要同步补上。

### 新增机制和道具

1. **先定义结算。** 在设计中写清生效阶段、目标、费用、次数、范围、持续步数、重复施放和叠加规则，并明确和出怪、友军行动、敌人移动、胜负结算的先后关系。例如根须陷阱要明确敌人跨过触发点的当步是否停止移动，以及同一步两只敌人触发时由谁消耗陷阱。
2. **在引擎执行道具指令。** 首次接入道具时，可在 `lane-defense` 下新增 `items.ts` 存放稳定 ID、费用、目标类型和有效期，在 `engine.ts` 增加类似 `useItem()` 的入口。入口校验阶段、道具库存或光能、冷却和目标合法性，成功时一次扣除并更新盘面。例如「照明弹」可让目标路的来敌预警暂时提前两秒。引擎结算消耗并记录生效结束步数，界面按效果显示预警与剩余时间。非法点击、余额不足和快速重复点击都要有规则及测试。
3. **让提示和动画读取战斗结果。** 卡片显示可用次数、费用和冷却，道具选中时突出合法目标。前摇、音效和粒子在渲染层播放，命中时刻、作用范围和营地扣血由引擎决定。持续中的陷阱、投射物或状态若会影响后续步进，应进入战斗状态与存档。可复现的随机行为使用可保存的种子或随机状态。

### 新增地图、自绘贴图和横屏布局

1. **先把棋盘参数化。** 首次接入多地图时，可在 `lane-defense` 下新增 `maps.ts`，用稳定的 `mapId` 配置路数、列数、地块类型和出入口，关卡通过 `mapId` 引用。为现有五列关卡提供兼容配置，沿用各关开放的路数及旧坐标。由同一地图配置驱动 `place()` 的占格和禁放校验、出怪坐标、碰撞、漏怪边界、渲染、触控命中和存档校验。无尽换波时也从地图读取边界，并检查继承的单位和道具是否仍可放在原格。
2. **把地形做成可测试的规则。** 新地图至少提供一条可布防的通关路线。雾溪木桥的积水格在配置中标为禁放，`place()` 拒绝部署，战场用水面贴图和落子提示表现。风啸树冠的顺风路在波前预告，速度变化由引擎按波应用。现阶段的设计尺寸为苔灯营地 3 路 × 8 列、雾溪木桥 4 路 × 9 列、风啸树冠 5 路 × 10 列。尺寸写入地图数据，设备可用空间只影响界面布局。
3. **按资源层接入原画。** 游戏内资源可放入 `src/assets/firefly-watch/`，按地图、友军、敌人、道具和特效组织，并保留可编辑绘画源文件。地图分背景、可读地块和前景装饰。战斗精灵使用透明贴图，每种角色记录帧范围、帧时长和脚底锚点，至少有待机或移动、攻击、受击与退场所需的表现。用同一世界坐标对齐地块、角色脚底与触控区域，在实际小屏尺寸检查轮廓和前摇。资源随应用离线打包，声音沿用 `GameProps.playSound`。
4. **将横屏和禁止纵向滚动限定在游戏路由。** 当前 Activity 默认竖屏。实现时从应用的游戏路由进出管理方向请求和恢复，进入 `lane-defense` 后待横屏视口稳定再开始计时，离开时先暂停并存档，再恢复大厅竖屏。战场、选关、配队、图鉴、暂停、结算都占用固定视口，长内容用标签和按钮翻页。整个战场一屏可见，高度紧张时将单位卡移到侧栏。将纵向滚动限制作用在本游戏页面和弹层，测试滑动页面正文、棋盘和弹层时视口都不发生上下位移，同时测试边角格、系统返回和后台续局。 [应用路由](../src/App.tsx) · [Android 入口](../android/app/src/main/java/app/pocketarcade/MainActivity.java)

### 存档兼容和验收

- **存档按原规则恢复。** 当前 `round:<mode>` 使用快照版本 `1`，`active-mode` 记录活动关卡。恢复进行中的局时进入暂停，重新开始只清除当前局，关卡完成记录、`perfect:<id>` 和无尽纪录独立保存。改动出怪表、地图尺寸、数值上限或状态结构前，为旧局保留旧规则配置或编写并测试迁移。几何尺寸、地图规则、波表及无尽生成版本应能从快照确定。旧纪录按原关卡 ID 保留。
- **更新校验与无尽继承。** 现有 `readRound()` 将敌人 ID 与出怪表下标绑定，并检查敌人的原始路和类型。加入换路、变身或分裂前，将敌人实例 ID 与出怪来源分开，快照保存初始来源、当前位置与当前形态，以及动态敌人的 ID 分配状态。若增加道具、地形状态或技能计时，同步调整上下限校验、快照读写和无尽波间继承。用旧版快照和含新机制的快照验证恢复后继续步进的结果。
- **以实际布阵时间验平衡。** 教学关每关引入一个主要概念，普通关至少用两种合理阵容试通关。保留第六关「先产光」和「先铺火力」两条无漏怪测试。地图拉长后按敌人抵达第一处常用防御位的时间重新调首波、预警、射程和收入。现有灯笼草花费 60 光能，每 5 秒产 10，约 30 秒回本，可用于对照长棋盘是否让经济开局过强。记录漏怪路、漏怪时间和当时可用光能，优先据此调整出怪组合和路数压力。
- **合并前运行测试并实机复查。** 运行 `npm run verify:lane-defense` 和 `npm run build`。新增内容覆盖合法与非法输入、费用与冷却、效果恰好到期、胜负、存读档和波间继承等相关情况。横屏改造落地后，在小横屏和带挖孔的长屏检查 5 路 × 10 列边角格、全页面无纵向滑动及退出恢复竖屏。在飞行模式检查贴图、首次进入、转后台、续局、重开与存档，正式包另验覆盖升级。

## Android 打包和离线验证

本地打包使用 JDK 21、Android SDK Platform 35 和项目的 Gradle Wrapper。在 Android Studio 配置 SDK，或将 `ANDROID_HOME` 指向 SDK 目录。从仓库根目录执行以下命令。

```sh
npm run android:apk
```

`android:apk` 先检查类型、构建前端，通过 `cap sync android` 把 `dist/` 同步到 `android/app/src/main/assets/public/`，再执行 `assembleDebug`。产物是 `android/app/build/outputs/apk/debug/app-debug.apk`。Windows 可执行 `npm run android:sync`，再进入 `android/` 执行 `gradlew.bat assembleDebug`。首次安装依赖和构建可能需要网络，安装后的游戏使用包内资源。 [构建说明](../README.md)

正式构建使用 `npm run android:release`。通过环境变量 `POCKET_ARCADE_KEYSTORE`、`POCKET_ARCADE_STORE_PASSWORD`、`POCKET_ARCADE_KEY_ALIAS`、`POCKET_ARCADE_KEY_PASSWORD` 提供旧密钥，使用对应的 `POCKET_ARCADE_RELEASE_KEYSTORE`、`POCKET_ARCADE_RELEASE_STORE_PASSWORD`、`POCKET_ARCADE_RELEASE_KEY_ALIAS`、`POCKET_ARCADE_RELEASE_KEY_PASSWORD` 提供新密钥。脚本使用 Android SDK 的 `apksigner` 和 `signing/lineage.bin` 生成、验证轮换签名；两个密钥库和密码应保存在仓库外。调试构建继续使用旧签名（未配置时使用本机默认调试签名）。在已迁移到新签名的设备上，旧签名调试包可能无法覆盖安装。发布时递增 `android/app/build.gradle` 中的 `versionCode` 并同步 `versionName` 与 `package.json`。分发正式包保存为仓库根目录的 `pocket-arcade-release.apk`，用 `apksigner verify --print-certs` 验证后再提交。

| 配置项 | 用途 |
| --- | --- |
| `vite.config.ts` 的 `base` | `./`，让产物通过相对路径引用本地资源。 |
| `contentSecurityPolicy` | 构建阶段注入的内容安全策略。允许加载本地脚本、字体和图片，应用连接请求由 `connect-src 'none'` 禁用。 |
| `capacitor.config.ts` 的 `appId`、`appName`、`webDir` | 应用标识 `app.pocketarcade`、显示名「口袋街机」与构建目录 `dist`。 |
| `appendUserAgent` | 为 WebView 的 User-Agent 追加 `PocketArcade` 标记。 |
| `android.backgroundColor`、`android.adjustMarginsForEdgeToEdge` | WebView 背景色和贴边显示的边距调节方式。 |
| `minSdkVersion`、`compileSdkVersion`、`targetSdkVersion` | Android 原生配置中的最低安装 API（23）、编译 API（35）和目标 API（35）。 |
| `applicationId`、`versionCode`、`versionName` | 原生安装标识、系统比较用的版本号和展示版本号。覆盖安装需匹配应用标识和签名。 |
| `AndroidManifest.xml` 的 `screenOrientation`、`allowBackup` | Activity 锁定竖屏，应用清单关闭 Android 备份。 |

游戏图片、字体和图标随应用构建。接入新模块时，用本地文件导入插图、用 `lucide-react` 导入图标、用 `playSound()` 播放音效。提交前运行 `npm run build` 并验证大厅入口、操作、重开、返回和存档。在 Android 安装包中开启飞行模式复查首次启动及续局，再更新仓库的调试 APK。 [Capacitor 配置](../capacitor.config.ts) · [Android 清单](../android/app/src/main/AndroidManifest.xml)
