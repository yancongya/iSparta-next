// L1 回归：合成序号（1-based compIndex）因工程增删 item 漂移后，导出 / 定位必须按合成名回退，
// 不能再直接抛 "composition not found at index N" 把整条任务标红。
//
// 真机背景（2026-12-18，CEP「蝴蝶」121 帧）：同一个合成 18:02 是 index 48，18:19 变成 49；
// 任务存的 compIndex=49 此时指向别的 item（非 CompItem）→ ispartaGetCompByIndex 返回 null
// → ispartaExportPngSequenceByIndex 报 "composition not found at index 49" → 转换中断。
//
// 覆盖：
//  - targets/cep/jsx/hostscript.jsx（单一源，dev 位 jsx 是 junction）
//      ispartaFindCompByIndex(index, compName) 带名校验 + 按名回退；
//      ispartaExportPngSequenceBySpec(index, compName, location) 导出入口；
//      ispartaRevealCompByIndex(index, compName) 定位同样回退；
//      导出结果带 resolvedIndex / resolvedName 供面板记录漂移。
//  - src/cep/comp-source.js
//      有合成名时走 BySpec；进度事件按「序号或名字」命中（JSX 回退后事件带真实序号）；
//      序号漂移时 warn 日志记录 storedCompIndex / resolvedCompIndex。
//
// 负向对照全部在内存里把源码改回旧写法，确认判据真的变红（不读 git show HEAD）。
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8')
const JSX = read('../targets/cep/jsx/hostscript.jsx')
const COMP_SOURCE = read('../src/cep/comp-source.js')

let passed = 0
let failed = 0
function t (name, fn) {
  try { fn(); passed++; console.log('ok - ' + name) } catch (e) { failed++; console.error('FAIL - ' + name + ': ' + (e && e.message || e)) }
}

function loadHost (source) {
  const ctx = {
    console,
    $: { os: 'Windows', writeln: function () {} },
    CompItem: function CompItem () {},
    FootageItem: function FootageItem () {},
    Folder: function Folder () {},
    File: function File () {},
    RQItemStatus: {},
    app: { project: { numItems: 0, item: function () { return null } } }
  }
  vm.createContext(ctx)
  vm.runInContext(source, ctx, { filename: 'hostscript.jsx' })
  return ctx
}

function makeProject (ctx, layout) {
  const items = [null]
  for (let i = 0; i < layout.length; i++) {
    const spec = layout[i]
    let obj
    if (spec.type === 'comp') {
      obj = new ctx.CompItem()
      obj.name = spec.name
      obj.width = 960
      obj.height = 960
      obj.openedInViewer = false
      obj.openInViewer = function () { obj.openedInViewer = true }
    } else {
      obj = new ctx.FootageItem()
      obj.name = spec.name
    }
    // 真机 AE 的 CompItem 没有可用的 .index（取值 undefined/JSON 后为 null）：
    // 序号必须靠工程 item 扫描（按 id）求出，这里不再注入假 .index 属性
    obj.id = 1000 + items.length
    items.push(obj)
  }
  ctx.app = { project: { numItems: items.length - 1, item: function (i) { return items[i] || null } } }
  return items
}

/** 复现真机工程：蝴蝶在 index 3，index 49 是 footage（非合成）→ 旧逻辑必报 index 49 找不到 */
function driftedLayout () {
  const layout = [
    { type: 'comp', name: 'Intro' },
    { type: 'comp', name: 'Outro' },
    { type: 'comp', name: '蝴蝶' }
  ]
  for (let i = 4; i <= 48; i++) { layout.push({ type: 'footage', name: 'clip' + i }) }
  layout.push({ type: 'footage', name: 'bg49' })
  return layout
}

function stubExport (ctx) {
  ctx.ispartaExportCompPngSequence = function (comp, loc) {
    return ctx.ispartaOk({ folder: loc, resolvedIndex: ctx.ispartaProjectIndexOf(comp), resolvedName: comp.name })
  }
}

function runSpec (ctx, idx, name, loc) {
  return JSON.parse(ctx.ispartaExportPngSequenceBySpec(idx, name, loc))
}

