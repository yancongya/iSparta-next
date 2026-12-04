/**
 * 守卫：docs/AUTO-UPDATE-CACHE.md 与实现保持一致（issue #5）。
 *
 * 这份文档的每个路径都来自源码 / 实机，不能凭记忆写。路径一旦在代码里改了
 * 而文档没跟上，用户按文档去清缓存就会找不到目录——正是 issue #5 要避免的。
 *
 * 检查：
 *  1) 文档存在，且四类关键结论都在（updater 缓存目录、pending、tmpdir 落点、CEP 会累积）；
 *  2) 目录名与 package.json.name 推导值一致（electron-builder 默认 <name>-updater）；
 *  3) 各通道的落盘代码仍符合文档描述（cepUpdater / macPkgUpdate / cep-bridge）；
 *  4) README 中英都登记了该文档与导航行；
 *  5) 负向对照：把文档里的目录名改掉 / 删掉链接，同一批判据必须变红。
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

ok('明确说明「唯一会累积的是 CEP 通道」并给手动清理', () => {
  assert(/会累积|会留下旧安装包/.test(doc), '没点明累积风险')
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

ok('CEP 安装成功后删当前包、且不清扫其它版本（文档「会累积」的依据）', () => {
  const src = read('targets/cep/lib/cep-bridge.js')
  assert(/installState\.status === 'success'[\s\S]{0,160}unlinkSync\(file\)/.test(src),
    'CEP 成功安装后不再删当前包，文档 §3 需同步')
  const start = src.indexOf('function startDownload')
  const end = src.indexOf('function cancelDownload')
  assert(start >= 0 && end > start, '找不到 startDownload 实现')
  const body = src.slice(start, end)
  assert(!/readdirSync/.test(body),
    'CEP 下载开始清扫同目录旧包了 —— 累积风险已消失，请更新文档 §3 的结论')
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

console.log('\nupdate-cache-doc L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
