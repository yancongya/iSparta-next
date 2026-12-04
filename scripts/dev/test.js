#!/usr/bin/env node
/**
 * L1 守卫聚合入口 —— 一条命令跑完 scripts/*.l1.js
 *
 *   npm test                          # 全量
 *   npm test -- onboarding landing    # 只跑名字含 onboarding / landing 的
 *   node scripts/dev/test.js --bail    # 首个失败即停
 *   node scripts/dev/test.js --verbose # 同时回显每支守卫的完整输出
 *   node scripts/dev/test.js --list    # 只列清单不执行
 *   node scripts/dev/test.js --timeout 240000
 *
 * 为什么需要它（而不是各跑各的）：
 *   守卫数量已经 40+，靠人记命令必然漏跑；漏跑的后果是断言悄悄过期（2026-12-04
 *   就发现 4 支已经红了没人察觉）。统一入口才能进 CI、才能给「改了什么跑什么」兜底。
 *
 * 约定：每支守卫都是独立 node 进程，**退出码 0 = 通过**；runner 不解析业务输出，
 * 只在失败时把最后一行有意义的输出贴出来当线索（不吞失败、不猜成功）。
 */
const fs = require('fs')
const path = require('path')
const { spawn } = require('child_process')

const ROOT = path.join(__dirname, '..', '..')
const DIR = path.join(ROOT, 'scripts')
const DEFAULT_TIMEOUT = 180000

function parseArgv (argv) {
  const opt = { filters: [], verbose: false, bail: false, list: false, timeout: DEFAULT_TIMEOUT, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '-h' || a === '--help') { opt.help = true } else if (a === '-v' || a === '--verbose') { opt.verbose = true } else if (a === '--bail') { opt.bail = true } else if (a === '--list') { opt.list = true } else if (a === '--timeout') { opt.timeout = Math.max(1000, parseInt(argv[++i], 10) || DEFAULT_TIMEOUT) } else if (a.charAt(0) !== '-') { opt.filters.push(a) }
  }
  return opt
}

function usage () {
  console.log('')
  console.log('  iSparta-next · L1 守卫聚合入口')
  console.log('')
  console.log('  用法：node scripts/dev/test.js [过滤词…] [选项]')
  console.log('')
  console.log('    过滤词      按文件名子串匹配，可给多个（任一命中即跑）')
  console.log('    -v, --verbose   回显每支守卫的完整输出')
  console.log('    --bail          首个失败即停')
  console.log('    --list          只列清单不执行')
  console.log('    --timeout <ms>  单支超时，默认 ' + DEFAULT_TIMEOUT)
  console.log('')
  console.log('  等价：npm test / npm test -- landing')
  console.log('')
}

/** 从各家不统一的输出里尽量抠出「通过/总数」，抠不到就返回 null（不编造） */
function parseCounts (text) {
  // 成对：passed + failed（各家的分隔符有 , / ，/, 混用）
  const pairs = [
    /(\d+)\s+passed\s*[,，/]?\s*(\d+)\s+failed/i,  // 58 passed / 0 failed · 38 passed, 0 failed
    /通过\s*(\d+)\s*\/\s*失败\s*(\d+)/,             // 通过 12 / 失败 0
    /(\d+)\s*\/\s*(\d+)\s*checks?/i                // 4/4 checks passed
  ]
  for (const re of pairs) {
    const m = text.match(re)
    if (m) { return { passed: +m[1], failed: +m[2] } }
  }
  const singles = [
    /(\d+)\s+tests?\s+passed/i,                    // 21 tests passed
    /(\d+)\s+checks?\s+passed/i,                   // 10 checks passed
    /OK \((\d+) checks\)/i,                        // ... L1 OK (5 checks)
    /(\d+)\s+passed/i                              // 6 passed
  ]
  for (const re of singles) {
    const m = text.match(re)
    if (m) { return { passed: +m[1], failed: 0 } }
  }
  return null
}

