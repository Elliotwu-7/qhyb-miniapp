// Exercise the actual query/data modules with controlled responses and races.
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import * as vue from 'vue'

const require = createRequire(import.meta.url)
let passed = 0
const check = (label) => { passed += 1; console.log(`PASS ${label}`) }
function loader(stubs = {}, globals = {}) {
  const modules = new Map()
  const load = (name) => {
    if (name in stubs) return stubs[name]
    if (name === './origin') return { QYB_ORIGIN: 'https://qhyb.lynkco.site' }
    if (name === './i18n') return { t: (key) => key }
    if (!name.startsWith('./')) return require(name)
    if (modules.has(name)) return modules.get(name)
    const module = { exports: {} }
    const source = readFileSync(new URL(`../src/lib/${name.slice(2)}.ts`, import.meta.url), 'utf8')
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
    vm.runInNewContext(code, { module, exports: module.exports, require: load, Date, Map, Set, ...globals })
    modules.set(name, module.exports)
    return module.exports
  }
  return load
}
const logic = loader()
const search = logic('./search')
const make = (id, values = {}) => ({
  id, code: id, name: '普通项目', aliases: [], pi: '', py: '', aliasPi: '', aliasPy: '',
  status: 'active', merged: false, stopAt: '', executeAt: '', cat1: '', mergeFrom: [], successors: [], ...values,
})
const overlap = make('overlap', { code: '检验编码', contentText: '检验材料' })
assert.deepEqual(Array.from(search.searchCatalog([overlap], '检验'), (item) => item.id), ['overlap'])
assert.equal(search.searchCatalog([overlap], '！！！').length, 0)
assert.ok(search.scoreItem(make('a', { name: 'Aspirin' }), 'ＡＳＰＩＲＩＮ') > 0)
check('Code/content overlap stays unique; punctuation and fullwidth text are normalized')
const dated = search.prepareSearchItems([make('dated', { stopAt: '2026.10.15停用' })], new Date('2026-10-14T08:00:00Z'))
assert.equal(search.searchDirectory(dated, [], { query: '', scope: 'service', status: 'active' }).length, 1)
search.refreshSearchStatuses(dated, new Date('2026-10-15T08:00:00Z'))
assert.equal(search.searchDirectory(dated, [], { query: '', scope: 'service', status: 'active' }).length, 0)
check('Date based status filters refresh after the app crosses midnight')

const rawData = logic('./data')
const endpoints = [make('visible'), make('hidden', { kind: 'excluded', paid: false })]
const byId = new Map(endpoints.map((item) => [item.id, item]))
const edges = [{ drugId: 'visible', serviceId: 'hidden', rel: 'class', src: 'catalog-class' }]
assert.equal(rawData.buildHopIndex(edges, byId).size, 0)
assert.equal(rawData.relatedOf(endpoints[0], edges, byId).length, 0)
check('Precomputed card relations follow the same visibility rules as detail relations')

let failed = true
const pending = []
const data = loader({}, { uni: { request(options) {
  if (options.url.includes('/release.json')) {
    options.success({ statusCode: 200, data: { id: 'v20260923000000-123456789abc', base: '/catalog/v20260923000000-123456789abc' } })
  } else if (failed || options.url.endsWith('.gz')) {
    options.fail({ errMsg: 'fixture offline' })
  } else pending.push(options)
} } })('./data')
await assert.rejects(data.fetchHcDetail('hc:fixture', 'catalog'))
failed = false
const one = data.fetchHcDetail('hc:fixture', 'catalog')
const two = data.fetchHcDetail('hc:fixture', 'catalog')
for (let i = 0; i < 20; i += 1) await Promise.resolve()
assert.equal(pending.length, 1)
pending.pop().success({ statusCode: 200, data: { 'hc:fixture': { path: '恢复的正文', specs: [] } } })
assert.equal((await one).path, '恢复的正文')
assert.equal((await two).path, '恢复的正文')
check('Consumable network failures remain retryable and concurrent shard requests coalesce')

const nhcRequests = [], remoteRequests = [], consumed = []
const api = {
  mpNhcSpec: (...args) => new Promise((resolve, reject) => nhcRequests.push({ args, resolve, reject })),
  mpCatalogSearch: (args) => new Promise((resolve, reject) => remoteRequests.push({ args, resolve, reject })),
  mpPharmacopoeia: async () => ({ ok: true, byName: {} }),
}
const session = { registered: vue.ref(true), sessionBusy: vue.ref(false), hospitalLevel: vue.ref('L3'),
  quota: vue.ref({ remaining: 0 }), consumeQuery: async (q) => { consumed.push(q) }, applyProfile() {} }
