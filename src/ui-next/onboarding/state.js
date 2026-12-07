/**
 * 首启引导状态（桌面 / CEP 共用）
 *
 * 职责：
 *   1. 判定「是否该自动弹出引导」—— 仅首次安装 / 本模块 VERSION 升级后弹一次。
 *   2. 提供 open / close / finish 三个动作，供 RootGate 与 Home 的帮助入口调用。
 *
 * 形态分端（关键差异，勿再把两端当同一件事）：
 *   · 桌面：引导是**独立无边框小窗**（background.js 的 openOnboardingWindow），
 *     主窗在引导期间隐藏。所以 open()/finish() 走 IPC，组件不参与窗口生命周期，
 *     `state.open` 在桌面恒为 false。
 *   · CEP ：AE 没有自己的窗口可开，引导仍是**面板内浮层**（RootGate 的 overlay），
 *     一切由 state.open 驱动。
 * 统一入口是 open()/finish()，内部按 hostAdapter.kind 分流，调用方无需分支。
 *
 * 持久化：桌面使用 onboardingState-app，CEP 使用 onboardingState-cep。
 * 尚未写入分端记录时，读取历史 onboardingState 标记。
 *
 * 两个版本维度，别混：
 *   · `version`（本文件的 VERSION）—— **引导内容改版**，自增即让所有人重看一遍；
 *   · `appVersion` —— **应用版本**，以已完成记录识别升级并显示更新说明。
 *
 * ⚠ 为什么 appVersion 要写进记录、读的时候比，而不是只在 quitAndInstall 里重置：
 *   「升级后复播」原先只挂在 electron-updater 的 quitAndInstall 上。但 Windows 上
 *   升级不一定走那条路（直接跑官方安装向导时 %TEMP%/isparta-install.log 里
 *   silent=0 updated=0），于是标记留在 done:true，装完新版反而直接跳过引导。
 *   改成「记录里带上写标记时的 appVersion、读的时候和当前版本比」后，**任何**安装
 *   路径（自动更新 / 向导 / 静默 / 覆盖安装）都能正确复播，不依赖谁去重置。
 *   顺带：历史记录没有 appVersion 字段 → 视为「本版本没看过」，升级后复播一次。
 *
 * ⚠ 读取失败（桥未就绪 / CEP 端 storage 不可写）时**按「已完成」处理**，
 *   否则每次启动都会弹引导，属于最差降级。首次安装时键不存在 ≠ 读取失败，
 *   两者必须区分开（见 readRecord 的 ok 字段）。
 */

import Vue from 'vue'
import { storage } from '../../util/node-env'
import hostAdapter from '../../util/host-env'
import { APP_VERSION } from '../../brand'

/** 存储键 */
export const KEY = 'onboardingState'

function hostRecordKey () {
  return hostAdapter.kind === 'cep' ? KEY + '-cep' : KEY + '-app'
}
/** 当前引导版本；改版后自增即可让所有用户重新看一遍 */
export const VERSION = 1

/** 引导是否正在展示（跨组件共享的 observable 单例；桌面独立窗下恒 false） */
export const state = Vue.observable({ open: false, mode: '' })

/**
 * 桌面独立窗的宿主 ipc 桥；CEP / browser-mock 下为 null。
 * ⚠ 返回的是 `api.ipc` 而不是 `api` —— 调用方写的是 `ipc.send(...)`，
 *   误返回整个 api 会让 send 恒为 undefined，静默退化成「点了没反应」。
 */
function hostIpc () {
  try {
    const api = (typeof window !== 'undefined' && window.ispartaAPI) || null
    return (api && api.ipc) || null
  } catch (e) { return null }
}

/**
 * 是否真桌面（Electron 主窗）。open()/close() 是否发 IPC 的唯一判据。
 *
 * ⚠ 不能用 window.process.versions.electron（99f706d 踩过）：
 *   contextIsolation + sandbox 下渲染进程没有 window.process，真机恒为「浏览器」，
 *   于是 IPC 不发、浮层又被 RootGate 关掉 → 点 (?) 完全没反应（issue #4）。
 *   同坑注释见 src/components/projectList/menu.js。
 * ⚠ 也不能只用 hostAdapter.kind === 'electron'：
 *   浏览器 mock 注入了 ispartaAPI.ipc，detectKind 同样返回 electron，会白发 IPC。
 * 唯一三端互斥的信号 = preload 注入的 ispartaAPI.window 无边框窗动作组，
 *   CEP / browser-mock 下整组不存在（preload.js 注释明示按存在性探测）。
 */
