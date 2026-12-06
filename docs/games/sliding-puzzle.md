# 数字华容道开发文档

游戏 ID 为 `sliding-puzzle`，路由为 `#/games/sliding-puzzle`。

[返回开发者指引](../DEVELOPER_GUIDE.md#游戏开发文档) · [入口组件](../../src/games/SlidingPuzzle.tsx) · [规则](../../src/games/sliding/engine.ts) · [控制器](../../src/games/sliding/controller.ts) · [存档](../../src/games/sliding/storage.ts) · [测试](../../scripts/sliding.test.ts)

## 棋盘和输入

`sliding/engine.ts` 管理 3、4、5 阶数字排列、相邻移动、胜利判断和时间格式化。新局使用 Fisher–Yates 洗牌，再通过逆序数与空格行位置校正奇偶性，保证盘面可解；完成盘面不会作为新局出现。一次点按或滑动只移动一个与空格相邻的方块，方向键移动空格，第一步有效移动后开始计时。

## 生命周期和存档

`sliding/controller.ts` 管理 `ready`、`playing`、`paused` 和 `won` 四个阶段。使用单调时钟累计有效游玩时间，每次移动及每半秒保存一次；返回大厅、页面隐藏和原生后台事件都会暂停。离开时释放计时器、页面监听与 Capacitor 监听。顶部重开前通过 `registerActiveRoundReset` 停止旧控制器且不回写，再由 `clearSavedPuzzle()` 清除本局，避免卸载时覆盖已清空的存档。

`sliding/storage.ts` 将带 `version: 1` 的盘面保存到 `round`，包括 `size`、`tiles`、`moves`、`elapsedMs` 和 `phase`。读取时校验排列完整性、可解性、计数和阶段一致性，损坏存档会回退到新局。运行中的存档恢复为暂停状态。`size` 保存所选棋盘阶数，`records:<size>` 分别保存该阶数的通关次数、最少步数和最短毫秒数。后两者取更小值，不使用通用最高分接口。重开仅清除 `round`，不删除难度或纪录；恢复已完成盘面不会重复累计通关。

## 验证

运行 `npm run verify:sliding` 检查 1500 个固定种子随机盘面、移动边界、奇偶性、存档校验、最小纪录、后台暂停及手动重开。触控、键盘和样式修改后，应在生产预览中复查三种尺寸、深浅主题、续局、通关和换局确认。
