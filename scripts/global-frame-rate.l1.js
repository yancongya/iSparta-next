/**
 * L1：globalSetting 启动迁移只跑一次，用户显式填写的值不被反复覆盖（issue #3 后续评论）。
 * 用法：node scripts/global-frame-rate.l1.js
 *
 * 背景：store/index.js 旧版有三段「迁移旧出厂默认值」的逻辑，但都写成无条件
 * 每次启动都跑（帧率 25 / 输出后缀 iSpt / 输出模板 {srcPath}/output），
 * 用户改完重启就被改回，看起来「只生效一次」。现在三段都带一次性标记。
 *
 * 覆盖（每组：老配置迁移一次 + 已迁移配置用户值保住 + 源码守卫）：
 * A) 帧率 frameRateMigrated
 * B) 输出后缀 outputSuffixMigrated
 * C) 输出模板 outputTemplateMigrated
 */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const _ = require('lodash')

const ROOT = path.join(__dirname, '..')
const store = fs.readFileSync(path.join(ROOT, 'src/store/index.js'), 'utf8')
const fnStart = store.indexOf('function migrateLegacyOutputTpl')
const fnEnd = store.indexOf('//init globalSetting')
const start = fnEnd
const end = store.indexOf('// get localstorage data')
assert(fnStart >= 0 && fnEnd > fnStart, '找不到 migrateLegacyOutputTpl')
assert(start >= 0 && end > start, '找不到 globalSetting 迁移块')
// 从生产源码提取真实模板迁移函数，避免守卫用桩函数而漏判模板覆盖。
const migrateFn = store.slice(fnStart, fnEnd)
const migration = store.slice(start, end)

let passed = 0
const failures = []
function ok (name, fn) {
  try {
    fn()
    passed++
    console.log('  PASS', name)
  } catch (error) {
    failures.push(name + ': ' + error.message)
    console.log('  FAIL', name, error.message)
  }
}

// 只关心三组迁移，其余依赖给最小可运行桩（出厂默认与生产一致）。
const defaultState = {
  language: 'system',
  options: {
    frameRate: 25,
    frameRemap: { enabled: false, targetFrameRate: 12 },
    outputSuffix: '',
    sizeLimit: { unit: 'MB', maxMB: 1, maxBytes: 1048576 },
    outputTo: { mode: 'beside', template: '{srcPath}' },
    seqDirTemplate: '{srcDir}/{compName}',
    floyd: { checked: true, value: 0.35 },
    quality: { checked: true, value: 80 },
    preserveBitDepth: false,
    palette: { mode: 'quality' }
  }
}

function runTwice (initial) {
  let saved = JSON.parse(JSON.stringify(initial))
  const storage = {
    getItem: (key) => key === 'globalSetting' ? JSON.stringify(saved) : null,
    setItem: (key, value) => { if (key === 'globalSetting') saved = JSON.parse(value) }
  }
  const context = vm.createContext({
    window: { storage },
    storage,
    defaultState,
    _,
    MODE_SYSTEM: 'system',
    SEQ_DIR_DEFAULT_TEMPLATE: defaultState.options.seqDirTemplate,
    console
  })
  // 函数定义只需注入一次；迁移块跑两遍模拟两次启动。
  vm.runInContext(migrateFn, context, { filename: 'src/store/index.js#migrateLegacyOutputTpl' })
  vm.runInContext(migration, context, { filename: 'src/store/index.js#globalSetting-migration' })
  vm.runInContext(migration, context, { filename: 'src/store/index.js#globalSetting-migration' })
  return saved
}

// 全新安装路径：storage 无 globalSetting → 首次初始化分支写带标记的出厂配置 →
// 用户首次会话改三值 → 再次启动走迁移块，断言用户值不被打回（issue #3 同型残留）。
function bootFreshThenEdit (edits) {
  let saved = null
  const storage = {
    getItem: (key) => key === 'globalSetting' ? saved : null, // 存字符串；生产 JSON.parse 期望字符串
    setItem: (key, value) => { if (key === 'globalSetting') saved = value }
  }
  const context = vm.createContext({
    window: { storage },
    storage,
    defaultState,
    _,
    MODE_SYSTEM: 'system',
    SEQ_DIR_DEFAULT_TEMPLATE: defaultState.options.seqDirTemplate,
    console
  })
  vm.runInContext(migrateFn, context, { filename: '#migrateLegacyOutputTpl' })
  vm.runInContext(migration, context, { filename: '#boot-init' }) // 走 if (!globalSetting)
  const initial = JSON.parse(saved)
  assert.strictEqual(initial.frameRateMigrated, true, '初始化分支必须打帧率标记')
  assert.strictEqual(initial.outputSuffixMigrated, true, '初始化分支必须打后缀标记')
  assert.strictEqual(initial.outputTemplateMigrated, true, '初始化分支必须打模板标记')
  Object.assign(initial.options, edits) // 用户首次会话改值
  saved = JSON.stringify(initial)
  vm.runInContext(migration, context, { filename: '#boot-2' })
  vm.runInContext(migration, context, { filename: '#boot-3' })
  return JSON.parse(saved)
}

