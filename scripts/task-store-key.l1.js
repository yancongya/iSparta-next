/**
 * L1：任务列表 storage 键必须按宿主分（桌面 iSparta-item / CEP iSparta-item-cep）
 * 用法：node scripts/task-store-key.l1.js
 *
 * 背景（真机 bug：CEP 面板没打开合成时显示的是桌面端的任务）：
 *   桌面与 AE 面板共用同一份 storage 文件（~/.isparta-next/localstorage[-dev].json）。
 *   两端原先共写一个 `iSparta-item` 键，于是：
 *     ① 桌面导入的文件任务被 CEP 启动时一并恢复 → 面板凭空显示桌面的任务
 *        （而 host-env.supportsFileImport = !isCep，CEP 根本不支持文件导入）；
 *     ② 反过来 CEP 的 persistItems 会用「只剩 Comp 任务」的 state.items 整份覆盖
 *        该键 → 桌面的任务被清掉。
 *   同文件里 updateCheck.app / updateCheck.cep 早就是分键的（util/updatePrefs.js），
 *   任务列表是唯一没分的。
 *
 * 本脚本锁四件事：
 *   ① taskItemsKey() 存在且按宿主分键（CEP 判据与 updatePrefs.isCepHost 同源）
 *   ② persistItems / 恢复读取 / syncCompTasks 的设置恢复三处都走分键函数
 *   ③ CEP 首启迁移只搬 Comp 任务（不把桌面文件任务复制过去）
 *   ④ 宿主判定是惰性的（在函数内求值，不在模块顶层求值）
 * 负向对照全部在内存里变异，确认判据会红。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const STORE = 'src/store/index.js'
const PREFS = 'src/util/updatePrefs.js'

let passed = 0
const failures = []
function ok (name, verdict) {
  let reason = null
  try { reason = verdict() } catch (e) { reason = '抛错：' + (e && e.message) }
  if (reason == null) { passed++; console.log('  PASS ' + name) } else {
    failures.push(name + ': ' + reason)
    console.log('  FAIL ' + name + '  ' + reason)
    process.exitCode = 1
  }
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const store = read(STORE)
const prefs = read(PREFS)

/** 取某个函数定义的正文（按大括号配平；函数名必须精确，避免前缀误匹配） */
function bodyOf (source, name) {
  const start = source.search(new RegExp('^(?:[ \\t]*function\\s+' + name + '\\s*\\(|[ \\t]*const\\s+' + name + '\\s*=|[ \\t]*' + name + '\\s*\\(\\s*context\\s*,\\s*payload\\s*\\)\\s*\\{)', 'm'))
  if (start < 0) return null
  const open = source.indexOf('{', start)
  if (open < 0) return null
  let depth = 0
  for (let i = open; i < source.length; i++) {
    const c = source[i]
    if (c === '{') depth++
    else if (c === '}') { depth--; if (depth === 0) return source.slice(open, i + 1) }
  }
  return null
}

/* ---------- ① 分键函数本体 ---------- */

ok('taskItemsKey() 按宿主分键（CEP → iSparta-item-cep）', () => {
  const b = bodyOf(store, 'taskItemsKey')
  if (!b) return '找不到 taskItemsKey 函数'
  if (!/iSparta-item-cep/.test(b)) return '没有 CEP 专属键'
  if (!/return\s+'iSparta-item'/.test(b)) return '没有桌面回退键'
  if (!/isCep/.test(b)) return '没有宿主判定变量'
  return null
})

ok('CEP 判据与 updatePrefs.isCepHost 同源（__adobe_cep__ / ispartaCepBridge / cep.fs）', () => {
  const b = bodyOf(store, 'taskItemsKey')
  if (!b) return '找不到 taskItemsKey 函数'
  for (const sig of ['__adobe_cep__', 'ispartaCepBridge', 'window.cep']) {
    if (!b.includes(sig)) return 'taskItemsKey 缺少判据 ' + sig
  }
  const pb = bodyOf(prefs, 'isCepHost')
  if (!pb) return '找不到 updatePrefs.isCepHost（对照基准）'
  for (const sig of ['__adobe_cep__', 'ispartaCepBridge', 'window.cep']) {
    if (!pb.includes(sig)) return 'updatePrefs.isCepHost 缺少判据 ' + sig + '，两边判据需要对齐'
  }
  return null
})

