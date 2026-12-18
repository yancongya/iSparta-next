// AE 合成输入源 sourceAdapter（docs/EXEC-WAVE2.md §2.2）
// 列表=合成树（扁平 + parent 预留）；拖入/粘贴/树勾选 → 与 drag/file.js 同形 item
import _ from 'lodash'
import { path, fs } from '../util/node-env'
import { resolveOutputPath, resolveSeqDir, safeCompDirName } from '../util/outputPath'
import { buildInitialOutputName } from '../util/tokenizeName'
import hostAdapter, { registerSourceAdapter as registerHostSource } from '../util/host-env'
import appLog from '../ui-next/log'

/* global window */

const COMP_MIME = 'text/isparta-comp'

function cs () {
  return (typeof window !== 'undefined' && window.ispartaCS) || null
}

function enabled () {
  return !!(hostAdapter && hostAdapter.supportsCompImport)
}

function evalJson (script) {
  var host = cs()
  if (host && typeof host.evalJson === 'function') {
    return host.evalJson(script)
  }
  // ispartaCS 未挂载时回退 __adobe_cep__.evalScript（与 Home 一致）
  var adobe = (typeof window !== 'undefined' && window.__adobe_cep__) || null
  var fn = (typeof window !== 'undefined' && window.cep && window.cep.evalScript) || (adobe && adobe.evalScript)
  if (typeof fn !== 'function') {
    return Promise.reject(new Error('AE host unavailable'))
  }
  return new Promise(function (resolve, reject) {
    fn(script, function (raw) {
      if (raw === 'EvalScript error.' || raw === undefined || raw === null) {
        reject(new Error('EvalScript error'))
        return
      }
      try { resolve(typeof raw === 'string' ? JSON.parse(raw) : raw) } catch (e) { reject(e) }
    })
  })
}

function logCompSequence (level, message, detail) {
  try {
    const fn = appLog && appLog[level]
    if (typeof fn === 'function') { fn.call(appLog, 'CEP 合成序列：' + message, detail) }
  } catch (e) { /* diagnostics must not interrupt conversion */ }
}

function readGlobalSetting () {
  try {
    const raw = window.storage && window.storage.getItem('globalSetting')
    return raw ? JSON.parse(raw) : { options: {} }
  } catch (e) {
    return { options: {} }
  }
}

/** CEP 合成的固定原目录：工程文件旁以合成名命名；桌面路径解析不感知此规则。 */
function compOutputBasePath (projectPath, compName) {
  if (!projectPath) { return '' }
  // 与序列帧默认模板共用清洗规则：显式点「工程旁合成名」与留空回退必落同一目录
  return path.join(path.dirname(projectPath), safeCompDirName(compName))
}

/**
 * 把尚未被任务单独修改的设置同步到最新全局默认值，并补齐旧任务缺失项。
 * 任务设置与创建时的全局快照不同时视为用户覆盖，不能被全局值覆盖；否则
 * autoDelete 会在用户关掉后重新开启。
 */
function fillMissingGlobalSizeAndQuality (item) {
  try {
    const gs = readGlobalSetting()
    const opts = (gs && gs.options) || {}
    item.options = item.options || {}
    item.basic = item.basic || {}
    const snapshot = item.basic.globalSettingsSnapshot || (item.basic.globalSettingsSnapshot = {})
    ;['sizeLimit', 'quality', 'frameRemap'].forEach(function (key) {
      if (!opts[key]) return
      const current = item.options[key]
      const previousDefault = snapshot[key]
      if (!current || typeof current !== 'object') {
        item.options[key] = _.cloneDeep(opts[key])
      } else {
        Object.keys(opts[key]).forEach(function (field) {
          if (current[field] === undefined ||
              (previousDefault && previousDefault[field] !== undefined &&
                _.isEqual(current[field], previousDefault[field]))) {
            current[field] = _.cloneDeep(opts[key][field])
          }
        })
      }
      snapshot[key] = _.cloneDeep(opts[key])
    })
  } catch (e) { /* 补齐失败不挡转换 */ }
}

/** jsx 合成节点 → list() 的 ItemSource（扁平，parent 预留嵌套/文件夹） */
export function normalizeCompNode (c) {
  const folderPath = (c && c.folderPath) || ''
  const depth = typeof (c && c.depth) === 'number'
    ? c.depth
    : (folderPath ? String(folderPath).split('/').filter(Boolean).length : 0)
  return {
    id: 'comp:' + (c && (c.index != null ? c.index : c.id)) + ':' + (c && c.name),
    kind: 'comp',
    type: (c && c.type) || 'composition',
    index: Number(c && c.index) || 0,
    name: String((c && c.name) || ''),
    width: Number(c && c.width) || 0,
    height: Number(c && c.height) || 0,
    fps: Number(c && c.fps) || 0,
    duration: Number(c && c.duration) || 0,
    frames: Number(c && c.frames) || 0,
    folderPath,
    parent: folderPath ? 'folder:' + folderPath : null,
    parentId: (c && c.parentId) || (folderPath ? 'folder:' + folderPath : null),
    depth,
    refs: (c && c.refs) || [],
    contains: (c && c.contains) || [],
    usedIn: (c && c.usedIn) || [],
    projectPath: (c && c.projectPath) || ''
  }
}

