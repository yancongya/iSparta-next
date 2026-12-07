/**
 * L1：桌面自检的 CEP 安装作用域判定必须同时认 64 位与 (x86) 两个 Common Files
 * 用法：node scripts/cep-scope-resolution.l1.js
 *
 * 背景（一次真机排查挖出的双副本根因）：
 *   安装器是 32 位 NSIS，$COMMONFILES = C:\Program Files (x86)\Common Files，
 *   扩展装在 `C:\Program Files (x86)\Common Files\Adobe\CEP\extensions\io.github.isparta-next`；
 *   桌面应用是 64 位 Electron，process.env.CommonProgramFiles = `C:\Program Files\Common Files`。
 *   桌面自检（src/util/cepSync.js）原先只认后者 → 找不到系统级副本
 *   → resolveInstallScope() 判成 'user' → 在用户级重新播种一份完整副本
 *   → 出现「安装器刚清掉的用户级目录又冒出来」的现象，
 *     被删副本的 version.json 里 source=app-self-check、installedAt 正是安装后 2 秒。
 *   更糟的是两份同名 ID 副本并存时，AE 可能加载用户级那份。
 *
 *   scripts/dev/verify-cep-install.cjs 早就把这条写成「已知隐患」，但一直没修；
 *   scripts/dev/cep-mode.js 用的却是正确的 CommonProgramFiles(x86)。
 *
 * 本脚本只锁一件事：应用侧的作用域探测**必须覆盖 (x86)**，且必须遍历候选、
 * 优先认领真正存在本扩展的那个。负向对照在内存里把 x86 候选删掉，确认判据会红。
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ROOT = path.join(__dirname, '..')
const SYNC = 'src/util/cepSync.js'
const VERIFY = 'scripts/dev/verify-cep-install.cjs'

let passed = 0
const failures = []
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
const sync = read(SYNC)

ok('仅桌面安装启动后不会新建 CEP 副本', () => {
  const manifest = path.win32.join('Z:\\bundle', 'cep', 'io.github.isparta-next', 'CSXS', 'manifest.xml')
  let writes = 0
  const fixture = { module: { exports: {} }, process: { platform: 'win32', env: {} } }
  fixture.require = (name) => ({
    path: path.win32,
    fs: { existsSync: (file) => file === manifest },
    './cep-payload-common': {
      EXT_ID: 'io.github.isparta-next',
      compareVersions: () => ({ need: true }),
      refreshExtFromPayload: () => { writes++; return { ok: true } }
    }
  })[name]
  vm.runInNewContext(sync, fixture)
  const result = fixture.module.exports.ensureCepExtension({
    resourcesPath: 'Z:\\bundle',
    env: { APPDATA: 'Z:\\user' }
  })
  return writes === 0 && result.reason === 'not-installed'
    ? null : '桌面启动时试图重新安装未选择的 CEP'
})

/** 取某个顶层函数/常量定义的正文（按大括号配平；函数名必须精确，避免前缀误匹配） */
function bodyOf (source, name) {
  const start = source.search(new RegExp('^(?:function\\s+' + name + '\\s*\\(|const\\s+' + name + '\\s*=)', 'm'))
  if (start < 0) return null
  const open = source.indexOf('{', start)
  if (open < 0) return null
  let depth = 0
  for (let i = open; i < source.length; i++) {
    const c = source[i]
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return source.slice(open, i + 1) }
  }
  return null
}

ok('cepSync 提供 Common Files 候选解析（含 x64 与 (x86) 两处）', () => {
  const b = bodyOf(sync, 'resolveCommonExtParentCandidates')
  if (!b) return '找不到 resolveCommonExtParentCandidates'
  const hasX64 = /CommonProgramFiles/.test(b)
  const hasX86 = /CommonProgramFiles\(x86\)|COMMONPROGRAMFILES\(X86\)/.test(b)
  if (!hasX64) return '候选里没有 64 位 CommonProgramFiles'
  if (!hasX86) return '候选里没有 CommonProgramFiles(x86) —— 只认 64 位会误判作用域并重新播种用户级副本'
  return null
})

ok('resolveInstallScope 遍历全部候选（任一处有本扩展即判系统级）', () => {
  const b = bodyOf(sync, 'resolveInstallScope')
  if (!b) return '找不到 resolveInstallScope'
  if (!/resolveCommonExtParentCandidates/.test(b)) return 'resolveInstallScope 没有用候选列表，只判了单一路径'
  if (!/isOwnedExtDir/.test(b)) return 'resolveInstallScope 没有做归属判定'
  return null
})

ok('resolveCommonExtParent 优先返回「真正认领本扩展」的那个候选', () => {
  const b = bodyOf(sync, 'resolveCommonExtParent')
  if (!b) return '找不到 resolveCommonExtParent'
  if (!/isOwnedExtDir/.test(b)) return '没有按归属挑候选，可能选到没有本扩展的空目录'
  if (!/resolveCommonExtParentCandidates/.test(b)) return '没有走候选列表'
  return null
})

ok('安装器落盘位置与应用侧候选一致（安装器用 $COMMONFILES → (x86)）', () => {
  const nsh = read('build/installer.nsh')
  if (!/\$COMMONFILES\\Adobe\\CEP\\extensions/.test(nsh)) return '安装器不再用 $COMMONFILES 落盘，候选列表需同步'
  return null
})

ok('verify-cep-install.cjs 的「已知隐患」注释已与实现同步', () => {
  const v = read(VERIFY)
  if (!/cep-scope-resolution\.l1\.js/.test(v)) return '没有引用作用域守卫，说明「已知隐患」说明未与实现同步'
  return null
})

/* ---------- 负向对照：内存里改回旧写法，同一判据必须变红 ---------- */

ok('负向对照①：删掉 (x86) 候选 → 候选判据变红', () => {
  const mutated = sync
    .replace(/^\s*push\(e\['CommonProgramFiles\(x86\)'\]\)\r?\n/m, '')
    .replace(/^\s*push\(e\['COMMONPROGRAMFILES\(X86\)'\]\)\r?\n/m, '')
  if (mutated === sync) return '变异未命中：源码里没找到 x86 候选语句'
  const b = bodyOf(mutated, 'resolveCommonExtParentCandidates')
  if (!b) return '变异后找不到候选函数'
  return /CommonProgramFiles\(x86\)|COMMONPROGRAMFILES\(X86\)/.test(b) ? '删掉 x86 候选后仍被判通过' : null
})

ok('负向对照②：resolveInstallScope 退回只判单一路径 → 遍历判据变红', () => {
  const b = bodyOf(sync, 'resolveInstallScope')
  if (!b) return '找不到 resolveInstallScope'
  const mutated = sync.replace(b, b.replace(/resolveCommonExtParentCandidates/g, 'resolveCommonExtParent'))
  if (mutated === sync) return '变异未命中'
  const mb = bodyOf(mutated, 'resolveInstallScope')
  return /resolveCommonExtParentCandidates/.test(mb) ? '退回单一路径后仍被判通过' : null
})

ok('负向对照③：注释里去掉作用域守卫引用 → 文档同步判据变红', () => {
  const v = read(VERIFY)
  const mutated = v.replace(/cep-scope-resolution\.l1\.js/, 'cep-scope-resolution（未登记）')
  if (mutated === v) return '变异未命中'
  return /cep-scope-resolution\.l1\.js/.test(mutated) ? '去掉引用后仍被判通过' : null
})

console.log('\ncep-scope-resolution L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
