# 口袋街机开发者指引

口袋街机是一个用 React、TypeScript、Vite 和 Capacitor 构建的离线 Android 小游戏合集。大厅和游戏路由共享同一份注册表。各游戏的规则、资源、存档和扩展步骤收录在[游戏开发文档](#游戏开发文档)中。

## 本地运行

在仓库根目录运行开发命令。使用 Node.js 20.19 及以上的 20.x 版本，或 Node.js 22.12 及以上版本。

```sh
npm ci
npm run dev
```

按终端显示的地址打开大厅。`npm run typecheck` 检查类型，`npm run build` 检查类型并生成 `dist/`，`npm run preview` 预览生产构建。涉及资源加载或离线行为时，用生产构建复查，因为内容安全策略在构建时注入。 [构建脚本](../package.json) · [Vite 配置](../vite.config.ts)

## 项目结构

| 路径 | 职责 |
| --- | --- |
| [index.html](../index.html) · [src/main.tsx](../src/main.tsx) | Web 开发服务器与 Android WebView 共用的入口，挂载 React、加载本地字体和全局样式。 |
| [src/App.tsx](../src/App.tsx) · [src/styles.css](../src/styles.css) | 应用外壳、路由、游戏生命周期，以及主题和响应式布局。 |
| [src/components/](../src/components/) | `Lobby.tsx` 渲染大厅，`AppHeader.tsx` 提供返回、重开、音效和主题入口。 |
| [src/games/](../src/games/) | `registry.ts` 注册游戏，`types.ts` 定义接口。各游戏的入口组件和专用规则、渲染、存档文件见[游戏开发文档](#游戏开发文档)。 |
| [src/services/](../src/services/) | `navigation.ts` 管理哈希路由，`storage.ts` 按游戏隔离存储，`audio.ts` 合成音效。 |
| [src/assets/](../src/assets/) · [src/data/](../src/data/) · [public/licenses/](../public/licenses/) | 随应用打包的美术资源、数据和第三方许可。 |
| [docs/](./) · [docs/games/](games/) | 项目开发者指引与各游戏的独立开发文档。 |
| [package.json](../package.json) · [scripts/](../scripts/) · [CI 工作流](../.github/workflows/ci.yml) | 本地构建命令、游戏验证和签名脚本。CI 测试受支持的游戏并执行生产构建。 |
| [vite.config.ts](../vite.config.ts) · [capacitor.config.ts](../capacitor.config.ts) · [android/](../android/) | 前端离线构建配置、Capacitor 打包配置及 Android 原生工程。 |
| [signing/lineage.bin](../signing/lineage.bin) · [SHA256SUMS](../SHA256SUMS) | 正式包的签名轮换记录与仓库分发包的 SHA-256 校验值。 |
| [Debug APK](../pocket-arcade-debug.apk) · [Release APK](../pocket-arcade-release.apk) | 仓库分发的调试安装包与正式安装包。 |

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
| `registerActiveRoundReset?` | 注册当前局的重开清理回调，返回注销函数。需要时用它停掉旧控制器或清理当前关卡的临时状态。 |

### 路由和生命周期

1. 大厅的 `onOpenGame(id)` 调用 `openGame(id)`。它写入 `#/games/<id>`，并发出 `hashchange`。应用用 `gameHash(id)` 在注册表中匹配游戏。新注册项会自动出现在大厅，并可以通过对应哈希进入。
2. 回到大厅会卸载游戏组件。导航记录带 `pocketArcadeFromLobby` 时调用浏览器返回，否则跳转到 `lobbyHash`（`#/`）。Android 系统返回键在普通游戏页回大厅，在大厅退出应用。登记过专用返回规则的子页按应用路由处理。
3. 点「重新开始」时，应用调用已注册的当前关卡重开清理回调和游戏的 `clearSavedRound(storage)`，再递增 `round` 并以新的 React `key` 挂载游戏。游戏组件的初始状态和副作用会重新初始化。 [导航服务](../src/services/navigation.ts) · [应用入口](../src/App.tsx)

| `App.tsx` 变量 | 用途 |
| --- | --- |
| `preferences` | 全局主题和音效开关，从 `StorageService` 初始化，修改后立即保存。 |
| `round` | 手动重开的计数器，构成组件 `key` 的一部分。 |
| `hash` | 当前路由哈希，由 `useSyncExternalStore` 订阅。空哈希或未注册路由会显示大厅。 |
| `game`、`gameId`、`Game` | 当前注册项、它的 ID 和要挂载的组件。 |
| `storage` | 当前游戏的存储接口，按 `gameId` 建立并复用。 |
| `main`、`page`、`previousPage` | 主区域引用、当前页面和上次页面标识，用于切页后移动焦点并滚回顶部。 |

顶部导航的 `inGame` 控制返回和重开按钮的显示。事件由应用传入，`onBack` 负责导航，`onRestart` 负责重开，`onToggleSound` 和 `onToggleTheme` 分别切换全局设置。 [顶部导航](../src/components/AppHeader.tsx)

### 全局主题和音效

`preferences.theme` 接受 `dark` 或 `light`，默认 `dark`。`applyTheme()` 更新根节点的 `data-theme` 和页面的 `theme-color`。`preferences.soundEnabled` 默认开启，通过 `AudioService.setEnabled()` 同步给音效服务。 [全局样式](../src/styles.css) · [音效服务](../src/services/audio.ts)

| 变量 | 用途 |
| --- | --- |
| `--page`、`--header`、`--surface`、`--raised` | 页面、顶部导航、卡片和凸起交互区域的背景色。 |
| `--ink`、`--subtle`、`--quiet` | 主文字、辅助文字和低强调标签颜色。 |
| `--line`、`--accent`、`--accent-surface`、`--focus` | 分隔边线、强调色、强调面和键盘焦点颜色。 |
| `--shell-width`、`--header-height` | 大厅与导航的内容最大宽度，以及顶部导航的最小高度。 |
| `--card-ink`、`--card-light-ink` | 游戏卡片的强调色及浅色主题下的分类文字颜色。 |
| `--card-deep`、`--card-glow`、`--dot` | 游戏插图区的底色、渐变颜色和点阵颜色，由 `data-color` 决定。 |
| `patterns`、`SoundEffect` | 音效名到频率序列的映射及其键名类型。通用音效包括 `click`、`merge`、`enter`、`restart`。 |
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

### 注册到大厅

1. 在 `src/games/` 创建接收 `GameProps` 的页面组件。需要手动重开或续局时，提供清理本局存档的回调。游戏专用的规则、样式和存档说明放进 `docs/games/<id>.md`。
2. 在 `src/games/registry.ts` 导入组件、图标和可选的本地卡面或重开回调，然后将注册项加入 `gameRegistry`。示例中的 `TapScore` 和 `clearTapScoreRound` 来自新建的点按计分模块，`MousePointer2` 来自 `lucide-react`。

```ts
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
```

3. 大厅按注册顺序生成卡片和总数，路由由 `id` 生成。例如上面的入口是 `#/games/tap-score`。将专文加入下方索引，运行 `npm run build`，复查大厅卡片、直接进入路由、返回、重开、存档和离线资源加载。 [注册表](../src/games/registry.ts) · [大厅组件](../src/components/Lobby.tsx)

### 修改大厅和公共行为

| 修改目标 | 源码入口 |
| --- | --- |
| 游戏标题、分类、插图和卡片顺序 | [registry.ts](../src/games/registry.ts) |
| 大厅标题、卡片布局、数量和跳转入口 | [Lobby.tsx](../src/components/Lobby.tsx) · [styles.css](../src/styles.css) |
| 返回和重开逻辑 | [App.tsx](../src/App.tsx) · [navigation.ts](../src/services/navigation.ts) |
| 顶部按钮界面 | [AppHeader.tsx](../src/components/AppHeader.tsx) |
| 主题、间距和响应式布局 | [styles.css](../src/styles.css) |
| 音效音高和节奏 | [audio.ts](../src/services/audio.ts) |
| 通用存储格式、最高分和关卡进度接口 | [storage.ts](../src/services/storage.ts) |

游戏组件卸载时清理自己的计时器、全局监听和动画帧。游戏专用样式限定在本模块的容器内，可复用 `.game-layout`、`.game-heading`、`.game-stats` 和主题变量。

## 游戏开发文档

| 游戏 | 注册 ID | 开发文档 |
| --- | --- | --- |
| 2048 | `2048` | [合并规则、输入、续局与撤销](games/2048.md) |
| 贪吃蛇 | `snake` | [棋盘模式、转向、绘制与速度曲线](games/snake.md) |
| 俄罗斯方块 | `blocks` | [下落、旋转、触控与自动存档](games/blocks.md) |
| 数独闯关 | `sudoku` | [题库、新增关卡、候选笔记与验题](games/sudoku.md) |
| 数字华容道 | `sliding-puzzle` | [可解盘面、移动、计时与各阶纪录](games/sliding-puzzle.md) |
| 开心消消乐 | `happy-match` | [关卡、连消特效、动画与存档](games/happy-match.md) |
| 火山小跑龙 | `volcano-runner` | [跑酷物理、原创绘制、续局与校验](games/volcano-runner.md) |
| 萤火守夜 | `lane-defense` | [关卡、敌我单位、道具、地图与横屏开发](games/lane-defense.md) |
| 海上疾行 | `ocean-rush` | [冲浪物理、随机水道、横屏布局与续局纪录](games/ocean-rush.md) |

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

分发时同步更新根目录的调试和正式 APK，运行 `sha256sum pocket-arcade-release.apk pocket-arcade-debug.apk > SHA256SUMS` 生成校验值，并用 `sha256sum -c SHA256SUMS` 核对。用 `apksigner verify --print-certs` 校验两个 APK 的签名。正式包在安装有上一正式版本的设备上覆盖安装，确认旧存档与记录可以继续读取，再提交发布文件。 [安装包与校验值](../README.md)