/** 失败时贴一行最有信息量的输出：优先 stderr 里的断言，其次最后一行 stdout */
function clueOf (stdout, stderr) {
  const errLine = String(stderr).split(/\r?\n/).map(function (l) { return l.trim() })
    .filter(function (l) { return l && !/^at\s/.test(l) && l.indexOf('node:internal') < 0 })[0]
  if (errLine) { return errLine }
  const lines = String(stdout).split(/\r?\n/).map(function (l) { return l.trim() }).filter(Boolean)
  return lines.length ? lines[lines.length - 1] : ''
}

function clip (s, n) {
  const str = String(s || '').replace(/\s+/g, ' ')
  return str.length > n ? str.slice(0, n - 1) + '…' : str
}

function runOne (file, timeout) {
  return new Promise(function (resolve) {
    const started = Date.now()
    const child = spawn(process.execPath, [file], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(function () {
      timedOut = true
      try { child.kill() } catch (e) { /* already gone */ }
    }, timeout)
    child.stdout.on('data', function (b) { stdout += b.toString() })
    child.stderr.on('data', function (b) { stderr += b.toString() })
    child.on('error', function (err) {
      clearTimeout(timer)
      resolve({ file: file, code: 1, stdout: stdout, stderr: String(err && err.message), ms: Date.now() - started, timedOut: false })
    })
    child.on('close', function (code) {
      clearTimeout(timer)
      resolve({
        file: file,
        code: timedOut ? 124 : (code === null ? 1 : code),
        stdout: stdout,
        stderr: stderr,
        ms: Date.now() - started,
        timedOut: timedOut
      })
    })
  })
}

async function main () {
  const opt = parseArgv(process.argv.slice(2))
  if (opt.help) { usage(); return 0 }

  let files = fs.readdirSync(DIR)
    .filter(function (f) { return /\.l1\.js$/.test(f) })
    .sort()
    .map(function (f) { return path.join(DIR, f) })

  if (opt.filters.length) {
    files = files.filter(function (f) {
      const name = path.basename(f)
      return opt.filters.some(function (k) { return name.indexOf(k) >= 0 })
    })
  }

  if (!files.length) {
    console.error('[test] 没有匹配的守卫：' + (opt.filters.join(' ') || '(全部)'))
    return 1
  }

  if (opt.list) {
    files.forEach(function (f) { console.log(path.basename(f)) })
    console.log('\n共 ' + files.length + ' 支')
    return 0
  }

  console.log('')
  console.log('  L1 守卫 · ' + files.length + ' 支' + (opt.filters.length ? '（过滤：' + opt.filters.join(' ') + '）' : '') + ' · 单支超时 ' + opt.timeout + 'ms')
  console.log('  ' + '─'.repeat(64))

  const rows = []
  for (const file of files) {
    const name = path.basename(file).replace(/\.l1\.js$/, '')
    const res = await runOne(file, opt.timeout)
    const ok = res.code === 0
    const counts = parseCounts(res.stdout + '\n' + res.stderr)
    rows.push({ name: name, ok: ok, ms: res.ms, counts: counts, res: res })
    const badge = ok ? '✔' : (res.timedOut ? '⏱' : '✘')
    const detail = ok
      ? (counts ? counts.passed + ' 项' : '')
      : clip(clueOf(res.stdout, res.stderr), 92)
    console.log('  ' + badge + ' ' + name.padEnd(30) + String((res.ms / 1000).toFixed(1) + 's').padStart(7) + '  ' + detail)
    if (!ok && opt.verbose) { console.log(res.stdout); console.log(res.stderr) }
    if (!ok && opt.bail) { console.log('\n  --bail：已停止'); break }
  }

  const failed = rows.filter(function (r) { return !r.ok })
  const skipped = files.length - rows.length
  console.log('  ' + '─'.repeat(64))
  console.log('  汇总：' + (rows.length - failed.length) + ' passed / ' + failed.length + ' failed / ' + files.length + ' total' + (skipped ? '（' + skipped + ' 支未跑）' : ''))
  if (failed.length) {
    console.log('')
    failed.forEach(function (r) { console.log('  ✘ ' + r.name + ' —— ' + clip(clueOf(r.res.stdout, r.res.stderr), 120)) })
  }
  console.log('')
  return failed.length ? 1 : 0
}

main().then(function (code) {
  process.exit(code)
}, function (err) {
  console.error('[test] 意外失败：' + (err && err.stack ? err.stack : err))
  process.exit(1)
})
