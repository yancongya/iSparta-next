/**
 * 任务列表搜索过滤的单一真相源。
 *
 * 列表渲染（projectList）与「全选」（store allSelect / 底栏勾选）必须用同一套
 * 判定：过滤后双击空白、点全选只能选中「当前可见」的任务，不能把被搜索隐藏
 * 的任务一起选上（那会让用户以为过滤失效，也会把没打算转换的任务跑掉）。
 *
 * 名称口径与任务条显示一致：合成名 → 文件任务名 → 输出名。
 */
export function taskMatchesFilter (item, keyword) {
  var kw = String(keyword == null ? '' : keyword).trim().toLowerCase()
  if (!kw) return true
  var b = (item && item.basic) || {}
  var name = String(b.compName || b.name || b.outputName || '')
  return name.toLowerCase().indexOf(kw) > -1
}

/** 过滤结果在 state.items 里的下标集合（全选按索引覆盖写选中态用）。 */
export function taskIndexesMatching (items, keyword) {
  var indexes = []
  ;(items || []).forEach(function (item, index) {
    if (taskMatchesFilter(item, keyword)) indexes.push(index)
  })
  return indexes
}

/**
 * 「全选」要写入的下标：有过滤词时只给当前可见项；没有过滤词返回 null，
 * 表示调用方走原有的 ALL_SELECTED 快路径（不动实现细节，避免语义漂移）。
 * 只有空白的搜索词按「无过滤」处理，与列表渲染一致。
 */
export function selectAllIndexes (items, keyword) {
  if (!String(keyword == null ? '' : keyword).trim()) return null
  return taskIndexesMatching(items, keyword)
}
