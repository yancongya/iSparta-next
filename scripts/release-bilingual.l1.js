/**
 * L1：发版双语正文三处门禁（纯 Node，不启浏览器、不联网）
 * 用法：node scripts/release-bilingual.l1.js
 *
 * 覆盖（每组均含负向对照：git show HEAD 取修复前真代码，喂同一输入必须变红）：
 *  A) CI bump：英文段标记 + 中英概要条数一致（缺英文段 / 条数不符必须在写版本前被拦）
 *  B) dry-run：拼装步骤不再被跳过，且拼装后完整性校验（表格/详情/compare）存在
 *  C) 烘焙：v3.10.3+ 缺英文段抛错，不再静默回退中文；历史版本仍兜底
 */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const { execFileSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const head = (p) => execFileSync('git', ['show', 'HEAD:' + p], { cwd: ROOT, encoding: 'utf8' })

let passed = 0
let failed = 0
function ok (name, fn) {
  try { fn(); passed++; console.log('  PASS', name) } catch (e) { failed++; console.log('  FAIL', name, e.message) }
}

// 从 release.yml 抽出 bump 步骤里的 node 校验块：
// 去掉首行 fs 读取（守卫直接注入 notes），保留 required + 条数校验主体。
function bumpCheckSource (wf) {
  const start = wf.indexOf("const notes = fs.readFileSync(notesPath, 'utf8')")
  const end = wf.indexOf('if (!resumeVersion) {', start)
  assert(start >= 0 && end > start, 'release.yml 找不到 bump 校验块')
  const block = wf.slice(start, end)
  return block.replace("const notes = fs.readFileSync(notesPath, 'utf8')", '')
}

// 在沙箱里跑校验块：捕获 process.exit 与 console.error，返回是否失败
function runBumpCheck (src, notes) {
  let exited = 0
  const errors = []
  const sandbox = {
    notes,
    process: { exit: (c) => { exited = c } },
    console: { error: (m) => errors.push(String(m)) }
  }
  vm.createContext(sandbox)
  vm.runInContext(src, sandbox, { filename: 'release.yml#bump-check' })
  return { exited, errors }
}

function stripEn (text) {
  return text.replace(/<!-- RELEASE_EN_START -->[\s\S]*?<!-- RELEASE_EN_END -->/, '')
}

function main () {
  console.log('L1 发版双语正文门禁')

  const wf = read('.github/workflows/release.yml')
  const wfHead = head('.github/workflows/release.yml')
  const bake = read('scripts/bake-release-notes.js')
  const bakeHead = head('scripts/bake-release-notes.js')
  const v3610 = read('.github/release-notes/v3.10.6.md')

  // ---- A) CI bump 双语门禁 ----
  const bumpSrc = bumpCheckSource(wf)
  const bumpHeadSrc = bumpCheckSource(wfHead)

  ok('A1 完整文案通过 bump 校验', () => {
    const r = runBumpCheck(bumpSrc, v3610)
    assert.strictEqual(r.exited, 0, '完整文案不应失败: ' + r.errors.join('; '))
  })

  ok('A2 缺英文段被 bump 拦下', () => {
    const r = runBumpCheck(bumpSrc, stripEn(v3610))
    assert.strictEqual(r.exited, 1, '缺英文段必须 exit 1')
    assert(r.errors.some((e) => /RELEASE_EN_START|Update to/.test(e)), '应报英文段缺失')
  })

  ok('A3 英文概要条数不符被拦下', () => {
    // 删掉英文段第一条 "- " 概要，保留标记与标题
    const shaved = v3610.replace(/(<!-- RELEASE_EN_START -->[\s\S]*?## Update to \{\{TAG\}\}\s*)\n- [^\n]+/, '$1')
    const r = runBumpCheck(bumpSrc, shaved)
    assert.strictEqual(r.exited, 1, '条数不符必须 exit 1')
    assert(r.errors.some((e) => /English highlights/i.test(e)), '应报中英条数不一致')
  })

  // 负向对照：修复前 bump 校验块对「缺英文段」不拦（证明门禁确实新增且有效）
  ok('A4 负向对照：修复前缺英文段放行', () => {
    const r = runBumpCheck(bumpHeadSrc, stripEn(v3610))
    assert.strictEqual(r.exited, 0, '修复前应放行缺英文段文案（否则对照无效）')
  })

  // ---- B) dry-run 拼装 + 完整性校验 ----
  function assembleBlock (wf) {
    const start = wf.indexOf('- name: Assemble editorial release notes')
    const end = wf.indexOf('- name: Upload release notes', start)
    assert(start >= 0 && end > start, '找不到 Assemble 步骤')
    return wf.slice(start, end)
  }
  function uploadBlock (wf) {
    const start = wf.indexOf('- name: Upload release notes')
    const end = wf.indexOf('\n  cep-payload:', start)
    assert(start >= 0 && end > start, '找不到 Upload 步骤')
    return wf.slice(start, end)
  }

  ok('B1 拼装步骤不再被 dry_run 跳过', () => {
    assert(!/dry_run\s*!=\s*true/.test(assembleBlock(wf)), 'Assemble 步骤仍有 dry_run 跳过条件')
  })
  ok('B2 上传步骤不再被 dry_run 跳过', () => {
    assert(!/dry_run\s*!=\s*true/.test(uploadBlock(wf)), 'Upload 步骤仍有 dry_run 跳过条件')
  })
  ok('B3 拼装后有完整性校验（表格/详情/compare/双语标题）', () => {
    const block = assembleBlock(wf)
    ;['chineseHeadline', 'englishHeadline', 'detailBody', 'downloadTable', 'changelogLink'].forEach((k) => {
      assert(block.includes(k + ':'), '缺少校验项 ' + k)
    })
    assert(/table=8/.test(block), '校验通过日志应含表格行数')
  })

  ok('B4 负向对照：修复前拼装被 dry_run 跳过', () => {
    assert(/dry_run\s*!=\s*true/.test(assembleBlock(wfHead)), '修复前 Assemble 应带 dry_run 跳过条件（否则对照无效）')
  })

  // ---- C) 烘焙缺英文段抛错 ----
  // 从两个版本源码里抽 englishOf 等价逻辑，用 vm 跑同一输入，证明行为差异
  function englishOfFrom (source) {
    const m = source.match(/function englishOf \(version, raw, match\) \{([\s\S]*?)\n\}/)
    assert(m, '找不到 englishOf 函数')
    return '(function (version, raw, match) {' + m[1] + '\n})'
  }

  const newFn = englishOfFrom(bake)
  ok('C1 新版本有英文段返回英文', () => {
    const sandbox = { MIN_BILINGUAL_VERSION: '3.10.3', compareVersion: (a, b) => a === b ? 0 : (a > b ? 1 : -1), console }
    vm.createContext(sandbox)
    const fn = vm.runInContext(newFn, sandbox)
    const out = fn('3.10.6', '中文原文', ['\nEN text\n', 'EN text'])
    assert.strictEqual(out, 'EN text')
  })

  ok('C2 新版本缺英文段抛错', () => {
    const sandbox = { MIN_BILINGUAL_VERSION: '3.10.3', compareVersion: (a, b) => a === b ? 0 : (a > b ? 1 : -1), console: { warn: () => {} } }
    vm.createContext(sandbox)
    const fn = vm.runInContext(newFn, sandbox)
    assert.throws(() => fn('3.10.6', '中文原文', null), /缺少.*英文段|RELEASE_EN_START/)
  })

  ok('C3 历史版本缺英文段仍兜底中文', () => {
    const sandbox = { MIN_BILINGUAL_VERSION: '3.10.3', compareVersion: (a, b) => a === b ? 0 : (a > b ? 1 : -1), console: { warn: () => {} } }
    vm.createContext(sandbox)
    const fn = vm.runInContext(newFn, sandbox)
    assert.strictEqual(fn('3.10.0', '中文原文', null), '中文原文')
  })

  // 负向对照：修复前内联 `m ? m[1].trim() : raw` —— 缺段静默回退中文，不抛错
  ok('C4 负向对照：修复前缺英文段静默回退', () => {
    assert(!/function englishOf/.test(bakeHead), '修复前源码不应有 englishOf（对照无效）')
    assert(/notesEn\[v\] = m \? m\[1\]\.trim\(\) : raw/.test(bakeHead), '修复前应为内联三元回退')
    const silentFallback = (m, raw) => m ? m[1].trim() : raw
    assert.strictEqual(silentFallback(null, '中文原文'), '中文原文', '修复前应静默回退中文')
  })

  // ---- D) 真实烘焙产物仍与源一致（回归保护） ----
  ok('D1 烘焙脚本可重复执行且 v3.10.6 英文非中文', () => {
    const before = read('src/generated/releaseNotes.js')
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'bake-release-notes.js')], { cwd: ROOT, stdio: 'pipe' })
    const after = read('src/generated/releaseNotes.js')
    assert.strictEqual(before, after, '重复烘焙产物应稳定')
    const enMatch = after.match(/export const RELEASE_NOTES_EN = (\{[\s\S]*?\n\})/)
    const en = JSON.parse(enMatch[1])['3.10.6']
    assert(en && /^## Update to/.test(en), 'v3.10.6 英文段应为英文标题')
    assert(!/[\u4e00-\u9fa5]/.test(en), 'v3.10.6 英文段不应含中文')
  })

  console.log('\nrelease-bilingual L1:', passed, 'passed,', failed, 'failed')
  if (failed) { process.exitCode = 1 }
}

try { main() } catch (e) { console.error(e); process.exitCode = 1 }
