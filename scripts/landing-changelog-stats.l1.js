/**
 * L1：落地页版本记录的「功能 / 修复 / 文档」计数必须与界面语言无关
 * 用法：node scripts/landing-changelog-stats.l1.js
 *
 * 真实回归（v3.11.0 发版后发现）：英文模式只取 <!-- RELEASE_EN_START --> 摘要段，
 * 该段只有「## Update to …」+ 3–6 条摘要，没有 ### Features / ### Fixes / ### Docs
 * 这类分组标题，解析后条目全落在 other。统计格当时复用「按语言取的条目」，
 * 于是英文界面每个版本都是 FEATURES 0 / FIXES 0 / DOCS 0（中文正常）。
 *
 * 现在条目仍按语言取（英文看英文摘要），计数在摘要段解析不出分类时回退整篇正文
 * —— 同一次发版的中文正文有分组标题，条数不随语言变化。
 *
 * 断行为不盯实现：把 landing/main.js 里的解析 / 渲染函数原样取进 vm，
 * 喂同一份合成 release 正文，比较中英文的计数与条目；负向对照在内存里
 * 把统计改回取 pillSections（旧写法），确认 bug 版真的变红。
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ROOT = path.join(__dirname, '..')
const MAIN = fs.readFileSync(path.join(ROOT, 'landing', 'main.js'), 'utf8')

let passed = 0
const failures = []
function ok (name, fn) {
  try {
    fn()
    passed++
    console.log('  PASS ' + name)
  } catch (e) {
    failures.push(name + ': ' + e.message)
    console.log('  FAIL ' + name + '  ' + e.message)
  }
}

/** 从 main.js 里取出一个具名函数（按花括号配平，不依赖缩进）。 */
function grab (source, name) {
  const hit = new RegExp('function\\s+' + name + '\\s*\\(').exec(source)
  if (!hit) throw new Error('landing/main.js 里找不到函数 ' + name + '()')
  const open = source.indexOf('{', hit.index)
  let depth = 0
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++
    else if (source[i] === '}') {
      depth--
      if (!depth) return source.slice(hit.index, i + 1)
    }
  }
  throw new Error('函数 ' + name + '() 的花括号没有配平')
}

class El {
  constructor (tag) {
    this.tagName = tag
    this.children = []
    this.className = ''
    this.textContent = ''
    this.title = ''
    this.href = ''
    this.target = ''
    this.rel = ''
  }

  appendChild (child) {
    this.children.push(child)
    return child
  }

  setAttribute () {}
  addEventListener () {}
}

function fakeDocument (lang) {
  return {
    documentElement: { getAttribute: (name) => (name === 'lang' ? lang : null) },
    createElement: (tag) => new El(tag),
    createTextNode: (text) => ({ textContent: String(text) }),
    querySelector: () => null,
    getElementById: () => null
  }
}

const FUNCTIONS = [
  'fmtDate',
  'parseNotesSections',
  'pickPills',
  'tRel',
  'pickLangNotes',
  'RelStat',
  'RelDl',
  'RelPane'
]

/** 建一个只含解析 / 渲染函数的沙箱，返回 render(lang, notes) → { stats, pills }。 */
function makeSandbox (source) {
  const code = FUNCTIONS.map((name) => grab(source, name)).join('\n') +
    // RelPane 用 relReleases[0] 判断「当前版本」徽标，沙箱里补一个即可
    '\nvar relReleases = [{ tag: "v9.9.9" }];'
  return function render (lang, notes) {
    const ctx = { window: {}, document: fakeDocument(lang) }
    vm.createContext(ctx)
    vm.runInContext(code, ctx)
    ctx.__rel = {
      tag: 'v9.9.9',
      name: 'v9.9.9',
      publishedAt: '2026-12-01T00:00:00Z',
      htmlUrl: '',
      assets: {},
      notes: notes
    }
    const pane = vm.runInContext('RelPane(__rel)', ctx)
    const stats = pane.children.find((c) => c.className === 'rel-stats')
    const pills = pane.children.find((c) => c.className === 'rel-pills')
    return {
      stats: stats ? stats.children.map((c) => Number(c.children[1].textContent)) : null,
      pills: pills ? pills.children.map((c) => String(c.textContent)) : []
    }
  }
}

/** 合成正文：中文按 ### 新增 / ### 修复 / ### 文档 分组，英文只有摘要段（与真实 Release 同形）。 */
const NOTES = [
  '## 更新到 v9.9.9',
  '',
  '- 摘要一',
  '- 摘要二',
  '',
  '<details>',
  '<summary>详细说明</summary>',
  '',
  '### 新增',
  '',
  '- 甲功能 (abc1234)',
  '- 乙功能',
  '',
  '### 修复',
  '',
  '- 修复了崩溃',
  '',
  '### 文档',
  '',
  '- 补充使用说明',
  '',
  '</details>',
  '',
  '<!-- RELEASE_EN_START -->',
  '',
  '## Update to v9.9.9',
  '',
  '- Alpha feature shipped',
  '- Beta feature shipped',
  '- Fixed a crash',
  '',
  '<!-- RELEASE_EN_END -->'
].join('\n')

function equal (actual, expected, label) {
  const a = JSON.stringify(actual)
  const e = JSON.stringify(expected)
  if (a !== e) throw new Error(label + ' 期望 ' + e + '，实际 ' + a)
}

const render = makeSandbox(MAIN)

ok('中文模式统计格为 2 / 1 / 1', () => {
  equal(render('zh-CN', NOTES).stats, [2, 1, 1], 'zh 计数')
})

ok('英文模式统计格同为 2 / 1 / 1（不随语言变成 0）', () => {
  equal(render('en-US', NOTES).stats, [2, 1, 1], 'en 计数')
})

ok('条目仍按语言取：英文看英文摘要，中文看中文正文', () => {
  const en = render('en-US', NOTES).pills
  const zh = render('zh-CN', NOTES).pills
  if (!en.some((t) => t.indexOf('Alpha feature shipped') >= 0)) {
    throw new Error('英文条目没取到 RELEASE_EN 摘要段：' + JSON.stringify(en))
  }
  if (!zh.some((t) => t.indexOf('甲功能') >= 0)) {
    throw new Error('中文条目没取到正文分组：' + JSON.stringify(zh))
  }
  if (en.some((t) => /[\u4e00-\u9fa5]/.test(t))) {
    throw new Error('英文条目里混进了中文：' + JSON.stringify(en))
  }
})

ok('负向对照：统计复用按语言的条目时，英文三格恒为 0（旧写法必须变红）', () => {
  const buggy = MAIN.replace(
    /var\s+statSections\s*=[\s\S]*?parseNotesSections\(rel\.notes\);/,
    'var statSections = pillSections;'
  )
  if (buggy === MAIN) {
    throw new Error('负向对照没生效：main.js 里统计格的写法变了，请同步更新这段内存变异')
  }
  const renderBuggy = makeSandbox(buggy)
  equal(renderBuggy('en-US', NOTES).stats, [0, 0, 0], '旧写法 en 计数')
  // 中文本来就走整篇正文，旧写法下仍应是正确值 —— 证明变异只打中英文路径
  equal(renderBuggy('zh-CN', NOTES).stats, [2, 1, 1], '旧写法 zh 计数')
})

console.log('\nlanding-changelog-stats L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) {
  process.exitCode = 1
}
