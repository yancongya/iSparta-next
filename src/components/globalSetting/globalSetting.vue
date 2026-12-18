<template>
  <section class="globalsetting">
    <is-dialog
      :visible.sync="dialogFormVisible"
      :title="$t('defaultSetting')"
      :width="dialogWidth"
      panel-class="gs-panel"
      root-class="gs-dialog"
      :close-on-click-modal="false"
      :to-body="!standalone"
      :show-close="!standalone"
      :hide-header="standalone"
      @open="resetVarible"
      @close="onDialogClose"
    >
      <!-- 标题栏布局切换（与任务设置同一套：分类标签 ↔ 全部一页），两端通用 -->
      <template #header-actions>
        <button
          type="button"
          class="gs-layout-toggle"
          :class="{ 'is-active': gsAllInOne }"
          :title="gsAllInOne ? $t('toTabbed') : $t('toAllInOne')"
          :aria-label="gsAllInOne ? $t('toTabbed') : $t('toAllInOne')"
          @click="toggleGsAllInOne"
        >
          <is-icon :name="gsAllInOne ? 'grid' : 'list'" size="sm" />
        </button>
      </template>
      <is-form v-if="setting" :class="{ 'gs-all-in-one': gsAllInOne }">
        <!-- 顶部固定分类条：全部设置模式下隐藏；CEP 窄面板自动切成纯图标（样式见 globalSetting.scss） -->
        <div v-if="standalone || !gsAllInOne" class="gs-tabs-bar" :class="{ 'setwin-nav': standalone }">
          <is-segmented
            v-if="!gsAllInOne"
            v-model="activeTab"
            class="gs-tabs"
            size="sm"
            :options="tabOptions"
          />
          <settings-window-actions v-if="standalone" :all-in-one="gsAllInOne" @toggle="toggleGsAllInOne" />
        </div>

        <!-- 常规 -->
        <div v-show="gsAllInOne || activeTab === 'general'" class="gs-pane gs-pane--general">
        <h3 v-if="standalone && gsAllInOne" class="setwin-pane-title">{{ $t('globalTabGeneral') }}</h3>
        <is-form-item :label="$t('language')">
          <is-segmented v-model="setting.language" :options="languages" size="sm" />
        </is-form-item>

        <is-form-item :label="$t('appearance')">
          <is-segmented v-model="themeMode" :options="themeOptions" size="sm" @change="applyThemeMode" />
        </is-form-item>

        <is-form-item :label="$t('autoCopyOutput')">
          <is-switch v-model="setting.autoCopyOutput" />
          <em class="hint">{{ $t('autoCopyOutputHint') }}</em>
        </is-form-item>

        <!-- 本地调试日志：开关 + 端口 + 复制 prompt 图标同一行，说明统一一条 -->
        <is-form-item :label="$t('debugToggle')">
          <div class="gs-debug-row">
            <is-switch v-model="debugLogEnabled" />
            <is-input
              v-model="debugLogPort"
              type="number"
              class="w-80"
              :min="1"
              :max="65535"
              number
              :aria-label="$t('debugPort')"
              @change="onDebugPortChange"
            />
            <button
              type="button"
              class="gs-debug-copy"
              :aria-label="$t('debugCopyPrompt')"
              v-tip="$t('debugCopyPromptTip')"
              @click="copyAgentPrompt"
            >
              <is-icon name="copy" size="sm" />
            </button>
          </div>
          <em class="hint">{{ $t('debugRowHint', { port: defaultDebugLogPort }) }}</em>
        </is-form-item>

        <is-form-item :label="$t('configStoragePath')">
          <div class="gs-debug-row">
            <span v-tip="configFilePath" class="gs-config-path">{{ configFilePath }}</span>
            <button
              type="button"
              class="gs-debug-copy"
              :aria-label="$t('openConfigDir')"
              v-tip="$t('openConfigDir')"
              @click="openConfigDir"
            >
              <is-icon name="folder" size="sm" />
            </button>
          </div>
          <em class="hint">{{ $t('configStorageHint') }}</em>
        </is-form-item>

        <!-- 工具栏：启用填充、关闭透明灰；点选切换显隐，拖拽调整顺序。 -->
        <is-form-item class="gs-toolbar-field" :label="$t('toolbarSetting')">
          <div class="gs-toolbar">
            <button
              v-for="(it, idx) in toolbarItems"
              :key="it.id"
              type="button"
              class="gs-toolbar__btn"
              :class="['gs-toolbar__btn--' + it.id, { 'is-off': toolbarEnabled[it.id] === false, 'is-dragging': toolbarDragIdx === idx, 'is-over': toolbarOverIdx === idx && toolbarDragIdx !== idx }]"
              :title="$t(it.labelKey || it.titleKey)"
              :aria-pressed="String(toolbarEnabled[it.id] !== false)"
              draggable="true"
              @dragstart="onToolbarDragStart(idx, $event)"
              @dragover.prevent="toolbarOverIdx = idx"
              @dragleave="toolbarOverIdx = -1"
              @drop.prevent="onToolbarDrop(idx)"
              @dragend="onToolbarDragEnd"
              @click="onToolbarToggle(it.id, toolbarEnabled[it.id] === false)"
            >
              <is-icon :name="it.icon" size="sm" />
            </button>
            <span class="gs-toolbar__sep" aria-hidden="true"></span>
            <button type="button" class="gs-toolbar__btn gs-toolbar__reset" :title="$t('toolbarReset')" @click="resetToolbarLayout">
              <is-icon name="refresh" size="sm" />
            </button>
          </div>
          <em class="hint">{{ $t('toolbarSettingHint') }}</em>
        </is-form-item>
        </div><!-- /常规 -->

        <!-- 输出 -->
        <div v-show="gsAllInOne || activeTab === 'output'" class="gs-pane gs-pane--output">
        <h3 v-if="standalone && gsAllInOne" class="setwin-pane-title">{{ $t('globalTabOutput') }}</h3>
        <!-- 默认输出格式：与右侧输出设置同一组控件，写回 globalSetting.options.outputFormat；
             色深路线下 WEBP 置灰（WebP 无色数概念，保持 quality 编码） -->
        <is-form-item :label="$t('defaultOutputFormat')">
          <is-checkbox-group v-model="defaultFormats" class="gs-formats">
            <is-checkbox
              v-for="f in formatStatic"
              :key="f"
              :label="f"
              :disabled="isColorsMode && f === 'WEBP'"
              v-tip="isColorsMode && f === 'WEBP' ? $t('webpNoColorsTip') : ''"
            />
          </is-checkbox-group>
          <p class="gs-hint">{{ $t('defaultOutputFormatTip') }}</p>
        </is-form-item>
        <is-form-item class="gs-filename-suffix" :label="$t('filenameSuffix')">
          <is-input v-model="setting.options.outputSuffix" class="is-input--fluid" :maxlength="10" />
        </is-form-item>

        <is-form-item class="gs-path-field" :label="$t('outputTo')">
          <div class="gs-path">
            <!-- 与输出设置同一套：预设只填模板，变量路径可编辑，胶囊点击插入 -->
            <is-preset-bar
              :presets="presetItems"
              :active-id="gsPreset"
              :ctx="demoCtx"
              :current-template="setting.options.outputTo.template"
              @apply="onGsPresetApply"
              @save="onGsPresetSave"
              @reset="onGsPresetReset"
              @remove="onGsPresetRemove"
            />
            <path-vars
              v-model="setting.options.outputTo.template"
              :ctx="demoCtx"
              class="gs-path__vars"
              @insert="insertGsVariable"
            >
              <button
                slot="append"
                type="button"
                class="pv__bookmark"
                :class="{ 'is-on': bookmarkOpen }"
                v-tip="$t('presetSaveTip')"
                :aria-label="$t('presetSaveTip')"
                @click.stop="bookmarkOpen = !bookmarkOpen"
              ><is-icon name="bookmark" size="sm" /></button>
            </path-vars>
            <div v-if="bookmarkOpen" class="bookmark-row bookmark-row--gs">
              <is-input
                v-model="bookmarkLabel"
                class="bookmark-row__in"
                size="sm"
                :placeholder="$t('presetNamePh')"
                :maxlength="16"
                @keyup.enter.native="confirmGsBookmark"
                @keyup.esc.native="bookmarkOpen = false"
              />
              <button type="button" class="bookmark-row__ok" :aria-label="$t('confirm')" @click.stop="confirmGsBookmark">
                <is-icon name="check" size="xs" />
              </button>
              <button type="button" :aria-label="$t('cancel')" @click.stop="bookmarkOpen = false">
                <is-icon name="close" size="xs" />
              </button>
            </div>
          </div>
          <p class="gs-hint">{{ $t('outputToCustomHint') }}</p>
        </is-form-item>

        <!-- 序列帧目录（仅 CEP）：与输出路径同结构，独立预设；只决定中间帧渲到哪 -->
        <is-form-item v-if="isCep" class="gs-path-field" :label="$t('seqDirTitle')">
          <div class="gs-path">
            <is-preset-bar
              :presets="seqPresetItems"
              :active-id="seqPresetActiveId"
              :ctx="demoCtx"
              :current-template="gsSeqDirTemplate"
              @apply="onSeqPresetApply"
              @save="onSeqPresetSave"
              @reset="onSeqPresetReset"
              @remove="onSeqPresetRemove"
            />
            <path-vars
              v-model="gsSeqDirTemplate"
              :ctx="demoCtx"
              :placeholder="$t('seqDirTemplatePh')"
              var-scope="seq"
              class="gs-path__vars"
              @insert="insertGsSeqVariable"
            >
              <button
                slot="append"
                type="button"
                class="pv__bookmark"
                :class="{ 'is-on': seqBookmarkOpen }"
                v-tip="$t('presetSaveTip')"
                :aria-label="$t('presetSaveTip')"
                @click.stop="seqBookmarkOpen = !seqBookmarkOpen"
              ><is-icon name="bookmark" size="sm" /></button>
            </path-vars>
            <div v-if="seqBookmarkOpen" class="bookmark-row bookmark-row--gs">
              <is-input
                v-model="seqBookmarkLabel"
                class="bookmark-row__in"
                size="sm"
                :placeholder="$t('presetNamePh')"
                :maxlength="16"
                @keyup.enter.native="confirmSeqBookmark"
                @keyup.esc.native="seqBookmarkOpen = false"
              />
              <button type="button" class="bookmark-row__ok" :aria-label="$t('confirm')" @click.stop="confirmSeqBookmark">
                <is-icon name="check" size="xs" />
              </button>
              <button type="button" :aria-label="$t('cancel')" @click.stop="seqBookmarkOpen = false">
                <is-icon name="close" size="xs" />
              </button>
            </div>
          </div>
          <p class="gs-hint">{{ $t('seqDirHint') }}</p>
        </is-form-item>

        </div><!-- /输出 -->

        <!-- 压缩 -->
        <div v-show="gsAllInOne || activeTab === 'compression'" class="gs-pane gs-pane--compression">
        <h3 v-if="standalone && gsAllInOne" class="setwin-pane-title">{{ $t('globalTabCompression') }}</h3>
        <is-form-item :label="$t('fps')">
          <is-input v-model="setting.options.frameRate" type="number" class="w-80" :max="100" :min="0" number />
          <em class="hint">0-100</em>
          <is-checkbox v-model="frameRemapEnabled">{{ $t('frameRemapEnable') }}</is-checkbox>
          <template v-if="frameRemapEnabled">
            <span class="unit">{{ $t('frameRemapTarget') }}</span>
            <is-input v-model="frameRemapTargetRate" type="number" class="w-80" :max="frameRateMax" :min="0.01" :step="0.01" number />
            <button type="button" class="is-info" :aria-label="$t('frameRemapTarget')" v-tip="$t('frameRemapTip')">
              <is-icon name="info" size="sm" />
            </button>
          </template>
        </is-form-item>
        <is-form-item :label="$t('loop')">
          <is-input v-model="setting.options.loop" type="number" class="w-80" number />
          <span class="unit">{{ $t('times') }}</span>
          <em class="hint">{{ $t('loopTips') }}</em>
        </is-form-item>
        <!-- 压缩总开关：关=保真（保留源 32-bit，仅 apngopt 无损），压缩链路整体置灰 -->
        <is-form-item class="gs-item--inline" :label="$t('compressionEnable')">
          <is-checkbox v-model="compressionEnabled">{{ $t('enable') }}</is-checkbox>
          <button type="button" class="is-info" :aria-label="$t('compressionEnable')" v-tip="$t('compressionEnableTip')">
            <is-icon name="info" size="sm" />
          </button>
        </is-form-item>
        <p v-if="!compressionEnabled" class="gs-hint gs-preserve-note">
          <is-icon name="info" size="sm" /> {{ $t('preserveBitDepthNote') }}
        </p>
        <div class="gs-pair gs-pair--compress" :class="{ 'is-compression-off': !compressionEnabled }">
          <div class="gs-pair__cell">
            <span class="gs-pair__label">
              {{ $t('paletteMode') }}
              <button type="button" class="is-info" :aria-label="$t('paletteMode')" v-tip="$t('paletteModeTip')">
                <is-icon name="info" size="sm" />
              </button>
            </span>
            <div class="gs-pair__ctrl">
              <is-segmented v-model="paletteMode" :options="paletteModeOptions" size="sm" :disabled="!compressionEnabled" />
            </div>
          </div>
          <div class="gs-pair__cell">
            <span class="gs-pair__label">
              {{ $t('compressionQuality') }}
              <button type="button" class="is-info" :aria-label="$t('compressionQuality')" v-tip="$t('qualityTip')">
                <is-icon name="info" size="sm" />
              </button>
            </span>
            <div class="gs-pair__ctrl">
              <template v-if="!isColorsMode">
                <is-input v-model="qualityValue" type="number" class="w-80" :max="100" :min="0" :disabled="!compressionEnabled" number />
              </template>
              <template v-else>
                <!-- 色深模式：原位变身，与质量输入框等宽（.w-80） -->
                <is-select v-model="paletteColors" :options="paletteColorOptions" class="w-80" :aria-label="$t('paletteColors')" :disabled="!compressionEnabled" />
                <button type="button" class="is-info" :aria-label="$t('paletteColors')" v-tip="$t('colorsTip')">
                  <is-icon name="info" size="sm" />
                </button>
              </template>
            </div>
          </div>
          <div class="gs-pair__cell">
            <span class="gs-pair__label">
              {{ $t('floyd') }}
              <button type="button" class="is-info" :aria-label="$t('floyd')" v-tip="$t('floydTip')">
                <is-icon name="info" size="sm" />
              </button>
            </span>
            <div class="gs-pair__ctrl">
              <is-input v-model="setting.options.floyd.value" type="number" class="w-80" :max="1" :min="0" step="0.05" number :disabled="!compressionEnabled" />
            </div>
          </div>
        </div>

        <div class="gs-split"></div>

        <div :class="{ 'is-compression-off': !compressionEnabled }">
        <is-form-item :label="$t('sizeLimit')">
          <span class="gs-pair__label">
            <is-switch v-model="setting.options.sizeLimit.enabled" :disabled="!compressionEnabled" />
            <button type="button" class="is-info" :aria-label="$t('sizeLimitEnable')" v-tip="$t('sizeLimitEnableTip')">
              <is-icon name="info" size="sm" />
            </button>
          </span>
        </is-form-item>
        <is-form-item v-if="setting.options.sizeLimit.enabled" :label="$t('sizeLimitMax')">
          <div class="gs-size-row">
            <is-input
              class="w-80"
              :value="sizeDraft !== null ? sizeDraft : sizeValueText"
              inputmode="decimal"
              placeholder="1"
              :disabled="!compressionEnabled"
              @focus="onSizeFocus"
              @input="onSizeDraftInput"
              @blur="onSizeBlur"
            />
            <span class="gs-size-row__right">
              <is-segmented v-model="sizeUnit" :options="['MB', 'KB']" size="sm" :disabled="!compressionEnabled" />
              <button type="button" class="is-info" :aria-label="$t('sizeLimitMax')" v-tip="$t('sizeLimitMaxTip')">
                <is-icon name="info" size="sm" />
              </button>
            </span>
          </div>
        </is-form-item>

        <quality-retry-sliders
          v-if="setting.options.sizeLimit.enabled"
          :start-quality="qualityRetryBase"
          :tries="sizeLimitMaxTries"
          @tries-change="sizeLimitMaxTries = $event"
        />
        </div>
        </div><!-- /压缩 -->

        <!-- 关于 -->
        <div v-show="gsAllInOne || activeTab === 'about'" class="gs-pane gs-pane--about">
        <h3 v-if="standalone && gsAllInOne" class="setwin-pane-title">{{ $t('globalTabAbout') }}</h3>

        <!-- 关于 / 更新检查：应用级信息，不放在任务输出设置面板 -->
        <div class="gs-pair gs-pair--about">
          <div class="gs-pair__cell">
            <span class="gs-pair__label">{{ $t('aboutVersion') }}</span>
            <div class="gs-pair__ctrl">
              <span class="gs-version">v{{ appVersion || '—' }}</span>
              <is-button size="sm" @click="openReleaseNotes()">{{ $t('aboutReleaseNotes') }}</is-button>
            </div>
          </div>
          <div class="gs-pair__cell">
            <span class="gs-pair__label">{{ $t('updateCheckNow') }}</span>
            <div class="gs-pair__ctrl">
              <is-button size="sm" :loading="updateChecking" @click="onCheckUpdate">
                {{ updateChecking ? $t('updateChecking') : $t('updateCheckNow') }}
              </is-button>
            </div>
          </div>
        </div>
        <p class="gs-update-status" :class="'gs-update-status--' + updateStatus.tone">{{ updateStatus.text }}</p>
        <is-form-item :label="$t('updateAutoCheck')">
          <is-switch v-model="updateEnabled" />
        </is-form-item>
        <!-- 隐私说明独占一行：留在开关右侧会在窄面板下被压成三四行窄柱，
             与「标签 / 开关」同一行反而更长。单独成行后两端都按整宽阅读。 -->
        <p class="gs-hint gs-hint--about">{{ $t('updatePrivacyTip') }}</p>
        <!-- 设置面板只负责「检查」：下载进度与「立即更新 / 重启」统一交给更新弹窗
             （IsUpdateDialog）承载，桌面与 CEP 完全一致的同一套更新 UI，
             不再在这里重复展示进度（否则检查时会与弹窗同时「进行」）。 -->
        <p class="gs-hint">{{ $t('updateSettingsHint') }}</p>

        <template v-if="installationInfo || supportsInstallationManagement">
          <div class="gs-split"></div>
          <template v-if="installationInfo">
            <is-form-item v-if="installationInfo.desktop" :label="$t('installationDesktopLocation')">
              <div class="gs-install-row">
                <span class="gs-install-location" :title="installationInfo.desktop">{{ installationInfo.desktop }}</span>
                <button type="button" class="gs-debug-copy" :aria-label="$t('installationOpenFolder')" v-tip="$t('installationOpenFolder')" @click="openInstallationDirectory(installationInfo.desktop)"><is-icon name="folder" size="sm" /></button>
                <button v-if="isCep && installationInfo.canOpenDesktop" type="button" class="gs-debug-copy gs-install-play" :disabled="desktopOpening" :aria-busy="String(desktopOpening)" :aria-label="$t('installationOpenDesktop')" v-tip="$t('installationOpenDesktop')" @click="openDesktopApp"><is-icon name="play" size="sm" /></button>
              </div>
            </is-form-item>
            <is-form-item :label="$t('installationCepLocation')">
              <div class="gs-install-list">
                <div v-for="dir in installationInfo.cep" :key="dir" class="gs-install-row">
                  <span class="gs-install-location" :title="dir">{{ dir }}</span>
                  <button type="button" class="gs-debug-copy" :aria-label="$t('installationOpenFolder')" v-tip="$t('installationOpenFolder')" @click="openInstallationDirectory(dir)"><is-icon name="folder" size="sm" /></button>
                </div>
                <span v-if="!installationInfo.cep.length">{{ $t('installationCepAbsent') }}</span>
              </div>
            </is-form-item>
          </template>
          <is-form-item v-if="supportsInstallationManagement" :label="$t('installationManagement')">
            <is-button size="sm" :loading="installationOpening" @click="openInstallationWizard">{{ $t('installationOpenPackage') }}</is-button>
          </is-form-item>
        </template>

        <div class="gs-split"></div>

        <!-- 工具链完整性：按清单核对编码器 SHA256 / 大小，只读诊断。
             只读、不阻断转换；异常时提示来源，供排障，不强制用户操作。 -->
        <div class="gs-integrity">
          <div class="gs-integrity__head">
            <span class="gs-integrity__title">{{ $t('toolchainIntegrity') }}</span>
            <is-button size="sm" icon="refresh" :loading="toolchainChecking" @click="refreshToolchain">
              {{ $t('toolchainRecheck') }}
            </is-button>
          </div>
          <template v-if="toolchain && toolchain.available">
            <p class="gs-integrity__summary" :class="'gs-integrity--' + (toolchain.failed ? 'bad' : 'ok')">
              {{ $t('toolchainSummary', { ok: toolchain.ok, total: toolchain.checked }) }}
              <span v-if="toolchain.skipped" class="gs-integrity__skip"> · {{ $t('toolchainSkipped', { n: toolchain.skipped }) }}</span>
            </p>
            <p class="gs-hint">{{ $t('toolchainPlatform') }}: {{ toolchain.platform }} · {{ $t('toolchainSource') }}: {{ toolchain.source }}</p>
            <ul v-if="toolchain.bad && toolchain.bad.length" class="gs-integrity__bad">
              <li v-for="b in toolchain.bad" :key="b.file">{{ b.file }} — {{ $t('toolchainReason.' + b.reason) }}</li>
            </ul>
          </template>
          <p v-else class="gs-hint">{{ $t('toolchainUnavailable') }}</p>
        </div>

        <div class="gs-split"></div>

        <!-- 关于：产品官网入口。外链一律走 hostAdapter.openExternal ——
             CEP 下必须是 cep.util.openURLInDefaultBrowser，直接 window.open /
             location.href 在 AE 面板里会被 CSP 拦掉（点了没反应）。 -->
        <div class="gs-about">
          <div class="gs-about__text">
            <span class="gs-about__name">{{ APP_NAME }}</span>
            <span class="gs-about__ver">v{{ appVersion || '—' }}</span>
            <span class="gs-about__desc">{{ $t('aboutDesc') }}</span>
          </div>
          <is-button size="sm" icon="globe" @click="openSite">{{ $t('aboutSite') }}</is-button>
        </div>
        </div><!-- /关于 -->
      </is-form>

      <template v-if="!standalone" #footer>
        <is-button @click="onCancel">{{ $t('cancel') }}</is-button>
        <is-button type="primary" @click="changeVarible">{{ $t('confrim') }}</is-button>
      </template>
    </is-dialog>
  </section>
