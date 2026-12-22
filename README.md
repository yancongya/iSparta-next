<div align="center">

<img src="public/readme-banner.svg" alt="iSparta-next 图标" width="100%">

<h1>iSparta-next</h1>

<p>APNG / Animated WebP / GIF / PNG 序列，互转与压缩。</p>

<p><i>停更多年的经典 iSparta，在 Electron 28 + Vue 2 上重构的现代维护版。转换全程在本地完成，不上传云端。</i></p>

<p>
  <a href="https://github.com/yancongya/iSparta-next/releases"><img alt="Windows" src="https://img.shields.io/badge/-Windows-0078D6?style=flat-square&logo=windows&logoColor=white"></a>
  <a href="https://github.com/yancongya/iSparta-next/releases"><img alt="macOS" src="https://img.shields.io/badge/-macOS-000000?style=flat-square&logo=apple&logoColor=white"></a>
  <a href="https://github.com/yancongya/iSparta-next/releases"><img alt="Linux" src="https://img.shields.io/badge/-Linux-FCA216?style=flat-square&logo=linux&logoColor=black"></a>
</p>

<p>
  <a href="https://github.com/yancongya/iSparta-next/releases"><img alt=" Latest release" src="https://img.shields.io/github/v/release/yancongya/iSparta-next?include_prereleases&label=Release&style=flat-square"></a>
  <img alt="Downloads" src="https://img.shields.io/github/downloads/yancongya/iSparta-next/total.svg?style=flat-square">
  <img alt="CI" src="https://img.shields.io/github/actions/workflow/status/yancongya/iSparta-next/build.yml?branch=master&label=CI&style=flat-square">
  <img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square">
</p>

<p><a href="https://github.com/yancongya/iSparta-next/releases"><b>下载安装包 →</b></a> · <a href="https://yancongya.github.io/iSparta-next/">产品官网</a> · <a href="README.en.md">English</a></p>

<img src="docs/screenshots/desktop-workspace-hd.webp" alt="iSparta-next 工作台" width="720" style="border-radius:12px;">

</div>

