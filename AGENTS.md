# iSparta-next 开发约定

> 给人 / Agent 共用。动手前先读本文，**优先复用仓库已有脚本与流程**，不要重复发明。

## 1. 仓库与运行

| 用途 | 用法（PowerShell，仓库根 `F:\iSparta` 或你的克隆路径） |
|------|----------------------------------------------------------|
| Electron 开发 | `npm run dev`，或 `scripts\dev\run-dev.cmd`（日志：`dev.log` / `dev.err` / `dev.status`） |
| 一键开发预览 | `npm run dev:all`（落地页 8080 + Web 8081 + CEP 8082）；`dev:all:electron` 再加 Electron；或 `scripts\dev\run-all-dev.cmd` |
| 依赖安装 | `scripts\dev\run-npm-install.cmd` / `run-clean-install.cmd` / `run-electron-install.cmd` |
| AE CEP 开发（**默认 HMR**） | `node scripts/dev/cep-mode.js dev`（独立 `.dev` 位→8082，**源码 manifest 永不改写**）；刷新=**关面板再开（无 Ctrl+R）**。收工 `... restore`。出包才 `build:cep`。旧 `dev:cep` 已转发到此，勿直接改源码 manifest |
| CEP 铁律 | MainPath **禁 http://**；**真机 / 生产禁 mock**（dev 浏览器预览可显式 `?mock=1`，见下）；桥 `/lib/`|`../lib/`；外链 `cep.util.openURLInDefaultBrowser` |
| CEP 载荷/扩展 zip | `npm run prepare:cep`（`build/cep-payload/`，含 `install/` 安装辅助）；`npm run pack:cep:win` / `pack:cep:mac`（`dist/*-cep-*-{win,mac}-x64.zip`，**安装辅助按平台取子集**，见下） |
| **全量守卫** | `npm test`（全量 L1，纯 Node、几十秒；`--list` 看支数）；过滤 `npm test -- landing`；单支 `node scripts\<名字>.l1.js`。详见 §1.2 |
| 更新逻辑测试 | `node scripts\updateCheck.l1.js`；fixture：`scripts\fixture-github.js` |
| APNG 质量链路测试 | `node scripts\apng-quality-chain.l1.js`；验证 apngquant 量化产物接回 apngopt（否则 quality 设值无效） |
| 量化静默失败守卫 | `node scripts\quant-silent-failure.l1.js`；验证 apngquant 被 OOM-kill / 段错误 / 非零异常码终止（stdout+stderr 全空、error 仅 "Command failed"）时降级无损母版继续而非「生成失败 / 转换中断」，且带诊断输出或 cancelled 的真实失败照常抛出；另守 exitCode/signal 三端透传与并发帧数权重 |
| 序列导入分组测试 | `node scripts\import-sequence-a02.l1.js`；走真实 `readerFiles` 全链路验证 9 种文件名形态分组（含双重扩展名 `ah16_06.pcx.png`、不从 01 起始、多前缀拆分；自造+自清 fixture） |
| 预估角标测试 | `node scripts\estimate-badge.l1.js`；验证角标按格式轮换的纯函数（formatLetter / humanSizeCompact / pickEstDetail）与 estimateOutput 分格式明细、逐格式 over 标记 |
| 色深压缩测试 | `node scripts\palette-compress.l1.js`；验证 `src\util\paletteConfig.js`（档位吸附 / 旧配置回退 quality / 逐级降色数）、apngCompress 色数参数分发、applyStartPlan 色深规划、apng2gif→gifsicle GIF 色深链路（`--colors N` + 失败兜底） |
| 体积闸测试 | `node scripts\sizeGate.l1.js`；验证 sizeGate 双路线重试（quality 逐级降 / colors 逐档降色数）、临时产物路径与原始 quality 恢复（沙箱 path 用 posix 形态，与 sizes 键一致） |
| 覆盖源文件三选测试 | `node scripts\overwrite-choice.l1.js`；验证预检弹窗三选的后果：直接覆盖（写 `overwriteSource` 授权）/ 加后缀另存（按格式写实际产物名）/ 取消（零副作用），双平台 + 三语 key |
| 全局设置迁移守卫 | `node scripts\global-frame-rate.l1.js`；验证帧率 / 输出后缀 / 输出路径模板三组启动迁移都只跑一次，用户显式填写的旧默认值不再被覆盖（issue #3 后续评论） |
| 全局设置写入守卫 | `node scripts\global-settings-write.l1.js`；验证设置面板保存的叶子级 diff-merge 不回滚期间其他入口的写入、debugLog 归一保留 port、基线必须取归一前原始值 |
| bridge path 面守卫 | `node scripts\bridge-path-surface.l1.js`；**renderer 侧 path 只有 join/dirname/basename/sep**（bridge 契约，见 `docs/BRIDGE.md` §2.3）。新增代码误用 `path.extname` 等面外方法 → 桌面真机抛 `path.xxx is not a function`，且浏览器 mock 因 `isMockEnv()` 短路预检碰不到、L1 沙箱注入真 node path 又会掩盖成绿灯。守卫会精确报出文件+行号；需「去扩展名文件名」用 `src\util\pathUtil.js` 的 `basenameNoExt()` |
| 剪贴板复制测试 | `node scripts\clipboard-copy-script.l1.js`；验证「复制输出文件到剪贴板」命令构造单一源 `src\util\clipboardScript.js`（PowerShell `@($paths)` 展开陷阱：`@()` 绝不能包住 `ConvertFrom-Json` 管道，否则多文件复制必失败）与桌面 / CEP 两个调用点不再手抄脚本，含内存变异负向对照 |
| CEP 兼容守卫 | `node scripts\dev\check.js cep`；静态检查桌面/CEP 共享源未分叉、关键宿主门控存在、三语 key 齐。**改任何桌面 UI / 交互逻辑后必须跑**（见 §8.6） |
| 图标再生 | 见 `scripts\build-app-icons.js`、`scripts\make-icons-from-png.py`、`scripts\make-installer-images.py`（勿手改位图当源） |

### 1.1 统一入口脚本（`scripts/dev/`）——**先查这里，不要现敲命令**

预览 / 构建 / 测试 / 体检四类高频流程都收敛成四个 JS 入口，各自配一个双击友好的 `.cmd` 包装（`test.js` 的快捷方式是 `npm test` 与 `run-test.cmd`）。
它们固化的是**踩过的坑**（删除守卫豁免、CEP 产物漂移、端口顺延抢答），绕过它们直接手敲原命令会重新踩一遍。

| 入口 | 子命令 / 目标 | 用途 |
|------|---------------|------|
| `scripts\dev\preview.js`<br>`scripts\dev\run-preview.cmd` | `guide` :8090 · `landing` :8080 · `web` :8081 · `desktop` :8081 · `cep` :8082 | 起服务 → **按页面独有标记确认「应答方确实是我们」** → 打开默认浏览器。`--port N` 指定端口，`--no-open` 只起服务，`--mock`（仅 `cep`）自动附加 `?mock=1` 打开 CEP mockup |
| `scripts\dev\build.js`<br>`scripts\dev\run-build-win.cmd`<br>`scripts\dev\run-build-cep.cmd` | `win` · `cep` · `mac-pkg`；`--backup` · `--dry`(`-n`) | 构建入口。mac-pkg 从已构建 `.app` 生成系统级安装包。 |
| `scripts\dev\test.js`<br>`scripts\dev\run-test.cmd`<br>（`npm test`） | 过滤词… · `-v/--verbose` · `--bail` · `--list` · `--timeout <ms>` | 全量 L1 守卫聚合：自动发现 `scripts/*.l1.js`，逐支独立进程跑、按退出码判定、汇总 passed/failed。`--list` 看清单，`npm test -- onboarding` 只跑相关。 |
| `scripts\dev\check.js`<br>`scripts\dev\run-check.cmd` | `lint` · `test` · `pack` · `version` · `ports` · `cep` · `all` | 体检：lint / 全量守卫 / `doctor:pack` 出包自检 / 版本一致性 / 8080–8099 端口占用与**归属识别**（附可复制 `taskkill`）/ CEP 兼容静态守卫（§8.6） |

```powershell
node scripts\dev\preview.js guide            # 引导页原型台
node scripts\dev\preview.js cep --mock        # CEP 浏览器 mockup：:8082/?mock=1（示例合成树）
node scripts\dev\build.js win                # 本机打 Windows 安装包
node scripts\dev\build.js cep                # 仅需要本地 CEP 产物时重建
node scripts/dev/build.js mac-pkg             # macOS 从已构建 .app 打 pkg
npm test                                     # 全量 L1 守卫（--list 看清单）
npm test -- landing onboarding               # 只跑名字含 landing / onboarding 的
node scripts\dev\check.js all                # lint + test + pack + version + cep + ports
```

预览入口内部调用的就是仓库原有的服务脚本（`landing` → `npm run landing:serve`、`web` → `npm run serve`、`cep` → `npm run serve:cep`、`guide` → `npm run preview:guide`（:8090 原型台）、`desktop` → `npm run dev`）—— 单独调试服务本身时仍可直接跑它们，日常预览走 `preview.js` 以便拿到标记校验与真实端口提示。

**按「副作用」分级挑命令**（拿不准就当写操作，先 `--dry` / 先 `clean:build` 预览）：

