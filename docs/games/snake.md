# 贪吃蛇开发文档

游戏 ID 为 `snake`，路由为 `#/games/snake`。

[返回开发者指引](../DEVELOPER_GUIDE.md#游戏开发文档) · [入口组件](../../src/games/Snake.tsx) · [游戏样式](../../src/games/snake/snake.css)

## 棋盘和输入

`gridSize` 决定 Canvas 正方形网格大小，`body[0]` 是蛇头。`advanceSnake()` 按方向推进一格。在经典模式中越界结束，在穿墙模式中越界时坐标循环到对侧。食物从空格中选取，吃到食物后 `score` 加一，并用 `moveInterval()` 缩短下一步等待时间。 [规则](../../src/games/snake/engine.ts)

`turns` 最多缓存两个转向。十字键和画布滑动都调用 `turn()`，由 `canTurn()` 拦截反向输入。每次移动只消耗一个排队方向。暂停时清除计时器和输入队列，继续时基于当前盘面重新计时。模式使用 `snake` 的 `mode` 设置，最高分通过 `GameStorage` 保存。 [控制器](../../src/games/snake/controller.ts)

`drawSnake()` 根据画布显示宽度和设备像素比绘制网格、蛇身及食物。盘面变化、容器尺寸变化和主题切换都会重绘。游戏使用单个 Canvas 绘制棋盘。 [绘制](../../src/games/snake/canvas.ts)

## 移速和计时

`moveInterval(score)` 根据已吃食物数计算下一步的等待毫秒数。`schedule()` 每移动一步后读取新的分数，并用这个间隔设置下一次计时器，所以吃到食物后从下一步开始加速。 [速度计算](../../src/games/snake/engine.ts) · [计时器](../../src/games/snake/controller.ts)

| 变量 | 用途 |
| --- | --- |
| `previousStartInterval`、`previousStartSpeed` | 初版的开局间隔为 210 毫秒，基准速度为 `1000 / 210` 格每秒。 |
| `previousSpeed` | 初版在当前分数下的速度，按照 `1000 / Math.max(80, 210 - score * 8)` 换算为格每秒。 |
| `startSpeed` | 当前开局速度，取初版基准速度的一半。 |
| `foodSpeed` | 当前由食物累计增加的速度，取初版当前速度与初版开局速度之差的三分之二。 |

当前速度为 `startSpeed + foodSpeed`，每格间隔为 `1000 / (startSpeed + foodSpeed)`。开局为 420 毫秒，吃到第一个食物后约为 398.93 毫秒。从第 17 个食物起，每格间隔稳定在约 132.63 毫秒，约每秒 7.54 格。经典和穿墙模式共用这一速度曲线。