function isElectronDesktop () {
  try {
    const api = (typeof window !== 'undefined' && window.ispartaAPI) || null
    return !!(api && api.window && typeof api.window.close === 'function')
  } catch (e) { return false }
}

/**
 * 读取存储记录。
 * @returns {{ ok: boolean, record: object|null }}
 *   ok=false 表示**桥不可用**（与「还没有记录」区分）
 */
function readRecord () {
  try {
    const raw = storage.getItem(hostRecordKey()) || storage.getItem(KEY)
    if (!raw) { return { ok: true, record: null } }
    const parsed = JSON.parse(raw)
    return { ok: true, record: parsed && typeof parsed === 'object' ? parsed : null }
  } catch (e) {
    return { ok: false, record: null }
  }
}

/** 是否已完成「当前引导版本 + 当前应用版本」的首启引导 */
export function isDone () {
  const r = readRecord()
  if (!r.ok) { return true }
  if (!r.record) { return false }
  const rec = r.record
  if (rec.version !== VERSION || rec.done !== true) { return false }
  // 缺 appVersion 的历史记录（本字段上线前写的）一律当作「本版本没看过」，
  // 让升级后的第一次启动把引导补上一次。
  return rec.appVersion === APP_VERSION
}

/**
 * 是否「升级后复播」：已有完成标记（引导版本吻合、done=true），但 appVersion 不是
 * 当前版本。与 isDone() 互补——isDone 决定要不要弹，这里决定弹「完整引导」还是
 * 「轻量更新说明」。首装（无记录）不算升级复播。
 */
export function isUpgradeReplay () {
  const r = readRecord()
  if (!r.ok || !r.record) { return false }
  const rec = r.record
  return rec.version === VERSION && rec.done === true && rec.appVersion !== APP_VERSION
}

/** 写入完成标记（带上写标记时的应用版本，供升级后比对） */
export function markDone () {
  try {
    storage.setItem(hostRecordKey(), JSON.stringify({ version: VERSION, done: true, appVersion: APP_VERSION }))
  } catch (e) { /* 写不进去也不阻断用户 */ }
}

/** 启动时是否应自动弹出 */
export function shouldAutoOpen () {
  return !isDone()
}

/**
 * 调起引导。桌面发 IPC 让主进程开独立小窗；CEP 走面板内浮层。
 * 浏览器预览（browser-mock）无宿主窗，直接退化成浮层，方便 `npm run serve` 看效果。
 */
export function open () {
  const ipc = hostIpc()
  // 升级复播 → 轻量「更新说明」；首装 → 完整引导。桌面独立窗也带上 mode 便于后续分流。
  state.mode = isUpgradeReplay() ? 'upgrade' : 'first'
  if (isElectronDesktop() && hostAdapter.kind === 'electron' && ipc && typeof ipc.send === 'function') {
    try {
      ipc.send('onboarding:open')
      return
    } catch (e) { /* 发送失败退回落成浮层，总比点了没反应强 */ }
  }
  state.open = true
}

export function close () {
  const ipc = hostIpc()
  if (isElectronDesktop() && hostAdapter.kind === 'electron' && ipc && typeof ipc.send === 'function') {
    try {
      ipc.send('onboarding:close')
    } catch (e) { /* ignore */ }
  }
  state.open = false
}

/** 走完最后一步：写标记并关闭 */
export function finish () {
  markDone()
  close()
}

/** dev 用：清掉标记，便于反复验证首启流程 */
export function reset () {
  try {
    storage.setItem(hostRecordKey(), JSON.stringify({ version: 0, done: false }))
  } catch (e) { /* ignore */ }
}

export default { state, KEY, VERSION, isDone, markDone, shouldAutoOpen, open, close, finish, reset }
