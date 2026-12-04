# 引导欢迎页 alpha 化移植方案（预览台 → 产品）

> 状态：**方案稿，待拍板**。本文只评估，不改产品代码。
> 目标：把 `scripts/dev/guide-preview/index.html` 里的「异形 alpha 欢迎页 → 点『开始使用』→ 普通指导面板」两阶段流程，落地到产品桌面独立窗 + CEP 面板。
> 真相源：`scripts/dev/guide-preview/index.html`（预览台，11-26 拍板的视觉基线）、`src/ui-next/onboarding/*`（产品引导）、`src/background.js`（桌面窗口）。

## 0. 结论先行

- 预览台那套流程**真实存在且完整**（`glow-full` → `btnStart` → `.solid`），产品从未移植过（`git log -S"glow-full" -- src/` 为空）。
- **12-03 拍板：产品的 alpha 欢迎页保留三张能力卡**（多语言 / 双主题 / 多端）。预览台里这三张卡是 `display:none` 隐藏的（11-26 极简还原，参考 mimocode），这是**有意分叉，不是漂移**——不要把"预览台没有卡"当成产品要对齐的目标。
- 这不是修 bug，是**一次跨平台视觉落地**。三个硬骨头：桌面窗口要变透明、CEP 窄面板 alpha 不能被裁、亮暗双主题 + reduced-motion 兼容。
- 建议分 **3 个阶段**推进，每阶段独立可验、可回退；阶段 1 先做桌面（宿主可控），阶段 2 再做 CEP，阶段 3 收尾分支协调。

## 1. 预览台 vs 产品：差异盘点（要移植的东西）

| 项 | 预览台（已有） | 产品现状 | 移植动作 |
|---|---|---|---|
| alpha 欢迎页 | `.frame.glow-full` 全透明 + 三枚光斑 + 四边线性遮罩羽化 | `.ob` 写死 `background:var(--is-bg)` 不透明 | 欢迎步需透明底 + 光云层 |
| 光云 | `.glow-field` 三枚 orb，`border-radius` 34%↔66% 摆动、位移、色温循环，blur 28px | 无 | 移植 CSS + DOM |
| 逻辑形变 | 主核纯色 blob + 8 值 border-radius，穿过 blur 可见 | 无 | 原样移植（别退回径向椭圆，实测会静止） |
| 四边羽化 | `mask-image` 横纵各 12% 淡出 + `mask-composite:intersect`，inset:0 | 无 | 原样移植（负 inset 在透明窗会出硬边） |
| 进场编排 | logo 1.8s（淡入→停留→缩放归位）、光云 delay .9s、字标 1.6s、副标题 1.75s、按钮 2s，全 `backwards` | 产品用 step 切换的 `ob-step-next/prev` 位移 | 欢迎步单独加进场；`backwards` 不能改成 `forwards`（否则按钮 hover 位移失效） |
| 两阶段切换 | `render()`：`cur===0 → glow-full`，`cur>0 → solid`，`btnStart → go(1)` | 7 步平铺、通用「下一步」 | 欢迎步加「开始使用」按钮 → 进第 2 步并切不透明面板 |
| 欢迎步内容 | 极简版：隐藏进度点、页脚、三张卡（`display:none`，DOM 仍保留）；只留 logo + 字标 + 一句副标题 + 主按钮 | `WelcomeStep` 有 logo + 字标 + 定位语 + 三张能力卡 | **保留三张卡**（12-03 拍板，与预览台有意分叉）；只隐藏进度点/页脚，卡继续显示 |
| 卡片可读性 | 预览台因隐藏卡，卡片本就无需压光云；若显示，注释里已有 `.step[data-i="0"] .card` 的半透明白 + blur 写法可参考 | 卡片用不透明 `var(--is-card)`，压在亮光云上会丢失对比 | **新增**：欢迎步三张卡改半透明白（亮）/深墨绿（暗）+ `backdrop-filter:blur`，边框/文字走主题 token，保证亮光云上可读 |
| solid 动态底 | `.solid-glow` 两枚 orb，复用同套 token，压淡 + blur 44px | 无 | 可选移植（优先级低） |
| 主题色 | 暗色黄绿+青、亮色砖橙+紫，欢迎页深字压亮光云 | 产品 token 只有 `--is-glow` 阴影，无 `--is-glow-1/2/3` RGB | **新增 token**（三语主题各一套），不改原 `--is-glow` |
| reduced-motion | `.no-motion` + `@media` 双重：动画全停、元素可见 | 产品已有 `ob-*` 的 reduce 处理 | 沿用双重写法（预览台靠 `.no-motion` 供 dev 开关，产品只需 `@media`） |
| logo 资源 | 外部 `<image href="isparta-next-media-state-cycle-loop.svg">` | `WelcomeDemo.vue` 同样外部引用 | app:// 协议下相对路径要实测，必要时内联或改绝对 URL |

## 2. 三阶段实施

### 阶段 1 · 桌面独立窗（先做，宿主可控、可回退）

**主进程 `src/background.js`（引导窗）**

