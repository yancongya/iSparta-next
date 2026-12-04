/**
 * 守卫：「复制输出文件到剪贴板」命令构造单一源（桌面 background.js + CEP host-env.js）。
 *
 * 背景（2026-12-04）：两处曾各手抄一份 PowerShell 脚本。11-27 修桌面多文件复制时
 * 只改了 background.js，CEP 那份被漏掉 —— `@(... | ConvertFrom-Json)` 把 JSON 数组
 * 收成「含一个内层数组的 1 元素数组」，foreach 只走一轮、[string]$p 把数组空格拼成
 * 一条路径，SetFileDropList 抛 ArgumentException。症状：单文件永远正常、≥2 个文件
 * 必失败，错误还被调用方兜底吞掉，极难发现。本守卫从机制上堵死「修一端漏一端」。
 *
 * 检查：
 *  1) src/util/clipboardScript.js 导出 buildClipboardCommand，win32 脚本形状正确
 *     （@() 包「赋值后的 $paths」，绝不包住管道；-STA / -EncodedCommand）；
 *  2) 生成的 PowerShell 脚本 payload 可回解出原始文件列表（UTF-8 base64 + UTF-16LE 命令编码）；
 *  3) darwin 走 osascript 且路径进 AppleScript；不支持平台 / 空列表返回 null；
 *  4) 两个调用点都走共享 builder，不再手写 SetFileDropList / ConvertFrom-Json；
 *  5) 负向对照（内存变异，禁用 git show HEAD:）：改回旧写法 / 调用点手抄脚本 /
 *     调用点弃用 builder，同一批判据必须变红。
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')
const vm = require('vm')

const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

let passed = 0
const failures = []
function ok (name, fn) {
  try { fn(); passed++; console.log('  PASS ' + name) } catch (e) { failures.push(name + ': ' + e.message); console.log('  FAIL ' + name + '  ' + e.message) }
}

const builderSrc = read('src/util/clipboardScript.js')
const hostSrc = read('src/util/host-env.js')
const bgSrc = read('src/background.js')

console.log('\n[clipboard-copy-script]')

/* ---------- 判据（正反例共用，负向对照喂变异文本） ---------- */

/** 沙箱执行 builder 源码（剥 export），返回 buildClipboardCommand */
function loadBuilder (source) {
  const code = String(source)
    .replace(/^import .*$/gm, '')
    .replace(/^export default .*$/gm, '')
    .replace(/^export /gm, '')
    .concat('\nglobalThis.clipApi = { buildClipboardCommand }')
  const sandbox = { Buffer: Buffer, console: console }
  vm.createContext(sandbox)
  vm.runInContext(code, sandbox)
  return sandbox.clipApi.buildClipboardCommand
}

/** PowerShell 脚本形状：@() 必须包 $paths，绝不包管道（旧 bug 形态判红） */
function windowsScriptShapeOk (script) {
  const s = String(script)
  if (!/SetFileDropList\(\$list\)/.test(s)) { return false }
  if (!/foreach \(\$p in @\(\$paths\)\)/.test(s)) { return false }
  // 旧写法：@([Text.Encoding] ... | ConvertFrom-Json) —— @() 包住管道输出
  if (/@\(\s*\[Text\.Encoding\][\s\S]{0,200}?\|\s*ConvertFrom-Json\s*\)/.test(s)) { return false }
  return true
}

/** win32 命令 → 解出 PowerShell 脚本正文 */
function windowsScriptOf (built) {
  return Buffer.from(built.args[3], 'base64').toString('utf16le')
}

/** 脚本里 FromBase64String 的 payload → 原始文件列表 */
function payloadFilesOf (script) {
  const m = String(script).match(/FromBase64String\("([A-Za-z0-9+/=]+)"\)/)
  assert(m, '脚本里找不到 FromBase64String payload')
  return JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'))
}

/** 调用点不再手写剪贴板脚本（必须全部经共享 builder） */
function noInlineClipboardScript (src) {
  return !/SetFileDropList/.test(src) && !/ConvertFrom-Json/.test(src)
}
function usesSharedBuilder (src) {
  return /buildClipboardCommand/.test(src) && /clipboardScript/.test(src)
}

/* ---------- ① win32 脚本形状与 payload ---------- */
ok('win32：@($paths) 展开 + -STA/-EncodedCommand，双文件 payload 可回解', () => {
  const build = loadBuilder(builderSrc)
  const files = ['C:\\out\\a.png', 'C:\\out\\b 中文.png']
  const built = build(files, 'win32')
  assert.strictEqual(built.command, 'powershell.exe')
  // Array.from：builder 在 vm 沙箱里跑，数组来自另一个 realm，deepStrictEqual 会比原型
  assert.deepStrictEqual(Array.from(built.args.slice(0, 3)), ['-NoProfile', '-STA', '-EncodedCommand'])
  const script = windowsScriptOf(built)
  assert.strictEqual(windowsScriptShapeOk(script), true, '脚本形状不合法：' + script)
  assert.deepStrictEqual(payloadFilesOf(script), files, 'payload 文件列表与输入不一致')
})

