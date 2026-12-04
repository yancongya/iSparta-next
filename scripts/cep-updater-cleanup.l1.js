/**
 * 守卫：CEP 更新下载的残片清扫与安装中护栏（docs/AUTO-UPDATE-CACHE.md §3 的实现依据）。
 *
 * 背景（2026-12-04 核实）：CEP 面板下载的是**不带版本号的稳定别名**
 * （isparta-next-<os>-<arch>.<ext>，CI 同名覆盖），所以不会随版本累积整包。
 * 真实残留只有两种中断残片：
 *   `<包名>.part`        下载中途 AE 被杀留下的半截文件（约 100MB）
 *   `<包名>.self-update` 安装器被杀没删掉的自更新哨兵（留着会让手动双击同一 exe 被强制静默）
 * 二者都靠 startDownload 开始前的 sweepUpdateResidue 点名删除；整包不删（失败留作重试，
 * 成功由 runInstaller 删，再下载时 unlinkSync(dest) 兜底 → 目录里最多 1 个整包）。
 *
 * 另一条护栏：安装进行中（installState.status === 'installing'）不接新下载。否则清扫会删掉
 * installer.nsh 判静默用的 `.self-update`，让安装器弹原生向导。返回值复用 UI 已认识的 busy。
 *
 * 检查：
 *  1) 两份桥源都有 sweepUpdateResidue，且只删 `.part` / `.self-update` 两种后缀；
 *  2) 清扫发生在 startDownload 内、createWriteStream 之前，且在 busy 护栏之后；
 *  3) 清扫不 readdir 扫目录、不删整包（点名删除是与桌面 pkg 通道共用 macOS 目录的前提）；
 *  4) 安装中护栏存在并返回 busy；
 *  5) 负向对照：内存里去掉清扫调用 / 护栏 / 改成删整包，同一批判据必须变红。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

const BRIDGE_DEV = 'targets/cep/lib/cep-bridge.js'
const BRIDGE_PROD = 'public/lib/cep-bridge.js'

let passed = 0
const failures = []
function ok (name, cond, detail) {
  // 判据必须是布尔值或返回布尔值的函数 —— 传函数而不调用会恒真（踩过）
  const value = typeof cond === 'function' ? cond() : cond
  if (value === true) { passed++; console.log('  PASS ' + name) } else {
    failures.push(name + (detail ? ': ' + detail : ''))
    console.log('  FAIL ' + name + (detail ? '  ' + detail : ''))
    process.exitCode = 1
  }
}

/** 取 startDownload 到 cancelDownload 之间的实现（与 update-cache-doc.l1.js 同一口径） */
function dlBody (text) {
  const start = text.indexOf('function startDownload')
  const end = text.indexOf('function cancelDownload')
  return start >= 0 && end > start ? text.slice(start, end) : ''
}

/** 取 sweepUpdateResidue 的实现（到下一个函数定义为止） */
function sweepBody (text) {
  const start = text.indexOf('function sweepUpdateResidue')
  if (start < 0) { return '' }
  const end = text.indexOf('function startDownload', start)
  return end > start ? text.slice(start, end) : text.slice(start)
}

/* ---------- 判据（正反例共用，便于负向对照喂变异文本） ---------- */
const claimsSweep = (text) => {
  const b = sweepBody(text)
  return b.length > 40 &&
    /\.part'/.test(b) &&
    /\.self-update'/.test(b) &&
    !/readdirSync/.test(b) &&
    !/unlinkSync\(dest\)/.test(b)
}
const claimsOrder = (text) => {
  const b = dlBody(text)
  const sweepAt = b.indexOf('sweepUpdateResidue(dest)')
  const writeAt = b.indexOf('createWriteStream(part)')
  return sweepAt >= 0 && writeAt > sweepAt
}
const claimsInstallGuard = (text) => {
  const b = dlBody(text)
  const guardAt = b.indexOf("installState.status === 'installing'")
  const sweepAt = b.indexOf('sweepUpdateResidue(dest)')
  return guardAt >= 0 && sweepAt > guardAt && /reason: 'busy'/.test(b)
}

console.log('\n[cep-updater-cleanup]')

const dev = read(BRIDGE_DEV)
const prod = read(BRIDGE_PROD)

/* ---------- ① 两份桥源都有清扫，且只删两种残片 ---------- */
ok('开发份桥有 sweepUpdateResidue 且只删 .part / .self-update', claimsSweep(dev),
  '缺函数、删错后缀、扫了目录或删了整包：' + BRIDGE_DEV)
ok('生产份桥同样如此（两份手抄源）', claimsSweep(prod),
  '缺函数、删错后缀、扫了目录或删了整包：' + BRIDGE_PROD)

/* ---------- ② 清扫时机：下载开始前、护栏之后 ---------- */
ok('清扫在 startDownload 内且先于 createWriteStream', claimsOrder(dev),
  'sweepUpdateResidue(dest) 缺失或排到建流之后')
ok('安装中护栏在清扫之前（先挡后清，别删掉安装器的哨兵）', claimsInstallGuard(dev),
  "缺 installState.status === 'installing' → busy，或顺序反了")

/* ---------- ③ 负向对照：内存变异必须让判据变红 ---------- */
ok('负向对照①：去掉清扫调用后「清扫时机」判据变红', () => {
  const mutated = dev.replace('      sweepUpdateResidue(dest)\n', '')
  return mutated !== dev && claimsOrder(dev) === true && claimsOrder(mutated) === false
}, '变异未命中，或去掉清扫调用后仍被判通过')

ok('负向对照②：去掉安装中护栏后「护栏」判据变红', () => {
  const mutated = dev.replace(
    /    \/\/ 安装进行中不接新下载[\s\S]*?state: dlSnapshot\(\) \}\)\n    \}\n/,
    ''
  )
  return mutated !== dev && claimsInstallGuard(dev) === true && claimsInstallGuard(mutated) === false
}, '变异未命中，或去掉护栏后仍被判通过')

ok('负向对照③：把清扫改成删整包后「只删残片」判据变红', () => {
  const mutated = dev.replace('unlinkSync(residues[i])', 'unlinkSync(dest)')
  return mutated !== dev && claimsSweep(dev) === true && claimsSweep(mutated) === false
}, '变异未命中，或清扫删整包后仍被判通过')

ok('负向对照④：让清扫 readdir 扫目录后「点名删除」判据变红', () => {
  const mutated = dev.replace(
    'var residues = [dest + \'.part\', dest + \'.self-update\']',
    'var residues = nodeFs.readdirSync(nodePath.dirname(dest))'
  )
  return mutated !== dev && claimsSweep(dev) === true && claimsSweep(mutated) === false
}, '变异未命中，或清扫扫目录后仍被判通过')

console.log('\ncep-updater-cleanup L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