| 改动 | 说明 |
|---|---|
| `transparent: true` + 去掉/改 `backgroundColor:'#0c0f0e'` | 透明窗是 alpha 的前提。mac 上 frameless 窗口需额外验证阴影/圆角行为。 |
| 窗口尺寸常量复核 | 现 `OB_WIDTH=1120 / OB_HEIGHT=780`（预览台桌面 760×500 只是舞台里的示意尺寸）；光云按百分比铺满，尺寸不变即可。 |
| 加真机 alpha 验证脚本 | 复用 `verify-transparent-preview.cjs` 思路：`capturePage()` 取四边 + 中心像素，断言四边 alpha≈0、中心有光云；**必须钉相位**（`animation-delay` 负值 + `paused`）否则采样随动画漂移。 |

**渲染层 `src/ui-next/onboarding/`**

| 文件 | 改动 |
|---|---|
| `steps/WelcomeStep.vue` | 欢迎步：logo + 字标 + 副标题 + **三张能力卡（保留原样）** + 「开始使用」主按钮；只隐藏进度点/页脚。加 `glow-full` 相关 class 判定。 |
| `Onboarding.vue` | 外壳 `.ob` 欢迎步去背景（`background:transparent`）；欢迎步隐藏 `.ob-dots` / `.ob-foot`；新增 `next()` 时从欢迎步切到不透明面板的 class 切换（`glow-full` → `solid`）。 |
| 新 `styles/_glow.scss`（或并入 `ui.scss`） | 移植 `.glow-field` / `.solid-glow` / 三组 keyframes / 进场编排 / reduce 分支。用产品 token 变量，不硬编码色值。 |
| `styles/tokens.css` | 暗/亮两套新增 `--is-glow-1/2/3`（RGB 分量）、`--is-glow-op`、`--is-solid-glow-op`；语义名沿用预览台，避免两份漂移。 |
| `demos/WelcomeDemo.vue` | 进场动画挂到 logo 容器（预览台挂 `.demo--brand`），保留 `<image href>` 引用。验证 app:// 下 SVG 能加载。 |

**i18n**：`obDone`（开始使用）、`obWelcomeSub` 三语已存在，复用即可，**不新增 key**。

### 阶段 2 · CEP 面板

| 改动 | 说明 |
|---|---|
| `RootGate.vue` 浮层承载 | CEP 的引导是工作台上的浮层（`overlay = !isStandalone && state.open`），背后是 AE 面板 UI 而非桌面；alpha 透出的观感与桌面不同，需实机截图确认是否可接受。 |
| 窄面板光云 | 预览台 CEP 舞台 520×560；产品 CEP 常见 380–480 宽。四边 12% 羽化在窄面板会吃掉更多中央区域，需调 `%`/blur 值，并用 `verify-transparent-preview.cjs` 的 cep 尺寸跑一遍。 |
| 顶栏/页脚 | CEP 引导窗没有自绘窗口按钮（`.ob--cep`），光云铺满含顶底栏的写法要确认不遮挡设置胶囊。 |
| `Onboarding.vue` 的 `.ob--cep` 分支 | 欢迎步极简 + solid 切换在 CEP 下的布局单独验（复用现有 `bp-compact` 断点）。 |

### 阶段 3 · 分支协调与收尾

| 项 | 说明 |
|---|---|
| 升级复播（`state.mode==='upgrade'`） | 桌面当前算出 `upgrade` 却无渲染路径；CEP 走 `OnboardingWhatsNew.vue` 单屏。移植时需明确：升级后桌面是弹 alpha 欢迎页、还是补上 What's New 单屏（**产品决策，需拍板**）。 |
| `skip` / `finish` / 关窗 | 现有 `onboarding.finish()` 写完成标记 + 显示主窗（关窗路径已修好），两阶段切换不能破坏这条收尾链。 |
| dev 验证脚本 | `scripts/dev/verify-onboarding-preload.js`（已修）、`verify-onboarding-window.mjs`、`verify-transparent-preview.cjs`（需按产品窗口改造）。 |
| CEP 兼容守卫 | `node scripts/dev/check.js cep` 必跑；三语 key 齐全、共享源未分叉。 |
| L1 守卫（新） | `scripts/onboarding-alpha-welcome.l1.js`：验欢迎步 class 切换、按钮 → `next()`、token 三套齐全、reduce 分支存在；**负向对照**：把 `glow-full` 切回不透明，用例必须变红。 |
| 真机验收 | 桌面 Electron 离屏 + CEP dev 位各跑一次，截图四边 alpha 与光云形变相位差。 |

### 阶段 4 · 交付验收环境（三端启动，务必执行）

代码改完、守卫跑绿后，最后把三端热更新环境全部起起来供人工点测——**这是交付的一部分，不是可选项**。

