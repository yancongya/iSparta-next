/**
 * L1：CEP 全局设置面板独立窗（Modeless 子扩展）握手 / 隔离 / 接线 / 面板区分守卫
 * 用法：node scripts/settings-window.l1.js
 *
 * 锁死：
 *  ① manifest：同 bundle 的 `.settings` 子条目为 Modeless、无 Menu / StartOn、Geometry Height 在 Width 前；
 *  ② 原生隔离：只有真实 `__adobe_cep__` 才启用窗口桥；桌面 Electron / 浏览器 mock 下 host 恒
 *     unsupported、open() 恒 false，Home 回退既有面板内弹窗，桌面行为不变；
 *  ③ 握手协议：open 载荷校验（sender/target/TTL/id）、ready 重传与 ACK、750ms 冷启动自关、
 *     closed 上报（含保存结果字段）、重复/伪造事件拒收、去重；
 *  ④ 面板区分：独立窗只承载「全局设置面板（默认设置 / globalSetting.vue）」；单个任务的
 *     输出设置（setting.vue）仍是面板内全屏覆盖层，Home 输出设置入口不得接独立窗；
 *  ⑤ 负向对照在内存里改源码，确认校验 / 门控 / 隔离失效时同一批判据真变红。
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ROOT = path.join(__dirname, '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let passed = 0
let failed = 0
function ok (name, cond, detail) {
  if (cond) { passed++; console.log('  PASS ' + name) } else {
    failed++
    console.log('  FAIL ' + name + (detail == null ? '' : '  ' + JSON.stringify(detail)))
    process.exitCode = 1
  }
}

const SW_SRC = read('src/util/settingsWindow.js')
const CS_SRC = read('public/lib/cs.js')
const MANIFEST = read('targets/cep/CSXS/manifest.xml')
const SETTINGS_JS = read('src/cep/settings.js')
const HOME_VUE = read('src/ui-next/views/Home.vue').replace(/\r\n/g, '\n')
const SETTING_VUE = read('src/components/setting/setting.vue')
const GLOBAL_SETTING = read('src/components/globalSetting/globalSetting.vue')

/* ---------------- manifest ---------------- */

function dispatchBlock (xml, id) {
  const startTag = '<Extension Id="' + id + '">'
  const start = xml.indexOf(startTag)
  if (start < 0) return ''
  const end = xml.indexOf('</Extension>', start)
  return end < 0 ? '' : xml.slice(start, end)
}

function geometryOrderOk (xml) {
  const re = /<(Size|MaxSize|MinSize)>([\s\S]*?)<\/\1>/g
  let m
  let count = 0
  while ((m = re.exec(xml)) !== null) {
    count++
    if (!/<Height>\d+<\/Height>\s*<Width>\d+<\/Width>/.test(m[2])) return false
  }
  return count >= 6
}

console.log('\n[settings-window]')

ok('manifest ExtensionList 同时登记主条目与 .settings 子条目',
  /<ExtensionList>[\s\S]*<Extension Id="io\.github\.isparta-next" Version="[^"]+"\/>[\s\S]*<Extension Id="io\.github\.isparta-next\.settings" Version="[^"]+"\/>[\s\S]*<\/ExtensionList>/.test(MANIFEST))

const mainBlock = dispatchBlock(MANIFEST, 'io.github.isparta-next')
const settingsBlock = dispatchBlock(MANIFEST, 'io.github.isparta-next.settings')
ok('manifest 主条目仍是 Panel + Menu + ./ui/index.html',
  !!mainBlock && /<Type>Panel<\/Type>/.test(mainBlock) && /<Menu>iSparta-next<\/Menu>/.test(mainBlock) && /<MainPath>\.\/ui\/index\.html<\/MainPath>/.test(mainBlock))
ok('manifest .settings 子条目是 Modeless 独立窗口',
  !!settingsBlock && /<Type>Modeless<\/Type>/.test(settingsBlock))
ok('manifest .settings 无 Menu / StartOn（不进 AE 扩展菜单、不随启动自动弹）',
  !!settingsBlock && !/<Menu>/.test(settingsBlock) && !/<StartOn>/.test(settingsBlock))
ok('manifest .settings 指向 ./ui/settings.html 且带 --enable-nodejs / AutoVisible',
  !!settingsBlock && /<MainPath>\.\/ui\/settings\.html<\/MainPath>/.test(settingsBlock) &&
  /<Parameter>--enable-nodejs<\/Parameter>/.test(settingsBlock) &&
  /<AutoVisible>true<\/AutoVisible>/.test(settingsBlock))
ok('manifest .settings 带 ScriptPath（设置窗内选目录 evalJson 需要 hostscript）',
  !!settingsBlock && /<ScriptPath>\.\/jsx\/hostscript\.jsx<\/ScriptPath>/.test(settingsBlock))
ok('manifest 全部 Geometry 块 Height 在 Width 前（XSD 顺序）', geometryOrderOk(MANIFEST))
ok('.debug 为两个条目各配独立 debug 端口（8089 / 8090）', (() => {
  const dbg = read('targets/cep/.debug')
  return /<Extension Id="io\.github\.isparta-next">[\s\S]*?Port="8089"/.test(dbg) &&
    /<Extension Id="io\.github\.isparta-next\.settings">[\s\S]*?Port="8090"/.test(dbg) &&
    /Port="8089"/.test(dbg) && /Port="8090"/.test(dbg)
})())

/* ---------------- 静态接线：独立窗 = 全局设置面板 ---------------- */

