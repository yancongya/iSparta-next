/**
 * L1：全局设置保存链路的两类并发/丢字段回归。
 * 用法：node scripts/global-settings-write.l1.js
 *
 * BUG 1「面板保存回滚期间其他入口的写入」：
 *   globalSetting.vue 打开面板时读快照，保存时整包写回；若面板打开期间
 *   任务面板压缩开关 syncGlobalCompression 写了 storage，用户点确认就把
 *   preserveBitDepth / quality.checked 回滚。修复：mergeSettingChanges 叶子级
 *   diff-merge，只覆盖用户本次真正改动的字段。
 *
 * BUG 2「debugLog.enabled 类型异常抹掉用户端口」：
 *   loadSetting 旧写法把 debugLog 整包替换成 { enabled: false }，丢了 port。
 *   修复：normalizeDebugLogSetting 仅归一 enabled，保留其余字段。
 *
 * 不启动浏览器/二进制；纯函数用 vm 沙箱直载（范式同 compression-toggle.l1.js）。
 */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const read = (p) => path.join(__dirname, p)
const stripAll = (src) => src
  .replace(/^import .*$/gm, '')
  .replace(/^export const /gm, 'const ')
  .replace(/^export function /gm, 'function ')
  .replace(/^export default /gm, '')
  .replace(/^export /gm, '')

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

// ---------- 纯函数：globalPrefs ----------
const gpSrc = stripAll(fs.readFileSync(read('../src/util/globalPrefs.js'), 'utf8')) +
  '\n;globalThis.gp = { applyGlobalCompressionPatch, mergeSettingChanges, normalizeDebugLogSetting }'
const gpCtx = { Object, Array, console }
vm.createContext(gpCtx)
vm.runInContext(gpSrc, gpCtx, { filename: 'globalPrefs.vm.js' })
const { mergeSettingChanges, normalizeDebugLogSetting } = gpCtx.gp

const gs = (over) => Object.assign({
  language: 'system',
  options: {
    frameRate: 25,
    loop: false,
    preserveBitDepth: false,
    quality: { checked: true, value: 80 },
    debugLog: { enabled: false, port: 48774 }
  }
}, over || {})

ok('并发修复：面板未动的压缩字段保住期间其他入口的写入', () => {
  const base = gs()
  const edited = gs()
  edited.options.frameRate = 30 // 用户只改了帧率
  const latest = gs()
  latest.options.preserveBitDepth = true // 面板打开期间压缩开关写入
  latest.options.quality.checked = false
  const out = mergeSettingChanges(base, edited, latest)
  assert.strictEqual(out.options.frameRate, 30, '用户改动必须生效')
  assert.strictEqual(out.options.preserveBitDepth, true, '期间写入的字段不得回滚')
  assert.strictEqual(out.options.quality.checked, false, '对象内叶子也不得回滚')
})

ok('叶子级：用户改 quality.value，期间改的 quality.checked 同时保住', () => {
  const base = gs()
  const edited = gs()
  edited.options.quality.value = 60
  const latest = gs()
  latest.options.quality.checked = false
  const out = mergeSettingChanges(base, edited, latest)
  assert.strictEqual(out.options.quality.value, 60)
  assert.strictEqual(out.options.quality.checked, false)
})

ok('用户改动的字段优先于期间写入（同一叶子以用户为准）', () => {
  const base = gs()
  const edited = gs()
  edited.options.loop = true
  const latest = gs()
  latest.options.loop = false
  assert.strictEqual(mergeSettingChanges(base, edited, latest).options.loop, true)
})

ok('归一改动能落盘：基线取归一前原值，归一后的值必须写入', () => {
  // resetVarible 的基线必须是「归一前」的 storage 原值；若取归一后的 setting，
  // 下面的 enabled 归一会被 diff 当成未改，storage 里的字符串值就永远留着。
  const base = gs({ options: { debugLog: { enabled: 'yes', port: 48774 } } })
  const edited = gs({ options: { debugLog: { enabled: false, port: 48774 } } })
  const latest = gs({ options: { debugLog: { enabled: 'yes', port: 48774 } } })
  const out = mergeSettingChanges(base, edited, latest)
  assert.strictEqual(out.options.debugLog.enabled, false, '归一结果必须落盘')
  assert.strictEqual(out.options.debugLog.port, 48774, '未动的端口保留')
})

