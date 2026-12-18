<template>
  <div
    class="ib"
    @contextmenu.prevent
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <globalsetting></globalsetting>
    <is-notice-host></is-notice-host>
    <is-confirm-dialog></is-confirm-dialog>

    <!-- 自绘顶栏（桌面 frameless）：品牌名 + 版本号 + 窗口按钮。
         ⚠ 空态工具按钮**不在这条顶栏里**：整条是 -webkit-app-region: drag 拖拽区，
         插槽内容不带 no-drag 时 Windows 收不到鼠标事件（既无 hover 也点不动）。
         它们挂在空态面板内部右上角（.ib-import__panel > .ib-import__acts），
         空态因此只剩一条品牌顶栏，win / mac 长得一致。
         CEP 有任务态由 html.is-cep 的 .ib-rail 横排顶栏接管品牌，故这条不渲染。 -->
    <is-win-bar v-if="showWinBar" />

    <!-- 空态：无任务时全屏导入 -->
    <section v-if="isEmpty" class="ib-import">
      <!-- 面板 + 面板内右上角工具按钮共用这一个定位容器。
           ⚠ 按钮是面板的**兄弟**节点而非子节点：上传框与合成树只有一份按钮标记，
             不能为了塞进框内复制两份；所以定位偏移由 shell.scss 的
             .ib-import__acts 手工补上面板那层外边距。 -->
      <div class="ib-import__panel">
        <!-- 空态工具按钮：视图切换（仅 CEP）/ 使用引导 / 设置；主题切换仅桌面显示。
             显隐与有任务态顶栏共用 toolbar.layout，避免关掉后空态仍显示 -->
        <div class="ib-import__acts">
          <button
            v-if="supportsCompImport && toolEnabled('view')"
            type="button"
            class="ib-iconbtn"
            :class="{ 'is-active': compTreeOpen }"
            :title="compTreeOpen ? $t('inputItems') : $t('compTreeOpen')"
            @click="toggleView"
          >
            <is-icon :name="compTreeOpen ? 'list' : 'layers'" />
          </button>
          <button v-if="toolEnabled('help')" type="button" class="ib-iconbtn" :title="$t('obOpenGuide') || '使用引导'" @click="openOnboarding">
            <is-icon name="question" />
          </button>
          <button type="button" class="ib-iconbtn" :title="$t('defaultSetting')" @click="openGlobalSetting">
            <is-icon name="settings" />
            <span v-if="updateBadge" class="ib-rail__badge" aria-hidden="true" />
          </button>
          <button v-if="!supportsCompImport && toolEnabled('theme')" type="button" class="ib-iconbtn" :title="themeTitle" @click="toggleTheme">
            <is-icon :name="theme === 'dark' ? 'sun' : 'moon'" />
          </button>
        </div>

        <!-- 合成树占任务列表区；不与空态画框嵌套 -->
        <div v-if="supportsCompImport && compTreeOpen" class="ib-main__list">
          <comp-tree
            @add="onCompTreeAdd"
            @close="compTreeOpen = false"
            @configure="onCompConfigure"
          />
        </div>
        <!-- 空态：CEP 点击刷新合成；桌面点击/拖入导入文件 -->
        <div
          v-else
          class="ib-drop"
          :class="{ 'is-hot': dragging }"
          @click="onPick"
        >
          <div class="ib-drop__icon">
            <div class="ib-folder">
              <div class="ib-folder__front">
                <div class="ib-folder__tip"></div>
                <div class="ib-folder__cover"></div>
              </div>
              <div class="ib-folder__back"></div>
            </div>
          </div>
          <h1>{{ supportsCompImport ? $t('compRefresh') : $t('uploadTips') }}</h1>
          <p class="ib-drop__rule">{{ supportsCompImport ? $t('uploadCompRule') : $t('uploadRule') }}</p>
          <!-- 仅工程/扫描异常时提示；正常扫描结果静默 -->
          <p v-if="projectStatusMsg" class="ib-drop__status">{{ projectStatusMsg }}</p>
          <div v-if="!supportsCompImport" class="keyboard-hint">
            <p>{{ $t('pasteHint') }}</p>
            <div class="keyboard-keys">
              <span class="keyboard-key" id="ctrl-key" :class="{ 'key-pressed': pressed === 'Control' }" @click.stop="onKeyClick('Control')">CTRL</span>
              <span class="plus">+</span>
              <span class="keyboard-key" id="v-key" :class="{ 'key-pressed': pressed === 'v' }" @click.stop="onKeyClick('v')">V</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- 有任务：中列表 + 右设置 两栏 -->
    <section v-else class="ib-ws">
      <div class="ib-main">
        <div class="ib-main__list">
          <!-- 两个视图常驻：切换只改显隐，不销毁实例，避免重建惰性估算调度器 /
               重新读工程树。桌面端（supportsCompImport=false）仍不创建 comp-tree。 -->
          <comp-tree
            v-if="supportsCompImport"
            v-show="compTreeOpen"
            @add="onCompTreeAdd"
            @close="compTreeOpen = false"
            @select="onCompSelect"
            @configure="onCompConfigure"
          />
          <project-list
            ref="projectList"
            v-show="!(supportsCompImport && compTreeOpen)"
          ></project-list>
        </div>
        <sort-bar ref="taskStarter"></sort-bar>
      </div>

      <!-- 中间列：工具条 + 可拖拽分隔 -->
      <div
        class="ib-rail"
        :class="{ 'is-resizing': resizing }"
      >
        <!-- 工具按钮：顺序与显隐来自 toolbarRegistry（所配即所见，与全局设置「工具栏」区块同源）。
             每个分支保留原有 class / title / 事件，只改外层分发。 -->
        <template v-for="id in railOrder">
          <!-- CEP 顶栏左侧 logo：点击跳落地页（openExternal 内部走 cep.util） -->
          <button
            v-if="id === 'brand'"
            :key="id"
            type="button"
            class="ib-rail__brand"
            :title="appName"
            @click="openLanding"
          >
            <span class="ib-rail__brand-mark" aria-hidden="true">
              <img class="ib-rail__logo-static" src="icons/icon-brand.svg" width="18" height="18" alt="" decoding="async" />
              <img class="ib-rail__logo-anim" src="isparta-next-media-state-cycle-loop.svg" width="18" height="18" alt="" decoding="async" />
            </span>
            <span class="ib-rail__brand-text">{{ appName }}</span>
            <span class="ib-rail__brand-ver mono">{{ appVersion }}</span>
          </button>

          <!-- 使用引导：随时可重新调起（首启已自动弹过也能再打开） -->
          <button
            v-else-if="id === 'help'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--help"
            :title="$t('obOpenGuide')"
            @click="openOnboarding"
          >
            <is-icon name="question" size="sm" />
          </button>

          <!-- 视图切换：单按钮，图标跟当前模式走（任务列表 list ↔ 合成树 layers） -->
          <button
            v-else-if="id === 'view'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--layers"
            :class="{ 'is-active': compTreeOpen }"
            :title="compTreeOpen ? $t('inputItems') : $t('compTreeOpen')"
            @click="toggleView"
          >
            <is-icon :name="compTreeOpen ? 'list' : 'layers'" size="sm" />
          </button>

          <!-- 手动刷新合成列表：替代原每 60 s 轮询 + 面板恢复可见即刷新 -->
          <button
            v-else-if="id === 'refresh'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--refresh"
            :class="{ 'is-spinning': refreshingComps }"
            :disabled="refreshingComps"
            :title="$t('refreshCompsTip')"
            @click="onRefreshComps"
          >
            <is-icon name="refresh" size="sm" />
          </button>

          <button
            v-else-if="id === 'theme'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--theme"
            :title="themeTitle"
            @click="toggleTheme"
          >
            <is-icon :name="theme === 'dark' ? 'sun' : 'moon'" size="sm" />
          </button>

          <div v-else-if="id === 'lang'" :key="id" class="ib-rail__lang">
            <button
              type="button"
              class="ib-rail__btn ib-rail__btn--lang"
              :title="$t('language') + '：' + currentLangLabel"
              @click="langOpen = !langOpen"
            >
              <is-icon name="globe" size="sm" />
            </button>
            <transition name="is-fade">
              <div v-if="langOpen" class="ib-rail__pop" @mouseleave="langOpen = false">
                <button
                  v-for="l in languages"
                  :key="l.value"
                  type="button"
                  class="ib-rail__opt"
                  :class="{ 'is-on': l.value === locale }"
                  @click="pickLanguage(l.value)"
                >{{ l.label }}</button>
              </div>
            </transition>
          </div>

          <button
            v-else-if="id === 'settings'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--settings"
            :title="$t('defaultSetting')"
            @click="openGlobalSetting"
          >
            <is-icon name="settings" size="sm" />
            <span v-if="updateBadge" class="ib-rail__badge" aria-hidden="true" />
          </button>

          <!-- CEP 多选：显式批量输出设置入口。与右端「展开输出设置」箭头指向同一个
               setting 组件；箭头是 toggle，这里只打开不关闭，且全程不碰选中态 -->
          <button
            v-else-if="id === 'batch' && selectedCount > 1"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--batch"
            :class="{ 'is-active': settingsDialogOpen || settingsWindowMode === 'task' }"
            :title="$t('batchOutputSetting', { n: selectedCount })"
            :disabled="isLocked"
            @click="openSettingsWindow"
          >
            <is-icon name="sliders" size="sm" />
            <span class="ib-rail__count" aria-hidden="true">{{ selectedCount }}</span>
          </button>

          <!-- 默认复制文件；按住 Alt 悬停后点击可打开输出目录 -->
          <button
            v-else-if="id === 'output'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--output"
            :title="outputActionTitle"
            :aria-disabled="!selectedCompletedItems.length ? 'true' : 'false'"
            :class="{ 'is-disabled': !selectedCompletedItems.length }"
            @mouseenter="outputActionHover = true"
            @mouseleave="outputActionHover = false"
            @click="onOutputActionClick"
          >
            <is-icon :name="isOutputFolderMode ? 'folder-open' : 'clipboard'" size="sm" />
          </button>

          <!-- 删除所选任务：仅桌面文件任务；CEP 任务=合成列表，删除会清空且无意义 -->
          <button
            v-else-if="id === 'delete'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--danger"
            :title="$t('shortcutDelete')"
            :disabled="isLocked || !selectedCount"
            @click="onDeleteSelected"
          >
            <is-icon name="trash" size="sm" />
            <span v-if="selectedCount" class="ib-rail__count" aria-hidden="true">{{ selectedCount }}</span>
          </button>

          <!-- 运行日志：未读时右上角亮小点，warn/error 才计数，普通 info 不打扰 -->
          <button
            v-else-if="id === 'log'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--log"
            :class="{ 'is-active': logOpen }"
            :title="$t('logTip')"
            @click="logOpen = true"
          >
            <is-icon name="terminal" size="sm" />
            <span v-if="logUnread" class="ib-rail__badge" aria-hidden="true" />
            <span class="is-sr-only" aria-live="polite">{{ logUnread }}</span>
          </button>

          <div
            v-else-if="id === 'grip'"
            :key="id"
            class="ib-rail__grip"
            :title="$t('resizeHint')"
            @mousedown="startResize"
          ></div>

          <button
            v-else-if="id === 'fold'"
            :key="id"
            type="button"
            class="ib-rail__btn ib-rail__btn--end"
            :title="(supportsCompImport ? settingsDialogOpen : settingsOpen) ? $t('foldSettings') : $t('expandSettings')"
            @click="toggleSettings"
          >
            <is-icon :name="(supportsCompImport ? settingsDialogOpen : settingsOpen) ? 'chevron-right' : 'chevron-left'" size="sm" />
          </button>
        </template>
      </div>

      <!-- 右侧：输出设置 -->
      <div class="ib-side" :class="{ 'ib-side--shut': !settingsOpen }" :style="sideStyle">
        <div v-show="settingsOpen" class="ib-side__body">
          <setting
            :all-in-one="settingAllInOne"
            @toggle-all-in-one="toggleSettingAllInOne"
          ></setting>
        </div>
      </div>
    </section>

    <!-- 全局拖拽反馈：拖入瞬间给出「松手就能导入」的确定感 -->
    <transition name="is-fade">
      <div v-if="dragging && items.length" class="ib-dragover">
        <div class="ib-dragover__box">
          <is-icon name="download" size="xl" />
          <span>{{ $t('dropToImport') }}</span>
        </div>
      </div>
    </transition>

    <is-log-panel :visible="logOpen" @close="logOpen = false" />
    <!-- CEP 浏览器预览回退全屏覆盖设置；原生宿主用 Modeless，桌面侧栏不变 -->
    <div
      v-if="supportsCompImport && settingsDialogOpen"
      class="ib-set-overlay"
      :class="{ 'is-all-in-one': settingAllInOne }"
    >
      <div class="ib-set-overlay__bar">
        <span>{{ $t('outputConfig') }}</span>
        <div class="ib-set-overlay__acts">
          <button
            type="button"
            class="ib-iconbtn"
            :class="{ 'is-active': settingAllInOne }"
            :title="settingAllInOne ? $t('toTabbed') : $t('toAllInOne')"
            :aria-label="settingAllInOne ? $t('toTabbed') : $t('toAllInOne')"
            @click="toggleSettingAllInOne"
          >
            <is-icon :name="settingAllInOne ? 'grid' : 'list'" />
          </button>
          <button type="button" class="ib-iconbtn" :title="$t('close')" @click="settingsDialogOpen = false">
            <is-icon name="close" />
          </button>
        </div>
      </div>
      <div class="ib-set-overlay__body">
        <setting :hide-title="true" :all-in-one="settingAllInOne"></setting>
      </div>
    </div>
    <is-update-dock
      :visible="updateDockVisible"
      :result="updateResult"
      :auto="updateAuto"
      @later="onUpdateDockLater"
      @details="onUpdateDockDetails"
      @update="onUpdateDockUpdate"
      @restart="onUpdateRestart"
    />
    <is-update-dialog
      :visible="updateDialogVisible"
      :result="updateResult"
      :auto="updateAuto"
      @later="onUpdateLater"
      @skip="onUpdateSkip"
      @download="onUpdateDownload"
      @update="onUpdateDockUpdate"
      @restart="onUpdateRestart"
    />
    <!-- 更新日志只读查看器：全局挂一次，通用设置「关于」按钮唤起（桌面/CEP 同一实例） -->
    <is-release-notes-dialog />
  </div>
