/**
 * 落地页 mockup 单一来源守卫（L1，纯静态）
 *
 * 背景：首页 04「AFTER EFFECTS」原来是一份手写 HTML/CSS 复刻的 CEP 面板
 * （141 条 .cep-* 规则 + 200 行交互脚本），和 dev 弹窗里的真应用是两套东西，
 * 每次改 UI 都要同步两份、且永远慢一拍。现改为：demo 构建一次产出
 * landing/demo（桌面）与 landing/demo-cep（CEP），首页 hero / 04 / dev 弹窗
 * 三处全部引用静态产物，UI 只维护 src/ 一份。
 *
 * 覆盖：① 构建脚本同时产出两端；② CEP demo 走独立模板、不引 /lib 桥；
 *      ③ 首页 04 只留 iframe；④ 首页/样式/脚本里不再有手写复刻残留；
 *      ⑤ dev 弹窗不再硬编码 :8082；⑥ 应用侧补了 demo 就绪/外观同步。
 * 负向对照：在内存里把当前实现改回旧写法（手写标记 / 8082 地址 / .cep-* 样式 /
 *          旧 mock 门控）喂给同一批判据，必须变红——否则守卫无效（防假通过）。
 *          刻意不用 `git show HEAD:`：修复一入库 HEAD 就变了，对照会静默失效。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '')

let passed = 0
let failed = 0
function ok (name, cond, extra) {
  if (cond) { passed++; console.log('  ✓ ' + name) } else { failed++; console.log('  ✗ ' + name + (extra ? '  ' + JSON.stringify(extra) : '')) }
}

const pkg = JSON.parse(read('package.json'))
const uiService = read('scripts/dev/ui-service.js')
const vueConfig = read('vue.config.js')
const demoHtml = read('src/cep/index.demo.html')
const cepIndex = read('src/cep/index.html')
const index = read('landing/index.html')
const css = stripComments(read('landing/styles.css'))
const mainJs = read('landing/main.js')
const devJs = read('landing/dev/dev.js')
const cepMain = read('src/cep/main.js')
const mockup = read('src/cep/mockup.js')

console.log('\n[landing-demo-single-source]')

/* ① 构建：一条命令产出两份产物 */
const buildDemo = pkg.scripts['landing:build-demo'] || ''
ok('landing:build-demo 同时构建桌面与 CEP 两份',
  /landing-demo/.test(buildDemo) && /--cep/.test(buildDemo) && (buildDemo.match(/landing-demo/g) || []).length >= 2,
  buildDemo)
ok('保留单端构建入口（桌面 / CEP 可单独跑）',
  !!pkg.scripts['landing:build-demo:desktop'] && !!pkg.scripts['landing:build-demo:cep'])
ok('ui-service 支持 --cep 并转为 BUILD_TARGET',
  /args\.cep/.test(uiService) && /BUILD_TARGET\s*=\s*'cep'/.test(uiService))
