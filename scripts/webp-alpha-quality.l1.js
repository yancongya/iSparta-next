/**
 * L1：WEBP 有损质量必须同时下传 alpha 质量（cwebp -alpha_q）守卫（纯 Node，无浏览器）
 * 用法：node scripts/webp-alpha-quality.l1.js
 *
 * 真机背景（2026-12-18，CEP「蝴蝶」121 帧 960²，体积阈值 800KB）：
 *  - apngquant 32 位进程崩溃降级无损后，sizeGate 走 WEBP 重试；bin/win64/cwebp.exe
 *    的 -q 只控制 RGB，alpha 平面默认按 100（近无损）压缩，-q 从 80 降到 1 只从
 *    1.79MB 缩到 1.28MB，重压 10 次仍超限 → 任务标红「超出大小阈值 WEBP 1.28MB」。
 *  - 实测同帧：q20 行 6.6KB/帧，q20 + alpha_q20 行 6.6KB，q1 行 15.9KB vs q1 + alpha_q1 行 3.6KB。
 *    α 重的动画只有让 alpha_q 随 q 同步下降，降质量重试才能真正逼近目标体积。
 *
 * 覆盖：
 *  - apng2webp.buildCwebpFrameArgs(quality, preserve) 纯函数参数矩阵；
 *  - apng2webp 主链路把该结果传给 cwebp（不再内联只给 -q 的旧写法）；
 *  - 负向对照：内存里改回只给 ['-q', q]，判据必须变红。
 */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ROOT = path.join(__dirname, '..')
const src = fs.readFileSync(path.join(ROOT, 'src/util/processor/apng2webp.js'), 'utf8')

let passed = 0
let failed = 0
function t (name, fn) {
  try { fn(); passed++; console.log('ok - ' + name) } catch (e) { failed++; console.error('FAIL - ' + name + ': ' + (e && e.message || e)) }
}

function loadHelper (source) {
  const stripped = source
    .replace(/^import .*$/gm, '')
    .replace(/export function /g, 'function ')
    .replace(/export default function \(/g, 'function defaultExport (')
  const ctx = { console }
  vm.createContext(ctx)
  vm.runInContext(stripped + '\n;this.buildCwebpFrameArgs = buildCwebpFrameArgs;', ctx)
  return ctx.buildCwebpFrameArgs
}

function checkArgs (args) {
  const problems = []
  const qIdx = args.indexOf('-q')
  const aIdx = args.indexOf('-alpha_q')
  if (qIdx < 0) problems.push('缺 -q')
  if (aIdx < 0) problems.push('缺 -alpha_q')
  if (qIdx >= 0 && aIdx >= 0 && args[qIdx + 1] !== args[aIdx + 1]) {
    problems.push('alpha_q 未随 q 同步：' + args.join(' '))
  }
  return problems
}

t('质量开启：-q 与 -alpha_q 同步（q20 → -q 20 -alpha_q 20）', () => {
  const build = loadHelper(src)
  const args = Array.from(build({ checked: true, value: 20 }, false))
  assert.deepStrictEqual(args, ['-q', '20', '-alpha_q', '20'])
  assert.deepStrictEqual(checkArgs(args), [])
})

t('质量开启：q80 → -alpha_q 80；q1 → -alpha_q 1', () => {
  const build = loadHelper(src)
  assert.deepStrictEqual(Array.from(build({ checked: true, value: 80 }, false)), ['-q', '80', '-alpha_q', '80'])
  assert.deepStrictEqual(Array.from(build({ checked: true, value: 1 }, false)), ['-q', '1', '-alpha_q', '1'])
})

t('质量关闭（关压缩无损路线）：不传 -q / -alpha_q', () => {
  const build = loadHelper(src)
  assert.deepStrictEqual(Array.from(build({ checked: false, value: 80 }, false)), [])
})

t('保真输出（preserve）：仍只走 -lossless -exact，不带 alpha_q', () => {
  const build = loadHelper(src)
  const args = Array.from(build({ checked: true, value: 20 }, true))
  assert.deepStrictEqual(args, ['-lossless', '-exact'])
})

t('主链路把 buildCwebpFrameArgs 结果传给 cwebp（不再内联裸 -q）', () => {
  assert(/var cwebpArgs = buildCwebpFrameArgs\(item\.options\.quality, preserve\)/.test(src),
    '未调用 buildCwebpFrameArgs')
  assert(/cwebpArgs\.concat\(\[png_frame_file, '-o', webp_frame_file\]\)/.test(src),
    'cwebp 参数未由 helper 结果拼接')
  assert(!/cwebpArgs\.push\('-q', q\)/.test(src), '仍存在只给 -q 不控 alpha 的旧写法')
})

t('负向对照：内存里改回只给 [\'-q\', q]，判据必须变红', () => {
  const mutatedSrc = src.replace(
    "return ['-q', q, '-alpha_q', q]",
    "return ['-q', q]"
  )
  assert.notStrictEqual(mutatedSrc, src, '变异未命中')
  const build = loadHelper(mutatedSrc)
  const args = build({ checked: true, value: 20 }, false)
  assert.notDeepStrictEqual(args, ['-q', '20', '-alpha_q', '20'], '旧写法不该通过参数断言')
  assert(checkArgs(args).some((p) => /alpha_q/.test(p)), '负向对照必须报缺 alpha_q')
})

console.log('\n[webp-alpha-quality] ' + passed + ' passed, ' + failed + ' failed')
if (failed) process.exitCode = 1
