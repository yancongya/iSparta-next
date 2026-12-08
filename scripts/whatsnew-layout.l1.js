/**
 * L1：升级后 What's New 单屏的CEP铺满契约（纯 Node，不启浏览器）
 * 用法：node scripts/whatsnew-layout.l1.js
 *
 * 背景：CEP 面板仅 ~666px 宽，卡片 max-width:460px 居中会左右各留 ~100px，
 *       顶栏铺满而弹窗缩进，观感割裂。release notes 承诺「CEP 更新弹窗铺满面板」，
 *       同一口径已用于 IsUpdateDialog（.is-dialog.upd-dialog padding:6px + .upd-panel--full width:100%）。
 *       What's New 单屏须同样在 CEP 下去掉 460px 上限铺满，桌面端仍保持 460px 居中卡片。
 * 守卫：① 模板有 isCep → .own--cep 钩子；② CEP 规则去掉 max-width；
 *       ③ 桌面基线 max-width:460px 仍在；④ CEP padding 与 upd-dialog 同口径(6px)。
 *       ⑤ 纵向不裁切：卡片 max-height 封顶（不写死 height:100%），
 *          只有摘要列表滚动，主按钮与标题始终留在可视区内。
 */
const fs = require('fs')
const path = require('path')

const SRC = path.join(__dirname, '..', 'src', 'ui-next', 'onboarding', 'OnboardingWhatsNew.vue')
const raw = fs.readFileSync(SRC, 'utf8')

let passed = 0
let failed = 0
function ok (name, cond, detail) {
  if (cond) { passed++; console.log('  PASS', name) } else { failed++; console.log('  FAIL', name, detail == null ? '' : JSON.stringify(detail)) }
}

// 模板：<div class="own" :class="{ 'own--cep': isCep }">
ok('模板挂 isCep → own--cep 钩子', /class="own"[^>]*:class="\{[^}]*'own--cep'\s*:\s*isCep/.test(raw) || /'own--cep'\s*:\s*isCep/.test(raw))
// computed: isCep () { return hostAdapter.kind === 'cep' }
ok('isCep 基于 hostAdapter.kind', /isCep\s*\(\)\s*\{\s*return\s+hostAdapter\.kind === 'cep'/.test(raw))

// 桌面基线保留 460px
ok('桌面卡片 max-width:460px 基线保留', /\.own-card\s*\{[^}]*max-width:\s*460px/.test(raw))

// CEP 规则：.own--cep .own-card { max-width: none }
const cepCard = raw.match(/\.own--cep\s+\.own-card\s*\{([^}]*)\}/)
ok('CEP 规则 .own--cep .own-card 存在', !!cepCard)
ok('CEP 下去掉 max-width（none）', !!cepCard && /max-width:\s*none/.test(cepCard[1]))
ok('CEP 规则位于 compact 媒体查询之后（避免被覆盖）', (() => {
  const cepIdx = raw.indexOf('.own--cep {')
  const compactIdx = raw.indexOf('@media (max-width: $bp-compact)')
  return cepIdx > -1 && compactIdx > -1 && cepIdx > compactIdx
})())
// CEP padding 6px 与 upd-dialog 同口径
const cepRoot = raw.match(/\.own--cep\s*\{([^}]*)\}/)
ok('CEP 外层 padding:6px（对齐 upd-dialog）', !!cepRoot && /padding:\s*6px/.test(cepRoot[1]))

// 反向守卫：不能把整屏改成 display:none / 移除组件
ok('未把 Whats New 单屏整体隐藏', !/class="own"[^>]*v-show="false"/.test(raw) && !/\.own\s*\{[^}]*display:\s*none/.test(raw))

// CEP 纵向不裁切（AE 面板常只有 400 出头高，6 条摘要就把底部主按钮顶出可视区）：
// 卡片用 max-height 封顶而不是写死 height:100%，溢出的部分只让列表滚动，
// 标题 / 副标题 / 主按钮不参与压缩。判据抽成函数，负向对照复用同一套。
function clipViolations (css) {
  const violations = []
  const card = css.match(/\.own--cep\s+\.own-card\s*\{([^}]*)\}/)
  const list = css.match(/\.own--cep\s+\.own-list\s*\{([^}]*)\}/)
  const cta = css.match(/\.own--cep\s+\.own-cta\s*\{([^}]*)\}/)
  const head = css.match(/\.own--cep\s+\.own-head,\s*\n?\.own--cep\s+\.own-sub\s*\{([^}]*)\}/)
  if (!card) violations.push('缺 .own--cep .own-card 规则')
  else {
    if (/(^|[\s;])height:\s*100%/.test(card[1])) violations.push('卡片写死 height:100%（内容多时撑出可视区）')
    if (!/max-height:\s*100%/.test(card[1])) violations.push('卡片缺 max-height:100% 封顶')
  }
  if (!list) violations.push('缺 .own--cep .own-list 规则')
  else {
    if (!/flex:\s*1\s+1\s+auto/.test(list[1])) violations.push('列表不是可伸缩区域')
    if (!/overflow-y:\s*auto/.test(list[1])) violations.push('列表不滚动')
    if (!/min-height:\s*0/.test(list[1])) violations.push('列表缺 min-height:0（flex 子项不会收缩）')
  }
  if (!cta) violations.push('缺 .own--cep .own-cta 规则')
  else if (!/flex:\s*0\s+0\s+auto/.test(cta[1])) violations.push('主按钮会被压缩')
  if (!head) violations.push('缺 .own--cep .own-head/.own-sub 规则')
  else if (!/flex:\s*0\s+0\s+auto/.test(head[1])) violations.push('标题 / 副标题会被压缩')
  return violations
}
ok('CEP 纵向不裁切契约（max-height 封顶 + 只有列表滚动）', clipViolations(raw).length === 0, clipViolations(raw))

// 负向对照（内存变异）：换回旧的 height:100% 写法，同一套判据必须变红
const legacyCss = raw
  .replace(/\.own--cep\s+\.own-card\s*\{[^}]*\}/, '.own--cep .own-card { max-width: none; height: 100%; }')
  .replace(/\.own--cep\s+\.own-list\s*\{[^}]*\}/, '')
  .replace(/\.own--cep\s+\.own-cta\s*\{[^}]*\}/, '.own--cep .own-cta { margin-top: auto; }')
  .replace(/\.own--cep\s+\.own-head,\s*\n?\.own--cep\s+\.own-sub\s*\{[^}]*\}/, '')
const legacyViolations = clipViolations(legacyCss)
ok('负向对照：旧写法（height:100% + 无滚动区）被判红', legacyViolations.length > 0, legacyViolations)

console.log('\n' + passed + ' passed, ' + failed + ' failed')
process.exit(failed ? 1 : 0)
