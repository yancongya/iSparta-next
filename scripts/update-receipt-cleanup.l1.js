/**
 * L1：安装器回执目录与 version.json 写入
 * 用法：node scripts/update-receipt-cleanup.l1.js
 *
 * 背景（三个真机 / 真编译器才暴露的问题，静态脚本测不到）：
 *   1) 回执只增不减：CEP 面板每次更新都让安装器写一个新的带时间戳回执
 *      （ProgramData\iSparta\update\install-result-<ts>.json）。普通权限的面板进程
 *      删不掉提权写入的旧回执（icacls 实测 Users 对已有文件只读），本机攒到 18 个。
 *      修法：安装器在首次写回执之前清掉旧回执，且只执行一次。
 *   2) version.json 非法：NSIS 把 payload 路径里的反斜杠原样写进 JSON
 *      （\c 是非法转义），整个文件解析失败，面板把扩展版本读成空（验收手册 C10）。
 *   3) $COMMONAPPDATA 不存在：electron-builder 用的 NSIS 3.04 没有这个常量，
 *      写了只得到编译告警 6000 然后被忽略，默认回执路径会落到盘根 \iSparta\…。
 *      用真实 makensis 编译验证过；改为读环境变量 ProgramData（与 CEP 桥同源）。
 *
 * 本脚本是静态 + 模拟检查：把 NSIS 模板按已验证的转义规则展开后做 JSON.parse，
 * 并钉住清理语句的位置。真实安装行为仍以真机为准（verify-cep-install.cjs）。
 * 负向对照一律在内存里把 installer.nsh 改回旧写法，同一分析函数必须变红。
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const ROOT = path.join(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const pkg = JSON.parse(read('package.json'))

let passed = 0
const failures = []
/** verdict() 返回 null = 通过，返回字符串 = 失败原因 */
function ok (name, verdict) {
  let reason = null
  try { reason = verdict() } catch (e) { reason = '抛错：' + (e && e.message) }
  if (reason == null) { passed++; console.log('  PASS ' + name) } else {
    failures.push(name + ': ' + reason)
    console.log('  FAIL ' + name + '  ' + reason)
    process.exitCode = 1
  }
}

const NSH = 'build/installer.nsh'
const DELETE_RE = /Delete "\$ispartaProgramData\\iSparta\\update\\install-result\*\.json"/

/** 去掉 NSIS 行注释（; 开头的整行）；字符串里的分号极少见，这里不处理 */
function stripComments (text) {
  return String(text).split(/\r?\n/).filter((l) => !/^\s*;/.test(l)).join('\n')
}

/** 从 `Function name` 到其后第一个 FunctionEnd 的函数体 */
function functionBody (code, name) {
  const start = code.indexOf('Function ' + name)
  assert(start >= 0, '找不到 Function ' + name)
  const end = code.indexOf('FunctionEnd', start)
  assert(end > start, '找不到 ' + name + ' 的 FunctionEnd')
  return { start, end, body: code.slice(start, end) }
}

/** 从 `!macro name` 到其后第一个 !macroend 的宏体 */
function macroBody (code, name) {
  const start = code.indexOf('!macro ' + name)
  assert(start >= 0, '找不到 !macro ' + name)
  const end = code.indexOf('!macroend', start)
  assert(end > start, '找不到 ' + name + ' 的 !macroend')
  return { start, end, body: code.slice(start, end) }
}

/** 已用真实 makensis（3.04）验证的展开规则：${宏} 替换、$\" → " */
function defines (text) {
  const map = {}
  const re = /^!define\s+([A-Z_0-9]+)\s+"([^"]*)"\s*$/gm
  let m
  while ((m = re.exec(text))) { map[m[1]] = m[2] }
  return map
}