/**
 * 合成节点 → 与 file.js writeBasic 同形 item（type: 'Comp'，转换前渲序列）
 * basic/options 结构与 PNGs 一致；fileList 占位空数组，由转换链路渲序列填充。
 */
export function toCompItem (comp, optionsOverride) {
  const node = comp && comp.id ? comp : normalizeCompNode(comp)
  const globalSetting = readGlobalSetting()
  const temp = {}
  temp.basic = {}
  temp.options = _.cloneDeep(globalSetting.options || {})
  const globalSettingsSnapshot = {
    sizeLimit: _.cloneDeep(temp.options.sizeLimit),
    quality: _.cloneDeep(temp.options.quality),
    frameRemap: _.cloneDeep(temp.options.frameRemap)
  }
  if (optionsOverride && typeof optionsOverride === 'object') {
    // 只覆盖传入键，避免把整个 options 引用共享出去
    _.each(optionsOverride, function (v, k) {
      temp.options[k] = v
    })
  }
  temp.basic.type = 'Comp'
  temp.basic.compIndex = node.index
  temp.basic.compName = String(node.name || '').replace(/^[\s\u3000]+|[\s\u3000]+$/g, '')
  temp.basic.fileList = []
  temp.basic.thumbPath = ''
  temp.basic.globalSettingsSnapshot = globalSettingsSnapshot
  temp.basic.compFps = Number(node.fps) || 0
  temp.basic.compWidth = Number(node.width) || 0
  temp.basic.compHeight = Number(node.height) || 0
  temp.basic.folderPath = String(node.folderPath || '').replace(/^\/+|\/+$/g, '')

  // 输出名属于单项任务，不能继承全局缓存里的其他任务名。
  // 只有调用者明确传入的非空名称可覆盖合成名；后缀仍沿用全局设置。
  if (!(optionsOverride && optionsOverride.outputName)) {
    temp.options.outputName = buildInitialOutputName(node.name, temp.options)
  }

  const projectPath = node.projectPath || ''
  // 真实工程目录；未保存工程没有 projectPath，绝不能编造 ae-comp 假路径
  let address = ''
  if (projectPath) {
    try {
      address = path.dirname(projectPath)
    } catch (e) {
      address = ''
    }
  }
  // 与 file.js 非 PNGs 分支一致：inputPath = 目录 + '/' + 名（无扩展）
  temp.basic.inputPath = address ? (address + '/' + node.name) : node.name
  temp.basic.projectPath = projectPath
  // 原目录由 CEP 注入适配决定；共享 outputPath 仅展开 {srcPath}/{parent}/{date} 等变量。
  temp.basic.outputBasePath = compOutputBasePath(projectPath, temp.basic.compName)
  // 帧数：渲染进度分母（0.15–0.38）
  temp.basic.frameCount = Number(node.frames) || 0
  // CEP：帧率默认跟合成（可在输出设置改）
  if (temp.basic.compFps > 0) {
    temp.options.frameRate = Math.round(temp.basic.compFps * 100) / 100
  }
  // 桌面与 CEP 共用 outputTo；空模板的历史配置由 resolveOutputPath 回退源目录。
  // 输出路径与 tokenizeName / outputPath 同函数展开
  temp.basic.outputPath = resolveOutputPath(temp, temp.options)
  return temp
}

/**
 * 渲染阶段 schedule 映射：0.15–0.38（绝不能超过 analysing 0.4）
 */
const RENDER_SCHEDULE_START = 0.15
const RENDER_SCHEDULE_END = 0.38

function renderScheduleOf (done, total) {
  const d = Number(done) || 0
  const t = Number(total) || 0
  if (t <= 0) { return RENDER_SCHEDULE_START }
  const ratio = Math.max(0, Math.min(1, d / t))
  return RENDER_SCHEDULE_START + (RENDER_SCHEDULE_END - RENDER_SCHEDULE_START) * ratio
}

function localeOf (opts) {
  return (opts && opts.locale) || {}
}

/** 弹窗文案（三语）按 JSX 需要的键收拢，避免把整个 locale 对象传过去 */
function seqModeLocale (opts) {
  const loc = localeOf(opts)
  return {
    title: loc.seqModeTitle || '',
    body: loc.seqModeBody || '',
    bodyIncomplete: loc.seqModeBodyIncomplete || '',
    rerender: loc.seqModeRerender || '',
    reuse: loc.seqModeReuse || '',
    cancel: loc.seqModeCancel || ''
  }
}

