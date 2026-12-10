// Focused regression checks for the CEP directory menu without loading Vue or AE.
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const source = fs.readFileSync(path.join(__dirname, '../src/components/projectList/menu.js'), 'utf8')
  .replace(/^import .*$/gm, '')
  .replace(/^export default rightMenu$/m, 'globalThis.testApi = { resolveOutDir, openOsDir }')
const calls = []
const errors = []
const context = {
  window: {
    ispartaCS: {
      evalScript: (script) => {
        calls.push(script)
        return Promise.resolve('true')
      }
    }
  },
  notice: { error: (...args) => errors.push(args) },
  ipc: { invoke: (...args) => { calls.push(args); return Promise.resolve('') } },
  console,
  require: () => { throw new Error('directory open must not launch a child process') },
  setTimeout
}
vm.runInNewContext(source, context, { filename: 'menu.js' })
const { resolveOutDir, openOsDir } = context.testApi
assert.strictEqual(resolveOutDir({ outputPath: 'D:\\renders\\final', projectPath: 'C:\\a.aep' }), 'D:\\renders\\final')
assert.strictEqual(resolveOutDir({ projectPath: 'C:\\work\\a.aep', compName: 'wrong-folder' }), 'C:\\work')

async function main () {
  openOsDir('C:\\用户\\a #1?\\输出')
  assert.strictEqual(calls[0], 'new Folder("C:\\\\用户\\\\a #1?\\\\输出").execute()')

  context.window.ispartaCS.evalScript = () => Promise.resolve('false')
  openOsDir('/Users/name/missing')
  await Promise.resolve()
  await Promise.resolve()
  assert.strictEqual(errors.length, 1)

  const electronCalls = []
  context.window.ispartaCS = undefined
  context.navigator = { userAgent: 'Electron' }
  context.ipc.invoke = (...args) => { electronCalls.push(args); return Promise.resolve('') }
  openOsDir('/Users/name/output')
  assert.deepStrictEqual(electronCalls[0], ['shell:openPath', '/Users/name/output'])

  // 任务条 UI 微调（§8）静态守卫：桌面/CEP 共用同一份源码
  const vue = fs.readFileSync(path.join(__dirname, '../src/components/projectList/projectList.vue'), 'utf8')
  const scss = fs.readFileSync(path.join(__dirname, '../src/components/projectList/projectList.scss'), 'utf8')
  assert(!/is-tag v-if="showOutPath"/.test(vue), '类型胶囊必须删除')
  assert(/class="item-headrow"/.test(vue) && /class="item-proc is-ellipsis"/.test(vue), '标题+路径同行、状态独立第二行')
  assert(/\$t\('statePending'\)/.test(vue), '状态空态须固定文案占位')
  // F4 状态行高度稳定性：.item-proc 无 v-if 始终渲染 + min-height 占位，四态切换卡片不跳高度。
  // mock 实测 5 卡 pending→done 全 105→105、item-proc 恒 15px；锁死 CSS/模板契约防回归。
  assert(/class="item-proc is-ellipsis"[\s\S]{0,260}>\s*\{\{\s*\(project\.process/.test(vue) &&
    !/item-proc[^>]*v-if/.test(vue),
    'F4: 状态行 item-proc 须始终渲染（无 v-if），仅文案随状态切换')
  assert(/\.item-proc \{[\s\S]*?min-height: 15px/.test(scss),
    'F4: 状态行须 min-height:15px 占位（空态/进行中/完成/失败切态卡片不跳高度）')
  assert(/<is-icon name="eye" size="sm" \/><\/button>/.test(vue), '预览入口图标须为 eye')
  assert(/isAnimatedSingle\(project\).*thumb__badge--fmt/s.test(vue), '动图封面须显示格式角标')
  assert(/&__badge--fmt \{[\s\S]*?background: rgba\(0, 0, 0, 0\.66\)[\s\S]*?color: #fff/.test(scss), '格式角标须深色底白字、不按格式上强调色')
  assert(/openFolder \(e\)/.test(vue) && /e\.ctrlKey \|\| e\.metaKey/.test(vue) && /@click="openFolder\(\$event\)"/.test(vue),
    '导入按钮须为单按钮 + Ctrl/⌘ 修饰键分流（目录/文件），跨平台一致')
  assert(/\.side__btns \.iconbtn \{[\s\S]*?border-color: transparent[\s\S]*?background: transparent/.test(scss), '任务条按钮须去框')

  // B7 短列表空白交互：单击取消 / 双击全选 / 框选 / 外层兜底转发 + 两层 min-height 契约。
  // mock 实测 9/9：.mod-list 占满滚动区、按钮下空白命中 .mod-list、单击取消、双击全选、
  // 框选命中 3/5、样式失效（.mod-list 不占满）时外层 .ib-main__list 转发单击取消仍生效。
  const home = fs.readFileSync(path.join(__dirname, '../src/ui-next/views/Home.vue'), 'utf8')
  assert(/onBlankClick \(e\)/.test(vue) && /dispatch\('noneSelect'\)/.test(vue), 'B7: 单击空白须取消全部选中')
  assert(/onBlankDblclick \(e\)/.test(vue) && /dispatch\('allSelect'\)/.test(vue), 'B7: 双击空白须全选')
  assert(/onListMouseDown \(e\)/.test(vue) && /dispatch\('setMultiSelected'/.test(vue), 'B7: 空白拖拽框选须按索引集合写选中态')
  assert(/bindHostBlankEvents \(\)/.test(vue) && /host\.addEventListener\('click', this\._onHostBlankClick\)/.test(vue) &&
    /host\.addEventListener\('dblclick', this\._onHostBlankDblclick\)/.test(vue),
    'B7: 外层壳须绑定 click/dblclick 转发兜底（样式失效时仍可取消/全选）')
  assert(/outOfList[\s\S]{0,600}!t\.closest\('\.mod-list'\)/.test(vue), 'B7: 外层转发须排除列表内事件避免重复触发')
  // 合成树与任务列表共用 .ib-main__list：树内事件必须归树处理。缺这条排除时，
  // 双击树行会冒泡到 projectList 的外层 dblclick → allSelect（全选所有任务）。
  // 用假元素把 outOfList 真正跑一遍，再对「删掉 .mod-ct 排除」的版本做负向对照。
  const outOfListBody = (vue.match(/var outOfList = function \(e\) \{([\s\S]*?)\n {6}\}/) || [])[1]
  assert(outOfListBody, 'B7: 外层转发的 outOfList 必须可被抽取（行为检查用）')
  const makeOutOfList = (body) => new Function('e', body)
  const fakeEl = (cls, parent) => ({
    cls,
    parent,
    closest (sel) {
      let n = this
      while (n) {
        if (n.cls.split(/\s+/).indexOf(sel.replace(/^\./, '')) >= 0) return n
        n = n.parent
      }
      return null
    }
  })
  const host = fakeEl('ib-main__list')
  const treeRow = fakeEl('mod-ct__txt', fakeEl('mod-ct__row', fakeEl('mod-ct', host)))
  const listItem = fakeEl('item', fakeEl('mod-list', host))
  const realBlank = fakeEl('ib-main__list')
  const outOfList = makeOutOfList(outOfListBody)
  assert.strictEqual(outOfList({ target: treeRow }), false, 'B7: 合成树内的事件不能判成列表空白（否则双击树行会 allSelect）')
  assert.strictEqual(outOfList({ target: listItem }), false, 'B7: 列表内事件不能判成空白')
  assert.strictEqual(outOfList({ target: realBlank }), true, 'B7: 真空白仍须转发')
  const brokenOutOfList = makeOutOfList(
    outOfListBody.replace(/if \(t\.closest\('\.mod-ct'\)\) return false\s*/, '')
  )
  assert.strictEqual(brokenOutOfList({ target: treeRow }), true,
    '负向对照失效：删掉 .mod-ct 排除后树行仍被判成空白，说明断言没抓住该 bug')
  // 合成树名字的手势契约：hover 下划线、单击设置、双击定位（单击延后消歧）
  const compTree = fs.readFileSync(path.join(__dirname, '../src/components/compTree/compTree.vue'), 'utf8')
  assert(/@click\.stop="onNameClick\(node\)"[\s\S]{0,80}@dblclick\.stop="onNameDblclick\(node\)"/.test(compTree),
    'B7: 名字须自己吃掉单击/双击，避免冒泡到整行双击（设置）与空白双击（全选）')
  assert(/\.mod-ct__txt:hover \{[\s\S]{0,40}text-decoration: underline/.test(compTree),
    'B7: 名字 hover 须给下划线')
  const nameClick = (compTree.match(/onNameClick \(node\) \{([\s\S]*?)\n {4}\},/) || [])[1] || ''
  const nameDblclick = (compTree.match(/onNameDblclick \(node\) \{([\s\S]*?)\n {4}\},/) || [])[1] || ''
  assert(/setTimeout\([\s\S]{0,200}openConfigure\(node\)/.test(nameClick),
    'B7: 单击名字须打开该合成的输出设置')
  assert(/clearNameClickTimer\(\)[\s\S]{0,80}locateComp\(node\)/.test(nameDblclick),
    'B7: 双击名字须先撤销待执行的单击，再定位合成')
  assert(/\.mod-list \{[\s\S]{0,120}min-height: 100%/.test(scss), 'B7: .mod-list 基础 min-height:100% 承接短列表空白')
  assert(/\.ib-main__list > \* \{[\s\S]{0,80}min-height: 0/.test(home) &&
    /\.ib-main__list > \.mod-list \{[\s\S]{0,80}min-height: 100%/.test(home),
    'B7: 壳层 min-height:0 后须显式恢复 .mod-list 的 100%（短列表空白不被壳层吞掉）')
  for (const f of ['zh-cn', 'zh-tw', 'en-us']) {
    const loc = fs.readFileSync(path.join(__dirname, '../src/locales/' + f + '.js'), 'utf8')
    assert(/"openFile"/.test(loc) && /"importImageFilter"/.test(loc) && /"statePending"/.test(loc) && /"openFolderHint"/.test(loc), f + ' 缺 UI 文案 key')
  }
  // 搜索过滤下的「全选」：双击空白 / 底栏全选 / Ctrl+A 只能选中当前可见任务。
  // 判定与列表渲染共用 src/util/task-filter.js（单一真相源），这里做行为级回归。
  const filterSrc = fs.readFileSync(path.join(__dirname, '../src/util/task-filter.js'), 'utf8')
    .replace(/^export /gm, '')
  const filterContext = {}
  vm.runInNewContext(
    filterSrc + '\n;globalThis.filterApi = { taskMatchesFilter, taskIndexesMatching, selectAllIndexes }',
    filterContext,
    { filename: 'task-filter.js' }
  )
  const { selectAllIndexes } = filterContext.filterApi
  const tasks = [
    { basic: { compName: '主视觉_Banner_1920x1080' } },
    { basic: { name: 'Loading_循环动效' } },
    { basic: { outputName: 'UI_图标序列' } },
    { basic: { compName: '转场_粒子' } },
    {}
  ]
  // vm 里创建的数组原型属于另一个 realm，先转成本 realm 数组再比较
  const sel = function (kw) {
    const r = selectAllIndexes(tasks, kw)
    return r === null ? null : Array.from(r)
  }
  assert.deepStrictEqual(sel(''), null, '无过滤词须返回 null（走 ALL_SELECTED）')
  assert.deepStrictEqual(sel('   '), null, '空白过滤词等同于无过滤')
  assert.deepStrictEqual(sel('banner'), [0], '过滤后只给可见项下标')
  assert.deepStrictEqual(sel('图标'), [2], 'outputName 也参与匹配')
  assert.deepStrictEqual(sel('不存在的名字'), [], '零命中返回空集（全选后没有任何勾选）')

  // 负向对照：把判定改回「忽略关键字」，上面的行为断言必须变红。
  const brokenMatch = filterSrc.replace('if (!kw) return true', 'return true')
  const brokenContext = {}
  vm.runInNewContext(
    brokenMatch + '\n;globalThis.filterApi = { selectAllIndexes }',
    brokenContext,
    { filename: 'task-filter.broken.js' }
  )
  assert.throws(
    () => assert.deepStrictEqual(
      Array.from(brokenContext.filterApi.selectAllIndexes(tasks, 'banner') || []),
      [0]
    ),
    /Expected values to be strictly deep-equal|but/i,
    '负向对照失效：忽略关键字的实现没有被断言抓住'
  )
  // 负向对照 2：去掉「无过滤返回 null」快路径，会被误判成过滤全选。
  const brokenEmpty = filterSrc.replace('if (!String(keyword == null ? \'\' : keyword).trim()) return null', '')
  const brokenEmptyContext = {}
  vm.runInNewContext(
    brokenEmpty + '\n;globalThis.filterApi = { selectAllIndexes }',
    brokenEmptyContext,
    { filename: 'task-filter.broken2.js' }
  )
  assert.throws(
    () => assert.deepStrictEqual(brokenEmptyContext.filterApi.selectAllIndexes(tasks, ''), null),
    /Expected values to be strictly deep-equal|but/i,
    '负向对照失效：无过滤快路径缺失没有被断言抓住'
  )

  // 单一真相源：store 用 util 判定，列表过滤词住 store（不在组件里留第二份）
  const storeSrc = fs.readFileSync(path.join(__dirname, '../src/store/index.js'), 'utf8')
  assert(/selectAllIndexes\(context\.state\.items, context\.state\.filterKeyword\)/.test(storeSrc),
    'store allSelect 须按过滤后的可见项取下标')
  assert(/getterVisibleItems\(\)[\s\S]{0,220}taskMatchesFilter/.test(storeSrc),
    '列表渲染与全选须共用 taskMatchesFilter 判定')
  const sortBar = fs.readFileSync(path.join(__dirname, '../src/components/sortBar/sortBar.vue'), 'utf8')
  assert(/filterKeyword: \{[\s\S]{0,120}this\.\$store\.state\.filterKeyword/.test(vue),
    'projectList 过滤词须读写 store（避免与全选判定分叉）')
  assert(/getterVisibleItems/.test(sortBar) && /allChecked \(\)[\s\S]{0,160}visibleItems/.test(sortBar),
    '底栏勾选态须按可见项计算（过滤时全选后仍显示已全选）')

  console.log('projectList menu + task UI L1 OK')
}

main().catch((error) => { console.error(error); process.exitCode = 1 })
