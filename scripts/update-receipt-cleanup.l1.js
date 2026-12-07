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
 *   4) NSIS error flag 是粘滞的：某条指令失败后，后续成功的指令不会把它清掉，
 *      而 ${errors} 展开成 IfErrors，于是「之前失败过」被误判成「本次失败」。
 *      真机症状：手动双击安装（没有 /RESULTFILE= 参数）时，${GetOptions} 找不到
 *      选项会置位 flag，一路带进 ispartaWriteResult —— 收据文件被建成 0 字节
 *      （FileOpen 成功但 FileWrite 被跳过），安装日志也只剩最后一行。
 *      修法：每处「可能失败且随后用 ${errors} 判定」的命令之前必须先 ClearErrors。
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

/**
 * error flag 隔离扫描。
 * 规则：每个 ${errors} 判据点，往回找最近的一条「可能失败」的命令，
 * 该命令的前一条语句必须是 ClearErrors。
 *
 * 为什么必须隔离：NSIS 的 error flag 是粘滞的——一条指令失败后，后面成功的指令
 * 不会把它清掉。${errors} 在 LogicLib 里展开成 IfErrors，于是「之前某条指令失败过」
 * 会被误判成「本次操作失败」。真机表现：收据建成 0 字节、安装日志只剩最后一行。
 *
 * 不按「逐点硬编码」检查，而是从判据点往回找，这样以后新增 FileOpen/Rename 等
 * 站点忘了 ClearErrors 也会被抓到。
 */
const FAILABLE_CMD = /^\s*(FileOpen|FileWrite|CopyFiles|Rename|RMDir|Delete|CreateDirectory|ExecWait|Exec|SetOutPath|WriteUninstaller|WriteRegStr|RegWrite|ReadRegStr|AccessCheck)\b/i
// 函数/段边界：往回扫描隔离区间时不能越过它，否则会捡到别的函数里的 ClearErrors
const SCOPE_BOUNDARY = /^\s*(Function|FunctionEnd|Section|SectionEnd|!macro|!macroend)\b/i

function scanErrorFlagIsolation (nsh) {
  const lines = stripComments(nsh).split('\n')
  const bad = []
  for (let j = 0; j < lines.length; j++) {
    if (!/\$\{errors\}/i.test(lines[j])) { continue }
    // 往回找最近的一条可能失败的命令
    let cmdIdx = -1
    for (let k = j - 1; k >= 0; k--) {
      if (FAILABLE_CMD.test(lines[k])) { cmdIdx = k; break }
    }
    if (cmdIdx < 0) { continue }
    // 从该命令往回扫到「上一条可失败命令」或函数边界，这段区间内必须有 ClearErrors。
    // 注意不能要求「紧邻的上一条语句就是 ClearErrors」——中间夹 StrCpy 这类
    // 既不置位也不清 flag 的语句是安全的（真机代码就是这么写的）。
    let hasClear = false
    for (let k = cmdIdx - 1; k >= 0; k--) {
      const t = lines[k].trim()
      if (!t) { continue }
      if (SCOPE_BOUNDARY.test(lines[k])) { break }
      if (FAILABLE_CMD.test(lines[k])) { break }
      if (/^ClearErrors$/i.test(t)) { hasClear = true; break }
    }
    if (!hasClear) {
      bad.push('L' + (cmdIdx + 1) + ' ' + lines[cmdIdx].trim() + ' ← 区间内没有 ClearErrors')
    }
  }
  return bad
}

/**
 * 句柄泄漏检查。
 * 规则一：函数里有 FileOpen $N，同一函数里必须有 FileClose $N。
 * 规则二：ispartaWriteResult 的错误分支（${If} ${errors} → Return）必须关句柄。
 *
 * 为什么重要：error flag 粘滞时，错误分支往往是在「FileOpen 其实成功了」的情况下
 * 进入的（flag 是更早的指令带下来的）。此时不关句柄就会泄漏：
 * 下一次 ispartaWriteResult 再 FileOpen 同一个文件会失败 →
 * 「success」收据永远写不进去 → 收据文件永远停在 0 字节（真机实测）。
 */