</template>

<script>
import projectList from '../../components/projectList/projectList.vue'
import setting from '../../components/setting/setting.vue'
import sortBar from '../../components/sortBar/sortBar.vue'
import globalSetting from '../../components/globalSetting/globalSetting.vue'
import IsNoticeHost from '../components/IsNoticeHost.vue'
import IsConfirmDialog from '../components/IsConfirmDialog.vue'
import IsWinBar from '../components/IsWinBar.vue'
import IsLogPanel from '../components/IsLogPanel.vue'
import IsUpdateDialog from '../components/IsUpdateDialog.vue'
import IsUpdateDock from '../components/IsUpdateDock.vue'
import IsReleaseNotesDialog from '../components/IsReleaseNotesDialog.vue'
import appLog from '../log'
import { f as fsOperate } from '../../components/drag/file.js'
import { naturalSort } from '../../util/sort'
import ThemeManager from '../theme'
import { BP_NARROW, BP_WIDE } from '../styles/breakpoints'
import { storage, path } from '../../util/node-env'
import { existingOutputFilesOf } from '../../util/task-output'
import notice from '../notice'
import { APP_NAME, APP_VERSION } from '../../brand'
import updateService from '../../util/updateService'
import hostAdapter, { getSourceAdapter } from '../../util/host-env'
import CompTree from '../../components/compTree/compTree.vue'
import { renderOrder, loadToolbarLayout } from '../../util/toolbarRegistry'
import { LANDING_URL } from '../../brand'
import { installSettingsHost } from '../../util/settingsWindow'
import { createTaskDraftSession, applyTaskDraft } from '../../util/taskSettingsDraft'
import { loadPresets, savePresets, SEQ_DIR_PRESETS_KEY } from '../../util/outputPresets'
import { syncLocaleFromStorage } from '../../i18n'
import { invalidateDefaultOutputFormats } from '../../util/outputFormats'
// 顶栏「?」调起首启引导；落地页外链保留在引导末页（§5.1）
import * as onboarding from '../onboarding/state'

