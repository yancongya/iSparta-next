/** Task settings draft: selected tasks are copied from the live main store. The
 * secondary CEP renderer never edits the persistent task store or runs processor. */
import { resolveOutputPath } from './outputPath'

const copy = value => JSON.parse(JSON.stringify(value))
const optionKeys = ['frameRate', 'frameRemap', 'loop', 'outputName', 'outputFormat', 'preserveBitDepth', 'quality', 'palette', 'seqDirTemplate', 'suffixEnabled', 'sizeLimit', 'floyd', 'outputSuffix', 'conflictFormat']
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)
function safeValue (value, depth = 0) {
  if (depth > 8) return false
  if (Array.isArray(value)) return value.length < 10000 && value.every(v => safeValue(v, depth + 1))
  if (isObject(value)) return Object.keys(value).every(k => !['__proto__', 'constructor', 'prototype'].includes(k) && safeValue(value[k], depth + 1))
  return value === null || ['string', 'number', 'boolean'].includes(typeof value)
}
function validPatch (patch, keys) {
  return isObject(patch) && Object.keys(patch).every(k => keys.includes(k)) && safeValue(patch)
}
export function validTaskOperation (entry, count) {
  if (!isObject(entry) || !isObject(entry.payload) || !safeValue(entry)) return false
  const p = entry.payload
  const indexed = Number.isInteger(p.index) && p.index >= 0 && p.index < count
  switch (entry.action) {
    case 'editOptionsAt': return indexed && validPatch(p.patch, optionKeys)
    case 'editMultiOptions': return validPatch(p, optionKeys)
    case 'editOutputNameAt': return indexed && typeof p.name === 'string'
    case 'clearNameOverridesAt': return indexed
    case 'applyOutputTemplate': return validPatch(p.outputTo, ['mode', 'customPath', 'template'])
    case 'syncGlobalCompression': return validPatch(p, ['preserveBitDepth', 'quality'])
    case 'saveTaskPreset': return ['outputPresets', 'seqDirPresets'].includes(p.key) && isObject(p.value)
    default: return false
  }
}

export function createTaskDraft (tasks, observe, set) {
  var state = observe({ items: copy(tasks), locked: false })
  var ops = []
  const getters = {
    get getterItems () { return state.items },
    get getterSelected () { return state.items.filter(it => it.isSelected) },
    get getterSelectedIndex () { return state.items.findIndex(it => it.isSelected) },
    get getterLocked () { return state.locked }
  }
  const patchOptions = (item, patch) => Object.keys(patch).forEach(k => set(item.options, k, copy(patch[k])))
  return {
    getters,
    operations: () => copy(ops),
    dispatch (action, payload) {
      var p = copy(payload || {})
      const entry = { action, payload: p }
      if (!validTaskOperation(entry, state.items.length) || state.locked) return Promise.resolve(false)
      switch (action) {
        case 'editOptionsAt': patchOptions(state.items[p.index], p.patch); break
        case 'editMultiOptions': getters.getterSelected.forEach(it => patchOptions(it, p)); break
        case 'editOutputNameAt': patchOptions(state.items[p.index], { outputName: p.name }); break
        case 'clearNameOverridesAt':
          ['outputNameOverride', 'transientNameOverride'].forEach(k => {
            if (state.items[p.index].basic[k]) set(state.items[p.index].basic, k, {})
          })
          break
        case 'applyOutputTemplate':
          getters.getterSelected.forEach(it => {
            patchOptions(it, { outputTo: Object.assign({}, it.options.outputTo, p.outputTo) })
            set(it.basic, 'outputPath', resolveOutputPath(it, it.options))
          })
          break
        // Compression defaults and explicitly authored presets are still draft operations.
      }
      ops.push(entry)
      return Promise.resolve(true)
    }
  }
}

// Must bind to live object identity, not persisted array positions: a refresh or
// selection change cannot redirect old draft operations to other compositions.
export function createTaskDraftSession (store, presets) {
  const selected = store.getters.getterSelected.slice()
  const fingerprints = selected.map(it => JSON.stringify({ options: it.options, basic: it.basic }))
  return { selected, fingerprints, presets: copy(presets || {}), tasks: copy(selected) }
}

export function applyTaskDraft (store, session, payload, getPresets, savePreset) {
  if (!session || store.getters.getterLocked || !payload || !Array.isArray(payload.operations) ||
      payload.operations.length > 4096 || !session.selected.length) return false
  const selected = store.getters.getterSelected
  if (selected.length !== session.selected.length || selected.some((it, i) => it !== session.selected[i] ||
      JSON.stringify({ options: it.options, basic: it.basic }) !== session.fingerprints[i])) return false
  const all = store.getters.getterItems
  const indices = session.selected.map(it => all.indexOf(it))
  if (indices.some(i => i < 0) || !payload.operations.every(e => validTaskOperation(e, selected.length))) return false
  // Validate every operation and every concurrently modified preset before the first mutation.
  if (payload.operations.some(e => e.action === 'saveTaskPreset' &&
      JSON.stringify(getPresets(e.payload.key)) !== JSON.stringify(session.presets[e.payload.key]))) return false
  payload.operations.forEach(e => {
    const p = copy(e.payload)
    if (e.action === 'saveTaskPreset') { savePreset(p.value, p.key); return }
    if (['editOptionsAt', 'editOutputNameAt', 'clearNameOverridesAt'].includes(e.action)) p.index = indices[p.index]
    store.dispatch(e.action, p)
  })
  return true
}
