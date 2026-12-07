/**
 * CEP 版本状态自检（只读，不改任何文件、不联网、纯 Node）。
 *
 * 用法：node scripts/dev/verify-cep-install.cjs
 *
 * 一次报出「各情况」的版本来源与作用域，回答：当前处于哪种更新形态、是否健康。
 *
 * 覆盖的四种情况（版本来源 / 作用域 / 判据）：
 *   ① dev 热更新    ID=io.github.isparta-next.dev  用户级真实目录+junction  无 version.json，看 manifest bundleVer
 *   ② 一体安装 NSIS  ID=io.github.isparta-next     common(x86)             source=nsis
 *   ③ 桌面自刷新    ID=io.github.isparta-next     common 或 user          source=app-self-check
 *   ④ 面板内热更新  ID=io.github.isparta-next     common + 删 user        source=nsis（安装器回执）
 *
 * 已知隐患（本脚本会提示）：
 *   - NSIS 写 version.json 时 payload 路径反斜杠未转义 → JSON.parse 失败 → CEP 读成空版本。
 *
 * 已修（2026-12-06）：桌面自刷新原先只认 64 位 CommonProgramFiles，而安装器（32 位 NSIS）
 *   把扩展装在 (x86) → 桌面自检找不到系统级副本 → 误判作用域为 user → 在用户级重新播种
 *   → 双副本（被删副本 version.json 里 source=app-self-check）。现改为同时探测两个 Common
 *   Files 并优先认领真正存在本扩展的那个，见 src/util/cepSync.js::resolveCommonExtParentCandidates
 *   与守卫 scripts/cep-scope-resolution.l1.js。
 *
 * 输出 PASS/WARN/FAIL 清单 + 情况判定 + 结论；退出码 0=健康，1=发现问题。
 */
'use strict'

const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

const PROD_ID = 'io.github.isparta-next'
const DEV_ID = 'io.github.isparta-next.dev'
const DEV_SUBDIRS = ['ui', 'jsx', 'lib', 'bin', 'css', 'js', 'icons']

const results = []
function record (level, name, detail) {
  results.push({ level, name, detail })
  const tag = level === 'PASS' ? '  PASS ' : level === 'WARN' ? '  WARN ' : '  FAIL '
  console.log(tag + name + (detail ? '  ' + detail : ''))
}
const ok = (name, detail) => record('PASS', name, detail)
const warn = (name, detail) => record('WARN', name, detail)
const fail = (name, detail) => record('FAIL', name, detail)

function extDirs () {
  const isWin = process.platform === 'win32'
  const commonX86Base = isWin
    ? (process.env['CommonProgramFiles(x86)'] || 'C:\\Program Files (x86)\\Common Files')
    : '/Library/Application Support/Adobe/CEP/extensions'
  const common64Base = isWin
    ? (process.env.CommonProgramFiles || 'C:\\Program Files\\Common Files')
    : null
  const userBase = process.env.APPDATA
    ? path.join(process.env.APPDATA, 'Adobe', 'CEP', 'extensions')
    : path.join(os.homedir(), 'Library/Application Support/Adobe/CEP/extensions')
  return {
    commonX86: path.join(commonX86Base, 'Adobe', 'CEP', 'extensions', PROD_ID),
    common64: common64Base ? path.join(common64Base, 'Adobe', 'CEP', 'extensions', PROD_ID) : null,
    user: path.join(userBase, PROD_ID),
    dev: path.join(userBase, DEV_ID),
    receiptDir: process.env.ProgramData
      ? path.join(process.env.ProgramData, 'iSparta', 'update')
      : path.join(os.tmpdir(), 'iSparta', 'update')
  }
}

// 回执是带时间戳的多个文件（install-result-<ts>.json），取 mtime 最新的那份。
function latestReceipt (dir) {
  if (!dir || !fs.existsSync(dir)) return null
  let best = null
  for (const name of fs.readdirSync(dir)) {
    if (!/^install-result.*\.json$/i.test(name)) continue
    const full = path.join(dir, name)
    try {
      const mtime = fs.statSync(full).mtimeMs
      if (!best || mtime > best.mtime) best = { path: full, mtime }
    } catch (_) { /* 忽略读不到的 */ }
  }
  return best
}