// 中间工具条列宽（px，与 tokens.css --is-rail-w 保持一致）
const RAIL_W = 36
// CEP 工具条改顶栏横排（见 shell.scss body.is-cep），不再夹在列表与侧栏之间
function railW () {
  if (hostAdapter.supportsCompImport) { return 0 }
  return RAIL_W
}
const DEFAULT_SIDE_W = 340
// 允许拖到的最小右栏宽：必须 ≤ EXPAND_SIDE_W，否则折叠态拖出时宽度会被垫高、不跟手
const MIN_SIDE_W = 160
const MAX_SIDE_W = 640
// 左侧列表至少要留出的宽度：原来 380 太保守，
// 820px 窗口下会把右侧上限压到 404，向左只有 84px 行程，手感等同拖不动
const MIN_MAIN_W = 300
// CEP 窄面板：主列表可更窄，否则右栏被挤死无法拖宽
function minMainW () {
  if (typeof window === 'undefined') return MIN_MAIN_W
  // 断点统一见 styles/_bp.scss / breakpoints.js；严格 CEP 注入
  if (hostAdapter.supportsCompImport && window.innerWidth <= BP_WIDE) return 120
  return MIN_MAIN_W
}
// 拖拽折叠阈值：两个值不同形成迟滞区间，避免卡在临界点时反复开合抖动。
// 展开阈值旧值 230 过大：折叠态 grip 贴在右缘，要先把光标拽出 230px 才有反应，
// 手感等同「拖不出来」。压到与 MIN 同档，拖出约 160px 即展开且宽度跟手。
const COLLAPSE_SIDE_W = 120
const EXPAND_SIDE_W = 160
const SIDE_W_KEY = 'uiSideW'
// CEP 输出设置覆盖层：全部设置排在一页（早期面板）的偏好
const SETTING_LAYOUT_KEY = 'uiSettingAllInOne'

