/** CEP 原生设置窗桥（同 Bundle 的 Modeless 子扩展 .settings）。
 * mode=global：全局默认设置；mode=task：主面板当前勾选任务的内存草稿。
 * host 持有唯一 pending 请求，ready 重传、requestId/source/target 校验及 30s TTL。
 * client 无有效请求 750ms 自动关窗，不挂载界面；已有草稿时只聚焦，不换 mode。
 * 任务草稿提交经 apply/result 交给主面板；关闭通过 closed 提交草稿（主面板仍执行相同校验），开始通过 apply/result。
 * 非原生 CEP、桌面和浏览器 mock 不启用窗口桥。 */
export const SETTINGS_EXT_SUFFIX = '.settings'
export const SETTINGS_REQUEST_KEY = 'isparta-next.settings.request.v1'
// AE 恢复 Modeless 窗口后等握手的时间（对齐参考项目 Kkbar）
export const SETTINGS_READY_TIMEOUT = 750
export const SETTINGS_REQUEST_MAX_AGE = 30000
export const SETTINGS_EVENTS = {
  open: 'isparta-next.settings.open',
  ready: 'isparta-next.settings.ready',
  closed: 'isparta-next.settings.closed',
  apply: 'isparta-next.settings.apply',
  result: 'isparta-next.settings.result'
}

function getWindow () {
  return (typeof window !== 'undefined' && window) || null
}

function cepNativeExtensionId (w) {
  if (!w || !w.__adobe_cep__) { return '' }
  var cs = w.ispartaCS
  if (!cs || typeof cs.getExtensionId !== 'function') { return '' }
  try { return String(cs.getExtensionId() || '') } catch (e) { return '' }
}

function validId (value) {
  return typeof value === 'string' &&
    value.length >= 1 && value.length <= 160 &&
    !/[\x00-\x1f\x7f]/.test(value)
}

function parseObject (value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) { return value }
  if (typeof value !== 'string' || !value || value.length > 1048576) { return null }
  try {
    var parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch (e) { return null }
}

function eventSender (ev) {
  return ev && typeof ev === 'object' ? String(ev.extensionId || '') : ''
}

function emitCepEvent (w, extensionId, type, payload) {
  var cs = w && w.ispartaCS
  if (!extensionId || !cs || typeof cs.dispatchEvent !== 'function') { return false }
  try {
    var result = cs.dispatchEvent({
      type: type,
      scope: 'APPLICATION',
      appId: 'AEFT',
      extensionId: extensionId,
      data: JSON.stringify(payload || {})
    })
    return result !== false
  } catch (e) { return false }
}

function addCepListener (w, type, handler) {
  var cs = w && w.ispartaCS
  if (!cs || typeof cs.addEventListener !== 'function') { return function () {} }
  var listener = function (ev) {
    if (ev && typeof ev === 'object' && ev.type && ev.type !== type) { return }
    try { handler(ev) } catch (e) { /* 监听器异常不能拖垮 CEP 事件总线 */ }
  }
  try { cs.addEventListener(type, listener) } catch (e) { return function () {} }
  return function () {
    try {
      if (typeof cs.removeEventListener === 'function') { cs.removeEventListener(type, listener) }
    } catch (e2) { /* ignore */ }
  }
}

/** 主扩展 id → settings 子扩展条目 id（dev 位 `.dev` 后缀同样自然派生） */
export function settingsExtensionIdOf (extensionId) {
  var id = String(extensionId || '')
  if (!id) { return '' }
  return id.slice(-SETTINGS_EXT_SUFFIX.length) === SETTINGS_EXT_SUFFIX
    ? id
    : id + SETTINGS_EXT_SUFFIX
}

/** settings 子扩展条目 id → 主扩展 id */
export function mainExtensionIdOf (extensionId) {
  var id = String(extensionId || '')
  return id.slice(-SETTINGS_EXT_SUFFIX.length) === SETTINGS_EXT_SUFFIX
    ? id.slice(0, -SETTINGS_EXT_SUFFIX.length)
    : id
}

