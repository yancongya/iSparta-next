/**
 * L1：安装向导必须保留「选目录 + 选组件」两页（assisted 模式）
 * 用法：node scripts/nsis-wizard.l1.js
 *
 * 背景（真机连续多轮「双击直接安装」的根因）：
 *   electron-builder.yml 的 `nsis.oneClick: true` → builder 用 oneClick.nsh 模板，
 *   只有进度页 + 完成页，**没有任何可交互页**；`allowToChangeInstallationDirectory`
 *   在 oneClick 下还会被 builder 判为非法配置（NsisTarget.js 硬校验）。
 *   两项必须同改：oneClick: false + allowToChangeInstallationDirectory: true。
 *   改成 assisted 后：
 *     · 目录页（MUI_PAGE_DIRECTORY）由 assistedInstaller.nsh 的 !ifdef 打开
 *     · 组件页住本仓库 build/installer.nsh 的 customPageAfterChangeDir 宏
 *   静默更新（/S）与自动更新（--updated）的安全性已由 NSIS 探针实测：
 *     · /S 下自定义页 pre 回调完全不被调用 → 不会卡页面
 *     · --updated 时 skipPageIfUpdated 跳过目录页 → 沿用注册表旧目录
 *
 * 本脚本锁三件事：
 *   ① yml 两个开关必须是 assisted 组合
 *   ② 组件页宏必须真的有页（PageEx custom + pre/leave 回调 + nsDialogs 依赖）
 *   ③ 静默分支必须回填 CepOnly、customInstall 必须按选择写 CepOnly
 *      （否则静默更新会把「仅装扩展」的用户塞上桌面版）
 * 负向对照全部在内存里变异，确认判据会红。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const YML = 'electron-builder.yml'
const NSH = 'build/installer.nsh'
const MAINTENANCE_DIRECTORY = 'build/installer-maintenance-directory.nsh'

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
const yml = read(YML)
const nsh = read(NSH)

/** 取 nsis 段（从 `nsis:` 到下一个顶层键），避免误匹配其他段的同名键 */
function nsisSection (source) {
  const m = source.match(/^nsis:[\s\S]*?(?=^\S|(?![\s\S]))/m)
  return m ? m[0] : ''
}
const nsis = nsisSection(yml)

/** 取某个 !macro NAME ... !macroend 的正文 */
function macroBody (source, name) {
  const start = source.indexOf('!macro ' + name)
  if (start < 0) return null
  const end = source.indexOf('!macroend', start)
  if (end < 0) return null
  return source.slice(start, end)
}

/* ---------- ① yml 开关 ---------- */

ok('oneClick: false（oneClick 模板没有任何可交互页，双击即直接安装）', () => {
  if (!nsis) return '找不到 nsis 段'
  const m = nsis.match(/^\s*oneClick:\s*(\S+)/m)
  if (!m) return 'nsis 段没有 oneClick 键'
  return m[1] === 'false' ? null : '当前 oneClick: ' + m[1] + '，必须为 false（assisted 向导）'
})

ok('allowToChangeInstallationDirectory: true（目录页的总开关）', () => {
  if (!nsis) return '找不到 nsis 段'
  const m = nsis.match(/^\s*allowToChangeInstallationDirectory:\s*(\S+)/m)
  if (!m) return 'nsis 段没有 allowToChangeInstallationDirectory 键'
  return m[1] === 'true' ? null : '当前值 ' + m[1] + '，必须为 true 才会插入 MUI_PAGE_DIRECTORY'
})

ok('perMachine 仍为 true（assisted 不等于放开安装范围）', () => {
  if (!nsis) return '找不到 nsis 段'
  const m = nsis.match(/^\s*perMachine:\s*(\S+)/m)
  if (!m) return 'nsis 段没有 perMachine 键'
  return m[1] === 'true' ? null : '当前值 ' + m[1] + '，本项目固定全机安装'
})

/* ---------- ② 组件页 ---------- */

ok('NSIS 每条自定义界面文案都有三语资源，英文在语言清单首位', () => {
  if (!/installerLanguages:\s+- en_US\s+- zh_CN\s+- zh_TW/.test(nsis)) return '语言清单不完整或默认项不正确'
  const strings = read('build/installer-strings.nsh')
  const keys = new Set(Array.from(nsh.matchAll(/\$\((IsParta\w+)\)/g), (match) => match[1]))
  if (!keys.size) return '安装器未引用任何本地化文案'
  for (const key of keys) {
    for (const lang of ['1033', '2052', '1028']) {
      const entries = strings.match(new RegExp('^LangString ' + key + ' ' + lang + ' ".+"$', 'gm'))
      if (!entries || entries.length !== 1) return key + ' 缺少唯一的语言项 ' + lang
    }
  }
  return null
})