function scanHandleClose (nsh) {
  const code = stripComments(nsh)
  const problems = []
  const fnNames = ['ispartaWriteResult', 'ispartaLog', 'ispartaCopyCepToParent']
  for (const name of fnNames) {
    let body
    try { body = functionBody(code, name).body } catch (e) { continue }
    const opens = [...body.matchAll(/FileOpen\s+\$(\d+)/g)].map((m) => m[1])
    for (const v of new Set(opens)) {
      const closes = (body.match(new RegExp('FileClose\\s+\\$' + v + '\\b', 'g')) || []).length
      if (closes === 0) { problems.push('HANDLE-NOT-CLOSED: ' + name + ' 的 $' + v) }
    }
  }
  // 规则二：ispartaWriteResult 的错误分支必须关句柄
  let wr
  try { wr = functionBody(code, 'ispartaWriteResult').body } catch (e) { wr = '' }
  const errIdx = wr.search(/\$\{If\}\s+\$\{errors\}/i)
  if (errIdx >= 0) {
    const rest = wr.slice(errIdx)
    const retIdx = rest.search(/\bReturn\b/)
    const branch = retIdx >= 0 ? rest.slice(0, retIdx) : rest
    if (!/FileClose\s+\$0\b/.test(branch)) {
      problems.push('HANDLE-LEAK-IN-ERROR-BRANCH: ispartaWriteResult 的 $0')
    }
  }
  return problems
}

/**
 * 日志真追加检查。
 * NSIS 3.04 的 FileOpen 'a' 不是真追加：它把写入位置留在文件开头，后写的行覆盖前面的行。
 * 真机证据：一次安装写 3 行，最后只剩最后一行（185 字节），上一轮安装留下的 88 字节
 * 旧日志也被抹掉——若是真追加至少该有 273 字节。
 * 因此日志必须「读回旧内容 → 拼新行 → 整份重写」，即函数体里要有 FileRead。
 */
function scanLogAppend (nsh) {
  const code = stripComments(nsh)
  let body
  try { body = functionBody(code, 'ispartaLog').body } catch (e) { return ['LOG-NO-FUNCTION'] }
  const problems = []
  if (!/FileRead\s+\$\d+/.test(body)) {
    problems.push('LOG-NOT-APPEND: ispartaLog 没有读回旧内容（FileOpen a 在 NSIS 3.04 不是真追加）')
  }
  if (!/FileWrite\s+\$\d+/.test(body)) {
    problems.push('LOG-NO-WRITE: ispartaLog 没有写入')
  }
  return problems
}

/**
 * 用户目录检查。
 * 提权上下文（per-machine 安装会把 NSIS shell 变量上下文切到 all）里 $APPDATA
 * 指向 ProgramData，不是登录用户的 Roaming 目录 —— 用它算出来的「用户级 CEP 副本」
 * 路径是错的，旧副本永远清不掉（真机日志实证 user=C:\ProgramData\Adobe\CEP\extensions\…）。
 *
 * 取值来源必须是 HKCU\Volatile Environment 的 APPDATA：那是 Explorer 写入的
 * **已展开**路径（REG_SZ）。
 * 陷阱：HKCU\...\Explorer\User Shell Folders 的 AppData 是 REG_EXPAND_SZ，原始值是
 * %USERPROFILE%\AppData\Roaming，而 NSIS 的 ReadRegStr **不展开环境变量** ——
 * 真机日志实测拿到的是字面量 %USERPROFILE%\…，拼出来的路径依然无效。
 */
function scanUserAppData (nsh) {
  const raw = stripComments(nsh)
  const problems = []
  if (/\$APPDATA\\Adobe/.test(raw)) {
    problems.push('USERDIR-USES-APPDATA: 用了 $APPDATA\\Adobe\\…（提权时指向 ProgramData，不是用户目录）')
  }
  if (/User Shell Folders/.test(raw)) {
    problems.push('USERDIR-UNEXPANDED: 读了 User Shell Folders\\AppData（REG_EXPAND_SZ，NSIS ReadRegStr 不展开 → 拿到字面量 %USERPROFILE%\\…）')
  }
  if (!/ReadRegStr\s+\$\d+\s+HKCU\s+"Volatile Environment"\s+"APPDATA"/.test(raw)) {
    problems.push('USERDIR-NO-VOLATILE: 没有从 HKCU\\Volatile Environment 读 APPDATA（那是已展开的真实用户路径）')
  }
  return problems
}

/**
 * 日志换行转义检查。
 * NSIS 3 的转义写法是「$ + 字母」：$\r$\n。反引号写法（`r`n，NSIS 2 的老语法）
 * 在 3.04 里会被当普通字符原样写出 —— 真机实测日志里出现过字面量 `r`n，
 * 整份日志的 CRLF 计数为 0，三条记录挤成一行。
 */
function scanLogNewline (nsh) {
  const code = stripComments(nsh)
  let body
  try { body = functionBody(code, 'ispartaLog').body } catch (e) { return ['LOG-NO-FUNCTION'] }
  const problems = []
  if (/`r`n|`r|`n/.test(body)) {
    problems.push('LOG-BACKTICK-ESCAPE: ispartaLog 用了反引号转义（NSIS 3 要写 $\\r$\\n，反引号会变成字面量）')
  }
  if (!/\$\\r\$\\n/.test(body)) {
    problems.push('LOG-NO-CRLF: ispartaLog 没有用 $\\r$\\n 写换行')
  }
  // FileRead 读出的行自带行尾换行符；读回时再拼一次换行会让每条记录之间多出空行，
  // 且每追加一次就把旧内容的换行再叠一遍（探针实测：写 4 条记录 → 15 个 CRLF、9 个空行）。
  if (/StrCpy\s+\$ispartaLogBuf\s+"\$ispartaLogBuf\$2\$\\r\$\\n"/.test(body)) {
    problems.push('LOG-DUP-NEWLINE: 读回旧内容时又拼了一次换行（日志会出现空行并指数膨胀）')
  }
  return problems
}