/** comp-source 静态判据（纯函数，供正常 / 变异两组输入复用） */
function checkCompSource (source) {
  const problems = []
  if (!/ispartaExportPngSequenceBySpec\(\s*' \+ idx \+ ',\s*' \+ JSON\.stringify\(name\)/.test(source)) {
    problems.push('未按「index + 合成名」调用 ispartaExportPngSequenceBySpec')
  }
  if (!/ispartaRevealCompByIndex\(\s*' \+ Number\(idx\) \+ ',\s*' \+ JSON\.stringify\(String\(name \|\| ''\)\)/.test(source)) {
    problems.push('openSource 定位未把合成名传给 ispartaRevealCompByIndex')
  }
  if (!/pNameHit/.test(source) || !/!pIdxHit\s*&&\s*!pNameHit/.test(source)) {
    problems.push('渲染进度事件过滤未按「序号或名字」命中（序号漂移后真实序号事件会被丢弃）')
  }
  if (!/resolvedIndex/.test(source) || !/storedCompIndex/.test(source)) {
    problems.push('未记录序号漂移 warn（storedCompIndex / resolvedCompIndex）')
  }
  return problems
}

function run () {
  // ---------- hostscript.jsx 行为 ----------
  t('序号命中且名字一致 → 直接用该 index（不误换合成）', () => {
    const ctx = loadHost(JSX)
    makeProject(ctx, driftedLayout())
    const c = ctx.ispartaFindCompByIndex(3, '蝴蝶')
    assert(c, '应返回合成')
    assert.strictEqual(ctx.ispartaProjectIndexOf(c), 3)
    assert.strictEqual(c.name, '蝴蝶')
  })

  t('序号命中同名合成多个时，优先 index 命中的那个（不跳到更早的同名）', () => {
    const ctx = loadHost(JSX)
    makeProject(ctx, [{ type: 'comp', name: 'Intro' }, { type: 'comp', name: '蝴蝶' }, { type: 'footage', name: 'x' }, { type: 'comp', name: '蝴蝶' }])
    const c = ctx.ispartaFindCompByIndex(4, '蝴蝶')
    assert(c, '应返回合成')
    assert.strictEqual(ctx.ispartaProjectIndexOf(c), 4, '应认 index 4 而不是 index 2')
  })

  t('旧语义保留：不传 compName 时仍只认 index', () => {
    const ctx = loadHost(JSX)
    const layout = driftedLayout()
    layout[48] = { type: 'comp', name: 'Other' }
    makeProject(ctx, layout)
    const c = ctx.ispartaFindCompByIndex(49)
    assert(c && ctx.ispartaProjectIndexOf(c) === 49 && c.name === 'Other', '无名字时应原样返回 index 49 的合成')
    assert.strictEqual(ctx.ispartaFindCompByIndex(999), null, '越界无名字应返回 null')
  })

  t('真机场景：index 49 指向 footage → BySpec 按名回退命中「蝴蝶」', () => {
    const ctx = loadHost(JSX)
    makeProject(ctx, driftedLayout())
    stubExport(ctx)
    const res = runSpec(ctx, 49, '蝴蝶', '/tmp/out')
    assert.strictEqual(res.ok, true, '必须成功而不是 composition not found')
    assert.strictEqual(res.resolvedName, '蝴蝶')
    assert.strictEqual(res.resolvedIndex, 3, '回退后应记录真实序号')
  })

  t('对照：旧入口 ispartaExportPngSequenceByIndex(49) 仍会报原错（确认根因一致）', () => {
    const ctx = loadHost(JSX)
    makeProject(ctx, driftedLayout())
    stubExport(ctx)
    const res = JSON.parse(ctx.ispartaExportPngSequenceByIndex(49, '/tmp/out'))
    assert.strictEqual(res.ok, false)
    assert(/composition not found at index 49/.test(res.error), '旧入口应复现真机报错：' + res.error)
  })

  t('序号漂移指向另一个合成 → 必须按名回退，绝不误渲 index 49 的合成', () => {
    const ctx = loadHost(JSX)
    const layout = driftedLayout()
    layout[48] = { type: 'comp', name: '别的合成' }
    makeProject(ctx, layout)
    stubExport(ctx)
    const res = runSpec(ctx, 49, '蝴蝶', '/tmp/out')
    assert.strictEqual(res.ok, true)
    assert.strictEqual(res.resolvedName, '蝴蝶', '不得渲染 index 49 的「别的合成」')
    assert.strictEqual(res.resolvedIndex, 3)
  })

  t('序号越界但合成名存在 → 仍按名回退', () => {
    const ctx = loadHost(JSX)
    makeProject(ctx, driftedLayout())
    stubExport(ctx)
    const res = runSpec(ctx, 999, '蝴蝶', '/tmp/out')
    assert.strictEqual(res.ok, true)
    assert.strictEqual(res.resolvedIndex, 3)
  })

  t('序号与名字都对不上 → 错误信息同时带名字与 index，便于排查', () => {
    const ctx = loadHost(JSX)
    makeProject(ctx, driftedLayout())
    stubExport(ctx)
    const res = runSpec(ctx, 49, '不存在的合成', '/tmp/out')
    assert.strictEqual(res.ok, false)
    assert(/不存在的合成/.test(res.error) && /49/.test(res.error), '错误信息应含名字与 index：' + res.error)
  })

  t('定位（openSource 入口）同样按名回退', () => {
    const ctx = loadHost(JSX)
    const items = makeProject(ctx, driftedLayout())
    const r = JSON.parse(ctx.ispartaRevealCompByIndex(49, '蝴蝶'))
    assert.strictEqual(r.ok, true, '定位应成功：' + JSON.stringify(r))
    assert.strictEqual(r.index, 3)
    assert.strictEqual(items[3].openedInViewer, true, '应打开回退命中的合成')
  })

  t('导出结果带 resolvedIndex / resolvedName（供面板记录漂移）', () => {
    const ctx = loadHost(JSX)
    makeProject(ctx, [{ type: 'comp', name: '蝴蝶' }])
    const items = ctx.app.project.item
    // 不 stub 导出：只校验导出函数返回体里含 resolvedIndex（静态断言，避免真渲染）
    assert(/resolvedIndex:\s*ispartaProjectIndexOf\(comp\)/.test(JSX), '导出结果缺 resolvedIndex 或仍用不存在的 comp.index')
    assert(!/resolvedIndex:\s*comp\.index/.test(JSX), 'CompItem 无 .index 属性，resolvedIndex 不能再直接读 comp.index')
    assert(/resolvedName:\s*comp\.name/.test(JSX), '导出结果缺 resolvedName')
    assert(items(1).name === '蝴蝶')
  })

  // ---------- 负向对照：hostscript 改回不按名回退 ----------
  t('负向对照：去掉按名回退后，真机场景重新变红', () => {
    // 旧写法等价：命中 index 就返回（不管名字），且无名字兜底
    let mutated = JSX.replace('if (!expected || it.name === expected) {', 'if (true) {')
    mutated = mutated.replace('return ispartaFindCompByName(expected);', 'return null;')
    assert.notStrictEqual(mutated, JSX, '变异未命中')
    assert.notStrictEqual(mutated, JSX.replace('if (!expected || it.name === expected) {', 'if (true) {'), '按名回退未变异')
    const ctx = loadHost(mutated)
    makeProject(ctx, driftedLayout())
    stubExport(ctx)
    let ok = null
    try { ok = runSpec(ctx, 49, '蝴蝶', '/tmp/out').ok } catch (e) { ok = false }
    assert.strictEqual(ok, false, '去掉按名回退后必须复现失败（否则判据无效）')
  })

  // ---------- comp-source.js（正常 + 变异） ----------
  t('comp-source：导出走 BySpec、定位传名、事件按名兜底、记录漂移', () => {
    const problems = checkCompSource(COMP_SOURCE)
    assert.deepStrictEqual(problems, [], problems.join('; '))
  })

  t('负向对照：把导出脚本改回只传 index 后判据变红', () => {
    const mutated = COMP_SOURCE.replace(
      /const script = isFinite\(idx\) && name[\s\S]*?'ispartaExportPngSequenceByIndex\(' \+ idx \+ ',' \+ JSON\.stringify\(location\) \+ '\)'/,
      "const script = isFinite(idx) ? 'ispartaExportPngSequenceByIndex(' + idx + ',' + JSON.stringify(location) + ')'"
    )
    assert.notStrictEqual(mutated, COMP_SOURCE, '变异未命中')
    assert(checkCompSource(mutated).some((p) => /BySpec/.test(p)), '改回旧脚本后必须报缺 BySpec')
  })

  t('负向对照：去掉事件名字兜底后判据变红', () => {
    const mutated = COMP_SOURCE.replace(/!pIdxHit && !pNameHit/g, '!pIdxHit')
    assert.notStrictEqual(mutated, COMP_SOURCE, '变异未命中')
    assert(checkCompSource(mutated).some((p) => /事件/.test(p)), '去掉名字兜底后必须报事件过滤问题')
  })

  console.log('\ncomp-index-fallback L1: ' + passed + ' passed / ' + failed + ' failed')
  if (failed) { process.exitCode = 1 }
}

run()
