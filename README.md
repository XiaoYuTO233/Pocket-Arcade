# 口袋街机 Pocket Arcade

基于 React、Vite、TypeScript、Tailwind CSS 与 Capacitor 的离线 Android 小游戏合集。包含大厅、全局主题和音效设置、统一导航，以及可玩的 2048 无限撤销版、数独闯关、俄罗斯方块、贪吃蛇、数字华容道、开心消消乐、火山小跑龙和萤火守夜。

游戏安装包、项目结构和新游戏接入示例均可在仓库中查看。 [正式 APK](pocket-arcade-release.apk) · [调试 APK](pocket-arcade-debug.apk) · [SHA-256 校验值](SHA256SUMS) · [开发者指引](docs/DEVELOPER_GUIDE.md)

当前正式版本为 **0.4.2**（Android `versionCode` 为 `6`），仓库中的调试 APK 使用相同版本。正式包包含从原签名到个人签名的签名历史，可用于兼容的旧版覆盖更新并保留存档。日常安装推荐正式 APK。

## 2048 无限撤销版

滑动棋盘，或用方向键和 WASD 移动方块。每次有效移动可通过「撤销」按钮或 Ctrl+Z 回退，最高分独立保存。达成 2048 后可继续，棋盘无法移动后可撤销或用顶部按钮重开。

