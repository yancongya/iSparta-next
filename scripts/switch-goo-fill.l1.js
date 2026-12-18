/**
 * L1：开关「融球」激活态守卫（纯 Node 源码级，无浏览器）
 * 用法：node scripts/switch-goo-fill.l1.js
 *
 * 需求：通用设置等处的开关在启用时要有填充，且填充是融球感的异形轮廓（不是整条胶囊变色）。
 * 实现契约：
 *  - IsSwitch 在 .is-switch 内挂 SVG 滤镜（feGaussianBlur + feColorMatrix 拉 alpha 阈值）
 *    与多颗 accent 色块（.is-switch__goo > .is-switch__blob--*），每实例独立 filter id；
 *  - ui.scss 里关闭态色块缩回左侧，.is-on 时 goo 显形、色块复位粘连，旋钮滑到右侧；
 *  - 尺寸保持 36×20 / 旋钮 14px（不改布局），role=switch 语义保留，prefers-reduced-motion 关闭过渡。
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
const rawSwitch = read('src/ui-next/components/ui/IsSwitch.vue')
const rawScss = read('src/ui-next/styles/ui.scss')
const gs = read('src/components/globalSetting/globalSetting.vue')

// 只取 .is-switch 起、到 prefers-reduced-motion 块结束的片段，避免误吃同文件其他规则
function switchScssBlock (css) {
  const start = css.indexOf('.is-switch {')
  if (start < 0) return ''
  const tail = css.slice(start)
  const end = tail.indexOf('@media (prefers-reduced-motion: reduce)')
  return end >= 0 ? tail.slice(0, end + 240) : tail.slice(0, 4000)
}

function check (sw, scss) {
  const block = switchScssBlock(scss)
  const res = {}
  res.keepsSwitchSemantics = /role="switch"/.test(sw) && /:aria-checked="String\(checked\)"/.test(sw)
  res.keepsSize = /width:\s*36px;/.test(block) && /height:\s*20px;/.test(block)
  res.hasSvgGooFilter = /<filter\s+:id="gooId"/.test(sw) &&
    /feGaussianBlur/.test(sw) && /feColorMatrix/.test(sw) &&
    /values="[^"]*0 0 0 (?:1[0-9]|[2-9][0-9]) -\d+"/.test(sw)
  res.perInstanceFilterId = /gooId:\s*'is-switch-goo-'\s*\+\s*\(\+\+gooSeed\)/.test(sw)
  res.bindsFilterUrl = /filter:\s*'url\(#'\s*\+\s*gooId\s*\+\s*'\)'/.test(sw)
  const blobs = (sw.match(/is-switch__blob--/g) || []).length
  res.multipleBlobs = blobs >= 5
  res.gooLayer = /class="is-switch__goo"/.test(sw) && /class="is-switch__knob"/.test(sw)
  res.gooHiddenWhenOff = /&__goo\s*\{[\s\S]*?opacity:\s*0;/.test(block)
  res.gooShownWhenOn = /&\.is-on\s*\{[\s\S]*?\.is-switch__goo\s*\{\s*opacity:\s*1;/.test(block)
  res.blobsRetractOff = /&:not\(\.is-on\)\s*\{[\s\S]*?\.is-switch__blob--pool\s*\{[^}]*transform:/.test(block)
  res.blobsRestoredOn = /&\.is-on\s*\{[\s\S]*?\.is-switch__knob\s*\{[\s\S]*?transform:\s*translateX\(16px\)/.test(block)
  res.knobUsesBlockDisplay = /&__knob\s*\{[\s\S]*?width:\s*14px;[\s\S]*?height:\s*14px;/.test(block) &&
    /&__knob\s*\{[\s\S]*?margin-left:\s*3px;/.test(block)
  res.reducedMotion = /@media \(prefers-reduced-motion: reduce\)\s*\{[\s\S]{0,180}\.is-switch__blob[\s\S]{0,80}transition:\s*none;/.test(scss)
  res.usedInGlobalSetting = (gs.match(/<is-switch\b/g) || []).length >= 4
  return res
}

function negate (obj) {
  return Object.keys(obj).filter((k) => !obj[k])
}

function run () {
  const good = check(rawSwitch, rawScss)
  const required = [
    'keepsSwitchSemantics', 'keepsSize', 'hasSvgGooFilter', 'perInstanceFilterId',
    'bindsFilterUrl', 'multipleBlobs', 'gooLayer', 'gooHiddenWhenOff', 'gooShownWhenOn',
    'blobsRetractOff', 'blobsRestoredOn', 'knobUsesBlockDisplay', 'reducedMotion', 'usedInGlobalSetting'
  ]
  required.forEach((k) => ok(k, good[k] === true))

  // ---- 负向对照（内存变异，不改磁盘） ----
  // 1) 去掉 alpha 阈值矩阵 → 不成立
  const noMatrix = rawSwitch.replace(/<feColorMatrix[\s\S]*?\/>/, '')
  ok('负向对照：去掉 feColorMatrix 阈值后滤镜契约失败',
    negate(check(noMatrix, rawScss)).includes('hasSvgGooFilter'))
  // 2) 不绑定 url(#id) filter → 失败
  const noBind = rawSwitch.replace(/:style="\{ filter: 'url\(#' \+ gooId \+ '\)' \}"/, '')
  ok('负向对照：去掉 filter url 绑定后契约失败',
    negate(check(noBind, rawScss)).includes('bindsFilterUrl'))
  // 3) 关闭态不再隐藏 goo → 失败
  const noHide = rawScss.replace(/(&__goo \{[\s\S]*?)opacity: 0;/, '$1opacity: 1;')
  ok('负向对照：关闭态不隐藏 goo 时断言变红',
    negate(check(rawSwitch, noHide)).includes('gooHiddenWhenOff'))
  // 4) 删掉少量减弱动效块 → 失败
  const noMotion = rawScss.replace(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/, '')
  ok('负向对照：删掉 reduced-motion 块后断言变红',
    negate(check(rawSwitch, noMotion)).includes('reducedMotion'))
  // 5) 尺寸被改坏 → 失败
  const badSize = rawScss.replace(/width:\s*36px;/, 'width: 40px;')
  ok('负向对照：开关宽度变化时尺寸断言变红',
    negate(check(rawSwitch, badSize)).includes('keepsSize'))

  console.log('\n[switch-goo-fill] ' + passed + ' passed, ' + failed + ' failed')
  if (failed) process.exitCode = 1
}

run()