| 级别 | 命令 | 说明 |
|---|---|---|
| 只读 | `npm test` · `npm run lint` · `check.js lint/test/pack/version/ports/cep` · `doctor:*` · `audit:size` · `verify-cep-install.cjs` | 不写仓库文件（`ports` 只探测监听） |
| 写产物（可重建） | `preview.js *`（起服务）· `build.js cep` · `landing:build-demo`（写 `landing/demo` / `demo-cep`，均 gitignore）· `sync:shots`（覆盖 `landing/assets/shots`）· `bake-landing` | 产物不入库；UI 改动后必须重跑 `landing:build-demo` |
| 清目录 / 覆盖 | `clean:build:apply` · `prepare:cep`（重建 `build/cep-payload`）· `pack:cep*`（覆盖 `dist/*.zip`）· `build.js win` / `build:windows`（清空重建 `targets/cep/ui`）· `pack:mac:pkg` | 先 `--backup` 或先预览；带安全删除守卫的环境需 `CODEBUDDY_SAFE_DELETE_ENABLED=0`（`build.js` 自动注入） |

**浏览器 mockup 对照**（都是 dev-only，进不了生产包；改 UI 前先选对入口）：

| 目标 | 入口 | 开关 | 假数据来源 |
| --- | --- | --- | --- |
| 桌面 Web `web` :8081 | `node scripts/dev/preview.js web` | 无：`src/util/mock-bridge.js` 检测到 `!window.ispartaAPI` 自动注入 | 内存 fs / storage 假桥 + 5 条种子任务 |
| CEP Web `cep` :8082 | `node scripts/dev/preview.js cep --mock` | 必须显式 `?mock=1`（`--mock` 只负责把参数附加到打开与打印的地址） | `src/cep/mockup.js` → 6 条示例合成 + 工程树假应答；`mock-bridge.js` → 空任务列表与假桥 |

- CEP 铁律「禁 mock」针对**真机 / 生产**：`?mock=1` 只在 `NODE_ENV=development` 的 `serve:cep`、或 `VUE_APP_LANDING_DEMO=1` 的落地页 demo 构建下生效（两者都仍要求显式带参数）；真实 AE 面板加载 `targets/cep/ui/index.html`（生产构建），不带参数也不启用。
- `src/cep/main.js` 首位 `import './mockup'` 必须保留：`ensure-bridge` 与 store 在模块顶层读桥，顺序错了假数据接不上。
- 控制台 `__ispartaMockReset()` 清空 mock 数据；`__ispartaMockComplete(n)` 把前 n 条示例任务标成完成态（产物已由种子写入 mock fs），用于验收完成态卡片、产物大小与格式角标；预览内的复制经 `__ispartaMockClipboard` 模拟成功，不会真的写系统剪贴板；`?mock=1` 页面可顺带验合成树名字列的 APNG / GIF / WEBP 三格式图标与长名省略。
- 桌面 Web 的 mock 桥、CEP mockup 都只能验 UI 交互，**不能替代**合成读取 / 渲染 / 安装 / 更新的宿主验收（见 `docs/ACCEPTANCE-RUNBOOK.md`）。

**落地页上的 mockup = 同一份源码的静态构建，不要手写复刻**：`npm run landing:build-demo` 一次产出两份产物（`landing/demo` 桌面 / `landing/demo-cep` CEP，均 gitignore，CI 部署前重建；单端可用 `landing:build-demo:desktop` / `:cep`）。首页 hero 与 04「AFTER EFFECTS」区块、`/dev/` 的交互 Demo 弹窗全部 iframe 引用这两份产物，UI 只维护 `src/` 一份。改动任何界面后**必须重跑该构建**，否则 8080 上仍是旧 UI（公网由 CI 重建，不受影响）。守卫 `node scripts/landing-demo-single-source.l1.js`：断言 04 只剩 iframe、`landing/styles.css` 无手写面板样式、`/dev/` 不再依赖 8082，并用 HEAD 旧实现做负向对照。

**`/dev/` 的 Demo 弹窗是「先引导、后双 tab」**：打开时 desktop iframe 首发带 `&guide=1`，`RootGate` 借此强制走一遍引导（不看完成标记，每次演示都完整演一遍）；`landing/dev/dev.css` 的 `.is-guiding` 隐藏并禁用 Desktop / AE CEP 两个 tab，引导结束（开始使用走完 / 跳过 / 关闭）由 `isparta-demo-guide-done` 回信号才露出面板。CEP 端不带 `guide`，切过去直接看面板。首页 hero 与 04 区块同样不带该参数，仍直接展示 —— **改这条链路时别让 hero 也弹引导**。

**README / 落地页截图更新（复用现有脚本）**：先运行 `npm run dev:all`，确认 Web 和 CEP 分别在固定端口 8081、8082；若 Web/CEP 模式清理过 Electron 运行时，先运行 `node scripts/dev/mode.js desktop install` 恢复。运行 `node scripts/sync-screenshots.js --capture` 重拍全部七张亮色软件界面；`--capture=desktop` / `--capture=cep` 只重拍一端。截图场景和比例由脚本内 `SHOTS` 固定，图源写入 `docs/screenshots/`，脚本自动替换 `landing/assets/shots/` 副本。提交两处图片前运行 `node scripts/sync-screenshots.js --check`，确认无漂移。截图使用浏览器 mockup 示例数据，不代表 Electron / AE 实机验收；展示外壳 `landing/mockup.html` 仅用于本地预览，不进入这组截图。**不要另写截图脚本或手工复制两份图。**

**`build.js` 两种模式的差异**

- `win` → `npm run build:windows`（NSIS 一键安装）。三件事自动化：① **注入 `CODEBUDDY_SAFE_DELETE_ENABLED=0`** —— `vue.config.js` 把 CEP 的 `outputDir` 指到 `targets/cep/ui`，构建会清空重建该目录，不豁免必撞安全删除守卫；② 构建前报告该目录的受控 / 未跟踪文件数（受控的可 git 恢复，未跟踪的一清就没，有未跟踪却没加 `--backup` 会提示）；③ 构建后直接给出最新 exe 的**绝对路径 / 体积 / 时间 / sha256**，失败则回显末尾日志。`--backup` 备份到 `.bak/`（已 gitignore），`--dry` 只打印将要执行的命令。
- `cep` → `npm run build:cep`，只重建 `targets/cep/ui`（没有安装包，秒级）。**仅在需要本地 CEP 产物或明确验收构建时执行**；纯 Web UI 开发不要求本地构建。正式发布由 CI 从源码重建共享 CEP 载荷，禁止直接交付未重建的旧产物；本地执行时脚本会打印与 HEAD 的漂移项。

**两条刻意的设计**（改脚本时别退回旧写法）：① `preview.js` 的就绪判定以**子进程自己打印的地址**为准 —— vue-cli 端口被占会自动顺延，盲目扫端口会把邻近残留实例当成本次成果；② 只有能证明是自己的实例（页面标记命中）才复用，否则一律自己起。

**`scripts/dev/` 里当前跟踪的 `.cmd` 包装**（双击友好）：`run-all-dev` · `run-dev-cep` · `run-landing` · `run-preview` · `run-build-win` · `run-build-cep` · `run-test` · `run-check`。依赖安装直接使用 `npm install`；不要依赖仓库里未跟踪的本地包装脚本。

环境：Node 经 `MIMO_NODE` / `MIMO_NPM` 时用 `& $env:MIMO_NODE $env:MIMO_NPM run <script>`。Windows 上不要用 Unix 登录 shell。

**行尾约定**（见根目录 `.gitattributes`）：会被脚本 / 编辑器重写的文本（`scripts/dev/guide-preview/index.html`、`src/util/updateCheck.js`、`targets/cep/CSXS/manifest.xml`）声明为 `text eol=lf`，此后行尾差异不再产生 diff；vendor 进来的 `forge.js` 三份拷贝声明 `-text` 冻结字节。**改这些文件不要再手工还原行尾。**

**写仓库脚本的三个坑**：① Windows 上 Node 不能直接 `spawn` `.cmd`/`.bat`（Node 18.20+ 起为 CVE-2024-27980 抛 `EINVAL`），须过一层 shell —— 用 `scripts/dev/*.js` 里的 `spawnTool()`；② 同步版 `spawnSync` / `execFileSync` 在受限环境会 `EBUSY`，必须显式传 `stdio: ['ignore','pipe','ignore']`（见 `scripts/dev/check.js` 的 `capture()`），且**不要把失败静默吞掉**，否则「查不到」会被误报成「一切正常」；③ 含中文的 `.ps1` **必须存为 UTF-8 with BOM** —— Windows PowerShell 5.1 读无 BOM 的脚本会按 ANSI(GBK) 解码，中文变乱码后直接语法报错、整脚本不执行（`scripts/release.ps1` 就踩过：报「参数列表中缺少参量」，且因为一个字没跑，**不会**误触发发版）。

**图标唯一源**：`public/icons/icon-brand.svg`（品牌色 `#c8f542` + 深色播放标，**无文字**，图形居中并占满画布约 92%）。改 SVG 后再生成 png/ico/icns；同步：

- 应用：`public/icons/icon.png|ico|icns` + 多尺寸 png
- Web：`public/favicon.ico`、`public/favicon.svg`、`public/index.html` 引用
- 落地页：`landing/assets/icon.png`（`landing/index.html` 的 `rel=icon`）

### 1.2 测试与守卫——`npm test`

三层验证，**上一层绿不代表下一层绿**：

