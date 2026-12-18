/** Guard: detached task draft edits remain in memory; authoritative main store
 * applies validated operations only to unchanged selected object identities. */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const src = fs.readFileSync(path.join(__dirname, '../src/util/taskSettingsDraft.js'), 'utf8')
function load (mutate) {
  let text = mutate ? mutate(src) : src
  text = text.replace(/^import .*$/m, '').replace(/^export function /gm, 'function ')
  const sandbox = { resolveOutputPath: (it, o) => it.basic.inputPath + '/' + o.outputTo.template }
  vm.createContext(sandbox)
  vm.runInContext(text + '\nthis.api={createTaskDraft,createTaskDraftSession,applyTaskDraft,validTaskOperation}', sandbox)
  return sandbox.api
}
const clone = v => JSON.parse(JSON.stringify(v))
const make = () => {
  const items = [0,1,2].map(i => ({
    isSelected: i !== 0,
    basic: { inputPath: 'comp' + i, outputPath: 'old', outputNameOverride: { GIF: 'saved' } },
    options: { outputName: 'name' + i, frameRate: 25, outputTo: { template: 'old' } }
  }))
  const calls = []
  const presets = { outputPresets: { custom: [] }, seqDirPresets: { custom: [] } }
  const store = {
    getters: {
      get getterItems () { return items },
      get getterSelected () { return items.filter(i => i.isSelected) },
      getterLocked: false
    },
    dispatch (action, payload) { calls.push([action, clone(payload)]) }
  }
  return { items, store, calls, presets, get: key => presets[key], save: (v, k) => { presets[k] = clone(v) } }
}
const api = load()
let f = make()
let session = api.createTaskDraftSession(f.store, f.presets)
let draft = api.createTaskDraft(session.tasks, v => v, (o,k,v) => { o[k] = v })
draft.dispatch('editOptionsAt', { index: 0, patch: { frameRate: 30 } })
draft.dispatch('editOutputNameAt', { index: 1, name: 'new name' })
draft.dispatch('applyOutputTemplate', { outputTo: { template: 'output' } })
draft.dispatch('clearNameOverridesAt', { index: 0 })
draft.dispatch('syncGlobalCompression', { preserveBitDepth: true })
draft.dispatch('saveTaskPreset', { key: 'outputPresets', value: { custom: [{id:'one'}] } })
assert.equal(draft.getters.getterItems[0].options.frameRate, 30)
assert.equal(draft.getters.getterItems[1].options.outputName, 'new name')
assert.equal(draft.getters.getterItems[0].basic.outputPath, 'comp1/output')
assert.deepEqual(clone(draft.getters.getterItems[0].basic.outputNameOverride), {})
assert.equal(f.items[1].options.frameRate, 25, 'draft must never mutate main')
assert.equal(f.calls.length, 0)
assert.equal(f.presets.outputPresets.custom.length, 0, 'cancel discards unwritten presets')
assert.equal(api.applyTaskDraft(f.store, session, {operations:draft.operations()}, f.get, f.save), true)
assert.deepEqual(f.calls.map(x => x[0]), ['editOptionsAt','editOutputNameAt','applyOutputTemplate','clearNameOverridesAt','syncGlobalCompression'])
assert.equal(f.calls[0][1].index, 1, 'draft index mapped to original live task')
assert.equal(f.calls[1][1].index, 2)
assert.equal(f.presets.outputPresets.custom.length, 1)
function stale (change, implementation = api) {
  const f = make(), session = implementation.createTaskDraftSession(f.store, f.presets)
  change(f)
  const applied = implementation.applyTaskDraft(f.store, session, {operations:[{action:'editOptionsAt',payload:{index:0,patch:{frameRate:36}}}]}, f.get, f.save)
  return [applied, f.calls.length]
}
assert.deepEqual(stale(f => {f.items[0].isSelected=true;f.items[1].isSelected=false}), [false,0])
assert.deepEqual(stale(f => {f.items[1]=clone(f.items[1])}), [false,0], 'refresh replaced object identity')
assert.deepEqual(stale(f => {f.items[1].options.frameRate=48}), [false,0], 'concurrent edit')
assert.deepEqual(stale(f => {f.store.getters.getterLocked=true}), [false,0], 'locked')
f = make(); session = api.createTaskDraftSession(f.store, f.presets)
assert.equal(api.applyTaskDraft(f.store, session, {operations:[
  {action:'editMultiOptions',payload:{frameRate:35}},
  {action:'removeAll',payload:{}}
]}, f.get, f.save), false)
assert.equal(f.calls.length,0,'validate all before first write')
f.presets.outputPresets.custom.push({id:'external'})
assert.equal(api.applyTaskDraft(f.store, session, {operations:[
  {action:'editMultiOptions',payload:{frameRate:35}},
  {action:'saveTaskPreset',payload:{key:'outputPresets', value:{custom:[]}}}
]}, f.get, f.save),false)
assert.equal(f.calls.length,0,'concurrent preset edits reject all')
const identityDisabled = load(s => s.replace('it !== session.selected[i] ||','false ||'))
assert.deepEqual(stale(f => {f.items[1]=clone(f.items[1])}, identityDisabled), [false,0], 'missing original object cannot be applied')
const staleCheckDisabled = load(s => s.replace('JSON.stringify({ options: it.options, basic: it.basic }) !== session.fingerprints[i]','false'))
assert.deepEqual(stale(f => {f.items[1].options.frameRate=48}, staleCheckDisabled), [true,1], 'negative control: dropping stale check replays into newer data')
console.log('PASS task settings draft cancel, scoped commit, stale-selection/refresh/edit/lock and preset conflict rejection, operation validation and negative control')
