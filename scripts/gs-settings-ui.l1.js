/**
 * L1：全局设置弹窗本轮改动守卫（纯 Node 源码级，无浏览器）
 * 用法：node scripts/gs-settings-ui.l1.js
 *
 * 覆盖：
 * A) 环境检查工具路径 bug 修复（带平台子目录）→ 见 toolchain-integrity.l1.js
 * B) 常规 Tab 端口配置：两端默认 + 立即生效 + 持久化
 * C) 标题栏布局切换：header-actions slot + allInOne + 独立持久化
 * D) 面板样式不挤：hint 有行高/换行约束、button 用专有类名
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
let passed = 0
let failed = 0
function ok (name, cond, detail) {
  if (cond) { passed++; console.log('  PASS', name) } else { failed++; console.log('  FAIL', name, detail == null ? '' : JSON.stringify(detail)) }
}
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

function run () {
  const gs = read('src/components/globalSetting/globalSetting.vue')
  const gsc = read('src/components/globalSetting/globalSetting.scss')
  const dialog = read('src/ui-next/components/ui/IsDialog.vue')
  const uiscss = read('src/ui-next/styles/ui.scss')
  const host = read('src/util/debugLogHost.js')
  const login = read('src/ui-next/log.js')
  const home = read('src/ui-next/views/Home.vue')
  const logPanel = read('src/ui-next/components/IsLogPanel.vue')

  // ---- B) 端口配置 ----
  ok('常规 tab 有端口输入', /debugLogPort/.test(gs) && /\$t\('debugPort'\)/.test(gs))
  ok('端口存 debugLog.port', /o\.debugLog, 'port'/.test(gs))
  ok('端口 change 触发立即生效', /@change="onDebugPortChange"/.test(gs))
  ok('端口改动后 disable+enable 重启', /onDebugPortChange[\s\S]{0,400}c\.disable\(\)[\s\S]{0,200}c\.enable\(\)/.test(gs))
  ok('两端默认端口不同', /this\.isCep \? CEP_DEBUG_LOG_PORT : DESKTOP_DEBUG_LOG_PORT/.test(gs))
  ok('host 端口单例可写', /setDebugLogPort/.test(host) && /hasConfiguredPort/.test(host))
  ok('log enable 前同步端口（已配置则不覆盖）', /hasConfiguredPort\(\)/.test(login) && /syncPortFromSetting/.test(login))
  ok('Home 自动开启保留 enabled 读取', /setting\.options\.debugLog\.enabled/.test(home))

  // 本地调试日志开关归类：开关 + 端口都在常规 tab，关于 tab 不再有开关
  const generalPane = (gs.match(/activeTab === 'general'[\s\S]*?<\/div><!-- \/常规 -->/) || [''])[0]
  const aboutPane = (gs.match(/activeTab === 'about'[\s\S]*?<\/div><!-- \/关于 -->/) || [''])[0]
  ok('调试日志开关在常规 tab', /debugToggle/.test(generalPane) && /debugPort/.test(generalPane))
  ok('关于 tab 不再有调试日志开关', !/debugToggle/.test(aboutPane))

  // 开关 + 端口 + 复制图标同一行：同处一个 gs-debug-row 容器内
  ok('开关/端口/复制图标同一行容器', /class="gs-debug-row"[\s\S]{0,500}is-switch[\s\S]{0,500}debugLogPort[\s\S]{0,500}gs-debug-copy/.test(generalPane))
  ok('统一一条说明（debugRowHint）', /debugRowHint/.test(generalPane))
  ok('常规 tab 不再分别显示旧两条说明', !/debugAutoStartTip/.test(generalPane) && !/debugPortHint'/.test(generalPane))
  ok('全局设置有复制图标按钮 + copyAgentPrompt', /class="gs-debug-copy"/.test(gs) && /@click="copyAgentPrompt"/.test(gs))
  ok('copyAgentPrompt 用 agentPrompt + copyText', /copyAgentPrompt \(\) \{[\s\S]{0,200}agentPrompt\([\s\S]{0,300}copyText\(/.test(gs))

  // 双提示回归守卫：v-tip（拟态气泡）本就替代原生 title，两者共存会原生/拟态同时弹。
  // 两处复制按钮只挂 v-tip + aria-label，禁止再出现 :title（原生 tooltip）。
  const gsCopyBtn = (gs.match(/<button[\s\S]{0,300}class="gs-debug-copy"[\s\S]{0,300}>/) || [''])[0]
  const lpCopyBtn = (logPanel.match(/<button[\s\S]{0,300}class="log__debug-copy"[\s\S]{0,300}>/) || [''])[0]
  ok('全局设置复制按钮用拟态 v-tip', /v-tip="\$t\('debugCopyPromptTip'\)"/.test(gsCopyBtn))
  ok('全局设置复制按钮无原生 title', !/:title=/.test(gsCopyBtn), gsCopyBtn)
  ok('日志面板复制按钮用拟态 v-tip', /v-tip="\$t\('debugCopyPromptTip'\)"/.test(lpCopyBtn))
  ok('日志面板复制按钮无原生 title', !/:title=/.test(lpCopyBtn), lpCopyBtn)

  // ---- C) 标题栏布局切换 ----
  ok('IsDialog 提供 header-actions slot', /\$slots\['header-actions'\]/.test(dialog))
  ok('IsDialog 渲染 header-actions 容器', /is-dialog__header-actions/.test(dialog))
  ok('全局设置使用 header-actions', /#header-actions/.test(gs))
  ok('布局切换按钮存在', /gs-layout-toggle/.test(gs) && /toggleGsAllInOne/.test(gs))
  ok('切换图标 grid/list 双态', /gsAllInOne \? 'grid' : 'list'/.test(gs))
  ok('全部一页隐藏分类选项，独立窗仅保留布局图标', /v-if="standalone \|\| !gsAllInOne" class="gs-tabs-bar"/.test(gs) && /<is-segmented\s+v-if="!gsAllInOne"\s+v-model="activeTab"/.test(gs) && /<settings-window-actions v-if="standalone"/.test(gs))
  ok('四个 pane 都带 allInOne 条件', (gs.match(/v-show="gsAllInOne \|\| activeTab ===/g) || []).length === 4)
  ok('布局独立持久化 key', /uiGlobalSettingAllInOne/.test(gs))
  ok('header-actions 样式靠右', /__header-actions/.test(uiscss) && /margin-left:\s*auto/.test(uiscss))

  // ---- D) 样式不挤：专有类名 + 间距约束 ----
  ok('布局按钮用专有类 gs-layout-toggle（不撞 is-tag/is-info）', /\.gs-layout-toggle/.test(gsc))
  ok('全部一页模式有段间分隔', /\.gs-pane \+ \.gs-pane/.test(gsc))
  ok('hint 有行高', /line-height:\s*1\.6/.test(gsc) || /line-height/.test(gsc))
  ok('弹窗固定高度仍在（不因切换跳动）', /height:\s*600px/.test(gsc))

  // ---- E) teleport 作用域：样式根必须含 .gs-dialog，否则 dialog 提到 body 后全失效 ----
  // IsDialog 默认 toBody=true，open() 把弹窗 append 到 document.body，
  // <section class="globalsetting"> 变空壳。样式根若只有 .globalsetting，
  // teleport 后 .globalsetting .xxx 全部失配 → 按钮白底方块、面板竖排挤成一团。
  ok('IsDialog 默认 toBody（弹窗会脱离原 DOM 树）', /toBody:\s*\{[\s\S]{0,120}default:\s*true/.test(dialog))
  ok('样式根选择器含 .gs-dialog（跟随 teleport 后的弹窗节点）', /^\.globalsetting,\s*\n?\.gs-dialog\s*\{/m.test(gsc))
  ok('CEP 窄面板选择器也用 .gs-dialog', /html\.is-cep \.gs-dialog \.gs-tabs-bar/.test(gsc))
  const rootSel = (gsc.match(/^\.globalsetting[^\n]*\{/m) || [''])[0]
  ok('样式根不是裸 .globalsetting 单选择器', !/^\.globalsetting\s*\{/m.test(gsc), rootSel)

  // ---- F) 工具栏按钮点击不留焦点环 ----
  // 点击后按钮保持 :focus，旧规则把 outline 换成 box-shadow(--is-focus)，
  // 视觉上就是一圈残留轮廓。状态表达交给 hover / is-off / 拖拽 is-over，不再画焦点环。
  const toolbarBtnBlock = (gsc.match(/\.gs-toolbar__btn\s*\{[\s\S]*?\n  \}/) || [''])[0]
  const focusRule = (toolbarBtnBlock.match(/&:focus(?:-visible)?[^{}]*\{[^}]*\}/g) || []).join(' ')
  const hasFocusRing = (rule) => /box-shadow\s*:/.test(rule) && !/box-shadow\s*:\s*none/.test(rule)
  ok('工具栏按钮 focus 不画焦点环', /outline:\s*none/.test(focusRule) && !hasFocusRing(focusRule), focusRule)
  const oldFocusRule = '&:focus, &:focus-visible { outline: none; box-shadow: var(--is-focus); }'
  ok('负向对照：旧 focus box-shadow 写法无法通过「无焦点环」断言', hasFocusRing(oldFocusRule), oldFocusRule)

  ok('toolbar active fill and off transparent', /background: var\(--is-active\)/.test(toolbarBtnBlock) && /&\.is-off\s*\{\s*background: transparent/.test(toolbarBtnBlock) && /:aria-pressed=/.test(gs))

  ok('standalone has its own normal-width layout and path groups', gsc.includes('@media (min-width: 520px)') && gsc.includes('html.is-cep .setwin--global .gs-dialog') && gs.includes('class=\"gs-path-field\"'))
  // ---- G) CEP 窄面板：压缩 tab 的窄控件不必「一项两行」 ----
  // 通用 CEP stack 是为语言/外观这类分段控件与整宽文案准备的；压缩 tab 的
  // 模式（两段）、压缩质量/抖动（80px 数字框）、开启压缩（checkbox）都是窄控件，
  // 统一 stack 会把整页撑成一列长条。这里断言它们被单独收回「左标签 / 右控件」。
  ok('压缩 tab 的模式/质量/抖动组带 gs-pair--compress', /class="gs-pair gs-pair--compress"/.test(gs))
  ok('压缩总开关注入 gs-item--inline', /<is-form-item class="gs-item--inline" :label="\$t\('compressionEnable'\)"/.test(gs))
  ok('CEP 通用 stack 仍在（其余整宽字段不受影响）',
    /\.gs-dialog \.is-form-item\s*\{\s*flex-direction:\s*column/.test(gsc))
  ok('CEP 压缩组恢复单行（cell row）',
    /\.gs-dialog \.gs-pair--compress \.gs-pair__cell\s*\{\s*flex-direction:\s*row/.test(gsc))
  ok('CEP 压缩组控件右缘对齐',
    /\.gs-dialog \.gs-pair--compress \.gs-pair__ctrl\s*\{[\s\S]{0,200}justify-content:\s*flex-end/.test(gsc))
  ok('CEP 压缩总开关恢复单行',
    /\.gs-dialog \.gs-item--inline\s*\{\s*flex-direction:\s*row/.test(gsc))
  ok('负向对照：去掉 gs-pair--compress 类则标记断言变红',
    !/class="gs-pair gs-pair--compress"/.test(gs.replace('gs-pair gs-pair--compress', 'gs-pair')))

  console.log('\n[gs-settings-ui] ' + passed + ' passed, ' + failed + ' failed')
  if (failed) process.exitCode = 1
}

try { run() } catch (e) { console.error(e); process.exitCode = 1 }