| 层 | 怎么跑 | 覆盖 | 典型耗时 |
|---|---|---|---|
| ① L1 守卫 | `npm test`（`node scripts/dev/test.js`） | 纯 Node：源码契约、沙箱行为、三语 key、打包脚本逻辑；不启浏览器、不起 Electron | 全量约 15–20s |
| ② 浏览器 mockup | `node scripts/dev/preview.js web` / `... cep --mock` | 真实 DOM/样式/交互（`:8081` 无参即 mock；`:8082` 必须 `?mock=1`） | 按需 |
| ③ 真机 | `scripts/dev/verify-*.cjs|mjs`（见下表） | Electron preload / 窗口 / 端口 / AE CEP 安装态等 mock 与 L1 都测不到的部分 | 单条 10–60s |

- **CI 门禁**：`.github/workflows/checks.yml` 在 push master / PR 跑 `lint` + `npm test` + `check.js cep`；`build.yml` 与 `release.yml` 的 cep-payload 作业也会先跑 `npm test` —— 守卫红了不产 Artifact、不发版。
- **改了共享源（component / tip / locales / processor）后**：`npm test` + `check.js cep` 是底线，交互/样式类改动再补一次浏览器 mockup（§8.6）。

**新增一支守卫的约定**（不遵守会让聚合入口说谎）

1. 文件放 `scripts/<域>-<点>.l1.js`；独立进程，`node scripts/xxx.l1.js` 单跑必须能过/能红。
2. **退出码 0 = 通过**，非 0 = 失败。末尾打一行汇总，runner 识别这些格式：`N passed / M failed`、`N/M checks passed`、`N checks passed`、`通过 N / 失败 M`；什么都没有也能跑，只是汇总表里没有条数。
3. 负向对照在**内存里改**：把当前源码字符串改回旧写法，再喂同一输入，确认 bug 版真的变红。**不要用 `git show HEAD:`** —— 修复一旦入库，HEAD 就是修复版，对照恒失效（2026-12-04 因此一次性红了 3 条，`release-bilingual.l1.js` 已改写成内存变异）。
4. 断言要盯**行为**，不要盯某次实现的形状（`import { a } from` 多导出一个就炸）。只为形状服务的正则等于给自己埋过期红。
5. 平台相关的守卫必须显式自跳过并打印 `SKIP：原因`（范例 `toolchain-integrity.l1.js` 只在 Windows 分支有意义），不能伪装成通过。

**域归属清单（`npm test --list` 可核对支数）**

| 域 | 守卫 |
|---|---|
| 输出 / 转换（20） | `apng-quality-chain` · `comp-index-fallback`（compIndex 是 AE 1-based 序号，工程增删 item 会漂移 → 导出 / 定位必须按合成名回退，不得只报 composition not found at index N；含序号命中同名多合成优先、不误渲漂移后指向的别的合成、进度事件按名兜底；resolvedIndex 必须用工程扫描的 ispartaProjectIndexOf 而非不存在的 comp.index） · `comp-output-name` · `comp-tree-columns` · `compare-cycle` · `compare-dialog` · `compression-toggle` · `cross-item-conflict` · `estimate-badge` · `import-format-guard` · `import-sequence-a02` · `mock-convert` · `overwrite-choice` · `palette-compress` · `preserve-bitdepth` · `quant-silent-failure`（apngquant 静默异常退出——signal / 非零 exitCode / Command failed 空输出——必须降级无损母版而非中断，且失败先不标红（markFail:false/quiet:true）、不留「转换失败」红字；含 exitCode/signal 三端透传与并发帧数权重守卫） · `reset-output-name` · `sizeGate` · `transparent-preview` · `webp-alpha-quality`（cwebp 有损 -q 必须同步 -alpha_q，否则 alpha 重动画在 sizeGate 重压中降 q 不缩体积；保真仍是 -lossless -exact） |
| 提示 / 交互（4） | `detail-tip-blocks` · `estimate-tip-blocks` · `notice` · `ime-input` |
| 设置 / 界面（9） | `gs-settings-ui` · `global-frame-rate` · `global-settings-write` · `preview-dev-panel` · `preview-glow-all` · `projectList-menu` · `sortbar-narrow-layout`（CEP 窄面板底栏出现成功/失败/运行统计后，右侧播放 + 键盘按钮不得被挤出可视区：进度条可收缩、标签文字省略号、动作按钮贴右） · `switch-goo-fill`（开关启用态为融球异形填充：SVG 模糊 + alpha 阈值滤镜、多色块粘连、每实例独立 filter id、关闭态回缩与 reduced-motion；尺寸保持 36×20） · `whatsnew-layout` |
| 引导（3） | `onboarding-alpha-welcome` · `onboarding-cep-fit` · `onboarding-host-gate` |
| 宿主 / 桥 / 调试 / 工具链（11） | `bridge-path-surface` · `cep-bridge-sync`（两份桥源逐字节一致，防手抄漂移） · `cep-scope-resolution`（CEP 安装作用域探测必须同时认 64 位与 (x86) Common Files，防桌面自检误判作用域后在用户级重新播种 → 双副本） · `clipboard-copy-script`（剪贴板复制脚本单一源，防桌面 / CEP 手抄漂移） · `debug-log-core` · `debug-log-host` · `cep-dev-mode` · `cepUpdater` · `settings-window`（CEP 独立设置窗 Modeless 子扩展：manifest 门控 + 跨窗握手 / 预检交接 / 桌面隔离，仅 `__adobe_cep__` 原生宿主启用，桌面回退原侧栏 / 覆盖层） · `task-settings-draft`（任务独立窗草稿/取消/目标校验/主窗提交） · `task-store-key`（任务列表 storage 键按宿主分：桌面 `iSparta-item` / CEP `iSparta-item-cep`，防桌面任务串台显示在 AE 面板） · `toolchain-integrity` |
| 落地页（3） | `landing-changelog-stats`（版本记录的 功能/修复/文档 计数与语言无关，防英文模式整屏 0）· `landing-demo-single-source` · `landing-hero` |
| 发版 / 更新（10） | `release-bilingual` · `release-notes` · `release-notes-scope` · `updateCheck` · `update-cache-doc`（文档路径与实现一致，issue #5） · `update-receipt-cleanup`（安装器回执清理位置 + version.json 必须是合法 JSON） · `cep-updater-cleanup`（CEP 下载前清 `.part`/`.self-update` 残片 + 安装中拒下载） · `nsis-wizard`（目录和组件页、仅扩展安装选择回填） · `installation-entry`（设置入口打开安装包、取消和错误分支） · `mac-install-choices`（macOS 静默勾选和隔离目录内的 CEP 载荷替换） |
| 测试基建（1） | `l1-suite`（入口 / CI / 文档覆盖 / 命名自检） |

**真机脚本（不进 `npm test`：要端口 / GUI / 真实安装态）**

| 脚本 | 前置 | 验什么 |
|---|---|---|
| `verify-bridge-path.cjs` | 无服务 | 真 preload bridge 的 path 方法面 + `basenameNoExt` |
| `verify-onboarding-preload.js` | 被 `verify-onboarding-window.mjs` 引用 | 验收专用 preload（storage 与 dev 同一文件） |
| `verify-onboarding-window.mjs` | 先起 `npm run serve`（:8081） | 清标记 → `onboarding:open` → 独立窗 1120×780 → 关窗恢复主窗（issue #4 门槛，须 9/9） |
| `verify-debug-log-server.cjs` | 无服务（用 48774 避让） | 真 `http` 服务：只绑回环 / GET /logs / 拒 Origin / 限流 |
| `verify-transparent-preview.cjs` | 先起 `npm run preview:guide`（:8090） | 透明 alpha 欢迎页真机渲染 |
| `verify-cep-install.cjs` | 本机装过 CEP（只读） | 扩展版本来源 / 作用域 / 回执，四种更新情况一把尺子 |

Windows 下统一用：`unset ELECTRON_RUN_AS_NODE && IS_TEST=1 npx electron scripts/dev/verify-xxx.cjs`（WorkBuddy 环境自带 `ELECTRON_RUN_AS_NODE=1`，不 unset 会被当成纯 Node 跑）。

### 本地开发模式（默认 Web UI）

当前本地默认仅做浏览器 UI 预览，不做 Electron / AE 真机测试，不为日常源码修改执行生产构建。lint 与必要逻辑测试照常执行；正式构建和安装包由既有 CI 完成。

| 模式 | 安装依赖 | 预览 | 清理预览 |
| --- | --- | --- | --- |
| Web UI（默认） | `node scripts/dev/mode.js web install` | `node scripts/dev/mode.js web preview` | `node scripts/dev/mode.js web clean` |
| Electron 桌面 | `node scripts/dev/mode.js desktop install` | `node scripts/dev/mode.js desktop preview` | `node scripts/dev/mode.js desktop clean` |
| CEP 界面 | `node scripts/dev/mode.js cep install` | `node scripts/dev/mode.js cep preview` | `node scripts/dev/mode.js cep clean` |

- 清理默认只预览；确认范围后追加 `--apply`。Web/CEP 清理额外删除 `node_modules/electron/dist` 和 `path.txt`；桌面模式保留 Electron 运行时。删除后切回桌面模式必须运行对应 install 命令恢复。
- Web/CEP install 通过子进程环境跳过 Electron 二进制下载及原生依赖重建，不禁用其他依赖的安装脚本，不修改全局 npm 配置。普通 `npm install` 和 CI 保持完整安装行为，因此 UI 开发应使用上表入口。
- CEP preview 只在浏览器看界面，不代表 AE 桥接可用；要看示例合成树用 `node scripts/dev/preview.js cep --mock`（dev-only，见 §1.1）；需要 AE 实机时用 `node scripts/dev/cep-mode.js dev`（独立 DEV 位、不碰源码 manifest），关闭面板再打开刷新，收工执行 `node scripts/dev/cep-mode.js restore`。生产与 dev 彻底分开：源码 `targets/cep/CSXS/manifest.xml` 恒为 `./ui/index.html`，任何脚本不得写入。
- 浏览器 serve 与 lint 通过 `scripts/dev/ui-service.js` 加载 Vue CLI，排除 Electron 插件，确保删除运行时后仍可启动；桌面和生产构建保持原入口。
- 日常预览无需 `build:cep`、`prepare:cep` 或 Electron 打包。浏览器预览不能替代合成读取、渲染、安装和更新的宿主验收。
- 切换模式清理前停止正在使用这些目录的开发服务与桌面进程。脚本不会自动停止用户进程。