| 端 | 启动命令 | 端口 | 人工验什么 |
|---|---|---|---|
| 桌面 dev | `npm run dev`（先 `unset ELECTRON_RUN_AS_NODE`） | 8081 dev server + Electron 窗口 | 点顶栏/侧栏 `(?)` → alpha 欢迎页 →「开始使用」→ 指导面板；闪一下是两窗交接，PID 不变即正常 |
| CEP 扩展热更新 | `node scripts/dev/cep-mode.js dev` | 8082 HMR | AE 菜单 `io.github.isparta-next · DEV`；刷新 = 关面板再开（无 Ctrl+R） |
| 落地页构建更新 | `npm run landing:serve`（内含 `generate-dev-stats` + `sync-screenshots` 同步产物）或 `node scripts/dev/preview.js landing`（零依赖静态服务） | 8080 | 落地页是零依赖静态站、无传统构建步骤；同步截图/产物后重新预览，确认视觉未被移植破坏 |

执行约定（来自项目踩坑记录）：
- 三个都是**常驻服务，必须后台启动**（`run_in_background`）；前台跑会被超时 SIGTERM 杀整棵进程树。
- **串行起**，不要并行——并行会资源竞争导致真机 verify 卡在 boot。
- 收工关服务用 `taskkill /PID <顶层PID> /T /F`（Git Bash 会把 `/PID` 误转路径，用 PowerShell 执行）。
- CEP dev 位收工需 `node scripts/dev/cep-mode.js restore`，不碰系统级真实版与源码 manifest。
- 端口对应：8080 落地页 / 8081 桌面 dev server / 8082 CEP HMR，三者互不冲突。

## 3. 改动清单（按文件）

| 文件 | 类型 | 阶段 |
|---|---|---|
| `src/background.js` | 改（引导窗 `transparent:true` / 去 `backgroundColor`） | 1 |
| `src/ui-next/onboarding/steps/WelcomeStep.vue` | 改（保留三张卡 + 开始使用按钮 + 卡片可读性样式） | 1 |
| `src/ui-next/onboarding/Onboarding.vue` | 改（透明底 / 隐藏点脚 / 两阶段 class 切换） | 1、2 |
| `src/ui-next/onboarding/demos/WelcomeDemo.vue` | 改（进场动画挂载点 / SVG 路径） | 1 |
| `src/ui-next/styles/tokens.css` | 改（新增 `--is-glow-*` 双主题 token） | 1 |
| `src/ui-next/styles/_glow.scss`（新）或 `ui.scss` | 新增/改（光云 / 形变 / 进场 / reduce） | 1 |
| `src/ui-next/views/RootGate.vue` | 可能改（升级复播分支协调） | 3 |
| `scripts/onboarding-alpha-welcome.l1.js`（新） | 新增守卫 | 3 |
| `scripts/dev/verify-transparent-preview.cjs`（改或派生） | 真机 alpha 验证 | 1、2 |
| i18n 三语 | 复用现有 key，预计不改 | — |

## 4. 风险与不做的事

- **窗口透明是系统级行为**：Windows 上 `transparent:true` + `frame:false` 组合需实机验阴影与拖动；mac 上 frameless 透明窗可能失去系统按钮（若影响，考虑只在该窗透明、主窗保持不透明）。
- **别把光云渐变退回径向椭圆**：预览台注释明确记录——radial-gradient 等值线恒为椭圆、削角落在透明区，blur 后永远静止，用户已否决。
- **别用 `forwards` 填充进场动画**：会锁死 transform 让「开始使用」按钮 hover 位移永久失效。
- **别在非欢迎步启用 alpha**：预览台刻意 `cur>0` 切不透明方板，从架构上根除"边角裁切"拉扯；产品照搬这个分工。
- **三张卡是刻意分叉，别被"对齐预览台"带走**：预览台 `display:none` 隐藏卡是 11-26 极简还原（mimocode 风格），产品 12-03 拍板保留卡。移植时只借 alpha/光云/进场/两阶段切换，不借"隐藏三张卡"这条；卡片可读性另按上面的半透明+blur 方案做。
- **CEP 与桌面观感不同**：CEP 浮层背后是 AE 面板，alpha 透出的不是桌面，效果需实机确认，不预设一定能看。
- **本方案不含**：落地页 splash（那是另一套）、更新说明弹窗补桌面端（另一个产品决策）。

## 5. 验收清单（每阶段）

- [ ] 欢迎步四边 alpha≈0、中心有光云（真机截图 + 像素采样，钉相位）
- [ ] 光云形变在相邻相位 alpha 平均绝对差 > 10（证明「活的异形」而非静止椭圆）
- [ ] logo 进场：淡入→停留→缩放归位→字标/按钮依次出现，时序与预览台一致
- [ ] **欢迎页三张能力卡保留可见**（多语言/双主题/多端），亮/暗主题下压在光云上文字可读（半透明 + blur 生效，非不透明方板）
- [ ] 点「开始使用」→ 进第 2 步、切不透明面板、光云关闭，进度点/页脚出现
- [ ] 亮/暗主题光云配色正确，欢迎页深字压亮光云可读
- [ ] `prefers-reduced-motion` 下动画全停、元素可见、无隐藏起始态
- [ ] CEP 窄面板（380–480 宽）下光云不被裁、设置胶囊可点
- [ ] 升级复播 / 跳过 / 关窗路径不被两阶段切换破坏
- [ ] 三语 key 齐全、CEP 兼容守卫绿、L1 守卫含负向对照
