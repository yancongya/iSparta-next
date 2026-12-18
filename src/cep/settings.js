/** CEP 原生 Modeless 设置窗入口。
 * 同一个独立窗按请求 mode 挂载全局设置或任务输出设置，复用桌面组件。
 * 任务只使用内存草稿；主面板拥有真实任务状态、持久化和转换执行。
 * 750ms 无有效请求自动关窗；不在工作区恢复时挂载空面板。
 * 桌面与纯浏览器预览保持旧入口。 */
import './mockup'
import './ensure-bridge'
import '../util/mock-bridge'
import Vue from 'vue'
import AsyncComputed from 'vue-async-computed'
import 'normalize.css/normalize.css'
import '../ui-next/styles/tokens.css'
import '../ui-next/styles/ui.scss'
import UIComponents from '../ui-next/components/ui'
import TipDirective from '../ui-next/tip'
import ThemeManager from '../ui-next/theme'
import i18n, { syncLocaleFromStorage } from '../i18n'
import GlobalSetting from '../components/globalSetting/globalSetting.vue'
import Setting from '../components/setting/setting.vue'
import { createTaskDraft } from '../util/taskSettingsDraft'
import notice from '../ui-next/notice'
import IsNoticeHost from '../ui-next/components/IsNoticeHost.vue'
import IsConfirmDialog from '../ui-next/components/IsConfirmDialog.vue'
import IsReleaseNotesDialog from '../ui-next/components/IsReleaseNotesDialog.vue'
import { installSettingsClient } from '../util/settingsWindow'

Vue.config.productionTip = false
Vue.use(AsyncComputed)
Vue.use(UIComponents)
Vue.directive('tip', TipDirective)
if (document.documentElement) document.documentElement.classList.add('is-cep')
if (document.body) document.body.classList.add('is-cep')

let mounted = false
let closedSent = false
let client = null
let pendingOperation = ''
let applyTimer = null
let vm = null
let globalSaved = {}
let closingFromStart = false

/** 告知主面板本窗关闭（可带保存结果：主题/语言/默认帧率等由主面板同步） */
function notifyClosed (payload) {
  if (closedSent || !mounted || !client || !client.request()) return
  closedSent = true
  try { client.emitClosed(payload || {}) } catch (e) { /* 主面板回读失败不阻断关窗 */ }
}

async function mountSettings (req) {
  if (mounted) return
  mounted = true
  // 只有真实请求才初始化共享 storage；工作区误恢复的空窗不读写任务缓存。
  const store = (await import('../store')).default
  ThemeManager.init()
  syncLocaleFromStorage()
  const taskMode = !!req && req.mode === 'task'
  // 独立窗任务仅持有内存草稿；真正 Vuex 任务状态、预检及执行始终在主面板。
  const draft = taskMode ? createTaskDraft(req.tasks, Vue.observable, Vue.set) : null
  function updateWindowTitle () {
    const title = 'iSparta · ' + i18n.t(taskMode ? 'outputConfig' : 'defaultSetting')
    document.title = title
    try {
      const host = window.__adobe_cep__
      if (host && typeof host.invokeSync === 'function') host.invokeSync('setWindowTitle', title)
    } catch (eTitle) { /* document title remains available */ }
  }
  updateWindowTitle()
  vm = new Vue({
    i18n,
    store: taskMode ? draft : store,
    data: {
      eventBus: new Vue(),
      allInOne: !!(req && req.allInOne),
      busy: false
    },
    watch: { '$i18n.locale': updateWindowTitle },
    methods: {
      onSaved (payload) {
        globalSaved = Object.assign(globalSaved, { saved: true }, payload || {})
      },
      flushAndNotify () {
        if (closedSent) return
        const form = this.$refs.form
        if (taskMode) {
          if (closingFromStart || this.busy) { notifyClosed(); return }
          if (form) form.commitSizeDraft()
          notifyClosed({ operations: draft.operations(), allInOne: this.allInOne })
        } else {
          if (form) form.flushStandalone()
          notifyClosed(globalSaved)
        }
      },
      onRequestClose () {
        this.flushAndNotify()
        closeSelf()
      },
      applyDraft (start) {
        if (this.busy || !client || !draft) return
        this.busy = true
        pendingOperation = String(Date.now()) + '-' + Math.random().toString(36).slice(2)
        applyTimer = setTimeout(() => {
          this.busy = false
          pendingOperation = ''
          notice.warning(i18n.t('settingsWindowTimeout'))
        }, 5000)
        const sent = client.applyTask({ operationId: pendingOperation, operations: draft.operations(), start: !!start, allInOne: this.allInOne })
        if (!sent && pendingOperation) {
          clearTimeout(applyTimer)
          pendingOperation = ''
          this.busy = false
          notice.warning(i18n.t('settingsWindowTimeout'))
        }
      }
    },
    render (h) {
      var self = this
      const component = taskMode ? h(Setting, {
        ref: 'form',
        props: { detached: true, allInOne: this.allInOne, busy: this.busy },
        on: {
          'toggle-all-in-one': () => { self.allInOne = !self.allInOne },
          'request-close': () => self.onRequestClose(),
          'apply-draft': start => self.applyDraft(start)
        }
      }) : h(GlobalSetting, {
        ref: 'form',
        props: { standalone: true },
        on: {
          saved: function (payload) { self.onSaved(payload) },
          'request-close': function () { self.onRequestClose() }
        }
      })
      return h('div', { staticClass: 'setwin ' + (taskMode ? 'setwin--task' : 'setwin--global') }, [
        component,
        h(IsNoticeHost),
        h(IsConfirmDialog),
        h(IsReleaseNotesDialog)
      ])
    }
  }).$mount('#app')
}

function closeSelf () {
  if (!client || !client.supported) return
  try { client.closeWindow() } catch (eClose) { /* 宿主负责关窗，异常不影响 */ }
}

client = installSettingsClient({
  onOpen (req) {
    // 同步事件总线也必须等待 client 赋值，不留空引用。
    Promise.resolve().then(() => mountSettings(req))
  },
  onResult (data) {
    if (!pendingOperation || data.operationId !== pendingOperation || !vm) return
    clearTimeout(applyTimer)
    pendingOperation = ''
    vm.busy = false
    if (data.ok === true) {
      closingFromStart = true
      notifyClosed({ saved: true })
      closeSelf()
    }
    else notice.warning(i18n.t('settingsDraftStale'))
  }
})

if (client.preview) {
  // 纯浏览器预览：无原生 CEP，直接挂全局设置页（与主面板 mock 同一套 storage / mock 桥）
  mountSettings()
} else if (client.supported) {
  function flushWindow () { if (vm) vm.flushAndNotify(); else notifyClosed() }
  window.addEventListener('pagehide', flushWindow)
  window.addEventListener('beforeunload', flushWindow)
  window.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && vm && client.request() && client.request().mode === 'task' && !vm.busy) vm.onRequestClose()
  })
}

// CEP + webpack HMR：更新被 accept 后整页刷新一次（与 main.js 同一策略）
if (module.hot) {
  var _hotReloaded = false
  module.hot.accept(function () {
    if (_hotReloaded) { return }
    _hotReloaded = true
    window.location.reload()
  })
}
