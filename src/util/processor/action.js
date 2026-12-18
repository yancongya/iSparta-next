import _ from 'lodash'
import { ipc, path, os, getProcessBridge, getFs } from '../node-env'
import { verifyTool } from './toolIntegrity'
import appLog from '../../ui-next/log'

const procEnv = getProcessBridge()
ipc.send('get-app-path')
var basePath = ''
ipc.on('got-app-path', function(path) {
  basePath = path
})

function fsSyncExists (p) {
  try {
    var f = getFs()
    if (f && typeof f.existsSync === 'function' && f.existsSync(p)) { return true }
  } catch (e) { /* fall through */ }
  try {
    if (typeof window !== 'undefined' && window.ispartaAPI && window.ispartaAPI.fs &&
      typeof window.ispartaAPI.fs.existsSync === 'function' &&
      window.ispartaAPI.fs.existsSync(p)) {
      return true
    }
  } catch (e2) { /* ignore */ }
  return false
}

/** CEP 扩展 Id（装机目录名）；getSystemPath 有时只给到 CEP\extensions */
const CEP_EXT_ID = 'io.github.isparta-next'
/** dev 模式独立 bundleId（cep-mode.js dev 建的用户级开发位） */
const CEP_EXT_ID_DEV = CEP_EXT_ID + '.dev'

/**
 * 失败原因摘要（写进 process.detail，供任务/合成树 hover 看「为什么」）。
 * 编码器的真正结论通常在 stderr 末尾；整段可能上千行，只留末尾几行并限长。
 */
function errorDetailOf (stderr, stdout, fallback) {
  var raw = String(stderr || '').trim() || String(stdout || '').trim() || String(fallback || '').trim()
  if (!raw) { return '' }
  var lines = raw.replace(/\r/g, '').split('\n')
    .map(function (line) { return line.trim() })
    .filter(function (line) { return !!line })
  var tail = lines.slice(-6).join('\n')
  return tail.length > 600 ? '…' + tail.slice(tail.length - 600) : tail
}

function toolSearchBases () {
  var bases = []
  function push (p) {
    if (!p) { return }
    var s = String(p).replace(/^file:\/+/i, '').replace(/[\\/]+$/, '')
    if (s && bases.indexOf(s) < 0) { bases.push(s) }
  }
  var bp = basePath
  if (bp) {
    bp = String(bp).replace(/^file:\/+/i, '').replace(/[\\/]+$/, '')
    push(bp)
    // getSystemPath 有时返回 …\CEP\extensions，工具在 …\extensions\<extId>\ 下
    push(path.join(bp, CEP_EXT_ID))
    // dev 位是 <extId>.dev；healExtRoot 未认出时 basePath 可能仍是容器目录，
    // 这里把 .dev 变体也列进候选，避免拼出 …\extensions\ui\bin\<pf> 少一层而 ENOENT
    push(path.join(bp, CEP_EXT_ID_DEV))
    try { push(path.join(path.dirname(bp), CEP_EXT_ID)) } catch (eP) { /* ignore */ }
    try { push(path.join(path.dirname(bp), CEP_EXT_ID_DEV)) } catch (eP) { /* ignore */ }
  }
  try {
    if (procEnv && procEnv.cwd) { push(path.join(procEnv.cwd(), 'public')) }
  } catch (eCwd) { /* ignore */ }
  return bases
}

const tmpDir = path.join(os.tmpdir(), 'iSparta')

// 校验缓存：同一候选进程内只算一次哈希（工具文件较大，避免每次 exec 都读盘）
var integrityCache = {}
function cachedVerify (cand, pf, bases) {
  if (Object.prototype.hasOwnProperty.call(integrityCache, cand)) { return integrityCache[cand] }
  var r = verifyTool(cand, pf, bases)
  integrityCache[cand] = r
  return r
}
// 供 UI / 诊断 clearing 缓存（换工具或重装后可重新校验）
export function clearIntegrityCache () { integrityCache = {} }