// ---- A) 帧率 ----
ok('老配置：帧率一次迁移到出厂默认 25 并打标记', () => {
  const out = runTwice({ options: { frameRate: 24 } })
  assert.strictEqual(out.options.frameRate, 25)
  assert.strictEqual(out.frameRateMigrated, true)
})
ok('已迁移配置：用户帧率 30 / 12.5 两次启动后不被重置', () => {
  assert.strictEqual(runTwice({ options: { frameRate: 30 }, frameRateMigrated: true }).options.frameRate, 30)
  assert.strictEqual(runTwice({ options: { frameRate: 12.5 }, frameRateMigrated: true }).options.frameRate, 12.5)
})

// ---- B) 输出后缀 ----
ok('老配置：后缀 iSpt 一次迁移清空并打标记', () => {
  const out = runTwice({ options: { outputSuffix: 'iSpt' } })
  assert.strictEqual(out.options.outputSuffix, '')
  assert.strictEqual(out.outputSuffixMigrated, true)
})
ok('已迁移配置：用户显式后缀 iSpt 两次启动后仍为 iSpt', () => {
  const out = runTwice({ options: { outputSuffix: 'iSpt' }, outputSuffixMigrated: true })
  assert.strictEqual(out.options.outputSuffix, 'iSpt')
})

// ---- C) 输出模板 ----
ok('老配置：模板 {srcPath}/output 一次迁移为主目录并打标记', () => {
  const out = runTwice({ options: { outputTo: { mode: 'beside', template: '{srcPath}/output' } } })
  assert.strictEqual(out.options.outputTo.template, '{srcPath}')
  assert.strictEqual(out.outputTemplateMigrated, true)
})
ok('已迁移配置：用户显式模板 {srcPath}/output 两次启动后仍保留', () => {
  const out = runTwice({
    options: { outputTo: { mode: 'beside', template: '{srcPath}/output' } },
    outputTemplateMigrated: true
  })
  assert.strictEqual(out.options.outputTo.template, '{srcPath}/output')
})

// ---- D) 全新安装：首次会话改值后反复启动不被打回 ----
ok('全新安装：首次会话改三值，之后两次启动仍保住', () => {
  const out = bootFreshThenEdit({
    frameRate: 30,
    outputSuffix: 'iSpt',
    outputTo: { mode: 'beside', template: '{srcPath}/output' }
  })
  assert.strictEqual(out.options.frameRate, 30)
  assert.strictEqual(out.options.outputSuffix, 'iSpt')
  assert.strictEqual(out.options.outputTo.template, '{srcPath}/output')
})

// ---- 源码守卫：三组重置动作都必须位于各自的一次性标记块内 ----
function assertGuarded (label, markerText, resetText) {
  const marker = migration.indexOf(markerText)
  const reset = migration.indexOf(resetText)
  assert(marker >= 0, label + ' 缺少一次性标记 ' + markerText)
  assert(reset > marker, label + ' 的重置动作必须位于标记之后')
  const before = migration.slice(0, marker)
  assert(!before.includes(resetText), label + ' 标记块外不得再执行重置')
}
ok('源码守卫：帧率重置只在一次性标记内', () => {
  assertGuarded('帧率', 'if (!parsed.frameRateMigrated)', 'parsed.options.frameRate = defaultState.options.frameRate')
})
ok('源码守卫：后缀重置只在一次性标记内', () => {
  assertGuarded('后缀', 'if (!parsed.outputSuffixMigrated)', "parsed.options.outputSuffix = ''")
})
ok('源码守卫：模板重置只在一次性标记内', () => {
  assertGuarded('模板', 'if (!parsed.outputTemplateMigrated)', 'migrateLegacyOutputTpl(parsed.options.outputTo.template)')
})
ok('源码守卫：首次初始化分支写入三个一次性标记', () => {
  assert(migration.includes('tempSetting.frameRateMigrated = true'), '初始化缺帧率标记')
  assert(migration.includes('tempSetting.outputSuffixMigrated = true'), '初始化缺后缀标记')
  assert(migration.includes('tempSetting.outputTemplateMigrated = true'), '初始化缺模板标记')
  assert(migration.includes('_.cloneDeep(defaultState)'), '初始化必须用 cloneDeep 副本，避免污染 Vuex state')
})

console.log('\n' + passed + ' passed, ' + failures.length + ' failed')
if (failures.length) {
  failures.forEach((f) => console.error(f))
  process.exit(1)
}
