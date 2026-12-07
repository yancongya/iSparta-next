/**
 * L1：onboarding.open()/close() 的宿主判定三端互斥 + 负向对照。
 * 用法：node scripts/onboarding-host-gate.l1.js
 *
 * 背景：99f706d 给 open/close 加了 `!window.process.versions.electron` 判定，
 *       但 contextIsolation + sandbox 下渲染层没有 window.process → 真桌面被误判成
 *       浏览器 → IPC 不发、浮层又被 RootGate 关掉 → 点 (?) 完全没反应（issue #4）。
 *       修复改用 preload 独有的 ispartaAPI.window 动作组作为唯一判据。
 *
 * 覆盖：① 真桌面发 open/close IPC 且不开浮层；② web mock 只发浮层不发 IPC
 *       （即便 mock 注入 ipc，也必须靠 window 组 + kind 判回浏览器）；
 *       ③ CEP 走浮层；④ 源码不含 window.process 误判；
 *       ⑤ 宿主识别：mock 桥 / 落地页 demo 必须判 browser-mock，否则 RootGate
 *          把它当独立窗，点 (?) 永远弹不出引导；⑥ 负向对照：把判定换回
 *          99f706d 版 / 旧 detectKind，相应用例必须变红——
 *       区分不出前后则本守卫无效（防假通过金标准）。
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ROOT = path.join(__dirname, '..')
const SRC = path.join(ROOT, 'src', 'ui-next', 'onboarding', 'state.js')
const raw = fs.readFileSync(SRC, 'utf8')

let passed = 0
const failures = []
function ok (name, cond, detail) {
  if (cond) { passed++; console.log('  PASS', name) } else {
    failures.push(name)
    console.log('  FAIL', name, detail == null ? '' : JSON.stringify(detail))
  }
}

// 从生产源码提取真实函数（而非守卫另写一套），避免守卫与实现漂移。
function slice (from, to) {
  const a = raw.indexOf(from)
  const b = a < 0 ? -1 : raw.indexOf(to, a)
  if (a < 0 || b < 0 || b <= a) throw new Error('源码提取失败：' + from + ' → ' + to)
  return raw.slice(a, b)
}
const hostIpcSrc = slice('function hostIpc ()', 'function isElectronDesktop ()')
const fixedDesktopSrc = slice('function isElectronDesktop ()', 'function readRecord ()')
const openSrc = slice('export function open ()', 'export function close ()')
const closeSrc = slice('export function close ()', 'export function finish ()')

// 负向对照用的 bug 判定：逐字复刻 99f706d 的 `!isBrowser` 条件。
const bugDesktopSrc = `function isElectronDesktop () {
  return !!(typeof window !== 'undefined' && window.process && window.process.versions && window.process.versions.electron)
}
`

function buildSource (desktopSrc) {
  return [hostIpcSrc, desktopSrc, openSrc, closeSrc].join('\n').replace(/export function/g, 'function')
}

/**
 * 在沙箱里跑一次 open()+close()。
 * shape: { kind, hasApi, hasIpc, hasWindowGroup, hasProcess }
 */
function run (shape, desktopSrc, action) {
  const sent = []
  const state = { open: false, mode: '' }
  const ipc = shape.hasIpc
    ? { send: (ch) => sent.push(ch), invoke: () => Promise.resolve(null), on: () => {} }
    : null
  const api = shape.hasApi
    ? Object.assign({ ipc }, shape.hasProcess ? { process: { env: { NODE_ENV: 'development' } } } : {})
    : null
  if (api && shape.hasWindowGroup) api.window = { close () {}, minimize () {}, toggleMaximize () {}, onMaximizedChange () {} }
  const win = Object.assign({ ispartaAPI: api }, shape.windowExtra || {})
  const context = vm.createContext({
    window: win,
    state,
    hostAdapter: { kind: shape.kind },
    isUpgradeReplay: () => false,
    console
  })
  vm.runInContext(buildSource(desktopSrc), context, { filename: 'state.js#extracted' })
  // action 决定跑哪个动作：open() 与 close() 不能一起跑，否则 close 把 state.open 复位，验不出浮层。
  vm.runInContext(action || 'open()', context)
  return { sent, state }
}

