/**
 * L1：CEP 桥两份源必须一致
 * 用法：node scripts/cep-bridge-sync.l1.js
 *
 * 背景（两次真实漂移，方向相反）：
 *   cep-bridge.js 有两份手抄源，角色不同——
 *     · public/lib/cep-bridge.js        生产构建的源（copy-webpack-plugin 整棵拷进 targets/cep/ui）
 *     · targets/cep/lib/cep-bridge.js   开发热更新（serve:cep 的 contentBase）用的那份
 *   2026-11-27 配置迁到用户目录：只给 public 加了 os.homedir → 开发面板的「用户目录」
 *   静默回退成临时目录（node-env 的兜底），与真实安装的面板不一致。
 *   2026-12-02 PNG 位深只读文件头：只给 targets/cep/lib 加了 fs.readHead → 发出去的
 *   面板没有它，pngBitDepth 回退整文件读取，性能优化实际没生效。
 *   更早在 2026-10-08 已手工对齐过一次（dca8020），因为没有守卫，一周内复发两次。
 *
 * 本脚本只锁一件事：两份源内容逐字节一致（行尾按 LF 归一后比较，避免行尾策略噪声）。
 * 负向对照在内存里重现上面两次漂移，确认同一比较函数真的会变红。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const PROD = 'public/lib/cep-bridge.js'
const DEV = 'targets/cep/lib/cep-bridge.js'

let passed = 0
const failures = []
/** verdict() 返回 null = 通过，返回字符串 = 失败原因（统一走函数，避免把函数对象本身当成真值） */
function ok (name, verdict) {
  let reason = null
  try { reason = verdict() } catch (e) { reason = '抛错：' + (e && e.message) }
  if (reason == null) { passed++; console.log('  PASS ' + name) } else {
    failures.push(name + ': ' + reason)
    console.log('  FAIL ' + name + '  ' + reason)
    process.exitCode = 1
  }
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const normalize = (text) => String(text).replace(/\r\n/g, '\n')

/** 返回 null 表示一致；否则返回给入看的差异描述 */
function firstDiff (a, b) {
  const la = normalize(a).split('\n')
  const lb = normalize(b).split('\n')
  const n = Math.max(la.length, lb.length)
  for (let i = 0; i < n; i++) {
    if (la[i] !== lb[i]) {
      return '第 ' + (i + 1) + ' 行起不同：' + PROD + ' = ' + JSON.stringify(la[i] == null ? '<EOF>' : la[i]) +
        ' / ' + DEV + ' = ' + JSON.stringify(lb[i] == null ? '<EOF>' : lb[i])
    }
  }
  return null
}

console.log('\n[cep-bridge-sync]')

let prod = ''
let dev = ''
try { prod = read(PROD) } catch (e) { prod = '' }
try { dev = read(DEV) } catch (e) { dev = '' }

ok('两份桥源都存在且不是空壳', () =>
  (prod.length > 1000 && dev.length > 1000)
    ? null
    : '缺文件或过短：' + PROD + ' ' + prod.length + 'B / ' + DEV + ' ' + dev.length + 'B')

ok('public/lib 与 targets/cep/lib 的 cep-bridge.js 内容一致', () =>
  firstDiff(prod, dev) === null
    ? null
    : (firstDiff(prod, dev) + ' —— 两份是手抄副本，改了一份必须同步另一份'))

/* ---------- 负向对照：在内存里重现两次历史漂移，同一比较函数必须变红 ---------- */
function stripFunction (text, name) {
  const start = text.indexOf('function ' + name + ' (')
  if (start < 0) { return text }
  let i = text.indexOf('{', start)
  let depth = 0
  for (; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') { depth--; if (depth === 0) break }
  }
  return text.slice(0, start) + text.slice(i + 1)
}

ok('负向对照①：重现 12-02 漂移（public 缺 readHead）后一致性判据变红', () => {
  const mutated = stripFunction(prod, 'readHead')
  if (mutated === prod) { return '当前 public 版没有 readHead 函数，变异未命中（本身已是漂移态）' }
  return firstDiff(mutated, dev) === null ? '去掉 readHead 后仍被判一致' : null
})

ok('负向对照②：重现 11-27 漂移（targets 缺 homedir）后一致性判据变红', () => {
  const at = dev.indexOf('    homedir: function () {')
  if (at < 0) { return '当前 targets 版没有 os.homedir，变异未命中（本身已是漂移态）' }
  const end = dev.indexOf('},', at) + 2
  const mutated = dev.slice(0, at) + dev.slice(end).replace(/^\n/, '')
  return firstDiff(prod, mutated) === null ? '去掉 homedir 后仍被判一致' : null
})

ok('负向对照③：两份都完好时判据为绿（证明上面两条不是因为恒红才过的）', () =>
  firstDiff(prod, dev) === null ? null : '正向文件本应一致')

console.log('\ncep-bridge-sync L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
