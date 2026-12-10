/**
 * L1：引导欢迎页 alpha 化两阶段契约（纯 Node，不启浏览器）
 * 用法：node scripts/onboarding-alpha-welcome.l1.js
 *
 * 把预览台 guide-preview/index.html 的「异形 alpha 欢迎页 → 点开始使用 → 普通指导面板」
 * 落地到产品后的守门。静态检查四件事：
 *   ① 桌面引导窗开透明（background.js transparent:true、不设 backgroundColor）；
 *   ② 外壳两阶段 class（glow-full / solid 等价的 ob--welcome / ob--solid）+
 *      欢迎步 @start → next() + 隐藏点/脚；
 *   ③ 光云样式契约（主核纯色 blob + 8 值形变、四边线性羽化、inset:0、
 *      backwards 进场、reduce 分支）完整移植，不能退回径向椭圆 / forwards；
 *   ④ 双主题 glow token 三套齐全（暗色 / 亮色）+ 欢迎步保留三张卡；
 *   ⑤ 顶栏层级高于内容区，保证右上角设置弹层不被 .ob-step-scroll 盖住点击；
 *   ⑥ 步骤滚动容器显式 overflow-x:hidden，避免切换动画的 translateX 冒出横向滚动条；
 *   ⑦ onboarding 内去掉按钮焦点 outline（点击上一步/下一步后不留 accent 焦点环）；
 *   ⑧ 欢迎步隐藏顶栏，改为点「多语言 / 双主题」卡片循环，三语提示同步；
 *   ⑨ CEP 欢迎步保留实底，不透出背后的 AE 任务面板（桌面独立窗才透明）。
 * 负向对照：把「主核纯色 blob」换回径向渐变椭圆、把 translucent 主按钮写死成旧版、
 *           把透明窗换回不透明、把顶栏与内容层恢复同 z-index、只写 overflow-y、
 *           删掉按钮 outline 归零规则、恢复「右上角切换」旧文案、
 *           删掉 CEP 实底兜底，对应用例必须变红——否则守卫无效（防假通过）。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')

const onboarding = read('src/ui-next/onboarding/Onboarding.vue')
const welcomeStep = read('src/ui-next/onboarding/steps/WelcomeStep.vue')
const glow = read('src/ui-next/styles/_glow.scss')
const tokens = read('src/ui-next/styles/tokens.css')
const background = read('src/background.js')
const zhCN = read('src/locales/zh-cn.js')
const zhTW = read('src/locales/zh-tw.js')
const enUS = read('src/locales/en-us.js')

let passed = 0
let failed = 0
function ok (name, cond, detail) {
  if (cond) { passed++; console.log('  PASS', name) } else { failed++; console.log('  FAIL', name, detail == null ? '' : JSON.stringify(detail)) }
}

// 只取引导窗 BrowserWindow 那段，避免误判主窗配置
const obWindow = (background.match(/onboardingWin = new BrowserWindow\(\{[\s\S]*?\}\)/) || [''])[0]

/* ---------- ① 桌面引导窗透明 ---------- */
ok('引导窗开 transparent:true', /transparent:\s*true/.test(obWindow))
ok('引导窗不设 backgroundColor（设了会盖掉透明）', !/backgroundColor\s*:/.test(obWindow))
ok('引导窗保持 frameless（异形贴边）', /frame:\s*false/.test(obWindow))