/** 渲染进度 → store.editProcess（或 onProgress）；失败 schedule:-1 与 action.js 一致 */
function emitRenderProgress (item, opts, payload) {
  const loc = localeOf(opts)
  const phase = (payload && payload.phase) || 'progress'
  let text
  let schedule
  // 宿主渲染失败时若能带出引擎侧报错（message/error/reason），作为 hover 原因展示
  let detail = ''
  if (phase === 'error') {
    text = loc.convertFail || 'Failed'
    schedule = -1
    const reason = payload && (payload.message || payload.error || payload.reason)
    if (reason) {
      detail = String(reason).replace(/\r/g, '').trim()
      if (detail.length > 600) { detail = '…' + detail.slice(detail.length - 600) }
    }
  } else if (phase === 'done') {
    text = (loc.renderingComp || 'Rendering composition') + '...'
    schedule = RENDER_SCHEDULE_END
  } else {
    const done = payload && payload.done
    const total = payload && payload.total
    const label = loc.renderingComp || 'Rendering composition'
    text = (done != null && total) ? (label + ' ' + done + '/' + total + '...') : (label + '...')
    schedule = (phase === 'start')
      ? RENDER_SCHEDULE_START
      : renderScheduleOf(payload && payload.done, payload && payload.total)
  }
  const frame = { text: text, schedule: schedule, phase: phase }
  if (opts && typeof opts.onProgress === 'function') {
    try { opts.onProgress(frame) } catch (e) { /* progress 失败不挡转换 */ }
  }
  if (opts && opts.store && item && item.index != null) {
    try {
      opts.store.dispatch('editProcess', {
        index: item.index,
        text: text,
        detail: detail,
        schedule: schedule
      })
    } catch (e2) { /* ignore */ }
  }
  return frame
}

const RENDER_EVENT = 'isparta.render.progress'

/** 事件 data → payload（兼容 CEP event 对象 / 字符串） */
function parseRenderEventData (ev) {
  if (!ev) { return null }
  const raw = (typeof ev === 'string') ? ev : (ev.data != null ? ev.data : '')
  if (!raw) { return null }
  try {
    return typeof raw === 'object' ? raw : JSON.parse(raw)
  } catch (e) {
    return null
  }
}

/**
 * 预筛：输出目录内「属于本合成」的 PNG 帧数（同步、只读）。
 * 口径与 JSX ispartaCountFrames / ispartaCollectPngs 对齐；宁多勿漏——
 * 只用于判断「是否值得弹一次窗」，真正判定仍以 JSX 为准。
 */
