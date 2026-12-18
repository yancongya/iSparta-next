/**
 * cs.js — 最小 CSInterface 封装（不引入完整 Adobe CSInterface.js）
 * 路径 / evalScript / 基础事件，够 W2 面板用。
 */
(function (root, factory) {
  var api = factory()
  // CEP 开启 --enable-nodejs 时页面全局存在 Node 的 module 对象：
  // 若沿用「有 module 就只走 module.exports」的 UMD 写法，真实 CEP 面板里
  // window.ispartaCS 永远不会挂上（settingsWindow / 扩展桥全依赖它）。
  // 无论是否 CommonJS 环境，浏览器侧都必须把实例挂回 window.ispartaCS。
  if (typeof module === 'object' && module.exports) {
    module.exports = api
  }
  if (typeof window !== 'undefined') {
    window.ispartaCS = api
  } else if (root) {
    root.ispartaCS = api
  }
})(typeof self !== 'undefined' ? self : this, function () {
  function adobe () {
    return (typeof window !== 'undefined' && window.__adobe_cep__) || null
  }

  function getSystemPath (pathType) {
    var a = adobe()
    if (!a || !a.getSystemPath) { return '' }
    var raw = String(a.getSystemPath(pathType || 'extension') || '')
    try { raw = decodeURI(raw) } catch (e) { /* keep raw */ }
    // CEP 可能给 file:///C:/... 或 /C:/...，统一成 Windows 路径，避免 bin 拼到 CEP\extensions\
    raw = raw.replace(/^file:\/+/i, '')
    if (/^\/[A-Za-z]:/.test(raw)) { raw = raw.substring(1) }
    return raw.replace(/[\\/]+$/, '')
  }

  function getExtensionPath () {
    return getSystemPath('extension')
  }

  function evalScript (script) {
    return new Promise(function (resolve, reject) {
      if (typeof window === 'undefined') {
        reject(new Error('window.cep.evalScript unavailable'))
        return
      }
      // CEP 原生桥是 __adobe_cep__；window.cep 仅在加载 CSInterface 等脚本后存在
      var host = (window.cep && window.cep.evalScript && window.cep) ||
        (window.__adobe_cep__ && window.__adobe_cep__.evalScript && window.__adobe_cep__) ||
        null
      if (!host) {
        reject(new Error('window.cep.evalScript unavailable'))
        return
      }
      host.evalScript(script, function (result) {
        if (result === 'EvalScript error.') {
          reject(new Error('EvalScript error'))
          return
        }
        resolve(result)
      })
    })
  }

  /** 解析 hostscript 返回的 JSON 字符串；失败原样抛错 */
  function evalJson (script) {
    return evalScript(script).then(function (raw) {
      if (raw === null || raw === undefined || raw === '' || raw === 'undefined') {
        throw new Error('empty host result')
      }
      try {
        return JSON.parse(raw)
      } catch (e) {
        throw new Error('host JSON parse failed: ' + String(raw).slice(0, 200))
      }
    })
  }

  /** CEP 打开系统默认浏览器（cep-playground：cep.util.openURLInDefaultBrowser） */
  function openURLInDefaultBrowser (url) {
    if (typeof window !== 'undefined' && window.cep && window.cep.util && window.cep.util.openURLInDefaultBrowser) {
      window.cep.util.openURLInDefaultBrowser(String(url))
      return true
    }
    // 铁律：外链只用 cep.util.openURLInDefaultBrowser。
    // 禁止 location.href 兜底（会把面板自身导航走，扩展白屏）。
    return false
  }

  /** 收 jsx CSXSEvent（__adobe_cep__.addEventListener）；无宿主返回 false */
  function addEventListener (type, listener) {
    var a = adobe()
    if (a && typeof a.addEventListener === 'function') {
      // 第三参 obj 与 CSInterface 一致显式传 null（原生绑定按 3 参签名）
      a.addEventListener(String(type), listener, null)
      return true
    }
    return false
  }

  function removeEventListener (type, listener) {
    var a = adobe()
    if (a && typeof a.removeEventListener === 'function') {
      a.removeEventListener(String(type), listener, null)
      return true
    }
    return false
  }

  /** 当前窗口对应的扩展条目 id（生产主面板 / .settings 子面板 / .dev 变体都按 manifest 返回） */
  function getExtensionId () {
    var a = adobe()
    if (a && typeof a.getExtensionId === 'function') {
      try { return String(a.getExtensionId() || '') } catch (e) { return '' }
    }
    return ''
  }

  /**
   * 查询扩展注册信息（独立设置窗 Modeless 子条目是否已注册）。
   * __adobe_cep__.getExtensions 入参/出参都是 JSON 字符串（与 CSInterface 一致）。
   */
  function getExtensions (ids) {
    var a = adobe()
    if (!a || typeof a.getExtensions !== 'function') { return [] }
    var list = Array.isArray(ids) ? ids.map(String) : [String(ids || '')]
    try {
      var raw = a.getExtensions(JSON.stringify(list))
      var parsed = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw
      return Array.isArray(parsed) ? parsed : []
    } catch (e) { return [] }
  }

  /** 唤起同 bundle 内另一个扩展条目（settings Modeless 窗） */
  function requestOpenExtension (id, params) {
    var a = adobe()
    if (!a || typeof a.requestOpenExtension !== 'function') { return false }
    try {
      var result = a.requestOpenExtension(String(id || ''), params == null ? '' : String(params))
      return result !== false
    } catch (e) { return false }
  }

  /** 关闭当前模型/面板窗口（独立设置窗冷启动超时自关、开始任务交接后自关） */
  function closeExtension () {
    var a = adobe()
    if (!a || typeof a.closeExtension !== 'function') { return false }
    try {
      a.closeExtension()
      return true
    } catch (e) { return false }
  }

  /** 调整内容区尺寸（Modeless 窗被 AE 恢复旧尺寸时校正） */
  function resizeContent (width, height) {
    var a = adobe()
    if (!a || typeof a.resizeContent !== 'function') { return false }
    var w = Number(width)
    var h = Number(height)
    if (!isFinite(w) || !isFinite(h) || w <= 0 || h <= 0) { return false }
    try {
      a.resizeContent(w, h)
      return true
    } catch (e) { return false }
  }

  /**
   * 派发跨扩展 CEP 事件（设置窗握手 / 开始任务交接）。
   * 参数可传完整 event（type/scope/appId/extensionId/data）或 (type, data)。
   * data 非字符串时统一 JSON.stringify（CEP 事件载荷只接受字符串）。
   */
  function dispatchEvent (eventOrType, data) {
    var a = adobe()
    if (!a || typeof a.dispatchEvent !== 'function') { return false }
    var ev = {}
    if (eventOrType && typeof eventOrType === 'object') {
      Object.keys(eventOrType).forEach(function (k) { ev[k] = eventOrType[k] })
    } else {
      ev.type = String(eventOrType || '')
    }
    if (!ev.type) { return false }
    if (data !== undefined) { ev.data = data }
    ev.scope = ev.scope || 'APPLICATION'
    ev.appId = ev.appId || 'AEFT'
    if (!ev.extensionId) { ev.extensionId = getExtensionId() }
    if (ev.data == null) { ev.data = '' }
    else if (typeof ev.data !== 'string') { ev.data = JSON.stringify(ev.data) }
    try {
      a.dispatchEvent(ev)
      return true
    } catch (e) { return false }
  }

  return {
    getSystemPath: getSystemPath,
    getExtensionPath: getExtensionPath,
    evalScript: evalScript,
    evalJson: evalJson,
    openURLInDefaultBrowser: openURLInDefaultBrowser,
    addEventListener: addEventListener,
    removeEventListener: removeEventListener,
    getExtensionId: getExtensionId,
    getExtensions: getExtensions,
    requestOpenExtension: requestOpenExtension,
    closeExtension: closeExtension,
    resizeContent: resizeContent,
    dispatchEvent: dispatchEvent
  }
})
