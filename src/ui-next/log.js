/**
 * 全局运行日志（渲染层）
 * - 桌面兼容：info/success/warn/error(msg, detail) 不变
 * - 对齐 cep-playground log-core：可选 category、query、subscribe、exportText
 * - 禁止改 IsLogPanel UI；本文件只做兼容层
 * - CEP：localStorage 关面板会丢 → 经 node-env storage 落文件
 *
 * ⚠ 生成受「本地调试日志」开关控制（两路合一）：
 *   扩展自身日志 appLog.* 与 src/cep/main.js 转发的 console.error/warn、window.onerror、
 *   unhandledrejection 最终都汇入这里的 push()，所以只在 push() 一个入口判断开关，
 *   关闭时两路同时不记录、不持久化、不起服务；开启后才开始新增。
 *   关闭不清空已有记录（历史仍可看），seq 仍递增以免开启后 id 重复。
 */

import Vue from 'vue'
import { createDebugLogController } from '../util/debugLogController'
import { openDebugLogServer, setDebugLogPort, hasConfiguredPort } from '../util/debugLogHost'

const MAX = 400
const LS_KEY = 'iSparta-logs'
const LEVELS = ['debug', 'info', 'ok', 'warn', 'error']

function getStorage () {
  try {
    return require('../util/node-env').storage
  } catch (e) {
    return null
  }
}

const state = Vue.observable({
  entries: [],
  unread: 0,
  seq: 0
})

const listeners = []

/**
 * debugLog 控制器在本文件末尾才创建，而 push() 在模块顶层就会被调用（启动痕迹），
 * 因此用模块级引用在运行时读取；未创建时视为「未开启」，不记录。
 */
let debugLogRef = null

function debugEnabled () {
  try {
    const snap = debugLogRef && debugLogRef.getSnapshot()
    return !!(snap && snap.enabled)
  } catch (e) {
    return false
  }
}

function emit () {
  const snap = state.entries.slice()
  for (let i = 0; i < listeners.length; i++) {
    try { listeners[i](snap) } catch (e) { /* listener error must not break log */ }
  }
}

function persist () {
  try {
    const st = getStorage()
    if (st && st.setItem) {
      st.setItem(LS_KEY, JSON.stringify(state.entries.slice(-MAX)))
    }
  } catch (e) { /* storage failure must not break host action */ }
}

function restore () {
  try {
    const st = getStorage()
    if (!st || !st.getItem) return
    const raw = st.getItem(LS_KEY)
    if (!raw) return
    const arr = JSON.parse(raw)
    if (arr && arr.length) {
      state.entries = arr.slice(-MAX)
      state.seq = Number(state.entries[state.entries.length - 1].id) || arr.length
    }
  } catch (e) { /* corrupt storage recovery: start empty */ }
}

restore()

function now () {
  var d = new Date()
  return String(d.getHours()).padStart(2, '0') + ':' +
    String(d.getMinutes()).padStart(2, '0') + ':' +
    String(d.getSeconds()).padStart(2, '0')
}

function safeDetail (value) {
  if (value == null) return ''
  if (value instanceof Error) {
    return value.name + ': ' + value.message + (value.stack ? '\n' + value.stack : '')
  }
  try {
    return typeof value === 'string' ? value : JSON.stringify(value)
  } catch (e) {
    return String(value)
  }
}

/**
 * @param {string} level
 * @param {string} msg
 * @param {string} [detail]
 * @param {string} [category]  log-core 分类（bridge/import/fs…）；桌面旧调用可省略
 */
function push (level, msg, detail, category) {
  // 调试开关关闭：两路日志（扩展自身 + console 转发）一并静默，不记录也不落盘。
  // seq 仍递增，保证重新开启后新记录 id 不与历史重复。
  if (!debugEnabled()) {
    state.seq += 1
    return state.seq
  }
  state.seq += 1
  state.entries.push({
    id: state.seq,
    t: now(),
    ts: Date.now(),
    level: level,
    category: category || 'General',
    msg: String(msg == null ? '' : msg),
    detail: safeDetail(detail)
  })
  if (state.entries.length > MAX) {
    state.entries.splice(0, state.entries.length - MAX)
  }
  if (level === 'warn' || level === 'error') { state.unread += 1 }
  persist()
  emit()
  return state.seq
}

function updateEntry (id, level, msg, detail) {
  var index = state.entries.findIndex(function (entry) { return entry.id === id })
  if (index < 0) return false
  var previous = state.entries[index]
  var next = Object.assign({}, previous, {
    t: now(),
    ts: Date.now(),
    level: level || previous.level,
    msg: String(msg == null ? previous.msg : msg),
    detail: detail === undefined ? previous.detail : safeDetail(detail)
  })
  if (previous.level !== 'warn' && previous.level !== 'error' && (next.level === 'warn' || next.level === 'error')) {
    state.unread += 1
  }
  Vue.set(state.entries, index, next)
  persist()
  emit()
  return true
}