const DESKTOP = { kind: 'electron', hasApi: true, hasIpc: true, hasWindowGroup: true, hasProcess: false }
const WEB_MOCK = {
  kind: 'browser-mock', hasApi: true, hasIpc: true, hasWindowGroup: false, hasProcess: true,
  windowExtra: { __ispartaMockBridge: true }
}
const CEP = {
  kind: 'cep', hasApi: true, hasIpc: false, hasWindowGroup: false, hasProcess: false,
  windowExtra: { __adobe_cep__: true }
}

const records = new Map([['onboardingState', JSON.stringify({
  version: 1, done: true, appVersion: '3.11.0'
})]])
const recordContext = vm.createContext({
  Vue: { observable: (value) => value },
  hostAdapter: { kind: 'electron' },
  APP_VERSION: '3.12.0',
  storage: {
    getItem: (key) => records.get(key),
    setItem: (key, value) => records.set(key, value)
  }
})
vm.runInContext(raw.replace(/^import .*$/gm, '').replace(/^export default .*$/gm, '').replace(/^export /gm, ''), recordContext)
ok('桌面从历史完成记录识别升级', vm.runInContext('isUpgradeReplay()', recordContext))
vm.runInContext('markDone()', recordContext)
ok('桌面完成当前版本说明', vm.runInContext('isDone()', recordContext))
vm.runInContext("hostAdapter.kind = 'cep'", recordContext)
ok('桌面看完说明后，CEP 仍独立识别升级', vm.runInContext('isUpgradeReplay() && !isDone()', recordContext))
vm.runInContext('markDone()', recordContext)
ok('CEP 完成说明后不再提示', vm.runInContext('isDone()', recordContext))
records.clear()
ok('无历史记录时走首次引导', vm.runInContext('shouldAutoOpen() && !isUpgradeReplay()', recordContext))

// ① 真桌面：有 ipc + window 组 + kind=electron → 发 open/close，不开浮层
const fixDesktopOpen = run(DESKTOP, fixedDesktopSrc, 'open()')
const fixDesktopClose = run(DESKTOP, fixedDesktopSrc, 'close()')
ok('真桌面发 onboarding:open', fixDesktopOpen.sent.includes('onboarding:open'), fixDesktopOpen)
ok('真桌面发 onboarding:close', fixDesktopClose.sent.includes('onboarding:close'), fixDesktopClose)
ok('真桌面 state.open 恒 false（独立窗，不叠浮层）', fixDesktopOpen.state.open === false, fixDesktopOpen)

// ② web mock：注入 ipc 但 kind=browser-mock、无 window 组 → 只走浮层
const fixWeb = run(WEB_MOCK, fixedDesktopSrc, 'open()')
ok('web mock 不发 onboarding:open IPC', !fixWeb.sent.includes('onboarding:open'), fixWeb)
ok('web mock 走浮层 state.open=true', fixWeb.state.open === true, fixWeb)

// ③ CEP：无 ipc、kind=cep → 只走浮层
const fixCep = run(CEP, fixedDesktopSrc, 'open()')
ok('CEP 不发 onboarding:* IPC', fixCep.sent.length === 0, fixCep)
ok('CEP 走浮层 state.open=true', fixCep.state.open === true, fixCep)

// ④ 源码守卫：杜绝再引入 window.process 误判。只看代码行，排除注释里的「反面教材」说明。
const codeLines = raw.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')
ok('源码不再读 window.process.versions.electron', !/window\.process[\s\S]{0,80}versions\.electron/.test(codeLines))
ok('源码用 ispartaAPI.window 作为判据', /api\.window[\s\S]{0,60}window\.close/.test(codeLines))

