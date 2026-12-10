# CEP 升级范围与双端边界

> 目的：明确从双端骨架（`e4aa7c1`）起，哪些升级是**双端共有**、哪些是 **CEP 注入**，
> 保证桌面主流程不被 AE 扩展侧改动误伤。改动归类若有调整，同步更新本表。

## 0. 分离原则（强制）

| 规则 | 说明 |
| --- | --- |
| 门控来源 | CEP 专属行为一律由 `hostAdapter.supportsCompImport` / `kind === 'cep'` / `body.is-cep` 控制 |
| 禁止裸改 | 不得在双端共用组件里写死 CEP 假设（路径形状、合成字段、AE 快捷键等） |
| 桌面回归 | 改 CEP 链路后须确认：桌面原生菜单、文件导入、删除任务、逐帧 delay、更新策略仍走原路径 |
| 断点 | 视口断点严格 CEP 注入（见 AGENTS.md §8.2）；桌面收窄不降档 |

## 1. 双端共有升级（桌面 + CEP 都生效，属产品改进）

| 类别 | 内容 | 主要 commit |
| --- | --- | --- |
| 工作台骨架 | 双端共用 Vue 工作台、Home 布局 | `e4aa7c1` |
| 空态导入 | 文件夹动画拖放区、键帽粘贴提示 | `4db2a76` |
| 底栏 | 开始按钮、帧频/循环并排、快捷键面板 | `0094f30` |
| 任务条视觉 | 进度底边条、iconbtn/齿轮统一、侧栏不溢出 | `896bb86` `a3995f2` `222778c` `1f0f091` |
| 右栏拖拽 | 跟手展开、迟滞阈值、open-task-setting | `0e51646` |
| 更新体验 | 双端检查更新、Dock/弹窗状态 | `4b597d5` |
| processor 稳定 | 大帧硬链接、命令超时、bin 多路径探测 | `242bee3` `cfbdb9f` `e044443` |
| 日志面板 | 近全屏、单行省略、筛选一行、IsCheckbox | `33a1637` |
| 右键菜单壳 | DOM 菜单兜底；桌面 Electron 仍走原生 popup | `33a1637` |
| 任务条同名消歧 | `displayTitleOf`（folderPath 后缀） | 早期 + `7212885` |
| 断点 token | `_bp.scss` + `breakpoints.js` 基础设施 | 断点统一轮 |

## 2. CEP 注入升级（必须门控，不影响桌面）

| 类别 | 内容 | 门控点 | 主要 commit |
| --- | --- | --- | --- |
| 合成输入源 | comp-source、合成树、hostscript.jsx | sourceAdapter 注册 | `e4aa7c1` 起 |
| 合成列表 | PAG 列式、合成图标、实时同步 AE 列表 | `supportsCompImport` | `a0c8ba3` `048706f` |
| 勾选同步 | 树↔任务列表双向、index:name 防误全选 | 合成树/CEP 分支 | `15b0b41` `6fe8aa6` |
| 渲序列链路 | aerender 后台渲、PNG 序列、帧命名/清理、帧数校验 | `comp-source` / `targets/cep` | `e1ee9bf` `7c3b5c6` `5b3ae94` `47f568e` 等 |
| 路径 | CEP 适配层注入 `basic.outputBasePath`（工程旁的合成名目录）；变量解析和序列帧/最终文件共用解析结果 | `comp-source.js` 注入；共享 `outputPath.js` 只消费 | `19f2cab` `e60f701` |
| 进度绑定 | 渲染进度前置状态、帧率跟合成 | `prepareSequence` | `15b7c00` `1d366c5` |
| 过滤条 | 搜索 / 帧率 / 帧数 | `showFilterBar` | `33a1637` |
| 底栏计数 | 选中/总数 | `isCepHost` | `7212885` |
| 右键三项 | 打开合成位置 / 输出目录 / 终止任务 | Comp 任务菜单 | `33a1637` |
| 输出工具栏 | 选中已完成任务后复制输出文件；悬停切换为打开输出目录 | 共享 Home + hostAdapter；桌面走 Electron IPC，CEP 用 Node 子进程复制、AE JSX `Folder.execute()` 打开 | 本轮 |
| 名字手势 | 单击名字打开该合成的输出设置（收成一条），双击名字在 AE 中定位合成；名字以外区域双击仍打开设置 | 合成树 `onNameClick` / `onNameDblclick` → `configure` / `locateComp`；`menu.js` `openSourceComp` | 本轮 |
| 行尾设置与多选（**仅 CEP**） | CEP 多选时点已选中行的「输出设置」保持整组选中、进共享批量设置；点未选中行才收成单项并提示。**桌面右栏常驻，行尾设置维持无条件 `selectOnlyAt` 的历史行为** | `projectList.onTaskSetting` 的 `isCepHost` 门控（CEP 才走「未选中才 `selectOnlyAt`」），与 `stopItem` 同约定 | 本轮 |
| 顶栏批量入口 | CEP 多选（>1）时显示带 N 角标的「批量输出设置」按钮，只打开覆盖层、不碰选中态；右端展开箭头仍负责 toggle 关闭 | `Home.vue` `ib-rail__btn--batch` → `openSettingsWindow()` | 本轮 |
| 合成树同名消歧 | folderPath 后缀 | 合成树组件 | `7212885` |
| 合成树列布局 | 表头只有两种手势：点击标题排序、拖右缘改列宽（分隔线跟手，宽度向右邻列借还）；列顺序、列宽档位与恢复默认宽度走表头右键菜单；最后一列右缘不设把手；名字+输出格式列默认自适应吃满，右缘可左右拖：拖窄留白、原路吃回自动恢复自适应，继续右拖则挤窄右侧数值列 | `supportsCompImport` / 合成树组件 | 本轮 |
| 小屏断点 | shell/列表/底栏降档 | `body.is-cep` + JS 门控 | `2c4d7b1` + 断点统一轮 |
| UI 适配 | 隐藏 Comp 胶囊、隐藏输出路径、CEP 覆盖层设置 | `showOutPath` 等 | `38124a3` 等 |

