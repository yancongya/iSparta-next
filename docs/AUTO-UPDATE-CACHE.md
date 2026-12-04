# 自动更新下载与缓存

> 状态：现状说明 · 2026-12-04 按 v3.10.6 源码 + Windows 实机目录核对。
> 本文回答一个问题：应用自动更新时下载的安装包放在哪里、谁删、会不会越积越多。
> 所有路径都读过实现（含 `electron-updater` 4.6.5 与 `electron-builder` 的 NSIS 模板），不是推测。

## 先给结论

| 通道 | 下载落地位置 | 会不会累积 |
|---|---|---|
| 桌面・Windows（NSIS 安装版） | `%LOCALAPPDATA%\isparta-next-updater\` | **不会**。恒定 2 个整包：`installer.exe` + `pending\` 里刚装的那一版 |
| 桌面・macOS（pkg 通道） | `$TMPDIR/iSparta/update/` | **不会**。装完即删，换版本时删掉同目录旧 pkg |
| AE 面板（CEP 通道） | Windows `%TEMP%\iSparta\update\`<br>macOS `$TMPDIR/iSparta/update/` | **会**。包名带版本号，只删当前这一份，跨版本升级会留下旧包 |
| 桌面・Linux（AppImage） | `~/.cache/isparta-next-updater/pending/` | 下载后即被 `mv` 去替换 AppImage，`pending\` 不留包 |

日常不需要做任何清理。唯一值得留意的是 **AE 面板内更新**：连续跨几个版本升级后，`%TEMP%\iSparta\update` 里可能堆着几个旧安装包（每个约 100 MB），见 §3 的清理命令。

## 1. Windows 安装版（NSIS）

自动更新由 `electron-updater` 负责（`src/util/autoUpdate.js`），缓存根目录来自构建时写入 `resources/app-update.yml` 的 `updaterCacheDirName`：

```yaml
# dist/win-unpacked/resources/app-update.yml（构建产物实读）
updaterCacheDirName: isparta-next-updater
```

实际目录：

| 路径 | 内容 | 大小量级 |
|---|---|---|
| `%LOCALAPPDATA%\isparta-next-updater\pending\isparta-next-<版本>-win-<arch>.exe` | 刚下载、待安装的安装包 | 整包（约 100 MB） |
| `%LOCALAPPDATA%\isparta-next-updater\pending\update-info.json` | 上面那个包的版本文件名 + sha512 | 176 B |
| `%LOCALAPPDATA%\isparta-next-updater\installer.exe` | **当前已安装版本**的安装器副本，供下次差分下载当基准 | 整包（约 78 MB） |

下载过程中还会短暂出现 `temp-<同名文件>`，重命名成功即消失。

**清理时机（都在 `electron-updater` 内部，无需用户干预）**

- 新版本下载开始时，先 `emptyDir(pending)`：旧包与 `update-info.json` 一起清空，所以 `pending\` 里**永远只有最新一份**。
- 缓存清单损坏、或 `sha512` 与远端 `latest.yml` 不匹配时，同样清空 `pending\` 重下。
- `installer.exe` 由**新版本安装器在安装时把自己复制过去**（`app-builder-lib` 的 NSIS 模板 `copyFile "$EXEPATH" "$LOCALAPPDATA\isparta-next-updater\installer.exe"`），每次升级被覆盖，不累积。
- 安装成功后**不会**立刻删除 `pending\` 里那个包：留着是为了「同一版本重启后无需重下」。它会在下一次下载时被替换掉。

**Windows 实机核对**（v3.10.3 → 后续版本的开发机，2026-12-04）：

```
C:\Users\<用户>\AppData\Local\isparta-next-updater\
  installer.exe                                    77,569,800 B
  pending\isparta-next-3.10.3-win-x64.exe         105,803,158 B
  pending\update-info.json                                176 B
