import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
let count = 0
const check = name => { count++; console.log('PASS', name) }
const toast = []
function script(path, exports, dependencies = {}, globals = {}) {
  const module = { exports: {} }
  let source = readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  if (path.endsWith('.vue')) source = source.split('<script setup lang="ts">')[1].split('</script>')[0]
  const hooks = {}
  const register = name => callback => { hooks[name] = callback }
  const code = ts.transpileModule(`${source}\nexport { ${exports} };`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, Date, Map, Set, setTimeout, clearTimeout,
    uni: { getStorageSync() { return 'fixture' }, setStorageSync() {}, showToast(data) { toast.push(data) }, ...globals.uni },
    ...globals,
    require(name) {
      if (name in dependencies) return dependencies[name]
      if (name === 'vue') return { ...vue, onUnmounted: register('unmount') }
      if (name === '@dcloudio/uni-app') return Object.fromEntries(['onLoad', 'onShow', 'onHide', 'onUnload', 'onShareAppMessage', 'onShareTimeline'].map(name => [name, register(name)]))
      if (name.endsWith('.vue')) return {}
      if (name.endsWith('/i18n')) return { t: key => key }
      if (name.endsWith('/theme')) return { themeMode: vue.ref('light'), applyChrome() {} }
      if (name.endsWith('/route')) return { routeValue: value => value || '' }
      if (name.endsWith('/share')) return { enableShare() {}, shareQuery() {} }
      if (name.endsWith('/refData')) return { REF_SCOPES: ['全国', '上海市', '山东省'], activeDataset: () => null, refDetailRows: () => [], REF_PAGE_SIZE: 40 }
      return require(name)
    },
  })
  return { ...module.exports, hooks }
}
const deferred = () => Promise.withResolvers()
const votes = [], feedback = []
const props = vue.reactive({ item: { id: 'a', name: 'A' } })
const reaction = script('src/components/ReactionBar.vue', 'vote, send, voting, sending, mine, up, down, open, text', {
  '../lib/api': { mpVote: body => { const task = deferred(); votes.push({ body, ...task }); return task.promise }, mpFeedback: body => { const task = deferred(); feedback.push({ body, ...task }); return task.promise } },
}, { defineProps: () => props })
let one = reaction.vote('up')
await reaction.vote('down')
assert.equal(votes.length, 1)
votes[0].reject(new Error('offline')); await one
assert.equal(reaction.mine.value, '')
assert.equal(reaction.up.value, 0)
assert.equal(reaction.voting.value, false)
assert.equal(toast.at(-1).title, 'react.fail')
check('Repeated vote taps serialize; failures roll back and show feedback')
one = reaction.vote('up')
props.item = { id: 'b', name: 'B' }; await vue.nextTick()
votes[1].resolve({ up: 90, down: 2, mine: 'up' }); await one
assert.equal(reaction.up.value, 0)
assert.equal(reaction.mine.value, '')
check('A late vote response cannot overwrite a different card')
reaction.open.value = true; reaction.text.value = '旧药品反馈'
one = reaction.send()
props.item = { id: 'c', name: 'C' }; await vue.nextTick()
reaction.text.value = '新药品反馈'; reaction.open.value = true
const before = toast.length
feedback[0].resolve({ ok: true }); await one
assert.equal(reaction.text.value, '新药品反馈')
assert.equal(reaction.open.value, true)
assert.equal(toast.length, before)
check('Late feedback completion preserves the new card draft and open state')

let returned = 0
let registrationTask = deferred()
const isRegistered = vue.ref(false)
const registration = script('src/pages/register/register.vue', 'onRegister, nickname, submitError, submitting', {
  '../../lib/session': { loggedIn: vue.ref(true), registered: isRegistered, sessionBusy: vue.ref(false), sessionError: vue.ref(''),
    registerAccount: () => registrationTask.promise, loginWithWeChat: async () => {} },
  '../../lib/nav': { backOrHome: () => { returned++ } },
  '../../lib/privacy': { setPrivacyPromptActive() {} },
  '../../lib/fail': { failMessage: (err, fallback) => err?.message || fallback },
})
registration.hooks.onShow()
registration.nickname.value = '药品查询用户'
one = registration.onRegister()
registration.hooks.onHide()
isRegistered.value = true
registrationTask.resolve(); await one
assert.equal(returned, 0, 'A completed form must not pop an unrelated page after the user leaves')
registration.hooks.onShow()
assert.equal(returned, 1)
check('Registration completion after leaving does not hijack navigation; returning resolves the completed form')
isRegistered.value = false; await vue.nextTick()
registrationTask = deferred()
one = registration.onRegister()
registrationTask.reject(new Error('注册失败，请重试')); await one
assert.equal(registration.submitError.value, '注册失败，请重试')
assert.equal(registration.nickname.value, '药品查询用户')
assert.equal(registration.submitting.value, false)
check('Registration errors stay visible beside the preserved form and release the submit lock')