export default {
  name: 'UiNextHome',
  components: {
    'project-list': projectList,
    'comp-tree': CompTree,
    'setting': setting,
    'sort-bar': sortBar,
    'globalsetting': globalSetting,
    'is-notice-host': IsNoticeHost,
    'is-confirm-dialog': IsConfirmDialog,
    'is-win-bar': IsWinBar,
    'is-log-panel': IsLogPanel,
    'is-update-dialog': IsUpdateDialog,
    'is-update-dock': IsUpdateDock,
    'is-release-notes-dialog': IsReleaseNotesDialog
  },
  data () {
    return {
      appName: APP_NAME,
      // 版本号从 package.json 读（brand.js 单一来源），与窗口标题同源
      appVersion: APP_VERSION,
      // dragenter/dragleave 会在子元素间反复触发，用计数器判定真正的进出
      dragDepth: 0,
      dragging: false,
      settingsOpen: !hostAdapter.supportsCompImport,
      theme: 'dark',
      pressed: '',
      langOpen: false,
      resizing: false,
      sideW: DEFAULT_SIDE_W,
      // 运行日志面板
      logOpen: false,
      compTreeOpen: false,
      settingsDialogOpen: false,
      // CEP 全局设置面板（默认设置）独立窗已拉起：防重复触发回退弹窗
      settingsWindowMode: '',
      // 顶栏「刷新」进行中：按钮转圈 + 防重复点击
      refreshingComps: false,
      // 工具栏显隐 / 顺序（storage `toolbar.layout`）；全局设置保存后由事件刷新
      toolbarLayout: loadToolbarLayout(),
      // CEP 输出设置覆盖层：全部设置一页（早期面板）偏好
      settingAllInOne: false,
      outputActionHover: false,
      altPressed: false,
      // 仅工程/扫描异常时非空
      projectStatusMsg: ''
    }
  },
  computed: {
    items () {
      return this.$store.getters.getterItems
    },
    /**
     * 空态：无任务且未打开合成树。
     * 顶栏工具按钮与空态区块**共用这一个判定**——两处曾各写一份，
     * 搬进顶栏插槽后工具按钮漏了守卫，导致有任务时右上角也多出一组。
     */
    isEmpty () {
      return !this.items.length && !this.compTreeOpen
    },
    /**
     * IsWinBar（自绘顶栏）渲染条件。
     * 桌面：frameless 主窗永远需要它（品牌 + 窗口按钮）。
     * CEP：有任务态 .ib-rail 已被 shell.scss 改成横排顶栏（品牌 + 全部按钮），
     * 再叠 IsWinBar 就是两条品牌顶栏；空态没有 rail，这四个空态工具按钮
     * 在它的 tools 插槽里，必须保留。与 isEmpty 共用同一判定，
     * 保证 CEP 任一状态恒只有一条顶栏。
     */
    showWinBar () {
      return !this.supportsCompImport || this.isEmpty
    },
    supportsFileImport () {
      return hostAdapter.supportsFileImport !== false
    },
    supportsCompImport () {
      return !!hostAdapter.supportsCompImport
    },
    /** 顶栏 / 中栏实际渲染的按钮 id 序列：宿主分流 + 用户显隐 + 用户顺序，唯一来源 toolbarRegistry */
    railOrder () {
      const host = this.supportsCompImport ? 'cep' : 'desktop'
      const ids = renderOrder(this.toolbarLayout, host)
      const enabled = (this.toolbarLayout && this.toolbarLayout.enabled) || {}
      return ids.filter((id) => enabled[id] !== false)
    },
    toolEnabled () {
      const enabled = (this.toolbarLayout && this.toolbarLayout.enabled) || {}
      return (id) => enabled[id] !== false
    },
    updateState () {
      return updateService.getUpdateState()
    },
    updateBadge () {
      return !!(this.updateState && this.updateState.badge)
    },
    updateDialogVisible () {
      return !!(this.updateState && this.updateState.dialogVisible)
    },
    updateDockVisible () {
      return !!(this.updateState && this.updateState.dockVisible)
    },
    updateResult () {
      return (this.updateState && this.updateState.lastResult) || null
    },
    updateAuto () {
      return (this.updateState && this.updateState.auto) || null
    },
    isLocked () {
      return this.$store.getters.getterLocked
    },
    selectedCount () {
      return this.$store.getters.getterSelected.length
    },
    selectedCompletedItems () {
      return (this.$store.getters.getterSelected || []).filter(function (item) {
        return item && item.process && item.process.schedule === 1
      })
    },
    outputActionTitle () {
      if (!this.selectedCompletedItems.length) { return this.$t('selectCompletedOutput') }
      return this.isOutputFolderMode
        ? this.$t('openOutputFolder')
        : this.$t('copyOutputFiles') + ' · ' + this.$t('outputActionHint')
    },
    isOutputFolderMode () {
      return this.outputActionHover && this.altPressed && this.selectedCompletedItems.length > 0
    },
    // 面板关着时的未读告警数（读 state 上的响应式字段）
    logUnread () {
      return appLog.state.unread
    },
    themeTitle () {
      return this.theme === 'dark' ? this.$t('themeToLight') : this.$t('themeToDark')
    },
    locale () {
      return this.$i18n.locale
    },
    languages () {
      return [
        { label: '简体中文', value: 'zh-cn' },
        { label: '繁體中文', value: 'zh-tw' },
        { label: 'English', value: 'en-us' }
      ]
    },
    currentLangLabel () {
      const hit = this.languages.filter((l) => l.value === this.locale)
      return hit.length ? hit[0].label : this.locale
    },
    sideStyle () {
      // .ib-side 已设为不参与伸缩，这里用显式 width 表达宽度（折叠时为 0）
      return { width: this.settingsOpen ? this.sideW + 'px' : '0px' }
    },
    // 面板窄档标记：Electron 13 无容器查询单位，由 JS 按面板真实宽度维护，
    // setting.scss 据此对阈值行/复选框降字号，实现"文本自适应缩放"
    sideNarrow () {
      return this.settingsOpen && this.sideW < 340
    }
  },
  watch: {
    // 选中 ↔ 面板联动：无选中自动折叠（把宽度让给列表），选中即自动展开。
    // 只响应「变化沿」，不持续强制——用户手动点开的折叠态面板，
    // 在没有新的选中动作前保持打开，尊重手动意图。
    selectedCount (nv, ov) {
      // 拖拽调宽过程中不响应选中联动，避免 watcher 把正在拖的面板夹断
      if (this.resizing) return
      // CEP：选中不自动展开侧栏，由用户拖出；桌面保留选中即展开
      if (this.supportsCompImport) return
      if (nv > 0 && ov === 0) { this.settingsOpen = true }
      else if (nv === 0 && ov > 0) { this.settingsOpen = false }
    },
    // 类挂到 body 上：immediate 保证恢复的持久化宽度本来就窄时也立即生效
    sideNarrow: {
      immediate: true,
      handler (v) {
        if (typeof document !== 'undefined' && document.body) {
          document.body.classList.toggle('side-narrow', v)
        }
      }
    }
  },
  created () {
    this.theme = ThemeManager.get()
    this._settingsHost = null
    this._taskDraftSession = null
    this._unsubTheme = ThemeManager.onChange((d) => { this.theme = d.theme })
    this.sideW = this.readSideW()
    this.settingAllInOne = this.readSettingAllInOne()
    // 初始挂载同样遵循「无选中即折叠」；store 恢复逻辑保证有任务时至少选中一条，
    // 因此正常情况下带任务启动面板是开的
    // 初始挂载：CEP 不因选中自动展开（用户拖出）；桌面仍「有选中即展开」
    this.settingsOpen = !this.supportsCompImport && this.selectedCount > 0
  },
  mounted () {
    window.addEventListener('paste', this.onPaste)
    window.addEventListener('keydown', this.onKeydown)
    window.addEventListener('keyup', this.onKeyup)
    // 拖到窗口外缘时浏览器不会补发 dragleave，兜底重置遮罩
    window.addEventListener('blur', this.onWindowBlur)
    // projectList 等子组件要求打开「任务输出设置」：原生 CEP 独立窗，桌面右栏
    if (this.$root && this.$root.eventBus) {
      this.$root.eventBus.$on('open-task-setting', this.onOpenTaskSetting)
      this.$root.eventBus.$on('task-setting-started', this.onTaskSettingStarted)
      // 全局设置里改了工具栏显隐 / 顺序：重读 storage，立即反映到顶栏
      this.$root.eventBus.$on('toolbar-layout-changed', this.onToolbarLayoutChanged)
    }
    // CEP 全局/任务设置共用原生 Modeless 窗；非原生预览回退原来的面板内界面。
    this._settingsHost = installSettingsHost({
      onClosed: (data, req) => {
        this.settingsWindowMode = ''
        if (req.mode === 'global') this.onGlobalSettingsWindowClosed(data)
        else {
          // Native X: commit the validated draft without starting conversion.
          if (Array.isArray(data.operations)) {
            const ok = applyTaskDraft(this.$store, this._taskDraftSession, data, loadPresets, savePresets)
            if (ok && typeof data.allInOne === 'boolean') {
              storage.setItem(SETTING_LAYOUT_KEY, data.allInOne ? '1' : '0')
            } else if (!ok) notice.warning(this.$t('settingsDraftStale'))
          }
          this.settingAllInOne = this.readSettingAllInOne()
        }
        this._taskDraftSession = null
      },
      onApply: (data) => {
        const ok = applyTaskDraft(this.$store, this._taskDraftSession, data, loadPresets, savePresets)
        if (ok && typeof data.allInOne === 'boolean') {
          this.settingAllInOne = data.allInOne
          storage.setItem(SETTING_LAYOUT_KEY, data.allInOne ? '1' : '0')
        }
        return ok
      },
      onStart: () => { if (this.$refs.taskStarter) this.$refs.taskStarter.startSelected() },
      onTimeout: () => {
        this.settingsWindowMode = ''
        this._taskDraftSession = null
        notice.warning(this.$t('settingsWindowTimeout'))
      }
    })
    // CEP：任务条默认就是合成列表（不依赖先勾选）。
    // 合成列表只在挂载时读一次，之后由顶栏「刷新」按钮手动同步（原每 60 s 轮询 +
    // 面板恢复可见即刷新已移除：每次刷新都要遍历整棵工程树并整表重建任务，是
    // 间歇卡顿的来源之一；AE 内新建/改名合成后需手动点刷新，见 refreshCompsTip）。
    if (this.supportsCompImport) {
      this.loadAllCompsAsTasks()
    }
    // 启动延迟自动检查：失败静默，由 updateService 写日志
    if (process.env.VUE_APP_LANDING_DEMO !== '1') {
      updateService.bootstrapUpdateFromStorage()
      updateService.bindAutoIpcListener()
      updateService.refreshAutoUpdateState().catch(() => {})
      this._updateTimer = setTimeout(() => {
        updateService.runUpdateCheck({ force: false }).catch(() => {})
      }, 8000)
    }
    // 本地调试日志：按通用设置的持久位在启动时自动开启（失败静默，写日志）
    // 防御：HMR 时序下 mounted 可能先于 methods 合并，缺方法时跳过而非抛错
    if (typeof this.autoStartDebugLog === 'function') { this.autoStartDebugLog() }
  },
  beforeDestroy () {
    window.removeEventListener('paste', this.onPaste)
    window.removeEventListener('keydown', this.onKeydown)
    window.removeEventListener('keyup', this.onKeyup)
    window.removeEventListener('blur', this.onWindowBlur)
    if (this.$root && this.$root.eventBus) {
      this.$root.eventBus.$off('open-task-setting', this.onOpenTaskSetting)
      this.$root.eventBus.$off('task-setting-started', this.onTaskSettingStarted)
      this.$root.eventBus.$off('toolbar-layout-changed', this.onToolbarLayoutChanged)
    }
    if (this._settingsHost) {
      try { this._settingsHost.dispose() } catch (eHost) { /* ignore */ }
      this._settingsHost = null
    }
    if (this._updateTimer) { clearTimeout(this._updateTimer); this._updateTimer = null }
    if (this._unsubTheme) this._unsubTheme()
    // 页面卸载时停掉本地调试日志服务（桌面另有主进程 before-quit 兜底）
    try { if (appLog && appLog.debugLog) { appLog.debugLog.dispose() } } catch (e) { /* ignore */ }
    if (this._onMove) document.removeEventListener('mousemove', this._onMove)
    if (this._onUp) document.removeEventListener('mouseup', this._onUp)
    if (document.body) document.body.classList.remove('side-narrow')
  },
  methods: {
    // 从通用设置持久位读取并在启动时自动开启本地调试日志接口（失败静默写日志）
    autoStartDebugLog () {
      try {
        const raw = storage.getItem('globalSetting')
        const setting = raw ? JSON.parse(raw) : null
        const enabled = !!(setting && setting.options && setting.options.debugLog && setting.options.debugLog.enabled)
        const dbg = setting && setting.options && setting.options.debugLog
        if (!enabled) return
        const c = appLog && appLog.debugLog
        if (!c || c.getSnapshot().enabled) return
        // 端口由 log.js 的 open 适配统一从持久设置同步，无需此处重复注入
        Promise.resolve(c.enable()).then((state) => {
          appLog.info('debug log auto-start', state && state.status, 'bridge')
        }).catch(() => {})
      } catch (e) { /* 自动开启失败不影响主界面 */ }
    },
    /** 顶栏「刷新」：手动重新同步 AE 当前工程的合成列表（替代原定时 / 可见性自动刷新） */
    async onRefreshComps () {
      if (!this.supportsCompImport) return
      if (this.isLocked) {
        notice.warning(this.$t('refreshCompsLocked'))
        return
      }
      this.refreshingComps = true
      try {
        // loadAllCompsAsTasks 内部已 emit 带 list 的 comp-tree-refresh（合成树直接用该 list，
        // 不再读盘）。这里原先又 emit 一次无参事件，导致整棵工程树被多读一遍；去掉后
        // 一次刷新只读一次，计时也能覆盖完整链路。
        const result = await this.loadAllCompsAsTasks()
        if (!result) return
        notice.success(this.$t('refreshCompsDone'), this.$t('refreshCompsTiming', { ms: result.ms, n: result.count }))
      } finally {
        this.refreshingComps = false
      }
    },
    onUpdateLater () {
      updateService.markLater(this.updateResult && this.updateResult.latest)
    },
    onUpdateSkip () {
      updateService.markSkipVersion(this.updateResult && this.updateResult.latest)
    },
    async onUpdateDownload () {
      // 不支持应用内更新时才走浏览器；支持时主按钮是「立即更新」
      // 仅当外链真的打开了才收起卡片：CEP 下 openExternal 失败时若照样 markLater，
      // 用户看到的是「浏览器没开、卡片还消失了」，只能重启 AE 面板才再见到提示
      var r = await updateService.openDownload(this.updateResult)
      if (r && r.opened) {
        updateService.markLater(this.updateResult && this.updateResult.latest)
      }
    },
    onUpdateDockLater () {
      updateService.markLater(this.updateResult && this.updateResult.latest)
    },
    onUpdateDockDetails () {
      updateService.openUpdateDialog()
    },
    onUpdateDockUpdate () {
      updateService.startUpdateFromDock(this.updateResult)
    },
    onUpdateRestart () {
      updateService.restartToUpdate()
    },
    // ---------- CEP 设置覆盖层：分类 Tab / 全部设置一页 ----------
    readSettingAllInOne () {
      try { return storage.getItem(SETTING_LAYOUT_KEY) === '1' } catch (e) { return false }
    },
    toggleSettingAllInOne () {
      this.settingAllInOne = !this.settingAllInOne
      try { storage.setItem(SETTING_LAYOUT_KEY, this.settingAllInOne ? '1' : '0') } catch (e) { /* ignore */ }
    },
    // ---------- 右侧面板宽度：拖拽 + 持久化 ----------
    readSideW () {
      try {
        const v = Number(storage.getItem(SIDE_W_KEY))
        if (isFinite(v) && v >= MIN_SIDE_W && v <= MAX_SIDE_W) { return v }
      } catch (e) { /* 桥未就绪时用默认 */ }
      return DEFAULT_SIDE_W
    },
    writeSideW (v) {
      try { storage.setItem(SIDE_W_KEY, String(v)) } catch (e) { /* ignore */ }
    },
    startResize (e) {
      if (e.button !== 0) return
      // CEP 极窄面板也允许拖出侧栏（只在真正放不下时禁用；断点统一见 styles/_bp.scss，仅 CEP）
      if (this.supportsCompImport && window.innerWidth < BP_NARROW) return
      e.preventDefault()
      this.resizing = true
      this.langOpen = false
      document.body.classList.add('is-column-resizing')
      // 期望侧栏宽 = 光标右侧剩余空间（扣掉中栏）。rail 宽 36px，按在中段会让
      // rawWant 瞬间偏小、面板跳一下——用 bias 把抓取点归零，宽度才严格跟手。
      const rawWant = (clientX) => window.innerWidth - clientX - railW()
      this._resizeBias = rawWant(e.clientX) - (this.settingsOpen ? this.sideW : 0)
      this._onMove = (ev) => {
        const want = rawWant(ev.clientX) - this._resizeBias

        // 允许区间：main 至少留 minMainW，且绝不能把 sideW 顶到 maxByMain 之上
        // （旧写法 Math.max(MIN, min(MAX, maxByMain, want)) 在 maxByMain < MIN 时会
        // 强行垫到 MIN，反过来挤掉 main 的最小宽度）
        const maxByMain = Math.max(0, window.innerWidth - railW() - minMainW())
        const upper = Math.min(MAX_SIDE_W, Math.max(maxByMain, 1))
        const lower = Math.min(MIN_SIDE_W, upper)
        const clampW = (w) => Math.round(Math.max(lower, Math.min(upper, w)))

        if (!this.settingsOpen) {
          // 折叠态：拖过阈值即展开，并把 sideW 写成当前 want（跟手）。
          // 旧逻辑在这里 return 不写 sideW，展开瞬间跳回旧宽度，下一帧再跳到钳位值。
          if (want >= EXPAND_SIDE_W) {
            this.settingsOpen = true
            this.sideW = clampW(want)
            // 以展开后的实际宽度重定 bias，继续拖不跳
            this._resizeBias = rawWant(ev.clientX) - this.sideW
          }
          return
        }
        // 展开态：拖窄到临界以下自动折叠，且不覆盖 sideW，便于展开时还原
        if (want < COLLAPSE_SIDE_W) {
          this.settingsOpen = false
          // 以当前点为新的 0：再往左拖 EXPAND 才重新展开（迟滞）
          this._resizeBias = rawWant(ev.clientX)
          return
        }
        this.sideW = clampW(want)
      }
      this._onUp = () => {
        this.resizing = false
        document.body.classList.remove('is-column-resizing')
        if (this.settingsOpen) this.writeSideW(this.sideW)
        document.removeEventListener('mousemove', this._onMove)
        document.removeEventListener('mouseup', this._onUp)
        this._onMove = null
        this._onUp = null
        this._resizeBias = 0
      }
      document.addEventListener('mousemove', this._onMove)
      document.addEventListener('mouseup', this._onUp)
    },
    // ---------- 语言 ----------
    pickLanguage (value) {
      this.langOpen = false
      if (this.$i18n.locale === value) return
      this.$i18n.locale = value
      // 写回 globalSetting，重启后默认设置与启动语言保持一致
      try {
        const raw = storage.getItem('globalSetting')
        const parsed = raw ? JSON.parse(raw) : {}
        parsed.language = value
        storage.setItem('globalSetting', JSON.stringify(parsed))
      } catch (e) { /* 存储不可用时本次会话仍然生效 */ }
    },
    toggleTheme () {
      ThemeManager.toggle()
    },
    onToolbarLayoutChanged () {
      this.toolbarLayout = loadToolbarLayout()
    },
    toggleSettings () {
      // CEP 原生独立窗；mock 预览仍使用旧覆盖层。
      if (this.supportsCompImport) {
        if (this.tryOpenSettingsWindow('task')) return
        this.settingsDialogOpen = !this.settingsDialogOpen
        return
      }
      this.settingsOpen = !this.settingsOpen
    },
    /**
     * projectList 等发出「打开任务输出设置」：
     * 原生 CEP 独立窗；mock 预览旧覆盖层，桌面展开右栏。
     */
    onOpenTaskSetting () {
      if (this.supportsCompImport) {
        if (!this.tryOpenSettingsWindow('task')) this.settingsDialogOpen = true
      } else {
        this.settingsOpen = true
      }
    },
    /** 任务设置里点「开始」后只关闭 CEP 覆盖层；桌面保留右侧批量设置面板 */
    onTaskSettingStarted () {
      this.settingsDialogOpen = false
    },
    openGlobalSetting () {
      // CEP：全局设置面板优先独立窗（Modeless）；未注册 / 非原生宿主回退原面板内弹窗
      if (this.supportsCompImport && this.tryOpenSettingsWindow('global')) return
      this.$root.eventBus.$emit('openGlobalSetting')
    },
    /** 一个 Modeless 原生设置窗，两种内容模式；有草稿时只聚焦现窗。 */
    tryOpenSettingsWindow (mode) {
      if (!this.supportsCompImport) return false
      const host = this._settingsHost
      if (!host || !host.supported) return false
      const pending = host.current && host.current()
      if (pending) {
        if (pending.mode !== mode || (mode === 'task' && this._taskDraftSession &&
            this.$store.getters.getterSelected.some((it, i) => it !== this._taskDraftSession.selected[i]))) {
          notice.info(this.$t('settingsWindowAlreadyOpen'))
        }
        host.open()
        return true
      }
      let context = { mode: mode }
      if (mode === 'task') {
        if (this.isLocked || !this.selectedCount) {
          notice.info(this.$t('selectAtLeastOne'))
          return true
        }
        this._taskDraftSession = createTaskDraftSession(this.$store, {
          outputPresets: loadPresets(), [SEQ_DIR_PRESETS_KEY]: loadPresets(SEQ_DIR_PRESETS_KEY)
        })
        context.tasks = this._taskDraftSession.tasks
        context.allInOne = this.settingAllInOne
      }
      this.settingsWindowMode = mode
      if (!host.open(context)) {
        this.settingsWindowMode = ''
        this._taskDraftSession = null
        notice.warning(this.$t('settingsWindowTimeout'))
        return true
      }
      this.settingsDialogOpen = false
      return true
    },
    /**
     * 全局设置窗关闭：主题 / 语言 / 工具栏 / 默认格式以 storage 为准回读主面板；
     * 保存时若改了默认帧率 / 循环，由主面板在最新任务状态上应用。
     */
    onGlobalSettingsWindowClosed (data) {
      var payload = (data && typeof data === 'object') ? data : {}
      try { ThemeManager.init() } catch (eTheme) { /* ignore */ }
      this.theme = ThemeManager.get()
      try {
        var loc = syncLocaleFromStorage()
        if (loc && this.$i18n && this.$i18n.locale !== loc) { this.$i18n.locale = loc }
      } catch (eLoc) { /* ignore */ }
      this.toolbarLayout = loadToolbarLayout()
      this.settingAllInOne = this.readSettingAllInOne()
      if (payload.saved) {
        try { invalidateDefaultOutputFormats() } catch (eFmt) { /* ignore */ }
        try {
          if (this.$root && this.$root.eventBus) { this.$root.eventBus.$emit('default-formats-changed') }
        } catch (eBus) { /* ignore */ }
        var defaults = payload.itemDefaults
        if (defaults && typeof defaults === 'object' &&
            (typeof defaults.frameRate === 'number' || typeof defaults.loop !== 'undefined')) {
          try {
            this.$store.dispatch('editMultiOptions', {
              frameRate: defaults.frameRate,
              loop: defaults.loop
            })
          } catch (eApply) { /* ignore */ }
        }
      }
    },
    openLanding () {
      hostAdapter.openExternal(LANDING_URL)
    },
    /** 顶栏「?」：随时重新调起首启引导（完成过也照样能看） */
    openOnboarding () {
      onboarding.open()
    },
    onPickComps () {
      this.compTreeOpen = true
      var self = this
      this.$nextTick(function () {
        if (self.$root && self.$root.eventBus) {
          self.$root.eventBus.$emit('comp-tree-refresh')
        }
      })
    },
    /**
     * 任务条 = 合成列表：切到桌面任务 UI 时，用工程合成铺满 store，
     * 未勾选的也进列表（只改 isSelected），避免「没选合成 → 任务空」。
     */
    /**
     * 启动/刷新：读工程状态 → 扫描全部合成铺任务。
     * 状态正常不提示；noProject/unsaved/扫描失败才写 projectStatusMsg。
     */
    loadAllCompsAsTasks () {
      var src = getSourceAdapter()
      if (!src || typeof src.list !== 'function') return Promise.resolve(null)
      if (this.$store.state.locked || this._compRefreshInFlight) return Promise.resolve(null)
      var store = this.$store
      var self = this
      // 刷新耗时统计：覆盖「读工程状态 → 读整棵合成树 → 重建任务表 → 通知合成树」全链路。
      // 只有真正执行的刷新才带结果对象（{ok,count,ms}）；locked / 刷新中被跳过时返回 null，
      // 调用方据此决定是否弹 toast，避免把「没刷新」也报成一次耗时。
      var now = (typeof performance !== 'undefined' && performance && typeof performance.now === 'function')
        ? function () { return performance.now() }
        : function () { return Date.now() }
      var t0 = now()
      var statusFn = src.getProjectStatus
      var statusP = (typeof statusFn === 'function')
        ? Promise.resolve(statusFn()).catch(function () { return { ok: false, code: 'error' } })
        : Promise.resolve({ ok: true, code: 'ok' })

      var refreshPromise = statusP.then(function (st) {
        if (st && st.code && st.code !== 'ok') {
          if (st.code === 'noProject') self.projectStatusMsg = self.$t('projectNoOpen')
          else if (st.code === 'unsaved') self.projectStatusMsg = self.$t('projectUnsaved')
          else self.projectStatusMsg = self.$t('compScanFailed')
          return null
        }
        self.projectStatusMsg = ''
        return src.list()
      }).then(function (comps) {
        if (store.state.locked) return null
        // CEP 实时同步：AE 当前合成列表整表替换 Comp 任务（含删除/重命名）；空列表也清空
        var gen = (comps && comps.length) ? src.toItems(comps) : []
        var count = (comps && comps.length) || 0
        var selected = []
        var activeProjectPath = comps && comps.length ? String(comps[0].projectPath || '') : null
        var beforeItems = store.getters.getterItems || []
        for (var k = 0; k < beforeItems.length; k++) {
          var it = beforeItems[k]
          if (activeProjectPath !== null && it && it.basic && it.basic.type === 'Comp' && it.isSelected &&
              String(it.basic.projectPath || '') === activeProjectPath) {
            selected.push(Number(it.basic.compIndex) + ':' + String(it.basic.compName || ''))
          }
        }
        store.dispatch('syncCompTasks', { items: gen, selectedKeys: selected })
        self.wakeCompThumbs()
        if (self.compTreeOpen && self.$root && self.$root.eventBus) {
          self.$root.eventBus.$emit('comp-tree-refresh', comps || [])
        }
        return { ok: true, count: count }
      }).catch(function () {
        self.projectStatusMsg = self.$t('compScanFailed')
        return null
      }).then(function (result) {
        if (self._compRefreshInFlight === refreshPromise) self._compRefreshInFlight = null
        if (result && result.ok) result.ms = Math.max(0, Math.round(now() - t0))
        return result || null
      })
      this._compRefreshInFlight = refreshPromise
      return refreshPromise
    },
    onCompTreeAdd (items) {
      if (!items || !items.length) return
      for (var i = 0; i < items.length; i++) {
        this.$store.dispatch('add', {
          basic: items[i].basic,
          options: items[i].options
        })
      }
      this.compTreeOpen = false
    },
    /** 选中合成 → 同步为桌面「任务选中」，供右栏设置/底栏计数 */
    toggleCompTree () {
      // 纯视图切换：不再重读 AE 工程树（重读只发生在挂载时那一次和顶栏手动刷新按钮）
      if (this.compTreeOpen) {
        this.compTreeOpen = false
      } else {
        this.onPickComps()
      }
    },
    /** 视图切换：单按钮 toggle（任务列表 ↔ 合成树），纯 UI 显隐，不触发数据重载 */
    toggleView () {
      this.compTreeOpen = !this.compTreeOpen
      // 两个视图常驻后缓存不会清，但隐藏的列表封面轮播仍在跑定时器；
      // 这里停掉后台空转，切回时再启动。comp-tree 的惰性估算同理随实例保留。
      this.$nextTick(() => {
        var pl = this.$refs.projectList
        if (!pl) return
        if (this.compTreeOpen && typeof pl.stopThumbPlay === 'function') pl.stopThumbPlay()
        if (!this.compTreeOpen && typeof pl.startThumbPlay === 'function') pl.startThumbPlay()
      })
    },
    /** PAG 式：独立 OS 窗口（不撑开侧栏） */
    onCompConfigure (node) {
      // 只同步选中，不打开右栏
      var src = getSourceAdapter()
      if (src) {
        var gen = src.toItems([node])
        // 轻量同步：交给 onCompSelect 前先记住不要开侧栏
        this._noSidePanel = true
        this.onCompSelect([node])
        this._noSidePanel = false
      }
      // 双击行 = 「只编辑这一条」：把编辑目标收成该合成，
      // 避免设置面板里混进别处已选中的任务（如桌面的 APNG 任务）
      var items = this.$store.getters.getterItems || []
      var target = -1
      for (var i = 0; i < items.length; i++) {
        var b = (items[i] && items[i].basic) || {}
        if (b.type === 'Comp' &&
            Number(b.compIndex) === Number(node && node.index) &&
            String(b.compName || '') === String((node && node.name) || '')) {
          target = i
          break
        }
      }
      if (target >= 0) { this.$store.dispatch('setMultiSelected', [target]) }
      this.openSettingsWindow()
    },
    openSettingsWindow () {
      // 原生 CEP 优先独立设置窗；浏览器预览保持原有覆盖层。
      if (!this.tryOpenSettingsWindow('task')) this.settingsDialogOpen = true
    },
    onCompSelect (nodes) {
      // CEP：选中不自动展开侧栏（用户拖出）；桌面保留
      if (nodes && nodes.length && !this._noSidePanel && !this.supportsCompImport) {
        this.settingsOpen = true
      }
      var src = getSourceAdapter()
      if (!src) return
      var store = this.$store
      var selected = nodes || []
      var gen = selected.length ? src.toItems(selected) : []
      // 任务列表始终显示全部任务；树勾选只同步 isSelected，不删行
      var old = store.getters.getterItems || []
      var existing = {}
      for (var i = 0; i < old.length; i++) {
        var b = old[i] && old[i].basic
        if (b && b.type === 'Comp') {
          existing[b.compIndex + ':' + (b.compName || '')] = true
        }
      }
      // 用 index:name 复合键，避免 index 全为 0 时误选全部
      var compKeys = []
      for (var j = 0; j < gen.length; j++) {
        var basic = gen[j].basic
        var key = Number(basic.compIndex) + ':' + String(basic.compName || '')
        compKeys.push(key)
        if (!existing[key]) {
          store.dispatch('add', {
            basic: gen[j].basic,
            options: gen[j].options
          })
        }
      }
      store.dispatch('syncCompSelected', compKeys)
      // 未勾选的合成也已在列表；无原生预览，不渲封面
      this.wakeCompThumbs()
    },
    /** 合成无原生预览 API（须渲帧）；CEP 列表不显示封面 */
    wakeCompThumbs () {},
    onDeleteSelected () {
      if (this.isLocked || !this.selectedCount) return
      this.$store.dispatch('removeSelectedForce')
    },
    /** 与合成树状态列共用 util/task-output 的候选 + 存在性过滤，再按任务去重 */
    selectedCompletedOutputFiles () {
      const files = []
      this.selectedCompletedItems.forEach(function (item) {
        existingOutputFilesOf(item).forEach(function (file) {
          if (files.indexOf(file) < 0) files.push(file)
        })
      })
      return files
    },
    async onOutputActionClick () {
      // 按钮原先是 disabled，点上去完全没反馈；改为可点并说明为什么暂不可用
      if (!this.selectedCompletedItems.length) {
        notice.info(this.$t('selectCompletedOutput'))
        return
      }
      const openFolder = this.isOutputFolderMode
      let copyingNotice = null
      try {
        const files = this.selectedCompletedOutputFiles()
        if (!files.length) {
          notice.warning(this.$t('copyOutputFailed'), this.$t('noCompletedOutputFiles'))
          return
        }
        if (openFolder) {
          const opened = await hostAdapter.openPath(path.dirname(files[0]))
          if (!opened) { notice.error(this.$t('openOutputFolder'), this.$t('noticeOpenFailed')) }
          return
        }
        // CEP 分支不弹进度条：系统剪贴板调用很快，避免多余气泡
        if (!this.supportsCompImport) copyingNotice = notice.progress(this.$t('copyOutputWorking'))
        const copied = await hostAdapter.copyFilesToClipboard(files)
        const title = this.$t('copyOutputSuccess', { count: files.length })
        if (copied) {
          if (copyingNotice) copyingNotice.done('success', title)
          else notice.success(title)
        } else {
          if (copyingNotice) copyingNotice.done('error', this.$t('copyOutputFailed'))
          else notice.error(this.$t('copyOutputFailed'))
        }
      } catch (e) {
        // 旧实现没有兜底：任一同步/异步异常都会让 async 静默 reject，
        // 表现为「点了没反应、没有 toast 也没复制」；这里统一收敛成错误提示
        if (copyingNotice) copyingNotice.done('error', this.$t('copyOutputFailed'))
        else notice.error(this.$t('copyOutputFailed'), (e && e.message) || '')
      }
    },

    // ---------- 拖拽反馈 ----------
    onDragEnter (e) {
      if (!this.hasFiles(e)) return
      this.dragDepth++
      this.dragging = true
    },
    onDragLeave () {
      this.dragDepth = Math.max(0, this.dragDepth - 1)
      if (!this.dragDepth) this.dragging = false
    },
    resetDrag () {
      this.dragDepth = 0
      this.dragging = false
    },
    onWindowBlur () {
      this.resetDrag()
      this.altPressed = false
    },
    hasFiles (e) {
      var t = e.dataTransfer && e.dataTransfer.types
      if (!t) return false
      for (var i = 0; i < t.length; i++) {
        if (t[i] === 'Files') return true
      }
      return false
    },
    onDrop (ev) {
      this.resetDrag()
      if (!this.supportsFileImport) return
      var files = ev.dataTransfer && ev.dataTransfer.files
      if (files && files.length) { this.importPaths(files) }
    },
    onPaste (ev) {
      if (!this.supportsFileImport) return
      var cd = ev.clipboardData
      if (!cd || !cd.files || !cd.files.length) { return }
      this.importPaths(cd.files)
    },

    // ---------- 快捷键 ----------
    onKeydown (e) {
      this.altPressed = !!e.altKey || e.key === 'Alt'
      // 输入框里保留原生编辑行为
      if (this.isTyping(e.target)) return

      // 空态键帽按下反馈（CTRL / V），对齐原版 key-pressed
      if (e.key === 'Control') {
        this.pressed = 'Control'
      } else if (e.key === 'v' || e.key === 'V') {
        this.pressed = 'v'
      }

      var mod = e.ctrlKey || e.metaKey
      var key = (e.key || '').toLowerCase()

      if (mod && key === 'a') {
        e.preventDefault()
        // 合成树打开时：全选树节点（与列表 allSelect 同一 isSelected 真相源）
        if (this.supportsCompImport && this.compTreeOpen) {
          if (this.$root && this.$root.eventBus) {
            this.$root.eventBus.$emit('comp-tree-select-all')
          }
          return
        }
        if (!this.isLocked) this.$store.dispatch('allSelect')
        return
      }
      // Delete / Backspace：合成树=取消选择；CEP 任务=取消勾选（不删行）；桌面=删除所选
      if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        if (this.supportsCompImport && this.compTreeOpen) {
          if (this.$root && this.$root.eventBus) {
            this.$root.eventBus.$emit('comp-tree-clear')
          }
          return
        }
        if (this.supportsCompImport) {
          if (!this.isLocked) this.$store.dispatch('noneSelect')
          return
        }
        if (this.selectedCount) this.$store.dispatch('removeSelectedForce')
        return
      }
      // 兼容旧习惯：Ctrl+Delete（CEP 不删任务）
      if (mod && (key === 'delete' || key === 'backspace')) {
        e.preventDefault()
        if (this.supportsCompImport) return
        if (this.selectedCount) this.$store.dispatch('removeSelectedForce')
      }
    },
    onKeyup (e) {
      this.altPressed = !!e.altKey
      if (e.key === 'Control' && this.pressed === 'Control') this.pressed = ''
      if ((e.key === 'v' || e.key === 'V') && this.pressed === 'v') this.pressed = ''
    },

    // 点击键帽：闪一下 + 触发粘贴（对齐原版 handleKeyClick）
    onKeyClick (key) {
      this.flashKey(key)
      this.triggerPaste()
    },
    flashKey (key) {
      this.pressed = key
      setTimeout(() => {
        if (this.pressed === key) this.pressed = ''
      }, 150)
    },
    async triggerPaste () {
      try {
        if (!navigator.clipboard || !navigator.clipboard.read) {
          notice.info(this.$t('noticePasteNeedShortcut'))
          return
        }
        const items = await navigator.clipboard.read()
        const files = []
        for (const item of items) {
          const type = item.types.find((t) => t.indexOf('image/') === 0)
          if (!type) continue
          const blob = await item.getType(type)
          const ext = type.split('/')[1] || 'png'
          files.push(new File([blob], 'pasted-image.' + ext, { type }))
        }
        if (!files.length) {
          notice.info(this.$t('noticePasteEmpty'))
          return
        }
        this.importPaths(files)
      } catch (err) {
        notice.warning(this.$t('noticePasteNeedShortcut'))
      }
    },
    isTyping (el) {
      if (!el || !el.tagName) return false
      var tag = el.tagName.toLowerCase()
      return tag === 'input' || tag === 'textarea' || el.isContentEditable
    },

    // ---------- 导入 ----------
    onPick (e) {
      // CEP：空面板点击 = 刷新扫描合成列表（不是粘贴/选文件）
      if (this.supportsCompImport) {
        var self = this
        this.loadAllCompsAsTasks().then(function (result) {
          if (result && result.ok) {
            notice.success(self.$t('refreshCompsDone'), self.$t('refreshCompsTiming', { ms: result.ms, n: result.count }))
          }
        })
        return
      }
      var ipc = window.ispartaAPI && window.ispartaAPI.ipc
      if (!ipc) { return }
      // 默认点击 = 选目录（沿用旧版行为）；Ctrl/⌘ + 点击 = 选文件。
      // 分开传可绕开 Win/Linux 上 openFile 与 openDirectory 同传时静默降级为目录的限制。
      var pickFile = !!(e && (e.ctrlKey || e.metaKey))
      var opts = pickFile
        ? {
            properties: ['openFile', 'multiSelections'],
            filters: [{ name: this.$t('importImageFilter'), extensions: ['png', 'gif'] }]
          }
        : { properties: ['openDirectory'] }
      ipc.invoke('dialog:openFiles', opts).then((result) => {
        if (!result || result.canceled || !result.filePaths.length) { return }
        this.importPaths(result.filePaths)
      }).catch((err) => { console.error(err) })
    },
    importPaths (list) {
      if (this.isLocked) return
      if (!this.supportsFileImport) return
      return fsOperate.readerFiles(list).then((ars) => {
        if (!ars || !ars.length) {
          // list 可能是 FileList（拖拽/粘贴），没有 .join()；用通用类数组遍历并取可读文件名
          var srcNames = Array.prototype.map.call(list || [], function (f) {
            return (f && (f.name || f.path)) || String(f)
          })
          // WebP 只是输出格式、不能当源导入：给专门说明，避免误以为「识别不了图片」。
          // 混入 webp 时也走这条（用户最困惑的就是它），其余不可识别文件维持通用提示。
          var hasWebp = srcNames.some(function (n) { return /\.webp$/i.test(String(n)) })
          if (hasWebp) {
            appLog.warn(this.$t('noticeWebpInputTitle'), srcNames.join(', '))
            notice.warning(this.$t('noticeWebpInputTitle'), this.$t('noticeWebpInputTip'))
          } else {
            appLog.warn(this.$t('noticeNothingFound'), srcNames.join(', '))
            notice.warning(this.$t('noticeNothingFound'), this.$t('noticeNothingFoundTip'))
          }
          return
        }
        appLog.info(
          this.$t('logImported', { n: ars.length }),
          ars.map((a) => (a.basic && a.basic.type) || '?').join(' / ')
        )
        for (var i in ars) {
          ars[i].basic.fileList.sort(naturalSort)
          this.$store.dispatch('add', {
            basic: ars[i].basic,
            options: ars[i].options
          })
        }
      }).catch((e) => {
        console.error(e)
        notice.error(this.$t('noticeImportFailed'), e && e.message)
      })
    }
  }
}
</script>