```

稳定占用 ≈ 两个整包，与更新次数无关。

## 2. macOS 桌面（pkg 通道）

macOS 不走 `electron-updater`，由 `src/util/macPkgUpdate.js` 直接下官方 pkg：

| 项 | 值 |
|---|---|
| 目录 | `$TMPDIR/iSparta/update/`（即 `os.tmpdir()`，形如 `/var/folders/xx/…/T/iSparta/update/`） |
| 文件 | `isparta-next-<版本>-mac-<arch>.pkg`；下载中为 `.part` |

**清理行为**

- 安装并校验 `CFBundleShortVersionString` 与目标版本一致后，`unlinkSync` 删除该 pkg。
- 每次下载成功后，顺手删掉同目录里其它版本的 pkg（只匹配本产品命名 `isparta-next-*-mac-{x64,arm64}.pkg`）。
- 下载失败 / 中断删 `.part`；安装失败则保留 pkg 供重试。
- 目录在系统临时区，重启或系统定期清理也会回收。

## 3. AE 面板（CEP 通道）

面板内的「下载并安装」复用同一个官方安装包（`src/util/cepUpdater.js` + `targets/cep/lib/cep-bridge.js`）：

| 平台 | 目录 |
|---|---|
| Windows | `%TEMP%\iSparta\update\`（即 `%LOCALAPPDATA%\Temp\iSparta\update`） |
| macOS | `$TMPDIR/iSparta/update/`（与桌面 pkg 同目录） |

文件名为版本化的官方包：`isparta-next-<版本>-<os>-<arch>.exe` / `.pkg`，下载中为 `.part`。

**清理行为**

- 安装成功后删除当前这个安装包：Windows 以安装器写下的收据 `%ProgramData%\iSparta\update\install-result-<时间戳>.json` 判定 `status: success`；macOS 以 `installer` 退出码 0 判定。
- 取消 / 失败时**保留**安装包，便于直接重试；同名重新下载会先删旧文件再写。
- **这里会累积**：包名带版本号，而 CEP 通道只删「本次这一份」，不清扫同目录其它版本。连续跨版本升级若干次后，会留下若干个旧版整包（每个约 100 MB）。
- 安装收据 `install-result-*.json` 是百字节级小文件，安装器写完不删。

**手动清理（推荐在关闭 After Effects 后执行）**

```powershell
# Windows
Remove-Item -Recurse -Force "$env:TEMP\iSparta\update"
```

```bash
# macOS：会同时清掉桌面 pkg 通道的临时文件与 CEP 安装包
rm -rf "$TMPDIR/iSparta/update"
```

删掉不影响当前已安装版本，只是下次更新需要重新下载整包。

## 4. Linux（AppImage）

`AppImageUpdater` 的下载目录同样是 `~/.cache/isparta-next-updater/pending/`（或 `$XDG_CACHE_HOME` 下的同名目录），但下载完成后会把新包 `mv` 到当前 AppImage 所在目录并替换，所以 `pending\` 不长期留包。

> 官方 CI 目前只发布 Windows / macOS 产物，Linux 为自行构建；本节依据 `electron-updater` 4.6.5 实现说明，未在 Linux 实机验证。

## 5. 手动清理全部缓存

只在你想立刻回收空间时执行，**先退出应用与 After Effects**。

```powershell
# Windows：桌面更新缓存 + CEP 下载的安装包
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\isparta-next-updater"
Remove-Item -Recurse -Force "$env:TEMP\iSparta\update"
```

```bash
# macOS：桌面 pkg + CEP 安装包（同一目录）
rm -rf "$TMPDIR/iSparta/update"
```

```bash
# Linux
rm -rf "${XDG_CACHE_HOME:-$HOME/.cache}/isparta-next-updater"
```

删完后已安装版本不受影响；下一次更新会重新下载。

## 6. 代码依据

| 位置 | 说明 |
|---|---|
| `src/util/autoUpdate.js` | 桌面自动更新：`autoDownload = false`、`autoInstallOnAppQuit = false`，下载完成后 `quitAndInstall(true, true)`（静默 + 装完自启） |
| `src/util/macPkgUpdate.js:58` | macOS pkg 下载目录 `os.tmpdir()/iSparta/update`；`:81-85` 删同目录旧 pkg；`:193` 安装成功后删当前 pkg |
| `src/util/cepUpdater.js:178` | `installerDir()` = `os.tmpdir()/iSparta/update`（CEP 安装包落点） |
| `targets/cep/lib/cep-bridge.js` | `updater:download` 下到 `.part` 再改名、校验 sha512；`updater:runInstaller` 在安装成功后 `unlinkSync(file)` |
| `node_modules/electron-updater/out/AppUpdater.js:452` | 缓存目录 = `baseCachePath` + `updaterCacheDirName` |
| `node_modules/electron-updater/out/DownloadedUpdateHelper.js:30,73` | `pending` 子目录；`clear()` → `emptyDir(pending)` |
| `node_modules/app-builder-lib/templates/nsis/include/installer.nsh:93` | 安装器把自身复制为 `installer.exe` 供差分使用 |
| `dist/win-unpacked/resources/app-update.yml` | 实读 `updaterCacheDirName: isparta-next-updater` |