### 构建后清理（强制）

- 必要构建完成后立即运行 `npm run clean:build:apply`；先用 `npm run clean:build` 预览固定清理范围。禁止整目录删除 `build/`，其中包含安装器源码。
- `scripts/dev/build.js` 成功后自动清理；npm 构建子阶段通过 post 钩子清理 `node_modules/.cache`，完整 Windows 构建再清理中间载荷。失败保留现场，排查完成后执行清理。
- 普通构建清理限于 `build/cep-payload`、已知 Electron 中间文件/解包目录和 `node_modules/.cache`。保留依赖本体、锁文件、受控 CEP 产物、最终安装包、更新清单和后续 pkg 仍需的 `.app`。不要在开发服务或其他构建使用这些目录时执行清理。

## 2. Commit 与 Release 必须分开

**原则**：commit 说清「代码改了什么、为什么」；Release 说明面向用户「这个版本有什么变化」。两者文案独立撰写，不要把 commit 原文直接当成 Release 正文。

### 2.1 Commit 规范

- Conventional Commits：`feat|fix|refactor|docs|chore(scope): 中文简述`
- 一行主题（≤ 约 50–70 字）；需要时正文用短列表写清行为变化与验收点
- **不要**把 release 号、安装包下载说明写进业务 commit
- 业务改动与发版 bump（`chore(release): vX.Y.Z [skip ci]`）分开：bump 由 CI 生成，本地只提交功能 commit
- 提交前跑 `npm run lint`；不要 commit 本地日志（`dev.log`、`.g*-run.log` 等）
- 文案只写本仓库自身的改动与用户收益；**不要**在 commit / Release / 文档里点名外部项目或写「参考了…」
- **不要**在 commit 主题里写裸 `@word`（如 `@import`）：GitHub 会把它渲染成用户提及、并在 Release 页生成假的 Contributors 段（v3.6.8 曾因此多出一个不存在的 "import" 贡献者），提交时就该避开

示例：

```text
feat(list): 空白处框选任务；Delete 删除所选
```

### 2.2 Release 触发策略（强制）

- **仅当用户明确要求发布/发版/release 时才触发** `release.yml` / `scripts/release.ps1`
- 修完 bug、改完 UI、补完文档：**只 commit / push**，不要自动发版
- 用户未点名发版时，最多说「已提交，需要发版再说」
- Release 与应用内更新说明与 CHANGELOG 保持产品向短句；不写外部对照来源

### 2.3 Release 说明结构（用户可见）

Release 正文与 commit 文案分开维护，每个版本在 `.github/release-notes/vX.Y.Z.md` 手工撰写；Release workflow 不再拿 commit 主题拼 Release 正文。CI 在版本 bump 前校验版本文案和首屏条目数量，再补入资产表与完整变更链接。Release 正文用 GitHub Markdown，**结构固定**：

1. **标题行 / 首屏简述**：`更新到 vX.Y.Z` + 3–6 条「用户能感知的变化」短句（先写这个，不要一上来贴 commit 列表）
2. **折叠的详细说明**：完整变更、修复、开发说明等

版本文案源文件结构见 [Release Notes 模板](.github/release-notes/TEMPLATE.md)。必须在提交代码前分别写清 commit 实现内容与 Release 用户收益；不要从 commit 列表复制 Release 正文。

**防遗漏门禁（强制，v3.10.3 事故复盘）**：写文案前**先跑** `node scripts/release-notes-scope.js vX.Y.Z` 列出「上一版 tag..本版」全部用户可见提交，逐条确认每项都已在文案体现，再把提交总数写进 details 内 `<!-- RELEASE_SCOPE: N -->` 声明。Commit 与 Release 文案刻意分离，CI 只校验结构/条数发现不了「漏写某功能」，故用这个独立可复算的数字做硬门禁——`release.yml` 在 bump 前调用 `--check`，声明数与实际不符即中止发版。详见 `docs/RELEASE.md` §2「防遗漏门禁」；守卫 `scripts/release-notes-scope.l1.js`。

发版入口（**用现成脚本，不要另写一套**）：

```powershell
.\scripts\release.ps1                 # patch
.\scripts\release.ps1 -Bump minor
.\scripts\release.ps1 -DryRun
# 等价：gh workflow run release.yml -R yancongya/iSparta-next -f bump=patch …
```

CI：`release.yml` 校验版本化 Release 文案、负责 bump、打包、挂 Release；`build.yml` 仅日常构建 Artifact；`pages.yml` 部署落地页。

**dry-run 前置**：正式发版默认先跑一次 `-DryRun`（或 `-f dry_run=true`），用同一套构建流程校验产物与文案，全绿后再以 `dry_run=false` 正式发。dry-run 不写版本号、不提交、不打 tag、不建 Release，赶时间可跳过但须盯完整 run。若 `Build (mac)` 报 `Missing macOS installer ...<旧版本>...`，多为版本错位假失败（原因与识别见 `docs/RELEASE.md` §4），不要据此回滚代码。

## 3. 更新体验（产品约定）

- 启动自动检查 → **应用内** Dock（右下角），**不**用系统通知（「有新版」提示）
- **检查更新不自动下载**；UI 出「立即更新」，用户确认后再拉包；完成后「重启以更新」
- **安装阶段**可使用系统 Toast（Windows）：文案 `updateInstallingApp` / `updateInstallingBody`
- Windows NSIS 固定系统级安装（`perMachine: true`）：启动时申请 UAC；检测到 After Effects 才部署 CEP，更新使用静默安装与结果回执。
- 设置面板与 Dialog 与 Dock 状态一致；macOS 正式包使用 pkg 更新，Dev 显示「前往下载」
- 文案键见 `src/locales/*`，新增 UI 必须三语齐全

## 4. 任务列表交互（产品约定）

