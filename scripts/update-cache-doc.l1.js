/**
 * 守卫：docs/AUTO-UPDATE-CACHE.md 与实现保持一致（issue #5）。
 *
 * 这份文档的每个路径都来自源码 / 实机，不能凭记忆写。路径一旦在代码里改了
 * 而文档没跟上，用户按文档去清缓存就会找不到目录——正是 issue #5 要避免的。
 *
 * 检查：
 *  1) 文档存在，且四类关键结论都在（updater 缓存目录、pending、tmpdir 落点、CEP 稳定别名不累积 + 残片清扫）；
 *  2) 目录名与 package.json.name 推导值一致（electron-builder 默认 <name>-updater）；
 *  3) 各通道的落盘代码仍符合文档描述（cepUpdater / macPkgUpdate / cep-bridge / installer.nsh）；
 *  4) README 中英都登记了该文档与导航行；
 *  5) 负向对照：把文档里的目录名改掉 / 删掉链接 / 改掉 CEP 结论，同一批判据必须变红。
 */
const fs = require('fs')
const path = require('path')
const assert = require('assert')

const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

let passed = 0
const failures = []
function ok (name, fn) {
  try { fn(); passed++; console.log('  PASS ' + name) } catch (e) { failures.push(name + ': ' + e.message); console.log('  FAIL ' + name + '  ' + e.message) }
}

const pkg = JSON.parse(read('package.json'))
const docPath = 'docs/AUTO-UPDATE-CACHE.md'
let doc = ''
try { doc = read(docPath) } catch (e) { doc = '' }

/** electron-builder 的默认缓存目录名：<package.json name>-updater */
const cacheDirName = pkg.name + '-updater'

console.log('\n[update-cache-doc]')

/* ---------- ① 文档本体与关键结论 ---------- */
ok('文档存在且不是空壳', () => {
  assert(doc.length > 1200, '文档过短或缺失')
  assert(/自动更新/.test(doc) && /清理/.test(doc))
})

ok('写明 electron-updater 缓存根目录与 pending 子目录', () => {
  assert(doc.indexOf('isparta-next-updater') >= 0, '缺 updater 缓存目录名')
  assert(/pending/.test(doc), '缺 pending 子目录')
  assert(/installer\.exe/.test(doc), '缺 installer.exe（差分基准）说明')
})

ok('写明 tmp 落点（桌面 pkg 与 CEP 安装包）', () => {
  assert(/iSparta\\update/.test(doc) && /iSparta\/update/.test(doc), '缺 os.tmpdir()/iSparta/update 两种写法')
  assert(/%TEMP%/.test(doc) && /\$TMPDIR/.test(doc), '缺 %TEMP% / $TMPDIR 的平台写法')
})

ok('写明 CEP 用稳定别名（不累积）与两种自动清扫的残片', () => {
  assert(/稳定别名/.test(doc) && /同名覆盖/.test(doc), '没写明 CEP 用稳定别名、同名覆盖')
  assert(/\.part/.test(doc) && /\.self-update/.test(doc), '缺 .part / .self-update 两种残片')
  assert(/最多 1 个整包/.test(doc), '没写明整包上限')
  assert(/Remove-Item/.test(doc) && /rm -rf/.test(doc), '缺清理命令')
})

/* ---------- ② 目录名与实现推导一致 ---------- */
ok('缓存目录名与 package.json name 推导的 <name>-updater 一致', () => {
  assert.strictEqual(cacheDirName, 'isparta-next-updater')
  assert(doc.indexOf(cacheDirName) >= 0, '文档里的目录名与推导值不一致：' + cacheDirName)
})

ok('已构建的 app-update.yml（若存在）与推导值一致', () => {
  const p = 'dist/win-unpacked/resources/app-update.yml'
  if (!fs.existsSync(path.join(ROOT, p))) { return } // dist 不入库，缺失时跳过
  const yml = read(p)
  const m = yml.match(/updaterCacheDirName:\s*(\S+)/)
  assert(m, 'app-update.yml 缺 updaterCacheDirName')
  assert.strictEqual(m[1], cacheDirName, '构建产物目录名与 package.json 推导不一致')
})

/* ---------- ③ 各通道代码仍符合文档描述 ---------- */
ok('CEP 安装包落点仍是 os.tmpdir()/iSparta/update', () => {
  const src = read('src/util/cepUpdater.js')
  assert(/function installerDir[\s\S]{0,160}os\.tmpdir\(\)[\s\S]{0,80}'iSparta'[\s\S]{0,40}'update'/.test(src),
    'installerDir 变了，文档 §3 需同步')
})

ok('macOS 桌面 pkg 仍是 os.tmpdir()/iSparta/update + 装完删除', () => {
  const src = read('src/util/macPkgUpdate.js')
  assert(/path\.join\(os\.tmpdir\(\),\s*'iSparta',\s*'update'\)/.test(src), 'macPkg 落点变了')
  assert(/readdirSync\(dir\)/.test(src), '不再清扫同目录旧 pkg，文档 §2 需同步')
  // 「装完删掉当前 pkg」在 autoUpdate.quitAndInstall 里（macPkg 只负责下载与装）
  const auto = read('src/util/autoUpdate.js')
  assert(/installed-version-mismatch/.test(auto) && /unlinkSync\(state\.file\)/.test(auto),
    '装完不再删 pkg，文档 §2 需同步')
})