ok('ui-service 不把 --cep 透传给 vue-cli',
  /rawArgs/.test(uiService) && /filter\(/.test(uiService))

/* ② 产物目录与模板 */
ok('CEP demo 输出到 landing/demo-cep',
  /landing\/demo-cep/.test(vueConfig) && /outputDir/.test(vueConfig))
ok('CEP demo 用独立模板（无 /lib 桥外链）',
  /index\.demo\.html/.test(vueConfig) &&
  !/['"]\/lib\//.test(demoHtml) &&
  /['"]\/lib\//.test(cepIndex))
ok('生产 CEP 仍输出 targets/cep/ui 且文件名稳定',
  /targets\/cep\/ui/.test(vueConfig) && /filenameHashing\s*=\s*false/.test(vueConfig))
ok('落地页 demo 目录不入库', /\/landing\/demo-cep\//.test(read('.gitignore')))

/* ③ 首页 04 只剩 iframe */
const aeSection = index.slice(index.indexOf('04 · AFTER EFFECTS'), index.indexOf('05 · WEB UI'))
ok('04 区块用 demo-cep iframe',
  /<iframe/.test(aeSection) && /data-src="demo-cep\/index\.html\?mock=1&embed=landing"/.test(aeSection))
ok('04 区块不再有手写面板结构',
  !/cep-item/.test(aeSection) && !/cep-rail/.test(aeSection) && !/cep-tree/.test(aeSection))
ok('hero 仍指向桌面 demo',
  /frame\.src = "demo\/index\.html\?lang="/.test(mainJs))

/* ④ 样式 / 脚本里不再有复刻残留 */
ok('styles.css 不再有 .cep-* 选择器', !/\.cep-/.test(css))
ok('main.js 不再驱动手写面板', !/setupAeStage/.test(mainJs) && !/cep-item/.test(mainJs))
ok('main.js 负责 iframe 装载与外观同步',
  /setupAePanelFrame/.test(mainJs) && /isparta-demo-cep-ready/.test(mainJs) &&
  /isparta-demo-appearance/.test(mainJs))
ok('04 面板有懒加载（进入视口才挂）',
  /IntersectionObserver/.test(mainJs) && /rootMargin/.test(mainJs))

/* ⑤ dev 弹窗两端都走静态产物 */
ok('dev 弹窗 CEP tab 指向 ../demo-cep 静态产物（带 mock=1）',
  /\.\.\/demo-cep\/index\.html/.test(devJs) && /mock:\s*'1'/.test(devJs))
ok('dev 弹窗不再依赖 8082 dev server',
  !/:8082/.test(devJs) && !/:8082/.test(read('landing/dev/index.html')))

/* ⑤b 先引导、后双 tab：首发带 guide=1，收到回信号才解除引导态 */
const devCss = read('landing/dev/dev.css')
ok('弹窗首屏带 guide=1（先走引导，不直接进面板）',
  /guide:\s*'1'/.test(devJs) && /\.\.\/demo\/index\.html/.test(devJs))
ok('引导期间隐藏并禁用双 tab', /is-guiding/.test(devCss) && /\.dev-modal\.is-guiding \.dev-modal__tabs/.test(devCss) &&
  /t\.disabled = on/.test(devJs))
ok('收到 isparta-demo-guide-done 才露出面板', /isparta-demo-guide-done/.test(devJs) && /setGuiding\(false\)/.test(devJs))
ok('CEP 端不带 guide（引导只演一遍）', !/demo-cep\/index\.html'[^)]*guide/.test(devJs))
// 负向对照：把 guide 参数从首发 URL 里抹掉，上面「先引导」断言必须变红
const noGuideJs = devJs.replace(/guide:\s*'1'/g, "guide: '0'")
ok('负向对照⑤：抹掉首发 guide 后无法通过「先引导」断言',
  /guide:\s*'1'/.test(devJs) && !/guide:\s*'1'/.test(noGuideJs))

/* ⑥ 应用侧配合 */
ok('CEP 入口在 demo 构建里回报就绪并接受外观消息',
  /isparta-demo-cep-ready/.test(cepMain) && /isparta-demo-appearance/.test(cepMain) &&
  /VUE_APP_LANDING_DEMO/.test(cepMain))
ok('mockup 门控允许落地页 demo 构建（仍要求 ?mock=1）',
  /VUE_APP_LANDING_DEMO === '1'/.test(mockup) && /mock\|mockup\)=1/.test(mockup))
ok('mockup 的控制台提示不污染生产 demo',
  /NODE_ENV === 'development'[\s\S]{0,120}console\.info/.test(mockup))

/* ---------- 负向对照：在内存里把当前实现改回旧写法，同一批判定必须判红 ----------
   刻意不用 `git show HEAD:` 取旧实现：修复一入库，HEAD 就变成修复后代码，
   对照会静默失效（本仓 4 支老守卫就是这么坏掉的，见 AGENTS §9）。 */
const devHtml = read('landing/dev/index.html')

// 判据与上面的正向断言共用，避免出现「断言通过了、对照却验的是别的东西」
const hasManualPanel = (html) => {
  const start = html.indexOf('04 · AFTER EFFECTS')
  const end = html.indexOf('05 · WEB UI')
  if (start < 0 || end <= start) { return false }
  return /cep-item|cep-rail|cep-tree/.test(html.slice(start, end))
}
const hasHardcodedDev = (s) => /:8082/.test(s)
const hasCepSelectors = (cssText) => /\.cep-/.test(stripComments(cssText))
const mockGateAllowsDemo = (s) => /VUE_APP_LANDING_DEMO === '1'/.test(s) && /mock\|mockup\)=1/.test(s)

// ① 旧 04 区块是手写面板结构：往当前 iframe 段里塞一段旧标记
const aeIframeAt = index.indexOf('<iframe', index.indexOf('04 · AFTER EFFECTS'))
const mutatedIndex = aeIframeAt > 0
  ? index.slice(0, aeIframeAt) + '<div class="cep-item"></div>' + index.slice(aeIframeAt)
  : index
ok('负向对照①：塞回手写面板标记后无法通过「无复刻残留」断言',
  !hasManualPanel(index) && hasManualPanel(mutatedIndex),
  { 当前: hasManualPanel(index), 变异后: hasManualPanel(mutatedIndex) })

// ② 旧 dev 弹窗直连本地 8082 dev server
const mutatedDevJs = devJs.replace('../demo-cep/index.html', 'http://127.0.0.1:8082/?mock=1')
ok('负向对照②：dev 换回 8082 dev server 后无法通过「不依赖 dev server」断言',
  !hasHardcodedDev(devJs) && !hasHardcodedDev(devHtml) && hasHardcodedDev(mutatedDevJs),
  { 变异命中: mutatedDevJs !== devJs })

// ③ 旧样式是整块 .cep-* 复刻
const mutatedCss = css + '\n.cep-panel { color: red }'
ok('负向对照③：追加 .cep-* 样式块后无法通过「无复刻样式」断言',
  !hasCepSelectors(css) && hasCepSelectors(mutatedCss))

// ④ 旧 mock 门控不认落地页 demo 构建标志
const mutatedMockup = mockup.replace(/VUE_APP_LANDING_DEMO === '1'/g, 'false')
ok('负向对照④：抹掉 demo 构建标志后无法通过「允许 demo 构建」断言',
  mockGateAllowsDemo(mockup) && !mockGateAllowsDemo(mutatedMockup),
  { 变异命中: mutatedMockup !== mockup })

console.log('\n结果：' + passed + ' passed / ' + failed + ' failed')
if (failed) process.exitCode = 1