## 3. 当前合成输入交互与桌面保持原样

- CEP 当前工程合成会同步为任务列表项；合成树勾选联动任务选择，**名字单击打开该合成的输出设置**（行末齿轮列已移除）、**名字双击在 AE 中定位合成**，右键菜单首项「定位合成」保留。名字以外的整行双击仍是设置。切换任务列表 / 合成树时会对上一轮的失败任务复核产物：产物已存在改判完成，仍无产物则清掉原因回到待处理。任务列表行尾「输出设置」在 **CEP** 下不再无条件把多选收成单项：目标行已在选中集内时保持整组选中进共享批量设置，未选中才收成一条并提示（与右键 `stopItem` 同约定）。**桌面任务列表不受影响**——右栏常驻、`settingsOpen` 默认为真，行尾设置继续无条件 `selectOnlyAt` 只编辑本任务（历史行为，不得改动）。CEP 多选（>1）时顶栏另有一个带已选数角标的「批量输出设置」按钮，只打开覆盖层、不改选中态，右端「展开输出设置」箭头仍是 toggle 开关；两者指向同一个 `setting.vue` 多选态，没有第二份设置面板。
- 合成树列布局的唯一真相源是 `src/util/compTreeColumns.js`：可配置列（尺寸 / 帧率 / 运行状态）的顺序与宽度持久化在 `storage` 的 `compTree.columns`，表头与数据行共用同一份 `columnOrder` / `columnWidths`。**拖列宽时宽度变化必须由紧邻右侧列反向吸收**（数值列组总宽不变），否则名字列的 `flex:1` 会反向吃掉变化、被拖的分隔线不跟手；每帧从起始宽度快照重算整组，保证来回拖动可逆；最后一列右缘是面板边、无右邻可挤，不渲染把手，宽度改走右键菜单「窄 / 标准 / 宽」档位（`presetColumnWidth`）。名字 + 三个输出格式图标是表头那只撑满整列的搜索框（名字与 A/G/W 都在其下方，格式子列不单独出表头），宽度 `0` 表示自适应吃满（默认）。**右缘拖动是两段式**：往左拖窄 → 按实测像素宽固定并同表持久化（键 `name`），后面接一段 `flex:1` 留白、数值列不动；往右拖 → 先把留白吃回，恰好吃满写回 `0` 自动恢复自适应，继续右拖则按同一套「向右邻列借还」规则挤窄数值列组（组右缘仍贴右、分隔线跟手，全到 min 停住转橙）。分段点取实测（数值组左缘 − 名字列左缘），**不要把它当硬上限钳死**——默认已吃满时往右拖会被钳在第一帧，表现为「搜索栏拖不动宽度」；右键「恢复自适应宽度」只清 `nameWidth`。名字列下限 176，可配置列下限 36 / 32 / 56，压到极限时分隔线转警示色。列宽把手 16px 跨在列边界上，左右各 8px 都给 `col-resize`；列顺序与恢复默认宽度只走表头右键菜单，不再使用长按拖动重排与双击恢复。
- 运行状态列只显示最新一条：失败/中止取 `process.detail`（stderr 摘要），进行中取 `process.text`（渲染进度），完成态只留产物大小；整列（表头 + 内容）右对齐，与尺寸/帧率同一右缘；详细多行原因与逐文件产物在 hover 中展开。
- 合成树行会写入自定义拖拽数据，`comp-source.js` 保留 drop/paste 适配方法；但 `Home.vue` 当前 drop/paste 事件只处理文件导入，没有接入合成数据。不要将拖拽/粘贴合成当成已支持的 UI 操作。
- 桌面文件导入 / 拖放 / 粘贴、删除任务、Ctrl+Delete、逐帧 delay（`supportsFrameDelay`）、Electron 原生右键菜单（`menu:popup` / `menu:clicked`）和更新策略 `full` 仍走原桌面路径（CEP 更新策略为 `none`）。