const opens = [], lists = []
const reference = script('src/pages/ref/ref.vue', 'openRow, loadOpen, loadList, loadMore, pickScope, openId, openItem, openLoading, rows, total, moreFailed, text', {
  '../../lib/api': {
    mpRefItem: id => { const task = deferred(); opens.push({ id, ...task }); return task.promise },
    mpRefSearch: args => { const task = deferred(); lists.push({ args, ...task }); return task.promise },
  },
})
const row = { id: 'a', name: 'A' }
reference.openRow(row); reference.openRow(row)
opens[0].resolve({ item: row }); await new Promise(setImmediate)
assert.equal(reference.openId.value, '')
assert.equal(reference.openItem.value, null)
assert.equal(reference.openLoading.value, false)
check('Collapsing a reference detail rejects its in-flight response')
reference.openRow(row); opens[1].reject(new Error('offline')); await new Promise(setImmediate)
assert.equal(reference.openLoading.value, false)
reference.loadOpen('a'); opens[2].resolve({ item: row }); await new Promise(setImmediate)
assert.equal(reference.openItem.value.id, 'a')
check('Reference detail errors can be retried without collapsing the card')
reference.rows.value = [row]; reference.total.value = 8
reference.pickScope('上海市')
assert.equal(reference.rows.value.length, 0)
lists[0].resolve({ items: [{ id: 'b' }], total: 3 }); await new Promise(setImmediate)
assert.equal(reference.rows.value[0].id, 'b')
reference.loadMore(); lists[1].reject(new Error('offline')); await new Promise(setImmediate)
assert.equal(reference.rows.value.length, 1)
assert.equal(reference.moreFailed.value, true)
reference.loadMore(); lists[2].resolve({ items: [{ id: 'b' }, { id: 'c' }], total: 3 }); await new Promise(setImmediate)
assert.deepEqual(Array.from(reference.rows.value, row => row.id), ['b', 'c'])
check('Reference filter changes clear stale cards; failed pages preserve data and retries deduplicate')
reference.text.value = '延迟搜索'; await vue.nextTick(); reference.hooks.onUnload()
await new Promise(resolve => setTimeout(resolve, 350))
assert.equal(lists.length, 3)
check('Leaving references cancels the pending input debounce')

const tabs = []
const nav = script('src/lib/nav.ts', 'openHomeScope, takeHomeScope', {}, { uni: { switchTab: args => tabs.push(args) } })
nav.openHomeScope('drug')
assert.equal(tabs[0].url, '/pages/index/index')
assert.equal(nav.takeHomeScope(), 'drug')
assert.equal(nav.takeHomeScope(), '')
check('Browse by type uses switchTab and consumes the destination scope once')

let cached = false
let catalogReads = 0
const itemReads = []
const relations = script('src/pages/relations/relations.vue', 'resolveNames, names, pinned', {
  '../../lib/store': { catalogCached: () => cached, catalogReady: async () => { catalogReads++; return { byId: new Map([['cached', { name: '已缓存药品' }]]) } } },
  '../../lib/api': { mpCatalogItem: async (id, version) => { itemReads.push({ id, version }); return { catalogVersion: version, item: { name: '服务端药品' } } } },
  '../../lib/data': {}, '../../lib/price': {},
  '../../lib/knowledge': { applyFilters: () => [], graphCap: () => 50, graphSubset: () => [] },
  '../../lib/nav': {}, '../../lib/recent': {}, '../../lib/session': {}, '../../lib/types': {},
})
relations.pinned.value = 'version-a'
await relations.resolveNames([])
await relations.resolveNames([{ fromId: 'remote', toId: 'remote' }])
assert.equal(catalogReads, 0, 'A direct relation link must not download the full catalog just to resolve a name')
assert.deepEqual(itemReads, [{ id: 'remote', version: 'version-a' }])
assert.equal(relations.names.value.remote, '服务端药品')
cached = true
await relations.resolveNames([{ fromId: 'cached', toId: 'remote' }])
assert.equal(catalogReads, 1)
assert.equal(itemReads.length, 1)
assert.equal(relations.names.value.cached, '已缓存药品')
check('Relation names reuse an existing catalog; direct links request only missing names in the pinned version')

// Load actual search dependencies, retaining timers to verify that UI work can run.
const modules = new Map()
function load(name) {
  if (name === './i18n') return { t: value => value }
  if (name === './origin') return { QYB_ORIGIN: 'https://qhyb.lynkco.site' }
  if (!name.startsWith('./')) return require(name)
  if (modules.has(name)) return modules.get(name)
  const module = { exports: {} }; modules.set(name, module.exports)
  const code = ts.transpileModule(readFileSync(new URL('../src/lib/' + name.slice(2) + '.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, require: load, Date, Map, Set, setTimeout, clearTimeout })
  modules.set(name, module.exports); return module.exports
}
const search = load('./search')
const make = id => ({ id: String(id), code: String(id), name: id % 2 ? '阿司匹林' : '血液透析', aliases: [], pi: '', py: '', aliasPi: '', aliasPy: '', status: 'active', merged: false, stopAt: '', executeAt: '', mergeFrom: [], successors: [], contentText: '完整检索索引测试'.repeat(40) })
const rows = Array.from({ length: 4000 }, (_, id) => make(id))
const sync = search.prepareSearchItems(rows.map(row => ({ ...row })))
let heartbeat = false
setTimeout(() => { heartbeat = true }, 0)
const asyncRows = await search.prepareSearchItemsAsync(rows.map(row => ({ ...row })))
assert(heartbeat, 'index building must yield before completion')
for (const q of ['阿司匹林', '透析', '索引', '11']) assert.deepEqual(Array.from(search.searchCatalog(asyncRows, q), row => row.id), Array.from(search.searchCatalog(sync, q), row => row.id))
assert.equal(asyncRows.length, rows.length)
check('Chunked indexing yields to interaction and preserves complete search results and ranking')
console.log(`${count}/${count} passed`)