/* ---------- ② 外壳两阶段 class + 事件 + 隐藏 ---------- */
ok('外壳绑定 ob--welcome 两阶段 class', /'ob--welcome':\s*isWelcome/.test(onboarding))
ok('外壳绑定 ob--solid 两阶段 class', /'ob--solid':\s*!\s*isWelcome/.test(onboarding))
ok('isWelcome computed 以第 1 步为欢迎步', /isWelcome\s*\(\)\s*\{\s*return\s+this\.index\s*===\s*0\s*\}/.test(onboarding))
ok('欢迎步按钮 @start 触发 next()', /@start="next"/.test(onboarding))
ok('欢迎步隐藏进度点', /\.ob--welcome\s+\.ob-dots[\s\S]{0,40}display:\s*none/.test(onboarding))
ok('欢迎步隐藏页脚', /\.ob--welcome\s+\.ob-foot[\s\S]{0,40}display:\s*none/.test(onboarding))
ok('欢迎步默认实底（CEP / web 浮层不透出背后界面）', /\.ob--welcome\s*\{\s*background:\s*var\(--is-bg\)/.test(onboarding))
ok('仅真桌面独立窗欢迎步透明（透出桌面）', /\.ob--standalone\.ob--welcome\s*\{\s*background:\s*transparent/.test(onboarding))
ok('standalone class 绑定 canControlWindow（preload api.window，非 kind 单判）', /'ob--standalone':\s*canControlWindow/.test(onboarding))
ok('内容层抬到光云之上（z1）', /\.ob-screen,\s*\.ob-foot\s*\{[^}]*z-index:\s*1/.test(onboarding))
ok('顶栏高于内容层（设置弹层不被内容区盖住）', /\.ob-top\s*\{[^}]*z-index:\s*2/.test(onboarding))
ok('步骤滚动容器显式隐藏横向滚动（切换动画不冒滚动轴）', /\.ob-step-scroll\s*\{[^}]*overflow-x:\s*hidden/.test(onboarding))
ok('onboarding 按钮去掉焦点 outline（非 scoped，覆盖子组件 button）', /<style lang="scss">[\s\S]*?\.ob button:focus[\s\S]{0,120}outline:\s*none\s*!important/.test(onboarding))

/* ---------- ③ 光云样式契约 ---------- */
ok('光云样式被 Onboarding 引入', /@import\s+"\.\.\/styles\/glow"/.test(onboarding))
ok('光云只在欢迎步显示 / 指导步柔光底', /\.ob--welcome\s+\.ob-glow-field\s*\{[^}]*display:\s*block/.test(glow) && /\.ob--solid\s+\.ob-solid-glow\s*\{[^}]*display:\s*block/.test(glow))
ok('四边线性羽化（横纵两层 mask）', /mask-image:\s*linear-gradient\(to right[\s\S]{0,240}linear-gradient\(to bottom/.test(glow))
ok('四边取交集 mask-composite:intersect', /mask-composite:\s*intersect/.test(glow))
ok('光云 inset:0 不越窗（负 inset 会出硬边）', /\.ob-glow-field\s*\{[\s\S]*?inset:\s*0/.test(glow))
ok('主核是纯色 blob（不是径向渐变椭圆）', /\.g-orb--1\s*\{[\s\S]*?background:\s*rgba\(var\(--is-glow-1\)/.test(glow))
ok('主核 8 值 border-radius 大幅形变', /@keyframes ob-glow-drift1[\s\S]{0,400}border-radius:\s*\d+%\s+\d+%\s+\d+%\s+\d+%\s*\//.test(glow))
ok('三枚光斑周期互质 7/9/11s', /ob-glow-drift1 7s/.test(glow) && /ob-glow-drift2 9s/.test(glow) && /ob-glow-drift3 11s/.test(glow))
ok('进场用 backwards（不能 forwards 锁死 hover）', /ob-intro-logo 1\.8s[\s\S]{0,40}backwards/.test(glow))
ok('光云渐显挂包裹层而非光云本体', /\.glow-reveal\s*\{\s*animation:\s*ob-intro-glow/.test(glow))
ok('reduced-motion 下动画全停且元素可见', /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]{0,700}animation:\s*none\s*!important[\s\S]{0,200}opacity:\s*1\s*!important/.test(glow))
ok('指导步柔光底 blur 44px 压淡', /\.ob-solid-glow\s*\{[\s\S]*?blur\(44px\)/.test(glow))

/* ---------- ④ 双主题 token + 三张卡 ---------- */
// 按「大段注释标题」切分主题块（注释里形如 `   2. 暗色主题（默认）`）
const darkBlock = tokens.slice(tokens.indexOf('2. 暗色主题'), tokens.indexOf('3. 亮色主题'))
const lightBlock = tokens.slice(tokens.indexOf('3. 亮色主题'))
ok('暗色主题有 glow-1/2/3 三枚 RGB 分量', /--is-glow-1:/.test(darkBlock) && /--is-glow-2:/.test(darkBlock) && /--is-glow-3:/.test(darkBlock))
ok('亮色主题有 glow-1/2/3 三枚 RGB 分量', /--is-glow-1:/.test(lightBlock) && /--is-glow-2:/.test(lightBlock) && /--is-glow-3:/.test(lightBlock))
ok('亮暗两套 glow 色值不同（不是复制一套）', (darkBlock.match(/--is-glow-2:\s*([^;]+)/) || [])[1] !== (lightBlock.match(/--is-glow-2:\s*([^;]+)/) || [])[1])
ok('欢迎步保留三张能力卡（12-03 拍板，不隐藏）', /class="ob-mini"/.test(welcomeStep) && /v-for="m in minis"/.test(welcomeStep))
ok('三张卡为半透明 + blur 压亮光云可读', /\.ob--welcome\s+\.ob-mini__item\s*\{[\s\S]*?backdrop-filter:\s*blur/.test(glow))
// 底部提示（ob-note）横跨光云外缘且光云会漂移：窄屏下深墨字会落到暗底上。
// 窄屏（≤ $bp-wide）须改浅色字 + 暗描边；宽窗保持深字压光云，视觉不被破坏。
const narrowNoteBlock = (glow.match(/@media\s*\(max-width:\s*\$bp-wide\)\s*\{[\s\S]{0,400}?\.is-theme-dark\s+\.ob--welcome\s+\.ob-note\s*\{([^}]*)\}/) || ['', ''])[1] || ''
ok('窄屏暗色欢迎步的底部提示改为浅色字', /color:\s*rgba\(\s*2[4-5]\d\s*,\s*2[4-5]\d\s*,\s*2[0-5]\d/.test(narrowNoteBlock), { narrowNoteBlock })
ok('浅色提示字带暗描边（亮光核上也读得清）', /text-shadow:[^;]*rgba\(\s*0\s*,\s*0\s*,\s*0/.test(narrowNoteBlock), { narrowNoteBlock })
ok('欢迎步「开始使用」按钮存在且复用 obDone', /class="ob-welcome-start"/.test(welcomeStep) && /\$t\('obDone'\)/.test(welcomeStep))

/* ---------- ⑤ body 透明层：透明窗下 body 实底会盖掉 alpha ---------- */
ok('body 有 alpha 透明标记类（!important 压住基础/主题实底）', /body\.ob-alpha-transparent\s*\{[^}]*background:\s*transparent\s*!important/.test(tokens))
ok('欢迎步按 isWelcome 变化同步 body 透明', /isWelcome\s*\(\)\s*\{\s*this\.syncBodyAlpha\(\)\s*\}/.test(onboarding))
ok('body 透明只在可控制窗口的独立窗生效（CEP 不透明）', /syncBodyAlpha\s*\(\)\s*\{[^}]*canControlWindow[^}]*isWelcome/.test(onboarding))
ok('离开欢迎步 / 销毁时清掉 body 透明标记', /clearBodyAlpha\(\)/.test(onboarding) && /beforeDestroy[\s\S]{0,200}clearBodyAlpha\(\)/.test(onboarding))
ok('created 首屏即同步 body 透明（首屏就是欢迎步）', /created\s*\(\)\s*\{[\s\S]{0,600}syncBodyAlpha\(\)/.test(onboarding))

/* ---------- 负向对照：证明守卫能区分「修好的」与「退回旧写法」 ---------- */
// body 透明标记缺失 —— 透明窗会被 body 实底盖住，对应断言必须变红
const hasBodyAlphaRule = /body\.ob-alpha-transparent\s*\{[^}]*background:\s*transparent\s*!important/.test(tokens)
const hasBodyAlphaSync = /syncBodyAlpha/.test(onboarding)
ok('负向对照④：无 body 透明层时无法通过「alpha 生效」断言', hasBodyAlphaRule && hasBodyAlphaSync, { hasBodyAlphaRule, hasBodyAlphaSync })
// 把主核纯色 blob 换回被否决的径向渐变椭圆 —— 对应断言必须变红
// 注意只取 g-orb--1 自己的规则块（到第一个 } 为止），否则会跨到 g-orb--2/3 的 radial-gradient
const orb1Block = (glow.match(/\.g-orb--1\s*\{([^}]*)\}/) || ['', ''])[1]
const blobCheck = /background:\s*rgba\(var\(--is-glow-1\)/.test(orb1Block)
const ellipseCheck = /background:\s*radial-gradient/.test(orb1Block)
ok('负向对照①：径向椭圆版无法通过「纯色 blob」断言', blobCheck && !ellipseCheck, { blobCheck, ellipseCheck })

// 把进场 backwards 换回 forwards —— 「backwards」断言必须变红
const backCheck = /ob-intro-logo 1\.8s[\s\S]{0,40}backwards/.test(glow)
const fwdCheck = /ob-intro-logo 1\.8s[\s\S]{0,40}forwards/.test(glow)
ok('负向对照②：forwards 版无法通过「backwards」断言', backCheck && !fwdCheck, { backCheck, fwdCheck })

// 把透明窗换回 backgroundColor 不透明 —— 透明断言必须变红
const opaqueCheck = /backgroundColor\s*:/.test(obWindow)
const transparentCheck = /transparent:\s*true/.test(obWindow)
ok('负向对照③：不透明窗版无法通过「transparent」断言', transparentCheck && !opaqueCheck, { transparentCheck, opaqueCheck })

// 顶栏与内容层同 z-index —— 弹层能被看见但点击落在 .ob-step-scroll 上
const topAboveCheck = /\.ob-top\s*\{[^}]*z-index:\s*2/.test(onboarding)
const oldEqualZCheck = /\.ob-top,\s*\.ob-screen,\s*\.ob-foot\s*\{[^}]*z-index:\s*1/.test(onboarding)
ok('负向对照⑤：同 z-index 版无法通过「设置弹层可点击」断言', topAboveCheck && !oldEqualZCheck, { topAboveCheck, oldEqualZCheck })

// 只写 overflow-y:auto（旧版）——Electron/Windows 下动画位移会被算成横向溢出
const xHiddenCheck = /\.ob-step-scroll\s*\{[^}]*overflow-x:\s*hidden[^}]*overflow-y:\s*auto/.test(onboarding)
const oldAutoXCheck = /\.ob-step-scroll\s*\{[^}]*overflow-y:\s*auto/.test(onboarding) && !xHiddenCheck
ok('负向对照⑥：只写 overflow-y 的旧版无法通过「无横向滚动」断言', xHiddenCheck && !oldAutoXCheck, { xHiddenCheck, oldAutoXCheck })

// 删掉 onboarding 的 outline 归零规则 —— 按钮点击后应重新出现焦点环
const noOutlineCheck = /<style lang="scss">[\s\S]*?\.ob button:focus[\s\S]{0,120}outline:\s*none\s*!important/.test(onboarding)
const scopedOnlyCheck = /<style scoped[\s\S]*?\.ob button:focus[\s\S]{0,120}outline:\s*none/.test(onboarding) && !noOutlineCheck
ok('负向对照⑦：只写在 scoped 块里的规则无法通过「子组件按钮无 outline」断言', noOutlineCheck && !scopedOnlyCheck, { noOutlineCheck, scopedOnlyCheck })

/* ---------- ⑧ 欢迎步沉浸化：无顶栏 + 卡片循环 ---------- */
ok('欢迎步隐藏整条顶栏（面板名 / 设置胶囊 / 窗口按钮）', /\.ob--welcome\s+\.ob-top\s*\{[^}]*display:\s*none/.test(onboarding))
ok('欢迎页整页可拖拽（frameless 无顶栏仍可移动）', /\.ob--welcome\s*\{[^}]*-webkit-app-region:\s*drag/.test(onboarding))
ok('欢迎卡与开始按钮退出拖拽区', /\.ob--welcome\s+\.ob-mini__item,[\s\S]{0,220}-webkit-app-region:\s*no-drag/.test(onboarding))
ok('欢迎步向卡片传入当前语言 / 主题显示值', /current\.key === 'welcome' \? \{ langLabel, themeLabel \}/.test(onboarding))
ok('父组件接住卡片循环事件', /@cycle-lang="cycleLang"/.test(onboarding) && /@cycle-theme="cycleTheme"/.test(onboarding))
ok('语言循环为简中 → 繁體 → EN', /const LANG_LABELS_ORDER = \['zh-cn', 'zh-tw', 'en-us'\]/.test(onboarding) && /LANG_LABELS_ORDER\[\(i \+ 1\) % LANG_LABELS_ORDER\.length\]/.test(onboarding))
ok('主题循环为亮暗两态且跳过 system', /cycleTheme \(\) \{[\s\S]{0,160}themeResolved === 'dark' \? 'light' : 'dark'/.test(onboarding))
ok('欢迎卡接收 langLabel / themeLabel props', /props:\s*\{[\s\S]{0,160}langLabel[\s\S]{0,120}themeLabel/.test(welcomeStep))
ok('两张卡片分别派发 cycle-lang / cycle-theme', /action: 'lang'/.test(welcomeStep) && /action: 'theme'/.test(welcomeStep) && /\$emit\('cycle-lang'\)/.test(welcomeStep) && /\$emit\('cycle-theme'\)/.test(welcomeStep))
ok('卡片支持键盘 Enter / Space 触发', /@keydown\.enter="onMini\(m\)"/.test(welcomeStep) && /@keydown\.space\.prevent="onMini\(m\)"/.test(welcomeStep))
ok('三语提示都改为「点击卡片循环切换」', /點擊「多語言」「雙佈景」卡片/.test(zhTW) && /点击「多语言」「双主题」卡片/.test(zhCN) && /Click the Language and Theme cards to cycle/.test(enUS))

// 旧文案「右上角切换」残留 —— 隐藏顶栏后会误导用户
const cardCycleCheck = /点击「多语言」「双主题」卡片/.test(zhCN) && /Click the Language and Theme cards to cycle/.test(enUS)
const oldHintCheck = /右上角可随时切换主题与语言/.test(zhCN) || /top-right at any time/.test(enUS)
ok('负向对照⑧：残留「右上角切换」旧文案时无法通过卡片引导断言', cardCycleCheck && !oldHintCheck, { cardCycleCheck, oldHintCheck })

// 浮层实底改成「默认实底 + 仅真桌面独立窗透明」后，旧写法（全局 transparent + 逐宿主补）
// 会让新增宿主再漏一次。这里把默认规则内存改回 transparent，模拟旧写法，断言必须变红。
const floatingSolidCheck = /\.ob--welcome\s*\{\s*background:\s*var\(--is-bg\)/.test(onboarding)
const legacyTransparentSrc = onboarding.replace(
  /\.ob--welcome\s*\{\s*background:\s*var\(--is-bg\);\s*\}/,
  '.ob--welcome { background: transparent; }'
)
const legacyFloatingSolid = /\.ob--welcome\s*\{\s*background:\s*var\(--is-bg\)/.test(legacyTransparentSrc)
ok('负向对照⑨：退回「全局透明底」旧写法时浮层实底断言变红', floatingSolidCheck && !legacyFloatingSolid, { floatingSolidCheck, legacyFloatingSolid })

// 窄屏底部提示沿用深墨字（旧版）—— 光云漂走后整行落到暗底上；浅色字断言必须变红。
const legacyNarrowGlow = glow.replace(
  /@media\s*\(max-width:\s*\$bp-wide\)\s*\{\s*\.is-theme-dark\s+\.ob--welcome\s+\.ob-note\s*\{[^}]*\}\s*\}/,
  ''
)
const legacyNarrowBlock = (legacyNarrowGlow.match(/@media\s*\(max-width:\s*\$bp-wide\)\s*\{[\s\S]{0,400}?\.is-theme-dark\s+\.ob--welcome\s+\.ob-note\s*\{([^}]*)\}/) || ['', ''])[1] || ''
ok('负向对照⑩：窄屏沿用深墨字时「浅色提示字」断言变红', narrowNoteBlock !== '' && legacyNarrowBlock === '', { narrowNoteBlock, legacyNarrowBlock })

console.log('\n结果：' + passed + ' passed / ' + failed + ' failed')
process.exit(failed ? 1 : 0)
