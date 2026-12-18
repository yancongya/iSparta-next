import { fs, path } from '../node-env'
import action from './action'
import { isPreserveBitDepth } from '../paletteConfig'

/**
 * 单帧 cwebp 质量参数。
 * - 保真输出（关压缩、保留源 32-bit RGBA）：`-lossless -exact`；
 *   实测 static/bin/win64/cwebp.exe 为 0.6.0/1.5.0——**不给 -lossless 即为有损 VP8**，
 *   透明区 RGB 还会被清零；`-exact` 单独给会被忽略，必须与 -lossless 同时给。
 * - 有损质量路线：`-q` 只控 RGB，alpha 平面默认 100（近无损），alpha 重的动画
 *   在 sizeGate 里把 -q 从 80 降到 1 也只缩 ~30%（真机 121 帧 960²：1.79MB→1.28MB），
 *   永远够不到目标体积。让 `-alpha_q` 随 -q 同步，重试才能真正逼近阈值。
 */
export function buildCwebpFrameArgs (quality, preserve) {
  if (preserve) {
    return ['-lossless', '-exact']
  }
  if (quality && quality.checked) {
    var q = String(quality.value)
    return ['-q', q, '-alpha_q', q]
  }
  return []
}

export default function (item, store, locale, opts) {
  store.dispatch('editProcess', {
    index: item.index,
    text: locale.outputing+' WEBP...',
    schedule: 0.8
  })

  var tmpDir = item.basic.tmpDir
  var gateOpts = opts && opts.markFail === false ? { markFail: false } : undefined
  return action.exec(action.bin('apngdis'), [
    item.basic.fileList[0]
  ], item, store, locale, gateOpts).then(() => {
    var data = fs.readFileSync(path.join(tmpDir, 'apngframe_metadata.json'), {encoding: 'utf-8'})
    var animation = JSON.parse(data)
    var frames = animation['frames']
    // 保真/有损参数统一由 buildCwebpFrameArgs 构造（见其注释：alpha_q 必须随 q 同步）
    var preserve = isPreserveBitDepth(item.options)
    var cwebpArgs = buildCwebpFrameArgs(item.options.quality, preserve)
    var promises = frames.map(function (frame) {
      var png_frame_file = path.join(tmpDir, frame['src'])
      var webp_frame_file = path.join(tmpDir, frame['src'] + '.webp')
      var frameArgs = cwebpArgs.concat([png_frame_file, '-o', webp_frame_file])
      return action.exec(action.bin('cwebp'), frameArgs, item, store, locale, gateOpts).then(() => {
        var delay = Math.round((frame['delay_num']) / (frame['delay_den']) * 1000)
        if (delay === 0) { // The specs say zero is allowed, but should be treated as 10 ms.
          delay = 10
        }
        var blend_mode = ''
        if (frame['blend_op'] === 0) {
          blend_mode = '-b'
        } else if (frame['blend_op'] === 1) {
          blend_mode = '+b'
        } else {
          throw new Error("Webp can't handle this blend operation")
        }
        return [
          '-frame',
          path.basename(webp_frame_file),
          '+' + delay + '+' + frame['x'] + '+' + frame['y'] + '+' + frame['dispose_op'] + blend_mode
        ]
      })
    })

    return Promise.all(promises).then(function (frameArgs) {
      return _flatten(frameArgs)
    })
  }).then((frameArgs) => {
    // 中间产物固定 ASCII 名 out.webp（与 index.js 的 apng2other / sizeGate 的 tmpPathFor 对齐；
    // 曾写 <outputName>.webp，中文名虽能落盘但下游按 out.webp 取，必然 ENOENT）
    return action.exec(action.bin('webpmux'), [
      ...frameArgs,
      '-loop', String(item.options.loop),
      '-o', path.join(item.basic.tmpOutputDir, 'out.webp')
    ], item, store, locale, Object.assign({ cwd: tmpDir }, gateOpts || {}))
  })
}

function _flatten (arrays) {
  return arrays.reduce(function (acc, cur) {
    return acc.concat(cur)
  }, [])
}
