# CEP 面板持续占核排查与修复方案（待办）

> 状态：**仅文档，源码未改** · 2026-12-02 排查 · 2026-12-04 归档进 `docs/maintenance/`。
> 这是行动前的方案：事实、定位与待办都在，但所有「实现要点」需用户确认后再动手。
> 不是正式设计文档，也不代表当前实现。

## 1. 现象

- AE 2023 (23.5) 里打开 iSparta-next 面板后，渲染进程（`CEPHtmlEngine --type=renderer`）**持续占满一个 CPU 核**
  （实测 18:11:40 启动 → 18:18 累计 428 s CPU；同引擎 browser / gpu / utility 均 < 10 s）
- **没有开始任何任务也会卡**；点击无响应
- 页面本身挂载成功：`readyState=complete`，DOM 2897 节点，JS 堆 61 MB，无 CSS 动画，无 console 错误
- 主线程满载到连 CDP `Runtime.evaluate`（只读几个变量）6 s 内都排不上队

## 2. 已排除（有数据）

| 假设 | 结论 | 依据 |
|---|---|---|
| 封面循环播放（`startThumbPlay`） | **不成立** | 那是桌面版功能；CEP 下 `Home.wakeCompThumbs()` 是空函数，不渲染封面 |
| 日志每条都全量重写 storage 文件 | **不成立** | `~/.isparta-next/localstorage.json` 仅 45 KB，`iSparta-logs` 占 675 字节，文件 mtime 停在 11/30 —— 今天根本没在频繁写 |
| 转换进度每 200 ms 全量写盘 | **不成立** | `ITEMS_EDIT_PROCESS` 不调 `persistItems`；`persistItems` 本身已 200 ms debounce |
| jsx 端读像素 / 大尺寸合成计算 | **基本排除** | `ispartaGetProjectTree` 只取元数据（宽高/fps/duration/层数），`frames = round(fps × duration)`，无像素读取 |
| 任务条产物预估（角标估算） | **不成立（已实测）** | 见 §2.1 |
| 调试端口冲突 / 崩溃 | 已排除 | 8089 独占；CrashDumps 今日无新 dump |

### 2.1 预估角标为什么排除（用户怀疑项，逐层验证）

用户怀疑：任务条显示「产物预估信息」需要对大尺寸合成做读取计算，导致卡顿。逐层核查：

1. **本机持久化任务数据**（`~/.isparta-next/localstorage.json` → `iSparta-item`）：23 条 Comp 任务，**`fileList` 全部为 0、`sourceFile` 全为空**（尚未渲染过）。
2. 因此 `projectList.vue sourceOf()`（311 行）**不会**进入 `fs.statSize` 逐帧求和循环，直接落到 `estimateSourceBytes(宽, 高, 帧数)` —— 一个乘法 `w×h×4×f×0.28`（`qualityEstimate.js` 36 行）。
3. `readPngBitDepth(first)` 的 `first` 为空 → 返回 `null`，**不读任何文件**。
4. `estimateOutput` → `planStartingQuality` 是闭式公式（`Math.pow`，`sizePlanner.js` 59 行）；`planStartingColors` 最多遍历 8 个色数档位。无随体积增长的循环。
5. 调度方式：`lazyEstimate.js` 用 `requestIdleCallback`（CEP 无则 `setTimeout(0)`）每批 3 条，算完 `estimateTick++` 触发一次重渲染；缓存命中即不再调度。稳态下一轮就收敛。

**结论**：23 条任务 × 几十次算术，不构成持续满核。预估角标不是本次卡顿原因。

#### 顺带发现的真实缺陷（非本次病根，建议修）

`src/util/pngBitDepth.js` `readPngBitDepth(file)`（67 行）：只需要 IHDR 前 **26 字节**，却调用 `fs.readFileSync(file)` **把整张 PNG 读进内存**，再 `.slice(0, 26)`。CEP 桥 `nodeFs.readFileSync(p)` 无 encoding → 整文件 Buffer。
- 触发条件：任务 `fileList[0]` 或 `sourceFile` 存在（即跑过一次转换之后）
- 影响：1561×2500 RGBA 的帧约 15 MB/张，23 条任务 = 一次性读 300+ MB 进内存再丢弃；首帧渲染的空闲批次里同步执行
- 修法：用 `fs.openSync + readSync(26)`，或桥层补一个 `readHead(path, n)`；mock 的 `__bitdepth__:` 虚拟键路径保留