const pageDependencies = {
  vue: { ...vue, watch() {} },
  '@dcloudio/uni-app': { onLoad() {}, onHide() {}, onShow() {}, onReachBottom() {}, onUnload() {}, onShareAppMessage() {}, onShareTimeline() {} },
  '../../lib/api': api, '../../lib/session': session,
  '../../lib/content': { useContentTranslation: () => ({ ct: (value) => value }) },
  '../../lib/history': { loadHistory: () => [], pushHistory: () => [], clearHistory: () => [], removeHistory: () => [] },
  '../../lib/store': { catalogReady: async () => ({ items: [], drugs: [], consumables: [], edges: [], hopEdges: [], byName: new Map(), byId: new Map(), meta: { stats: {}, categories: [] }, warnings: [] }) },
  '../../lib/theme': { themeMode: vue.ref('light') },
}
const source = readFileSync(new URL('../src/pages/index/index.vue', import.meta.url), 'utf8').split('<script setup lang="ts">')[1].split('</script>')[0]
const pageModule = { exports: {} }
const exports = 'refreshNhc, loadMoreNhc, nhcHits, nhcTotal, nhcPending, nhcFailed, onClear, refreshRemote, loadMoreRemote, remoteRows, remoteTotal, committed, requestSearch'
vm.runInNewContext(ts.transpileModule(`${source}\nexport { ${exports} };`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
  module: pageModule, exports: pageModule.exports, Date, Map, Set, setTimeout, clearTimeout,
  uni: { showToast() {}, pageScrollTo() {} },
  require(name) { if (name in pageDependencies) return pageDependencies[name]; if (name.endsWith('.vue')) return {}; if (name.startsWith('../../lib/')) return logic('./' + name.split('/').at(-1)); return require(name) },
})
const page = pageModule.exports
const spec = (code) => ({ code, name: code })
let task = page.refreshNhc('旧关键词')
nhcRequests.pop().resolve({ items: [spec('old')], total: 3 }); await task
task = page.refreshNhc('新关键词')
assert.equal(page.nhcHits.value.length, 0)
page.onClear()
nhcRequests.pop().resolve({ items: [spec('stale')], total: 3 }); await task
assert.equal(page.nhcHits.value.length, 0)
check('Changing or clearing a keyword removes old specification results and rejects late responses')

task = page.refreshNhc('规范查询')
nhcRequests.pop().resolve({ items: [spec('1')], total: 3 }); await task
const first = page.loadMoreNhc(), second = page.loadMoreNhc()
assert.equal(nhcRequests.length, 1)
nhcRequests.pop().resolve({ items: [spec('2'), spec('2')], total: 3 })
await Promise.all([first, second])
assert.equal(page.nhcHits.value.length, 2)
assert.equal(page.nhcTotal.value, 3)
check('Specification pagination allows one request per page and preserves remaining pages')

task = page.refreshNhc('网络失败规范')
assert.equal(page.nhcPending.value, true)
nhcRequests.pop().reject(new Error('offline')); await task
assert.equal(page.nhcPending.value, false)
assert.equal(page.nhcFailed.value, true)
task = page.refreshNhc('网络失败规范')
assert.equal(page.nhcFailed.value, false)
nhcRequests.pop().resolve({ items: [spec('retry')], total: 1 }); await task
assert.equal(page.nhcHits.value[0].code, 'retry')
check('Specification loading and failure stay distinct from empty results and retry successfully')

page.committed.value = '远程查询'
task = page.refreshRemote()
remoteRequests.pop().resolve({ items: [make('1')], total: 3, counts: { service: 3, drug: 0, consumable: 0 } }); await task
const remoteFirst = page.loadMoreRemote(), remoteSecond = page.loadMoreRemote()
assert.equal(remoteRequests.length, 1)
remoteRequests.pop().resolve({ items: [make('2'), make('2')], total: 3 })
await Promise.all([remoteFirst, remoteSecond])
assert.equal(page.remoteRows.value.length, 2)
assert.equal(page.remoteTotal.value, 3)
check('Remote pagination prevents duplicate requests/items without truncating its total')

await page.requestSearch('余额为零仍请求后台')
assert.deepEqual(consumed, ['余额为零仍请求后台'])
check('Zero local quota still sends the user query to the backend')

const graph = logic('./graph')
const nodes = new Map(['a', 'b', 'c', 'd', 'e'].map((id) => [id, make(id, { name: id })]))
assert.equal(graph.topHub([
  { drugId: 'a', serviceId: 'b', rel: 'name' }, { drugId: 'a', serviceId: 'b', rel: 'text' },
  { drugId: 'a', serviceId: 'b', rel: 'class' }, { drugId: 'c', serviceId: 'd', rel: 'name' },
  { drugId: 'c', serviceId: 'e', rel: 'name' },
], nodes), 'c')
const knowledge = logic('./knowledge')
const relations = [{ fromId: 'a', toId: 'b' }, { fromId: 'b', toId: 'c' }]
assert.equal(knowledge.graphSubset(relations, 'a', 6, true).shown.length, 2)
check('Graph hubs count unique neighbours; second-hop expansion does not duplicate the first hop')
console.log(`${passed}/${passed} passed`)
