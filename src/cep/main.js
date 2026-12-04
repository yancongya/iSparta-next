/**
 * CEP 面板 Vue 2 入口：挂载**完整工作台**（与桌面同一 UI）。
 * 构建：vue-cli --mode cep → targets/cep/ui/
 *
 * 挂的是 RootGate（内部再分流工作台 / 首启引导），CEP 无 vue-router，
 * 故不挂路由，见 docs/PLAN-GUIDE-PAGES.md §5.1。
 *
 * 禁止精简 CepApp 作终态：CepApp 仅保留为可选 demo，不在此挂载。
 * AE 特殊化只经 host-env / sourceAdapter 注入，不另维护平行面板。
 */
// mockup 必须最先求值：ensure-bridge / store 都在模块顶层读 window 桥
import './mockup'
import './ensure-bridge'
import '../util/mock-bridge'
import Vue from 'vue'
import AsyncComputed from 'vue-async-computed'
import _ from 'lodash'
import 'normalize.css/normalize.css'
import '../ui-next/styles/tokens.css'
import '../ui-next/styles/ui.scss'
import UIComponents from '../ui-next/components/ui'
import TipDirective from '../ui-next/tip'
import ThemeManager from '../ui-next/theme'
import i18n, { syncLocaleFromStorage } from '../i18n'
import store from '../store'
import RootGate from '../ui-next/views/RootGate.vue'
import './comp-source'
import appLog from '../ui-next/log'

if (typeof window !== 'undefined' && !window.__cepLogHooked) {
  window.__cepLogHooked = true
  let inHook = false
  const forward = (level, args) => {
    if (inHook) return
    inHook = true
    try {
      const msg = Array.prototype.map.call(args, (a) => {
        if (a instanceof Error) return a.stack || a.message
        if (typeof a === 'object' && a !== null) {
          try { return JSON.stringify(a) } catch (e) { return String(a) }
        }
        return String(a)
      }).join(' ')
      if (msg) appLog[level]('[CEP Console]', msg)
    } catch (e) { /* ignore */ } finally { inHook = false }
  }
  const origErr = console.error
  const origWarn = console.warn
  console.error = function () { forward('error', arguments); return origErr.apply(console, arguments) }
  console.warn = function () { forward('warn', arguments); return origWarn.apply(console, arguments) }
  window.addEventListener('error', (ev) => {
    forward('error', [ev && (ev.error || ev.message || 'Unknown error')])
  })
  window.addEventListener('unhandledrejection', (ev) => {
    forward('error', [ev && ev.reason ? ev.reason : 'Unhandled rejection'])
  })
}

Vue.config.productionTip = false

Vue.use(AsyncComputed)
Vue.use(UIComponents)
Vue.directive('tip', TipDirective)

// 与桌面 main.js 相同的展示过滤器（projectList / setting 依赖）
Vue.filter('basePath', function (value) {
  if (!value || typeof value !== 'string') { return '' }
  return '../' + _.compact(_.takeRight(value.split('/'), 3)).join('/')
})

Vue.filter('fileLink', function (value) {
  return value[0]
})

// 必须在挂载前：主题类写到 html/body，避免首帧闪烁
ThemeManager.init()
// CEP 小屏铺满：与主题类同挂 html/body，避免首帧布局闪烁（卸载不必须）
if (document.documentElement) document.documentElement.classList.add('is-cep')
if (document.body) document.body.classList.add('is-cep')
// store/index.js 模块作用域已绑定 storage 路径，此刻才读得到用户语言
syncLocaleFromStorage()

new Vue({
  i18n,
  store,
  render: (h) => h(RootGate),
  data: {
    // 与桌面一致：$root.eventBus 中转 openGlobalSetting 等
    eventBus: new Vue()
  }
}).$mount('#app')

// 落地页 demo（landing/demo-cep）：与桌面 demo 同一套消息协议——
// 跟随父页面的语言 / 主题，挂载后通知父级取消骨架屏。生产 CEP 面板不走这里。
if (process.env.VUE_APP_LANDING_DEMO === '1') {
  const applyDemoLanguage = (language) => {
    if (language === 'en-US' || language === 'zh-CN') {
      i18n.locale = language === 'en-US' ? 'en-us' : 'zh-cn'
    }
  }
  applyDemoLanguage(new URLSearchParams(window.location.search).get('lang'))
  window.addEventListener('message', (event) => {
    const data = event.data
    if (event.source !== window.parent || !data || data.type !== 'isparta-demo-appearance') return
    applyDemoLanguage(data.language)
    ThemeManager.set(data.theme)
  })
  requestAnimationFrame(() => requestAnimationFrame(() => {
    window.parent.postMessage('isparta-demo-cep-ready', '*')
  }))
}

// CEP + webpack HMR：仅在「发生更新并被 accept」后整页刷新一次。
// 禁止用 status==='ready' 触发 reload——那会在每次进页时循环刷新。
if (module.hot) {
  var _hotReloaded = false
  module.hot.accept(function () {
    if (_hotReloaded) { return }
    _hotReloaded = true
    window.location.reload()
  })
}
