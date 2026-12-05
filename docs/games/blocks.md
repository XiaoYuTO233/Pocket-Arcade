# 俄罗斯方块开发文档

游戏 ID 为 `blocks`，路由为 `#/games/blocks`。

[返回开发者指引](../DEVELOPER_GUIDE.md#游戏开发文档) · [入口组件](../../src/games/FallingBlocks.tsx) · [方块样式](../../src/games/blocks/blocks.css)

## 规则和计分

棋盘显示 20 行、10 列，`hiddenRows` 在顶端提供两行旋转空间。`board` 存已锁定的方块，`active` 记录当前方块的种类、朝向和坐标，`queue` 是七袋随机生成的待出块序列。`landingPiece()` 同时用于计算幽灵投影和硬降终点。 [棋盘规则](../../src/games/blocks/engine.ts)

| 变量或函数 | 用途 |
| --- | --- |
| `standardKicks`、`longKicks` | SRS 旋转偏移表，其中 `longKicks` 用于 I 块，O 块旋转时占格保持原样。 |
| `lineScores`、`blockLevel()` | 一到四行的固定得分和每十行升一级的规则。 |
| `gravityInterval()`、`fallElapsed` | 普通下落间隔与距离下一次下落的已用毫秒数。 |
| `lockDelay`、`lockElapsed`、`lockResets` | 触底后的 500 毫秒锁定窗口、已用时间和触底调整次数。每块最多因调整重置 15 次。 |
| `held`、`repeatDelay`、`repeatInterval` | 用指针 ID 跟踪长按。左右连续移动的初始延迟为 145 毫秒，重复间隔为 50 毫秒。 |

## 暂停和存档

控制器处理帧更新、按键和后台暂停，把有盘面变化的状态保存到 `blocks` 游戏的 `round` 设置，并在恢复旧局时等待玩家点击「继续游戏」。手动重开通过 `clearSavedBlocks()` 清理本局状态。改动保存结构时更新格式校验并处理旧局兼容性。 [控制器](../../src/games/blocks/controller.ts) · [存档](../../src/games/blocks/storage.ts)

## 滑动和触控

棋盘的滑动输入在 `FallingBlocks.tsx` 处理。`swipe` 保存指针、起点与锁定的方向，`swipeSteps()` 用棋盘格宽把位移换成步数。横向和向下滑动通过 `moveBy()` 应用移动。硬降由底部按键触发。暂停、指针取消或当前方块锁定后，已有手势随即清除。 [触控界面](../../src/games/FallingBlocks.tsx)