function methodBlock (src, name) {
  const start = src.indexOf('    ' + name + ' (')
  if (start < 0) return ''
  const end = src.indexOf('\n    },', start)
  return end < 0 ? src.slice(start) : src.slice(start, end)
}

ok('settings.js 经 installSettingsClient 等请求挂载，浏览器预览仍直接挂载',
  /import \{ installSettingsClient \} from '\.\.\/util\/settingsWindow'/.test(SETTINGS_JS) &&
  /client = installSettingsClient\(/.test(SETTINGS_JS) &&
  /if \(client\.preview\) \{[\s\S]*?mountSettings\(\)/.test(SETTINGS_JS) &&
  /onOpen \(req\) \{[\s\S]*?mountSettings\(req\)/.test(SETTINGS_JS))
ok('settings.js 独立窗分流全局与任务，任务仅使用内存草稿 store',
  /import GlobalSetting from '\.\.\/components\/globalSetting\/globalSetting\.vue'/.test(SETTINGS_JS) &&
  /props: \{ standalone: true \}/.test(SETTINGS_JS) &&
  /h\(Setting, \{[\s\S]*?detached: true/.test(SETTINGS_JS) &&
  /store: taskMode \? draft : store/.test(SETTINGS_JS))
ok('settings.js 挂载 notice / confirm / 更新日志宿主并注册 tip 指令',
  /import IsNoticeHost from '\.\.\/ui-next\/components\/IsNoticeHost\.vue'/.test(SETTINGS_JS) &&
  /import IsConfirmDialog from '\.\.\/ui-next\/components\/IsConfirmDialog\.vue'/.test(SETTINGS_JS) &&
  /import IsReleaseNotesDialog from '\.\.\/ui-next\/components\/IsReleaseNotesDialog\.vue'/.test(SETTINGS_JS) &&
  /h\(IsNoticeHost\)/.test(SETTINGS_JS) && /h\(IsConfirmDialog\)/.test(SETTINGS_JS) &&
  /h\(IsReleaseNotesDialog\)/.test(SETTINGS_JS) &&
  /Vue\.directive\('tip', TipDirective\)/.test(SETTINGS_JS))
ok('native title follows localized mode and uses CEP window API',
  SETTINGS_JS.includes("invokeSync('setWindowTitle', title)") &&
  SETTINGS_JS.includes("taskMode ? 'outputConfig' : 'defaultSetting'"))
ok('global settings save immediately and flush on close; desktop retains confirm',
  GLOBAL_SETTING.includes('setting: { deep: true, handler () { this.persistStandalone() } }') &&
  GLOBAL_SETTING.includes('if (!this.standalone) this.dialogFormVisible = false') &&
  SETTINGS_JS.includes('form.flushStandalone()') &&
  SETTINGS_JS.includes('notifyClosed(globalSaved)'))
ok('task close commits a validated draft without starting, start still uses apply/ACK',
  SETTINGS_JS.includes('notifyClosed({ operations: draft.operations(), allInOne: this.allInOne })') &&
  HOME_VUE.indexOf('applyTaskDraft(this.$store, this._taskDraftSession, data, loadPresets, savePresets)') > HOME_VUE.indexOf('onClosed: (data, req)') &&
  SETTINGS_JS.includes("addEventListener('pagehide', flushWindow)") &&
  SETTINGS_JS.includes("addEventListener('beforeunload', flushWindow)"))
ok('native windows have no check button or duplicate close/footer; desktop retains original actions',
  GLOBAL_SETTING.includes(':hide-header="standalone"') &&
  GLOBAL_SETTING.includes('<template v-if="!standalone" #footer>') &&
  /<settings-window-actions v-if="standalone"[^>]*@toggle=/.test(GLOBAL_SETTING) &&
  !/<settings-window-actions[^>]*@save=/.test(GLOBAL_SETTING) &&
  SETTING_VUE.includes('v-if="!hideTitle && !detached" class="mod-setting__title"') &&
  !/<settings-window-actions[^>]*@save=/.test(SETTING_VUE) &&
  !read('src/ui-next/components/SettingsWindowActions.vue').includes('setwin-actions__save') &&
  SETTING_VUE.includes("@click=\"start('')\""))
ok('global and task output formats live only in output; size limits live only in compression',
  (() => {
    const pane = (src, id) => {
      const start = src.indexOf("activeTab === '" + id + "'");
      const end = src.indexOf('<!-- /', start);
      return src.slice(start, end);
    };
    const go = pane(GLOBAL_SETTING, 'output'), gc = pane(GLOBAL_SETTING, 'compression');
    const to = pane(SETTING_VUE, 'output'), tc = pane(SETTING_VUE, 'compression');
    return go.includes('v-model="defaultFormats"') && !go.includes('sizeLimit.enabled') &&
      gc.includes('sizeLimit.enabled') && !gc.includes('v-model="defaultFormats"') &&
      to.includes('v-model="formatList"') && !to.includes('v-model="sizeEnabled"') &&
      tc.includes('v-model="sizeEnabled"') && !tc.includes('v-model="formatList"') &&
      !pane(SETTING_VUE, 'basic').includes('v-model="formatList"');
  })())
ok('globalSetting.vue standalone 不在旧任务快照上直接 editMultiOptions（交主面板最新 state 应用）',
  (() => {
    const body = GLOBAL_SETTING.slice(GLOBAL_SETTING.indexOf('changeVarible ()'))
    const idx = body.indexOf('editMultiOptions')
    if (idx < 0) return false
    const around = body.slice(Math.max(0, idx - 320), idx)
    return /if \(this\.standalone\) \{/.test(around) && /else \{[\s\S]*$/.test(around)
  })())
ok('Home 全局设置与任务设置都从原生独立窗入口路由，非原生回退旧流程',
  /installSettingsHost\(\{/.test(HOME_VUE) &&
  /openGlobalSetting \(\) \{[\s\S]*?tryOpenSettingsWindow\('global'\)/.test(HOME_VUE))
;['toggleSettings', 'onOpenTaskSetting', 'openSettingsWindow'].forEach((name) => {
  const body = methodBlock(HOME_VUE, name)
  ok('Home.' + name + ' 原生任务独立窗入口；预览保留覆盖层',
    !!body && /tryOpenSettingsWindow\('task'\)/.test(body) && /settingsDialogOpen/.test(body))
})
ok('任务窗只提交草稿，主窗调用原有预检/开始链',
  /if \(this.detached\) \{ this\.\$emit\('apply-draft', true\); return \}/.test(SETTING_VUE) &&
  /onApply: \(data\)/.test(HOME_VUE) && /this\.\$refs\.taskStarter\.startSelected\(\)/.test(HOME_VUE))
ok('Home 全局设置窗关闭回读主题/语言/工具栏/默认格式，并在保存时应用默认帧率/循环',
  /onGlobalSettingsWindowClosed \(data\) \{[\s\S]*?ThemeManager\.init\(\)[\s\S]*?syncLocaleFromStorage\(\)[\s\S]*?loadToolbarLayout\(\)[\s\S]*?if \(payload\.saved\)[\s\S]*?invalidateDefaultOutputFormats\(\)[\s\S]*?editMultiOptions/.test(HOME_VUE))
ok('三语不再残留 settingsHandoffFailed 文案',
  ['zh-cn', 'zh-tw', 'en-us'].every((l) => !/"settingsHandoffFailed"\s*:/.test(read('src/locales/' + l + '.js'))))
ok('cs.js 两份拷贝逐字节一致（public/lib 与 targets/cep/lib）',
  Buffer.compare(fs.readFileSync(path.join(ROOT, 'public/lib/cs.js')), fs.readFileSync(path.join(ROOT, 'targets/cep/lib/cs.js'))) === 0)
ok('生产包构建后检查 settings 入口和两份桥；L1 不依赖尚未构建的 tracked UI',
  read('scripts/prepare-cep-payload.js').includes('validateBuiltSettingsUI()') &&
  read('scripts/prepare-cep-payload.js').includes("['cs.js', 'cep-bridge.js']"))
ok('CEP 入口模板在 HTTP 开发服务下给 /lib 桥脚本加时间戳（防 CEF 命中旧 cs.js 缓存）',
  ['src/cep/index.html', 'src/cep/settings.html'].every((rel) => {
    const t = read(rel)
    return /var bust = http \? \('\?t=' \+ Date\.now\(\)\) : ''/.test(t) &&
      /base \+ 'cs\.js' \+ bust/.test(t)
  }))

/* ---------------- 沙箱基建 ---------------- */

function createTimers () {
  let now = 0
  let seq = 0
  const tasks = new Map()
  return {
    setTimeout (fn, ms) {
      const id = ++seq
      tasks.set(id, { at: now + Number(ms || 0), fn })
      return id
    },
    clearTimeout (id) { tasks.delete(id) },
    advance (ms) {
      const target = now + ms
      for (let guard = 0; guard < 1000; guard++) {
        let next = null
        for (const entry of tasks) {
          if (entry[1].at <= target && (!next || entry[1].at < next[1].at)) next = entry
        }
        if (!next) break
        tasks.delete(next[0])
        now = next[1].at
        next[1].fn()
      }
      now = target
    }
  }
}

function createStorage () {
  const map = new Map()
  return {
    _map: map,
    getItem (k) { return map.has(k) ? map.get(k) : null },
    setItem (k, v) { map.set(k, String(v)) },
    removeItem (k) { map.delete(k) }
  }
}

/** 跨窗口共享的伪 CEP 总线：dispatch 同步投递给所有窗口监听器 */
function createBus (registeredIds) {
  const listeners = new Map()
  const opened = []
  const closed = []
  const dispatched = []
  let requestOpenResult = true
  const bus = {
    opened,
    closed,
    dispatched,
    setRequestOpenResult (v) { requestOpenResult = v },
    addEventListener (type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener (type, fn) {
      const set = listeners.get(type)
      if (set) set.delete(fn)
    },
    getExtensions (idsJson) {
      let ids = []
      try { ids = JSON.parse(String(idsJson || '[]')) } catch (e) { ids = [] }
      const out = (Array.isArray(ids) ? ids : [])
        .filter((id) => registeredIds.has(id))
        .map((id) => ({ id: id }))
      return JSON.stringify(out)
    },
    requestOpenExtension (id, params) {
      opened.push({ id: id, params: params })
      return requestOpenResult
    },
    closeExtension (id) { closed.push(id) },
    dispatch (ev) {
      const payload = {
        type: String(ev.type || ''),
        scope: String(ev.scope || 'APPLICATION'),
        appId: String(ev.appId || 'AEFT'),
        extensionId: String(ev.extensionId || ''),
        data: ev.data == null ? '' : String(ev.data)
      }
      dispatched.push(payload)
      const set = listeners.get(payload.type)
      if (set) {
        Array.from(set).forEach(function (fn) {
          try { fn(payload) } catch (e) { /* 监听器异常不影响总线 */ }
        })
      }
    }
  }
  return bus
}

/** 构造一个 CEP 窗口（用真实 public/lib/cs.js 包装原生 __adobe_cep__） */
function makeCepWindow (extensionId, bus, withNative) {
  const win = {
    localStorage: createStorage(),
    __adobe_cep__: null,
    ispartaCS: null
  }
  if (withNative) {
    win.__adobe_cep__ = {
      getExtensionId () { return extensionId },
      getExtensions (idsJson) { return bus.getExtensions(idsJson) },
      requestOpenExtension (id, params) { return bus.requestOpenExtension(id, params) },
      closeExtension () { bus.closeExtension(extensionId) },
      addEventListener (type, fn) { bus.addEventListener(type, fn) },
      removeEventListener (type, fn) { bus.removeEventListener(type, fn) },
      dispatchEvent (ev) { bus.dispatch(ev) }
    }
    // 真实 CEP 开启 --enable-nodejs 后页面全局存在 Node 的 module：
    // 必须按这个环境跑 cs.js，否则旧 UMD 把实例吞进 module.exports、window.ispartaCS 永不挂载
    const ctx = { window: win, self: win, module: { exports: {} }, console: console }
    vm.createContext(ctx)
    vm.runInContext(CS_SRC, ctx, { filename: 'cs.js' })
  } else {
    // 模拟桌面 / 浏览器 mock：有 ispartaCS 桥但不是原生 CEP（没有 __adobe_cep__）
    win.ispartaCS = {
      getExtensionId () { return extensionId },
      getExtensions () { return [] },
      requestOpenExtension () { return true },
      closeExtension () {},
      addEventListener () {},
      removeEventListener () {},
      dispatchEvent () {}
    }
  }
  return win
}

const SW_NAMES = [
  'SETTINGS_EXT_SUFFIX', 'SETTINGS_REQUEST_KEY', 'SETTINGS_READY_TIMEOUT', 'SETTINGS_REQUEST_MAX_AGE',
  'SETTINGS_EVENTS', 'settingsExtensionIdOf', 'mainExtensionIdOf',
  'isCepNativeHost', 'readSettingsRequest', 'createSettingsRequest',
  'installSettingsHost', 'installSettingsClient'
]

/** 在独立 vm 上下文加载设置窗桥模块（源码可在内存里变异做负向对照） */
function loadSw (win, timers, transform) {
  let src = transform ? transform(SW_SRC) : SW_SRC
  src = src.replace(/^export const /gm, 'const ').replace(/^export function /gm, 'function ')
  src += '\nglobalThis.__sw = { ' + SW_NAMES.join(', ') + ' }'
  const ctx = {
    window: win,
    console: console,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout
  }
  vm.createContext(ctx)
  vm.runInContext(src, ctx, { filename: 'settingsWindow.js' })
  return ctx.__sw
}

const MAIN_ID = 'io.github.isparta-next'
const SETTINGS_ID = 'io.github.isparta-next.settings'
const E = {
  open: 'isparta-next.settings.open',
  ready: 'isparta-next.settings.ready',
  closed: 'isparta-next.settings.closed'
}

function setupPair (opts) {
  const o = opts || {}
  const bus = createBus(new Set(o.registered || [MAIN_ID, SETTINGS_ID]))
  const hostTimers = createTimers()
  const clientTimers = createTimers()
  const hostWin = makeCepWindow(MAIN_ID, bus, true)
  const clientWin = makeCepWindow(SETTINGS_ID, bus, true)
  const hostApi = loadSw(hostWin, hostTimers, o.hostTransform)
  const clientApi = loadSw(clientWin, clientTimers, o.clientTransform)
  const hostCalls = { ack: [], closed: [], apply: [], start: [] }
  const clientCalls = { open: [], result: [] }
  let host = null
  let client = null
  function makeHost () {
    host = hostApi.installSettingsHost({
      onAck: (req) => { hostCalls.ack.push(req) },
      onClosed: (data) => { hostCalls.closed.push(data) },
      onApply: (data) => { hostCalls.apply.push(data); return true },
      onStart: (req) => { hostCalls.start.push(req) }
    })
    return host
  }
  function makeClient () {
    client = clientApi.installSettingsClient({
      onOpen: (req, meta) => { clientCalls.open.push({ req: req, meta: meta }) },
      onResult: (data) => { clientCalls.result.push(data) }
    })
    return client
  }
  return {
    bus, hostWin, clientWin, hostTimers, clientTimers, hostApi, clientApi,
    hostCalls, clientCalls, makeHost, makeClient,
    host: () => host, client: () => client
  }
}

function emitOpen (bus, sender, req) {
  bus.dispatch({ type: E.open, extensionId: sender, data: JSON.stringify(req) })
}

/* ---------------- 纯函数 / 预览 / 桌面隔离 ---------------- */

{
  const win = makeCepWindow(MAIN_ID, createBus(new Set()), false)
  const timers = createTimers()
  const api = loadSw(win, timers)

  ok('扩展 id 派生：main → .settings，dev 变体同理且幂等',
    api.settingsExtensionIdOf('io.github.isparta-next') === SETTINGS_ID &&
    api.settingsExtensionIdOf(SETTINGS_ID) === SETTINGS_ID &&
    api.mainExtensionIdOf(SETTINGS_ID) === 'io.github.isparta-next' &&
    api.settingsExtensionIdOf('io.github.isparta-next.dev') === 'io.github.isparta-next.dev.settings' &&
    api.mainExtensionIdOf('io.github.isparta-next.dev.settings') === 'io.github.isparta-next.dev')

  const now = 1000000
  ok('请求载荷校验：非法 id / 缺字段 / 超过 30s / 未来时间戳全部拒收',
    api.readSettingsRequest({ id: 'a', source: MAIN_ID, target: SETTINGS_ID, sentAt: now - 1000 }, now) !== null &&
    api.readSettingsRequest({ id: 'a', source: MAIN_ID, target: SETTINGS_ID, sentAt: now }, now) !== null &&
    api.readSettingsRequest({ id: '', source: MAIN_ID, target: SETTINGS_ID, sentAt: now }, now) === null &&
    api.readSettingsRequest({ id: 'a', source: '', target: SETTINGS_ID, sentAt: now }, now) === null &&
    api.readSettingsRequest({ id: 'a', source: MAIN_ID, target: SETTINGS_ID, sentAt: now - 30001 }, now) === null &&
    api.readSettingsRequest({ id: 'a', source: MAIN_ID, target: SETTINGS_ID, sentAt: now + 1001 }, now) === null &&
    api.readSettingsRequest({ id: 'a', source: MAIN_ID, target: SETTINGS_ID }, now) === null)
  ok('createSettingsRequest 生成可回读的带时效请求',
    (() => {
      const req = api.createSettingsRequest(MAIN_ID, SETTINGS_ID, 5000, 'abc')
      return req && req.id === MAIN_ID + '-5000-abc' && req.source === MAIN_ID &&
        req.target === SETTINGS_ID && req.sentAt === 5000
    })())

  ok('非原生 CEP（桌面 / 浏览器 mock）host 恒 unsupported 且 open()=false',
    api.isCepNativeHost() === false &&
    api.installSettingsHost({}).supported === false &&
    api.installSettingsHost({}).open() === false,
    '桌面隔离被破坏：无 __adobe_cep__ 仍启用了设置窗桥')

  ok('非原生 CEP 下 client 返回 preview（settings.js 直接挂预览，不等待请求）',
    (() => {
      const c = api.installSettingsClient({})
      return c.supported === false && c.preview === true && c.request() === null
    })())

  // 主面板 id 误入设置窗入口时也停用（不能当设置窗自关）
  const wrongWin = makeCepWindow(MAIN_ID, createBus(new Set([MAIN_ID])), true)
  const wrongApi = loadSw(wrongWin, createTimers())
  ok('主条目 id 误装到 client 侧时返回 preview（不承担设置窗角色）',
    wrongApi.installSettingsClient({}).supported === false)

  ok('client 未被请求时 750ms 自关，且关后不再接收 open', (() => {
    const p = setupPair()
    p.makeClient()
    p.clientTimers.advance(749)
    const before = p.bus.closed.length
    p.clientTimers.advance(1)
    const after = p.bus.closed.length
    emitOpen(p.bus, MAIN_ID, { id: 'late', source: MAIN_ID, target: SETTINGS_ID, sentAt: 1000 })
    return before === 0 && after === 1 && p.bus.closed[0] === SETTINGS_ID && p.clientCalls.open.length === 0
  })())
}

/* ---------------- 握手 / 关闭上报 ---------------- */

function mainTests () {
  const results = []
  const report = (name, cond, detail) => { results.push({ name: name, cond: !!cond, detail: detail }) }

  // 1) 正常 open → ready{seen} → ack
  {
    const p = setupPair()
    p.makeClient()
    p.makeHost()
    const opened = p.host().open()
    const req = p.client().request()
    p.hostTimers.advance(400)
    p.clientTimers.advance(750)
    report('正常唤起：requestOpenExtension 调 settingsId，client onOpen 一次，host onAck 一次，无多余重发/自关',
      opened === true &&
      p.bus.opened.length === 1 && p.bus.opened[0].id === SETTINGS_ID && p.bus.opened[0].params === '' &&
      p.clientCalls.open.length === 1 && req && req.source === MAIN_ID && req.target === SETTINGS_ID &&
      p.hostCalls.ack.length === 1 && p.hostCalls.ack[0].id === req.id &&
      p.bus.closed.length === 0 &&
      p.bus.dispatched.filter((e) => e.type === E.open).length === 1,
      { opened: opened, openedCalls: p.bus.opened, openCount: p.clientCalls.open.length, ack: p.hostCalls.ack.length, dispatched: p.bus.dispatched })
    report('握手 ACK 后 host localStorage 请求缓存已清理',
      p.hostWin.localStorage.getItem('isparta-next.settings.request.v1') == null,
      p.hostWin.localStorage.getItem('isparta-next.settings.request.v1'))
  }

  // 2) 冷启动：open 早于设置窗监听被丢弃 → 新窗空 ready 触发补发 → 正常 ack
  {
    const p = setupPair()
    p.makeHost()
    const opened = p.host().open()
    const lost = p.bus.dispatched.filter((e) => e.type === E.open).length
    p.makeClient() // 挂载即广播空 ready，host 看到 pending && !ack && !seen 会补发 open
    const req = p.client().request()
    report('冷启动握手重传：open 早于监听丢失后由空 ready 补发并完成 ACK',
      opened === true && lost === 1 &&
      p.bus.dispatched.filter((e) => e.type === E.open).length === 2 &&
      p.clientCalls.open.length === 1 && req && p.hostCalls.ack.length === 1 &&
      p.hostCalls.ack[0].id === req.id,
      { opened: opened, lost: lost, opens: p.bus.dispatched.filter((e) => e.type === E.open).length, opensReceived: p.clientCalls.open.length, acks: p.hostCalls.ack.length })
    p.hostTimers.advance(2000)
    report('冷启动补发完成后不再重复发 open（retry timer 已清）',
      p.clientCalls.open.length === 1 &&
      p.bus.dispatched.filter((e) => e.type === E.open).length === 2,
      p.bus.dispatched.filter((e) => e.type === E.open).length)
  }

  // 3) 子扩展未注册 / requestOpenExtension 抛 false
  {
    const p = setupPair({ registered: [MAIN_ID] })
    p.makeHost()
    const opened = p.host().open()
    report('子扩展未注册：host.open() 返回 false 且不调 requestOpenExtension（调用方回退面板内弹窗）',
      opened === false && p.bus.opened.length === 0)

    const q = setupPair()
    q.makeHost()
    q.bus.setRequestOpenResult(false)
    const opened2 = q.host().open()
    q.makeClient()
    q.hostTimers.advance(2000)
    q.clientTimers.advance(750)
    report('requestOpenExtension 失败：open()=false、客户端收不到请求且不误挂载',
      opened2 === false && q.clientCalls.open.length === 0 &&
      q.hostWin.localStorage.getItem('isparta-next.settings.request.v1') == null &&
      q.bus.closed.length === 1)
  }

  // 4) 伪造来源 / 错误 target / 过期请求 / 重复请求
  {
    const p = setupPair()
    p.makeClient()
    const good = { id: 'main-1', source: MAIN_ID, target: SETTINGS_ID, sentAt: Date.now() }
    // 来源伪造：发送者扩展 id 不是主条目
    p.bus.dispatch({ type: E.open, extensionId: 'evil.ext', data: JSON.stringify(good) })
    // payload 绑定错误
    p.bus.dispatch({ type: E.open, extensionId: MAIN_ID, data: JSON.stringify({ id: 'm2', source: 'other', target: SETTINGS_ID, sentAt: Date.now() }) })
    p.bus.dispatch({ type: E.open, extensionId: MAIN_ID, data: JSON.stringify({ id: 'm3', source: MAIN_ID, target: 'other.target', sentAt: Date.now() }) })
    // 过期（>30s）与未来（>1s）
    p.bus.dispatch({ type: E.open, extensionId: MAIN_ID, data: JSON.stringify({ id: 'm4', source: MAIN_ID, target: SETTINGS_ID, sentAt: Date.now() - 30001 }) })
    p.bus.dispatch({ type: E.open, extensionId: MAIN_ID, data: JSON.stringify({ id: 'm5', source: MAIN_ID, target: SETTINGS_ID, sentAt: Date.now() + 1001 }) })
    const afterBad = p.clientCalls.open.length
    // 合法请求通过；重复同一 id / 更旧 sentAt 去重
    emitOpen(p.bus, MAIN_ID, good)
    emitOpen(p.bus, MAIN_ID, good)
    emitOpen(p.bus, MAIN_ID, { id: 'main-old', source: MAIN_ID, target: SETTINGS_ID, sentAt: good.sentAt - 100 })
    const afterGood = p.clientCalls.open.length
    p.clientTimers.advance(750)
    report('伪造来源 / 错 target / 过期 / 重复旧请求全部拒收，合法请求仅触发一次且不再自关',
      afterBad === 0 && afterGood === 1 && p.bus.closed.length === 0 &&
      p.client().request().id === 'main-1',
      { afterBad: afterBad, afterGood: afterGood, closed: p.bus.closed })
  }

  // 5) 主面板侧伪造 ready / closed 事件
  {
    const p = setupPair()
    p.makeHost()
    p.host().open()
    const pending = JSON.parse(p.hostWin.localStorage.getItem('isparta-next.settings.request.v1'))
    p.bus.dispatch({ type: E.ready, extensionId: 'evil.ext', data: JSON.stringify({ seen: pending.id }) })
    p.bus.dispatch({ type: E.closed, extensionId: 'evil.ext', data: JSON.stringify({ source: 'evil', target: MAIN_ID, saved: true }) })
    const spoof = { ack: p.hostCalls.ack.length, closed: p.hostCalls.closed.length }
    report('主面板拒收伪造来源的 ready/closed',
      spoof.ack === 0 && spoof.closed === 0,
      { spoof: spoof })
  }

  // 6) closed 上报：携带 saved + 默认帧率/循环交给主面板
  {
    const p = setupPair()
    p.makeClient()
    p.makeHost()
    p.host().open()
    const req = p.client().request()
    const sent = p.client().emitClosed({
      saved: true,
      itemDefaults: { frameRate: 24, loop: 5 }
    })
    report('设置窗关闭上报 closed：host 收到同一请求 id 与保存结果（itemDefaults 原样传达）',
      sent === true && p.hostCalls.closed.length === 1 &&
      p.hostCalls.closed[0].id === req.id &&
      p.hostCalls.closed[0].saved === true &&
      p.hostCalls.closed[0].itemDefaults && p.hostCalls.closed[0].itemDefaults.frameRate === 24 &&
      p.hostCalls.closed[0].itemDefaults.loop === 5 &&
      p.hostCalls.closed[0].source === SETTINGS_ID && p.hostCalls.closed[0].target === MAIN_ID,
      p.hostCalls.closed)
  }

  {
    const p = setupPair()
    p.makeClient()
    p.makeHost()
    p.host().open({ mode: 'task', tasks: [{ options: { quality: 80 } }] })
    const req = p.client().request()
    p.host().open({ mode: 'global' })
    report('同一物理窗已有任务草稿时不替换 mode 或 requestId', req.mode === 'task' && p.clientCalls.open.length === 1 && p.host().current().id === req.id)
    p.bus.dispatch({ type: E.closed, extensionId: SETTINGS_ID, data: JSON.stringify({ id: 'stale', source: SETTINGS_ID, target: MAIN_ID }) })
    report('旧窗 closed 不得清空当前任务请求', p.host().current().id === req.id && p.hostCalls.closed.length === 0)
    const change = { operationId: 'op-1', operations: [], start: true }
    p.client().applyTask(change)
    p.client().applyTask(change)
    report('任务应用 ACK 与开始只执行一次（重复消息不重复执行）', p.hostCalls.apply.length === 1 && p.hostCalls.start.length === 1 && p.clientCalls.result.length === 1 && p.clientCalls.result[0].ok)
    p.client().emitClosed({ operations: [{ action: 'editMultiOptions', payload: { quality: 40 } }] })
    report('Start 已提交，随后 closed 不得重复提交草稿', !Object.prototype.hasOwnProperty.call(p.hostCalls.closed[0], 'operations'))
    report('当前 requestId 关闭后释放物理窗', p.host().current() === null)
  }
  {
    const p = setupPair()
    p.makeClient(); p.makeHost(); p.host().open({ mode: 'task', tasks: [{ options: { quality: 80 } }] })
    const payload = { operations: [{ action: 'editMultiOptions', payload: { quality: 45 } }], allInOne: true }
    p.client().emitClosed(payload); p.client().emitClosed(payload)
    report('Native X forwards one draft, never starts conversion', p.hostCalls.closed.length === 1 && p.hostCalls.closed[0].operations[0].payload.quality === 45 && p.hostCalls.start.length === 0 && p.hostCalls.apply.length === 0)
  }
  return results
}

/* ---------------- cs.js 新 API ---------------- */

function csTests () {
  const calls = { open: [], close: 0, resize: [], dispatch: [], listen: [], unlisten: [] }
  const win = {
    __adobe_cep__: {
      getExtensionId () { return SETTINGS_ID },
      getExtensions (raw) { return raw === JSON.stringify([SETTINGS_ID]) ? JSON.stringify([{ id: SETTINGS_ID }]) : 'not-json' },
      requestOpenExtension (id, params) { calls.open.push({ id: id, params: params }); return true },
      closeExtension () { calls.close++ },
      resizeContent (w, h) { calls.resize.push({ w: w, h: h }) },
      dispatchEvent (ev) { calls.dispatch.push(ev) },
      addEventListener (type, fn, obj) { calls.listen.push({ type: type, fn: fn, obj: obj, argc: arguments.length }) },
      removeEventListener (type, fn, obj) { calls.unlisten.push({ type: type, fn: fn, obj: obj, argc: arguments.length }) }
    }
  }
  const mod = { exports: {} }
  const ctx = { window: win, self: win, module: mod, console: console }
  vm.createContext(ctx)
  vm.runInContext(CS_SRC, ctx)
  const cs = win.ispartaCS
  const fn = function () {}
  return {
    cs: cs,
    calls: calls,
    results: [
      { name: 'CEP 全局存在 Node module 时 cs.js 仍必须挂载 window.ispartaCS（不被 UMD 吞进 module.exports）', cond: !!cs && typeof cs.getExtensionId === 'function' && typeof cs.getExtensions === 'function' && !!mod.exports && typeof mod.exports.getExtensionId === 'function' },
      { name: 'cs.js getExtensionId / getExtensions 走原生 JSON 入出参', cond: !!cs && cs.getExtensionId() === SETTINGS_ID && cs.getExtensions([SETTINGS_ID]).length === 1 && cs.getExtensions([]).length === 0 },
      { name: 'cs.js requestOpenExtension / closeExtension / resizeContent 调原生且校验参数', cond: !!cs && (() => {
        const a = cs.requestOpenExtension(SETTINGS_ID, '') === true && calls.open.length === 1 && calls.open[0].id === SETTINGS_ID && calls.open[0].params === '' && cs.requestOpenExtension('x') === true && calls.open[1].params === '' &&
          cs.closeExtension() === true && calls.close === 1 &&
          cs.resizeContent(640, 500) === true && calls.resize.length === 1 && calls.resize[0].w === 640 && calls.resize[0].h === 500 &&
          cs.resizeContent(0, 500) === false && cs.resizeContent(640, -1) === false && calls.resize.length === 1
        return a
      })() },
      { name: 'cs.js dispatchEvent 补全 scope/appId/extensionId 并字符串化 data', cond: !!cs && (() => {
        const ok = cs.dispatchEvent({ type: 'x.evt', data: { a: 1 } }) === true
        const ev = calls.dispatch[0]
        return ok && ev.type === 'x.evt' && ev.scope === 'APPLICATION' && ev.appId === 'AEFT' && ev.extensionId === SETTINGS_ID && ev.data === '{"a":1}'
      })() },
      { name: 'cs.js addEventListener / removeEventListener 按原生 3 参签名显式传 null（obj）', cond: !!cs && (() => {
        const added = cs.addEventListener('x.evt', fn) === true
        const removed = cs.removeEventListener('x.evt', fn) === true
        const l = calls.listen[0]
        const r = calls.unlisten[0]
        return added && removed && l && l.type === 'x.evt' && l.fn === fn && l.argc === 3 && l.obj === null &&
          r && r.type === 'x.evt' && r.fn === fn && r.argc === 3 && r.obj === null
      })() }
    ]
  }
}

/* ---------------- 负向对照（内存变异） ---------------- */

/** 在带 CEP Node 全局 module 的窗口里跑 cs.js，返回 window.ispartaCS 是否缺失（旧 UMD 会被吞掉） */
function csHiddenByModule (transform) {
  const src = transform ? transform(CS_SRC) : CS_SRC
  const win = { __adobe_cep__: { getExtensionId () { return SETTINGS_ID } } }
  const ctx = { window: win, self: win, module: { exports: {} }, console: console }
  vm.createContext(ctx)
  vm.runInContext(src, ctx, { filename: 'cs.js' })
  return !win.ispartaCS
}

function forgedOpenAccepted (transform) {
  const p = setupPair({ clientTransform: transform })
  p.makeClient()
  const good = { id: 'main-x', source: MAIN_ID, target: SETTINGS_ID, sentAt: Date.now() }
  p.bus.dispatch({ type: E.open, extensionId: 'evil.ext', data: JSON.stringify(good) })
  return p.clientCalls.open.length > 0
}

function desktopEnabledWithoutNative (transform) {
  const bus = createBus(new Set([MAIN_ID]))
  const win = makeCepWindow(MAIN_ID, bus, false)
  const api = loadSw(win, createTimers(), transform)
  return api.isCepNativeHost() === true || api.installSettingsHost({}).supported === true
}

function oldRequestAccepted (transform) {
  const win = makeCepWindow(MAIN_ID, createBus(new Set()), false)
  const api = loadSw(win, createTimers(), transform)
  const now = 2000000
  return api.readSettingsRequest({ id: 'old', source: MAIN_ID, target: SETTINGS_ID, sentAt: now - 60000 }, now) !== null
}

/** 输出设置入口误接独立窗的判据（方法体内是否出现全局设置窗符号） */
function outputEntryMissingDetachedWindow (homeSrc) {
  return ['toggleSettings', 'onOpenTaskSetting', 'openSettingsWindow'].some(name => !/tryOpenSettingsWindow\('task'\)/.test(methodBlock(homeSrc, name)))
}

async function run () {
  const results = mainTests()
  results.forEach((r) => ok(r.name, r.cond, r.detail))

  const cs = csTests()
  cs.results.forEach((r) => ok(r.name, r.cond))

  // 负向对照：删掉 client accept 的发送者校验 → 伪造 open 会被接受（证明正例判据有效）
  const noSenderCheck = (src) => src.replace('if (eventSender(ev) !== mainId) { return }', '')
  ok('负向对照基线：真实实现下伪造来源 open 被拒', forgedOpenAccepted(null) === false)
  ok('负向对照：源码删掉 sender 校验后伪造 open 会被接受（判据能抓住回归）', forgedOpenAccepted(noSenderCheck) === true)

  // 负向对照：CEP 门控退化成只认 ispartaCS（桌面 / mock 有该桥但无 __adobe_cep__）→ 桌面会被误启
  const looseGate = (src) => src.replace(
    /function cepNativeExtensionId \(w\) \{[\s\S]*?\n\}/,
    'function cepNativeExtensionId (w) { var cs = w && w.ispartaCS; return (cs && cs.getExtensionId && cs.getExtensionId()) || "" }'
  )
  ok('负向对照基线：真实实现下无 __adobe_cep__ 的非原生窗口不启用窗口桥', desktopEnabledWithoutNative(null) === false)
  ok('负向对照：门控放宽到只认 ispartaCS 后非原生窗口会被误启（判据能抓住回归）', desktopEnabledWithoutNative(looseGate) === true)

  // 负向对照：TTL 放大到极大值 → 60s 前旧请求会被接受
  const hugeTtl = (src) => src.replace('export const SETTINGS_REQUEST_MAX_AGE = 30000', 'export const SETTINGS_REQUEST_MAX_AGE = 999999999')
  ok('负向对照基线：真实实现下 60s 前旧请求被拒', oldRequestAccepted(null) === false)
  ok('负向对照：TTL 放大后 60s 前旧请求会被接受（判据能抓住回归）', oldRequestAccepted(hugeTtl) === true)

  // 负向对照：退回旧 UMD（有 module 就只走 module.exports）→ CEP 里 window.ispartaCS 消失
  const swallowUmd = (src) => src.replace(
    /if \(typeof module === 'object' && module\.exports\) \{[\s\S]*?root\.ispartaCS = api\n  \}/,
    "if (typeof module === 'object' && module.exports) { module.exports = api } else if (!(typeof module === 'object' && module.exports)) { root.ispartaCS = api }"
  )
  ok('负向对照基线：真实 cs.js 在 CEP module 全局存在时仍挂载 window.ispartaCS', csHiddenByModule(null) === false)
  ok('负向对照：退回旧 UMD 后 CEP 里 window.ispartaCS 被 module.exports 吞掉（判据能抓住回归）',
    swallowUmd(CS_SRC) !== CS_SRC && csHiddenByModule(swallowUmd) === true)

  const oldEntry = HOME_VUE.replace("if (this.tryOpenSettingsWindow('task')) return", '')
  ok('负向对照基线：所有任务入口使用统一独立窗', !outputEntryMissingDetachedWindow(HOME_VUE))
  ok('负向对照：恢复旧覆盖层入口会被发现', outputEntryMissingDetachedWindow(oldEntry))
  console.log('\n' + passed + ' passed / ' + failed + ' failed')
}

run().catch((e) => {
  console.error(e && e.stack || e)
  process.exitCode = 1
})