/** 统一分析入口：真实文件与各变异版本都走这里，返回问题列表（空 = 通过） */
function analyze (nsh) {
  const problems = []
  const raw = stripComments(nsh)
  if (/\$COMMONAPPDATA/.test(raw)) { problems.push('NO-COMMONAPPDATA') }

  const ef = scanErrorFlagIsolation(nsh)
  if (ef.length) { problems.push('NO-CLEARERRORS: ' + ef.join(' | ')) }

  const hc = scanHandleClose(nsh)
  if (hc.length) { problems.push(hc.join(' | ')) }

  const la = scanLogAppend(nsh)
  if (la.length) { problems.push(la.join(' | ')) }

  const ln = scanLogNewline(nsh)
  if (ln.length) { problems.push(ln.join(' | ')) }

  const ud = scanUserAppData(nsh)
  if (ud.length) { problems.push(ud.join(' | ')) }

  let init
  let fn
  let install
  try {
    init = macroBody(raw, 'customInit')
    install = macroBody(raw, 'customInstall')
    fn = functionBody(raw, 'ispartaWriteResult')
  } catch (e) {
    return problems.concat(['STRUCTURE: ' + e.message])
  }

  const entry = init.body + '\n' + install.body
  const iOpt = entry.indexOf('/RESULTFILE=')
  const iEnv = entry.indexOf('ReadEnvStr $ispartaProgramData "ProgramData"')
  const iDel = entry.search(DELETE_RE)
  const iWrite = entry.indexOf('Call ispartaWriteResult')
  if (/Call ispartaWriteResult/.test(init.body) || DELETE_RE.test(init.body)) problems.push('RECEIPT-BEFORE-INSTALL')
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

ok('安装开始后清理旧回执，再写本次回执', () => {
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

ok('每处 ${errors} 判据前的命令都先 ClearErrors（error flag 不粘滞）', () => {
  const p = analyze(nsh).filter((x) => /^NO-CLEARERRORS/.test(x))
  return p.length ? p.join('；') : null
})

ok('错误分支关句柄（不泄漏，否则 success 收据永远写不进去）', () => {
  const p = analyze(nsh).filter((x) => /^HANDLE-/.test(x))
  return p.length ? p.join('；') : null
})

ok('安装日志是真追加（NSIS 3.04 的 FileOpen a 并不追加）', () => {
  const p = analyze(nsh).filter((x) => /^LOG-/.test(x))
  return p.length ? p.join('；') : null
})

ok('用户目录走 HKCU 真实 AppData（$APPDATA 在提权上下文指向 ProgramData）', () => {
  const p = analyze(nsh).filter((x) => /^USERDIR-/.test(x))
  return p.length ? p.join('；') : null
})

ok('日志换行用 $\\r$\\n（反引号转义在 NSIS 3.04 会写成字面量）', () => {
  const p = analyze(nsh).filter((x) => /^LOG-/.test(x))
  return p.length ? p.join('；') : null
})

/* ---------- 负向对照：内存里改回旧写法，同一分析函数必须变红 ---------- */
const deleteLine = () => {
  const m = nsh.match(/\n[ \t]*Delete "\$ispartaProgramData\\iSparta\\update\\install-result\*\.json"/)
  assert(m, '找不到清理语句，无法构造对照')
  return m[0]
}

/**
 * 删掉紧邻某条 FileOpen 之前的 ClearErrors —— 模拟「忘了隔离 error flag」的旧写法。
 * 真机后果：收据被建成 0 字节 / 安装日志只剩最后一行。
 * ClearErrors 与 FileOpen 之间可以夹 StrCpy 这类语句，所以是「往上找最近的
 * ClearErrors」，而不是「上一行必须是 ClearErrors」；中途若撞上别的可失败命令
 * 说明本来就没有隔离，直接断言失败。
 */
function dropClearErrorsBefore (source, openRe) {
  const lines = source.split('\n')
  const idx = lines.findIndex((l) => openRe.test(l))
  assert(idx >= 0, '找不到目标 FileOpen：' + openRe)
  for (let k = idx - 1; k >= 0; k--) {
    const t = lines[k].trim()
    if (!t || t.startsWith(';')) { continue }
    if (/^ClearErrors$/i.test(t)) {
      lines.splice(k, 1)
      return lines.join('\n')
    }
    assert(!FAILABLE_CMD.test(lines[k]), '目标 FileOpen 之前没有 ClearErrors，而是：' + t)
  }
  throw new Error('目标 FileOpen 之前没有 ClearErrors')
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

ok('负向对照⑦：删掉回执 FileOpen 前的 ClearErrors → error flag 判据变红（0 字节收据的成因）', () =>
  mustFlag('no-clearerrors-result', dropClearErrorsBefore(nsh, /^\s*FileOpen \$0 "\$ispartaResultPath"/), /^NO-CLEARERRORS/))

ok('负向对照⑧：删掉日志 FileOpen 前的 ClearErrors → error flag 判据变红（日志只剩一行的成因）', () =>
  mustFlag('no-clearerrors-log', dropClearErrorsBefore(nsh, /^\s*FileOpen \$1 \$ispartaLogPath/), /^NO-CLEARERRORS/))

ok('负向对照⑨：删掉错误分支里的 FileClose → 句柄泄漏判据变红（success 收据写不进去的成因）', () => {
  const mutated = nsh.replace(/(\$\{If\}\s+\$\{errors\}[\s\S]{0,600}?)(\n[ \t]*FileClose \$0)/, '$1')
  assert(mutated !== nsh, '变异失败：错误分支里没找到 FileClose $0')
  return mustFlag('handle-leak', mutated, /^HANDLE-LEAK-IN-ERROR-BRANCH/)
})

ok('负向对照⑩：删掉日志函数里全部 FileClose → 句柄未关判据变红', () => {
  const mutated = nsh.replace(/[ \t]*FileClose \$1\r?\n/g, '')
  assert(mutated !== nsh, '变异失败：没找到 FileClose $1')
  return mustFlag('handle-not-closed', mutated, /^HANDLE-NOT-CLOSED/)
})

ok('负向对照⑪：删掉日志的读回旧内容 → 真追加判据变红（又只剩最后一行）', () => {
  const mutated = nsh.replace(/[ \t]*FileRead \$1 \$2\r?\n/, '')
  assert(mutated !== nsh, '变异失败：没找到 FileRead')
  return mustFlag('log-not-append', mutated, /^LOG-NOT-APPEND/)
})

ok('负向对照⑫：把用户目录改回 $APPDATA → 用户目录判据变红（提权时指向 ProgramData）', () =>
  mustFlag('userdir-appdata', nsh.split('$ispartaUserAppData\\Adobe\\CEP\\extensions').join('$APPDATA\\Adobe\\CEP\\extensions'), /^USERDIR-USES-APPDATA/))

ok('负向对照⑬：把日志换行改回反引号转义 → 换行判据变红（真机实测会写成字面量 `r`n）', () => {
  const mutated = nsh.split('$\\r$\\n').join('`r`n')
  assert(mutated !== nsh, '变异失败：没找到 $\\r$\\n')
  return mustFlag('log-backtick', mutated, /^LOG-BACKTICK-ESCAPE/)
})

ok('负向对照⑭：把用户目录改回读 User Shell Folders → 未展开判据变红（拿到字面量 %USERPROFILE%）', () => {
  const mutated = nsh.replace(
    /ReadRegStr\s+\$\d+\s+HKCU\s+"Volatile Environment"\s+"APPDATA"/,
    'ReadRegStr $0 HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders" "AppData"'
  )
  assert(mutated !== nsh, '变异失败：没找到 Volatile Environment 的读取语句')
  return mustFlag('userdir-unexpanded', mutated, /^USERDIR-UNEXPANDED/)
})

ok('负向对照⑮：删掉 Volatile Environment 的 APPDATA 读取 → 用户目录判据变红', () => {
  // 该语句在安装器与卸载器两个函数里各有一份，必须全删，否则另一份仍能命中判据
  const mutated = nsh.split(/[ \t]*ReadRegStr\s+\$\d+\s+HKCU\s+"Volatile Environment"\s+"APPDATA"\r?\n/g).join('')
  assert(mutated !== nsh, '变异失败：没找到 Volatile Environment 的读取语句')
  return mustFlag('userdir-no-volatile', mutated, /^USERDIR-NO-VOLATILE/)
})

ok('负向对照⑯：读回旧内容时又拼一次换行 → 重复换行判据变红（空行指数膨胀）', () => {
  const mutated = nsh.replace(
    /StrCpy \$ispartaLogBuf "\$ispartaLogBuf\$2"/,
    'StrCpy $ispartaLogBuf "$ispartaLogBuf$2$\\r$\\n"'
  )
  assert(mutated !== nsh, '变异失败：没找到读回拼接语句')
  return mustFlag('log-dup-newline', mutated, /^LOG-DUP-NEWLINE/)
})

console.log('\nupdate-receipt-cleanup L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