ok('已有安装在目录页前选择维护操作，首次安装和静默更新跳过操作页', () => {
  const entry = macroBody(nsh, 'customWelcomePage')
  if (!entry || !/PageCallbacks ispartaMaintenancePage ispartaMaintenanceLeave/.test(entry)) return '没有注册维护首页'
  if (!/\$\{If\} \$\{Silent\}\s+\$\{OrIf\} \$\{isUpdated\}\s+\$\{OrIf\} \$ispartaInstalledDir == ""\s+Abort/.test(entry)) {
    return '首次安装或自动更新会错误进入维护首页'
  }
  for (const action of ['Change', 'Repair', 'Reinstall', 'Uninstall']) {
    if (!entry.split('\n').some((line) => line.includes('NSD_CreateRadioButton') && line.includes('$(IsParta' + action + ')'))) {
      return '缺少维护操作：' + action
    }
  }
  return null
})

ok('修复沿用安装位置与选装内容，重装只跳过目录页', () => {
  const directory = read(MAINTENANCE_DIRECTORY)
  if (!/repair"[\s\S]+reinstall"\s+Abort/.test(directory)) return '修复和重装须锁定原目录'
  if (!/StrCpy \$ispartaInstallDesktop \$ispartaPreviousDesktop\s+StrCpy \$ispartaInstallAe \$ispartaPreviousAe/.test(nsh)) {
    return '修复未恢复已有安装内容'
  }
  if (!/\$ispartaMaintenanceAction == "repair"\s+Abort/.test(nsh) ||
      !/PageCallbacks ispartaRepairConfirm/.test(nsh)) return '修复未跳过组件页或缺少确认'
  if (!/\$\{ElseIf\} \$INSTDIR != \$ispartaInstalledDir\s+Call instFilesPre/.test(nsh)) {
    return '沿用原来的自定义目录时不能再次追加产品名子目录'
  }
  return null
})