游戏会自动保存棋盘、当前得分和撤销记录，返回大厅或关闭应用后，可在重新进入 2048 时接着玩。手动点击「重新开始」会开新局并保留最高分。同源浏览器中的旧版最高分会并入本地纪录。原仓库的单文件版依然可以独立运行。 [独立 2048](https://github.com/XiaoYuTO233/2048-Unlimited-Undo-Edition)

## 数独闯关

内置十道按难度由低到高排列的题目，可任选一关。通关后会保存本关最佳用时。棋盘支持同宫同行同列和同数字高亮、候选笔记、擦除与提示。

点击「暂停」会遮住棋盘、停止计时并保存本关的填数和候选笔记。暂停后退出，再进入同一关可继续作答。作答中退出，下次从题面重新开始。

## 俄罗斯方块

使用屏幕底部按键左右移动、软降、顺时针或逆时针旋转，以及硬降。左右和软降支持长按，旋转可与软降同时操作。每累计消除十行升一级，单次消除一到四行分别得 100、300、500、800 分。

在棋盘上左右滑可逐格移动，下滑逐格软降。使用底部硬降键可让方块立即落底。

本局自动保存，离开后重新进入可点「继续游戏」。切到后台时会暂停。顶部「重新开始」会开新局并保留最高分。

## 贪吃蛇

使用底部十字键或在 Canvas 棋盘上滑动转向。经典模式撞墙结束，穿墙模式从另一侧出现。吃到食物会长一格、得一分并加快移动。用十字键中心暂停，或点击棋盘上的「继续游戏」接着玩。模式和最高分保存在本地。

开局每格移动间隔为 **420 毫秒**，吃到第一个食物后约为 **399 毫秒**。按每秒移动的格数计算，开局速度为初版的一半，每次吃到食物带来的速度增量为初版的三分之二。

## 数字华容道

提供 3×3 入门、4×4 经典和 5×5 挑战三种棋盘。点按空格旁的方块，或将相邻方块朝空格滑动，把数字从左到右、从上到下依次归位，最后将空格留在右下角。键盘方向键可移动空格。新局会校验排列奇偶性，保证有解且尚未完成。

第一步有效移动后开始计时。每次移动自动保存，返回大厅、关闭页面或切到后台会保存并暂停，重新进入后点击「继续游戏」恢复。每种棋盘分别记录通关次数、最少步数和最短用时。「换一局」、切换难度和顶部重开均保留长期纪录；进行中的盘面在换局或切换难度前会提示确认。

运行 `npm run verify:sliding` 验证随机盘面的可解性、移动边界、存档校验、计时暂停和重开行为。

## 开心消消乐

内置十二个依次解锁的三消关卡。点选两个相邻水果或滑动交换，横向、纵向三个及以上同色水果即可消除，随后自动下落、补充并结算连消。无效交换不扣步数。关卡逐步加入指定水果收集和冰块清除目标，需要在剩余步数内完成全部目标。

四连生成横向或纵向条纹，交换条纹即可清除对应整行或整列；五连生成彩虹球，与水果交换可清除所有同色水果，与另一颗彩虹交换可清全盘。特殊方块可以连锁触发。「提示一步」标出可用交换；无可用交换时自动整理棋盘。

每步先保存完整结算结果，再播放动画，动画中返回或关闭页面也能保留进度。暂停、切到后台和返回大厅都会保存，重新进入可继续上次关卡。顶部重开只重置当前关卡，各关最佳得分、星级和解锁进度独立保留。通关获得一星；剩余步数达到本关初始步数的 20% 和 40% 时各加一星。

键盘方向键移动焦点，空格或回车选中，Shift＋方向键交换。运行 `npm run verify:match3` 检查三消、特效、连消、关卡目标、存档和生命周期。

## 火山小跑龙

原创火山岛主题的无尽跑酷。小恐龙自动奔跑，点按画面或「跳跃」按钮越过岩块、裂缝和蒸汽，按住「下蹲」通过石拱。蒸汽先预警再喷发；距离按每 100 个场景单位计一米，开局约每秒 2.4 米，最高每秒 4.3 米；旧纪录统一按新比例显示。速度逐步提高并有上限，障碍间距为跳跃、落地和反应留出空间。

支持空格、↑ 或 W 跳跃，↓ 或 S 下蹲，P 或 Esc 暂停。奔跑、跳跃、下蹲和碰撞有对应动作，跳跃、碰撞、里程和刷新纪录有合成音效，遵循全局开关。画面支持深浅主题及系统减少动态效果设置。

本局自动保存角色、前方障碍、速度和随机状态。返回大厅、关闭页面或切到后台后可恢复为暂停状态，继续前显示三秒倒计时。重新开始只清除本局，保留最高距离、已完成次数及累计距离。重复进入结算不会重复累计。

运行 `npm run verify:runner` 校验固定步长物理、障碍可通过性、存档和倒计时生命周期。

## 萤火守夜

原创离线分路塔防。横屏战役分为苔灯营地、雾溪木桥、风啸树冠三章，共十二关。先布阵再开战，后期先选最多五种已解锁友军。雾溪积水禁止部署，树冠顺风让敌人提速，终关首领会预警后换路。选关页的「教学与无尽」保留原有六关，通关后解锁无尽守夜。

从雾溪木桥开始逐步解锁树脂炮、破甲蜂、根须索和织露蛾，用群伤、重甲克制、陷阱和护盾应对蚀苔虫、跳枝虫和抱卵虫。花 15 光能使用照明弹，可在 14 秒内让指定路线的来袭预警提前 2 秒。选关、配队和战斗均在横屏一屏内操作。

返回大厅、刷新或切到后台后会保存本局，进行中的盘面以暂停状态恢复。更新前的战斗沿用原出怪表，重新开局即可体验新阵容和敌人。顶部重开仅清除当前所选关卡或无尽局，不影响其他关卡或长期记录。所有资源随应用打包。运行 `npm run verify:lane-defense` 验证关卡可通、数值试算、续局和无尽波次。

仓库中的 0.4.2 调试与正式 APK 包含六关原型。横屏战役可从本分支源码构建体验。 [萤火守夜开发文档](docs/games/lane-defense.md)

## 本地开发

使用 Node.js 20.19+ 或 22.12+。

```sh
npm ci
npm run dev
npm run build
```

`npm run build` 校验 TypeScript 并生成 `dist/`。字体、插图、图标和脚本均随构建产物提供。音效由 Web Audio API 合成，偏好、最高分和关卡进度由 `localStorage` 保存。

## Android 构建

准备 Android Studio 或 Android SDK 命令行工具、JDK 21 与 Android SDK Platform 35，并接受 SDK 许可。Gradle 会按需下载 Build Tools。通过 `ANDROID_HOME` 或 Android Studio 配置 SDK 路径。

```sh
npm ci
npm run android:apk
```

调试 APK 生成于 `android/app/build/outputs/apk/debug/app-debug.apk`。首次构建需要下载 npm 和 Gradle 依赖，应用运行时使用 APK 内的资源。应用默认竖屏，进入萤火守夜切换横屏。系统返回键在游戏页返回大厅。

调试包使用旧签名：通过环境变量提供 `POCKET_ARCADE_KEYSTORE`（PKCS#12 文件路径）、`POCKET_ARCADE_STORE_PASSWORD`、`POCKET_ARCADE_KEY_ALIAS` 和 `POCKET_ARCADE_KEY_PASSWORD`。未提供时使用本机默认调试签名。正式包另外需要 `POCKET_ARCADE_RELEASE_KEYSTORE`、`POCKET_ARCADE_RELEASE_STORE_PASSWORD`、`POCKET_ARCADE_RELEASE_KEY_ALIAS` 和 `POCKET_ARCADE_RELEASE_KEY_PASSWORD`；运行 `npm run android:release` 会用新旧密钥和 `signing/lineage.bin` 签名并验证 `android/app/build/outputs/apk/release/app-release.apk`。需要配置 `ANDROID_HOME` 或 `APKSIGNER`。旧设备会按 Android 的签名轮换兼容机制验证旧签名；迁移到新签名的设备可能无法再覆盖安装仅使用旧签名的调试包。密钥和密码不要提交到仓库。

也可以运行 `npm run android:sync` 同步资源，再用 `npm run android:open` 在 Android Studio 中打开。Windows 命令行可在同步后进入 `android` 目录运行 `gradlew.bat assembleDebug`。

## 目录

```text
src/
├── App.tsx              # 游戏容器、路由、主题与音效设置
├── components/         # 大厅与统一顶部导航
├── games/
│   ├── types.ts        # GameModule 与 GameProps
│   ├── registry.ts     # 游戏注册表
│   └── *.tsx           # 游戏组件与共用占位页
├── services/           # 本地存储、音效合成、导航
└── assets/             # 本地像素插图
android/                # Capacitor Android 工程
public/licenses/        # 随应用分发的依赖许可
```

## 注册新游戏

编写接收 `GameProps` 的组件，并在 `src/games/registry.ts` 中导入组件和本地图标、加入一条注册项。使用稳定且唯一的 `id` 保持已有存档可读。大厅会自动生成入口。

```tsx
{ id: 'new-game', title: '新游戏', description: '简要说明玩法', icon: Gamepad2, component: NewGame, hasLevels: false, category: '街机' },
```

可选的 `artwork` 接受本地图片导入，省略时卡片使用 `icon`。可选的 `color` 支持 `amber`、`green`、`blue` 和 `purple`。关卡型游戏将 `hasLevels` 设为 `true`。

组件可通过 `storage.getHighScore()` 和 `storage.saveHighScore(score)` 读取或刷新纪录，通过 `storage.completeLevel(level)` 和 `storage.getCompletedLevels()` 管理从 1 开始的通关编号，并用 `getSetting(key, fallback)` 和 `setSetting(key, value)` 保存游戏设置。调用 `playSound('click')` 等方法时，合成器会遵循全局音效开关。

顶部的重新开始按钮会在重新挂载组件前调用注册项可选的 `clearSavedRound`，供游戏清除本局存档。若玩法使用计时器、动画帧或监听器，在 React effect 的清理函数中释放资源。
