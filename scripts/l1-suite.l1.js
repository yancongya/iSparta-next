/**
 * L1：测试基建自检（纯 Node，秒级）
 * 用法：node scripts/l1-suite.l1.js
 *
 * 为什么需要它：守卫本身也会过期。2026-12-04 之前——
 *   · 43 支守卫没有聚合入口，只能逐条手敲，于是 4 支悄悄红了很久没人发现；
 *   · 其中 28 支没进 AGENTS 文档，新人/Agent 根本不知道该跑什么；
 *   · CI 一个都不跑，lint 之外的退化完全不可见。
 * 这条守卫把"基建本身"钉住：入口在、CI 在、文档覆盖齐、命名统一。
 *
 * 覆盖：
 *  1) package.json 的 test 脚本指向 scripts/dev/test.js，且 check.js 认识 test 子命令；
 *  2) test.js 真的按目录发现 *.l1.js（而不是写死清单）；
 *  3) checks.yml 跑 lint + npm test + CEP 守卫；build.yml / release.yml 出包前也跑 npm test；
 *  4) 每支守卫都登记在 AGENTS.md（防文档漂移）；
 *  5) 命名统一 <域>-<点>.l1.js（历史 camelCase 允许，禁空格 / 下划线）。
 */
const assert = require('assert')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
let passed = 0
const failures = []
function ok (name, fn) {
  try { fn(); passed++; console.log('  PASS ' + name) } catch (e) { failures.push(name + ': ' + e.message); console.log('  FAIL ' + name + '  ' + e.message) }
}

const guards = fs.readdirSync(path.join(ROOT, 'scripts'))
  .filter((f) => /\.l1\.js$/.test(f))
  .sort()

/** 文档里没提到的守卫（大小写不敏感；允许写成不带 .l1.js） */
function undocumented (doc, names) {
  return names.filter((n) => doc.indexOf(n) < 0 && doc.indexOf(n.replace(/\.l1\.js$/, '')) < 0)
}

ok('package.json 暴露 npm test -> scripts/dev/test.js', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.strictEqual(pkg.scripts.test, 'node scripts/dev/test.js')
})

ok('check.js 认识 test 子命令并参与 all', () => {
  const src = read('scripts/dev/check.js')
  assert(/const known = \[[^\]]*'test'[^\]]*\]/.test(src), 'known 子命令列表缺 test')
  assert(/opt\.cmd === 'test' \|\| opt\.cmd === 'all'/.test(src), 'test 未并入 all')
})

ok('聚合入口按目录发现守卫（不是写死清单）', () => {
  const src = read('scripts/dev/test.js')
  assert(/readdirSync\(DIR\)/.test(src), '没用 readdirSync 扫目录')
  assert(/\\\.l1\\\.js\$/.test(src), '没按 .l1.js 后缀过滤')
  assert(/process\.execPath/.test(src), '没走 node 可执行文件启动子进程')
})

ok('双击包装 run-test.cmd 存在且转调 test.js', () => {
  const cmd = read('scripts/dev/run-test.cmd')
  assert(/scripts\\dev\\test\.js/.test(cmd))
})

ok('checks.yml 在 push / PR 上跑 lint + npm test + CEP 守卫', () => {
  const wf = read('.github/workflows/checks.yml')
  assert(/pull_request:/.test(wf), '缺 PR 触发')
  assert(/npm run lint/.test(wf))
  assert(/npm test/.test(wf))
  assert(/check\.js cep/.test(wf))
})

ok('出包 / 发版流水线出包前先跑 npm test', () => {
  ;['.github/workflows/build.yml', '.github/workflows/release.yml'].forEach((p) => {
    assert(/- name: L1 guards\s*\n\s*run: npm test/.test(read(p)), p + ' 缺 npm test 门禁')
  })
})

ok('每支守卫都登记在 AGENTS.md（防文档漂移）', () => {
  const doc = read('AGENTS.md')
  const missing = undocumented(doc, guards)
  assert.strictEqual(missing.length, 0, '未登记：' + missing.join(', ') + '（补进 §1.2 域归属清单）')
})

ok('负向对照：未登记的守卫会被同一函数检出', () => {
  const doc = read('AGENTS.md')
  const fake = ['__not-a-real-guard__.l1.js'].concat(guards.slice(0, 2))
  const missing = undocumented(doc, fake)
  assert.deepStrictEqual(missing, ['__not-a-real-guard__.l1.js'], '同一函数必须能挑出未登记项')
})

ok('守卫命名统一 <域>-<点>.l1.js（允许历史 camelCase，禁空格/下划线）', () => {
  const bad = guards.filter((f) => !/^[A-Za-z0-9][A-Za-z0-9-]*\.l1\.js$/.test(f))
  assert.strictEqual(bad.length, 0, '命名不合规：' + bad.join(', '))
})

/* 负向对照必须用「内存变异」，不能拿 `git show HEAD:` 取旧实现：
   修复一入库，HEAD 就是修复后代码，对照会静默失效（4 支老守卫即因此坏掉）。 */
function usesHeadContrast (src) {
  // 先剥注释：注释里写「以前用 git show HEAD」是允许的，不算违规
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
  return /execSync\(\s*['"]git show/.test(code) ||
    /execSync\(\s*['"]git['"]\s*,\s*\[\s*['"]show['"]/.test(code) ||
    /['"]show HEAD:/.test(code)
}
function headContrastUsers (names) {
  return names.filter((f) => usesHeadContrast(read('scripts/' + f)))
}

ok('守卫不再用 git show HEAD 取「修复前代码」（改用内存变异）', () => {
  // 排除自身：本文件的正则里就带着 `show HEAD:` 字面量
  const offenders = headContrastUsers(guards.filter((f) => f !== 'l1-suite.l1.js'))
  assert.strictEqual(offenders.length, 0, '仍在用 HEAD 对照：' + offenders.join(', ') + '（改成内存里改回旧写法）')
})

ok('负向对照：注释里的 git show HEAD 不误判、真实调用能被挑出', () => {
  const commented = '// 以前用 `git show HEAD:x` 取旧实现\n/* execSync("git", ["show", "HEAD:y"]) */\n'
  assert.strictEqual(usesHeadContrast(commented), false, '注释被误判成违规')
  const real = read('scripts/l1-suite.l1.js') + "\nconst s = execSync('git', ['show', 'HEAD:package.json'])\n"
  assert.strictEqual(usesHeadContrast(real), true, '真实调用没被检出')
})

console.log('\nl1-suite L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
