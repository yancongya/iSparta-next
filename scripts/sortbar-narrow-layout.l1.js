// L1 回归：CEP 窄面板底栏出现成功/失败/运行统计后，右侧播放 + 键盘快捷键按钮必须仍在可视区内。
//
// 真机背景（2026-12-18，CEP 361px + 失败统计 ⊗1 + "输入的项目 1/8"）：
// 底栏所有项都是 flex:none，进度条又卡 min-width:60px → 内容宽 379 > 视口 361，
// 最右的键盘图标被整体挤出可视区（截图里直接消失）。
//
// 修法（sortBar.scss 窄屏段 + sortBar.vue 标签文本包一层 span）：
//  - 进度条可收缩到保底宽度（min-width 0 链），统计出现时先让出空间；
//  - 标签文字 span 省略号截断，极端场景（成功+失败+运行同时出现）优先省略文字；
//  - 动作按钮 margin-left:auto 兜底贴右不丢。
//
// 纯静态断言（Node 守卫不依赖浏览器）；真机布局已用 361px 真实浏览器量过（kbd 317–345 / 361）。
const assert = require('assert')
const fs = require('fs')
const path = require('path')

const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8')
const SCSS = read('../src/components/sortBar/sortBar.scss')
const VUE = read('../src/components/sortBar/sortBar.vue')

/** 抠出窄屏 CEP 底栏的规则块（html.is-cep .mod-bar { ... }，花括号配平） */
function narrowBarBlock (scss) {
  const start = scss.indexOf('html.is-cep .mod-bar {')
  if (start < 0) { return '' }
  const open = scss.indexOf('{', start)
  let depth = 0
  for (let i = open; i < scss.length; i++) {
    if (scss[i] === '{') { depth++ } else if (scss[i] === '}') {
      depth--
      if (depth === 0) { return scss.slice(open + 1, i) }
    }
  }
  return ''
}

/** 判据（纯函数，供正常源码与内存变异复用） */
function checkBarLayout (scss, vue) {
  const problems = []
  if (!/<span class="bar-label__txt">/.test(vue)) {
    problems.push('模板 bar-label 文本未包 .bar-label__txt（无法省略号截断，窄屏只能整块占位）')
  }
  if (!/\.bar-label__txt\s*\{[^}]*text-overflow:\s*ellipsis[^}]*\}/.test(scss) ||
      !/\.bar-label__txt\s*\{[^}]*overflow:\s*hidden[^}]*\}/.test(scss) ||
      !/\.bar-label__txt\s*\{[^}]*white-space:\s*nowrap[^}]*\}/.test(scss)) {
    problems.push('base .bar-label__txt 缺省略号三件套（overflow:hidden / white-space:nowrap / text-overflow:ellipsis）')
  }
  const block = narrowBarBlock(scss)
  if (!block) {
    problems.push('缺窄屏 CEP 底栏规则块（@media (max-width: $bp-wide) 下 html.is-cep .mod-bar）')
    return problems
  }
  if (!/\.bar-label\s*\{[^}]*flex:\s*0 1 auto/.test(block)) {
    problems.push('窄屏 .bar-label 未允许收缩（flex: 0 1 auto）')
  }
  if (!/\.bar-progress\s*\{[^}]*flex:\s*1 1 [^;}]+/.test(block) || !/\.bar-progress\s*\{[^}]*min-width:\s*[^;}]+/.test(block)) {
    problems.push('窄屏 .bar-progress 未给可收缩的 flex-basis 与 min-width 保底（否则要么挤出按钮要么缩没）')
  }
  if (!/\.bar-total\s*\{[^}]*min-width:\s*0/.test(block)) {
    problems.push('窄屏 .bar-total 仍卡 min-width:60px（旧溢出根因）')
  }
  if (!/\.bar-actions\s*\{[^}]*margin-left:\s*auto/.test(block)) {
    problems.push('窄屏 .bar-actions 缺 margin-left:auto 贴右兜底')
  }
  return problems
}

let passed = 0
let failed = 0
function t (name, fn) {
  try { fn(); passed++; console.log('ok - ' + name) } catch (e) { failed++; console.error('FAIL - ' + name + ': ' + (e && e.message || e)) }
}

t('模板：bar-label 文本包 .bar-label__txt', () => {
  assert(/<span class="bar-label">\s*<span class="bar-label__txt">\{\{ \$t\('inputItems'\) \}\}<\/span>/.test(VUE), '缺 .bar-label__txt 包裹')
})

t('样式：窄屏 CEP 底栏可收缩且不丢动作按钮', () => {
  const problems = checkBarLayout(SCSS, VUE)
  assert.deepStrictEqual(problems, [], problems.join('; '))
})

t('负向对照：改回旧写法（无窄屏规则块）后判据变红', () => {
  // 旧文件：只有 kbd panel 一条规则，没有可压缩规则
  const oldScss = SCSS.replace(/html\.is-cep \.mod-bar \{[\s\S]*?\n  \}/, '')
  assert.notStrictEqual(oldScss, SCSS, '变异未命中')
  const problems = checkBarLayout(oldScss, VUE)
  assert(problems.length > 0, '去掉窄屏规则后必须报问题')
  assert(problems.some((p) => /窄屏 CEP 底栏规则块|bar-progress/.test(p)), '应报窄屏规则缺失：' + problems.join('; '))
})

t('负向对照：删掉窄屏 .bar-progress 收缩规则后判据变红', () => {
  const block = narrowBarBlock(SCSS)
  const broken = block.replace(/\.bar-progress\s*\{[^}]*\}/, '')
  assert.notStrictEqual(broken, block, '变异未命中')
  const mutatedScss = SCSS.replace(block, broken)
  assert.notStrictEqual(mutatedScss, SCSS, '变异未写回')
  assert(checkBarLayout(mutatedScss, VUE).some((p) => /bar-progress/.test(p)), '删掉收缩规则后必须报 bar-progress')
})

console.log('\nsortbar-narrow-layout L1: ' + passed + ' passed / ' + failed + ' failed')
if (failed) { process.exitCode = 1 }