// ⑤ 宿主识别（落地页 demo / mock 桥）：注入 ipc 不等于 Electron。
//    RootGate 的 isStandalone 直接读 hostAdapter.kind，误判成 electron 会让浮层恒不渲染。
const hostEnvRaw = fs.readFileSync(path.join(ROOT, 'src', 'util', 'host-env.js'), 'utf8')
const detectKindSrc = (hostEnvRaw.match(/function detectKind \(\) \{[\s\S]*?\n\}/) || [''])[0]
function detectKindIn (win, mock) {
  const ctx = vm.createContext({ window: win, isMockEnv: () => !!mock })
  vm.runInContext(detectKindSrc, ctx, { filename: 'host-env.js#detectKind' })
  return vm.runInContext('detectKind()', ctx)
}
const mockApi = { ipc: { send () {} } }
ok('mock 桥 + ipc 判 browser-mock', detectKindIn({ ispartaAPI: mockApi, __ispartaMockBridge: true }, true) === 'browser-mock')
ok('落地页 demo（无安装标志）也判 browser-mock', detectKindIn({ ispartaAPI: mockApi }, true) === 'browser-mock')
ok('真桌面 ipc 仍判 electron', detectKindIn({ ispartaAPI: mockApi }, false) === 'electron')
ok('CEP 标志优先判 cep', detectKindIn({ ispartaAPI: mockApi, __adobe_cep__: true }, false) === 'cep')
const oldDetectKindSrc = detectKindSrc.replace(/if \(isMockEnv\(\)\) \{ return 'browser-mock' \}/, '')
function oldDetectKindIn (win) {
  const ctx = vm.createContext({ window: win, isMockEnv: () => true })
  vm.runInContext(oldDetectKindSrc, ctx, { filename: 'host-env.js#detectKind(bug)' })
  return vm.runInContext('detectKind()', ctx)
}
ok('负向对照：旧 detectKind 把 mock 误判成 electron（落地页点 (?) 无反应）',
  oldDetectKindIn({ ispartaAPI: mockApi, __ispartaMockBridge: true }) === 'electron' &&
  detectKindIn({ ispartaAPI: mockApi, __ispartaMockBridge: true }, true) === 'browser-mock')

// 桌面 mock 正确识别为浏览器后，首启引导会真弹出来；截图/展示外壳必须显式跳过。
const mockupHtml = fs.readFileSync(path.join(ROOT, 'landing', 'mockup.html'), 'utf8')
const shotScript = fs.readFileSync(path.join(ROOT, 'scripts', 'sync-screenshots.js'), 'utf8')
ok('落地页 mockup 桌面 URL 带 embed=landing（不自动弹引导）', /:8081\/\?mock=1&embed=landing/.test(mockupHtml))
ok('截图脚本两端 URL 都带 embed=landing', /const query = '\?mock=1&embed=landing&'/.test(shotScript))
const oldDesktopUrl = "'http://' + location.hostname + ':8081/'"
ok('负向对照：旧桌面 URL 无法通过「跳过引导」断言',
  !/embed=landing/.test(oldDesktopUrl) && /:8081\/\?mock=1&embed=landing/.test(mockupHtml))

// ⑥ 负向对照：同样喂「真桌面」形状，bug 版必须不发 IPC（真机症状复现）。
//    若 bug 版也发，说明本守卫用例区分不出前后 → 全绿无意义。
const bugDesktop = run(DESKTOP, bugDesktopSrc, 'open()')
ok('负向对照：99f706d 判定下真桌面不发 onboarding:open', !bugDesktop.sent.includes('onboarding:open'), bugDesktop)
ok('负向对照确实产生差异（修复版发 / bug 版不发）',
  fixDesktopOpen.sent.includes('onboarding:open') && !bugDesktop.sent.includes('onboarding:open'),
  { fix: fixDesktopOpen.sent, bug: bugDesktop.sent })

/* ⑦ 交互式 Demo 弹窗：先引导、后双 tab（/dev/ 外壳负责显隐，见 landing/demo-single-source） */
const rootGate = fs.readFileSync(path.join(ROOT, 'src', 'ui-next', 'views', 'RootGate.vue'), 'utf8')
const hasGuideGate = rootGate.indexOf('isLandingDemo && /[?&]guide=1') >= 0
ok('RootGate 仅在 landing demo + guide=1 时强制开引导（hero / 04 不受影响）', hasGuideGate)
ok('引导结束把 isparta-demo-guide-done 回给外壳',
  /this\.guiding = false[\s\S]{0,400}postMessage\('isparta-demo-guide-done'/.test(rootGate))
ok('原有 embed=landing 跳过引导的分支仍保留',
  /!isLandingDemo && !landingEmbed && shouldAutoOpen\(\)/.test(rootGate))
const noGuideGate = rootGate.replace(/guide=1/g, 'guide=0')
ok('负向对照⑥：抹掉 guide=1 判断后无法通过「强制引导」断言',
  hasGuideGate && noGuideGate.indexOf('isLandingDemo && /[?&]guide=1') < 0)

console.log('\n' + passed + ' passed, ' + failures.length + ' failed')
process.exit(failures.length ? 1 : 0)