<style lang="scss" scoped>
@import "../styles/shell.scss";

/* 窄面板单滚动：外层裁剪，内层列表滚动 */
.ib-main__list {
  overflow-x: hidden;
  overflow-y: auto;
  min-height: 0;
}
/* CEP 全屏覆盖设置层 */
.ib-set-overlay {
  position: fixed;
  inset: 0;
  // 必须盖住中栏 sort-bar / project-list 的 sticky 底栏（--is-z-sticky=100），
  // 否则打开全屏设置后「开始任务 + 状态」仍浮在设置层上面。
  // 仍低于 dialog / notice，避免盖掉全局设置弹窗与提示。
  z-index: calc(var(--is-z-dialog) - 10);
  display: flex;
  flex-direction: column;
  background: var(--is-bg, #1b1b1b);
  color: var(--is-fg, #eee);
}
.ib-set-overlay__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--is-line, rgba(128, 128, 128, 0.25));
  font-weight: 600;
  color: var(--is-text, inherit);
}
.ib-set-overlay__acts {
  display: inline-flex;
  align-items: center;
  gap: var(--is-s-1);
}
.ib-set-overlay__body {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  // 滚动交给 .mod-setting 内部的 .mod-form；外层再滚会让底部开始按钮
  // 跟着内容走，无法固定在面板底边。
  overflow: hidden;
  padding: 8px 12px 0;
}

.ib-set-overlay__body > .mod-setting {
  flex: 1;
  min-height: 0;
}
.ib-main__list > * {
  min-height: 0;
}
/* 任务列表必须撑满滚动区：短列表时「打开目录」按钮下方的空白要落在
   .mod-list 上，空白单击取消 / 双击全选 / 拖拽框选才会冒泡到组件。
   projectList.scss 的基础 min-height:100% 会被上面的 min-height:0 盖掉，
   这里按子元素显式恢复（合成树根节点 .mod-ct 不受影响）。 */
.ib-main__list > .mod-list {
  min-height: 100%;
}
</style>