/** 是否为原生 CEP（桌面 / 浏览器 mockup 无 __adobe_cep__，不得启用窗口桥） */
export function isCepNativeHost () {
  return !!cepNativeExtensionId(getWindow())
}

/** 打开设置窗的请求载荷：sender/target 双向绑定，带 30s 时效防 AE 恢复陈年事件 */
export function readSettingsRequest (value, now) {
  var data = parseObject(value)
  if (!data || !validId(data.id) || !validId(data.source) || !validId(data.target)) { return null }
  if (typeof data.sentAt !== 'number' || !isFinite(data.sentAt)) { return null }
  var current = typeof now === 'number' ? now : Date.now()
  if (data.sentAt > current + 1000 || current - data.sentAt > SETTINGS_REQUEST_MAX_AGE) { return null }
  var mode = data.mode || 'global'
  if (mode !== 'global' && mode !== 'task') { return null }
  if (mode === 'task' && !Array.isArray(data.tasks)) { return null }
  return { id: data.id, source: data.source, target: data.target, sentAt: data.sentAt, mode: mode, tasks: mode === 'task' ? data.tasks : undefined, allInOne: !!data.allInOne }
}

export function createSettingsRequest (source, target, now, random, context) {
  var current = typeof now === 'number' ? now : Date.now()
  var suffix = random != null ? String(random) : Math.random().toString(36).slice(2)
  var req = {
    id: String(source || '') + '-' + current + '-' + suffix,
    source: source,
    target: target,
    sentAt: current,
    mode: context && context.mode, tasks: context && context.tasks, allInOne: context && context.allInOne
  }
  return readSettingsRequest(req, current)
}

/**
 * 主面板侧：注册 ready/closed 监听并暴露 open()。
 * open() 在非 CEP 原生 / 子扩展未注册 / requestOpenExtension 失败时返回 false。
 */