function readVersion (dir) {
  if (!dir || !fs.existsSync(dir)) return { exists: false }
  const vj = path.join(dir, 'version.json')
  const mj = path.join(dir, 'CSXS', 'manifest.xml')
  const out = {
    exists: true,
    versionJson: fs.existsSync(vj),
    manifest: fs.existsSync(mj),
    version: null,
    source: null,
    payload: null,
    bundleVer: null,
    bundleId: null,
    mtime: null
  }
  if (out.versionJson) {
    try {
      const doc = JSON.parse(fs.readFileSync(vj, 'utf8'))
      out.version = doc.version || null
      out.source = doc.source || null
      out.payload = doc.payload || null
    } catch (e) {
      out.parseError = e.message
    }
    out.mtime = fs.statSync(vj).mtime.toISOString()
  }
  if (out.manifest) {
    try {
      const xml = fs.readFileSync(mj, 'utf8')
      out.bundleVer = (xml.match(/ExtensionBundleVersion="([^"]*)"/) || [])[1] || null
      out.bundleId = (xml.match(/ExtensionBundleId="([^"]*)"/) || [])[1] || null
    } catch (_) { /* manifest 读不到就留空 */ }
  }
  return out
}

// dev 位形态：真实目录 + 若干 junction 指向源码；没有 version.json 是正常的。
function readDev (dir) {
  if (!dir || !fs.existsSync(dir)) return { exists: false }
  let junctions = 0
  let realDirs = 0
  for (const name of DEV_SUBDIRS) {
    const p = path.join(dir, name)
    try {
      if (fs.lstatSync(p).isSymbolicLink()) junctions++
      else if (fs.statSync(p).isDirectory()) realDirs++
    } catch (_) { /* 缺子目录跳过 */ }
  }
  const m = readVersion(dir)
  return {
    exists: true,
    junctions,
    realDirs,
    bundleVer: m.bundleVer,
    bundleId: m.bundleId,
    manifest: m.manifest,
    versionJson: m.versionJson
  }
}

function fmt (s) {
  if (!s.exists) return '不存在'
  const parts = ['存在']
  if (s.version) parts.push('version=' + s.version)
  if (s.source) parts.push('source=' + s.source)
  if (s.bundleVer) parts.push('bundleVer=' + s.bundleVer)
  if (s.mtime) parts.push('mtime=' + s.mtime)
  return parts.join('  ')
}

