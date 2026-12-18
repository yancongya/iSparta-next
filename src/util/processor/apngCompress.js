import { path, fs } from '../node-env'
import action from './action'
import appLog from '../../ui-next/log'
import { normalizePalette, isPreserveBitDepth } from '../paletteConfig'

/**
 * 子进程「静默异常退出」判据：apngquant 被 OOM-kill / 段错误 / 非零异常码退出时，
 * stdout+stderr 常同时为空，error 只有 "Command failed: ..."，既匹配不到内存关键字
 * 也没有可读原因（真机 121 帧 960² 的失败即此形态）。量化是一次可选的有损增强，
 * apngasm 母版 out.png 此刻已完整可用；应沿用 OOM 降级路径（跳过量化、保留母版、
 * 交给 sizeGate 兜体积），而不是把整条转换标红「生成失败 / 中断」。
 *
 * 严格只认「无诊断输出的进程级失败」，避免掩盖真正的编码错误：
 * - 用户取消 / 超时 → 不算，交回上层按中止处理；
 * - stderr / stdout 任一有内容 → 不算，走原有文本判据或照常抛错；
 * - signal（SIGKILL/SIGSEGV/…）或数字非零 exitCode → 算；
 * - 老桥不带 exitCode/signal 时，error 文本为 "Command failed" 也算（本次日志形态）。
 */
function isSilentAbnormalExit (err) {
  if (!err || typeof err !== 'object') return false
  if (err.cancelled || err.timedOut) return false
  if (String(err.stdout || '').trim() || String(err.stderr || '').trim()) return false
  if (err.signal) return true
  if (typeof err.exitCode === 'number' && err.exitCode !== 0) return true
  return /^\s*command failed\b/i.test(String(err.err || err.message || ''))
}

