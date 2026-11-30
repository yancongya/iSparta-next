<template>
  <is-dialog
    :visible="visible"
    :title="$t('logTitle')"
    width="100%"
    panel-class="log-panel"
    root-class="log-dialog"
    @close="$emit('close')"
  >
    <template #title>
      <span class="log-title">
        <span class="log-title__dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span class="log-title__name">{{ $t('logTitle') }}</span>
        <span class="log-title__count mono">{{ shown.length }} / {{ entries.length }}</span>
      </span>
    </template>

    <div class="log">
      <div class="log__bar" role="group" :aria-label="$t('logFilter')">
        <div class="log__chips">
          <button
            v-for="f in filters"
            :key="f"
            type="button"
            class="log__chip"
            :class="['is-' + f, { 'is-on': filter === f }]"
            :title="$t(levelKey(f))"
            @click="filter = f"
          >
            <is-icon :name="levelIcon(f)" size="xs" class="log__chip-ico" />
            <span class="log__chip-label">{{ $t(levelKey(f)) }}</span>
            <span v-if="f !== 'all' && counts[f]" class="log__chip-n mono">{{ counts[f] }}</span>
          </button>
        </div>
        <span
          class="log__debug"
          :title="debugHint"
        >
          <span class="log__debug-label">{{ $t('debugToggle') }}</span>
          <is-switch
            :value="debugEnabled"
            :disabled="debugBusy"
            @change="onDebugToggle"
          />
          <i class="log__debug-dot" :class="'is-' + debugStatus" aria-hidden="true"></i>
          <button
            type="button"
            class="log__debug-copy"
            :aria-label="$t('debugCopyPrompt')"
            v-tip="$t('debugCopyPromptTip')"
            @click="copyAgentPrompt"
          >
            <is-icon name="copy" size="sm" />
          </button>
        </span>
        <is-checkbox v-model="follow" class="log__follow">{{ $t('logFollow') }}</is-checkbox>
      </div>

      <is-scroll-fade ref="list" class="log__list" tabindex="0" :aria-label="$t('logTitle')">
        <p v-if="!shown.length" class="log__empty">{{ $t('logEmpty') }}</p>
        <div
          v-for="e in shown"
          :key="e.id"
          class="log__row"
          :class="'log__row--' + e.level"
          :title="fullText(e)"
        >
          <span class="log__t mono">{{ e.t }}</span>
          <span class="log__lv mono">{{ e.level }}</span>
          <span class="log__msg">{{ e.msg }}<span v-if="e.detail" class="log__detail mono">{{ e.detail }}</span></span>
        </div>
      </is-scroll-fade>
    </div>

    <template #footer>
      <button type="button" class="log__act" @click="copyAll">
        <is-icon name="save" size="sm" />{{ $t('logCopy') }}
      </button>
      <button type="button" class="log__act log__act--danger" @click="clear">
        <is-icon name="trash" size="sm" />{{ $t('logClear') }}
      </button>
    </template>
  </is-dialog>
</template>

<!--
  全局运行日志面板：工具条上的日志按钮打开。
  自动跟随滚动只在用户本来就停在底部时生效——否则用户往上翻看历史时会被强行拽走。
  条目单行省略（悬停 title 看全文），筛选 chips 固定一行；面板在 CEP 小屏铺满可用区。
-->
<script>
import IsDialog from './ui/IsDialog.vue'
import IsIcon from './ui/IsIcon.vue'
import IsCheckbox from './ui/IsCheckbox.vue'
import IsSwitch from './ui/IsSwitch.vue'
import log from '../log'
import notice from '../notice'
import { statusKey, connectionHint, agentPrompt, copyText } from '../../util/debugLogFeedback'
import { currentDebugLogPort } from '../../util/debugLogHost'

const debugLog = log.debugLog