function main () {
  const p = extDirs()
  console.log('=== CEP 版本状态自检（只读） ===')
  console.log('生产 ID: ' + PROD_ID + '    dev ID: ' + DEV_ID)
  console.log('')

  // ---------- ① dev 位 ----------
  const dev = readDev(p.dev)
  console.log('--- ① dev 位（用户级，独立 ID）---')
  console.log('  路径: ' + p.dev)
  console.log('  ' + (dev.exists
    ? '存在  junction=' + dev.junctions + '  实体子目录=' + dev.realDirs + '  bundleVer=' + dev.bundleVer + '  bundleId=' + dev.bundleId
    : '不存在'))
  if (!dev.exists) {
    ok('dev 位未挂载（当前不是开发态）')
  } else if (!dev.manifest) {
    fail('dev 位缺 CSXS/manifest.xml，AE 不会加载')
  } else if (dev.bundleId !== DEV_ID) {
    fail('dev 位 bundleId 不符: ' + dev.bundleId + '（应为 ' + DEV_ID + '）')
  } else if (dev.junctions === 0 && dev.realDirs === 0) {
    fail('dev 位无 junction 也无子目录（不是本脚本建的形态，疑似残留）')
  } else {
    ok('dev 位就绪 junction=' + dev.junctions + ' bundleVer=' + dev.bundleVer + '（开发态：改源码关开面板生效）')
  }
  console.log('')

  // ---------- ②③ 生产位：common(x86) / common(64) / user ----------
  const commonX86 = readVersion(p.commonX86)
  const common64 = readVersion(p.common64)
  const user = readVersion(p.user)

  console.log('--- ② 系统级 common (x86) ---')
  console.log('  路径: ' + p.commonX86)
  console.log('  ' + fmt(commonX86))
  console.log('--- 系统级 common (64 位，参照) ---')
  console.log('  路径: ' + (p.common64 || '（非 Windows，不适用）'))
  console.log('  ' + (p.common64 ? fmt(common64) : '不适用'))
  console.log('--- ③ 用户级 user（生产 ID）---')
  console.log('  路径: ' + p.user)
  console.log('  ' + fmt(user))
  console.log('')

  // 结构完整性 + version.json 合法性（三个生产位都查）
  for (const [label, s] of [['common(x86)', commonX86], ['user', user]]) {
    if (!s.exists) {
      ok(label + ' 无扩展目录')
    } else if (s.parseError) {
      fail(label + ' version.json 非法 JSON: ' + s.parseError +
        '（CEP installedExtVersion() 同样 JSON.parse → 读成空版本；payload 路径反斜杠未转义）')
    } else if (!s.versionJson || !s.manifest) {
      fail(label + ' 目录结构不完整：version.json=' + s.versionJson + ' manifest=' + s.manifest +
        '（AE 不会加载；安装器安全门会拒绝覆盖）')
    } else {
      ok(label + ' 结构完整 version=' + s.version + ' source=' + s.source)
    }
  }

  // x86 vs 64 位 common 差异（桌面自刷新路径 bug 的判据）
  if (p.common64 && commonX86.exists !== common64.exists) {
    warn('common 路径 x86 与 64 位不一致：x86=' + commonX86.exists + ' 64=' + common64.exists +
      ' → 桌面自刷新只认 64 位 CommonProgramFiles，可能误判作用域并在 user 重新播种')
  }

  // 双作用域版本一致性（AE 优先 user）
  if (commonX86.exists && commonX86.version && user.exists && user.version) {
    if (commonX86.version === user.version) {
      ok('双作用域版本一致: ' + commonX86.version)
    } else {
      fail('双作用域版本不一致: common=' + commonX86.version + ' user=' + user.version +
        ' → AE 优先加载 user；关闭 AE 后删 user 副本')
    }
  } else if (commonX86.exists && commonX86.version && !user.exists) {
    ok('仅 common 存在（user 已清理），AE 将加载 common ' + commonX86.version)
  } else if (!commonX86.exists && user.exists && user.version) {
    warn('仅 user 存在: ' + user.version + '（NSIS 系统级安装未生效？）')
  } else {
    warn('生产位缺少可读 version，无法判定版本一致性')
  }

  // ---------- ④ 安装回执 ----------
  console.log('')
  console.log('--- ④ 安装回执（NSIS / 面板内热更新）---')
  const receipt = latestReceipt(p.receiptDir)
  console.log('  目录: ' + p.receiptDir)
  if (!receipt) {
    warn('无安装回执（可能未走过 NSIS 自更新，或路径不同）')
  } else {
    console.log('  最新回执: ' + path.basename(receipt.path))
    try {
      const r = JSON.parse(fs.readFileSync(receipt.path, 'utf8'))
      console.log('  内容: ' + JSON.stringify(r))
      if (r.status === 'success') {
        ok('回执 success version=' + r.version)
      } else {
        fail('回执 failed: detail=' + (r.detail || '?') + ' version=' + r.version +
          (r.detail === 'cep-replace-failed' ? '（common 归属无法确认，多为 dev 残留散文件）' : ''))
      }
    } catch (e) {
      fail('回执解析失败: ' + e.message)
    }
  }

  // ---------- 情况判定 ----------
  console.log('')
  console.log('=== 情况判定 ===')
  const sources = [commonX86.source, common64 && common64.source, user.source].filter(Boolean)
  const hasProd = commonX86.exists || (p.common64 && common64.exists) || user.exists
  let scenario
  if (sources.indexOf('nsis') >= 0) scenario = (user.exists ? '②/④ NSIS 安装（有 user 残留，需复核）' : '②/④ NSIS 安装（一体安装或面板内热更新）')
  else if (sources.indexOf('app-self-check') >= 0) scenario = '③ 桌面自刷新'
  else if (hasProd) scenario = '生产位目录存在但版本不可读（version.json 非法 JSON？见上方 FAIL）'
  else if (dev.exists) scenario = '① dev 热更新（仅开发位挂载）'
  else scenario = '未安装生产扩展'
  console.log('  当前形态: ' + scenario)
  if (dev.exists) console.log('  注意: dev 位与生产位独立共存，AE 菜单是两个条目，互不覆盖')

  // ---------- 结论 ----------
  const fails = results.filter(r => r.level === 'FAIL')
  const warns = results.filter(r => r.level === 'WARN')
  console.log('')
  console.log('=== 结论 ===')
  if (fails.length === 0 && warns.length === 0) {
    console.log('OK：版本状态健康。')
  } else if (fails.length === 0) {
    console.log('WARN：无致命问题，但有 ' + warns.length + ' 条提醒（见上）。')
  } else {
    console.log('FAIL：发现 ' + fails.length + ' 个问题 + ' + warns.length + ' 条提醒。')
    console.log('  · version.json 非法 → 修 installer.nsh payload 路径转义后重新出包。')
    console.log('  · 双作用域版本不一致 → 关 AE → 删 user 副本 → 重开 AE。')
    console.log('  · cep-replace-failed → 备份后清理 common 污染目录再重装。')
    console.log('  · dev 位异常 → node scripts/dev/cep-mode.js status 复核，必要时 restore 重建。')
  }
  process.exitCode = fails.length ? 1 : 0
}

main()