var integrityWarned = {}
function warnIntegrityOnce (cand, r) {
  if (integrityWarned[cand]) { return }
  integrityWarned[cand] = true
  appLog.warn('工具链完整性校验未通过：' + r.file + '（' + r.reason +
    '），仍尝试使用。可执行 docs 中的工具恢复流程。', {
    file: r.file,
    reason: r.reason,
    path: cand,
    expected: r.expected,
    actual: r.actual
  })
}

var chmodDone = false
function ensureExecutable(dir, pf) {
  if (chmodDone) {
    return
  }
  chmodDone = true
  if (pf == 'win32' || pf == 'win64') {
    return
  }
  try {
    ipc.invoke('job:execFile', 'chmod', ['-R', '+x', dir], {})
  } catch (e) {
    console.warn('chmod failed:', e)
  }
}

export default class Action {
  constructor(state) {
    
    this.state = state
    this.format(state)
  }
  format(store) {
    var selectedItem = _.filter(store.state.items, {
      isSelected: true
    })
    this.items = JSON.parse(JSON.stringify(selectedItem))
    for (var i = 0; i < this.items.length; i++) {
      var item = this.items[i]
      item.index = i
      item.basic.tmpDir = path.join(tmpDir, Math.random().toString().replace('0.', ''))
      item.basic.tmpOutputDir = item.basic.tmpDir
    }
  }