</template>

<script>
import { storage, os, path } from '../../util/node-env'
import { PALETTE_COLOR_PRESETS, normalizePalette, isPreserveBitDepth } from '../../util/paletteConfig'
import { diagnoseToolchain } from '../../util/processor/toolIntegrity'
import ThemeManager from '../../ui-next/theme'
import PathVars from '../../ui-next/components/PathVars.vue'
import IsPresetBar from '../../ui-next/components/IsPresetBar.vue'
import { SEQ_DIR_DEFAULT_TEMPLATE } from '../../util/outputPath'
import {
  SEQ_DIR_PRESETS_KEY,
  loadPresets,
  savePresets,
  presetList,
  seqPresetList,
  activePresetIdOf,
  activeSeqDirPresetIdOf,
  setBuiltinTemplate,
  setSeqDirBuiltinTemplate,
  resetBuiltinTemplate,
  upsertCustomPreset,
  removeCustomPreset
} from '../../util/outputPresets'
import updateService from '../../util/updateService'
import notice from '../../ui-next/notice'
import { agentPrompt, copyText } from '../../util/debugLogFeedback'
import hostAdapter from '../../util/host-env'
import log from '../../ui-next/log'
import {
  DESKTOP_DEBUG_LOG_PORT,
  CEP_DEBUG_LOG_PORT,
  normalizeDebugLogPort,
  setDebugLogPort
} from '../../util/debugLogHost'
import { MODE_SYSTEM, resolveLocale } from '../../util/system-locale'
import { APP_NAME, LANDING_URL } from '../../brand'
import { isReallyNewer } from '../../util/updateCheck'
import { automaticRetryCount, effectiveQualityStart } from '../../util/sizeLimitConfig'
import {
  OUTPUT_FORMATS, normalizeOutputFormats, invalidateDefaultOutputFormats
} from '../../util/outputFormats'
import {
  mergeSettingChanges, normalizeDebugLogSetting
} from '../../util/globalPrefs'
import SettingsWindowActions from '../../ui-next/components/SettingsWindowActions.vue'
import QualityRetrySliders from '../../ui-next/components/QualityRetrySliders.vue'
import { openReleaseNotes } from '../../ui-next/releaseNotesDialog'
import { configurableItems, loadToolbarLayout, saveToolbarLayout, normalizeToolbarLayout } from '../../util/toolbarRegistry'

