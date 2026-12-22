/**
 * 落地页 hero mock 加载契约（用户 11-26 反馈：加载卡顿、开始时左右两侧空白）
 * 根因：占位截图 1200x900（4:3）与 mock iframe 1440x900（16:10）比例不一致，
 * object-fit:contain 在宽屏舞台两侧各空 ~8%；iframe ready 后 visibility 硬切，观感像卡顿。
 * 现方案：首屏不再放静态占位图，舞台用 CSS 变量固定 1440/900，iframe 按同尺寸创建并等比缩放，
 * ready 后淡入。本守卫锁住「无占位图 + 比例同源 + 淡入过渡 + 尺寸取自同一变量」四条，防换图回退。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8')
const html = read('landing/index.html')
const css = read('landing/styles.css')
const main = read('landing/main.js')

let passed = 0
let failed = 0
function ok (name, cond) {
  if (cond) { passed++; console.log('  PASS', name) } else { failed++; console.log('  FAIL', name) }
}

const heroShot = (html.match(/<div class="hero-shot"[\s\S]*?<\/div>/) || [''])[0]

// 1) 首屏直接由 mock iframe 铺满：不能再挂静态占位图，也不能再保留 hero 专用宽幅图
ok('hero 舞台不再放静态占位图', !!heroShot && !/<img\b/.test(heroShot))
ok('hero 铺满层存在', /<div class="hero-demo" id="hero-demo">/.test(heroShot))
ok('不再保留 hero 专用占位图文件',
  !fs.existsSync(path.join(ROOT, 'landing/assets/shots/desktop-workspace-hd-wide.webp')))

// 2) 舞台比例与 iframe 设计尺寸同源：都取 .hero-shot 上的 1440/900 变量
const shotRule = (css.match(/\.hero-shot\s*\{[^}]*\}/) || [''])[0]
ok('舞台声明设计宽 1440', /--hero-demo-width:\s*1440/.test(shotRule))
ok('舞台声明设计高 900', /--hero-demo-height:\s*900/.test(shotRule))
ok('舞台按变量固定宽高比', /aspect-ratio:\s*var\(--hero-demo-width\)\s*\/\s*var\(--hero-demo-height\)/.test(shotRule))
ok('iframe 尺寸取自舞台变量',
  /getPropertyValue\("--hero-demo-width"\)/.test(main) &&
  /getPropertyValue\("--hero-demo-height"\)/.test(main) &&
  /frame\.width\s*=\s*designWidth/.test(main) &&
  /frame\.height\s*=\s*designHeight/.test(main))
ok('不再从占位图读取尺寸', !/previousElementSibling/.test(main))

// 3) mock 就绪淡入，不硬切
ok('mock 层初始隐藏且透明', /\.hero-demo\s*\{[^}]*visibility:\s*hidden[^}]*opacity:\s*0/.test(css))
ok('mock 层带 opacity 过渡', /\.hero-demo\s*\{[^}]*transition:\s*opacity/.test(css))
ok('就绪态可见且不透明', /\.hero-demo--ready\s*\{[^}]*visibility:\s*visible[^}]*opacity:\s*1/.test(css))
ok('收到 ready 消息后才加就绪类', /classList\.add\("hero-demo--ready"\)/.test(main) &&
  /event\.data\s*!==\s*"isparta-demo-ready"/.test(main))

// 4) 宽屏下舞台宽度覆盖，但设计尺寸仍来自同一对变量
ok('宽屏舞台宽度覆盖', /@media\s*\(min-width:\s*1050px\)[\s\S]*?\.hero-stage\s*\{[^}]*width:\s*min\(1280px/.test(css))

const promoVideo = (html.match(/<video controls playsinline[^>]*>/) || [''])[0]
const promoSource = (promoVideo.match(/\sdata-src="([^"]+)"/) || [])[1]
ok('promo uses the same stage, with no initial media request',
  /<div class="hero-promo" id="hero-promo" hidden>/.test(html) &&
  !!promoSource && /\spreload="none"/.test(promoVideo) && !/\ssrc=/.test(promoVideo))
ok('promo has a deployable media source', !!promoSource &&
  (/^https:\/\//.test(promoSource) || fs.existsSync(path.join(ROOT, 'landing', promoSource))))
ok('both promo buttons use the same player',
  (html.match(/aria-controls="hero-promo"/g) || []).length === 2 &&
  /setupHeroPromo\(setupHeroPresentation\(heroDemo\.sendProgress\)\)/.test(main))

const promoPoster = (promoVideo.match(/\sposter="([^"]+)"/) || [])[1]
ok('landing keeps its promo poster and deep link',
  !!promoPoster && fs.existsSync(path.join(ROOT, 'landing', promoPoster)) &&
  main.includes('window.location.hash === "#promo"') &&
  main.includes('setVideoMode(true, false)'))

const readmes = ['README.md', 'README.en.md'].map(file => fs.readFileSync(path.join(ROOT, file), 'utf8'))
const videoAssets = readmes.map(readme => (readme.match(/^https:\/\/github\.com\/user-attachments\/assets\/[0-9a-f-]{36}\r?$/m) || [''])[0].trim())
ok('both READMEs keep their screenshot and play the same native video',
  videoAssets[0] && videoAssets[0] === videoAssets[1] &&
  readmes.every((readme, i) =>
    readme.includes('src="docs/screenshots/desktop-workspace-hd.webp"') &&
    readme.indexOf('desktop-workspace-hd.webp') < readme.indexOf(videoAssets[i]) &&
    !readme.includes('src="landing/assets/isparta-promo-poster.webp"')))

console.log('\nlanding-hero L1: ' + passed + ' passed, ' + failed + ' failed')
process.exit(failed ? 1 : 0)