ok('无基线 / latest 缺失时退回整包写入（兼容旧行为）', () => {
  const edited = gs()
  // vm 沙箱产物跨 realm，用 JSON 结构比较而非 deepStrictEqual
  assert.strictEqual(JSON.stringify(mergeSettingChanges(null, edited, gs())), JSON.stringify(edited))
  assert.strictEqual(JSON.stringify(mergeSettingChanges(gs(), edited, null)), JSON.stringify(edited))
})

ok('mergeSettingChanges 不修改任何入参', () => {
  const base = gs()
  const edited = gs()
  edited.options.frameRate = 30
  const latest = gs()
  const b = JSON.stringify(base)
  const e = JSON.stringify(edited)
  const l = JSON.stringify(latest)
  const out = mergeSettingChanges(base, edited, latest)
  assert.strictEqual(JSON.stringify(base), b)
  assert.strictEqual(JSON.stringify(edited), e)
  assert.strictEqual(JSON.stringify(latest), l)
  assert.notStrictEqual(out, latest)
  assert.notStrictEqual(out.options.quality, latest.options.quality)
})

ok('debugLog 归一：enabled 非布尔但 port 存在 -> 归一 enabled 且保住 port', () => {
  const s = gs({ options: { debugLog: { enabled: 'yes', port: 48774 } } })
  // gs() 的 Object.assign 顶层覆盖，options 整体替换，补齐其余字段不影响本用例
  normalizeDebugLogSetting(s)
  assert.strictEqual(s.options.debugLog.enabled, false)
  assert.strictEqual(s.options.debugLog.port, 48774, '端口不得被抹掉')
})

ok('debugLog 归一：缺字段/非法类型补默认，正常值不动', () => {
  const a = { options: {} }
  normalizeDebugLogSetting(a)
  assert.strictEqual(JSON.stringify(a.options.debugLog), JSON.stringify({ enabled: false }))
  const b = { options: { debugLog: 'bad' } }
  normalizeDebugLogSetting(b)
  assert.strictEqual(JSON.stringify(b.options.debugLog), JSON.stringify({ enabled: false }))
  const c = gs()
  const before = JSON.stringify(c.options.debugLog)
  normalizeDebugLogSetting(c)
  assert.strictEqual(JSON.stringify(c.options.debugLog), before, '正常配置不应被改写')
})

// ---------- 源码守卫：组件确实走新链路 ----------
const vue = fs.readFileSync(read('../src/components/globalSetting/globalSetting.vue'), 'utf8')
const resetBlock = vue.slice(vue.indexOf('resetVarible () {'), vue.indexOf('changeVarible () {'))
const saveBlock = vue.slice(vue.indexOf('changeVarible () {'), vue.indexOf('</script>'))
const loadBlock = vue.slice(vue.indexOf('loadSetting () {'), vue.indexOf('sizeLimitBytes (s) {'))

ok('源码守卫：保存走 mergeSettingChanges，不再整包直写 this.setting', () => {
  assert(/mergeSettingChanges\s*\(/.test(saveBlock), 'changeVarible 未调用 mergeSettingChanges')
  assert(/storage\.setItem\('globalSetting',\s*JSON\.stringify\(toSave\)\)/.test(saveBlock),
    'changeVarible 未写回合并结果')
  assert(!/storage\.setItem\('globalSetting',\s*JSON\.stringify\(this\.setting\)\)/.test(saveBlock),
    '仍存在整包直写，并发修复无效')
})

ok('源码守卫：打开面板记录归一前原始基线 _lastSavedSetting', () => {
  assert(/this\._lastSavedSetting\s*=/.test(resetBlock), 'resetVarible 未记录整包基线')
  assert(/storage\.getItem\('globalSetting'\)/.test(resetBlock),
    '基线必须取归一前的原始 storage 值（否则 loadSetting 的归一无法落盘）')
  assert(!/this\._lastSavedSetting\s*=\s*this\.setting/.test(resetBlock),
    '基线不得取归一后的 this.setting')
  assert(/this\._lastSavedSetting/.test(saveBlock), 'changeVarible 未使用整包基线')
})

ok('源码守卫：loadSetting 用 normalizeDebugLogSetting，不再整包替换 debugLog', () => {
  assert(/normalizeDebugLogSetting\s*\(\s*setting\s*\)/.test(loadBlock), '未调用归一函数')
  assert(!/setting\.options\.debugLog\s*=\s*\{\s*enabled:\s*false\s*\}/.test(loadBlock),
    '仍存在整包替换，端口丢失风险未消除')
})

console.log('\n' + passed + ' passed, ' + failures.length + ' failed')
if (failures.length) {
  failures.forEach((f) => console.error('  - ' + f))
  process.exit(1)
}