- 右键：运行中可 **终止任务**；**删除项目** 运行中也可用
- **任务列表与合成树两个视图**的右键菜单共用同一判定真相源：该行在 store 里的任务下标 + `process.schedule ∈ (0,1)`。禁止在组件里写死 `isRunning`（合成树曾写死 `false` + `index:-1`，长转换在该视图下无法中止）
- `Delete` / `Backspace`：删除所选（非输入框）
- `Ctrl+A`：全选；空白 **单击** 取消选择，**双击** 全选
- 空白 **拖拽**：框选任务（`user-select:none` + preventDefault，避免选中文字/缩略图）
- 底栏快捷键为 **键盘图标** 点开说明；全局设置与**删除所选**在中栏
- **合成树列表头只做两件事**（刻意做减法，别再往回加手势）：**点击列标题＝数据升降序排序**，**拖列右缘＝改列宽**。列顺序与离散列宽档位走**表头右键菜单**，**不要**再引入长按拖动重排或双击恢复默认——四种手势挤在一行 28px 的表头上，误触率远高于收益
- ⚠️ **列宽拖动必须「跟手」**：名字列 `flex:1` 吃满剩余、数值列组贴右，若只改被拖列的宽度，变化会被名字列**反向吸收**，被拖列的右缘（用户按住的那根分隔线）在数学上恒定不动，表现为「往右拖、左边搜索框在缩」（实测指针走 120px、分隔线 0px，拖最后一列时分隔线甚至反向跑）。所以宽度变化必须由**紧邻右侧列**反向吸收：被拖列 `+dx`、右邻列 `−dx`，右邻到 min/max 再往更右传，全到极限就回退被拖列并给橙色提示（数值列之间拖动时「数值列组总宽」不变；拖名字列时它随挤压量减小、右缘仍贴右）。每帧都要从**起始宽度快照**重算整组（只写变化列会让来回拖动不可逆）。最后一列右缘是面板边、没有右邻可挤，**不渲染把手**（hover 也不该是 `col-resize`），宽度改走右键菜单「窄 / 标准 / 宽」档位；`lastColumnKey` 必须跟着 `columnOrder` 动态变化
- **名字 + 输出格式**是表头那只**撑满整列**的搜索框：名字与行内 A/G/W 都在它下面，格式子列**不单独出表头**（表头里再放 A/G/W 小方框会被读成独立的一列）。这列**右缘也有把手**（和数值列同一条 `16px` 跨边界把手，用户会把它当成「搜索栏与状态列之间怎么没有竖条」的缺失）。拖动是**两段式，左右都要有反应**：`0` = 自适应（`flex:1 1 0`）；往左拖窄 → 存实测像素宽（`flex:0 100 Wpx`，窗口变窄时**先压名字列**），多出来的空间由它后面 `flex:1` 的 `.mod-ct__gap` 吸收、数值列不动；从留白态往右拖 → 先把空白吃回来，**恰好回到吃满就把 `nameWidth` 写回 `0`** 自动恢复自适应（窗口变宽还能跟着长）；继续往右拖（默认态第一帧就在这里）→ 按数值列同一套规则**从右侧数值列依次借宽度**，名字列 `+dx`、数值列组 `−dx`，组右缘仍贴右、分隔线跟着指针走。⚠️ **不要把「吃满宽度」当硬上限钳死**：早期版本把 `maxW` 写成「数值组左缘 − 名字列左缘」，默认已吃满时往右拖第一帧就被钳住，用户看到的就是「第一列搜索栏拖不动宽度」。「吃满宽度」仍必须用**实测**（数值组左缘 − 名字列左缘）算分段点，不能用「容器宽 − 存储列宽」估算——估算值差几像素就会错位。名字列下限 176（图标 + A/G/W + 还能看清三四个字），右侧数值列全到 min 后停住并转橙；右键「恢复自适应宽度」是显式入口（只清 `nameWidth`，不重置数值列）。勾选列仍然不可拖
- **行末不再有齿轮列，主手势落在名字上**：名字 hover 给下划线；**单击名字**打开该合成的输出设置（把编辑目标收成这一条：树内勾选 + store 选中都只留它），**双击名字**在 AE 中定位该合成；名字以外区域双击仍是设置（落在勾选框 / A/G/W / 状态列这些按钮上不算）。单击必须**延后约 220ms 再执行、双击命中即撤销**，否则双击前的两次 click 会先弹出设置面板，把定位手势吃掉。表头右键首项「定位合成」保留为显式入口。名字上的 click/dblclick 必须 `stop`，**禁止冒泡到任务列表外层的空白转发**——那个转发只排除 `.mod-list`，合成树与列表共用 `.ib-main__list`，漏掉 `.mod-ct` 排除时双击树行会被判成「列表空白」→ `allSelect` 把全部任务选中
- 切换「任务列表 ↔ 合成树」时调 `refreshFailedCompTasks`：对**失败且未在运行**的 Comp 任务重查产物，产物存在就改判完成（状态列直接显示大小），仍无产物则清掉上一轮的 `detail`/`text` 回到待处理，避免界面一直挂着上一次的失败；运行中的任务（`0 < schedule < 1`）一律不动
- 可配置列只有 **尺寸 / 帧率 / 运行状态**（名字列只有宽度、没有顺序）：列宽把手 `16px` **跨在列边界上**（`right:-8px`，配合表头列 `overflow:visible`），左右各 8px 都给 `col-resize`；禁止退回只贴列内侧的窄条（用户在边界正中悬停会拿不到光标）。**最后一列右缘不设把手**，其宽度由右键菜单档位（`presetColumnWidth`）调整。表头不参与框选/空白选择
- 列宽上下限只按「内容还读得出来」定：尺寸 36 / 帧率 32 / 状态 56（默认 64 / 64 / 112）、名字列 176（默认自适应），别再往上抬——下限设得比默认视觉宽度只小一点时，指针走 40px 列只动 16px，手感像「压不动、只能拖宽」。拖动到 min / max 还继续推时给列加 `is-at-limit`（分隔线转 `--is-warn` 橙），明确是到头而不是拖拽失灵；拖动基准必须取**实测宽度**（`getBoundingClientRect().width`），不能用存储值——列被 flex 压过时两者不一致，会让指针与列宽脱节；`clampColumnWidth` 把 `0` 当「无有效宽度」回退出厂值，拖动中会出现 0，所以 mousemove 里直接用列定义的 `min/max` 钳制。右键档位值（窄 44/40/72、宽 100/96/176）必须落在 `[min,max]` 内
- 列定义、宽度钳制、右键档位与 `storage` 持久化（`compTree.columns`，名字列宽同表、键 `name`，`0` 表示自适应）统一在 `src/util/compTreeColumns.js`；表头与行共用同一份 `columnOrder` / `columnWidths` / `nameWidth`，禁止在组件里复制列定义或在 CSS 里写死列宽。数值列不再靠 `margin-left:auto` 的齿轮列贴右，由名字列 `flex:1` / `.mod-ct__gap` 负责
- 名字列的「自适应」判定只看 `=== 0`：`clampNameWidth` 里**负数必须钳到下限**，不能当「无值」退回自适应——否则一路左拖会让列突然弹回吃满，看起来像拖拽失灵
- **运行状态列只给「最新一条」**：失败/中止显示 `process.detail`（stderr 摘要等具体原因），进行中显示 `process.text`（渲染进度），完成态只留产物大小（不再重复「成功」）；列内省略、hover 展开完整多行原因与逐文件产物。整列（表头 + 内容）与尺寸/帧率一样**右对齐**，右缘对齐成一条竖线。**新增失败分支必须写 `process.detail`**——只写 `text: convertFail` 等于让用户在界面上看不到原因
- **完成态卡片格式角标**（桌面 / CEP 共用 `src/components/projectList`）：任务完成后，每种已产出格式一枚角标并排显示在卡片右侧顶部；hover 给「产物名 — 大小」（阈值重试版本逐行），点击只复制该格式的产物并 toast。格式分组只走 `util/task-output.js` 的 `outputGroupsOf`（内部复用 `existingOutputFilesOf`），复制只走 `hostAdapter.copyFilesToClipboard`——禁止在组件里另建扩展名映射或第二套剪贴板实现

## 5. 输出设置（产品约定）

- 多选：右侧仍显示完整设置；顶部横幅「已选 N 项」；路径/质量/格式/阈值等**共享**写入所有选中项
- **设置入口按端分流，桌面保持历史行为**：桌面右栏常驻、空间充足，任务列表行尾「输出设置」始终 `selectOnlyAt` 只编辑本任务（**不得改动**）；**仅 CEP** 因覆盖层默认关闭，才启用「该行已在选中集内就保持整组、进共享批量设置；未选中才收成一条并提示」，与 `menu.js` 的 `stopItem` / `delItem` 同约定。`onTaskSetting` 必须用 `isCepHost` 门控，禁止把 CEP 规则套到桌面。合成树双击仍按既有手势收成单项（用户裁决「保持现状」）
- **CEP 批量入口**：顶栏 `ib-rail__btn--batch` 只在 `supportsCompImport && selectedCount > 1` 出现，带已选数角标；点击只调 `openSettingsWindow()`（只开不关、**不 dispatch 任何 select**），实际 CEP 经同一 Modeless 独立窗挂载 `setting.vue` 多选态（mock 仍为 `.ib-set-overlay`）。右端 `ib-rail__btn--end` 箭头唤起/聚焦同一独立窗，mock 仍为 toggle，两者不冲突；禁止让批量按钮走 `toggleSettings`、禁止在按钮里改选中态，也不要为它新建第二个设置面板
- 输出名：多选时**多行**分别编辑，支持与单选相同的**拆词**与「只留文字」
- 参数区尽量**两列对齐**（label / 输入 / info 图标同一节奏）
- **默认输出格式**：`globalSetting.options.outputFormat` 为唯一真相源，读写统一走 `src/util/outputFormats.js`；默认设置面板勾选、新建任务继承，禁止另建存储键或复制一份格式常量
- **阈值重试次数**：纯整数输入框（非滑块），上限由 `effectiveQualityStart` 基准质量推导并由 `automaticRetryCount` 收敛，禁止在组件内另写范围判定
- 复选框短标签（如「启用」）一律单行显示；窄面板挤不下时让控件组换行，不要压缩标签宽度

## 6. 设置说明文案（强制）

- **设置说明只维护一份**：`src/locales/*` 里的 `*Tip` 键
- 默认设置（globalSetting）与输出设置（setting）的 info 图标**必须**引用同一 `$t('xxxTip')`
- 禁止两边各写一份文案；禁止把单位（如「次」）当 tip
- 大小阈值 tip：`sizeLimitEnableTip` / `sizeLimitMaxTip` / `sizeLimitAutoQualityTip` / `sizeLimitAutoDeleteTip` / `sizeLimitTriesTip`；单位用 `sizeLimitUnitTimes`
- Floyd / 质量：`floydTip` / `qualityTip`

- **应用内更新说明**：`formatReleaseNotes`（`src/util/updateCheck.js`）必须输出**纯文本**（已去掉 Markdown 井号/`<details>`/安装包表）；弹窗用普通 `div` + `pre-wrap`，禁止 `v-html`。Release 正文在 GitHub 网页上仍可是 Markdown + `<details>`。

## 7. 文档与变更记录

- **重要版本摘要**维护在 [`docs/CHANGELOG.md`](docs/CHANGELOG.md)（中文单语）：抽取关键 `feat`/`fix` commit 与 Release 结果，按版本写「用户可感知」短列表；不要粘贴琐碎 chore
- **README**（`README.md` / `README.en.md`）只保留：产品能力、更新机制、近期亮点、**文档导航**；细节一律放 `docs/`，避免与 [`docs/CHANGELOG.md`](docs/CHANGELOG.md) 整段重复。**中英两版必须同步改**，章节结构保持一致
- **文档导航单一入口**：README 的「文档导航」表是全仓唯一索引；AGENTS 本节、`docs/CHANGELOG.md` 文末只留与自身强相关的 2–3 行并指向它，新增文档只登记在 README 导航表
- 新发版若含**用户可见**变化：更新 CHANGELOG 对应版本段 → 同步 README 中已过时描述 → 再 push；功能 commit 与 `docs` commit 可分开

## 8. Agent 行为