## 4. 桌面回归检查点（改 CEP 后必过）

1. 右键任务 → 系统/Electron 原生菜单，不是 DOM 菜单
2. 「打开文件目录 / 打开输出目录」走 `shell.openPath` 打开目标目录本身，不是打开父目录选中目标
3. 窗口拖窄（≥820 minWidth）→ 列表/底栏**不**触发 CEP 降档
4. 文件任务导入、删除、逐帧设置正常
5. 日志面板、更新弹窗等共有 UI 正常

## 5. 实现要点备忘

- 桌面宿主判定用 `navigator.userAgent` 含 `Electron`（`contextIsolation` 下无 `window.process`）
- `openOsDir`：桌面走 `shell:openPath`；CEP 由 AE JSX `new Folder(path).execute()` 调系统文件管理器，Windows/macOS 共用宿主接口
- 文件剪贴板：桌面由主进程校验输出文件并调用系统文件剪贴板；CEP 经现有 Node 子进程桥按平台调用 Windows 文件 DropList / macOS AppleScript；不可将文件路径当普通文本写入剪贴板
- 断点样式包 `body.is-cep`；JS 断点加 `hostAdapter.supportsCompImport`


## 6. 渲染链路定案（2026-09）

| 项 | 结论 |
| --- | --- |
| AE 渲序列主路径 | **保留** `ispartaSavePngSequence` → `renderQueue.render()`（当前唯一能稳定出 PNG 序列的方案；接受阻塞） |
| aerender 后台渲 | **已删除**（本机挂死；`tryAerenderExport` / `spawnAerenderRaw` / `findAerender` 整链路无调用方） |
| `ispartaPreparePngRqItem` | **已删除**（双定义且零调用） |
| 合成缩略图渲出 | **已去除**（AE 无官方缩略图 API；不再用 renderQueue 实现预览） |

## 7. 桌面冲突排查结论（本轮）

| 风险点 | 状态 |
| --- | --- |
| `isElectronHost` 误判（contextIsolation 无 `window.process`） | **已修**：`userAgent` 含 Electron |
| `menu.js` 重写丢失 `changeDist` / `delItem` handler | **已补**：桌面原生菜单五项（打开/改路径/删除/终止）齐全 |
| `stopItem` 单选覆盖多选批量终止 | **已收**：仅当前项未选中时才 singleSelect，桌面多选仍批量停 |
| 打开目录语义与跨平台调用 | **已统一**：Electron `shell.openPath` 打开目标本身；CEP 用 AE `Folder.execute()` 跨 Windows/macOS 打开 |
| 视口断点误伤桌面收窄 | **已修**：`body.is-cep` + `supportsCompImport` 门控 |
| 过滤条 / 底栏选中总数 / 双击定位 | 门控 `isCepHost` / type=Comp，桌面文件任务不触发 |
| 合成缩略图删除 | 桌面文件缩略图（`fileList` 首帧）路径不受影响 |

## 8. 弹窗铺满写法（CEP 强制）

CEP 下「日志 / 默认设置」等弹窗要铺满面板时，**必须同时做三件事**，少一件都会被内联样式或外层 padding 卡住：

| 步骤 | 做法 | 反例 |
| --- | --- | --- |
| 1. 内联宽度 | IsDialog 的 `width` prop 传 `'100%'`（CEP 动态计算，桌面保留固定值） | 只写 CSS `width:100%` 会被内联 `width:560px` 盖掉 |
| 2. 外层 padding | 传 `root-class`（如 `log-dialog` / `gs-dialog`），CSS 收紧 `.is-dialog.xxx { padding: 6px; }` | 不收 padding 时左右被默认 `--is-s-6` 卡出边距 |
| 3. 面板尺寸 | `panel-class`（如 `log-panel` / `gs-panel`）+ `body.is-cep` 门控，给 `width/height/max-height: calc(100vh - 12px)` | 不加 `max-height` 覆盖会被基类 `calc(100vh - s-12)` 限制 |

参考实现：
- `src/ui-next/components/IsLogPanel.vue` → `log-dialog` / `log-panel`（ui.scss）
- `src/components/globalSetting/globalSetting.vue` → `gs-dialog` / `gs-panel`（globalSetting.scss）

桌面不得铺满：宽度走 `dialogWidth` 这类宿主判定（`hostAdapter.supportsCompImport`），样式包 `body.is-cep`。

## 9. 安装范围与 AE 探测

Windows NSIS 使用系统级 Common Files，macOS pkg 部署到 `/Library/Application Support/Adobe/CEP/extensions`；开发态用户级挂载与系统级正式安装不可同时保留同 ID 副本。实现以 `build/installer.nsh`、`electron-builder.yml`、`scripts/mac-pkg/postinstall` 和 [`ACCEPTANCE-RUNBOOK.md`](ACCEPTANCE-RUNBOOK.md) 为准。