ok('先显示卸载范围，只有移除全部已装内容才调用整套卸载器', () => {
  const entry = macroBody(nsh, 'customWelcomePage')
  if (!entry || !/PageCallbacks ispartaUninstallSelectPage ispartaUninstallSelectLeave/.test(entry)) return '卸载范围页未注册'
  const firstLeave = entry.slice(entry.indexOf('Function ispartaMaintenanceLeave'), entry.indexOf('Function ispartaUninstallSelectPage'))
  if (/\bExec\b/.test(firstLeave)) return '选择卸载后直接进入整套卸载'
  if (!/\$ispartaRemoveDesktop == \$ispartaPreviousDesktop\s+\$\{AndIf\} \$ispartaRemoveAe == \$ispartaUninstallHasAe\s+ClearErrors\s+Exec/.test(entry)) {
    return '未按全部已装内容的选择判定整套卸载'
  }
  if (!/\$\(IsPartaRequireRemoval\)"\s+Abort/.test(entry)) return '空选择未被拦截'
  return null
})

ok('部分卸载只更新所移除内容对应的注册状态', () => {
  const entry = macroBody(nsh, 'customWelcomePage')
  if (!/Delete "\$ispartaInstalledDir[^\r\n]+APP_EXECUTABLE_FILENAME/.test(entry) ||
      !/WriteRegStr[^\r\n]+CepOnly "1"/.test(entry)) return '桌面版路径未停用或未保留仅扩展状态'
  if (!/Call ispartaRemoveExactCepCopy/.test(entry) || !/WriteRegStr[^\r\n]+AeSelected "0"/.test(entry)) {
    return 'CEP 扩展移除后未记录取消安装'
  }
  return null
})

ok('组件页依赖 nsDialogs.nsh 已显式引入（perMachine 下 builder 不会自动带）', () => {
  return /!\s*include\s+"nsDialogs\.nsh"/.test(nsh) ? null : '缺少 !include "nsDialogs.nsh"'
})

ok('customPageAfterChangeDir 宏非空且注册了 PageEx 自定义页', () => {
  const b = macroBody(nsh, 'customPageAfterChangeDir')
  if (b == null) return '找不到 customPageAfterChangeDir 宏'
  if (!/PageEx\s+custom/.test(b)) return '宏里没有 PageEx custom，组件页不会出现'
  if (!/PageCallbacks\s+ispartaComponentsPre\s+ispartaComponentsLeave/.test(b)) {
    return 'PageCallbacks 缺 pre/leave 回调'
  }
  if (!/Function\s+ispartaComponentsPre/.test(b)) return '缺 ispartaComponentsPre'
  if (!/Function\s+ispartaComponentsLeave/.test(b)) return '缺 ispartaComponentsLeave'
  return null
})

ok('组件页静默时 Abort（/S 更新不弹页）', () => {
  const b = macroBody(nsh, 'customPageAfterChangeDir')
  if (b == null) return '找不到 customPageAfterChangeDir 宏'
  const pre = b.slice(b.indexOf('Function ispartaComponentsPre'))
  return /\$\{if\}\s+\$\{Silent\}[\s\S]{0,80}Abort/.test(pre)
    ? null : 'ispartaComponentsPre 开头没有 ${if} ${Silent} Abort，静默更新会卡在组件页'
})

ok('组件页有「至少选一个」的兜底校验', () => {
  const b = macroBody(nsh, 'customPageAfterChangeDir')
  if (b == null) return '找不到 customPageAfterChangeDir 宏'
  return /MessageBox[^\r\n]+\$\(IsPartaRequireComponent\)/.test(b) ? null : 'leave 回调里没有「至少选一个组件」校验，可能装出空包'
})

/* ---------- ③ CepOnly 状态闭环 ---------- */

function restoresDesktopSelection (source) {
  const init = macroBody(source, 'customInit')
  return /ReadRegStr\s+\$1\s+SHELL_CONTEXT[^\n]*CepOnly\s+ClearErrors\s+\$\{if\}\s+\$1\s+==\s+"1"\s+StrCpy\s+\$ispartaInstallDesktop\s+"0"/.test(init)
}

ok('customInit restores the CEP-only selection', () => {
  return restoresDesktopSelection(nsh) ? null : 'Missing CepOnly restore'
})

ok('customInstall 按最终选择写 CepOnly（1=仅扩展，0=含桌面）', () => {
  const inst = macroBody(nsh, 'customInstall')
  if (inst == null) return '找不到 customInstall 宏'
  if (!/WriteRegStr\s+SHELL_CONTEXT\s+"\$\{INSTALL_REGISTRY_KEY\}"\s+CepOnly\s+"1"/.test(inst)) {
    return '桌面版未选时没有写 CepOnly "1"'
  }
  if (!/WriteRegStr\s+SHELL_CONTEXT\s+"\$\{INSTALL_REGISTRY_KEY\}"\s+CepOnly\s+"0"/.test(inst)) {
    return '没有写 CepOnly "0" 的正常分支'
  }
  return null
})

ok('桌面版未选时删除快捷方式（仅扩展用户不应残留桌面入口）', () => {
  const inst = macroBody(nsh, 'customInstall')
  if (inst == null) return '找不到 customInstall 宏'
  return /Delete\s+"\$newDesktopLink"/.test(inst) && /Delete\s+"\$newStartMenuLink"/.test(inst)
    ? null : 'customInstall 没有按选择删除桌面 / 开始菜单快捷方式'
})

/* ---------- 负向对照：内存变异，同一判据必须变红 ---------- */

ok('负向对照①：yml 改回 oneClick: true → 目录页判据变红', () => {
  // 只改键行（行首锚定），不能用裸 /oneClick:\s*false/ —— 注释里也有「oneClick:false」字样
  const mutated = nsis.replace(/^(\s*oneClick:\s*)false(\s*)$/m, '$1true$2')
  if (mutated === nsis) return '变异未命中：nsis 段没有 oneClick: false 键行'
  const m = mutated.match(/^\s*oneClick:\s*(\S+)/m)
  return (m && m[1] === 'true') ? null : '改回 oneClick: true 后仍被判通过'
})

ok('负向对照②：组件页宏清空 → 页存在判据变红', () => {
  const b = macroBody(nsh, 'customPageAfterChangeDir')
  if (b == null) return '找不到宏，无法变异'
  const mutated = nsh.replace(b, '!macro customPageAfterChangeDir\n!macroend\n')
  if (mutated === nsh) return '变异未命中'
  const mb = macroBody(mutated, 'customPageAfterChangeDir')
  return (mb && /PageEx\s+custom/.test(mb)) ? '清空宏后仍被判通过' : null
})

ok('负向对照③：静默分支去掉 CepOnly 回填 → 回填判据变红', () => {
  const init = macroBody(nsh, 'customInit')
  if (init == null) return '找不到 customInit，无法变异'
  const mutatedInit = init.replace(/[ \t]*ReadRegStr\s+\$1\s+SHELL_CONTEXT[^\n]*CepOnly[^\n]*\r?\n/, '')
  if (mutatedInit === init) return '变异未命中：没找到 CepOnly 读取行'
  const mutated = nsh.replace(init, mutatedInit)
  return restoresDesktopSelection(mutated) ? 'Missing restore should fail' : null
})

ok('负向对照④：leave 回调去掉「至少选一个」→ 兜底判据变红', () => {
  const b = macroBody(nsh, 'customPageAfterChangeDir')
  if (b == null) return '找不到宏，无法变异'
  const mutated = nsh.replace(b, b.replace(/\$\(IsPartaRequireComponent\)/, 'Select any component'))
  if (mutated === nsh) return '变异未命中'
  const mb = macroBody(mutated, 'customPageAfterChangeDir')
  return (mb && /\$\(IsPartaRequireComponent\)/.test(mb)) ? '改掉文案后仍被判通过' : null
})

console.log('\nnsis-wizard L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