ok('win32：单文件同样走 @($paths)（单文件旧写法侥幸可用，新写法必须同样正确）', () => {
  const build = loadBuilder(builderSrc)
  const files = ['C:\\out\\only.png']
  const script = windowsScriptOf(build(files, 'win32'))
  assert.strictEqual(windowsScriptShapeOk(script), true)
  assert.deepStrictEqual(payloadFilesOf(script), files)
})

ok('win32：输入去重并过滤空串', () => {
  const build = loadBuilder(builderSrc)
  const script = windowsScriptOf(build(['C:\\a.png', 'C:\\a.png', ''], 'win32'))
  assert.deepStrictEqual(payloadFilesOf(script), ['C:\\a.png'])
})

/* ---------- ② darwin 与不支持平台 ---------- */
ok('darwin：走 osascript，路径进 AppleScript 列表', () => {
  const build = loadBuilder(builderSrc)
  const files = ['/tmp/a.png', '/tmp/b.png']
  const built = build(files, 'darwin')
  assert.strictEqual(built.command, '/usr/bin/osascript')
  assert.strictEqual(built.args[0], '-e')
  const s = built.args[1]
  assert(/set the clipboard to \{/.test(s) && /POSIX file/.test(s), '不是 AppleScript 列表：' + s)
  assert(s.indexOf(files[0]) >= 0 && s.indexOf(files[1]) >= 0, '文件路径没进 AppleScript')
})

ok('不支持平台与空列表都返回 null（由调用方决定文案）', () => {
  const build = loadBuilder(builderSrc)
  assert.strictEqual(build(['C:\\a.png'], 'linux'), null)
  assert.strictEqual(build([], 'win32'), null)
})

/* ---------- ③ 调用点走共享 builder ---------- */
ok('host-env.js 与 background.js 都用共享 builder、不再手写剪贴板脚本', () => {
  assert.strictEqual(noInlineClipboardScript(hostSrc), true, 'host-env.js 仍在手写剪贴板脚本')
  assert.strictEqual(noInlineClipboardScript(bgSrc), true, 'background.js 仍在手写剪贴板脚本')
  assert.strictEqual(usesSharedBuilder(hostSrc), true, 'host-env.js 没走 clipboardScript')
  assert.strictEqual(usesSharedBuilder(bgSrc), true, 'background.js 没走 clipboardScript')
})

/* ---------- ④ 负向对照：内存变异，同一批判据必须变红 ---------- */
ok('负向对照①：把 builder 改回旧写法（@() 包管道）后「脚本形状」判红', () => {
  assert.strictEqual(windowsScriptShapeOk(windowsScriptOf(loadBuilder(builderSrc)(['C:\\a.png', 'C:\\b.png'], 'win32'))), true, '正向本应通过')
  const mutated = builderSrc
    .replace('$paths = [Text.Encoding]', '$paths = @([Text.Encoding]')
    .replace('| ConvertFrom-Json;', '| ConvertFrom-Json);')
    .replace('foreach ($p in @($paths))', 'foreach ($p in $paths)')
  assert(mutated !== builderSrc, '变异未命中 builder 源码')
  const script = windowsScriptOf(loadBuilder(mutated)(['C:\\a.png', 'C:\\b.png'], 'win32'))
  assert.strictEqual(windowsScriptShapeOk(script), false, '改回旧写法后仍被判形状正确')
})

ok('负向对照②：调用点手抄剪贴板脚本后「无内联脚本」判红', () => {
  assert.strictEqual(noInlineClipboardScript(hostSrc), true, '正向本应通过')
  const mutated = hostSrc + "\nconst legacy = '[Windows.Forms.Clipboard]::SetFileDropList($list)'\n"
  assert.strictEqual(noInlineClipboardScript(mutated), false, '手抄脚本后仍被判干净')
})

ok('负向对照③：调用点弃用共享 builder 后「已走 builder」判红', () => {
  assert.strictEqual(usesSharedBuilder(bgSrc), true, '正向本应通过')
  const mutated = bgSrc.replace(/buildClipboardCommand/g, 'legacyBuildCommand').replace(/clipboardScript/g, 'legacyScript')
  assert.strictEqual(usesSharedBuilder(mutated), false, '弃用 builder 后仍被判在用')
})

console.log('\nclipboard-copy-script L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