export default {
  name: 'IsLogPanel',
  components: { IsDialog, IsIcon, IsCheckbox, IsSwitch },
  props: {
    visible: { type: Boolean, default: false }
  },
  data () {
    return {
      filters: ['all', 'info', 'ok', 'warn', 'error'],
      filter: 'all',
      follow: true,
      debugState: debugLog ? debugLog.getSnapshot() : { enabled: false, status: 'off' }
    }
  },
  computed: {
    debugEnabled () { return !!(this.debugState && this.debugState.enabled) },
    debugBusy () { return !!(this.debugState && this.debugState.status === 'starting') },
    debugStatus () { return (this.debugState && this.debugState.status) || 'off' },
    debugPort () { return currentDebugLogPort() },
    debugHint () {
      var t = (key, vars) => this.$t(key, vars)
      return connectionHint(this.debugState, t)
    },
    entries () {
      return log.state.entries
    },
    shown () {
      if (this.filter === 'all') { return this.entries }
      return this.entries.filter((e) => e.level === this.filter)
    },
    counts () {
      var c = { info: 0, ok: 0, warn: 0, error: 0 }
      this.entries.forEach(function (e) { if (c[e.level] !== undefined) { c[e.level] += 1 } })
      return c
    }
  },
  watch: {
    visible (v) {
      if (v) {
        log.markRead()
        this.$nextTick(this.scrollToEnd)
      }
    },
    'entries.length' () {
      if (this.visible && this.follow) {
        this.$nextTick(this.scrollToEnd)
      }
    },
    filter () {
      this.$nextTick(this.scrollToEnd)
    }
  },
  created () {
    if (debugLog) {
      this._unsubscribeDebug = debugLog.subscribe((state) => { this.debugState = state })
    }
  },
  beforeDestroy () {
    if (this._unsubscribeDebug) { this._unsubscribeDebug() }
  },
  methods: {
    async onDebugToggle (enabled) {
      if (!debugLog) return
      var self = this
      if (!enabled) {
        self.debugState = debugLog.disable()
        notice.info(self.$t('debugSwitchedOff'))
        return
      }
      var result = await debugLog.enable()
      if (!result) return // 被更新的操作取代
      self.debugState = result
      if (result.status === 'ready') {
        notice.success(self.$t('debugSwitchedOn'))
      } else if (result.status === 'error' || result.status === 'unavailable') {
        notice.error(self.$t(statusKey(result)))
      }
    },
    // 复制给其他 agent 的 prompt；用的是服务真实地址（若已就绪），否则按当前端口拼
    copyAgentPrompt () {
      var self = this
      var source = (self.debugState && self.debugState.url) || self.debugPort
      var text = agentPrompt(source, (key, vars) => self.$t(key, vars))
      copyText(text).then((ok) => {
        notice[ok ? 'success' : 'warning'](self.$t(ok ? 'debugPromptCopied' : 'debugPromptCopyFailed'))
      })
    },
    // 本仓库字典是扁平键，vue-i18n 会把「logLevel.all」当路径解析，故显式映射
    levelIcon (f) {
      return { all: 'list', info: 'info', ok: 'check', warn: 'alert', error: 'x-circle' }[f] || 'info'
    },
    levelKey (f) {
      return { all: 'logLvAll', info: 'logLvInfo', ok: 'logLvOk', warn: 'logLvWarn', error: 'logLvError' }[f] || 'logLvAll'
    },
    fullText (e) {
      return e.detail ? e.msg + ' · ' + e.detail : e.msg
    },
    scrollToEnd () {
      var host = this.$refs.list
      var el = host && (host.$el || host)
      if (el && el.scrollTop !== undefined) { el.scrollTop = el.scrollHeight }
      if (host && typeof host.scrollToBottom === 'function') { host.scrollToBottom() }
    },
    clear () {
      log.clear()
    },
    copyAll () {
      var text = log.toText()
      if (!text) { return }
      var done = () => {
        this.$emit('copied')
        notice.success(this.$t('logCopySuccess'))
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => {
          if (this.fallbackCopy(text)) done()
          else notice.error(this.$t('logCopyFailed'))
        })
      } else {
        if (this.fallbackCopy(text)) done()
        else notice.error(this.$t('logCopyFailed'))
      }
    },
    // sandbox 渲染进程里 navigator.clipboard 可能因缺少焦点/权限而 reject，
    // execCommand 虽已废弃但在 Electron 内仍可用，作为兜底
    fallbackCopy (text) {
      var ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0'
      document.body.appendChild(ta)
      ta.select()
      var copied = false
      try {
        copied = document.execCommand('copy')
      } catch (e) { copied = false }
      finally { document.body.removeChild(ta) }
      return copied
    }
  }
}
</script>
