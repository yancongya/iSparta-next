// 全局默认偏好（globalSetting）的纯函数补丁工具。
// 背景：任务设置面板的「开启压缩」总开关是单项编辑（writeOptions），但新导入任务从
//   globalSetting 派生（store ITEMS_ADD）。若总开关不落 globalSetting，用户关掉压缩后
//   导入的新序列仍拿到旧的 preserveBitDepth=false → 走量化出 8-bit（issue #3 反馈 02）。
// 这里只处理「压缩总开关」这一组的同步，其他字段（帧率/输出名等）仍是纯单项设置，不串改。
//
// 纯函数、零外部依赖：便于 L1 用 vm 沙箱直接加载测试（范式同 paletteConfig.js）。
// 不改入参，返回新对象；其余字段原样保留，旧配置零破坏。

/**
 * 把压缩总开关的变更同步进 globalSetting。
 * @param {object} globalSetting 已解析的 globalSetting 对象（可能为 null / 非法 / 缺 options）
 * @param {object} patch { preserveBitDepth:boolean, quality?:{ checked:boolean } }
 *   - preserveBitDepth 仅当为 boolean 时写入，避免 undefined/null 污染
 *   - quality.checked 仅当为 boolean 时写入，保留 quality.value 及其余字段
 * @returns {object} 新的 globalSetting 对象
 */
export function applyGlobalCompressionPatch (globalSetting, patch) {
  const src = (globalSetting && typeof globalSetting === 'object' && !Array.isArray(globalSetting))
    ? globalSetting
    : {}
  const next = Object.assign({}, src)
  const opts = (src.options && typeof src.options === 'object' && !Array.isArray(src.options))
    ? Object.assign({}, src.options)
    : {}
  const p = (patch && typeof patch === 'object') ? patch : {}

  if (typeof p.preserveBitDepth === 'boolean') {
    opts.preserveBitDepth = p.preserveBitDepth
  }
  if (p.quality && typeof p.quality.checked === 'boolean') {
    const q = (opts.quality && typeof opts.quality === 'object' && !Array.isArray(opts.quality))
      ? Object.assign({}, opts.quality)
      : {}
    q.checked = p.quality.checked
    opts.quality = q
  }

  next.options = opts
  return next
}

// ---------- 全局设置面板保存：叶子级 diff-merge ----------

function isPlainObject (v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function cloneJson (v) {
  return (v == null) ? v : JSON.parse(JSON.stringify(v))
}

function deepEqual (a, b) {
  if (a === b) return true
  if (isPlainObject(a) && isPlainObject(b)) {
    const ak = Object.keys(a)
    const bk = Object.keys(b)
    if (ak.length !== bk.length) return false
    return ak.every(function (k) {
      return Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k])
    })
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every(function (v, i) { return deepEqual(v, b[i]) })
  }
  return false
}

function setPath (root, pathParts, value) {
  let cur = root
  for (let i = 0; i < pathParts.length - 1; i++) {
    const k = pathParts[i]
    if (!isPlainObject(cur[k])) cur[k] = {}
    cur = cur[k]
  }
  cur[pathParts[pathParts.length - 1]] = value
}

/** 递归收集 edited 相对 base 变动过的叶子（对象逐键、数组/标量整体） */
function collectChangedLeaves (base, edited, prefix, emit) {
  Object.keys(edited).forEach(function (key) {
    const path = prefix.concat([key])
    const a = base[key]
    const b = edited[key]
    if (isPlainObject(a) && isPlainObject(b)) {
      collectChangedLeaves(a, b, path, emit)
    } else if (!deepEqual(a, b)) {
      emit(path, b)
    }
  })
}

/**
 * 把「用户本次真正改动过的叶子」合并到保存瞬间 storage 的最新值上。
 *
 * 背景：全局设置面板打开时 resetVarible 读一份 setting 快照，若保存时整包写回，
 * 会回滚面板打开期间其他入口（任务面板压缩开关 syncGlobalCompression、另一进程
 * 的 CEP 面板等）写进 globalSetting 的字段——典型的读-改-写并发覆盖。
 * 这里以打开时的快照为基线做叶子级 diff：只覆盖用户动过的字段，其余一律保留 latest。
 *
 * @param {*} base   打开面板时的快照；null/非对象表示无基线，退回整包写入以兼容旧行为
 * @param {*} edited 用户当前编辑对象
 * @param {*} latest 保存瞬间从 storage 读到的最新值
 * @returns {*} 合并后的新对象，三个入参都不修改
 */
export function mergeSettingChanges (base, edited, latest) {
  if (!isPlainObject(base) || !isPlainObject(edited) || !isPlainObject(latest)) {
    return cloneJson(edited)
  }
  const result = cloneJson(latest)
  collectChangedLeaves(base, edited, [], function (path, value) {
    setPath(result, path, cloneJson(value))
  })
  return result
}

/**
 * 归一本地调试日志配置：仅修正 enabled 的非布尔值，保留 port 等其余字段。
 * 旧写法 `debugLog = { enabled: false }` 会在 enabled 类型异常时连带抹掉用户已配的端口。
 * @param {object} setting 已解析的 globalSetting（loadSetting 内的 setting）
 * @returns {object} 同一对象（原地补齐，调用方随后整体赋给 this.setting）
 */
export function normalizeDebugLogSetting (setting) {
  if (!isPlainObject(setting.options.debugLog)) {
    setting.options.debugLog = { enabled: false }
  } else if (typeof setting.options.debugLog.enabled !== 'boolean') {
    setting.options.debugLog.enabled = false
  }
  return setting
}