/** log-core 风格：core.info('bridge', 'msg', detail) */
function coreAdd (level, category, message, detail) {
  return push(level, message, detail, category)
}

const log = {
  state: state,

  // —— 桌面兼容（勿改调用方）——
  info: function (msg, detail, category) { return push('info', msg, detail, category) },
  update: function (id, level, msg, detail) { return updateEntry(id, level, msg, detail) },
  success: function (msg, detail, category) { push('ok', msg, detail, category) },
  warn: function (msg, detail, category) { push('warn', msg, detail, category) },
  error: function (msg, detail, category) { push('error', msg, detail, category) },
  debug: function (msg, detail, category) { push('debug', msg, detail, category) },

  markRead: function () { state.unread = 0 },
  clear: function () {
    state.entries.splice(0, state.entries.length)
    state.unread = 0
    persist()
    emit()
  },
  toText: function () {
    return state.entries.map(function (e) {
      return '[' + e.t + '] [' + String(e.level).toUpperCase() + '] [' + (e.category || 'General') + '] ' +
        e.msg + (e.detail ? ' — ' + e.detail : '')
    }).join('\n')
  },

  // —— log-core 兼容（注入，不改 UI）——
  core: {
    info: function (category, message, detail) { return coreAdd('info', category, message, detail) },
    warn: function (category, message, detail) { return coreAdd('warn', category, message, detail) },
    error: function (category, message, detail) { return coreAdd('error', category, message, detail) },
    debug: function (category, message, detail) { return coreAdd('debug', category, message, detail) },
    getItems: function () { return state.entries.slice() },
    /** filter: { text, levels: ['warn','error'], categories: ['bridge'] } */
    query: function (filter) {
      var f = filter || {}
      var text = String(f.text || '').toLowerCase()
      var levels = f.levels || []
      var cats = f.categories || []
      return state.entries.filter(function (item) {
        if (levels.length && levels.indexOf(item.level) < 0) return false
        if (cats.length && cats.indexOf(item.category) < 0) return false
        if (!text) return true
        return (item.category + ' ' + item.msg + ' ' + item.detail).toLowerCase().indexOf(text) >= 0
      })
    },
    subscribe: function (listener) {
      listeners.push(listener)
      listener(state.entries.slice())
      return function () {
        var i = listeners.indexOf(listener)
        if (i >= 0) listeners.splice(i, 1)
      }
    },
    exportText: function () { return log.toText() },
    LEVELS: LEVELS
  }
}

/**
 * 本地调试日志 HTTP 服务的全局控制器（桌面/CEP 共用同一实例）。
 * 两处开关（日志面板工具栏、通用设置）都绑定它，状态天然同步。
 * 桌面侧 open 内部订阅 log.core 变化、节流 feed 快照到主进程；CEP 侧服务直接读 state.entries。
 */
/**
 * 每次 enable(open) 前从持久化设置同步端口，保证三个入口（面板开关 / 通用设置开关 /
 * 启动自动开启）都使用同一份用户配置；通用设置改端口时也会调 setDebugLogPort 立即生效。
 */
function syncPortFromSetting () {
  // 通用设置刚改过端口（内存值已设）时不要用旧 storage 覆盖——用户可能还没点确定保存
  if (hasConfiguredPort()) return
  try {
    const raw = getStorage() && getStorage().getItem('globalSetting')
    const dbg = raw && JSON.parse(raw)
    const port = dbg && dbg.options && dbg.options.debugLog && dbg.options.debugLog.port
    if (port) { setDebugLogPort(port) }
  } catch (e) { /* 读取失败用宿主默认端口 */ }
}

const debugLog = createDebugLogController(
  {},
  function () {
    syncPortFromSetting()
    return openDebugLogServer(function () { return state.entries }, log.core.subscribe)
  }
)
log.debugLog = debugLog
// 回填模块级引用，push() 的开关守卫才能读到真实快照（否则永远 null → 全部静默）
debugLogRef = debugLog

// 启动痕迹（便于 CEP 排查「日志空白 / 按钮无响应」）只在日志真正开启时记录一次；
// 关闭期间不写，避免开关关着的常态下堆积无意义记录。
let lastDebugEnabled = false
debugLog.subscribe(function (snap) {
  const on = !!(snap && snap.enabled)
  if (on && !lastDebugEnabled) {
    push('info', 'log ready', (typeof location !== 'undefined' ? String(location.href) : ''), 'bridge')
  }
  lastDebugEnabled = on
})

export default log
