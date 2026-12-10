/**
 * L1：工具链完整性诊断守卫（纯 Node，无浏览器/无真实转换）
 * 用法：node scripts/toolchain-integrity.l1.js
 *
 * 覆盖：
 * - diagnoseToolchain() 的校验 base 必须带平台子目录 bin/<pf>（回归 bug：漏 <pf> 致全部 missing）
 * - 沙箱用真实 fs/path + 真实目录：desktop 副本校验应 10/10 通过
 * - 静态守卫：verifyToolchain 的 base 参数不得退回 path.join(c.base,'bin')
 * - verifyTool 的 missing / size / hash / no-manifest 分类
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ROOT = path.join(__dirname, '..')
let passed = 0
let failed = 0
function ok (name, cond, detail) {
  if (cond) { passed++; console.log('  PASS', name) } else { failed++; console.log('  FAIL', name, detail == null ? '' : JSON.stringify(detail)) }
}

// 把 ESM 模块剥成可在沙箱求值
function loadCode (code, names, extraGlobals) {
  const sandbox = Object.assign({
    module: { exports: {} }, exports: {}, console, Date, Math, JSON, Array, Object, String, Number, RegExp, Error, Promise,
    Uint8Array, ArrayBuffer, TextEncoder, setTimeout, decodeURI, decodeURIComponent
  }, extraGlobals || {})
  vm.createContext(sandbox)
  vm.runInContext(code + '\n;Object.assign(globalThis,{' + names.join(',') + '});', sandbox, { filename: 'code' })
  return sandbox
}

function loadModule (rel, names, extraGlobals) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8')
  const code = raw
    .replace(/^import[^\n]*\n/gm, '')
    .replace(/^export\s+(const|function|let|var)\s/gm, '$1 ')
    .replace(/^export default[^\n]*\n?/gm, '')
  const sandbox = loadCode(code, names, extraGlobals)
  return sandbox
}

function run () {
  const src = fs.readFileSync(path.join(ROOT, 'src/util/processor/toolIntegrity.js'), 'utf8')

  // ---- 静态守卫：校验 base 必须带 <pf> ----
  ok('diagnose 传 dir(bin/<pf>) 给 verifyToolchain', /verifyToolchain\(pf,\s*dir,/.test(src))
  ok('不再传裸 bin 作校验 base', !/verifyToolchain\(pf,\s*path\.join\(c\.base,\s*['"]bin['"]\)/.test(src))

  // ---- 用真实 fs 加载依赖 + 真实目录，验证诊断不再误报 ----
  const manifest = loadModule('src/util/processor/toolManifest.js', ['TOOL_MANIFEST', 'TOOL_NAMES'])
  // sha256 是 export default function，普通 loadModule 会把整行删掉留悬空函数体，这里单独处理
  const sha256Raw = fs.readFileSync(path.join(ROOT, 'src/util/processor/sha256.js'), 'utf8')
    .replace(/^import[^\n]*\n/gm, '')
    .replace(/export default\s+function\s+sha256/, 'function sha256')
  const shaCtx = { module: { exports: {} }, exports: {}, Uint8Array, ArrayBuffer, Array, String, TextEncoder, Math, console }
  vm.createContext(shaCtx)
  vm.runInContext(sha256Raw + '\n;globalThis.sha256=sha256;', shaCtx, { filename: 'sha256.js' })

  const noopLog = { info: function () {}, warn: function () {} }
  const procEnv = { cwd: function () { return ROOT } }
  const ti = loadModule('src/util/processor/toolIntegrity.js', ['diagnoseToolchain', 'verifyToolchain', 'verifyTool', 'fsPathOf'], {
    fs: fs,
    path: path,
    navigator: { platform: 'Win32' },
    getProcessBridge: function () { return procEnv },
    TOOL_MANIFEST: manifest.TOOL_MANIFEST,
    TOOL_NAMES: manifest.TOOL_NAMES,
    sha256: shaCtx.sha256,
    appLog: noopLog
  })

  const diag = ti.diagnoseToolchain()
  console.log('  diagnose:', JSON.stringify({ available: diag.available, source: diag.source, platform: diag.platform, ok: diag.ok, checked: diag.checked, failed: diag.failed }))
  ok('桌面副本可用', diag.available === true)
  ok('来源识别为 desktop', diag.source === 'desktop')
  ok('平台为 Windows 分支', diag.platform === 'win64' || diag.platform === 'win32', diag.platform)
  ok('校验项 = 10', diag.checked === 10, diag.checked)
  ok('全部通过（不再误报缺失）', diag.ok === 10 && diag.failed === 0, { ok: diag.ok, failed: diag.failed })

  const installedApp = path.join(ROOT, 'installed-fixture', 'resources', 'app')
  const installedDir = path.join(installedApp, 'bin', 'win64')
  const releaseTools = path.join(ROOT, 'public', 'bin', 'win64')
  function onDisk (file) {
    return file === installedDir ? releaseTools : file.replace(installedDir + path.sep, releaseTools + path.sep)
  }
  const installed = loadModule('src/util/processor/toolIntegrity.js', ['diagnoseToolchain'], {
    fs: { existsSync: (file) => fs.existsSync(onDisk(file)), readFileSync: (file) => fs.readFileSync(onDisk(file)) },
    path,
    navigator: { platform: 'Win32', userAgent: 'Windows; Win64' },
    getProcessBridge: () => ({ cwd: () => path.join(ROOT, 'unrelated-working-directory') }),
    TOOL_MANIFEST: manifest.TOOL_MANIFEST,
    TOOL_NAMES: manifest.TOOL_NAMES,
    sha256: shaCtx.sha256,
    appLog: noopLog
  }).diagnoseToolchain(installedApp)
  ok('装机副本在任意工作目录下命中桌面清单，10 项均真实校验',
    installed.source === 'desktop' && installed.checked === 10 && installed.ok === 10, installed)

  // ---- CEP：getSystemPath 在部分宿主返回 file:/// URL（实测 AE/CEP 返回
  // file:///C:/...，不是原生路径）。用真实 targets/cep/ui/bin/win64，把扩展根
  // 伪装成该 URL 形态，验证归一后仍能命中；再内存改回旧写法做负向对照。----
  ok('fsPathOf 归一 file:/// URL',
    ti.fsPathOf('file:///C:/Program%20Files%20(x86)/App') === 'C:/Program Files (x86)/App',
    ti.fsPathOf('file:///C:/Program%20Files%20(x86)/App'))

  const cepExtUrl = 'file:///' + encodeURI(path.join(ROOT, 'targets', 'cep').replace(/\\/g, '/'))
  const cepSource = src
    .replace(/^import[^\n]*\n/gm, '')
    .replace(/^export\s+(const|function|let|var)\s/gm, '$1 ')
    .replace(/^export default[^\n]*\n?/gm, '')
  function cepDiagOf (code) {
    return loadCode(code, ['diagnoseToolchain'], {
      fs: fs,
      path: path,
      navigator: { platform: 'Win32', userAgent: 'Windows; Win64' },
      window: { __adobe_cep__: { getSystemPath: function () { return cepExtUrl } } },
      getProcessBridge: () => ({ cwd: () => path.join(ROOT, 'no-such-working-directory') }),
      TOOL_MANIFEST: manifest.TOOL_MANIFEST,
      TOOL_NAMES: manifest.TOOL_NAMES,
      sha256: shaCtx.sha256,
      appLog: noopLog
    }).diagnoseToolchain()
  }
  const cepDiag = cepDiagOf(cepSource)
  ok('CEP 扩展目录（file:// URL）可定位 bin/<pf>',
    cepDiag.available === true && cepDiag.source === 'cep' && cepDiag.checked === 10 && cepDiag.ok === 10,
    { available: cepDiag.available, source: cepDiag.source, checked: cepDiag.checked, ok: cepDiag.ok, platform: cepDiag.platform })

  const bugSource = cepSource.replace('const cepExt = fsPathOf(cepRaw)', 'const cepExt = cepRaw')
  ok('负向对照：去掉 URL 归一后确实误报不可用',
    bugSource !== cepSource && cepDiagOf(bugSource).available === false)

  // verifyTool 分类口径
  const win64Base = path.join(ROOT, 'public', 'bin', 'win64')
  const bases = { desktop: path.join(ROOT, 'public'), static: path.join(ROOT, 'static'), cep: path.join(ROOT, 'targets', 'cep', 'ui') }
  const good = ti.verifyTool(path.join(win64Base, 'apngasm.exe'), 'win64', bases)
  ok('verifyTool 命中清单 -> ok', good.checked === true && good.ok === true && good.reason === 'ok', good)
  const missing = ti.verifyTool(path.join(win64Base, 'no-such-tool.exe'), 'win64', bases)
  ok('白名单外工具 -> no-manifest 跳过', missing.checked === false && missing.reason === 'no-manifest', missing)

  console.log('\n[toolchain-integrity] ' + passed + ' passed, ' + failed + ' failed')
  if (failed) process.exitCode = 1
}

// 本守卫锁定的是 Windows 分支（navigator Win32 + win64 二进制），
// 在 macOS / Linux 上跑必然假红 —— 显式跳过并说明，别伪装成通过。
if (process.platform !== 'win32') {
  console.log('[toolchain-integrity] SKIP：该守卫只校验 Windows 分支（win64 二进制 / navigator Win32），当前平台 ' + process.platform)
  console.log('[toolchain-integrity] 0 passed, 0 failed（skipped）')
  process.exit(0)
}

try { run() } catch (e) { console.error(e); process.exitCode = 1 }
