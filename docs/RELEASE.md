# 发版操作清单（给维护者 / Agent）

**架构约定：本地只触发，打包发版全部由 GitHub CI/CD 完成。**

更新/自动更新架构说明见 [CHANGELOG.md](./CHANGELOG.md#更新机制)。

```text
本地 CLI（gh / scripts/release.ps1）
        │  只发指令，不构建安装包
        ▼
GitHub Actions  Release 工作流
        │  bump 版本 → commit + tag
        │  → 读取独立撰写的版本 Release Notes（不复用 commit 文案）
        │  → Win NSIS / Linux AppImage / macOS pkg（兼容 zip） → 挂 Release
        │  → 上传 latest*.yml（electron-updater）
        ▼
https://github.com/yancongya/iSparta-next/releases
```

目标仓库：`yancongya/iSparta-next` · 本地工作副本：仓库根目录（路径因人而异）

> 发版提交为 `chore(release): vX.Y.Z [skip ci]`，**不会**自动触发 Pages。  
> 落地页版本/更新日志为**运行时读 GitHub API**，发版后一般无需再部署落地页。

## 0. 前置

- 已登录 `gh`：`gh auth status` 显示 `yancongya`
- 在 `master`，工作区干净（无未提交改动）
- 要发的代码已合入并推送
- 建议 commit 使用 Conventional 前缀（`feat:` / `fix:` / `docs:`），便于自动汇总
- 本地先 `npm test`（全量 L1 守卫）。`build.yml` / `release.yml` 的 cep-payload 作业也会跑它，守卫红了根本不会出包

```powershell
cd <your-local-repo>
git status
git checkout master
git pull origin master
```

## 1. 日常推送（不发版）

```powershell
git add <files>
git commit -m "feat|fix|chore: 简述"
git push origin master
```

只触发日常 CI 构建校验（Artifact），不升版本、不发 Release。PR / push 还会跑 `checks.yml`（lint + `npm test` + CEP 兼容守卫）。

## 1.1 本地构建 / 打包（不发版、不发布）

想在本机拿到产物验收，**不要手工敲 `vue-cli-service`**，走 `scripts/dev/build.js` 与 npm 脚本，它们带删除守卫豁免、产物定位与 sha256 报告：

| 目的 | 命令 | 产物 / 位置 |
|---|---|---|
| 只重建 CEP UI | `node scripts/dev/build.js cep` | `targets/cep/ui/`（该目录是 tracked，产物由 CI 重建；本地改完要 `git restore --source=HEAD -- targets/cep/ui/`，不要手工提交） |
| CEP 扩展安装包 | `npm run prepare:cep` → `npm run pack:cep:win` / `pack:cep:mac` | `build/cep-payload/`（含 `install/` 辅助）→ `dist/*-cep-*-x64.zip` |
| Windows 安装包 | `node scripts/dev/build.js win`（`--backup` 备份受控文件、`--dry` 只打印） | `dist/*.exe`；脚本末尾打印绝对路径 / 体积 / 时间 / sha256 |
| macOS 安装包 | 先在 mac 上产出 `.app`，再 `node scripts/dev/build.js mac-pkg` | `release/*.pkg` |
| 出包前自检 | `npm run doctor:pack` · `npm run doctor:version` | 图标 / 向导图 / 编码器 / CEP payload / 版本一致性 |
| 体积体检 | `npm run audit:size` | 各 chunk 体积报表 |

- **本地产物不算发版**：不要手工上传到 Release；正式产物一律由 `release.yml` 从源码重建。
- **构建完动手清理**：先 `npm run clean:build` 预览，再 `npm run clean:build:apply`；禁止整目录删 `build/`（里面有安装器源码）。
- **`doctor:version` 可能报 CEP payload 版本旧**：`build/cep-payload/…/version.json` 是 gitignore 的本地旧产物，重跑 `npm run prepare:cep` 即消，不影响源码。
- **带安全删除守卫的环境（WorkBuddy / CodeBuddy 沙箱）**：`prepare:cep`、`build:*` 会调用 `rmSync` 清理旧产物而被守卫拦下，需前缀 `CODEBUDDY_SAFE_DELETE_ENABLED=0`。`scripts/dev/build.js` 已自动注入该变量，裸跑 npm 脚本时才会碰到。

## 2. 正式发版（本地 CLI 触发云端打包）

> **推荐流程：先 dry-run，全绿后再正式发。** dry-run 用与正式发版相同的流程算版本并构建全部平台产物，但不写回版本号、不提交、不打 tag、不创建 Release，可提前暴露文案结构或产物收集问题。赶时间可跳过——正式发版本身的 `version` job 同样校验文案，构建流程与 dry-run 一致；跳过时务必用 `gh run watch` 盯完整结果。dry-run 若报假失败（见 [§4 失败时](#4-失败时)），不要误判为构建坏了。

> ⚠️ **dry-run / 正式发都 checkout `github.sha`（即目标分支的远端最新提交），不是你本地工作区。** 任何修复（配置、文案、脚本）必须先 `commit + push` 到目标分支，CI 才读得到。发版入口会核对本地 HEAD 与 origin/master 一致，并在构建后检查独立设置入口及桥文件，正式载荷排除开发热更新引导页。只在本地改了没 push 就触发，CI 跑的还是旧代码——日志里的产物名 / 报错会「看起来没生效」，白跑一次（v3.10.5 曾因此把已修的 `spawn EBUSY` 又跑挂一遍）。

### 验证发版自身的改动：临时分支流程

若这次要验证的正是**发版流程 / 配置 / 文案本身的修复**（不想直接推 `master`），走临时分支，避免污染主干：

```text
从 master 建分支（如 ci/dryrun-xxx）→ 只提交相关修复 → push 到 origin
    ↓
gh workflow run release.yml --ref ci/dryrun-xxx -f bump=patch -f dry_run=true
    ↓
gh run watch <run-id> —— 全绿再继续（含 scope 门禁，见下）
    ↓
确认 master 可快进：git fetch origin master && git log master..ci/dryrun-xxx
    ↓
git checkout master && git merge --ff-only origin/ci/dryrun-xxx && git push origin master
    ↓
在 master 上正式发版（下方命令）
```

注意：**临时分支多出的 commit 会被 scope 门禁计入「用户可见提交」**（除非是 `chore(release)` / `fix(preview|guard|mock)` 等内部口径）。若分支上加了 `fix(ci)` 这类提交，必须同步补进目标版本的 `vX.Y.Z.md` 并更新 `RELEASE_SCOPE`，否则门禁在 bump 前就拦下——这不是 bug，是门禁在提醒「这条修复该不该写进更新日志」。用 `chore(release):` 前缀提交纯文书改动可避开计数自增。

### 推荐：一键脚本

```powershell
.\scripts\release.ps1                 # patch，例如 3.3.8 -> 3.3.9
.\scripts\release.ps1 -Bump minor     # minor，例如 3.3.x -> 3.4.0
.\scripts\release.ps1 -Bump major
.\scripts\release.ps1 -DryRun         # 只试跑，不发版
.\scripts\release.ps1 -Bump patch -Prerelease
```

### 等价 gh 命令

```powershell
gh workflow run release.yml -R yancongya/iSparta-next `
  -f bump=patch -f prerelease=false -f dry_run=false

gh run list -R yancongya/iSparta-next --workflow=release.yml --limit 1
gh run watch --repo yancongya/iSparta-next <run-id>
```

### 网页等价

Actions → **Release** → Run workflow → 选 bump / prerelease / dry_run。

### 成功后产物命名（以 CI 实际为准）

| 平台 | 主资产 | updater 元数据 |
| --- | --- | --- |
| Windows x64 | `isparta-next-<ver>-win-x64.exe`（NSIS） | `latest.yml` |
| Linux x64 | `isparta-next-<ver>-linux-x64.AppImage` | `latest-linux.yml` |
| macOS arm64 | `isparta-next-<ver>-mac-arm64.pkg`（一体安装）；另有 zip | `latest-mac-pkg.yml`（pkg 校验）；`latest-mac.yml`（zip） |
| macOS x64 | `isparta-next-<ver>-mac-x64.pkg`（一体安装）；另有 zip | 同上 |
| AE CEP Windows | `isparta-next-<ver>-cep-win.zip` | 无（手动解压安装） |
| AE CEP macOS | `isparta-next-<ver>-cep-mac.zip` | 无（手动解压安装） |

CI 会额外写入**稳定别名**（无版本号），供落地页 `releases/latest/download/...`：

- `isparta-next-win-x64.exe`
- `isparta-next-linux-x64.AppImage`
- `isparta-next-cep-win.zip` / `isparta-next-cep-mac.zip`
- 以及 mac pkg / zip 别名等

> `latest*.yml` 的 `path` 必须与 **版本化** 资产名一致，供 electron-updater 定位安装包；**不要**改名或删除这些 yml。  
> macOS pkg 由同一份已构建 CEP payload 与桌面应用组装；当前 CI 无 Developer ID 签名/公证。`latest-mac-pkg.yml` 独立记录 pkg 的 URL、SHA-512 和大小，不覆盖 electron-builder 的 zip 更新清单。

### Release 文案规范

Commit 与 Release 各自服务不同读者：commit 主题按 Conventional Commits 写实现改动；Release 正文单独写用户看到的变化，不能把 commit 列表直接贴进更新说明。

每个版本的编辑源保存在 `.github/release-notes/vX.Y.Z.md`，可从 [`TEMPLATE.md`](../.github/release-notes/TEMPLATE.md) 复制。正文必须包含：

1. 首屏 `## 更新到 {{TAG}}` 和 **3–6 条用户收益摘要**，避免内部模块名、commit 前缀和开发过程描述。
2. `<details><summary>详细说明</summary>` 折叠区，按「新增 / 修复 / 体验优化」解释具体行为；不适用的类别可删。
3. `<!-- RELEASE_INSTALLERS -->` 和 `<!-- RELEASE_CHANGELOG -->` 两个占位符。CI 会在折叠区自动补安装资产表与比较链接。
4. `<!-- RELEASE_SCOPE: N -->`：本版**用户可见提交数**，写在折叠区内（见下方「防遗漏门禁」）。这是发布前必须通过机检的硬声明。

工作流会在改写版本号、提交 bump、创建 tag 之前校验对应 Release 文案文件、固定结构、摘要数量和_scope 覆盖数_。缺少文案时会提前失败，不再退回由 commit 标题自动生成。新版本发布后，编辑源与 GitHub Release 正文保持一致；更正文案时应同时更新两处。

### 防遗漏门禁：先列全清单，再写文案（强制）

**背景（v3.10.3 真实事故）**：该版文案最初只写了最近几天（更新日志入口 / CEP 铺满 / 欢迎页 logo），漏掉整周 47 个提交里的防覆盖三选、toast 统一、任务条 / 对比弹窗重做、调试日志接口、路径越界崩溃等一大批用户可见改动。Commit 与 Release 文案刻意分离，CI 此前只校验结构和摘要条数，**发现不了「文案漏写了某个功能」**。根因是「只看最近几条 commit 写文案」，没有逐条回溯本版全部提交。

写每个版本的文案前，**先跑清单脚本，别凭记忆**：

```powershell
node scripts/release-notes-scope.js vX.Y.Z        # 列出「上一版 tag..本版」全部用户可见提交（按 feat/fix/... 分组）
```

逐条对照清单，确认每一项都已体现在文案的摘要或详细说明里；遗漏的补上，然后**把清单列出的提交总数写进折叠区的声明**：

```text
<!-- RELEASE_SCOPE: 31 -->
```

口径：只数**用户可见**提交；`feat/fix/refactor(preview|guard|mockup|mock)` 这类本地预览台 / 守卫 / mock 内部提交、以及 `chore(release)` bump 与 merge 不计入（脚本会自动排除并在清单里单列）。声明是 HTML 注释：GitHub 网页渲染隐藏、App 更新弹窗由 `formatReleaseNotes` 清掉标签，不污染用户可见正文，但 CI 与守卫能读原始文本。

CI 在 `release.yml` 的 **Check release notes scope coverage** 步骤（bump / commit / tag **之前**）跑：

```powershell
node scripts/release-notes-scope.js vX.Y.Z --prev vX.Y.Z-prev --check
```

它用与清单同一口径独立复算 `prev..本版` 的提交数，与文案声明不符即 `exit 1` 中止发版，并打印完整清单提示漏了哪些。首版无上一版 tag 时打印 SKIP 跳过。本地自查同样用 `--check`。校验逻辑由 `node scripts/release-notes-scope.l1.js` 守卫。

> **本地自查前先 fetch 上一版 tag**：`git fetch origin tag vX.Y.Z-prev`。克隆较浅 / 未拉全 tag 时，本地缺 prev tag 会让脚本报 `bad-range`（CI 里 `fetch-depth: 0` 不受影响），属于环境问题不是文案问题。脚本现已在该错误后直接打印这条修复提示。

### 版本一致性守卫

改写版本号后，CI 的 **Verify version consistency** 步骤会跑 `scripts/check-version-consistency.js --expect <目标版本>`，确认以下四处指向同一个版本号，任一漂移即中止发版：

| 检查项 | 真相源 / 来源 |
| --- | --- |
| `package.json` ↔ `--expect` | 本次 CI 算出的目标版本（bump 输出） |
| `package-lock.json` 顶层与 `packages[""]` | 必须与 `package.json` 一致 |
| `.github/release-notes/v<版本>.md` | 对应版本文案文件必须已提交 |
| CEP payload `version.json` / macOS `latest-mac-pkg.yml` | 产物存在时校验，缺失仅告警（version job 阶段尚未生成，由各构建 job 用同一版本生成兜底） |

本地自检（发版前可提前发现漂移，无需等 CI）：

```powershell
node scripts/check-version-consistency.js          # 以当前 package.json 为准
node scripts/dev/check.js version                  # 体检入口同款
node scripts/dev/check.js all                      # lint + pack + version + ports
```

> 本地若 CEP payload 报旧版本（如 `3.6.10-dev`），是 `build/cep-payload/` 里的陈旧构建缓存（已 gitignore），跑 `npm run prepare:cep` 重新生成即可；CI 发版时会用当前版本重建，不受本地缓存影响。macOS 清单未生成属正常（本地未打包）。

每个新版本的文案文件必须先提交并 push 到 `master`（可与功能 commit 分开），然后触发 release workflow。`landing/` 页面部署仍由 `pages.yml` 独立处理，不进入桌面 / CEP Release 说明。

## 3. 版本号怎么选

| 场景 | bump |
| --- | --- |
| 修 bug / 小改 | `patch` |
| 新功能、向后兼容 | `minor` |
| 破坏性变更 | `major` |

当前版本：`package.json` 的 `version`（发版后由 CI 自动提交回 master）。

## 4. 失败时

> **先看这条**：`.\scripts\release.ps1` 报「参数列表中缺少参量」或输出乱码（如 `瑙﹀彂`）→ 脚本被 Windows PowerShell 5.1 按 ANSI(GBK) 读取导致解析失败，一个字都没执行（所以**不会**产生重复发版）。**`release.ps1` 必须保持 UTF-8 with BOM** —— 含中文的 `.ps1` 在 PS 5.1 下读不出正确编码，改文件时别把 BOM 抹掉；也可用 PowerShell 7 运行绕过。

1. `gh run view <id> --repo yancongya/iSparta-next --log-failed`
2. **Bump version** 失败 → 分支保护禁止 bot 直推，或版本/tag 冲突。**tag 被服务端拒绝**是一类独立故障：日志里 `f5afd33..d5bde4c HEAD -> master` 推送成功，紧跟一行 `! [remote rejected] vX.Y.Z -> vX.Y.Z (failed)`（没有规则说明，仓库 `rulesets` 为空、`branches/master/protection` 404、`git ls-remote` 也确认 tag 不存在）——属 GitHub 侧非预期拒绝，不是配置或文案问题。处置：`git pull --ff-only` 同步版本提交 → 本地 `git tag -a vX.Y.Z -m "Release vX.Y.Z" <版本提交>` 并以维护者身份 `git push origin refs/tags/vX.Y.Z`（v3.11.0 实测可推成功）→ 按本节末尾「版本提交已推上去、tag 未成功」的 `resume_version` 流程重跑，跳过重复 bump/commit/tag
3. **Collect & rename assets** 失败 → 检查 `latest*.yml` / 安装包是否生成；收集脚本须用通配符，勿写死不存在的文件名
4. **Build (win)** 失败报 `Error: spawn EBUSY` → 栈在 `NsisTarget.computeScriptAndSignUninstaller → execWine(installerPath)`：NSIS 编译完要执行刚生成的 exe 提取/签名卸载器，若该文件被并发占用即报此错。根因是 `nsis` 与 `portable` 两个 target 用了**同一个 `artifactName`**、并发写同一个 exe（v3.10.4 曾靠竞态运气成功，v3.10.5 才修）。核对 `electron-builder.yml`：必须有顶层 `portable.artifactName`（含 `-portable-`）与 NSIS 产物名分开；同时 `.github/workflows/release.yml` 的 `Collect & rename assets` 需保留 `*portable*` 文件名，不可一律改成 `win-x64.*`。这是一类**偶发竞态**，失败重跑也可能蒙混过关，别当成网络抖动忽略。
5. **Build** 其他失败 → 本地 `npm run build:windows`；本机网络无法下载 NSIS 工具时可用本地缓存/ELECTRON_BUILDER_NSIS_DIR（CI 通常无此问题）
6. **Publish** 失败 → tag 是否已推、Artifact 是否非空
7. **dry-run 的 `Write macOS pkg update manifest` 报 `Missing macOS installer: ...isparta-next-<旧版本>-mac-x64.pkg`** → **假失败，不是构建坏了**：dry-run 不写回版本号，`package.json` 仍是旧版本（如 3.7.1），但产物已按 CI 算出的目标版本（如 3.7.2）命名；旧脚本按 `package.json` 读旧版本去找文件，两者对不上即报缺失。已修复为从 CI 传入的 `RELEASE_VERSION` 读目标版本（未传时回退读 `package.json`，兼容日常构建）。**识别特征**：报错里的版本号 = 发版前的旧版本号，且失败 step 是写 pkg 清单（其余构建 job 均 success）。遇到可直接进入正式发版，正式发版会写回版本、两边一致，不会触发此错。
8. **网络抖动类失败**（不涉及代码，重跑即可）：
   - `Install dependencies` 报 `npm error code ECONNRESET` / `network aborted` → `npm ci` 下载中断，`gh run rerun <id> --repo yancongya/iSparta-next --failed` 重跑失败作业；正式发版重跑**不会**重复 bump/commit/tag（`resume_version` 与既有 tag 会拦住）。
   - `gh run watch` 中途报 `HTTP 502: failed to get jobs` / `failed to get jobs` → 只是 API 抖动，**不代表发版失败**；重新 `gh run watch`，或用 `gh run view <id> --json status,conclusion` 与 `gh release view vX.Y.Z` 判断真实结果。
   - `Build (mac)` 长时间无日志后被 `cancelled` 且 `runner=none` → macOS runner 排队超时（注解会提示 arm64 容量受限），零步骤执行，`gh run rerun --failed` 即可。
9. 错误 tag 需删除后再发：

```powershell
git push origin :refs/tags/vX.Y.Z
git tag -d vX.Y.Z
```

如果工作流已把版本提交推到 `master`，但在打 tag 前失败，不要再次按 `patch` 发版（会跳过该版本）。先确认对应 tag 尚不存在，再由维护者创建该版本 tag；随后从 `master` 运行 Release 工作流并填写 `resume_version=<当前 package.json 版本>`，工作流会校验版本与 tag、跳过重复 bump/commit/tag，只构建并发布该版本。

## 5. 不要做的事

- 不要在未合并进 `master` 时发版
- 不要在本地构建后手动上传当正式发版
- 不要手打 `v*` tag 指望自动出包（只有 Release 工作流会创建公开 Release）
- 不要对同一版本号连点两次
- 不要删改 Release 上的 `latest*.yml`
- **改发布资产命名时，必须四处同步，漏一处就会让稳定下载链接失效**：① `electron-builder.yml` 的 `artifactName`（及 target 级如 `portable.artifactName`）；② `.github/workflows/release.yml` 的 `Collect & rename assets` 与 `Add stable-named aliases`；③ 两版 README 的下载表与稳定文件名清单；④ `docs/CHANGELOG.md` 与 `.github/release-notes/vX.Y.Z.md` 的下载说明。新增资产类型（如便携 exe/zip）还要确认 `Add stable-named aliases` 里有对应别名，旧别名若要保留需显式指向新文件（v3.10.5 曾漏改 `isparta-next-win-x64.zip`，发版前才补）。

## 6. 给 Agent 的最短路径

```text
检查 gh auth + master 干净 + pull
    ↓
若只改代码：commit + push origin master（结束）
    ↓
若要发版且用户已授权：
    gh workflow run release.yml -f bump=patch -f prerelease=false -f dry_run=true    # 先试跑校验
    gh run watch <run-id>                                                            # 全绿再继续；假失败见 §4
    gh workflow run release.yml -f bump=patch -f prerelease=false -f dry_run=false   # 正式发
    gh run watch <run-id>
    gh release view --repo yancongya/iSparta-next
    ↓
向用户报告：版本号、Release 链接、关键资产（exe / AppImage / latest.yml）
```

发版后：用户可用已安装的 **NSIS/AppImage** 做「应用内热更新」验收；macOS 通过同版 pkg 更新，需管理员授权；首次安装与 CEP 生效仍需真机验收。