const DEFAULT_SIZE_LIMIT = {
  enabled: true,
  maxMB: 0.78125,
  maxBytes: 819200,
  unit: 'KB',
  autoDelete: true,
  autoQuality: true,
  step: 5,
  maxTries: 10
}

const DEFAULT_OUTPUT_TO = {
  mode: 'output',
  customPath: '',
  template: '{srcPath}'
}

// 与 store defaultState 出厂值对齐：历史配置缺字段时的补齐值
const DEFAULT_FLOYD = { checked: true, value: 0.35 }
const DEFAULT_QUALITY = { checked: true, value: 80 }

export default {
  components: { PathVars, IsPresetBar, QualityRetrySliders, SettingsWindowActions },
  props: {
    // CEP 独立设置窗（src/cep/settings.js）：不套遮罩/teleport，挂载即显示，改动即时保存
    standalone: { type: Boolean, default: false }
  },
  data () {
    return {
      // 顶部固定分类；重开弹窗不重置（resetVarible 不动它）
      activeTab: 'general',
      // 标题栏布局切换：分类标签 ↔ 全部一页（与任务设置同体验，独立持久化）
      gsAllInOne: (function () {
        try { return storage.getItem('uiGlobalSettingAllInOne') === '1' } catch (e) { return false }
      })(),
      setting: this.loadSetting(),
      dialogFormVisible: false,
      sizeDraft: null,
      themeMode: ThemeManager.getMode(),
      // 工具栏显隐 / 顺序：独立 storage 键 toolbar.layout，改动即时保存（不进「确定」按钮）
      toolbarLayout: loadToolbarLayout(),
      toolbarDragIdx: -1,
      toolbarOverIdx: -1,
      // 输出路径预设：与输出设置面板共享同一份 storage 键
      outputPresets: loadPresets(),
      // 序列帧目录预设：独立 storage，与产物预设隔离（仅 CEP 用）
      seqDirPresets: loadPresets(SEQ_DIR_PRESETS_KEY),
      bookmarkOpen: false,
      bookmarkLabel: '',
      seqBookmarkOpen: false,
      seqBookmarkLabel: '',
      appVersion: '',
      installationOpening: false,
      desktopOpening: false,
      installationInfo: null,
      updateEnabled: true,
      // 工具链完整性诊断（只读，进入设置或手动刷新时计算）
      toolchain: null,
      toolchainChecking: false,
      // 关于区的产品名走 brand 单一来源，不在模板里再写一份字面量
      APP_NAME
    }
  },
  computed: {
    // 顶部固定分类：CEP 窄面板只显示图标
    tabOptions () {
      return [
        { value: 'general', label: this.$t('globalTabGeneral'), icon: 'settings' },
        { value: 'output', label: this.$t('globalTabOutput'), icon: 'folder' },
        { value: 'compression', label: this.$t('globalTabCompression'), icon: 'sliders' },
        { value: 'about', label: this.$t('globalTabAbout'), icon: 'info' }
      ]
    },
    // CEP：铺满（IsDialog 内联 width 会盖 CSS，必须在 prop 层给）；桌面 560px
    dialogWidth () {
      return (hostAdapter && hostAdapter.supportsCompImport) ? '100%' : '560px'
    },
    frameRateMax () {
      const rate = Number(this.setting && this.setting.options && this.setting.options.frameRate)
      return isFinite(rate) && rate > 0 ? rate : 1
    },
    frameRemapEnabled: {
      get () { return !!(this.setting && this.setting.options.frameRemap && this.setting.options.frameRemap.enabled) },
      set (value) {
        const current = (this.setting.options.frameRemap || {})
        let target = Number(current.targetFrameRate)
        if (!isFinite(target) || target <= 0 || target >= this.frameRateMax) {
          target = Math.max(0.01, Math.floor(this.frameRateMax * 0.8 * 100) / 100)
        }
        this.$set(this.setting.options, 'frameRemap', { enabled: !!value, targetFrameRate: target })
      }
    },
    frameRemapTargetRate: {
      get () {
        const remap = this.setting && this.setting.options && this.setting.options.frameRemap
        const target = Number(remap && remap.targetFrameRate)
        return Math.min(this.frameRateMax, isFinite(target) && target > 0 ? target : Math.max(0.01, this.frameRateMax * 0.8))
      },
      set (value) {
        const target = Number(value)
        if (!isFinite(target) || target <= 0) return
        const current = this.setting.options.frameRemap || {}
        this.$set(this.setting.options, 'frameRemap', {
          enabled: !!current.enabled,
          targetFrameRate: Math.min(this.frameRateMax, target)
        })
      }
    },
    formatStatic () {
      return OUTPUT_FORMATS.slice()
    },
    /** 默认输出格式：存储字段本就存在，这里补上编辑入口 */
    defaultFormats: {
      get () {
        const o = this.setting && this.setting.options
        return o ? normalizeOutputFormats(o.outputFormat) : OUTPUT_FORMATS.slice()
      },
      set (value) {
        if (!this.setting || !this.setting.options) return
        const list = Array.isArray(value) ? value : []
        const picked = OUTPUT_FORMATS.filter(function (key) { return list.indexOf(key) >= 0 })
        // 至少留一种：全不选会让之后新建的所有任务都无法开始
        if (!picked.length) {
          notice.warning(this.$t('needOneFormat'))
          // DOM 上的复选框刚被点成未选中；不产生一次响应式回填的话，
          // 它会停在「未选」而数据仍是已选。用同值新数组触发重渲染复位。
          this.$set(this.setting.options, 'outputFormat', this.defaultFormats.slice())
          return
        }
        this.$set(this.setting.options, 'outputFormat', picked)
      }
    },
    // 压缩总开关（compressionEnabled = !preserveBitDepth），与任务设置面板同一层级。
    // 开启时同步把质量路线 checked 打开（独立「启用」勾选已移除，避免真开压缩却走无损）。
    compressionEnabled: {
      get () { return !isPreserveBitDepth(this.setting && this.setting.options) },
      set (value) {
        this.$set(this.setting.options, 'preserveBitDepth', !value)
        if (value) this.$set(this.setting.options.quality, 'checked', true)
      }
    },
    // 压缩路线：quality / colors 二选一（互斥）。旧 globalSetting 无 palette 字段时
    // normalizePalette 兜底为 quality，与转换链路共用同一解读
    paletteModeOptions () {
      return [
        { label: this.$t('paletteModeQuality'), value: 'quality' },
        { label: this.$t('paletteModeColors'), value: 'colors' }
      ]
    },
    paletteColorOptions () {
      return PALETTE_COLOR_PRESETS.map(function (n) { return { label: String(n), value: n } })
    },
    isColorsMode () {
      return normalizePalette(this.setting && this.setting.options).mode === 'colors'
    },
    paletteMode: {
      get () { return normalizePalette(this.setting && this.setting.options).mode },
      set (value) {
        this.$set(this.setting.options, 'palette', { mode: value, colors: this.paletteColors })
      }
    },
    paletteColors: {
      get () { return normalizePalette(this.setting && this.setting.options).colors },
      set (value) {
        this.$set(this.setting.options, 'palette', { mode: 'colors', colors: value })
      }
    },
    qualityRetryBase () {
      const quality = this.setting.options.quality
      return effectiveQualityStart(quality.value, quality.checked)
    },
    qualityValue: {
      get () { return this.setting.options.quality.value },
      set (value) {
        const numeric = Number(value)
        if (isFinite(numeric)) this.$set(this.setting.options.quality, 'value', Math.max(0, Math.min(100, numeric)))
      }
    },
    sizeLimitMaxTries: {
      get () { return automaticRetryCount(this.qualityRetryBase, this.setting.options.sizeLimit.maxTries) },
      set (value) { this.$set(this.setting.options.sizeLimit, 'maxTries', Number(value)) }
    },
    updateUi () {
      return updateService.getUpdateState()
    },
    supportsInstallationManagement () {
      const api = window.ispartaAPI
      if (this.isCep) return !!(this.installationInfo && this.installationInfo.canOpenInstaller)
      return !!(api && api.window && this.updateUi.auto && this.updateUi.auto.canOpenInstaller)
    },
    updateChecking () {
      return !!(this.updateUi && this.updateUi.checking)
    },
    // 检查更新状态常显行：文案 + 色相（ok/info/warn/bad）
    updateStatus () {
      var ui = this.updateUi
      if (this.updateChecking) {
        return { tone: 'info', text: this.$t('updateChecking') }
      }
      var r = ui && ui.lastResult
      if (!r) {
        return { tone: 'info', text: this.$t('updateCheckFirst') }
      }
      var st = r.state
      if (st === 'latest') {
        return { tone: 'ok', text: this.$t('updateLatest') }
      }
      if (st === 'available') {
        // 再比一次版本：上游若漏了缓存重算（例：在 3.6.11 缓存「可更新 3.6.12」，随后升到
        // 3.6.12），状态行也不显示「发现新版本 v3.6.12（当前 v3.6.12）」这种自相矛盾文案
        if (!isReallyNewer(r)) {
          return { tone: 'ok', text: this.$t('updateLatest') }
        }
        return {
          tone: 'warn',
          text: this.$t('updateAvailable', {
            latest: 'v' + (r.latest || ''),
            current: 'v' + (r.current || '')
          })
        }
      }
      if (st === 'offline') {
        return { tone: 'warn', text: this.$t('updateOffline') }
      }
      if (st === 'disabled') {
        return { tone: 'info', text: this.$t('updateDisabled') }
      }
      if (st === 'skipped') {
        return { tone: 'info', text: this.$t('updateSkipVersion') }
      }
      return { tone: 'bad', text: this.$t('updateFailed') }
    },
    configFilePath () {
      const dev = process.env.NODE_ENV === 'development'
      const homeDir = (typeof os.homedir === 'function' && os.homedir()) || os.tmpdir()
      return path.join(homeDir, '.isparta-next', dev ? 'localstorage-dev.json' : 'localstorage.json')
    },
    languages () {
      // 首项「跟随系统」= 'system' 哨兵：写入存储的是哨兵，实际 locale 由
      // util/system-locale 在启动/显示时解析（绝不把 'system' 赋给 i18n.locale）。
      return [
        { label: this.$t('languageSystem'), value: MODE_SYSTEM },
        { label: '简体', value: 'zh-cn' },
        { label: '繁體', value: 'zh-tw' },
        { label: 'EN', value: 'en-us' }
      ]
    },
    themeOptions () {
      return [
        { label: this.$t('themeLight'), value: 'light', icon: 'sun' },
        { label: this.$t('themeDark'), value: 'dark', icon: 'moon' },
        { label: this.$t('themeSystem'), value: 'system', icon: 'globe' }
      ]
    },
    // 预设条渲染数据：内置（含被改过的模板）+ 用户自定义
    presetItems () {
      return presetList(this.outputPresets)
    },
    // 与输出设置一致：高亮由模板反查得出（含用户预设）
    gsPreset () {
      const o = this.setting && this.setting.options && this.setting.options.outputTo
      return activePresetIdOf({ outputTo: o }, this.outputPresets)
    },
    // 默认设置没有具体项目，用说明性占位值让胶囊仍能表达每个变量的含义
    demoCtx () {
      const o = this.setting && this.setting.options
      const d = new Date()
      const date = d.getFullYear() +
        String(d.getMonth() + 1).padStart(2, '0') +
        String(d.getDate()).padStart(2, '0')
      return {
        srcPath: this.$t('demoSrcPath'),
        src: this.$t('demoSrc'),
        srcName: (o && o.outputName) || this.$t('demoName'),
        name: (o && o.outputName) || this.$t('demoName'),
        type: 'APNG',
        parent: this.$t('demoParent'),
        date: date
      }
    },
    // 序列帧目录仅 CEP 有意义（桌面导入现成 PNG，没有渲序列这步）
    isCep () {
      return !!(hostAdapter && (hostAdapter.supportsCompImport || hostAdapter.kind === 'cep'))
    },
    // 全局默认序列帧目录模板；v-model 直接落到 setting.options，保存原样带上
    gsSeqDirTemplate: {
      get () {
        const o = this.setting && this.setting.options
        const t = o && o.seqDirTemplate
        return typeof t === 'string' && t.trim() ? t.trim() : SEQ_DIR_DEFAULT_TEMPLATE
      },
      set (value) {
        if (!this.setting) { return }
        this.setting.options = this.setting.options || {}
        this.setting.options.seqDirTemplate = String(value || '')
      }
    },
    seqPresetItems () {
      return seqPresetList(this.seqDirPresets)
    },
    seqPresetActiveId () {
      return activeSeqDirPresetIdOf(this.gsSeqDirTemplate, this.seqDirPresets)
    },
    sizeValueText () {
      const s = this.setting && this.setting.options && this.setting.options.sizeLimit
      const bytes = this.sizeLimitBytes(s)
      const unit = (s && s.unit) || 'MB'
      if (unit === 'KB') {
        return String(Math.round((bytes / 1024) * 100) / 100)
      }
      return String(Math.round((bytes / (1024 * 1024)) * 1000) / 1000)
    },
    sizeUnit: {
      get () {
        const s = this.setting && this.setting.options && this.setting.options.sizeLimit
        return (s && s.unit) || 'MB'
      },
      set (value) {
        if (!this.setting.options.sizeLimit) { return }
        const bytes = this.sizeLimitBytes(this.setting.options.sizeLimit)
        this.$set(this.setting.options.sizeLimit, 'unit', value)
        this.$set(this.setting.options.sizeLimit, 'maxBytes', bytes)
        this.$set(this.setting.options.sizeLimit, 'maxMB', bytes / (1024 * 1024))
      }
    },
    // 本地调试日志：持久位写 setting.options.debugLog，实际开关立即同步 controller
    debugLogEnabled: {
      get () {
        const o = this.setting && this.setting.options
        return !!(o && o.debugLog && o.debugLog.enabled)
      },
      set (value) {
        const o = this.setting && this.setting.options
        if (!o) return
        if (!o.debugLog) { this.$set(o, 'debugLog', { enabled: !!value }) }
        else { this.$set(o.debugLog, 'enabled', !!value) }
        this.syncDebugLogController(!!value)
      }
    },
    // 各端只保留自己的端口：默认桌面 48764 / CEP 48765，存 setting.options.debugLog.port
    defaultDebugLogPort () {
      return this.isCep ? CEP_DEBUG_LOG_PORT : DESKTOP_DEBUG_LOG_PORT
    },
    debugLogPort: {
      get () {
        const o = this.setting && this.setting.options
        const p = o && o.debugLog && normalizeDebugLogPort(o.debugLog.port, 0)
        return p || this.defaultDebugLogPort
      },
      set (value) {
        const o = this.setting && this.setting.options
        if (!o) return
        if (!o.debugLog) { this.$set(o, 'debugLog', { enabled: false }) }
        // 非法值不写入（保留默认显示），合法值物化进 setting 供保存
        const valid = normalizeDebugLogPort(value, 0)
        if (valid) { this.$set(o.debugLog, 'port', valid) }
      }
    },
    /** 当前宿主可配置的工具按钮，按用户顺序；固定项不进列表（它们永远显示） */
    toolbarItems () {
      return configurableItems(this.toolbarLayout, this.isCep ? 'cep' : 'desktop')
    },
    toolbarEnabled () {
      return (this.toolbarLayout && this.toolbarLayout.enabled) || {}
    }
  },
  watch: {
    // CEP 独立窗即时保存；桌面仍由原确认按钮提交。
    setting: { deep: true, handler () { this.persistStandalone() } },
    updateEnabled () { this.persistStandalone() },
    // 切换分类后把弹窗滚动区带回顶部
    activeTab (tab) {
      if (tab === 'about') this.readInstallationInfo()
      this.$nextTick(() => {
        const root = this.$el && this.$el.closest ? this.$el.closest('.is-dialog__body') : null
        if (root) { root.scrollTop = 0 }
      })
    }
  },
  mounted () {
    if (this.standalone) {
      // 独立设置窗：挂载即打开设置表单（IsDialog open 事件会触发 resetVarible 刷新基线）
      this.showDialog()
    } else if (this.$root && this.$root.eventBus) {
      this.$root.eventBus.$on('openGlobalSetting', this.showDialog)
    }
    this._unsubTheme = ThemeManager.onChange((d) => { this.themeMode = ThemeManager.getMode() })
    updateService.bootstrapUpdateFromStorage()
    var prefs = updateService.loadUpdatePrefs()
    this.updateEnabled = prefs.enabled !== false
    updateService.loadMeta().then((meta) => {
      if (meta && meta.version) { this.appVersion = meta.version }
    }).catch(() => {})
  },
  beforeDestroy () {
    if (this.$root && this.$root.eventBus) {
      this.$root.eventBus.$off('openGlobalSetting', this.showDialog)
    }
    if (this._unsubTheme) this._unsubTheme()
  },
  methods: {
    openReleaseNotes,
    async readInstallationInfo () {
      const api = window.ispartaAPI
      if (!api || (!api.window && !(this.isCep && window.__adobe_cep__))) return null
      try {
        this.installationInfo = await api.ipc.invoke('updater:installationInfo')
        return this.installationInfo
      } catch (e) { return null }
    },
    async openInstallationDirectory (dir) {
      if (!dir || !(await hostAdapter.openPath(dir))) notice.warning(this.$t('installationOpenDirFailed'))
    },
    async openDesktopApp () {
      if (this.desktopOpening || !this.isCep || !this.installationInfo || !this.installationInfo.canOpenDesktop) return
      this.desktopOpening = true
      try {
        const result = await window.ispartaAPI.ipc.invoke('updater:openDesktop')
        if (!result || !result.ok) notice.warning(this.$t('installationOpenDesktopFailed'))
      } catch (e) {
        notice.warning(this.$t('installationOpenDesktopFailed'))
      } finally {
        this.desktopOpening = false
      }
    },
    async openInstallationWizard () {
      if (this.installationOpening || !this.supportsInstallationManagement) return
      this.installationOpening = true
      try {
        const result = await window.ispartaAPI.ipc.invoke('updater:openInstaller')
        if (!result || !result.ok) notice.error(this.$t('installationOpenFailed'))
      } catch (e) {
        notice.error(this.$t('installationOpenFailed'))
      } finally {
        this.installationOpening = false
      }
    },
    /** 更新日志：只读弹窗，桌面/CEP 共用全局实例，不检查更新、不联网 */
    /** 打开产品官网。走 hostAdapter 是硬要求：CEP 下必须用系统浏览器打开 */
    openSite () {
      hostAdapter.openExternal(LANDING_URL)
    },
    onCheckUpdate () {
      var self = this
      updateService.runUpdateCheck({ force: true }).then(function (result) {
        return updateService.refreshAutoUpdateState().then(function () { return result })
      }).then(function (result) {
        if (!result) { return }
        if (result.state === 'available') {
          // 设置面板只做「检查」：发现新版本由 updateService 直接打开更新弹窗
          // （更新说明 + 下载进度 + 立即更新/重启都在弹窗里），这里不下载、不安装
          return
        }
        if (result.state === 'latest') {
          notice.success(self.$t('updateLatest'), 'v' + (result.current || ''))
          return
        }
        if (result.state === 'skipped') {
          notice.info(self.$t('updateSkipVersion'), 'v' + (result.latest || ''))
          return
        }
        if (result.state === 'disabled') {
          notice.info(self.$t('updateDisabled'))
          return
        }
        if (result.state === 'offline') {
          notice.warning(self.$t('updateOffline'))
          return
        }
        notice.warning(self.$t('updateFailed'), result.state)
      }).catch(function (e) {
        notice.warning(self.$t('updateFailed'), String(e && e.message || e))
      })
    },
    // ---------- 输出路径预设（与输出设置面板共享同一份存储） ----------
    applyGsTemplate (tpl, mode) {
      if (!this.setting || !this.setting.options) { return }
      const o = this.setting.options.outputTo
      this.$set(o, 'template', tpl)
      if (mode) { this.$set(o, 'mode', mode) }
    },
    insertGsVariable (key) {
      const cur = String((this.setting.options.outputTo && this.setting.options.outputTo.template) || '')
      const token = '{' + key + '}'
      this.applyGsTemplate(cur + token)
    },
    insertGsSeqVariable (key) {
      const cur = String(this.gsSeqDirTemplate || '')
      const token = '{' + key + '}'
      this.gsSeqDirTemplate = cur + token
    },
    onGsPresetApply (p) {
      this.applyGsTemplate(p.template, p.builtin ? p.id : 'custom')
    },
    onGsPresetSave (entry) {
      if (entry.builtin) {
        this.outputPresets = setBuiltinTemplate(this.outputPresets, entry.id, entry.template)
      } else {
        this.outputPresets = upsertCustomPreset(this.outputPresets, entry)
      }
      savePresets(this.outputPresets)
      if (entry.id === '' || this.gsPreset === entry.id) {
        this.applyGsTemplate(entry.template)
      }
    },
    onGsPresetReset (p) {
      this.outputPresets = resetBuiltinTemplate(this.outputPresets, p.id)
      savePresets(this.outputPresets)
    },
    onGsPresetRemove (p) {
      this.outputPresets = removeCustomPreset(this.outputPresets, p.id)
      savePresets(this.outputPresets)
    },
    // 书签：把当前默认模板收藏成预设
    confirmGsBookmark () {
      const cur = this.setting && this.setting.options && this.setting.options.outputTo
      const tpl = String((cur && cur.template) || '').trim()
      if (!tpl) {
        this.bookmarkOpen = false
        return
      }
      this.outputPresets = upsertCustomPreset(this.outputPresets, {
        label: this.bookmarkLabel || this.$t('presetUnnamed'),
        template: tpl
      })
      savePresets(this.outputPresets)
      this.bookmarkOpen = false
      this.bookmarkLabel = ''
    },
    // ---------- 序列帧目录预设（独立 storage）----------
    onSeqPresetApply (p) { this.gsSeqDirTemplate = p.template },
    onSeqPresetSave (entry) {
      if (entry.builtin) {
        this.seqDirPresets = setSeqDirBuiltinTemplate(this.seqDirPresets, entry.id, entry.template)
      } else {
        this.seqDirPresets = upsertCustomPreset(this.seqDirPresets, entry)
      }
      savePresets(this.seqDirPresets, SEQ_DIR_PRESETS_KEY)
      if (entry.id === '' || this.seqPresetActiveId === entry.id) {
        this.gsSeqDirTemplate = entry.template
      }
    },
    onSeqPresetReset (p) {
      this.seqDirPresets = resetBuiltinTemplate(this.seqDirPresets, p.id)
      savePresets(this.seqDirPresets, SEQ_DIR_PRESETS_KEY)
    },
    onSeqPresetRemove (p) {
      this.seqDirPresets = removeCustomPreset(this.seqDirPresets, p.id)
      savePresets(this.seqDirPresets, SEQ_DIR_PRESETS_KEY)
    },
    confirmSeqBookmark () {
      const tpl = String(this.gsSeqDirTemplate || '').trim()
      if (!tpl) { this.seqBookmarkOpen = false; return }
      this.seqDirPresets = upsertCustomPreset(this.seqDirPresets, {
        label: this.seqBookmarkLabel || this.$t('presetUnnamed'),
        template: tpl
      })
      savePresets(this.seqDirPresets, SEQ_DIR_PRESETS_KEY)
      this.seqBookmarkOpen = false
      this.seqBookmarkLabel = ''
    },
    // 读取并补齐历史配置缺字段
    loadSetting () {
      let setting = null
      try {
        setting = JSON.parse(storage.getItem('globalSetting'))
      } catch (e) {
        setting = null
      }
      if (setting && setting.options) {
        if (!setting.options.sizeLimit) {
          setting.options.sizeLimit = Object.assign({}, DEFAULT_SIZE_LIMIT)
        }
        if (!setting.options.outputTo) {
          setting.options.outputTo = Object.assign({}, DEFAULT_OUTPUT_TO)
        }
        // 序列帧目录默认值：老配置缺字段时补齐，保存后即成为新任务的出厂模板
        if (typeof setting.options.seqDirTemplate !== 'string') {
          setting.options.seqDirTemplate = SEQ_DIR_DEFAULT_TEMPLATE
        }
        // 历史配置可能缺 outputFormat 或残留非法值；归一后勾选组才有确定初值
        setting.options.outputFormat = normalizeOutputFormats(setting.options.outputFormat)
        // floyd / quality 为后加项且模板直读（options.floyd.value 等无保护），缺字段补齐
        if (!setting.options.floyd) {
          setting.options.floyd = Object.assign({}, DEFAULT_FLOYD)
        }
        if (!setting.options.quality) {
          setting.options.quality = Object.assign({}, DEFAULT_QUALITY)
        }
        // palette 有 normalizePalette 兜底；物化归一值，保存后与出厂默认同构
        setting.options.palette = normalizePalette(setting.options)
        // 后加字段：本地调试日志开关（缺省关闭，旧配置零破坏）
        // 只归一 enabled 类型，保留 port 等其余字段，避免异常类型时连带抹掉用户已配端口
        normalizeDebugLogSetting(setting)
      }
      return setting
    },
    sizeLimitBytes (s) {
      if (s && isFinite(Number(s.maxBytes)) && Number(s.maxBytes) > 0) {
        return Number(s.maxBytes)
      }
      if (s && isFinite(Number(s.maxMB)) && Number(s.maxMB) > 0) {
        return Number(s.maxMB) * 1024 * 1024
      }
      return 1024 * 1024
    },
    onSizeFocus () {
      this.sizeDraft = this.sizeValueText
    },
    onSizeDraftInput (raw) {
      this.sizeDraft = String(raw == null ? '' : raw)
    },
    onSizeBlur () {
      const raw = this.sizeDraft
      this.sizeDraft = null
      const n = parseFloat(String(raw == null ? '' : raw).replace(',', '.'))
      if (!isFinite(n) || n <= 0) { return }
      if (!this.setting.options.sizeLimit) {
        this.$set(this.setting.options, 'sizeLimit', Object.assign({}, DEFAULT_SIZE_LIMIT))
      }
      const unit = this.setting.options.sizeLimit.unit || 'MB'
      const bytes = unit === 'KB' ? n * 1024 : n * 1024 * 1024
      this.$set(this.setting.options.sizeLimit, 'maxBytes', bytes)
      this.$set(this.setting.options.sizeLimit, 'maxMB', bytes / (1024 * 1024))
    },
    applyThemeMode (mode) {
      if (mode === 'system') ThemeManager.followSystem()
      else ThemeManager.set(mode)
    },
    // 标题栏布局切换：分类标签 ↔ 全部一页（两端通用，独立 key 持久化）
    toggleGsAllInOne () {
      this.gsAllInOne = !this.gsAllInOne
      try { storage.setItem('uiGlobalSettingAllInOne', this.gsAllInOne ? '1' : '0') } catch (e) { /* ignore */ }
    },
    showDialog () {
      // 锁定时也允许打开：转换失败若未解锁，按钮会「点了没反应」
      this.dialogFormVisible = true
      // 进入「关于」相关设置时跑一次工具链只读诊断（失败静默，不阻断）
      if (!this.toolchain) { this.refreshToolchain() } else { this.readInstallationInfo() }
    },
    // 独立设置窗关闭由入口统一补提交，桌面取消仍不保存。
    onCancel () {
      if (this.standalone) { this.$emit('request-close'); return }
      this.dialogFormVisible = false
    },
    onDialogClose () {
      if (this.standalone) { this.$emit('request-close') }
    },
    openConfigDir () {
      try {
        const dir = path.dirname(this.configFilePath)
        if (hostAdapter && typeof hostAdapter.openPath === 'function') {
          hostAdapter.openPath(dir)
        } else if (hostAdapter && typeof hostAdapter.openExternal === 'function') {
          hostAdapter.openExternal(dir)
        }
      } catch (e) { /* ignore */ }
    },
    async refreshToolchain () {
      this.toolchainChecking = true
      try {
        const installation = await this.readInstallationInfo()
        this.toolchain = diagnoseToolchain(this.isCep ? null : installation && installation.appPath)
      } catch (e) {
        this.toolchain = { available: false, platform: '?', checked: 0, failed: 0, skipped: 0, bad: [] }
      } finally {
        this.toolchainChecking = false
      }
    },
    // 通用设置开关 → 立即同步全局 controller（日志面板开关同一实例，状态天然一致）
    // 切换只提示已开启/已关闭，不自动复制剪贴板；主动复制走常规行的复制图标
    syncDebugLogController (enabled) {
      const c = log && log.debugLog
      if (!c) return
      if (enabled) {
        Promise.resolve(c.enable()).then((state) => {
          if (state && state.status === 'error') {
            notice.error(this.$t('debugStatusError'))
          } else if (state) {
            notice.success(this.$t('debugSwitchedOn'))
          }
        })
      } else {
        c.disable()
        notice.info(this.$t('debugSwitchedOff'))
      }
    },
    // 复制给其他 agent 的 prompt：含当前端口对应的日志接口地址与读取方式
    copyAgentPrompt () {
      const text = agentPrompt(this.debugLogPort, (key, vars) => this.$t(key, vars))
      copyText(text).then((ok) => {
        notice[ok ? 'success' : 'warning'](this.$t(ok ? 'debugPromptCopied' : 'debugPromptCopyFailed'))
      })
    },
    // 端口改动立即生效：更新宿主层端口；若服务已开着，重启以换端口
    onDebugPortChange () {
      const value = this.debugLogPort
      const effective = setDebugLogPort(value)
      const c = log && log.debugLog
      if (!c) return
      const wasEnabled = !!(c.getSnapshot() && c.getSnapshot().enabled)
      if (!wasEnabled) return
      c.disable()
      Promise.resolve(c.enable()).then((state) => {
        if (state && state.status === 'error') {
          notice.error(this.$t('debugStatusError'))
        } else {
          notice.success(this.$t('debugPortChanged', { port: effective }))
        }
      })
    },
    // ---- 工具栏配置：独立 storage 键，改动即时落盘并通知 Home 重渲染 ----
    commitToolbarLayout (layout) {
      const next = normalizeToolbarLayout(layout)
      this.toolbarLayout = next
      saveToolbarLayout(next)
      try { this.$root.eventBus.$emit('toolbar-layout-changed') } catch (e) { /* ignore */ }
    },
    // 拖放后浏览器会在同一元素补发一次 click；用一次性标记吃掉它，避免拖完顺手把按钮切了
    onToolbarToggle (id, value) {
      if (this._toolbarMoved) { this._toolbarMoved = false; return }
      const enabled = Object.assign({}, this.toolbarEnabled)
      enabled[id] = !!value
      this.commitToolbarLayout({ order: this.toolbarLayout.order, enabled: enabled })
    },
    onToolbarDragStart (idx, ev) {
      this.toolbarDragIdx = idx
      this.toolbarOverIdx = -1
      this._toolbarMoved = false
      if (ev && ev.dataTransfer) {
        ev.dataTransfer.effectAllowed = 'move'
        try { ev.dataTransfer.setData('text/plain', String(idx)) } catch (e) { /* ignore */ }
      }
    },
    onToolbarDrop (idx) {
      const from = this.toolbarDragIdx
      this.toolbarDragIdx = -1
      this.toolbarOverIdx = -1
      if (from < 0 || from === idx) return
      this._toolbarMoved = true
      // 只重排「当前宿主可见」的那一段，另一端的顺序原样保留
      const visible = this.toolbarItems.map((it) => it.id)
      const moved = visible.splice(from, 1)[0]
      visible.splice(idx, 0, moved)
      const hidden = this.toolbarLayout.order.filter((id) => visible.indexOf(id) < 0)
      this.commitToolbarLayout({ order: visible.concat(hidden), enabled: this.toolbarEnabled })
    },
    onToolbarDragEnd () {
      this.toolbarDragIdx = -1
      this.toolbarOverIdx = -1
    },
    resetToolbarLayout () {
      this.commitToolbarLayout(normalizeToolbarLayout(null))
      notice.success(this.$t('toolbarResetDone'))
    },
    resetVarible () {
      this.setting = this.loadSetting()
      invalidateDefaultOutputFormats()
      this.sizeDraft = null
      this.themeMode = ThemeManager.getMode()
      this.updateEnabled = updateService.loadUpdatePrefs().enabled !== false
      updateService.loadMeta().then((meta) => {
        if (meta && meta.version) { this.appVersion = meta.version }
      }).catch(() => {})
      // 打开弹窗时记录基线：_lastSaved 用于帧率/循环比对，_lastSavedSetting 用于
      // 保存时的叶子级 diff-merge（避免整包写回回滚期间其他入口写入的字段）
      this._lastSaved = this.setting && this.setting.options
        ? JSON.parse(JSON.stringify(this.setting.options))
        : null
      // 基线必须用「归一前的原始 storage 值」：loadSetting 做的缺字段补齐/类型归一
      // 属于需要落盘的改动；若基线取归一后的 this.setting，diff 会把归一误判为未改，
      // 从而保留 storage 里的旧值（如 debugLog.enabled 字符串）。
      let rawSetting = null
      try { rawSetting = JSON.parse(storage.getItem('globalSetting')) } catch (e) { rawSetting = null }
      this._lastSavedSetting = rawSetting
        ? JSON.parse(JSON.stringify(rawSetting))
        : null
      this._standaloneReady = true
    },
    persistStandalone () {
      if (this.standalone && this._standaloneReady) this.changeVarible()
    },
    flushStandalone () {
      if (!this.standalone) return
      this.onSizeBlur()
      this.persistStandalone()
    },
    changeVarible () {
      const prev = this._lastSaved || null
      const savedPayload = {}
      // 保存瞬间重读最新配置：面板打开期间任务面板压缩开关等入口可能已写入 storage，
      // 只覆盖用户本次真正改动的叶子字段，其余保留最新值（见 util/globalPrefs.mergeSettingChanges）
      let latest = null
      try { latest = JSON.parse(storage.getItem('globalSetting')) } catch (e) { latest = null }
      const toSave = mergeSettingChanges(this._lastSavedSetting, this.setting, latest)
      storage.setItem('globalSetting', JSON.stringify(toSave))
      this._lastSavedSetting = this.setting
        ? JSON.parse(JSON.stringify(this.setting))
        : null
      // 合成树的格式图标初值缓存要跟着新默认失效，否则要等下次启动才生效
      invalidateDefaultOutputFormats()
      try {
        if (this.$root && this.$root.eventBus) {
          this.$root.eventBus.$emit('default-formats-changed')
        }
      } catch (eBus) { /* ignore */ }
      updateService.setUpdateEnabled(this.updateEnabled)
      this._lastSaved = JSON.parse(JSON.stringify(this.setting.options))
      if (!this.standalone) this.dialogFormVisible = false

      if (this.themeMode !== ThemeManager.getMode()) {
        this.applyThemeMode(this.themeMode)
      }

      // setting.language 可能是 'system' 哨兵，必须解析成真实 locale 再赋给 vue-i18n，
      // 否则会得到「无翻译」的空界面。
      const locale = resolveLocale(this.setting.language)
      if (this.$i18n.locale !== locale) {
        this.$i18n.locale = locale
      }

      // 帧率/循环是全局默认：变更后同步到所有项目，保持输出设置、列表摘要、
      // 延时预览三处一致。约定：单项目的帧率以全局默认为准，单独微调请用延时配置。
      const next = this.setting.options || {}
      if (prev && (prev.frameRate !== next.frameRate || prev.loop !== next.loop)) {
        if (this.standalone) {
          // 独立窗不持有主面板最新任务快照：不在这里写任务，交主面板收到 closed 时应用
          savedPayload.itemDefaults = { frameRate: next.frameRate, loop: next.loop }
        } else {
          this.$store.dispatch('editMultiOptions', {
            frameRate: next.frameRate,
            loop: next.loop
          })
        }
      }
      if (this.standalone) {
        this.$emit('saved', savedPayload)
      }
    }
  }
}
</script>

<style lang="scss">
@import "./globalSetting.scss";
</style>