**iSparta-next** 是在停更多年的经典 [iSparta](https://github.com/iSparta/iSparta) 基础上重构的桌面动图转换工具，支持 **APNG / Animated WebP / GIF / PNG 序列** 之间的互转与压缩，并可在 After Effects 面板中直接调用。

### 产品宣传片

<div align="center">

<a href="https://yancongya.github.io/iSparta-next/#promo"><img src="landing/assets/isparta-promo-poster.webp" alt="iSparta-next 宣传片：桌面与 After Effects 批量输出" width="480"></a>

<p><a href="https://yancongya.github.io/iSparta-next/#promo"><b>▶ 观看宣传片（57 秒）</b></a> · <a href="landing/assets/isparta-promo-credits.txt">音频来源</a></p>

</div>

### 更新检查与自动更新

- 启动约 8 秒后向 **GitHub Releases** 检查一次版本（仅携带版本号与系统类型，可在 **默认设置 → 自动检查更新** 关闭）；发现新版在**应用内右下角**弹出非阻断卡片，确认后下载，完成后提示**重启以更新**。
- **Windows（NSIS）/ Linux（AppImage）/ macOS（pkg）** 均支持应用内更新，macOS 安装时请求管理员权限；CI 包未签名，系统可能要求手动允许打开。**AE 面板**复用同一官方安装包，装完需重启 After Effects。
- 机制、架构与限制见 [`docs/CHANGELOG.md`](docs/CHANGELOG.md#更新机制)；发版步骤见 [`docs/RELEASE.md`](docs/RELEASE.md)；Windows 免费签名见 [`docs/SIGNPATH.md`](docs/SIGNPATH.md)。
- **下载的安装包放在哪、会不会堆积**：Windows 安装版在 `%LOCALAPPDATA%\isparta-next-updater`（最多两个整包，下次下载时清空 `pending`），macOS pkg 装完即删；AE 面板下载的是不带版本号的稳定文件名，每次同名覆盖，装完即删，中断留下的残片会在下次下载前清理。完整路径、清理命令与代码依据见 [`docs/AUTO-UPDATE-CACHE.md`](docs/AUTO-UPDATE-CACHE.md)。

> **安装与更新**：Windows 与 macOS 安装包固定系统级；检测到 After Effects 时同步部署同版本 CEP。桌面版和 AE 面板共用官方安装包更新，完成后按提示重启桌面版或 After Effects。AE 面板能力与升级边界见 [`docs/CEP-UPGRADE-SCOPE.md`](docs/CEP-UPGRADE-SCOPE.md)。

### 近期亮点

- **压缩路线**：APNG / GIF 可选质量系数或 2–256 色深档位；体积超限时逐档重试，预估角标可按输出格式轮换查看
- **序列导入**：`ah16_06.pcx.png` 这类带中间扩展名的连续图片会归为一组任务
- **AE 面板**：合成树 / 任务列表一键切换，合成树显示运行状态与产物大小、列宽可拖、可按合成切换输出格式；名字悬停下划线，单击名字打开输出设置、双击名字在 AE 中定位合成，右键另有定位合成 / 打开合成位置 / 输出目录 / 终止任务；多选后顶栏可一键进入批量输出设置，过滤条钉顶
- **任务与输出**：单项合成设置会保留；默认输出名取自合成名，手动命名独立保留；任务条显示最终输出文件大小，完成后按输出格式显示可点击复制的角标；复制文件提供进度与结果反馈
- **独立设置窗口**：AE 全局、单项及批量输出设置使用原生可调尺寸窗口；输出格式与路径归输出、大小限制与质量归压缩，图标和分类文字在正常尺寸下完整显示。关于页可打开实际安装目录、已安装桌面版及可用维护向导
- **大小预估与自检**：转换前按目标体积预估起始档位并在任务条右上角、合成树状态列常驻显示预估产物大小（≈xx KB/MB，点角标按格式轮换、悬停看明细；序列帧按全部帧统计）；编码器哈希清单自检，损坏自动改用健康副本，「关于」页可查看结果
- **输出操作**：复制已完成任务的文件；按住 Alt 悬停工具栏按钮可直接打开输出目录
- **向导式一体安装**：固定系统级安装（UAC 授权，CEP 进 Common Files，全机只留一份），可选安装目录并按「桌面版 / AE 扩展」勾选组件，维护页支持更改、修复、重装与卸载；系统语言为简中 / 繁中 / 英文时安装界面跟随，「关于」页可查看安装位置并打开安装向导
- **首启引导（7 页）**：欢迎 → 导入 → 输出 → 命名 → 路径变量 → AE → 完成，搭配流体光晕背景，一次讲清导入方式、输出设置与命名规则
- **品牌标识统一**：桌面端、AE CEP 面板与产品官网统一采用默认静态、悬停（hover）切换动态的品牌 logo 交互；首启欢迎页使用动态状态循环图形
- **更新日志**：「关于」页新增更新日志入口，可查看要点摘要、展开详细说明并回看历史版本；CEP 下更新、升级与更新日志弹窗均上下铺满、内容区内部滚动
- **防覆盖与保真压缩**：输出名冲突按格式单独加后缀（输入框同一行开关、任务条同步显示）；覆盖源文件与跨任务同名产物均走三选弹窗（直接覆盖 / 加后缀另存 / 取消），不会静默覆盖；APNG 支持关闭压缩保留 32-bit RGBA 无损画质，体积预估角标常驻显示
- **任务条与提示**：文件名 / 序列帧 / 源体积胶囊化并可悬停看详情，进度条改圆角轨道 + 流光；预估与长提示统一为贴近鼠标的富信息卡，语义只用文字颜色区分
- **消息与询问**：toast 统一为顶部胶囊并修复「不显示 / 被弹窗盖住」；所有阻断式询问收敛到同一个弹窗（取消 / 确认 / 破坏性备选）
- **对比与调试**：前后对比弹窗支持分割线拖动、画布缩放平移、切换背景与动图一键同步；全局设置支持本地调试日志开关与端口同行显示、一键复制 Agent Prompt

每个版本的完整变更见 [`docs/CHANGELOG.md`](docs/CHANGELOG.md)。

### 适合这些场景

- **APNG 转 GIF / APNG 转 WebP**，或反向 **GIF 转 APNG、WebP 转 APNG**
- **PNG 序列合成动图**（表情包、贴纸、帧动画导出）
- **动图压缩**：控制输出体积（例如贴纸平台 1MB 限制）
- **批量转换** 多组帧文件，按目录 / 日期归档
- 找 **iSparta 替代品**、停更后的 **APNG 工具** 桌面版

## 项目背景：为什么还有 iSparta-next

**原版 [iSparta](https://github.com/iSparta/iSparta) 已长期停止维护**——Electron 主版本停在旧内核、界面与转换链路多年未迭代，大量历史 Issue（帧错乱、路径打开失败、存储异常、打包过时等）无人修复，安全补丁也跟不上。

本仓库 **不是** 原版的简单补丁，而是在社区 fork（主要基于 [bigxixi/iSparta](https://github.com/bigxixi/iSparta)，该 fork 已完成 libwebp 安全升级、Electron 6→13、CI 迁移等必要基建）之上 **再次 fork 后做的前后端重构**，代号 **iSparta-next**：

- **后端 / 运行时重构**：Electron 13 → 28，去掉 `remote`，开启 `contextIsolation` / `sandbox`，文件与进程能力收拢到主进程 IPC
- **前端整体重做**：弃用 Element UI，自研设计系统与两栏工作台，补齐主题、动效、对比等现代工具体验
- **功能增量**：输出大小阈值、输出路径模板、粘贴导入、前后对比滑块等原版没有的能力
- **工程可维护性**：GitHub Actions 多平台构建、Windows 免签名本地打包、规格文档与升级路线归档

### 与旧版 / 中间 fork 的关系

| 来源                                                        | 状态        | 相对原版的主要动作                                                                                  | 与本仓库关系                                                                                        |
| --------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| [iSparta/iSparta](https://github.com/iSparta/iSparta)（原版） | **长期停更**  | 经典 APNG/WebP 转换工具；大量 bug 未修                                                                | 产品形态来源，**不建议再直接使用**                                                                           |
| [Xheldon/iSparta](https://github.com/Xheldon/iSparta)     | 社区维护中     | 修帧乱序等问题；部分界面修补                                                                             | 历史参考之一                                                                                        |
| [bigxixi/iSparta](https://github.com/bigxixi/iSparta)     | 社区 fork   | libwebp 1.5（修 CVE-2023-4863）、Electron 6→13、Vue CLI 4、`execFile` 防注入、存储/锁死修复、GitHub Actions | **本仓库的直接上游**                                                                                  |
| **本仓库 iSparta-next**                                      | **当前维护版** | 见下方「相对旧版：修了什么 / 多了什么」                                                                      | 在 bigxixi 基建上完成前后端重构与功能扩展，安装包见 [Releases](https://github.com/yancongya/iSparta-next/releases) |

### 相对旧版：修了什么

| 类别         | 旧版问题                                        | iSparta-next 现状                                                                            |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 安全         | 依赖 `electron.remote`；渲染进程可裸调 Node；命令拼接有注入风险 | IPC + preload 白名单；`contextIsolation` / `sandbox` / `nodeIntegration:false`；`execFile` 受控执行 |
| 运行时        | Electron 停在旧主版本，安全补丁缺失                      | **Electron 28.3.3**                                                                        |
| 依赖安全       | 旧 libwebp 存在高危漏洞（CVE-2023-4863 等）           | 继承上游升级的 **libwebp 1.5** 及对应二进制                                                             |
| 帧序         | 导入/打开目录时偶发帧错乱、乱序                            | 自然排序补全打开目录与拖拽路径；同树 APNG 去重                                                                 |
| Windows 路径 | 「打开原目录」在 Windows 下路径分隔符异常                   | 已兼容修复                                                                                      |
| 存储 / 状态    | 缓存读空、转换锁死、导入 options 共享引用污染                 | 存储改主进程实现；转换锁与缓存恢复加固；导入实例隔离                                                                 |
| 命名         | 强制/自动追加 `_apng` 后缀，输出位置也不直观                 | 默认后缀留空；首个输出预设直接写源目录（不再强行建 `/output`）                                                       |
| 打包         | Travis/AppVeyor 失效；Windows 无签名环境易卡          | GitHub Actions；本地 `electronDist` + 跳过签名，`build:windows` 可出包                                |

### 相对旧版：多了什么功能

原版没有、本仓库新增或重做后的产品能力：

1. **输出大小阈值**  
   默认 1MB；设定阈值和最多尝试次数后，超限时自动分配质量降幅并重压，适配贴纸与平台体积上限。
2. **输出路径策略 + 变量模板**  
   源目录 / 旁级目录 / 自定义目录；支持 `{srcPath}` `{srcName}` `{srcParent}` 等路径变量，批量导出更可控。
3. **前后对比滑块**  
   转换完成后点击缩略图，可滑动（或键盘微调）对比原图与输出效果。
4. **粘贴导入**  
   除拖拽、打开目录外，支持直接粘贴截图入队。
5. **亮 / 暗主题（含跟随系统）**  
   桌面顶栏可快捷切换；桌面与 CEP 均可在设置面板中切换，支持跟随系统。
6. **自研 UI 工作台（替换 Element UI）**  
   两栏布局（任务列表 + 输出设置）、封面 1:1 缩略图、悬停预览、折叠面板、进度光带、批量统计、设计 token 化，降低第三方组件库耦合。
7. **交互与动效增强**  
   列表入场、数字滚动、完成彩带、拖放反馈；尊重 `prefers-reduced-motion`。
8. **逐帧延时配置**  
   PNG 序列可单独调整每帧 delay，不再只能用全局帧频。
9. **全局默认设置**  
   预设输出格式、质量、后缀、大小阈值等，减少重复配置。
10. **多任务批量工作流强化**  
    多选、批量开始、统一输出到目录、失败/成功统计、打开输出目录等路径更完整。
11. **运行日志面板**  
    工具条一键打开；按级别筛选（全部 / 信息 / 成功 / 警告 / 错误），支持自动滚动跟读，便于排查转换失败与路径问题。
12. **压缩双路线（质量 / 色深）**  
    APNG / GIF 可选质量系数或 2–256 色深档位；色深路线用 gifsicle 精确量化、体积更稳定，两条路线的体积超限都逐档自动重试。
13. **产物体积预估**  
    转换前按目标体积反推起始档位，任务条与合成树常驻显示预估大小；序列帧按全部帧统计，角标可点按格式轮换、悬停看明细，估算在后台异步完成。
14. **合成树工作流强化**  
    任务列表与合成树一键切换；合成树列宽可拖、显示运行状态与产物大小、可按合成切换输出格式；名字悬停下划线，单击名字打开设置、双击名字在 AE 中定位合成，多选进入批量输出设置。
15. **设置分栏与序列帧目录**  
    输出 / 全局设置按类别分栏、窄面板收成图标 tab，可切换「全一页」布局并记住偏好；AE 扩展的序列帧目录与成品输出路径分开配置，均支持变量模板。

> 产品历史与当前实现边界见 [`docs/CHANGELOG.md`](docs/CHANGELOG.md)、[`docs/PLAN-DUAL-TARGET.md`](docs/PLAN-DUAL-TARGET.md) 和 [`docs/CEP-UPGRADE-SCOPE.md`](docs/CEP-UPGRADE-SCOPE.md)。

## 截图

<details>
<summary><b>展开查看全部界面截图（桌面端 + AE 扩展端）</b></summary>

> 图片直接截取亮色模式下的浏览器 Web UI，不含展示外壳；使用示例数据，不代表 Electron／AE 实机验收。先运行 `npm run dev:all`，再运行 `node scripts\sync-screenshots.js --capture` 自动截图并同步落地页；也可用 `--capture=desktop` / `--capture=cep` 只重拍一端。独立展示外壳仍可在本地 `http://127.0.0.1:8080/mockup.html?target=desktop`（或 `target=cep`）预览，版本号可直接编辑或传 `version=4.0.0`。`--check` 校验图片是否漂移（CI 会跑）。图源唯一真相源在 [`docs/screenshots/`](docs/screenshots)。

**桌面端**

|                                     工作台（任务列表 + 输出设置）                                     |                                   空状态（拖放 / 粘贴导入）                                   |
| :--------------------------------------------------------------------------------------: | :--------------------------------------------------------------------------------: |
| <img src="docs/screenshots/desktop-workspace-hd.webp" alt="桌面工作台：任务列表与输出设置" width="480"> | <img src="docs/screenshots/desktop-empty.webp" alt="空状态：拖放、粘贴、点击打开目录" width="480"> |

|                                     默认设置（输出路径与变量模板）                                     |                                          默认设置（版本与更新）                                          |
| :-------------------------------------------------------------------------------------------------: | :-------------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/desktop-settings-general.webp" alt="默认设置：输出路径与变量模板" width="480"> | <img src="docs/screenshots/desktop-settings-update.webp" alt="默认设置：当前版本、检查更新与关于" width="480"> |

**AE 扩展端**（同一套工作台，装在 After Effects 面板里）

|                                            合成列表                                           |                                           合成树                                          |
| :---------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/cep-task-list.webp" alt="AE 扩展：合成任务、格式、帧率与预估大小" width="480"> | <img src="docs/screenshots/cep-comp-tree.webp" alt="AE 扩展：合成树，显示尺寸、帧率与运行状态" width="480"> |

|                                      输出设置（序列帧目录 + 成品路径）                                      |
| :-----------------------------------------------------------------------------------------: |
| <img src="docs/screenshots/cep-output-settings.webp" alt="AE 扩展：序列帧目录与成品输出路径" width="480"> |

</details>

## 下载

请直接到 **[Releases](https://github.com/yancongya/iSparta-next/releases)** 页面下载最新版本。文件名中的 `<版本>` 指该 Release 的版本号（如 `3.8.1`）。

### 该下哪个包

| 平台 | 架构 | 推荐下载 | 其他格式 |
| --- | --- | --- | --- |
| Windows 10 / 11 | x64 | `isparta-next-<版本>-win-x64.exe`（NSIS 安装版，双击安装） | `…-win-portable-x64.zip`（免安装便携版）/ `…-win-portable-x64.exe`（单文件便携） |
| macOS 11+ | Apple 芯片（arm64） | `isparta-next-<版本>-mac-arm64.pkg`（系统级安装） | `…-mac-arm64.zip`（应用包） |
| macOS 11+ | Intel（x64） | `isparta-next-<版本>-mac-x64.pkg` | `…-mac-x64.zip` |
| Linux | x64 | `isparta-next-<版本>-linux-x64.AppImage`（免安装） | `…-linux-x64.tar.gz` |

**AE 扩展**：桌面安装包在检测到 After Effects 时会**自动部署同版本 CEP 面板**，多数情况无需单独下载。只有已有 AE、想手动安装扩展时才下载 `isparta-next-<版本>-cep-win.zip` / `…-cep-mac.zip`，解压后按包内说明放入 CEP 扩展目录并重启 AE。

想要始终指向最新版的固定链接（便于脚本 / 文档引用），用 `releases/latest/download/` 加下面的稳定文件名，例如：

```text
https://github.com/yancongya/iSparta-next/releases/latest/download/isparta-next-win-x64.exe
```

稳定文件名：`isparta-next-win-x64.exe`、`isparta-next-win-portable-x64.exe`、`isparta-next-win-portable-x64.zip`、`isparta-next-mac-arm64.pkg`、`isparta-next-mac-x64.pkg`、`isparta-next-linux-x64.AppImage`、`isparta-next-cep-win.zip`、`isparta-next-cep-mac.zip`。 electron-updater 的自动更新不走这些别名，而是读各平台 `latest*.yml` 内的版本化路径。

三端均由 GitHub Actions 构建。安装包目前**未做代码签名 / 公证**，首次打开可能被系统拦截，按下表处理即可。

### 首次打开提示怎么处理

<details>
<summary><b>macOS：「无法打开，因为来自身份不明的开发者」</b></summary>

安装包未做签名 / 公证。`.pkg` 右键 → 打开 → 仍要打开；或安装后到「系统设置 → 隐私与安全性」点「仍要打开」。若仍被拦截，对应用执行以下命令（路径按实际安装位置）后再打开：

```bash
sudo xattr -cr "/Applications/iSparta-next.app"
```

</details>

<details>
<summary><b>Windows：「Windows 已保护你的电脑」（SmartScreen）</b></summary>

本地安装包未做代码签名，点「更多信息 → 仍要运行」即可。签名进展见 [`docs/SIGNPATH.md`](docs/SIGNPATH.md)。

</details>

<details>
<summary><b>Linux：双击 AppImage 无反应 / 白屏</b></summary>

先赋予可执行权限：

```bash
chmod +x isparta-next-*.AppImage
```

若提示缺少 FUSE，安装 `libfuse2`（Ubuntu 22.04+：`sudo apt install libfuse2`），或用免 FUSE 方式运行：

```bash
./isparta-next-*.AppImage --appimage-extract-and-run
```

个别原生工具还需要 `sudo apt-get install libpng16-dev`。

</details>

<details>
<summary><b>安装后 AE 里看不到面板</b></summary>

确认安装时检测到了 After Effects，然后重启 AE。仍未出现时，用上面的 CEP zip 手动安装，或看 [`targets/cep/README.md`](targets/cep/README.md)。

</details>

更多排障入口见工具条「运行日志」面板和 [`docs/ACCEPTANCE-RUNBOOK.md`](docs/ACCEPTANCE-RUNBOOK.md)。

> 需要自己编译或参与开发，请往下看「快速开始」。

## 功能

### 格式转换

| 输入     | 输出            | 说明                       |
| ------ | ------------- | ------------------------ |
| PNG 序列 | APNG          | 多帧合并为动图，可设帧频、循环次数；支持逐帧延时 |
| GIF    | APNG          | 无损 / 可控质量转 APNG          |
| WebP   | APNG          | 动图 WebP 转 APNG           |
| APNG   | Animated WebP | 可设循环、无损、压缩质量             |
| APNG   | GIF           | APNG 转 GIF               |
| APNG   | APNG          | 无损 / 有损压缩，减小体积           |

APNG / GIF 的压缩可在**两条路线**中二选一（旧配置与旧任务行为不变）：

- **质量系数**：按 Q 值压缩，兼容原有工作流；修复了 APNG 有损压缩质量设置不生效的问题。
- **色深档位**：固定 2 / 4 / 8 / 16 / 32 / 64 / 128 / 256 色调色板，体积更小更稳定；GIF 由 gifsicle 精确量化到目标色数（全帧共享调色板、帧数不变）。WebP 无色数概念，选色深路线时置灰。

两条路线都支持体积超限自动降档重试：质量路线逐档降 Q，色深路线按 256→128→…→2 逐档降色数。产物预估角标可点击按格式轮换、悬停查看全部明细。

### 工作流能力

- **首启引导**：首次启动按「导入 → 输出 → 命名 → 路径 → AE」走一遍，快速认全工作流，之后不再打扰
- **批量处理**：一次导入多个任务，各自独立配置，支持批量开始与统一输出目录
- **拖拽 / 粘贴导入**：拖入文件或文件夹，或直接粘贴截图
- **输出路径模板**：源目录、旁级目录或自定义目录，支持 `{srcPath}` `{srcName}` `{srcParent}` 等变量
- **输出大小阈值**：超限后按设定次数自动降档重压（质量路线降 Q、色深路线降色数），只保留最终结果
- **体积预估**：转换前按目标体积反推起始档位；任务条与合成树常驻显示预估产物大小（序列帧按全部帧合计），角标可点击按格式轮换、悬停看明细
- **序列帧目录（AE 扩展）**：中间 PNG 帧的输出路径独立于成品动画，可设预设、选目录、用变量模板，默认放在工程旁的合成名目录
- **批量输出设置**：AE 面板多选合成后顶栏一键进入批量设置，共享路径、格式与质量一次配好
- **设置布局切换**：输出 / 全局设置可在「分类标签」与「全部一页」间切换，偏好自动记住；窄面板分类收成纯图标 tab
- **前后对比**：转换完成后可滑动对比原图与结果
- **亮 / 暗主题**：亮色、暗色、跟随系统
- **多语言**：简体中文、繁體中文、English
- **默认设置**：全局预设输出格式、压缩路线、质量 / 色数、后缀等，减少重复配置

## 环境要求

- [Node.js](https://nodejs.org/)（建议使用仓库 `.nvmrc` 指定的 20，与 CI 一致）
- npm
- Linux 额外依赖（部分原生二进制需要）：

```bash
sudo apt-get install libpng16-dev
```

## 快速开始

```bash
# 克隆本仓库（iSparta-next）
git clone https://github.com/yancongya/iSparta-next.git
cd iSparta-next

# 默认 Web UI 模式：跳过 Electron 下载
node scripts/dev/mode.js web install
node scripts/dev/mode.js web preview
```

本地默认只在浏览器预览 UI，不执行生产构建。切换 Electron 桌面或 CEP 界面模式时，将命令中的 `web` 换为 `desktop` 或 `cep`；桌面 install 会恢复 Electron 运行时。完整模式约定见 [AGENTS.md](AGENTS.md)。

停止预览服务后运行 `node scripts/dev/mode.js web clean` 查看清理范围，追加 `--apply` 执行。Web/CEP 模式会清理构建缓存、中间产物和 Electron 运行时；桌面模式保留运行时。源码、依赖本体和最终安装包保留。

## 构建

日常 UI 修改只需预览、lint 和必要逻辑测试；正式构建交给 CI。下面的本地构建命令仅在明确需要本地产物时使用，完成后立即执行 `npm run clean:build:apply`。普通 commit/push 不发版，Release 需单独明确触发。

```bash
# 三端（mac / win / linux）
npm run build

# 仅 Windows
npm run build:windows
```

构建产物输出在 `dist_electron/`。

### 打包说明

- 使用 `electron-builder`，配置见 [`electron-builder.yml`](electron-builder.yml)
- 打包时优先使用本地已安装的 Electron（`electronDist`），避免重复下载
- Windows 构建默认跳过代码签名（`signAndEditExecutable: false`）
- 应用 ID：`io.github.isparta`

### CI 与发版

仓库里有两条 Actions 工作流：

| 工作流                      | 文件                                           | 触发                     | 作用                                                |
| ------------------------ | -------------------------------------------- | ---------------------- | ------------------------------------------------- |
| **Build Multi-Platform** | [build.yml](.github/workflows/build.yml)     | push `master` / 手动     | 构建 Win/Linux/macOS Artifact（约 7 天），**不发 Release** |
| **Release**              | [release.yml](.github/workflows/release.yml) | 手动 `workflow_dispatch` | 自动升版本 → 提交并打 tag → 构建三端 → 创建 GitHub Release       |

#### 日常构建

推送到 `master` 会自动出测试包；也可在 Actions 页面手动跑 `Build Multi-Platform`。

#### 正式发版（本地 CLI 触发，云端 CI/CD 打包）

本地不构建安装包，只触发 GitHub Actions：

```powershell
.\scripts\release.ps1 -Bump patch
# 或 minor / major，可加 -DryRun、-Prerelease
```

也可网页：**Actions → Release → Run workflow**，或：

```powershell
gh workflow run release.yml -R yancongya/iSparta-next -f bump=patch -f prerelease=false -f dry_run=false
```

选择：

- **bump**：`patch` / `minor` / `major`（从当前 `package.json` 版本递增）
- **prerelease**：勾选后在 GitHub 上标为 Pre-release（测试包可勾，正式版可不勾）
- **dry_run**：只试算版本并构建，不提交、不打 tag、不发 Release

运行成功后会：

- 更新 `package.json` / `package-lock.json` 版本号
- 提交 `chore(release): vX.Y.Z [skip ci]` 并创建 `vX.Y.Z` 标签
- **自动汇总**上个 tag 以来的 commit（feat/fix/docs/ci 等）生成 Release Notes
- 用该版本号在 GitHub runner 上构建 Win / Linux / macOS，资产命名为：
  - `isparta-next-<ver>-win-portable-x64.exe`（单文件便携）
  - `isparta-next-<ver>-win-portable-x64.zip`（便携目录）
  - `isparta-next-<ver>-linux-x64.tar.gz`
  - `isparta-next-<ver>-mac-arm64.pkg`
  - `isparta-next-<ver>-mac-x64.pkg`

> 说明：发版提交带 `[skip ci]`，避免和日常 CI 重复构建。  
> 三端（Win / Linux / macOS x64+arm64）均由 Release 工作流在云端打包并挂到同一 Release。  
> 若 `master` 开了分支保护禁止 bot 直推，请改用 Personal Access Token 配 `secrets.RELEASE_TOKEN`，或先临时放开保护；当前工作流默认使用 `GITHUB_TOKEN`。

不建议再手动打 `v*` 标签「碰运气」发版：**只有 Release 工作流会创建公开 Release**。

精简操作清单见 [`docs/RELEASE.md`](docs/RELEASE.md)。

## 项目结构

```text
iSparta-next/
├── src/
│   ├── background.js          # Electron 主进程（窗口、IPC、菜单、文件协议）
│   ├── preload.js             # contextIsolation 下的安全桥接
│   ├── main.js / App.vue      # 渲染进程入口
│   ├── ui-next/               # 新版界面（设计系统组件、主题、Home）
│   ├── components/            # 业务组件（列表、设置、对比、延时等）
│   ├── util/processor/        # 各格式转换器与大小阈值策略
│   ├── store/                 # Vuex
│   ├── locales/               # i18n 文案
│   └── router.js
├── public/                    # Web 静态资源；bin/ 是开发态与 CEP payload 的转换工具来源
├── static/bin/                # Electron 运行时回退查找的各平台转换工具
├── targets/cep/               # CEP 壳、JSX 宿主脚本与受控 UI 构建产物
├── scripts/                   # 构建、预览、发版与校验入口
├── docs/                      # 现状说明、手册、验收步骤与历史规格
├── electron-builder.yml
└── vue.config.js
```

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 开发运行（Electron 调试窗口 + 开发服务器） |
| `npm run build` | 构建 mac + win + linux |
| `npm run build:windows` | 仅构建 Windows |
| `npm run lint` | ESLint / Vue 检查 |
| `npm test` | 全量 L1 守卫（纯 Node，约 20s；`npm test -- landing` 只跑相关，`--list` 看清单） |
| `node scripts/dev/preview.js <guide\|landing\|web\|desktop\|cep>` | 起预览服务并自动打开浏览器 |
| `node scripts/dev/build.js win` | 本机打 Windows 安装包（自动豁免删除守卫；构建后给出 exe 路径 / 体积 / sha256） |
| `node scripts/dev/build.js cep` | 只重建 AE / CEP 面板产物 `targets/cep/ui` |
| `npm run doctor:version` | 版本一致性守卫：package.json / lock / release notes / CEP payload / mac 清单 |
| `node scripts/dev/check.js lint\|test\|pack\|version\|ports\|cep\|all` | 体检：lint / 全量守卫 / 出包自检 / 版本一致性 / 端口占用与归属识别 / CEP 兼容 |

**浏览器 mockup（仅开发预览）**：桌面 Web（:8081）启动即由 `src/util/mock-bridge.js` 注入假桥与 5 条种子任务；CEP Web（:8082）需显式开关，用 `node scripts/dev/preview.js cep --mock`（等价访问 `http://127.0.0.1:8082/?mock=1`），由 `src/cep/mockup.js` 提供示例合成树 + 假任务，用于脱离 AE 调 UI。两者都只在 `NODE_ENV=development` 生效，真实桌面 / CEP 面板与生产构建不受影响；控制台 `__ispartaMockReset()` 可重置假数据。详见 [`AGENTS.md`](AGENTS.md)。

`scripts/dev/` 下另有双击友好包装：`run-all-dev` / `run-dev-cep` / `run-landing` / `run-preview` / `run-build-win` / `run-build-cep` / `run-test` / `run-check`。开发约定与完整脚本索引见 [`AGENTS.md`](AGENTS.md)。

## 文档导航

**全仓唯一索引**，按用途分四类（状态列可直接判断哪份还能信）：

| 文档 | 状态 | 用途 |
| --- | --- | --- |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | 现状 | 版本记录 + 应用内更新机制（架构 / 限制 / 本地验证） |
| [`docs/AUTO-UPDATE-CACHE.md`](docs/AUTO-UPDATE-CACHE.md) | 现状 | 自动更新安装包的缓存位置与清理（Windows / macOS pkg / CEP 分通道） |
| [`docs/BRIDGE.md`](docs/BRIDGE.md) | 现状 | 转换核桥接口冻结（ispartaAPI / node-env / processor） |
| [`docs/CEP-UPGRADE-SCOPE.md`](docs/CEP-UPGRADE-SCOPE.md) | 现状 | CEP 升级范围与双端边界（共有 vs 注入） |
| [`docs/RELEASE.md`](docs/RELEASE.md) | 手册 | 发版步骤（本地 CLI 触发云端打包） |
| [`docs/SIGNPATH.md`](docs/SIGNPATH.md) | 手册 | Windows 免费代码签名申请 |
| [`docs/SEO_SUBMIT.md`](docs/SEO_SUBMIT.md) | 手册 | 落地页搜索收录提交 |
| [`docs/ACCEPTANCE-RUNBOOK.md`](docs/ACCEPTANCE-RUNBOOK.md) | 手册 | 双端真机验收步骤 |
| [`docs/CEP-DEV-SWITCH.md`](docs/CEP-DEV-SWITCH.md) | 手册 | CEP 开发版/真实版切换（Windows，含加载判定规则） |
| [`docs/PLAN-DUAL-TARGET.md`](docs/PLAN-DUAL-TARGET.md) | 现状 | 双端共享实现、宿主边界与当前状态 |
| [`docs/maintenance/optimization-log.md`](docs/maintenance/optimization-log.md) | 记录 | 文档/目录梳理记录与验收边界 |
| [`docs/maintenance/cep-panel-cpu-lag.md`](docs/maintenance/cep-panel-cpu-lag.md) | 方案 | CEP 面板持续占满一个 CPU 核的定位与修复待办（源码未改） |
| [`targets/cep/README.md`](targets/cep/README.md) | 手册 | CEP 开发、构建与安全挂载 |
| [`targets/cep/bin/README.md`](targets/cep/bin/README.md) | 手册 | CEP 编码器工具的准备与运行要求 |
| [`AGENTS.md`](AGENTS.md) | 约定 | 开发 / commit / release 约定（人与 Agent 共用） |
| [`docs/compose/ROADMAP-isparta-next.md`](docs/compose/ROADMAP-isparta-next.md) | 归档 | Electron 现代化历史摘要（不含当前待办） |
| [`docs/PLAN-GUIDE-PAGES.md`](docs/PLAN-GUIDE-PAGES.md) | 归档 | 首启引导历史索引与复用经验，不含当前计划 |
| [`docs/compose/spec/onboarding-alpha-welcome-port.md`](docs/compose/spec/onboarding-alpha-welcome-port.md) | 方案 | 异形 alpha 欢迎页从预览台移植到产品的分阶段方案（待拍板） |
| [`docs/CEP-ALIGNMENT.md`](docs/CEP-ALIGNMENT.md) | 归档 | CEP 桌面共用方案历史索引，不作当前实现说明 |
| [`docs/EXEC-WAVE2.md`](docs/EXEC-WAVE2.md) | 归档 | 双端 adapter 历史接口摘要，不作当前待办 |
| [`docs/compose/spec/`](docs/compose/spec/) | 归档 | Electron、前端、交互与输出阈值的历史规格 |

## 技术栈

- **桌面**：[Electron](https://www.electronjs.org/) 28
- **前端**：Vue 2 · Vue Router · Vuex · vue-i18n · Sass
- **工程**：Vue CLI 4 · vue-cli-plugin-electron-builder · electron-builder
- **转换引擎**：APNG Tools（`apngasm` / `apngdis` / `apngopt` / `apngquant` 等）、libwebp（`cwebp` / `dwebp` / `webpmux`）、`gif2apng` / `apng2gif`

## 架构总览

从渲染界面到原生 CLI，再到 AE 扩展双端——连线对应真实的 IPC / 桥 / 执行边界：

<img src="docs/diagrams/architecture-zh.svg" alt="iSparta-next 架构图：Vue 界面经 preload IPC 白名单与 Electron 主进程通信，主进程驱动共享转换核并调用原生 CLI；同一套 Vue 界面与转换核经宿主/源适配器运行在 After Effects CEP 扩展中" width="880">

## 安全架构（iSparta-next 演进）

本仓库在经典 iSparta 基础上完成了 Electron 现代化：

- 禁用 `remote`，对话框 / 右键菜单等能力走主进程 IPC
- `contextIsolation: true` · `nodeIntegration: false` · `sandbox: true`
- preload 白名单暴露 API；文件读写与 `execFile` 倾向主进程完成
- 渲染层通过 `isparta-file` 协议安全读取本地帧缩略图

当前实现状态与产品历史见 [`docs/CHANGELOG.md`](docs/CHANGELOG.md) 和上方文档导航。

## 语言

界面语言可在设置中切换，默认跟随系统：

- 跟随系统
- 简体中文
- 繁體中文
- English

## 贡献

欢迎提交 Issue 与 Pull Request。

1. Fork 本仓库并创建功能分支
2. 使用 `node scripts/dev/mode.js web install` 安装依赖，再以 `node scripts/dev/mode.js web preview` 预览
3. 保持 `npm run lint` 通过
4. 描述清楚变更动机与验证方式

## 维护与致谢

### iSparta-next 当前维护

- [yancongya](https://github.com/yancongya) — 本仓库（前后端重构、新功能与发版筹备）

### 原版作者

- [jeakey](https://github.com/jeakey)
- [ccJUN](https://github.com/ccJUN)
- [yikfun](https://github.com/yikfun)

### 历史贡献者 / 上游 fork

- [DreamPiggy](https://github.com/dreampiggy)
- [Xheldon](https://github.com/Xheldon)
- [bigxixi](https://github.com/bigxixi)

感谢所有为 iSparta 及其社区 fork 提交过修复与改进的贡献者。

### 开源组件致谢

- [apngasm](http://apngasm.sourceforge.net/)
- [APNG Optimizer](https://sourceforge.net/projects/apng/files/APNG_Optimizer/)
- [apng2webp](https://github.com/Benny-/apng2webp)
- [pngout](http://advsys.net/ken/utils.htm)
- [pngquant](https://pngquant.org/)
- [gifsicle](https://www.lcdf.org/gifsicle/)（GPL-2.0，GIF 色深量化）
- [libwebp](https://developers.google.com/speed/webp/)

随应用分发的 pngquant 系工具（GPL 系基线）与 gifsicle（GPL-2.0）均以独立二进制随包提供，来源与获取方式见 [`targets/cep/bin/README.md`](targets/cep/bin/README.md) 及各平台包内说明；工具链完整性诊断会校验其副本哈希。


**许可证：MIT** —— 完整条款见仓库根目录 [`LICENSE`](LICENSE)。

Copyright (c) 2026 [yancongya](https://github.com/yancongya)