/** 把 version.json 的 FileWrite 模板展开成最终落盘文本；返回 { text, problems } */
function simulateVersionJson (nsh) {
  const problems = []
  const code = stripComments(nsh).split('\n')
  const open = code.findIndex((l) => /FileOpen \$0 "\$ispartaCepStage\\version\.json"/.test(l))
  if (open < 0) { return { problems: ['找不到 version.json 的 FileOpen'] } }
  const write = code.slice(open, open + 8).find((l) => /^\s*FileWrite \$0 "/.test(l))
  if (!write) { return { problems: ['找不到 version.json 的 FileWrite'] } }
  const line = write.trim()
  if (!line.endsWith('"')) { return { problems: ['version.json 的 FileWrite 不是单行字符串'] } }
  let text = line.slice('FileWrite $0 "'.length, -1)
  const map = defines(nsh)
  const known = Object.assign({}, map, {
    VERSION: pkg.version,
    ISPARTA_CEP_ID: map.ISPARTA_CEP_ID || 'io.github.isparta-next',
    __DATE__: '2026/12/4',
    __TIME__: '13:55:45'
  })
  text = text.replace(/\$\{([A-Z_0-9]+)\}/g, (all, name) => {
    if (!Object.prototype.hasOwnProperty.call(known, name)) { problems.push('模板里有未定义的宏：' + name); return all }
    return known[name]
  })
  text = text.split('$\\"').join('"')
  if (/\$/.test(text)) { problems.push('展开后仍有 $ 字符：' + text) }
  return { text: text, problems: problems }
}

/** 统一分析入口：真实文件与各变异版本都走这里，返回问题列表（空 = 通过） */
function analyze (nsh) {
  const problems = []
  const raw = stripComments(nsh)
  if (/\$COMMONAPPDATA/.test(raw)) { problems.push('NO-COMMONAPPDATA') }

  let init
  let fn
  try {
    init = macroBody(raw, 'customInit')
    fn = functionBody(raw, 'ispartaWriteResult')
  } catch (e) {
    return problems.concat(['STRUCTURE: ' + e.message])
  }

  const iOpt = init.body.indexOf('/RESULTFILE=')
  const iEnv = init.body.indexOf('ReadEnvStr $ispartaProgramData "ProgramData"')
  const iDel = init.body.search(DELETE_RE)
  const iWrite = init.body.indexOf('Call ispartaWriteResult')
  if (iOpt < 0 || iEnv < 0) { problems.push('NO-ENV') }
  if (iDel < 0) { problems.push('NO-DELETE') }
  if (iWrite < 0) { problems.push('NO-WRITE') }
  if (iOpt >= 0 && iEnv >= 0 && iDel >= 0 && iWrite >= 0) {
    if (!(iEnv < iDel && iOpt < iDel)) { problems.push('ORDER-DELETE-BEFORE-ENV') }
    if (!(iDel < iWrite)) { problems.push('ORDER-DELETE-AFTER-WRITE') }
  }
  if (DELETE_RE.test(fn.body) || /install-result\*\.json/.test(fn.body)) { problems.push('DELETE-IN-WRITE-FUNCTION') }

  const sim = simulateVersionJson(nsh)
  if (sim.problems.length) { return problems.concat(sim.problems.map((p) => 'JSON: ' + p)) }
  try {
    const doc = JSON.parse(sim.text)
    if (doc.payload !== 'resources\\cep\\io.github.isparta-next') { problems.push('JSON: payload 不是 ' + JSON.stringify('resources\\cep\\io.github.isparta-next') + '，实际 ' + JSON.stringify(doc.payload)) }
    if (doc.version !== pkg.version) { problems.push('JSON: version 与 package.json 不一致') }
    if (doc.id !== 'io.github.isparta-next') { problems.push('JSON: id 不是扩展 ID') }
  } catch (e) {
    problems.push('JSON-PARSE-FAIL: ' + e.message)
  }
  return problems
}

console.log('\n[update-receipt-cleanup]')
const nsh = read(NSH)

ok('安装器不再使用 NSIS 3.04 不认识的 $COMMONAPPDATA', () => {
  const p = analyze(nsh)
  return p.some((x) => x === 'NO-COMMONAPPDATA') ? '运行时语句里又出现 $COMMONAPPDATA（会被编译器忽略，路径落到盘根）' : null
})

ok('回执目录根取自环境变量 ProgramData（与 CEP 桥同源）', () => {
  const p = analyze(nsh)
  return p.some((x) => x === 'NO-ENV') ? 'customInit 里找不到 ReadEnvStr $ispartaProgramData "ProgramData" / RESULTFILE 解析' : null
})

ok('旧回执清理语句存在，且位于 customInit 内、首次写回执之前', () => {
  const p = analyze(nsh)
  const hit = p.filter((x) => /^(NO-DELETE|NO-WRITE|ORDER-)/.test(x))
  return hit.length ? hit.join('；') : null
})

ok('清理语句不在 ispartaWriteResult 函数体内（该函数被调用多次）', () => {
  const p = analyze(nsh)
  return p.some((x) => x === 'DELETE-IN-WRITE-FUNCTION') ? 'Delete 被放进了 ispartaWriteResult' : null
})

ok('version.json 模板展开后是合法 JSON，payload / version / id 正确', () => {
  const p = analyze(nsh).filter((x) => /^JSON/.test(x))
  return p.length ? p.join('；') : null
})

/* ---------- 负向对照：内存里改回旧写法，同一分析函数必须变红 ---------- */
const deleteLine = () => {
  const m = nsh.match(/\n[ \t]*Delete "\$ispartaProgramData\\iSparta\\update\\install-result\*\.json"/)
  assert(m, '找不到清理语句，无法构造对照')
  return m[0]
}
const mustFlag = (name, mutated, expected) => {
  const p = analyze(mutated)
  const hit = p.filter((x) => expected.test(x))
  return hit.length ? null : '变异后仍未被检出，问题列表：' + JSON.stringify(p)
}

ok('负向对照①：删掉清理语句 → 「清理语句存在」判据变红', () =>
  mustFlag('no-delete', nsh.replace(deleteLine(), ''), /^NO-DELETE$/))

ok('负向对照②：把清理语句挪到 ispartaWriteResult 里 → 位置与函数体两条判据变红', () => {
  const body = functionBody(stripComments(nsh), 'ispartaWriteResult')
  return mustFlag('in-fn', nsh.replace(deleteLine(), '').replace('Function ispartaWriteResult', 'Function ispartaWriteResult\n' + deleteLine().trim()), /^(NO-DELETE|DELETE-IN-WRITE-FUNCTION)$/)
})

ok('负向对照③：把清理语句挪到首次写回执之后 → 顺序判据变红', () => {
  const mutated = nsh.replace(deleteLine(), '').replace('Call ispartaWriteResult', 'Call ispartaWriteResult\n' + deleteLine().trim())
  return mustFlag('after-write', mutated, /^ORDER-DELETE-AFTER-WRITE$/)
})

ok('负向对照④：默认回执路径改回 $COMMONAPPDATA → 判据变红', () =>
  mustFlag('commonappdata', nsh.replace('StrCpy $ispartaResultPath "$ispartaProgramData\\iSparta\\update\\install-result.json"', 'StrCpy $ispartaResultPath "$COMMONAPPDATA\\iSparta\\update\\install-result.json"'), /^NO-COMMONAPPDATA$/))

ok('负向对照⑤：payload 改回单反斜杠定义 → JSON 解析判据变红（即本机坏文件的成因）', () =>
  mustFlag('single-backslash', nsh.replace('$\\"payload$\\":$\\"${ISPARTA_CEP_REL_JSON}$\\"', '$\\"payload$\\":$\\"${ISPARTA_CEP_REL}$\\"'), /^JSON-PARSE-FAIL/))

ok('负向对照⑥：去掉读环境变量的语句 → 「ProgramData 来源」判据变红', () =>
  mustFlag('no-env', nsh.replace('ReadEnvStr $ispartaProgramData "ProgramData"', ''), /^NO-ENV$/))

console.log('\nupdate-receipt-cleanup L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