export default function (item, isLossless, store, locale, opts) {
  store.dispatch('editProcess', {
    index: item.index,
    text: locale.compressing + '...',
    schedule: 0.6
  })

  var tmpDir = item.basic.tmpDir
  // 中间产物固定 ASCII 名 out.png / out-quant.png（避免中文 outputName 让工具失败）
  var tmpFile = path.join(item.basic.tmpOutputDir, 'out.png')
  // sizeGate 重压复用同一 item / tmpDir；每轮开始重置跳过标志，避免上一轮的
  // 内存跳过状态或残留 out-quant.png 污染本轮判断。
  item.basic.apngQuantSkipped = false
  fs.ensureDirSync(tmpDir)
  if (tmpFile != item.basic.fileList[0]) {
    fs.copySync(item.basic.fileList[0], tmpFile)
  }

  item.basic.fileList[0] = tmpFile

  var gateOpts = opts && opts.markFail ? { markFail: true } : (opts && opts.markFail === false ? { markFail: false } : undefined)

	// apngquant：两条路线互斥——
	// - 色深路线：位置参数色数档位 N（实测 2.10.1 不认 --colors 标志，且 N 必须在输入文件前），
	//   绝不传 --quality；
	// - 质量路线（现状）：--quality=0-X，绝不传色数。
	var pal = normalizePalette(item.options)
	var isColors = pal.mode === 'colors'
  // 量化开关：色深路线始终量化（用户选 C 档即是选减色，C256 也是索引化）；
  // 质量路线沿用 quality.checked 开关——关掉则走无损路线。
  // 保真输出（preserveBitDepth）优先级最高：无论哪条路线都不量化、也不再跑 apngopt。
  // 【为什么不跑 apngopt】apngopt -z2 会按「能否无损塞进索引调色板」自动把
  // colorType 6→3：只要 alpha 是统一值（全不透明 / 固定半透明 / 二值透明）就降级成
  // 8-bit 索引——AE 里极常见的纯色/固定透明图层必中招。apngopt 1.4 无任何参数能保住
  // colorType=6。apngasm -kc 生成的母版 out.png 本身已是 32-bit RGBA 且帧完整，
  // 保真时直接用它即可（体积差异极小），不再经过任何可能降色的优化器。
  if (isPreserveBitDepth(item.options) || (!isColors && !item.options.quality.checked)) {
    item.basic.apngQuantSkipped = false
    return Promise.resolve(item)
  } else {
    var quantArgs = [
      item.basic.fileList[0],
      '--output',
      path.join(item.basic.tmpOutputDir, 'out-quant.png'),
      '--force',
      item.options.floyd.checked ? ('--floyd=' + item.options.floyd.value) : ''
    ]
    if (isColors) {
      // 位置参数必须在输入文件之前（实测 `N input --output` 序会段错误/误判）
      quantArgs.unshift(pal.colors)
    } else if (item.options.quality.checked) {
      quantArgs.push('--quality=0-' + item.options.quality.value)
    }
    // 量化是「可自动降级」的一步：失败先不标红任务（markFail:false），由下面
    // catch 区分「静默崩溃/OOM → 无损继续」与「真实编码错误 → 手动标失败再抛」。
    // 否则静默崩溃会先记一条红色「转换失败 / 生成失败」再被降级，日志仍显示报错。
    // quiet:true 同时抑制 CEP Console 的 4 条 command failed 刷屏。
    var quantOpts = Object.assign({}, gateOpts || {}, { markFail: false, quiet: true })
    return action.exec(action.bin('apngquant'), quantArgs, item, store, locale, quantOpts).catch((err) => {
      const detail = String(err && (err.err || err.stderr || err.message) || err)
      const oom = /out of memory|memory allocation|libpng failed/i.test(detail)
      const silentExit = oom ? false : isSilentAbnormalExit(err)
      if (!oom && !silentExit) {
        // 真实失败（带 stderr / 被取消）：补回原本由 action.exec 做的任务标红
        var failDetail = detail.replace(/\r/g, '').trim()
        if (failDetail.length > 600) { failDetail = '…' + failDetail.slice(failDetail.length - 600) }
        store.dispatch('editProcess', {
          index: item.index,
          text: (locale && locale.convertFail) || 'Failed',
          detail: failDetail,
          schedule: -1
        })
        throw err
      }
      // Keep the assembled APNG usable when quantization cannot allocate its
      // working buffers (OOM) or the child died silently (signal / abnormal exit
      // with no diagnostic output). Continue with lossless optimization; sizeGate
      // can still enforce the configured output limit and report an oversized file.
      item.basic.apngQuantSkipped = true
      appLog.warn(
        oom ? 'APNG 质量压缩内存不足，改用无损优化继续转换' : 'APNG 量化进程异常退出（无诊断输出），改用无损优化继续转换',
        detail
      )
      store.dispatch('editProcess', {
        index: item.index,
        text: locale.sizeLimitQuantMemoryFallback || '质量压缩内存不足，改用无损优化继续转换',
        schedule: 0.62
      })
      return false
    }).then(() => {
      // apngquant 的输出 out-quant.png 必须接回 apngopt 作为输入，否则 --quality
      // 只作用在一个没人读取的死文件上，最终 APNG 恒等于未量化母版 —— 用户会看到
      // quality 设 100 还是 50 输出大小完全不变。
      // 只有量化真正产物存在时才切换；内存不足跳过量化（catch 吞掉）时 out-quant.png
      // 不存在，保持指向母版 out.png，让 apngopt 走无损优化继续。
      const quantFile = path.join(item.basic.tmpOutputDir, 'out-quant.png')
      if (!item.basic.apngQuantSkipped && fs.existsSync(quantFile)) {
        item.basic.fileList[0] = quantFile
      }
      return apngopt(item, store, locale, gateOpts)
    }).then(() => {
      // 收尾把 fileList[0] 指向规范化主文件 out.png（apngopt 的输出），而非 out-quant.png：
      // 否则下游 reExportFormat / 重压复检会读到重量化中间产物，且和首轮一致（首轮由
      // apng2other 重置为 out.png），消除 sizeGate 重压时的不变式隐患
      item.basic.fileList[0] = path.join(item.basic.tmpOutputDir, 'out.png')
      return item
    })
  }
}
function apngopt (item, store, locale, opts) {
  return action.exec(action.bin('apngopt'), [
    item.basic.fileList[0],
    path.join(item.basic.tmpOutputDir, 'out.png'),
    '-z2'
  ], item, store, locale, opts)
}