ok('宿主判定是惰性的（在函数体内求值，不在模块顶层求值）', () => {
  const b = bodyOf(store, 'taskItemsKey')
  if (!b) return '找不到 taskItemsKey 函数'
  // 模块顶层求值的坏写法：var isCep = !!(...) 出现在函数体之外
  const topLevel = store.slice(0, store.indexOf('function taskItemsKey'))
  if (/^\s*var\s+isCep\s*=/m.test(topLevel)) return '宿主判定在模块顶层求值：CEP 桥晚于本模块 import 时会误判成桌面'
  return null
})

/* ---------- ② 三个读写点都走分键 ---------- */

ok('persistItems 写分键', () => {
  const b = bodyOf(store, 'persistItems')
  if (!b) return '找不到 persistItems（可能改名了，判据需同步）'
  if (/setItem\(\s*['"]iSparta-item['"]/.test(b)) return 'persistItems 仍写死旧键'
  if (!/setItem\(\s*taskItemsKey\(\)/.test(b)) return 'persistItems 没有调用 taskItemsKey()'
  return null
})

ok('启动恢复读分键（localData）', () => {
  if (!/var\s+localData\s*=\s*window\.storage\.getItem\(taskKey\)/.test(store)) {
    return '启动恢复没有读 taskKey（仍可能读死键）'
  }
  return null
})

ok('syncCompTasks 的设置恢复惰性走 taskItemsKey() 分键（而非死键）', () => {
  const b = bodyOf(store, 'syncCompTasks')
  if (!b) return '找不到 syncCompTasks 动作'
  if (/getItem\(\s*['"]iSparta-item['"]\s*\|\|/.test(b)) return 'syncCompTasks 仍读死键 iSparta-item'
  if (!/taskItemsKey\(\)/.test(b) || !/getItem\(\s*currentTaskKey\s*\)/.test(b)) {
    return 'syncCompTasks 没有惰性调用 taskItemsKey() 读本宿主键'
  }
  return null
})

ok('CEP 启动恢复跳过非 Comp 历史污染项，且 syncCompTasks 在 CEP 空合成时清空非 Comp 残留', () => {
  const vm = require('vm')
  const _ = require('lodash')
  const fnStart = store.indexOf('function taskItemsKey')
  const fnEnd = store.indexOf('const persistItems')
  const syncBody = bodyOf(store, 'syncCompTasks')
  if (fnStart < 0 || fnEnd < 0 || !syncBody) return '提取 store 片段失败'
  // 1) 静态检查：CEP 启动恢复不得放行任何历史任务（防止已污染的 iSparta-item-cep 把 cool.png 带出来）
  const restoreIdx = store.indexOf('var localData = window.storage.getItem(taskKey)')
  const restoreEnd = store.indexOf('if (!isError)', restoreIdx)
  const restoreHead = store.slice(restoreIdx, restoreEnd)
  if (!/if\s*\(\s*taskKey\s*!==\s*'iSparta-item'\s*\)\s*\{\s*return\s*\}/.test(restoreHead)) {
    return '启动恢复未拦截 CEP 非 Comp 历史污染项'
  }
  // 2) 行为检查：CEP 宿主下 syncCompTasks 读 iSparta-item-cep 且清掉非 Comp 残留
  const saved = {
    globalSetting: JSON.stringify({ options: {} }),
    'iSparta-item': JSON.stringify([{ basic: { type: 'Comp', projectPath: '/a.aep', compIndex: 1, compName: 'C1' }, options: { outputName: 'FROM_DESKTOP' } }]),
    'iSparta-item-cep': JSON.stringify([{ basic: { type: 'Comp', projectPath: '/a.aep', compIndex: 1, compName: 'C1' }, options: { outputName: 'FROM_CEP' } }])
  }
  const storage = { getItem: (k) => (Object.prototype.hasOwnProperty.call(saved, k) ? saved[k] : null) }
  const state = {
    items: [{ basic: { type: 'APNG', fileList: ['F:\\iSparta\\test\\apng\\cool.png'] }, options: {} }]
  }
  const ctx = vm.createContext({
    _,
    window: { __adobe_cep__: {}, storage },
    storage,
    state,
    persistItems: () => {},
    buildInitialOutputName: (n) => n,
    resolveOutputPath: () => ''
  })
  vm.runInContext(store.slice(fnStart, fnEnd) + '\nthis.sync = (function(){ return function syncCompTasks(context, payload) ' + syncBody + ' })()', ctx)
  ctx.sync({ rootState: state }, { items: [] })
  if (state.items.length !== 0) return 'CEP 无合成时 syncCompTasks 未清空残留非 Comp 任务，剩余 ' + state.items.length + ' 条'
  ctx.sync({ rootState: state }, {
    items: [{ basic: { type: 'Comp', projectPath: '/a.aep', compIndex: 1, compName: 'C1' }, options: { outputName: 'C1' } }]
  })
  if (!state.items[0] || state.items[0].options.outputName !== 'FROM_CEP') {
    return 'syncCompTasks 未从 iSparta-item-cep 恢复设置'
  }
  return null
})

/* ---------- ③ 迁移只搬 Comp ---------- */

ok('CEP 首启迁移只搬 Comp 任务（不复制桌面的文件任务）', () => {
  const idx = store.indexOf('var taskKey = taskItemsKey()')
  if (idx < 0) return '找不到 taskKey 初始化 / 迁移块'
  const block = store.slice(idx, store.indexOf('var localData', idx))
  if (!/iSparta-item-cep|taskKey !== 'iSparta-item'/.test(block) && !/taskKey !== 'iSparta-item'/.test(block)) {
    return '迁移块没有分键前提'
  }
  if (!/type\s*===\s*'Comp'/.test(block)) return '迁移没有按 Comp 过滤，会把桌面文件任务搬进 CEP 键'
  return null
})

/* ---------- 负向对照：内存变异，同一判据必须变红 ---------- */

ok('负向对照①：persistItems 写回死键 → 写分键判据变红', () => {
  const b = bodyOf(store, 'persistItems')
  if (!b) return '找不到 persistItems，无法变异'
  const mutated = store.replace(b, b.replace(/setItem\(\s*taskItemsKey\(\)/, "setItem('iSparta-item')"))
  if (mutated === store) return '变异未命中'
  const mb = bodyOf(mutated, 'persistItems')
  return (mb && /setItem\(\s*['"]iSparta-item['"]/.test(mb)) ? null : '写回死键后仍被判通过'
})

ok('负向对照②：taskItemsKey 恒返回桌面键 → 分键判据变红', () => {
  const b = bodyOf(store, 'taskItemsKey')
  if (!b) return '找不到 taskItemsKey，无法变异'
  const mutated = store.replace(b, "{ return 'iSparta-item' }")
  if (mutated === store) return '变异未命中'
  const mb = bodyOf(mutated, 'taskItemsKey')
  return (mb && /iSparta-item-cep/.test(mb)) ? '恒返回桌面键后仍被判通过' : null
})

ok('负向对照③：迁移去掉 Comp 过滤 → 迁移判据变红', () => {
  const idx = store.indexOf('var taskKey = taskItemsKey()')
  if (idx < 0) return '找不到迁移块，无法变异'
  const end = store.indexOf('var localData', idx)
  const block = store.slice(idx, end)
  const mutatedBlock = block.replace(/var\s+migratedComps\s*=\s*_\.filter\([\s\S]*?\)\n/, 'var migratedComps = JSON.parse(legacyTaskRaw || "[]")\n')
  if (mutatedBlock === block) return '变异未命中：没找到 Comp 过滤行'
  const mutated = store.slice(0, idx) + mutatedBlock + store.slice(end)
  const mb = mutated.slice(mutated.indexOf('var taskKey = taskItemsKey()'), mutated.indexOf('var localData'))
  return /type\s*===\s*'Comp'/.test(mb) ? '去掉过滤后仍被判通过' : null
})

ok('负向对照④：syncCompTasks 读回死键 → 恢复判据变红', () => {
  const b = bodyOf(store, 'syncCompTasks')
  if (!b) return '找不到 syncCompTasks，无法变异'
  const mutated = store.replace(b, b.replace(/getItem\(\s*currentTaskKey\s*\)/, "getItem('iSparta-item')"))
  if (mutated === store) return '变异未命中'
  const mb = bodyOf(mutated, 'syncCompTasks')
  return (mb && /getItem\(\s*['"]iSparta-item['"]/.test(mb)) ? null : '读回死键后仍被判通过'
})

console.log('\ntask-store-key L1: ' + passed + ' passed / ' + failures.length + ' failed')
if (failures.length) { process.exitCode = 1 }