## 3. 仍然成立的怀疑（按优先级）

### 3.1 `syncCompTasks` 整表替换 `state.items` → 任务卡片全量重建（候选，未验证）

`src/store/index.js` 935–960 行：每次合成列表刷新（挂载时一次 + 每 60 s + 面板恢复可见时）：

- 对**每条合成** `_.cloneDeep(_.extend({}, tempState, {...}))`（936 行）——`tempState` 是整份 `globalSetting`
- 若有历史配置，再 `_.cloneDeep(previous.options)` 一次（940 行）
- 最后 `state.items = remain` **整个数组替换** → `projectList` 的 `v-for` 全部重新 patch
- 工程合成数多时，这是一次 O(合成数 × 设置体积) 的同步主线程工作 + 一次全列表重渲染

这解释「大工程一开面板就卡一下」，但**解释不了「持续占满一核不放手」**。且本机任务只有 23 条，`cloneDeep` 23 次也不足以满核 —— **此条只是候选，需 profile 证实**。

### 3.2 还有一条没找到的常驻循环

挂载后代码里能找到的自动执行只有：`loadAllCompsAsTasks()` 一次、`autoStartDebugLog` 起 HTTP 服务、8 s 后一次更新检查。均为一次性。
**「挂载后无操作仍持续 100%」的来源尚未定位**，需要 CPU profile。

## 4. 用户要求的改动

### 4.1 日志：两路日志生成与调试开关合并 —— 已实施

现状：
- 日志**始终生成**（`log.js` 每条 `push()` 都 `persist()` 落盘）
- 「开启日志调试」开关只控制 **HTTP 服务**是否对外提供（`debugLogController`）
- 两者独立：不调试也在持续生成 + 持久化
- **两路日志来源**（用户要求一起控制）：
  1. 扩展自身日志：`appLog.info/warn/error/...` → `log.js push()`
  2. console 转发日志：`src/cep/main.js` 30–57 行拦截 `console.error / console.warn / window.onerror / unhandledrejection`，以 `[CEP Console]` 前缀调 `appLog[level]` → **同一条 `push()`**
  - 即两路最终汇入同一份 `state.entries`，只需在 `push()` 一个入口判断开关即可同时静默

目标：**只有打开调试开关时才生成并持久化两路日志**；关闭时既不起服务、也不记录、也不持久化。

实现要点（`src/ui-next/log.js`）：
- `push()` 开头判断 `debugLog.getSnapshot().enabled`，未开启直接 return（保留 `state.seq` 递增以免 id 重复）
- 因 `debugLog` 在文件末尾才创建，需用模块级引用（`debugLogRef`）在运行时读取
- 关闭时**不清空**已有 `state.entries`（历史记录仍可在面板里看，只是不再新增）
- `main.js` 的 console 拦截走同一条 `push()`，**自动一并静默**，无需另改
- 模块顶层的「log ready」启动痕迹改为：开启动作成功时才写（`IsLogPanel.onDebugToggle` 与 `Home.autoStartDebugLog` 两处）

代价：出问题后再开日志看不到之前的记录（用户已接受：只有准备调试时才开）。

验证：`npm run lint` · `node scripts\dev\check.js cep` · mock 实测（开关关时面板无新增、开后有记录）· 真机

**实施记录（2026-12-02）**

