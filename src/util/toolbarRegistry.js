/**
 * 顶栏工具按钮的唯一真相源（桌面中栏 .ib-rail 与 CEP 顶栏共用）。
 *
 * 两端工具栏按 host 对齐：同一个 id 在两端指向同一个功能，图标与标题同源。
 * 哪些按钮显示、顺序如何，持久化在 storage 的 `toolbar.layout`
 * （与 compTree.columns 同一套存储模式，CEP 真机 / 浏览器 mock 同构）。
 *
 * locked 项（品牌 / 设置 / 折叠箭头 / 拖拽手柄 / 批量输出 / 删除所选 / 输出动作）
 * 是功能骨架：不可隐藏、不参与排序，数据层也不认 enabled:false ——
 * 读到坏数据时归一化强制拉回 true，与 globalPrefs 对 debugLog 的归一同思路。
 *
 * 渲染端（Home.vue）按 v-for 出真按钮；全局设置「工具栏」区块出同图标的开关 + 拖拽排序。
 * 两处都从这里取，禁止在组件里另抄一份顺序或图标。
 */
/* global window */
import { storage as envStorage } from './node-env'

const STORAGE_KEY = 'toolbar.layout'

/**
 * host: 'all' 两端都有；'desktop' 仅桌面；'cep' 仅 AE 面板。
 * locked: 不可隐藏、不可排序。order 仅对非 locked 项有意义。
 * defaultEnabled: 出厂是否显示（locked 项恒 true）。
 */
export const TOOLBAR_ITEMS = [
  // ---- 固定项（骨架，顺序即渲染顺序） ----
  { id: 'brand', icon: '', titleKey: '', host: 'cep', locked: true, defaultEnabled: true },
  { id: 'batch', icon: 'sliders', titleKey: 'batchOutputSetting', host: 'cep', locked: true, defaultEnabled: true },
  { id: 'output', icon: 'clipboard', titleKey: 'copyOutputFiles', host: 'all', locked: true, defaultEnabled: true },
  { id: 'delete', icon: 'trash', titleKey: 'shortcutDelete', host: 'desktop', locked: true, defaultEnabled: true },
  { id: 'settings', icon: 'settings', titleKey: 'defaultSetting', host: 'all', locked: true, defaultEnabled: true },
  { id: 'grip', icon: '', titleKey: 'resizeHint', host: 'desktop', locked: true, defaultEnabled: true },
  { id: 'fold', icon: 'chevron-left', titleKey: 'expandSettings', host: 'all', locked: true, defaultEnabled: true },

  // ---- 可配置项（整体一段，顺序完全由用户决定） ----
  { id: 'help', icon: 'question', titleKey: 'obOpenGuide', host: 'all', locked: false, defaultEnabled: true },
  { id: 'view', icon: 'layers', titleKey: 'compTreeOpen', host: 'cep', locked: false, defaultEnabled: true },
  { id: 'refresh', icon: 'refresh', titleKey: 'refreshCompsTip', labelKey: 'refreshComps', host: 'cep', locked: false, defaultEnabled: true },
  { id: 'theme', icon: 'moon', titleKey: 'appearance', host: 'desktop', locked: false, defaultEnabled: true },
  { id: 'lang', icon: 'globe', titleKey: 'language', host: 'desktop', locked: false, defaultEnabled: true },
  { id: 'log', icon: 'terminal', titleKey: 'logTip', host: 'all', locked: false, defaultEnabled: true }
]

const BY_ID = {}
TOOLBAR_ITEMS.forEach(function (it) { BY_ID[it.id] = it })

/** 固定项的渲染顺序（与改造前模板一致）：品牌最左、设置在动作前、拖拽手柄与折叠箭头贴右 */
const LOCKED_ORDER = ['brand', 'settings', 'batch', 'output', 'delete', 'grip', 'fold']

export const TOOLBAR_DEFAULT_ORDER = TOOLBAR_ITEMS.filter(function (it) { return !it.locked }).map(function (it) { return it.id })

export function itemOf (id) {
  return BY_ID[id] || null
}

export function isLockedItem (id) {
  const it = BY_ID[id]
  return !!(it && it.locked)
}

function isHostItem (it, host) {
  return it.host === 'all' || it.host === host
}

/**
 * 归一化：剔除未知 id、locked 项强制 enabled、补齐缺失 id（用 defaultEnabled）。
 * 顺序数组只收非 locked 的 id；locked 项顺序由 LOCKED_ORDER 决定，不读存储。
 */
export function normalizeToolbarLayout (raw) {
  const enabled = {}
  const order = []
  const seen = {}
  const wanted = (raw && Array.isArray(raw.order)) ? raw.order : []
  wanted.forEach(function (id) {
    const it = BY_ID[id]
    if (it && !it.locked && !seen[id]) {
      order.push(id)
      seen[id] = true
    }
  })
  TOOLBAR_DEFAULT_ORDER.forEach(function (id) {
    if (!seen[id]) {
      order.push(id)
      seen[id] = true
    }
  })
  TOOLBAR_ITEMS.forEach(function (it) {
    let on
    if (it.locked) {
      on = true
    } else {
      const v = raw && raw.enabled && typeof raw.enabled[it.id] !== 'undefined' ? raw.enabled[it.id] : undefined
      on = v === undefined ? it.defaultEnabled : v !== false
    }
    enabled[it.id] = on
  })
  return { order: order, enabled: enabled }
}

/** 当前宿主可配置项按存储顺序排列；locked 项不进这个列表 */
export function configurableItems (layout, host) {
  const l = normalizeToolbarLayout(layout)
  return l.order
    .map(function (id) { return BY_ID[id] })
    .filter(function (it) { return it && isHostItem(it, host) })
}

/**
 * 按宿主出完整渲染顺序：可配置项整体按用户顺序紧跟品牌之后，
 * 固定项按 LOCKED_ORDER 的相对位置排列。所配即所见：设置面板里的顺序 = 顶栏顺序。
 */
export function renderOrder (layout, host) {
  const cfg = configurableItems(layout, host).map(function (it) { return it.id })
  const locked = LOCKED_ORDER.filter(function (id) { return isHostItem(BY_ID[id], host) })
  let out = []
  locked.forEach(function (id) {
    out.push(id)
    if (id === 'brand') { out = out.concat(cfg) }
  })
  // 宿主没有品牌（桌面）：可配置项直接在最前
  if (locked.indexOf('brand') < 0) { out = cfg.concat(out) }
  return out
}

function readStorage () {
  if (typeof window === 'undefined') return null
  if (window.storage && typeof window.storage.getItem === 'function') return window.storage
  try { return envStorage } catch (e) { return null }
}

export function loadToolbarLayout () {
  try {
    const s = readStorage()
    const raw = s && s.getItem(STORAGE_KEY)
    return raw ? normalizeToolbarLayout(JSON.parse(raw)) : normalizeToolbarLayout(null)
  } catch (e) {
    return normalizeToolbarLayout(null)
  }
}

export function saveToolbarLayout (layout) {
  try {
    const s = readStorage()
    if (s) s.setItem(STORAGE_KEY, JSON.stringify(normalizeToolbarLayout(layout)))
  } catch (e) { /* 存储不可用时内存态仍有效 */ }
}