function countExistingFrames (outDir, name) {
  try {
    if (!fs || typeof fs.readdirSync !== 'function') { return 0 }
    const safeName = String(name || '').replace(/["' /\\:*?<>|]/g, '_')
    const names = fs.readdirSync(outDir)
    let n = 0
    for (let i = 0; i < names.length; i++) {
      const f = String(names[i] || '')
      const isPng = /\.png$/i.test(f) || /^\S+\.png\d+$/i.test(f)
      if (!isPng) { continue }
      if (/^frame/i.test(f)) { n++; continue }
      if (safeName && f.indexOf(safeName + '_') === 0) { n++; continue }
      if (safeName && f.indexOf(safeName + '.') === 0) { n++; }
    }
    return n
  } catch (e) { return 0 }
}

/**
 * 「复用现有帧」路径：不清理、不渲染，直接收集输出目录现有 PNG 填 fileList。
 * 进度按 done 收尾（复用无渲染过程，故不发 start/轮询）。
 */
function reuseExistingFrames (item, opts, outDir, name) {
  const basic = (item && item.basic) || {}
  const folder = outDir
  return Promise.resolve()
    .then(() => evalJson('ispartaListPngs(' + JSON.stringify(folder) + ',' + JSON.stringify(name) + ')'))
    .catch(() => null)
    .then((listRes) => {
      let files = []
      if (listRes && listRes.ok && listRes.files && listRes.files.length) {
        files = listRes.files.slice()
      } else if (fs && typeof fs.readdirSync === 'function') {
        try {
          files = fs.readdirSync(folder)
            .filter((n) => /\.png$/i.test(n) || /^\S+\.png\d+$/i.test(n))
            .filter((n) => isCompFrameName(n, name))
            .map((n) => folder + (String(folder).slice(-1) === '/' ? '' : '/') + n)
        } catch (e) { files = [] }
      }
      if (!files.length) {
        logCompSequence('error', '复用失败：宿主没有返回可用 PNG 帧', {
          compName: name,
          outDir: folder,
          hostResult: listRes || null
        })
        throw new Error('no PNG frames to reuse for comp: ' + name)
      }
      logCompSequence('info', '复用现有帧', {
        compName: name,
        outDir: folder,
        frameCount: files.length,
        firstFrame: files[0],
        lastFrame: files[files.length - 1],
        hostCount: listRes && listRes.count
      })
      basic.fileList = files
      if (!basic.sourceFile) { basic.sourceFile = files[0] }
      emitRenderProgress(item, opts, {
        phase: 'done',
        done: files.length,
        total: files.length
      })
      return item
    })
}

function isCompFrameName (fileName, compName) {
  const name = String(fileName || '')
  const base = String(compName || '').replace(/["' /\\:*?<>|]/g, '_')
  return /^frame/i.test(name) || (base && (name.indexOf(base + '_') === 0 || name.indexOf(base + '.') === 0))
}

/**
 * 转换前渲 PNG 序列并填 fileList（fileNameList）。
 * 路径变量 {srcName} 始终取合成名；fileList 只作输入帧，不改源目录。
 * opts: { store, locale, onProgress } — 绑定 jsx 渲染进度事件，结束/失败解绑。
 */
export function prepareCompSequence (item, opts) {
  const basic = (item && item.basic) || {}
  if (basic.type !== 'Comp') {
    return Promise.resolve(item)
  }
  fillMissingGlobalSizeAndQuality(item)
  if (basic.fileList && basic.fileList.length) {
    return Promise.resolve(item)
  }
  // 与 list() 同一通道：ispartaCS 可选，缺省时 evalJson 会回退 cep.evalScript
  // （禁止只认 ispartaCS，否则转换报 AE host unavailable 而列表却正常）
  const host = cs()
  const idx = Number(basic.compIndex)
  const name = basic.compName || ''
  // 序列帧目录默认放在工程旁的合成名目录，不能跟随用户选择的最终动画输出目录。
  // 每任务可用 seqDirTemplate（变量模板，与产物 outputTo 对称）覆盖；该字段只决定
  // 「中间帧渲染位置」，与 outputPath（最终动画产物）完全分离，避免混淆。
  // 模板为空 → 回退 compOutputBasePath 既有默认，老任务行为不变。
  // 未保存工程时退回应用临时目录。
  // 尾空格会另建「闪闪 」目录且 AE 写不进 → 统一 trim（jsx 侧再 trim 一次）
  const seqDirCustom = resolveSeqDir(item)
  const outDirRaw = seqDirCustom || basic.outputBasePath ||
    (basic.tmpDir || basic.tmpOutputDir) ||
    ('ae-comp-tmp-' + (idx != null ? idx : 'x'))
  const outDir = String(outDirRaw).replace(/^[\s\u3000]+|[\s\u3000]+$/g, '')
  try {
    if (fs && typeof fs.ensureDirSync === 'function') {
      fs.ensureDirSync(outDir)
    }
  } catch (e) { /* ensure 失败交由 jsx 报错 */ }

  const location = outDir + (String(outDir).slice(-1) === '/' ? '' : (path.sep || '/'))
  const expectedFrames = Number(basic.frameCount) || 0

  // —— 序列帧模式判定（渲前）：输出目录已有本合成帧时，弹 JSX ScriptUI 三选 ——
  // 面板侧只做同步预筛（零延迟，宁多勿漏）；真正判定 + 弹窗在 JSX ispartaAskSequenceMode
  // （与 ispartaCollectPngs 同口径，无帧时立即返回 rerender、不弹窗）。
  // rerender → 落回下方原流程；reuse → 跳过清理与渲染，直接用现有帧；cancel → 中止本次任务。
  if (!(opts && opts.__skipSeqAsk) && countExistingFrames(outDir, name) > 0) {
    const existingBeforeAsk = countExistingFrames(outDir, name)
    logCompSequence('info', '发现可复用帧，准备询问操作', {
      compName: name,
      compIndex: idx,
      outDir: outDir,
      existingFrames: existingBeforeAsk,
      expectedFrames: expectedFrames
    })
    const askScript = 'ispartaAskSequenceMode(' + JSON.stringify({
      location: outDir,
      baseName: name,
      compName: name,
      expected: expectedFrames,
      loc: seqModeLocale(opts)
    }) + ')'
    return evalJson(askScript)
      .catch(function (err) {
        logCompSequence('warn', '序列帧询问脚本调用失败，将继续尝试重渲', {
          compName: name,
          outDir: outDir,
          error: String(err && err.stack || err)
        })
        return null
      })
      .then((ask) => {
        // JSX 询问失败/无结果：按原行为重渲，绝不因询问环节阻断导出
        const mode = (ask && ask.ok && ask.mode) || 'rerender'
        logCompSequence(mode === 'cancel' ? 'warn' : 'info', '序列帧询问结果', {
          compName: name,
          mode: mode,
          hasExisting: ask && ask.hasExisting,
          existingFrames: ask && ask.existing,
          expectedFrames: ask && ask.expected,
          hostError: ask && ask.ok === false ? ask.error : undefined
        })
        if (mode === 'cancel') {
          const err = new Error(localeOf(opts).seqModeCancel || 'cancelled')
          err.cancelled = true
          throw err
        }
        if (mode === 'reuse') {
          return reuseExistingFrames(item, opts, outDir, name)
        }
        return prepareCompSequence(item, Object.assign({}, opts, { __skipSeqAsk: true }))
      })
  }

  // 覆盖策略：渲前清掉 frame* + 合成名_*，避免新旧序列帧混用（aerender / renderQueue 一致）
  // 仅「重新渲染」路径执行；reuse 已在上方提前返回，不会走到这里删帧
  try {
    if (fs && typeof fs.readdirSync === 'function' && typeof fs.remove === 'function') {
      const safeName = String(name || '').replace(/["' /\\:*?<>|]/g, '_')
      const olds = fs.readdirSync(outDir)
      let removed = 0
      for (let oi = 0; oi < olds.length; oi++) {
        const n = String(olds[oi] || '')
        const hitFrame = /^frame/i.test(n)
        const hitName = !!safeName && (n.indexOf(safeName + '_') === 0 || n.indexOf(safeName + '.') === 0)
        if (hitFrame || hitName) {
          try { fs.remove(path.join(outDir, n)); removed++ } catch (eDel) { /* ignore */ }
        }
      }
      logCompSequence('info', '重渲前清理旧帧', {
        compName: name,
        outDir: outDir,
        matchedFiles: removed
      })
    }
  } catch (eClean) { /* ignore */ }

  // 同一输出目录只允许一个导出在跑：防双任务同时渲出「闪闪」和「闪闪 」两套帧
  const exportKey = String(outDir).toLowerCase()
  if (!prepareCompSequence._inflight) { prepareCompSequence._inflight = {} }
  const inflight = prepareCompSequence._inflight
  if (inflight[exportKey]) {
    return Promise.reject(new Error('export already running for: ' + outDir))
  }
  inflight[exportKey] = true
  function releaseInflight () {
    try { delete inflight[exportKey] } catch (e) { inflight[exportKey] = false }
  }

  // —— 绑定 jsx 渲染进度事件（渲前/渲后/错误）；结束时解绑避免泄漏 ——
  let onRenderEvent = null
  let pollTimer = null
  let maxDone = 0
  let failed = false
  const eventToken = location

  function countPngs (folder) {
    try {
      if (fs && typeof fs.readdirSync === 'function') {
        return fs.readdirSync(folder)
          .filter(function (n) { return /\.png$/i.test(n) || /^\S+\.png\d+$/i.test(n) })
          .length
      }
    } catch (e) { /* ignore */ }
    return 0
  }

  // 轮询每 200ms 打一次盘，帧数没推进时 text / schedule 与上一帧完全相同；
  // 不拦截就会每 200ms 写一次 store.editProcess，触发整棵任务表无谓重渲染。
  // start / done / error 帧直接走 emitRenderProgress，不经这里，不会被吞。
  let lastEmitKey = null
  function applyProgress (done, total, phase) {
    if (failed) { return }
    const t = Number(total) || expectedFrames || 0
    const d = Number(done) || 0
    if (d > maxDone) { maxDone = d }
    const p = phase || 'progress'
    const emitKey = p + '|' + maxDone + '|' + t
    if (emitKey === lastEmitKey) { return }
    lastEmitKey = emitKey
    emitRenderProgress(item, opts, {
      phase: p,
      done: maxDone,
      total: t
    })
  }

  function stopPoll () {
    if (pollTimer) {
      try { clearInterval(pollTimer) } catch (e) { /* ignore */ }
      pollTimer = null
    }
  }

  function teardownProgress () {
    stopPoll()
    if (onRenderEvent) {
      try {
        if (host && typeof host.removeEventListener === 'function') {
          host.removeEventListener(RENDER_EVENT, onRenderEvent)
        }
      } catch (e2) { /* ignore */ }
      onRenderEvent = null
    }
  }

  /** 错误态置位并停轮询，避免 PNG 轮询把 schedule:-1 冲掉 */
  function failProgress (payload) {
    if (failed) { return }
    failed = true
    stopPoll()
    emitRenderProgress(item, opts, {
      phase: 'error',
      done: (payload && payload.done) || 0,
      total: (payload && payload.total) || expectedFrames || 0
    })
  }

  if (host && typeof host.addEventListener === 'function') {
    onRenderEvent = function (ev) {
      const p = parseRenderEventData(ev)
      if (!p) { return }
      // 多任务并发：compIndex 明确不匹配则忽略；compIndex 因工程增删 item 漂移时
      // JSX 会按合成名回退定位，事件里带的是真实序号 → 名字相同也认。
      const pIdxHit = p.compIndex != null && idx != null && isFinite(idx) && Number(p.compIndex) === idx
      const pNameHit = p.compIndex != null && p.compName && name && String(p.compName) === String(name)
      if (p.compIndex != null && idx != null && isFinite(idx) && !pIdxHit && !pNameHit) {
        return
      }
      if (p.token && eventToken && (p.compIndex == null || !isFinite(idx))) {
        const tok = String(p.token)
        const base = String(eventToken)
        const tokenHit = tok === base || tok.indexOf(base) === 0 || base.indexOf(tok) === 0
        if (!tokenHit) { return }
      }
      const phase = p.phase || 'progress'
      if (phase === 'error') {
        failProgress(p)
        return
      }
      applyProgress(p.done, p.total, phase)
    }
    try { host.addEventListener(RENDER_EVENT, onRenderEvent) } catch (e) { onRenderEvent = null }
  }

  // 可轮询进度：渲序列 PNG 落盘时按文件数推进 0.15–0.38
  // （renderQueue.render 阻塞 jsx，中途无法再 evalScript，只能从面板侧计数）
  try {
    if (typeof setInterval === 'function') {
      pollTimer = setInterval(function () {
        if (failed) { return }
        applyProgress(countPngs(outDir), expectedFrames, 'progress')
      }, 200)
    }
  } catch (e) { pollTimer = null }

  emitRenderProgress(item, opts, {
    phase: 'start',
    done: 0,
    total: expectedFrames
  })


  // index 可能因工程增删 item 漂移（1-based 序号）：有合成名时走带名校验的入口，
  // JSX 命中名称不符就按名回退，不再直接「composition not found at index N」。
  const script = isFinite(idx) && name
    ? 'ispartaExportPngSequenceBySpec(' + idx + ',' + JSON.stringify(name) + ',' + JSON.stringify(location) + ')'
    : isFinite(idx)
      ? 'ispartaExportPngSequenceByIndex(' + idx + ',' + JSON.stringify(location) + ')'
      : 'ispartaMatchComps(' + JSON.stringify([{ name: name }]) + ')'
  // 主路径：jsx 内 renderQueue（能出 PNG 序列）；渲完统一归一化为 合成名_序号.png。
  // （aerender 后台渲本机挂死，整条链路删除；接受 renderQueue 阻塞。）
  logCompSequence('info', '请求 AE 渲染 PNG 序列', {
    compName: name,
    compIndex: idx,
    outDir: outDir,
    expectedFrames: expectedFrames,
    script: script
  })
  return Promise.resolve()
    .then(() => evalJson(script))
    .then((res) => {
    if (!res || !res.ok) {
      logCompSequence('error', 'AE 渲染返回失败', {
        compName: name,
        compIndex: idx,
        outDir: outDir,
        hostResult: res || null
      })
      throw new Error((res && res.error) || 'export comp sequence failed')
    }
    const folder = res.folder || outDir
    const resolvedIdx = Number(res.resolvedIndex)
    if (isFinite(idx) && isFinite(resolvedIdx) && resolvedIdx !== idx) {
      logCompSequence('warn', '合成序号已漂移，已按合成名回退定位', {
        compName: name,
        storedCompIndex: idx,
        resolvedCompIndex: resolvedIdx,
        resolvedName: res.resolvedName
      })
    }
    logCompSequence('info', 'AE 渲染完成，开始收集帧', {
      compName: name,
      folder: folder,
      expectedFrames: expectedFrames,
      hostFrames: res.frames,
      dimensions: String(res.width || '?') + 'x' + String(res.height || '?'),
      renderDiagnostics: res.diag || null
    })
    // jsx ispartaListPngs 优先；退回 readdirSync
    return Promise.resolve()
      .then(() => evalJson('ispartaListPngs(' + JSON.stringify(folder) + ',' + JSON.stringify(name) + ')'))
      .catch(() => null)
      .then((listRes) => {
        let files = []
        if (listRes && listRes.ok && listRes.files && listRes.files.length) {
          files = listRes.files.slice()
        } else if (fs && typeof fs.readdirSync === 'function') {
          try {
            files = fs.readdirSync(folder)
              .filter(function (n) { return /\.png$/i.test(n) || /^\S+\.png\d+$/i.test(n) })
              .filter(function (n) { return isCompFrameName(n, name) })
              .map(function (n) {
                return folder + (String(folder).slice(-1) === '/' ? '' : '/') + n
              })
          } catch (e) { files = [] }
        }
        if (!files.length) {
          logCompSequence('error', 'AE 渲染后没有收集到 PNG 帧', {
            compName: name,
            folder: folder,
            expectedFrames: expectedFrames,
            hostResult: listRes || null,
            directoryNames: (function () {
              try { return fs.readdirSync(folder).slice(0, 20) } catch (e) { return [] }
            })()
          })
          throw new Error('no PNG frames for comp: ' + name)
        }
        if (expectedFrames > 0 && files.length !== expectedFrames) {
          const mismatch = {
            compName: name,
            expectedFrames: expectedFrames,
            collectedFrames: files.length,
            hostFrames: res.frames,
            renderDiagnostics: res.diag || null
          }
          logCompSequence('error', 'AE 合成帧数与项目树记录不一致，停止编码', mismatch)
          const mismatchMessage = locale.sizeLimitFrameCountMismatch || 'Composition frame count changed: {comp} expected {expected} frames but rendered {actual}. Refresh the composition list and try again.'
          throw new Error(mismatchMessage
            .replace('{comp}', name)
            .replace('{expected}', expectedFrames)
            .replace('{actual}', files.length))
        }
        basic.fileList = files
        logCompSequence('info', 'AE 帧收集完成', {
          compName: name,
          folder: folder,
          frameCount: files.length,
          expectedFrames: expectedFrames,
          firstFrame: files[0],
          lastFrame: files[files.length - 1]
        })
        if (!basic.sourceFile) { basic.sourceFile = files[0] }
        // 不在此覆盖 outputPath：processor 在 prepare 后统一解析
        // （模板走 resolveOutputPath；sameOutputPath 须原样保留，避免「输出到文件夹」被模板顶掉）
        emitRenderProgress(item, opts, {
          phase: 'done',
          done: files.length,
          total: files.length
        })
        return item
      })
  }).catch((err) => {
    logCompSequence('error', '合成序列准备失败', {
      compName: name,
      compIndex: idx,
      outDir: outDir,
      error: String(err && err.stack || err)
    })
    // 失败 schedule:-1，与 action.js 失败一致
    failProgress()
    return Promise.reject(err)
  }).then((ready) => {
    teardownProgress()
    releaseInflight()
    return ready
  }, (err) => {
    teardownProgress()
    releaseInflight()
    return Promise.reject(err)
  })
}

/** 剪贴板/拖拽文本 → 名称或 index 列表 */
export function parseCompPayload (text) {
  if (!text) { return [] }
  const raw = String(text).trim()
  if (!raw) { return [] }
  try {
    const parsed = JSON.parse(raw)
    if (parsed instanceof Array) { return parsed }
    if (parsed && parsed.comps instanceof Array) { return parsed.comps }
    if (parsed && parsed.names instanceof Array) { return parsed.names }
    if (parsed && (parsed.name || parsed.index != null)) { return [parsed] }
  } catch (e) { /* 非 JSON：按行/分隔符拆名称 */ }
  return raw
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

function matchAndToItems (specs, options) {
  if (!specs || !specs.length) { return Promise.resolve([]) }
  const payload = JSON.stringify(specs)
  return evalJson('ispartaMatchComps(' + payload + ')').then((res) => {
    if (!res || !res.ok) {
      throw new Error((res && res.error) || 'match comps failed')
    }
    const comps = res.comps || []
    return toItems(comps, options)
  })
}

function dataTransferText (ev) {
  const dt = ev && ev.dataTransfer
  if (!dt) { return '' }
  const types = dt.types || []
  const has = (t) => {
    for (let i = 0; i < types.length; i++) {
      if (String(types[i]).toLowerCase() === t) { return true }
    }
    return false
  }
  if (typeof dt.getData === 'function') {
    if (has(COMP_MIME)) {
      const custom = dt.getData(COMP_MIME)
      if (custom) { return custom }
    }
    if (has('text/plain')) {
      const plain = dt.getData('text/plain')
      if (plain) { return plain }
    }
    if (has('text/uri-list')) {
      const uris = dt.getData('text/uri-list')
      if (uris) { return uris }
    }
  }
  return ''
}

function clipboardText (ev) {
  const cd = ev && ev.clipboardData
  if (!cd) { return '' }
  if (typeof cd.getData === 'function') {
    const custom = cd.getData(COMP_MIME) || cd.getData('text/plain')
    if (custom) { return custom }
  }
  return ''
}

function selectedComps () {
  return evalJson('ispartaGetSelectedComps()').then((res) => {
    if (res && res.ok && res.comps) { return res.comps }
    return []
  })
}

/** ItemSource[] / 合成描述 → 与 file.js 同形 Item[] */
export function toItems (selected, options) {
  const list = selected || []
  const out = []
  for (let i = 0; i < list.length; i++) {
    out.push(toCompItem(list[i], options))
  }
  return out
}

/** 启动/刷新时读工程状态；仅异常时由 UI 提示 */
export function getProjectStatus () {
  return evalJson('ispartaGetProjectStatus()').then(function (res) {
    if (res && res.ok) {
      return res
    }
    return { ok: false, code: 'error', message: (res && res.message) || 'error' }
  }).catch(function (e) {
    return { ok: false, code: 'error', message: String(e && e.message || e) }
  })
}

export const sourceAdapter = {
  id: 'comp',
  kind: 'comp',

  /** 合成树（扁平 + parent 字段预留） */
  list () {
    if (!enabled()) { return Promise.resolve([]) }
    // 对齐 NexusSnap：getProjectTree 递归树 / getCompositions 扁平数组
    return evalJson('ispartaGetProjectTree()').then(function (tree) {
      try {
        var appLog = require('../ui-next/log').default
        appLog.core.info('bridge', 'projectTree', JSON.stringify(tree).slice(0, 240))
      } catch (e) { /* ignore */ }
      var comps = []
      function walk (nodes, folderPath, depth, parentId) {
        if (!nodes || !nodes.length) { return }
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i]
          if (!n) { continue }
          if (n.type === 'folder' || n.type === 'root') {
            var fid = 'folder:' + (n.id || n.name)
            walk(n.children, n.type === 'root' ? '' : ((folderPath ? folderPath + '/' : '') + n.name), depth + 1, fid)
          } else if (n.type === 'composition') {
            n.folderPath = folderPath
            n.depth = depth
            n.parent = parentId || null
            n.parentId = parentId || null
            comps.push(n)
          }
        }
      }
      walk(tree && tree.children, '', 0, null)
      if (comps.length) {
        // 工程树节点可能缺 projectPath：用树根/工程文件路径补齐，避免落到 ae-comp 假路径
        var treePp = (tree && tree.projectPath) || ''
        return comps.map(function (c) {
          if (!c.projectPath && treePp) { c.projectPath = treePp }
          return normalizeCompNode(c)
        })
      }
      // 回退：扁平 getCompositions
      return evalJson('ispartaGetCompositions()').then(function (list) {
        var arr = Array.isArray(list) ? list : ((list && list.comps) || [])
        return arr.map(normalizeCompNode)
      })
    })
  },

  /** 拖入合成（面板树节点 / AE 文本拖拽） */
  onDrop (ev) {
    if (!enabled()) { return Promise.resolve([]) }
    const text = dataTransferText(ev)
    const specs = parseCompPayload(text)
    if (!specs.length) {
      // 松手时无文本载荷：退回 AE 当前选中合成
      return selectedComps().then((comps) => toItems(comps))
    }
    return matchAndToItems(specs)
  },

  /** Ctrl+V 粘贴合成名 / 合成链接 */
  onPaste (ev) {
    if (!enabled()) { return Promise.resolve([]) }
    const text = clipboardText(ev)
    const specs = parseCompPayload(text)
    if (!specs.length) {
      return selectedComps().then((comps) => toItems(comps))
    }
    return matchAndToItems(specs)
  },

  /** 树勾选/匹配结果 → 同形 items */
  toItems (selected, options) {
    return toItems(selected, options)
  },

  /** 定位合成（打开查看器 + 工程面板选中） */
  openSource (item) {
    const basic = (item && item.basic) ? item.basic : item
    const idx = basic && (basic.compIndex != null ? basic.compIndex : basic.index)
    const name = basic && (basic.compName || basic.name)
    if (idx != null && isFinite(Number(idx))) {
      return evalJson('ispartaRevealCompByIndex(' + Number(idx) + ',' + JSON.stringify(String(name || '')) + ')')
    }
    return evalJson('ispartaRevealCompByName(' + JSON.stringify(String(name || '')) + ')')
  },

  /** 按 name / index 加入（jsx 解析后转 items） */
  addByIdentifiers (specs, options) {
    return matchAndToItems(specs, options)
  },

  /** 转换前渲序列并填 fileList；opts:{ store, locale, onProgress } 绑定渲染进度 */
  prepareSequence (item, opts) {
    return prepareCompSequence(item, opts)
  },

  createItem: toCompItem,
  getProjectStatus,
  COMP_MIME
}

export function getSourceAdapter () {
  return enabled() ? sourceAdapter : null
}

// 注入 host-env 注册表（Home 只认 host-env.getSourceAdapter）
// 顶部已 import registerHostSource，此处完成注册
registerHostSource({
  list: function () { return sourceAdapter.list.apply(sourceAdapter, arguments) },
  onDrop: function () { return sourceAdapter.onDrop.apply(sourceAdapter, arguments) },
  onPaste: function () { return sourceAdapter.onPaste.apply(sourceAdapter, arguments) },
  toItems: function () { return sourceAdapter.toItems.apply(sourceAdapter, arguments) },
  getProjectStatus: function () { return sourceAdapter.getProjectStatus.apply(sourceAdapter, arguments) },
  openSource: function () { return sourceAdapter.openSource.apply(sourceAdapter, arguments) },
  addByIdentifiers: function () { return sourceAdapter.addByIdentifiers.apply(sourceAdapter, arguments) },
  prepareSequence: function () { return sourceAdapter.prepareSequence.apply(sourceAdapter, arguments) },
  COMP_MIME: sourceAdapter.COMP_MIME
})

export default sourceAdapter