- `src/ui-next/log.js`：新增模块级 `debugLogRef` 与 `debugEnabled()`（try/catch 读 `getSnapshot().enabled`）；`push()` 入口早退（仅 `state.seq += 1` 后返回，保 id 唯一、不落盘）；`log.debugLog = debugLog` 后回填 `debugLogRef = debugLog`。
- 「log ready」从模块顶层 `push` 改为订阅 `debugLog` 状态：`enabled` 由 false→true 时写一条（关闭期间不写、close 后再开仍会写一次）。这样两个开关入口（日志面板 / 通用设置）与启动自动开启都覆盖，无需分别改 UI 层。
- 实测（CEP `:8082/?mock=1`）：关闭态清空后面板保持 `0 / 0`（「还没有日志」），期间点视图切换 + 手动刷新各一次均无新增；页面重载后只回填 storage 里的历史条目（时间戳停在改造前），不产生新记录。
- 遗留：mock 环境没有 `debugLog` 桥实现，开关在 mock 里点不动（`unavailable`），「开启后有记录」只能在真机 CEP 验证；「清空」只清内存，storage 里的历史不会被删（改动前既有行为，本次未动）。

### 4.2 待用户确认后再做

- `syncCompTasks` 的 `cloneDeep` 降级 + `state.items` diff（候选，先用 profile 证实再决定）
- 抓 CPU profile 定位 3.2 的常驻循环

**`readPngBitDepth` 只读 26 字节 —— 已实施（2026-12-02）**

原方案的 `fs.openSync + readSync(26)` 在渲染进程里不成立：`src/util/node-env.js` 的 `fs` 是白名单代理，桌面走 `preload.js` → `background.js` 的 IPC handler，CEP 走 `targets/cep/**/lib/cep-bridge.js`，三层都没有句柄 API。改为在桥层新增「只读文件头」能力：

- `src/background.js`：新增 `fs:readHead` handler（`openSync` + `readSync(fd, buf, 0, len, 0)` + `finally closeSync`，`len` 夹在 0–4096），返回 `{type:'bytes', data: Array}`。
- `src/preload.js`：`fs.readHead(p, n)` 解包成 `Uint8Array`，失败/错误返回 `null`。
- `targets/cep/lib/cep-bridge.js` 与 `targets/cep/ui/lib/cep-bridge.js`（两份同构）：新增 `readHead`，`hasNode` 时用 `nodeFs.openSync/readSync`；无 Node（只用 CEP 原生 fs API）返回 `null`。
- `src/util/node-env.js`：`fs.readHeadSync(p, n)` 转发，桥不支持或异常一律 `null`。
- `src/util/pngBitDepth.js`：优先 `readHeadSync(file, 26)`；拿不到 26 字节时回退原来的整读 `readFileSync`（旧版 CEP 载荷 / mock 虚拟键路径保持可用）。
- 实测：三个真实 PNG（favicon-32 / icon-1024 / icon-128）只读 26 字节解析结果与整读 `slice(0,26)` 完全一致（`8-bit RGBA / 32 bits`）；缺失文件走 `catch` 返回 `null`。

### 4.3 切换视图不再重读工程树 —— 已实施（2026-12-02）

用户反馈「点切换 CEP 视图模式还是会刷新」。定位到刷新改手动时漏掉的一条路径：`Home.vue` 的 `toggleView` / `toggleCompTree` 各有两个分支都调 `refreshFailedCompTasksAfterSync()`，而它内部 `loadAllCompsAsTasks()` 会完整重读 AE 工程树并整表替换 `state.items`。

改法：删掉 `refreshFailedCompTasksAfterSync`，两个 toggle 变成纯视图状态切换（打开合成树仍保留原有的 `comp-tree-refresh` 事件，那只是让树组件重绘，不读 AE）。全量重读只剩两处入口：挂载时一次 + 顶栏手动刷新按钮。

实测（CEP `:8082/?mock=1`）：给 `loadAllCompsAsTasks` 打计数钩子后，点「合成树」按钮开→关，计数 **0**；点顶栏刷新按钮，计数 **1**。桌面 mock 无视图切换按钮（该按钮 CEP 专属），故不受影响。

## 5. 验证口径

- `node scripts\dev\check.js cep`
- CEP mock 实测：`node scripts\dev\preview.js cep --mock`，确认开关关时日志面板为空、开关开后有记录
- 真机：面板打开后无操作 60 s，renderer CPU 累计应 **< 5 s**（当前是 428 s / 6.5 min）