export function installSettingsHost (handlers) {
  var h = handlers || {}
  var w = getWindow()
  var ownId = cepNativeExtensionId(w)
  var noop = { supported: false, open: function () { return false }, dispose: function () {} }
  // 主面板条目 id 不带 .settings；若被误装到设置窗里直接停用
  if (!ownId || mainExtensionIdOf(ownId) !== ownId) { return noop }
  var settingsId = settingsExtensionIdOf(ownId)
  var pending = null
  var acknowledged = false
  var retryTimer = null
  var expiryTimer = null
  var applied = false
  var disposed = false

  function clearRetry () {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null }
  }

  function clearPending () {
    pending = null
    acknowledged = false
    applied = false
    if (expiryTimer) { clearTimeout(expiryTimer); expiryTimer = null }
    clearRetry()
    try {
      var ls = w.localStorage
      if (ls && typeof ls.removeItem === 'function') { ls.removeItem(SETTINGS_REQUEST_KEY) }
    } catch (e) { /* ignore */ }
  }

  function sendOpen (req) {
    return emitCepEvent(w, ownId, SETTINGS_EVENTS.open, req)
  }

  var stops = []
  stops.push(addCepListener(w, SETTINGS_EVENTS.ready, function (ev) {
    if (eventSender(ev) !== settingsId) { return }
    var data = parseObject(ev && ev.data) || {}
    if (pending && data.seen === pending.id && data.source === settingsId && data.target === ownId) {
      acknowledged = true
      clearRetry()
      if (expiryTimer) { clearTimeout(expiryTimer); expiryTimer = null }
      try {
        var ls = w.localStorage
        if (ls && typeof ls.removeItem === 'function') { ls.removeItem(SETTINGS_REQUEST_KEY) }
      } catch (e) { /* ignore */ }
      if (typeof h.onAck === 'function') {
        try { h.onAck(pending) } catch (e2) { /* ignore */ }
      }
      return
    }
    // 新窗监听就绪后发的空 ready：open 事件若早于监听发出被丢弃，在这里补发一次
    if (pending && !acknowledged && !data.seen) { sendOpen(pending) }
  }))
  stops.push(addCepListener(w, SETTINGS_EVENTS.closed, function (ev) {
    if (eventSender(ev) !== settingsId) { return }
    var data = parseObject(ev && ev.data) || {}
    if (!pending || data.id !== pending.id || data.source !== settingsId || data.target !== ownId) { return }
    var req = pending
    // Already-applied Start must never commit a second close payload.
    if (applied && Object.prototype.hasOwnProperty.call(data, 'operations')) delete data.operations
    clearPending()
    if (typeof h.onClosed === 'function') {
      try { h.onClosed(data, req) } catch (e) { /* ignore */ }
    }
  }))
  stops.push(addCepListener(w, SETTINGS_EVENTS.apply, function (ev) {
    if (eventSender(ev) !== settingsId) return
    var data = parseObject(ev && ev.data) || {}
    if (!pending || pending.mode !== 'task' || !acknowledged || applied || data.id !== pending.id ||
        data.source !== settingsId || data.target !== ownId || !validId(data.operationId)) return
    var req = pending
    var ok = false
    try { ok = typeof h.onApply === 'function' && h.onApply(data, req) === true } catch (e) { /* reject */ }
    applied = ok
    emitCepEvent(w, ownId, SETTINGS_EVENTS.result, { id: req.id, source: ownId, target: settingsId, operationId: data.operationId, ok: ok })
    // 启动转换只在主面板、应用成功后执行一次；设置窗先收到结果关窗。
    if (ok && data.start === true && typeof h.onStart === 'function') {
      try { h.onStart(req) } catch (eStart) { /* ignore */ }
    }
  }))
  function open (context) {
    if (disposed) { return false }
    if (pending) {
      // 单个物理窗口。再次点击只聚焦，不能替换未保存的草稿。
      try { w.ispartaCS.requestOpenExtension(settingsId, '') } catch (eFocus) { /* ignore */ }
      return true
    }
    clearPending()
    try {
      var cs = w.ispartaCS
      if (!cs || typeof cs.requestOpenExtension !== 'function') { return false }
      var list = typeof cs.getExtensions === 'function' ? cs.getExtensions([settingsId]) : []
      var registered = false
      if (Array.isArray(list)) {
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].id === settingsId) { registered = true; break }
        }
      }
      if (!registered) { return false }
      var req = createSettingsRequest(ownId, settingsId, Date.now(), null, context)
      if (!req) { return false }
      if (JSON.stringify(req).length > 1048576) { return false }
      pending = req
      acknowledged = false
      try {
        var ls = w.localStorage
        if (ls && typeof ls.setItem === 'function') {
          ls.setItem(SETTINGS_REQUEST_KEY, JSON.stringify({ id: req.id, source: req.source, target: req.target, sentAt: req.sentAt, mode: req.mode }))
        }
      } catch (e) { /* 跨扩展 localStorage 不一定共享：事件 ready 握手仍能补发 */ }
      var opened = false
      try {
        opened = cs.requestOpenExtension(settingsId, '') !== false
      } catch (eOpen) { opened = false }
      if (!opened) { clearPending(); return false }
      sendOpen(req)
      clearRetry()
      retryTimer = setTimeout(function () {
        retryTimer = null
        if (!disposed && pending && pending.id === req.id && !acknowledged) { sendOpen(pending) }
      }, 400)
      if (!acknowledged) expiryTimer = setTimeout(function () {
        if (!acknowledged && pending && pending.id === req.id) {
          clearPending()
          if (typeof h.onTimeout === 'function') h.onTimeout(req)
        }
      }, 5000)
      return true
    } catch (e) { clearPending(); return false }
  }

  function dispose () {
    if (disposed) { return }
    disposed = true
    clearPending()
    for (var i = 0; i < stops.length; i++) {
      try { stops[i]() } catch (e) { /* ignore */ }
    }
    stops.length = 0
  }

  return {
    supported: true,
    open: open,
    dispose: dispose,
    current: function () { return pending },
    settingsExtensionId: settingsId
  }
}

/**
 * 设置窗侧（全局/任务设置面板）：监听主面板请求；750ms 无有效请求自动关闭（不挂 Vue）。
 * 浏览器预览（无 __adobe_cep__）返回 supported:false / preview:true，由调用方直接挂页面。
 */