ok('CEP 成功删包、失败留包、下载前清两种残片、安装中拒下载（文档 §3 的依据）', () => {
  const src = read('targets/cep/lib/cep-bridge.js')
  assert(/installState\.status === 'success'[\s\S]{0,160}unlinkSync\(file\)/.test(src),
    'CEP 成功安装后不再删当前包，文档 §3 需同步')
  const start = src.indexOf('function startDownload')
  const end = src.indexOf('function cancelDownload')
  assert(start >= 0 && end > start, '找不到 startDownload 实现')
  const body = src.slice(start, end)
  assert(body.indexOf('sweepUpdateResidue(dest)') >= 0,
    '下载前不再清扫残片，文档 §3 的「下载开始前」一行需同步')
  assert(/installState\.status === 'installing'/.test(body),
    '安装中护栏没了，文档 §3 的「安装进行中」一行需同步')
  const sweepAt = src.indexOf('function sweepUpdateResidue')
  assert(sweepAt >= 0, '找不到 sweepUpdateResidue 实现')
  const sweep = src.slice(sweepAt, start)
  assert(/\.part'/.test(sweep) && /\.self-update'/.test(sweep),
    '清扫的残片后缀变了，文档 §3 的残片清单需同步')
  assert(!/readdirSync/.test(sweep),
    '清扫改成 readdir 扫目录了，文档 §3 的「点名删除、不扫目录」需同步')
  assert(!/unlinkSync\(dest\)/.test(sweep),
    '清扫开始删整包了，文档 §3 的「整包上限 1 个」需同步')
})

/* ---------- ④ README 中英登记 ---------- */
ok('README 中文登记了说明与导航行', () => {
  const s = read('README.md')
  assert(s.indexOf(docPath) >= 0, '正文没有链接到 ' + docPath)
  assert(/\| \[`docs\/AUTO-UPDATE-CACHE\.md`\]/.test(s), '文档导航表缺该行')
})

ok('README 英文登记了说明与导航行', () => {
  const s = read('README.en.md')
  assert(s.indexOf(docPath) >= 0, '正文没有链接到 ' + docPath)
  assert(/\| \[`docs\/AUTO-UPDATE-CACHE\.md`\]/.test(s), 'docs map 缺该行')
})

/* ---------- ⑤ 负向对照：内存里破坏文档，同一批判据必须变红 ---------- */
const claimsUpdaterDir = (text) => text.indexOf(cacheDirName) >= 0 &&
  /pending/.test(text) && /installer\.exe/.test(text)
const claimsTmpDir = (text) => /iSparta\\update/.test(text) && /iSparta\/update/.test(text)
const linksDoc = (text) => text.indexOf(docPath) >= 0
const claimsCepResidue = (text) => /稳定别名/.test(text) && /同名覆盖/.test(text) &&
  /\.part/.test(text) && /\.self-update/.test(text) && /最多 1 个整包/.test(text)

ok('负向对照①：把缓存目录名改错后「目录名一致」判据变红', () => {
  const mutated = doc.replace(new RegExp(cacheDirName, 'g'), 'isparta-updater-old')
  assert.strictEqual(claimsUpdaterDir(doc), true, '正向文档本应通过')
  assert.strictEqual(mutated.indexOf(cacheDirName) >= 0, false, '变异未命中')
  assert.strictEqual(claimsUpdaterDir(mutated), false, '改错目录名后仍被判通过')
})

ok('负向对照②：抹掉 tmp 落点后「tmp 路径」判据变红', () => {
  const mutated = doc.replace(/iSparta\\update/g, 'somewhere-else').replace(/iSparta\/update/g, 'somewhere-else')
  assert.strictEqual(claimsTmpDir(doc), true, '正向文档本应通过')
  assert.strictEqual(claimsTmpDir(mutated), false, '抹掉 tmp 落点后仍被判通过')
})

ok('负向对照③：去掉 README 里的文档链接后「已登记」判据变红', () => {
  const zh = read('README.md')
  const mutated = zh.split(docPath).join('docs/CHANGELOG.md')
  assert.strictEqual(linksDoc(zh), true, '正向 README 本应含链接')
  assert.strictEqual(linksDoc(mutated), false, '去掉链接后仍被判已登记')
})

ok('负向对照④：把 CEP 的「同名覆盖不累积」改回旧结论后判据变红', () => {
  const mutated = doc
    .split('稳定别名').join('版本化包名')
    .split('同名覆盖').join('跨版本累积')
    .split('最多 1 个整包').join('会留下旧包')
  assert.strictEqual(claimsCepResidue(doc), true, '正向文档本应通过')
  assert.strictEqual(claimsCepResidue(mutated), false, '改回旧结论后仍被判通过')
})

console.log('\nupdate-cache-doc L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