## 6. 本次不做

- 不改 `persistItems` / storage 结构（数据证明不是瓶颈）
- 不动封面播放相关代码（桌面功能，与 CEP 无关）

## 7. 待决策的优化项：工具栏对齐 + 可配置 + 刷新改手动（仅分析，未实施）

### 7.1 刷新改手动（独立可先做）

现状三条触发（`Home.vue`）：挂载 572 行 / `_compPollTimer` 每 60 s 573 行 / `visibilitychange` 576 行。
每次 = 2 次 evalScript（`ispartaGetProjectStatus` + `ispartaGetProjectTree`，jsx 遍历整个工程树）→ `syncCompTasks` 整表 `cloneDeep` → `state.items` 整体替换 → 列表全量重渲染。

**注意**：这三条都是一次性触发，解释「间歇卡一下 / 切回来卡一下」，**不是**持续满核的病根。

改法：删 `_compPollTimer` 与 `visibilitychange`，保留挂载时一次；新增「刷新」按钮调现成 `loadAllCompsAsTasks()`。
代价：AE 里新建/改名合成后面板不再自动同步，需在刷新按钮 tip 或引导里说明。
后端 / jsx：**不改**。

### 7.2 工具栏对齐：现状

同一个 `.ib-rail` 模板（`Home.vue` 110–253 行），按 `supportsCompImport` 分 6 处 `v-if`。
共有：引导、设置、输出动作、日志、折叠箭头。CEP 特有：品牌、视图切换、批量输出设置。桌面特有：主题、语言、删除所选。

### 7.3 目标形态：注册表 + 两处渲染

- 新建 `src/util/toolbarRegistry.js`：每项 `{ id, icon, titleKey, host: 'all'|'desktop'|'cep', locked, defaultEnabled }`
- 工具栏 `v-for` 注册表渲染**真按钮**；全局设置新增「工具栏」区块渲染**同图标的开关**
- 图标/标题同源，不是同一组件实例用两处

### 7.4 固定约束（用户明示，硬约束）

**locked 项不可隐藏、不可排序，数据层也不认 `enabled:false`**（启动归一化强制拉回 `true`，同 `globalPrefs.js` 119 行对 `debugLog` 的归一思路）：

| 固定项 | 理由 |
|---|---|
| 品牌 logo（CEP） | 标题位，固定最左 |
| 全局设置 | 它是进入工具栏配置本身的入口，藏掉 = 把自己锁在外面 |
| 折叠箭头 | 固定最右，控制侧栏 |
| 拖拽手柄 | 布局控件，不是功能 |
| 批量输出设置（CEP，选中 >1） | 条件按钮，显示由状态决定 |
| 删除所选（桌面） | 基础操作，AGENTS §4 Delete/Backspace 等价入口 |
| 输出动作 | 任务完成后的唯一出口 |

**可配置项**：引导、视图切换（CEP）、主题（桌面，设置里有同功能）、语言（桌面，设置里有同功能）、日志（设置里有入口）、刷新（新增，CEP）。

### 7.5 复用现有实现

- 持久化结构照 `compTreeColumns.js`：`toolbar.items = [{id, enabled}]`、`toolbar.order = [...]`
- 「重置」同 `compTree.vue` 1121 行「恢复默认」；重置可逆，**不弹确认框**，toast 即可（§8.3.1）
- 保存必须走 `mergeSettingChanges` 叶子级 diff-merge，否则回滚其他入口的写入
- 拖拽手势：工具栏比表头高，可接受；但 locked 项**不进**排序集合

### 7.6 改动范围

前端：`toolbarRegistry.js`（新）、`Home.vue`、`globalSetting.vue`、`store/index.js`、`locales/*`（三语）、`shell.scss`。
后端 / 桥 / jsx：**不改**。
测试：注册表 L1（含负向对照：locked 项被塞 `enabled:false` 时守卫必须变红）、`check.js cep`、mock 实测。

### 7.7 建议拆分

两个独立 commit：① 刷新改手动（小，先做）；② 工具栏对齐 + 配置（大）。