export function installSettingsClient (handlers) {
  var h = handlers || {}
  var w = getWindow()
  var ownId = cepNativeExtensionId(w)
  var previewResult = {
    supported: false,
    preview: true,
    request: function () { return null },
    mainExtensionId: '',
    emitClosed: function () { return false },
    closeWindow: function () { return false },
    dispose: function () {}
  }
  // 只有 settings 子扩展条目才承担独立窗角色；主面板 id 误入时同样停用
  if (!ownId || mainExtensionIdOf(ownId) === ownId) { return previewResult }
  var mainId = mainExtensionIdOf(ownId)
  var latest = null
  var openedFirst = false
  var closing = false
  var disposed = false
  var readyTimer = null
  var stops = []

  function markClosing () {
    closing = true
    if (readyTimer) { clearTimeout(readyTimer); readyTimer = null }
  }

  function accept (ev) {
    if (closing || disposed) { return }
    if (eventSender(ev) !== mainId) { return }
    var req = readSettingsRequest(ev && ev.data, Date.now())
    if (!req || req.source !== mainId || req.target !== ownId) { return }
    if (latest) {
      if (latest.id === req.id) emitCepEvent(w, ownId, SETTINGS_EVENTS.ready, { seen: req.id, source: ownId, target: mainId })
      return
    }
    latest = req
    emitCepEvent(w, ownId, SETTINGS_EVENTS.ready, { seen: req.id, source: ownId, target: mainId })
    if (readyTimer) { clearTimeout(readyTimer); readyTimer = null }
    var first = !openedFirst
    openedFirst = true
    if (typeof h.onOpen === 'function') {
      try { h.onOpen(req, { first: first }) } catch (e) { /* ignore */ }
    }
  }

  stops.push(addCepListener(w, SETTINGS_EVENTS.open, accept))
  stops.push(addCepListener(w, SETTINGS_EVENTS.result, function (ev) {
    if (eventSender(ev) !== mainId || closing || disposed || !latest) return
    var data = parseObject(ev && ev.data) || {}
    if (data.id !== latest.id || data.source !== mainId || data.target !== ownId) return
    if (typeof h.onResult === 'function') h.onResult(data)
  }))
  function applyTask (payload) {
    if (!latest || latest.mode !== 'task' || disposed || closing) return false
    var data = Object.assign({}, payload || {}, { id: latest.id, source: ownId, target: mainId })
    if (JSON.stringify(data).length > 1048576) return false
    return emitCepEvent(w, ownId, SETTINGS_EVENTS.apply, data)
  }
  readyTimer = setTimeout(function () {
    readyTimer = null
    if (disposed || closing || latest) { return }
    markClosing()
    try {
      var cs = w.ispartaCS
      if (cs && typeof cs.closeExtension === 'function') { cs.closeExtension() }
    } catch (e) { /* host owns native window */ }
  }, SETTINGS_READY_TIMEOUT)
  // 监听已就绪：先广播空 ready，主面板收到后会补发早到的 open 请求
  emitCepEvent(w, ownId, SETTINGS_EVENTS.ready, {})

  function emitClosed (payload) {
    var data = Object.assign({
      source: ownId,
      target: mainId,
      id: latest ? latest.id : ''
    }, payload || {})
    return emitCepEvent(w, ownId, SETTINGS_EVENTS.closed, data)
  }

  function closeWindow () {
    markClosing()
    if (disposed) { return false }
    try {
      var cs = w.ispartaCS
      if (cs && typeof cs.closeExtension === 'function') {
        cs.closeExtension()
        return true
      }
    } catch (e) { /* ignore */ }
    return false
  }

  function dispose () {
    if (disposed) { return }
    disposed = true
    if (readyTimer) { clearTimeout(readyTimer); readyTimer = null }
    for (var i = 0; i < stops.length; i++) {
      try { stops[i]() } catch (e) { /* ignore */ }
    }
    stops.length = 0
  }

  return {
    supported: true,
    preview: false,
    request: function () { return latest },
    mainExtensionId: mainId,
    emitClosed: emitClosed,
    applyTask: applyTask,
    closeWindow: closeWindow,
    dispose: dispose
  }
}