- **固定约束（用户明示，强制）：禁止新建脚本**。启动任何服务 / 预览 / 体检一律只用仓库已有脚本与 `npm run *`，不得为了启动服务或调试验证落地新的 `.js` / `.ps1` / `.cmd` / `.bat` 文件（含临时脚本）。预览统一走 `node scripts/dev/preview.js <web|cep|landing|guide|desktop> [--mock] [--no-open]`（入口清单见 §1.1），其余用 `npm run dev:all` / `serve` / `serve:cep` / `lint` 等现成 scripts；浏览器 / CDP 验证复用既有调试工具，表达式内联传入，不另写脚本文件。已有脚本不覆盖的场景先问用户，不要自己造一个绕过
  - **唯一例外（用户明确授权）**：`scripts/dev/cep-mode.js`（CEP 开发/真实版模式切换三合一）及其文档 `docs/CEP-DEV-SWITCH.md`。此为例外，不代表放宽其余禁建脚本约束；后续仍需新脚本时依旧先问用户
- 先搜代码/文档/脚本再改；架构与交互以本文、`docs/CHANGELOG.md`（版本记录 + 应用内更新机制）、`docs/RELEASE.md` 为准
- 优先 `scripts\` 与 `npm run *`；不要为 lint/发版/图标另起临时流程
- **未经用户明确要求，禁止 commit 以外的发版/release**（见 §2.2）
- 主树（`master`）大范围写入前按会话规则确认 worktree；发版后 `git pull` 同步 bump
- 完成后：lint 通过 → `node scripts\dev\check.js cep`（CEP 兼容静态守卫，§8.6）→ **CEP mock 实测（§8.6 第 3 步）** → commit（规范见上）→ 更新 CHANGELOG/README（如有用户可见变化）→ **等用户点名再 release**

## 8.1 双端目标（桌面 + AE CEP）

- 当前双端实现状态与共享/宿主边界见 [`docs/PLAN-DUAL-TARGET.md`](docs/PLAN-DUAL-TARGET.md)；AE 合成输入和更新边界见 [`docs/CEP-UPGRADE-SCOPE.md`](docs/CEP-UPGRADE-SCOPE.md)，真机验收步骤见 [`docs/ACCEPTANCE-RUNBOOK.md`](docs/ACCEPTANCE-RUNBOOK.md)。
- 扩展 **Extension Id / CEP 目录名**：`io.github.isparta-next`；编码器用 **小工具子集**（与 `src/util/processor` 一致），扩展壳在 `targets/cep/`。
- 转换核只依赖 `src/util/node-env.js` 桥接口；桌面 IPC 与 CEP Node 各写 adapter，业务不复制。
- **Web 框架双端共用 Vue 2**；**压缩/合成只用 `src/util/processor/*`**，禁止在 CEP 另写编码链。AE 侧 jsx 负责选合成与渲序列，编码仍进 processor。
- **禁止简化版 UI**：扩展完整复用桌面工作台（列表/设置/命名/路径）；AE 特殊化仅通过 **注入/适配层**（jsx 宿主、合成输入源、host adapter），不得维护平行精简面板。
- **双端一起更**：同一 NSIS/Release 更新桌面与 AE 扩展；扩展不单独热更。桌面 electron-updater 完成后由应用自检并刷新 CEP 目录；CEP 内不跑 electron-updater。
- **CEP 的更新路径（Windows/macOS）**：AE 面板下载与桌面同版的官方安装包，校验后启动系统提权安装；Windows 为 NSIS，macOS 为 pkg。安装结果通过桥的状态通道反馈；完成后提示重启 After Effects。
- **CEP 合成列表手动同步**：挂载时读取一次 AE 当前工程，之后只在顶栏「刷新」按钮（或空态点击）触发时重新读取；原每 60 秒轮询 + 面板恢复可见即刷新已移除（整树遍历 + 整表重建是间歇卡顿来源），AE 内新增/改名合成后需手动点刷新。转换锁定期间拒绝刷新并提示。刷新需保留未变化合成的选中状态、单项设置和完成状态，并将同一轮列表通过 `comp-tree-refresh` 带给已打开的合成树（合成树直接用该列表，不再重复读盘），完成后 toast 报告合成数与耗时。
- **CEP 默认输出名**：新任务以合成名和后缀生成，不继承全局 `outputName`；合成改名时仅同步仍等于旧默认值的名称，保留自定义命名。回归入口：`node scripts/comp-output-name.l1.js`；本地验证与 AE 实机导出验收分开记录。
- **更新偏好双端分键**：桌面与 AE 面板共用 `%TEMP%/iSparta/localstorage.json`（`os.tmpdir()`），更新节流相关键按宿主分开（`updateCheck.app` / `updateCheck.cep`，见 `src/util/updatePrefs.js`）——否则一端点过「稍后」会吃掉另一端的更新提示。主题、语言等其余偏好仍双端共享。
- **不用** Bolt/Nx；复用现有构建、CEP 载荷和发布流程；发版仍须用户点名（§2.2）。
- **macOS 系统级安装**：`scripts/build-mac-pkg.js` 生成 pkg，`scripts/mac-pkg/postinstall` 检测 After Effects 并部署系统级 CEP。桌面启动的 `cepSync.js` 只做检查，避免无权限时改写系统目录。
- **Windows 系统级安装**：NSIS 固定 `perMachine: true`，主程序落 Program Files，CEP 落 Common Files；检测到 After Effects 才部署扩展；清理本产品旧的用户级副本，安装状态写入结果文件。
- 实现变化后同步更新本节与 `docs/PLAN-DUAL-TARGET.md` 的已验证状态；**桌面逻辑改动收尾必须走 §8.6 的 CEP 兼容调研与 mock 实测**；实机验收状态单独记录，不能用代码实现状态代替。

## 8.2 视口断点统一约束（强制）

**唯一来源**（同值同步改，禁止在组件里手写 320/360/479/720/900 等邻近值）：

| Token | 值 | 文件 | 用途 |
| --- | --- | --- | --- |
| `$bp-narrow` / `BP_NARROW` | 360 | `src/ui-next/styles/_bp.scss`、`breakpoints.js` | CEP 极窄：壳层单列、藏侧栏、禁拖出 |
| `$bp-compact` / `BP_COMPACT` | 480 | 同上 | 条目卡片降档（视口级备用） |
| `$bp-wide` / `BP_WIDE` | 820 | 同上 | 底栏/列表列简化；主列最小宽收缩 |
| `$bp-short` | 480 | `_bp.scss`（**高度轴，无 JS 对应**） | AE 面板常见 320–480 高：欢迎页整体降档，一屏看完不滚动 |

- SCSS 用 `@import ".../bp"` 取 `$bp-*`；JS 用 `import { BP_* } from '.../breakpoints'`。
- `$bp-short` 是唯一的高度断点，只写 `@media (max-height: $bp-short)`；JS 不判定视口高度。
- **严格 CEP 注入**：断点样式必须包在 `body.is-cep` 内；JS 判定须加 `hostAdapter.supportsCompImport`。桌面窗口收窄不走这套。
- **条目 `@container` 340/480** 是组件内部几何断点，与视口断点分层，不共用 token，但需注释标明。
- 改断点值必须同时改 `_bp.scss` 与 `breakpoints.js`，并在本表更新。

### 8.2.1 小屏 CEP 适配（强制）

AE 面板是**用户可自由拖拽**的窄容器，典型尺寸约 **380–480 宽 × 400–560 高**——比任何桌面窗口都小得多。
在这个尺寸下做界面，**先守住断点规范，再谈版式**：

- **只准用上表三档 token**（`$bp-narrow` 360 / `$bp-compact` 480 / `$bp-wide` 820）。
  禁止新造 400 / 520 / 600 / 720 这类「看起来更合适」的值——AE 面板默认宽度就已命中 `$bp-compact`，
  窄屏适配统一落在该档及以下。
- **纵向比横向更稀缺**。面板高度常只有 400 出头，「一屏内容」放不下的直接观感就是**必须滚动**。
  窄屏降档要同时压三处：① 字号降一档（`--is-fs-*`）② 内容块间距收紧（`--is-s-*`）
  ③ **优先把纵向排列改成横向多列**（3 个条目从「1 列 3 行」改成「3 列 1 行」，
  比反复调间距有效得多）。
- **别把「窄 → 单列」当默认降档方向**。单列会让内容凭空长高（实测首启引导的三枚能力卡由 1 行变成
  3 行、312px），与「一屏看完」正好相反；窄屏更该保住横向密度。
- 内容区保留 `overflow-y: auto` 兜底（面板可能被拖得极矮），但**不要把「需要滚动」当正常态**。
- **改完必须实测**：在 CEP 载荷（8082）里量 `内容 scrollHeight` 与 `容器 clientHeight`，确认溢出为 0；
  不能只看截图「感觉差不多」。量测工装的两个硬性前提见 §8.5 末段。

## 8.3 CEP 弹窗铺满（强制）

CEP 下弹窗要铺满时必须三件套同时做，缺一就会被内联样式 / 外层 padding 卡住：

1. IsDialog `width` prop 传 `'100%'`（宿主动态，桌面保留固定值）
2. `root-class` 收紧 `.is-dialog` 外层 `padding: 6px`（如 `log-dialog` / `gs-dialog`）
3. `panel-class` + `body.is-cep` 门控，覆盖 `width/height/max-height`

细节与反例见 [`docs/CEP-UPGRADE-SCOPE.md`](docs/CEP-UPGRADE-SCOPE.md) §8。参考：`IsLogPanel.vue`、`globalSetting.vue`。

## 8.3.1 全局统一询问弹窗（强制）

**所有需要用户拍板的阻断式询问，一律走统一模态面板**（`src/ui-next/components/IsConfirmDialog.vue`，桌面 / CEP 共用、Home 里只挂一次），**不得**再自绘弹窗、也不得用 toast 承载询问：

- 状态与 Promise 收口在 `src/ui-next/notice.js` 的 `confirmState` / `answerConfirm`；调用方只用 `await notice.confirm({...})`。
- 按钮契约：`cancelText` → resolve(false)；`confirmText` → resolve(true)；`altText` → resolve(altValue)，**alt 是破坏性备选项**（弹窗里渲染成 danger 描边），用于「两种后果都成立、必须让用户选」的场景（覆盖源文件 vs 加后缀另存）。
- 取消 / 遮罩 / ESC / 右上关闭一律 resolve(false)（安全方向）；`answerConfirm` 不做 Boolean 归一，否则备选按钮回传不出自己的标识。
- toast 只承载 info / success / warning / error 这类**非阻断**短提示，不带操作按钮、不带 hover 变形。
- 宿主层（AE ScriptUI）的原生询问属于另一层，不在此约束内（如序列帧「重渲 / 复用 / 取消」三选保持原样）。
- 回归入口：`node scripts\notice.l1.js`（弹窗契约）、`node scripts\overwrite-choice.l1.js`（三选后果）。

## 8.4 转换核中间产物命名（强制）

`src/util/processor/*` 的中间产物一律用 ASCII 名 `out.*` 落在 `item.basic.tmpOutputDir`，**用户可见的最终文件才用 `options.outputName`**。生产者与消费者必须同一真相源，改一处就得改全：

| 中间产物 | 谁写 | 谁读 |
| --- | --- | --- |
| `out.png` | `pngs2apng`（apngasm）/ `apngCompress`（拷入 fileList[0] + apngopt 回写；gif2apng、webp2apng 也汇到它） | `index.js apng2other`（APNG 分支）、`sizeGate.tmpPathFor`、`apng2gif` 的输入自拷 |
| `out-quant.png` | `apngCompress`（apngquant） | `apngCompress` → apngopt |
| `out-gif.png` | `apng2gif` 自拷（**刻意不复用 `out.png`**） | `apng2gif.exe` |
| `out.gif` | `apng2gif` | `index.js apng2other`（GIF 分支）、`sizeGate.tmpPathFor` |
| `out.webp` | `apng2webp` | `index.js apng2other`（WEBP 分支）、`sizeGate.tmpPathFor` |

- 反例（真实回归，v3.5.0 起双端同源）：`apng2gif` / `apng2webp` 曾写 `<outputName>.gif/.webp`，而 `apng2other` 按「ASCII 中间名」去找 `out.gif` / `out.webp` → 导出 GIF / WebP **必失败**，日志为 `转换中断 — ENOENT: copyfile '…\out.webp' -> '…\名称.webp'`（不是 CEP 独有 bug）。
- `apng2gif` 的输入为什么叫 `out-gif.png`：sizeGate 重压时 `fileList[0]` 是 `out-quant.png`，若拷进 `out.png` 会把最终 APNG 产物覆盖掉。

## 8.5 自绘组件库的类名与选择器（强制）

自绘库（`src/ui-next/components/ui/*`）的样式由 `ui.scss` **全局**引入，组件只写「类名 + 自己那层布局」。
下面两条都是**读代码看不出来、只在真机表现**的坑（v3.6.6 → 3.6.7 实测踩到）：

- **禁止用通用 `is-` 前缀动态拼修饰类**。`is-info` / `is-ok` 这些名字与库里的全局类**共用同一命名空间**：
  `<p class="gs-update-status is-info">` 会撞上 `ui.scss` 那个 16px ⓘ 圆钮的 `.is-info`
  （`display:inline-flex` + `width/height:16px` + `border-radius:50%`），整行被压成 16×16，
  文字只能**一字一行竖排**。`tone` 之类的取值空间是开放集合，随时可能撞上新的全局类。
  → 修饰类一律带组件前缀（`gs-update-status--info`）或用 BEM 块名。
  （`is-alert--` / `is-tag--` / `is-update-dock--` 这类带前缀的写法是安全的，照抄它们。）
- **选组件根元素时用它的真实类名**。`IsButton` 的根是 `.is-btn`；写成 `.gs-about > .is-button`
  是条**死规则**（不存在的类），`flex: none` 从未生效 → 按钮以默认 `flex: 0 1 auto` 参与布局，
  而 `.is-btn` 自带 `overflow: hidden`（flex 子项的 `min-width:auto` 在 overflow 非 `visible` 时会退化成 0），
  于是按钮被压到内容宽以下、再用自己的 `overflow:hidden` **裁掉自己的文字**（表现为「按钮被切一半」）。
  → 根类名以各组件 `<template>` 第一行为准，别按组件名猜；改完 `grep` 一遍选择器确认能命中。

**CEP 窄屏量测工装的两个硬性前提**（否则量到的 / 看到的都是假的，本轮的坑）：

1. `webPreferences.nodeIntegration: true` —— 否则渲染层 storage 走 `fs` 失败
   （`require is not defined`），`<is-form v-if="setting">` 的 `setting` 为 `null`，**整个表单不渲染**，什么都量不到。
2. 截图必须 `new BrowserWindow({ show: true })` —— `capturePage()` 对隐藏窗口返回**旧帧**
   （新图层不重绘），截出来是一张「没有弹窗」的假图。离屏 + `backgroundThrottling:false` 也不行。
3. 页内若有会被离屏冻结的过渡（如 dialog 的 enter），截图前先把 `opacity` / `transition` 内联中性化。

## 8.6 桌面逻辑改动 → 必做 CEP 兼容调研（强制）

**触发条件**：只要改了桌面 UI / 交互逻辑（模板、样式、组件方法、`v-tip`、`locales`、store 字段等），
无论当时是否"看起来只影响桌面"，收尾前都要走一遍本节。双端共用大量源文件（见 §8.1），
桌面一处改动经常会改变 CEP 的行为——不要等真机出问题才发现。

**为什么强制**：CEP 与桌面共用 `projectList.vue` / `setting.vue` / `src/ui-next/tip.js` / `locales/*` / `processor/*`
等单一可编辑源（CEP 入口 `src/cep/main.js`、`settings.js` 都 `import ../ui-next/tip`，i18n 读同一 `src/locales`）。
"桌面独有"分支靠宿主门控区分，不是靠复制文件；新增分支若忘记门控，CEP 就会跟着变。

**收尾清单（按顺序）**：

1. **静态守卫**：`node scripts\dev\check.js cep`（并入 `check.js all`）。检查共享源未被分叉（CEP 侧不得出现平行副本）、
   宿主门控仍在（`showOutPath` / `isCepHost` / `supportsCompImport`）、三语 key 齐、tip 归属域标记完整。
2. **判定影响面**：本次改动的文件是否属于双端共享源？若是桌面独有分支，是否用宿主门控隔离？
   CEP 下该分支应走哪条路径（常见：`showOutPath=false` 走合成名 / 静态路径 / 无第三行）。
3. **CEP mock 实测**：`node scripts\dev\preview.js cep --mock`（:8082/?mock=1，dev server **实时编译源码**，
   验证的是最新代码）。逐项确认新增/修改的 UI 在 CEP 下的实际表现，重点是那些"桌面有、CEP 该没有"的元素
   （如序列帧胶囊、可点路径按钮）确实不误显；同时看 console 无 `warn` / `error`。
4. **普通 tip / 共享浮层回归**：若动了 `v-tip` 或单例浮层，验证 CEP 设置面板、合成树的普通提示仍悬停显示 / 移出隐藏，
   只有打了归属标记的区域走新逻辑（归属域判定见 `src/ui-next/tip.js` 的 `ownerOf` / `onLeave`）。
5. **产物时效说明**：`targets/cep/ui/` 是 tracked 产物，日常不手工重建；发版 `release.yml` / `build.yml`
   会自动 `npm run build:cep` 从源码重建。mockup 通过 ≠ 真机通过——涉及桥接 / 渲染 / 安装 / 更新，
   另按 [`docs/ACCEPTANCE-RUNBOOK.md`](docs/ACCEPTANCE-RUNBOOK.md) 做 AE 实机验收。

**反例（本仓真实踩过）**：给任务条详情 tip 做防劫持归属域时，若只在桌面 mock 验证，
CEP 的 6 条合成任务虽共用同一 `tip.js`，却无法确认 CEP 下合成名 / 静态路径分支是否被误伤；
必须按上表在 8082 逐项量过才算完成。细节与可执行步骤见验收手册的"桌面改动 → CEP 兼容回归"章节。

**反例二（浏览器 mock 掩盖桌面真机故障，本仓真实踩过）**：覆盖源文件三选弹窗新增时用了
`path.extname(...)` 取扩展名，但 renderer 侧 `path` 来自 preload / cep-bridge / mock-bridge
三套 bridge，方法面只有 `join / dirname / basename / sep`——**桌面真机一点「开始」就抛
`path.extname is not a function`**，而浏览器 mock 因 `isMockEnv()` 短路了覆盖预检**根本走不到
那段代码**，L1 沙箱若注入真 node `path`（自带 extname）又会把它掩盖成绿灯。
**规律：浏览器 mock 与 L1 沙箱都不是 renderer 能力的真实替身**——凡涉及 bridge 能力、
宿主环境、真实文件系统行为的逻辑，必须用真 Electron 验一次
（`unset ELECTRON_RUN_AS_NODE && npx electron scripts\dev\verify-bridge-path.cjs`，
真 preload + 真 ipcMain handler，离屏不弹窗）。

## 9. 文档索引

全仓文档导航只维护在 [`README.md` 文档导航](README.md#文档导航)，包含现状、手册、验收、归档和「要做什么看哪份」索引。新增文档只在那里登记。


### Renderer 侧文件大小与产物缓存约定

- **拿文件字节数必须用 `sizeBytesOfFiles`**：`preload.js` 的 `fs.lstatSync` 只返回 `{ isDirectory, isFile }`（无 `.size`），且 bridge 未暴露 `fs.statSync`。renderer 侧需要字节数时一律复用 `src/util/task-output.js` 的 `sizeBytesOfFiles(files)`。
- **产物角标缓存键不能只用 `process.schedule`**：改名重跑后 `schedule` 仍为 `1`，`outputBadges` 缓存 `stamp` 必须包含 `outputNameOverride || outputName` 与 `outputPath`。


### 发版双语与便携版约定（v3.10.3+）

- **双语 Release 文案**：`.github/release-notes/vX.Y.Z.md` 末尾需附带 `<!-- RELEASE_EN_START -->...<!-- RELEASE_EN_END -->` 英文段，`scripts/bake-release-notes.js` 会同步烘焙 `RELEASE_NOTES_EN`，供 App 内更新弹窗与落地页自动识别当前语言。中文概要 3–6 条，英文概要条数必须与中文一致。
- **双语正文三道门禁（v3.10.6+）**：① CI bump 阶段校验英文段标记 + 中英概要条数，缺段即中止（在写版本 / commit / tag 之前）；② `dry_run=true` 也执行 `Assemble editorial release notes` 并上传 `release-notes` artifact，拼装后校验中文/英文标题、详情折叠区、8 行下载表格、compare 链接，日志打 `PASS bilingual release body:`；`publish` job 仍有 `published=='true'` 门控，dry-run 不会真发布。③ 烘焙脚本 `englishOf()` 对 v3.10.3+ 缺英文段直接抛错，不再静默回退中文（更早历史版本仍兜底但告警）。本地核对用 `node scripts/release-bilingual.l1.js`（含负向对照）+ 本地拼装预演；发布后用 `gh api repos/yancongya/iSparta-next/releases/tags/vX.Y.Z --jq .body` 拉真实正文终检。
- **Windows 便携双包**：`release.yml` 同时产出 NSIS 安装版、免安装便携 zip（`win-portable-x64.zip`）与单文件便携版（`win-portable-x64.exe`），下载表格使用双语表头并附带真实下载链接。


### CEP 真机调试与覆盖验证经验（v3.10.4+）

- **禁用 DevTools 刷新**：在 AE CEP 面板里刷新必须 **关闭面板再重新打开**，不能点 DevTools 刷新按钮或按 `Ctrl+R`，否则会丢失 AE 注入的 Node.js 上下文并报 `require is not defined`。
- **确认 AE 实际加载路径**：覆盖本地 `targets/cep/ui/` 进行真机验证前，先看日志面板首行 `log ready` 路径，确认 AE 加载的是 `AppData\Roaming\Adobe\CEP\extensions\...` 还是 `Program Files (x86)\...`。
- **控制台日志合并**：`targets/cep/.debug`（端口 `8089`）随包打包；`src/cep/main.js` 已拦截 `console.error`/`warn`、`window.onerror` 与 `unhandledrejection` 转发至 `appLog` 日志面板。


### 测试可信度与防假通过（强制）

- **防回归守卫必须做负向对照**：只跑修复版看全绿不算数。把**当前源码在内存里改回旧写法**（字符串改回/切掉某段校验），与修复版在同一 vm 沙箱喂**完全相同**的输入，确认 bug 版真的变红（修复版保住 / bug 版被抹）。断言区分不出前后，全绿无意义。
- **`git show HEAD:<file>` 只适合「修复还没提交」的那一刻**：修复一入库，HEAD 就是修复版，对照恒失真（2026-12-04 就是这么红了 3 条 + 另外 3 支断言过期）。长期守卫一律用内存变异；范式见 `scripts/global-frame-rate.l1.js`、`scripts/release-bilingual.l1.js`。
- **守卫红了先分清「回归」还是「断言过期」**：用 `git worktree add .tmp/head-check HEAD` 拉一份未改动的 HEAD 跑同一支脚本（跑完 `git worktree remove --force` + `git worktree prune`）。HEAD 也红 = 既有问题，别当本次回归去改业务代码。
- **端到端「改值→重启→值保持」必须配毒药对照组**：先往 storage 注入必然被处理的坏值（旧配置 + 一次性标记 false），刷新确认它被迁移成默认值且标记打上——证明目标逻辑真的执行，排除「值恰好没被碰」的假象；再注入用户自定义值连刷两次确认保持。只测后者不足以证明迁移跑过。
- **毒药 / 对照输入的字段要补全**：只写要改的字段会把同对象其他字段抹成 undefined，导致 `=== 'iSpt'` 这类判断不命中、产生假 FAIL（曾踩：只写 frameRate 漏掉 outputSuffix）。构造前先复制完整默认结构。
- **web mockup 持久化路径坑**：mock storage 在 `/isparta-mock-home/.isparta-next/localstorage-dev.json`（不是 `/isparta-mock-tmp/iSparta/`，后者是另一份）；读错文件会把成功保存误判为失败。刷新页面 ≈ 重新执行 store 启动迁移，可模拟重启验持久化。
- **preview.js 服务清理**：结束整条进程树用 `taskkill /PID <顶层PID> /T /F`（顶层是 `node scripts/dev/preview.js ...`）；被强杀的后台 shell 退出码 1 是预期收尾，不是测试失败，勿当新问题排查。
- **一次性迁移标记要在首次初始化就打**：默认配置初始化（`if (!globalSetting)` 分支）写入的 `defaultState` 若不带迁移标记，全新用户首次会话改的值会在第二次启动被迁移块打回——同型残留。初始化时用 `_.cloneDeep(defaultState)` 副本加标记，不改 `defaultState` 本身（它是 Vuex state）。守卫须覆盖「全新安装 → 首次会话改值 → 再次启动」路径，不只测已有配置。
- **设置保存用叶子级 diff-merge，别整包覆盖**：全局设置面板打开期间，其他入口（任务面板压缩开关 / 另一进程的 CEP）可能写 storage；保存时整包写回会回滚这些字段。`mergeSettingChanges(base, edited, latest)` 只覆盖用户本次改动的叶子。两个配套铁律：① 基线 `base` 必须取「归一前的原始 storage 值」，不能取 `loadSetting()` 归一后的 `this.setting`，否则 `loadSetting` 补字段/类型归一的改动被 diff 当成"未改"、旧值永留；② 归一函数（如 `normalizeDebugLogSetting`）只修异常字段类型，保留同对象其他字段（port），不要整包替换。
- **mock storage 内存缓存坑**：浏览器里直接改 localStorage 的 mock fs 文件，bridge 的 `storage` 有内存缓存、读不到；端到端注入配置必须走 `window.ispartaAPI.storage.setItem(...)` 或注入后刷新页面。只看 localStorage 会误判成产品 bug（曾把 port 保留误判为失效）。

### CEP 原生独立设置窗（全局与任务）
- 既有 `.settings` Modeless 同 Bundle 子扩展仅一个物理窗，640×500 默认、420×320 至 1024×800；无 Menu/StartOn；真实 CEP 启用，桌面和 mock 保持原界面。任务单击、批量入口、工具栏以及全局默认设置统一走 `installSettingsHost`。
- `src/util/settingsWindow.js` 使用 mode=global/task、requestId、sender/source/target、TTL 与 ready ACK；恢复空窗 750ms 自动关闭，已开的窗口仅聚焦，必须先关闭当前草稿才能打开另一模式。不依赖两个面板共享 localStorage。
- 原生独立设置窗 UI：CEP 原生标题通过 setWindowTitle 按全局/任务模式本地化；系统 X 为唯一关闭入口。顶部仅分类与布局切换，无对勾。全局设置即时保存，关闭时补提交有效输入；任务窗口关闭提交经过原主窗校验的草稿，不启动转换；开始按钮仍走原预检/ACK 链。CEP 关于页从原生宿主读取当前实际扩展目录（DEV/正式不混），提供打开目录；Windows 从产品专属 NSIS 注册位置查找受管 maintenance-setup.exe，存在才显示安装向导，复制到临时目录后交系统交互式打开，不走静默更新流程；macOS 仅显示当前已校验的本地安装包，不主动下载。只在确认桌面程序存在时显示「打开桌面版」，点击时再次解析注册安装位置；不走安装器、不提权、不接受任意外部路径。通用工具栏横条独占全宽、自适应均布，启用态填充、禁用态灰色透明，普通开关开启轨道实色。独立窗 520px 起常规/压缩/关于恢复定宽标签与控件同行，路径字段独占整宽；输出任务路径标签不截断、格式并排、动画双列、压缩控制紧凑；420px 再降为窄布局。分类保留图标和文字，全部一页显示分组标题。全局与任务的格式选择均仅在「输出」分类，大小阈值及重试均仅在「压缩」分类；分类顺序与全部一页一致。桌面和 mock 内嵌弹窗保持原布局。
- `src/util/taskSettingsDraft.js`：主窗提供当前选中任务快照；任务窗口只编辑内存草稿，无本地任务储存第二份。关闭/开始时，主面板核对任务对象、选中集合、原始参数、锁状态及预设基线后验证白名单操作；原生关闭只提交且不启动，HMR 卸载同关闭；转换由主窗原有 `sortBar.startSelected` 预检及 processor 执行，重复消息不得重入。全局设置维持原有叶子合并写入 globalSetting。
- 开发模式通过 8082 HMR 自动更新；若之前 8082 停止导致面板落到 built 回退页，启动 serve:cep 后需要关闭再打开 DEV，不重启 AE、不安装新扩展。真实 AE 不用 Ctrl+R。
