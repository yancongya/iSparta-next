// L1 回归：apngquant 静默异常退出必须降级为无损母版，而不是把整条转换标红中断。
//
// 真机背景（2026-12-18，CEP 121 帧 960x960）：apngquant 子进程被系统/OOM 或
// 段错误终止时 stdout+stderr 全空、error 仅 "Command failed: ..."，旧 catch 的
// /out of memory|.../ 判据匹配不到 → throw → 任务「生成失败 / 转换中断」。
//
// 覆盖三处修改：
//  P0 apngCompress：静默失败（signal / 数字非零 exitCode / Command failed 且无输出）
//     与 OOM 一样走 apngQuantSkipped 降级；有诊断输出或 cancelled 的真实失败照常抛。
//  P2 execFile 三端（background.js / cep-bridge 两份源 / action.js）透传 exitCode/signal。
//  P1 并发帧数权重取 fileList.length 与 basic.frameCount 较大者（CEP 渲染前 fileList 为空）。
//
// 不启动真实工具链；沙箱跑 apngCompress，源码文本正则查三端透传。负向对照全程内存变异，
// 不读 git show HEAD（见 AGENTS.md §1.2）。
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8')
const stripAll = (src) => src
  .replace(/^import .*$/gm, '')
  .replace(/^export const /gm, 'const ')
  .replace(/^export function /gm, 'function ')
  .replace(/^export default function \(/gm, 'function apngCompress (')
  .replace(/^export default /gm, '')
  .replace(/^export /gm, '')

const TMP = '/tmp/isparta-quant-silent'
const OUT = path.posix.join(TMP, 'out.png')
const QUANT = path.posix.join(TMP, 'out-quant.png')

let quantThrow = null
const calls = []
const exec = (bin, args, item, store, locale, options) => {
  calls.push({ bin, args: args.slice(), options: options || null })
  if (bin === 'apngquant' && quantThrow) {
    const e = quantThrow
    quantThrow = null
    return Promise.reject(e)
  }
  return Promise.resolve({ command: bin })
}

function makeCtx (source) {
  calls.length = 0
  quantThrow = null
  const paletteSrc = stripAll(read('../src/util/paletteConfig.js'))
  const warns = []
  const dispatches = []
  const ctx = {
    path: { join: (...a) => path.posix.join(...a) },
    fs: { ensureDirSync: () => {}, copySync: () => {}, existsSync: (p) => p === OUT },
    action: { bin: (n) => n, exec },
    appLog: { warn: (m, d) => warns.push({ m, d }) },
    store: { dispatch: (type, payload) => dispatches.push({ type, payload }) },
    console
  }
  ctx.locale = { compressing: 'compressing', sizeLimitQuantMemoryFallback: 'fallback', convertFail: 'Failed' }
  vm.createContext(ctx)
  vm.runInContext(paletteSrc + '\n' + source + '\n;this.apngCompress = apngCompress;', ctx)
  ctx._warns = warns
  ctx._dispatches = dispatches
  return ctx
}

function makeItem () {
  return {
    index: 1,
    basic: { tmpDir: TMP, tmpOutputDir: TMP, fileList: [OUT + '-source'] },
    options: { quality: { checked: true, value: 80 }, floyd: { checked: true, value: 0.35 } }
  }
}

let passed = 0
let failed = 0
function t (name, fn) {
  try { fn(); passed++; console.log('ok - ' + name) } catch (e) { failed++; console.error('FAIL - ' + name + ': ' + (e && e.message || e)) }
}
async function ta (name, fn) {
  try { await fn(); passed++; console.log('ok - ' + name) } catch (e) { failed++; console.error('FAIL - ' + name + ': ' + (e && e.message || e)) }
}

const COMPRESS = stripAll(read('../src/util/processor/apngCompress.js'))

async function run () {
  // ---------- P0：静默失败降级 ----------
  const cases = [
    ['signal=SIGKILL 空输出', { err: 'Command failed: apngquant', signal: 'SIGKILL', stdout: '', stderr: '' }],
    ['数字非零 exitCode 空输出', { err: 'Command failed: apngquant', exitCode: 3221225477, stdout: '', stderr: '' }],
    ['老桥无 code/signal 仅 Command failed', { err: 'Command failed: C:\\...\\apngquant.exe out.png\n' }],
    ['纯文本 Command failed（message）', { message: 'Command failed: apngquant' }]
  ]
  for (const [name, err] of cases) {
    await ta('静默失败 -> 降级继续：' + name, async () => {
      const ctx = makeCtx(COMPRESS)
      const item = makeItem()
      quantThrow = err
      await ctx.apngCompress(item, 0, ctx.store, ctx.locale)
      assert.strictEqual(item.basic.apngQuantSkipped, true, '必须置跳过标志')
      const o = calls.find((c) => c.bin === 'apngopt')
      assert(o, '必须继续走 apngopt 无损优化')
      assert.strictEqual(o.args[0], OUT, '必须用母版 out.png，不得用残留量化文件')
      assert.strictEqual(item.basic.fileList[0], OUT, '收尾指回母版')
      const qCall = calls.find((c) => c.bin === 'apngquant')
      assert(qCall && qCall.options && qCall.options.markFail === false, 'apngquant 须 markFail:false（失败先不标红任务）')
      assert(qCall.options.quiet === true, 'apngquant 须 quiet:true（不刷 CEP Console 警告）')
      const failDispatch = ctx._dispatches.find((d) => d.payload && d.payload.schedule === -1)
      assert(!failDispatch, '静默崩溃降级不得留下 schedule:-1 的「转换失败」标红')
    })
  }

  await ta('OOM 文本仍按原判据降级（回归不破）', async () => {
    const ctx = makeCtx(COMPRESS)
    const item = makeItem()
    quantThrow = { err: 'libpng failed: out of memory' }
    await ctx.apngCompress(item, 0, ctx.store, ctx.locale)
    assert.strictEqual(item.basic.apngQuantSkipped, true)
  })

  await ta('有 stderr 的真实编码错误 -> 仍然抛出（不掩盖真错）', async () => {
    const ctx = makeCtx(COMPRESS)
    const item = makeItem()
    quantThrow = { err: 'Command failed: apngquant', stderr: 'error: invalid quantizer config' }
    let threw = false
    try { await ctx.apngCompress(item, 0, ctx.store, ctx.locale) } catch (e) { threw = true }
    assert.strictEqual(threw, true, '带诊断输出的失败必须抛出')
    assert.strictEqual(item.basic.apngQuantSkipped, false)
    const failDispatch = ctx._dispatches.find((d) => d.payload && d.payload.schedule === -1)
    assert(failDispatch, '真实失败必须补回 schedule:-1 的任务标红（markFail:false 由这里接管）')
    assert(/convertFail|Failed/.test(String(failDispatch.payload.text)), '标红文案应为 convertFail')
  })

  await ta('cancelled 中止 -> 仍然抛出（不伪装成功）', async () => {
    const ctx = makeCtx(COMPRESS)
    const item = makeItem()
    quantThrow = { err: 'Command failed: apngquant', cancelled: true }
    let threw = false
    try { await ctx.apngCompress(item, 0, ctx.store, ctx.locale) } catch (e) { threw = true }
    assert.strictEqual(threw, true, 'cancelled 必须抛出交回中止处理')
  })

  // ---------- 负向对照①：把 isSilentAbnormalExit 改回空实现，静默失败应重新抛出 ----------
  await ta('负向对照①：判据改回恒 false 后，SIGKILL 静默失败必须重新变红', async () => {
    const mutated = COMPRESS.replace(
      'function isSilentAbnormalExit (err) {',
      'function isSilentAbnormalExit (err) { return false; // MUTANT'
    )
    assert.notStrictEqual(mutated, COMPRESS, '变异未命中（函数名漂移？）')
    const ctx = makeCtx(mutated)
    const item = makeItem()
    quantThrow = { err: 'Command failed: apngquant', signal: 'SIGKILL', stdout: '', stderr: '' }
    let threw = false
    try { await ctx.apngCompress(item, 0, ctx.store, ctx.locale) } catch (e) { threw = true }
    assert.strictEqual(threw, true, '旧写法下静默失败应抛出（守卫判据有效）')
  })

  // ---------- 干净降级：apngquant 失败先不标红（markFail:false）且不刷 console（quiet:true） ----------
  await ta('负向对照④：去掉 markFail:false + quiet:true 后干净降级判据变红', async () => {
    const mutated = COMPRESS.replace('{ markFail: false, quiet: true }', '{}')
    assert.notStrictEqual(mutated, COMPRESS, '变异未命中')
    const ctx = makeCtx(mutated)
    const item = makeItem()
    quantThrow = { err: 'Command failed: apngquant', exitCode: 3221225477, stdout: '', stderr: '' }
    await ctx.apngCompress(item, 0, ctx.store, ctx.locale)
    const qCall = calls.find((c) => c.bin === 'apngquant')
    const clean = qCall && qCall.options && qCall.options.markFail === false && qCall.options.quiet === true
    assert.strictEqual(clean, false, '旧写法不应满足干净降级条件（否则守卫判据无效）')
  })

  t('action.exec 支持 quiet：失败不在 CEP Console 刷 4 条 command failed 警告', () => {
    const a = read('../src/util/processor/action.js')
    assert(/if \(!\(options && options\.quiet\)\) \{/.test(a), 'action.exec 未按 quiet 跳过 console.warn')
    const mutated = a.replace('if (!(options && options.quiet)) {', 'if (true) {')
    assert.notStrictEqual(mutated, a, '变异未命中')
    assert.strictEqual(/if \(!\(options && options\.quiet\)\) \{/.test(mutated), false, '变异后仍匹配，判据失效')
  })

  // ---------- P2：exitCode / signal 三端透传 ----------
  const bg = read('../src/background.js')
  const bridgeProd = read('../public/lib/cep-bridge.js')
  const bridgeDev = read('../targets/cep/lib/cep-bridge.js')
  const action = read('../src/util/processor/action.js')

  t('P2 桌面 background.js 透传 exitCode/signal', () => {
    assert(/exitCode:\s*\(typeof err\.code === 'number'\)/.test(bg), '桌面失败分支缺 exitCode')
    assert(/signal:\s*err\.signal \|\| null/.test(bg), '桌面失败分支缺 signal')
  })
  t('P2 CEP 桥两份源都透传 exitCode/signal 且内容一致', () => {
    assert.strictEqual(bridgeProd.replace(/\r\n/g, '\n'), bridgeDev.replace(/\r\n/g, '\n'), '两份桥源漂移')
    assert(/exitCode:\s*\(typeof \(err && err\.code\) === 'number'\)/.test(bridgeProd), 'CEP 失败分支缺 exitCode')
    assert(/signal:\s*\(err && err\.signal\) \|\| null/.test(bridgeProd), 'CEP 失败分支缺 signal')
  })
  t('P2 action.js 把 exitCode/signal 带进 reject 对象', () => {
    assert(/exitCode:\s*result && result\.exitCode/.test(action), 'reject 缺 exitCode')
    assert(/signal:\s*result && result\.signal/.test(action), 'reject 缺 signal')
  })

  // ---------- 负向对照②：抹掉桌面 exitCode 透传，判据必须变红 ----------
  t('负向对照②：删掉桌面 exitCode 字段后 P2 判据变红', () => {
    const mutated = bg.replace(/exitCode:\s*\(typeof err\.code === 'number'\) \? err\.code : null,\n/, '')
    assert.notStrictEqual(mutated, bg, '变异未命中')
    assert.strictEqual(/exitCode:\s*\(typeof err\.code === 'number'\)/.test(mutated), false, '变异后仍匹配，判据失效')
  })

  // ---------- P1：并发帧数权重 ----------
  const procIdx = read('../src/util/processor/index.js')
  t('P1 帧数权重取 fileList.length 与 frameCount 较大者', () => {
    assert(/Math\.max\(listLen, declared\)/.test(procIdx), '帧数权重未取两者较大值')
    assert(/Number\(b\.frameCount\)/.test(procIdx), '未读取 basic.frameCount')
  })
  t('负向对照③：改回只数 fileList 后 P1 判据变红', () => {
    const mutated = procIdx.replace('return Math.max(listLen, declared)', 'return listLen')
    assert.notStrictEqual(mutated, procIdx, '变异未命中')
    assert.strictEqual(/Math\.max\(listLen, declared\)/.test(mutated), false, '变异后仍匹配，判据失效')
  })

  console.log('\nquant-silent-failure L1: ' + passed + ' passed / ' + failed + ' failed')
  if (failed) { process.exitCode = 1 }
}

run().catch((e) => { console.error(e); process.exitCode = 1 })