  static bin(exec) {
    var pf = getOsInfo()
    var exe = (pf == 'win32' || pf == 'win64') ? (exec + '.exe') : exec
    // 多候选：CEP 装机在 ui/bin/<pf>/；开发用 public/bin/<pf>/；也有扁平 bin/
    var bases = toolSearchBases()
    var rels = [
      ['ui', 'bin', pf],
      ['ui', 'bin'],
      ['bin', pf],
      ['bin'],
      ['public', 'bin', pf],
      ['static', 'bin', pf]
    ]
    // 记录首个存在的候选：即使完整性校验不通过也用它兜底（软校验，绝不阻断转换）
    var firstFound = ''
    // integrity 用：把候选所在副本根显式传进去，按副本匹配清单期望值
    var verifyBases = {
      cep: bases[0] || '',
      desktop: path.join(procEnv.cwd(), 'public'),
      static: path.join(procEnv.cwd(), 'static')
    }
    for (var i = 0; i < bases.length; i++) {
      for (var j = 0; j < rels.length; j++) {
        var parts = [bases[i]].concat(rels[j]).concat([exe])
        var cand = path.join.apply(path, parts)
        try {
          if (fsSyncExists(cand)) {
            if (!firstFound) { firstFound = cand }
            var vr = cachedVerify(cand, pf, verifyBases)
            if (vr.checked && !vr.ok) {
              warnIntegrityOnce(cand, vr)
              // 损坏候选跳过，优先找下一个健康副本
              continue
            }
            ensureExecutable(path.dirname(cand), pf)
            return cand
          }
        } catch (eChk) { /* next */ }
      }
    }
    // 全部候选要么不存在、要么校验失败：用首个存在的兜底，让转换继续
    if (firstFound) {
      ensureExecutable(path.dirname(firstFound), pf)
      return firstFound
    }
    // 都找不到：返回最可能的装机路径，让 ENOENT 带出真实查找位置
    var firstBase = bases[0] || ''
    var fallbackBase = firstBase
      ? path.join(firstBase, 'ui', 'bin', pf)
      : path.join(procEnv.cwd(), 'public', 'bin', pf)
    ensureExecutable(fallbackBase, pf)
    return path.join(fallbackBase, exe)
  }
  // add 0 to num
  static pad(num, n) {
    var len = num.toString().length
    while (len < n) {
      num = '0' + num
      len++
    }
    return num
  }
  static exec(command, args, item, store, locale, options) {
    // 默认 30min 超时：大动画下工具挂死时进度会永久停住
    var execOptions = {
      maxBuffer: 1024 * 1024 * 64,
      timeout: (options && options.timeout) || 30 * 60 * 1000
    }
    if (options && options.cwd) {
      execOptions.cwd = options.cwd
    }
    var cleanArgs = args.filter(function(a) {
      return a !== '' && a !== null && a !== undefined
    })
    return ipc.invoke('job:execFile', command, cleanArgs, execOptions).then(function(result) {
      if (!result || !result.ok) {
        // quiet：调用方自己会兜底/记录失败（如 apngquant 静默崩溃转无损降级），
        // 不往 CEP Console 刷 command failed / stdout / stderr 四条警告。
        if (!(options && options.quiet)) {
          console.warn('command failed:', command, cleanArgs)
          console.warn('stdout:', result && result.stdout)
          console.warn('stderr:', result && result.stderr)
          console.warn(result && result.error)
        }
        // 子进程真正的失败原因常在 stderr；只抛 error.message 会把它丢掉，
        // CEP 日志最终只能显示「Command failed: ...」而无法定位 APNG 编码问题。
        var outputDetails = []
        if (result && result.stderr) { outputDetails.push('stderr: ' + String(result.stderr).trim().slice(-4000)) }
        if (result && result.stdout) { outputDetails.push('stdout: ' + String(result.stdout).trim().slice(-2000)) }
        var errorText = String((result && result.error) || 'command failed')
        // stdout/stderr 全空时把退出码/信号写进可读文本，否则日志只剩「Command failed」
        // 无法区分 OOM-kill（signal=SIGKILL / exitCode 异常）与一般编码错误。
        if (result && (result.exitCode != null || result.signal)) {
          outputDetails.push('exit: ' + JSON.stringify({ code: result.exitCode == null ? null : result.exitCode, signal: result.signal || null }))
        }
        if (outputDetails.length) { errorText += '\n' + outputDetails.join('\n') }
        // silent：探测性命令（如 webpmux 取帧到末尾）的预期失败，不写 convertFail、不解锁
        // markFail:false：网关阈值重压的子步骤失败由调用方吞掉并重试，不把任务标红「生成失败」
        if (!(options && options.silent) && !(options && options.markFail === false)) {
          var cancelled = !!(result && result.cancelled)
          store.dispatch('editProcess', {
            index: item.index,
            text: cancelled
              ? (locale.noticeConvertAborted || 'Conversion aborted')
              : locale.convertFail,
            // 只说「生成失败」无法定位；带上 stderr 末尾作为可读原因（中止除外）
            detail: cancelled ? '' : errorDetailOf(result && result.stderr, result && result.stdout, result && result.error),
            schedule: -1
          })
        }
        // 不在此 setLock(false)：多任务批处理中单条命令失败会误开锁；由 processor 统一收口
        return Promise.reject({
          command: command,
          args: cleanArgs,
          cancelled: !!(result && result.cancelled),
          timedOut: !!(result && result.timedOut),
          exitCode: result && result.exitCode,
          signal: result && result.signal,
          err: errorText,
          stdout: result && result.stdout,
          stderr: result && result.stderr
        })
      }
      return {
        command: command,
        args: cleanArgs
      }
    })
  }
}

function getOsInfo() {
  var _pf = navigator.platform
  var appVer = navigator.userAgent
  var _bit = ''
  if (_pf == 'Win32' || _pf == 'Windows') {
    if (appVer.indexOf('WOW64') > -1 || appVer.indexOf('Win64') > -1) {
      _bit = 'win64'
    } else {
      _bit = 'win32'
    }
    return _bit
  }
  if (_pf.indexOf('Mac') != -1) {
    return 'mac'
  } else if (_pf == 'X11') {
    return 'unix'
  } else if (String(_pf).indexOf('Linux') > -1) {
    return 'linux'
  } else {
    return 'unknown'
  }
}
