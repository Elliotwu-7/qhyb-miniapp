<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { nextTick } from 'vue'
import { onHide, onLoad, onResize, onShareAppMessage, onShareTimeline, onShow, onUnload } from '@dcloudio/uni-app'
import AiInterpretation from '../../components/AiInterpretation.vue'
import EvidenceSheet from '../../components/EvidenceSheet.vue'
import HomePill from '../../components/HomePill.vue'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import AdNativeCard from '../../components/AdNativeCard.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import RelationList from '../../components/RelationList.vue'
import YbIcon from '../../components/YbIcon.vue'
import { mpCatalogItem, mpCatalogSearch, mpKnowledgeRelations, type KnowledgeRelation, type SearchItem } from '../../lib/api'
import { catalogBase } from '../../lib/data'
import { catalogCached, catalogReady } from '../../lib/store'
import { drawerPrice, levelLabel } from '../../lib/price'
import { localeClass, t } from '../../lib/i18n'
import { applyFilters, FILTER_KEYS, graphCap, graphSubset, groupRelations, otherEnd } from '../../lib/knowledge'
import { backOrHome, openHomeScope } from '../../lib/nav'
import { loadRecent, pushRecent, type RecentEntry } from '../../lib/recent'
import { routeValue } from '../../lib/route'
import { enableShare, shareQuery } from '../../lib/share'
import { hospitalLevel } from '../../lib/session'
import { applyChrome, themeMode } from '../../lib/theme'
import { isDrug } from '../../lib/types'

type CenterState = { id: string; filter: string; basis: string; selected: string; scrollTop: number }

const entityId = ref('')
const centerName = ref('')
const centerItem = ref<SearchItem | null>(null)
const relations = ref<KnowledgeRelation[]>([])
const total = ref(0)
const partial = ref(false)
const loading = ref(false)
const failed = ref(false)
const unavailable = ref(false)
const versionMissing = ref(false)
const pinned = ref('')
const echoed = ref('')

const tab = ref<'list' | 'graph'>('list')
const typeFilter = ref('all')
const basisFilter = ref('all')
const selected = ref('')
const evidenceId = ref('')
const expanded = ref(false)
const reduceMotion = ref(false)

const recent = ref<RecentEntry[]>([])
const searchText = ref('')
const searchHits = ref<SearchItem[]>([])
const searching = ref(false)
const searchFailed = ref(false)
const searchMismatch = ref(false)

const trail = ref<CenterState[]>([])
const scrollTop = ref(0)
const origin = ref('')

type GraphPoint = { id: string; x: number; y: number; center: boolean }
const points = ref<GraphPoint[]>([])
const canvasW = ref(0)
const canvasH = ref(0)
const viewX = ref(0)
const viewY = ref(0)
const viewScale = ref(1)
type MiniCanvas = { width: number; height: number; getContext(kind: '2d'): CanvasRenderingContext2D | null }
let canvasNode: MiniCanvas | null = null
let ctx: CanvasRenderingContext2D | null = null
let dpr = 1
let motionFrame = 0
let gesture: { x: number; y: number; sx: number; sy: number; moved: boolean; pinch: number } | null = null

const lang = computed(() => (localeClass.value.indexOf('bo') >= 0 ? 'bo' : localeClass.value.indexOf('en') >= 0 ? 'en' : 'zh'))
const filtered = computed(() => applyFilters(relations.value, typeFilter.value, basisFilter.value))
const groups = computed(() => groupRelations(filtered.value))
const subset = computed(() => graphSubset(filtered.value, entityId.value, graphCap(false), expanded.value))
const selectedRelation = computed(() => relations.value.find((row) => otherEnd(row, entityId.value) === selected.value) || null)

const names = ref<Record<string, string>>({})
function nameOf(id: string) {
  if (!id) return ''
  return names.value[id] || id
}
function otherOf(row: KnowledgeRelation) {
  return otherEnd(row, entityId.value)
}

function priceLine(item: SearchItem | null) {
  if (!item) return ''
  const level = hospitalLevel.value
  const raw = level === 'L2' ? item.priceL2 : level === 'L1' ? item.priceL1 : item.priceL3
  return drawerPrice(raw, item.remark || '') + ' · ' + levelLabel(level)
}
function dateLine(item: SearchItem | null) {
  if (!item) return ''
  if (item.stopAt) return item.stopAt
  return item.executeAt || ''
}

async function resolveNames(rows: KnowledgeRelation[]) {
  // 版本号没取到就不问。带空版本问出去，服务端会答现行目录，
  // 名称就不再是钉住的那一版。
  if (!pinned.value) return
  const ids: string[] = []
  const seen = new Set<string>()
  rows.forEach((row) => {
    ;[row.fromId, row.toId].forEach((id) => {
      if (id && !names.value[id] && !seen.has(id)) { seen.add(id); ids.push(id) }
    })
  })
  if (!ids.length) return
  const next = { ...names.value }
  // 版本号没取到就不问。带空版本问出去，服务端会答现行目录，
  // 名称就不再是钉住的那一版。
  if (!pinned.value) return
  const version = pinned.value
  let catalog: Awaited<ReturnType<typeof catalogReady>> | null = null
  if (catalogCached()) {
    try { catalog = await catalogReady() } catch { /* individual reads remain available */ }
  }
  if (version !== pinned.value) return
  // Home already holds the catalog in most visits. Resolve all known names from
  // its ID map instead of issuing one network request per related node.
  ids.forEach((id) => {
    const item = catalog?.byId.get(id)
    if (item) next[id] = item.name
  })
  names.value = { ...names.value, ...next }
  // 逐条问：目录搜索一次只认一个 id。失败的留下编号，不当成「没有这个条目」。
  // 计数和结果都声明在函数顶层：for 头和循环体里的 let/const 降级成 var 时
  // 会和压缩后的同名参数撞车。
  let nameIndex = 0
  let nameId = ''
  let nameRes: Awaited<ReturnType<typeof mpCatalogItem>> | null = null
  while (nameIndex < ids.length) {
    nameId = ids[nameIndex]
    nameIndex += 1
    if (next[nameId]) continue
    nameRes = null
    try {
      nameRes = await mpCatalogItem(nameId, version)
    } catch {
      nameRes = null
    }
    if (version !== pinned.value) return
    if (!nameRes || nameRes.catalogVersion !== version) continue
    if (nameRes && nameRes.item) next[nameId] = nameRes.item.name
  }
  names.value = { ...names.value, ...next }
}

async function loadRelations(id: string, seq: number) {
  // 序号在发出请求前就定下来：A 的慢响应回来时中心已经换成 B，
  // 不能再写 B 的关系、失败态和版本缺失态。
  if (seq !== centerSeq) return
  loading.value = true
  failed.value = false
  versionMissing.value = false
  relations.value = []
  // 没有钉住的版本号就不问关系。空版本请求会落到现行目录，
  // 关系列表里的名称和价格就不再是钉住的那一版。
  if (!pinned.value) {
    versionMissing.value = true
    failed.value = true
    loading.value = false
    return
  }
  const collected: KnowledgeRelation[] = []
  let cursor = ''
  let first: Awaited<ReturnType<typeof mpKnowledgeRelations>> | null = null
  // 服务端一页 50 条，列表和图都按本地筛选后的全集计数，所以先把页翻完。
  // 计数、页结果、状态码都在函数顶层：循环体和 catch 里的 let/const 降级成
  // var 时会顶掉压缩后重名的参数或外层绑定。
  let guard = 0
  let page: Awaited<ReturnType<typeof mpKnowledgeRelations>> | null = null
  let pageStatus = 0
  while (guard < 40) {
    guard += 1
    page = null
    try {
      page = await mpKnowledgeRelations({ entityId: id, version: pinned.value, cursor })
    } catch (err) {
      pageStatus = (err as { statusCode?: number }).statusCode || 0
      if (seq !== centerSeq || entityId.value !== id) return
      versionMissing.value = pageStatus === 404
      failed.value = true
      loading.value = false
      return
    }
    if (seq !== centerSeq || entityId.value !== id) return
    if (page.catalogVersion !== pinned.value) {
      versionMissing.value = true
      failed.value = true
      loading.value = false
      return
    }
    if (!first) first = page
    page.relations.forEach((row) => collected.push(row))
    if (!page.nextCursor || page.nextCursor === cursor) break
    cursor = page.nextCursor
  }
  if (seq !== centerSeq || entityId.value !== id || !first) return
  echoed.value = first.catalogVersion || ''
  relations.value = collected
  total.value = first.total
  partial.value = first.partial
  loading.value = false
  void resolveNames(collected)
}

// 中心请求的序号。快速从 A 切到 B 时，A 的慢响应回来不能写 B 的标题和状态。
// 页面隐藏或卸载也往前推一格：离开之后回来的响应同样不写。
let centerSeq = 0

async function openEntity(id: string, record: boolean) {
  centerSeq += 1
  const seq = centerSeq
  entityId.value = id
  unavailable.value = false
  centerItem.value = null
  centerName.value = ''
  loading.value = true
  failed.value = false
  relations.value = []
  selected.value = ''
  expanded.value = false
  tab.value = 'list'
  // 版本号没取到就停。不带空版本去问现行目录的名称和价格。
  if (!pinned.value) {
    if (seq !== centerSeq || entityId.value !== id) return false
    versionMissing.value = true
    failed.value = true
    loading.value = false
    return false
  }
  let item: Awaited<ReturnType<typeof mpCatalogItem>> | null = null
  let itemStatus = 0
  try {
    item = await mpCatalogItem(id, pinned.value)
  } catch (err) {
    itemStatus = (err as { statusCode?: number }).statusCode || 0
    if (seq !== centerSeq || entityId.value !== id) return false
    versionMissing.value = itemStatus === 404
    failed.value = true
    loading.value = false
    return false
  }
  if (seq !== centerSeq || entityId.value !== id) return false
  if (item.catalogVersion !== pinned.value) {
    versionMissing.value = true
    failed.value = true
    loading.value = false
    return false
  }
  if (!item.item) {
    unavailable.value = true
    loading.value = false
    return false
  }
  centerItem.value = item.item
  centerName.value = item.item.name
  names.value = { ...names.value, [id]: item.item.name }
  if (record) recent.value = pushRecent(id, item.item.name)
  if (!origin.value) origin.value = id
  void loadRelations(id, seq)
  return true
}

/** 离开页面时作废还在途的中心请求，并停掉画布动画。 */
function leavePage() {
  centerSeq += 1
  searchSeq += 1
  searching.value = false
  stopMotion()
}

function remember(): CenterState {
  return { id: entityId.value, filter: typeFilter.value, basis: basisFilter.value, selected: selected.value, scrollTop: scrollTop.value }
}

/** 点节点只选中并显示摘要，不换中心。换中心是「继续探索」单独的动作。 */
function selectNode(id: string) {
  if (!id || id === entityId.value) return
  selected.value = id
}

function explore(id: string) {
  if (!id || id === entityId.value) return
  const snapshot = remember()
  void openEntity(id, true).then((ok) => {
    if (ok) trail.value = trail.value.concat([snapshot])
  })
}

function backCenter() {
  const prev = trail.value[trail.value.length - 1]
  if (!prev) return
  trail.value = trail.value.slice(0, -1)
  typeFilter.value = prev.filter
  basisFilter.value = prev.basis
  scrollTop.value = prev.scrollTop
  void openEntity(prev.id, false).then((ok) => {
    if (ok) selected.value = prev.selected
  })
}

function openDetail(id: string) {
  const hit = id === entityId.value ? centerItem.value : null
  const key = hit && isDrug(hit) ? 'drug' : 'id'
  uni.navigateTo({ url: `/pages/detail/detail?${key}=${encodeURIComponent(id)}` })
}

function findAnother() {
  entityId.value = ''
  unavailable.value = false
  searchText.value = ''
  searchHits.value = []
  origin.value = ''
  trail.value = []
}

function backToStart() {
  if (!origin.value || origin.value === entityId.value) return
  trail.value = []
  typeFilter.value = 'all'
  basisFilter.value = 'all'
  selected.value = ''
  scrollTop.value = 0
  void openEntity(origin.value, false)
}

let searchSeq = 0
watch(searchText, () => {
  searchSeq += 1
  searching.value = false
  searchHits.value = []
  searchFailed.value = false
  searchMismatch.value = false
}, { flush: 'sync' })
async function runSearch() {
  if (searching.value) return
  const text = searchText.value.trim()
  searchSeq += 1
  const seq = searchSeq
  searching.value = false
  searchHits.value = []
  // 只认回显对得上钉住版本的那一页。版本号没取到时不带空版本去搜，
  // 也不把现行目录的名称和价格画进检索预览。
  if (!pinned.value) {
    searchMismatch.value = true
    return
  }
  if (text.length < 1) {
    searchHits.value = []
    return
  }
  searching.value = true
  searchFailed.value = false
  searchMismatch.value = false
  let page: Awaited<ReturnType<typeof mpCatalogSearch>> | null = null
  try {
    page = await mpCatalogSearch({ q: text, limit: 8, version: pinned.value })
  } catch {
    if (seq !== searchSeq) return
    searchFailed.value = true
    searching.value = false
    return
  }
  if (seq !== searchSeq) return
  if (page.catalogVersion !== pinned.value) {
    searchMismatch.value = true
    searching.value = false
    return
  }
  searchHits.value = page.items || []
  searching.value = false
}

function choose(item: SearchItem) {
  searchHits.value = []
  searchText.value = ''
  void openEntity(item.id, true)
}

function browseKind(kind: 'drug' | 'service') {
  openHomeScope(kind)
}

// 入口带进来的条目编号。重试时要重新打开它；声明在函数外面，
// 回调里再声明 const 降级成 var 时可能和压缩后的同名参数撞车。
let routeId = ''

/** 重新取钉住的版本号。取到了才打开入口条目，取不到就停在失败态，不回落现行目录。 */
function retryLoad() {
  versionMissing.value = false
  failed.value = false
  loading.value = true
  catalogBase().then((base) => {
    pinned.value = base.slice(base.lastIndexOf('/') + 1)
    if (!pinned.value) {
      versionMissing.value = true
      failed.value = true
      loading.value = false
      return
    }
    if (routeId) void openEntity(routeId, true)
    else loading.value = false
  }).catch(() => {
    versionMissing.value = true
    failed.value = true
    loading.value = false
  })
}

onLoad((query) => {
  applyChrome()
  enableShare()
  recent.value = loadRecent()
  routeId = routeValue(query?.id)
  // 版本号取不到就停在这里，不带空版本去问现行目录。重试按钮再走一遍。
  catalogBase().then((base) => {
    pinned.value = base.slice(base.lastIndexOf('/') + 1)
    if (!pinned.value) {
      versionMissing.value = true
      failed.value = true
      return
    }
    if (routeId) void openEntity(routeId, true)
  }).catch(() => {
    versionMissing.value = true
    failed.value = true
  })
})

onShow(() => {
  applyChrome()
  if (entityId.value && loading.value) void openEntity(entityId.value, false)
})
// 横竖屏切换后画布的 CSS 尺寸变了，按旧尺寸画会拉伸。只有图页在前台时才重取节点。
onResize(() => {
  if (tab.value === 'graph') nextTick(() => initCanvas())
})
onHide(leavePage)
onUnload(leavePage)
onShareAppMessage(() => ({
  title: centerName.value ? t('graph.share', { name: centerName.value }) : t('rel.title'),
  path: entityId.value ? `/pkg-explore/relations/relations?id=${encodeURIComponent(entityId.value)}` : '/pkg-explore/relations/relations',
}))
onShareTimeline(() => ({
  title: centerName.value ? t('graph.share', { name: centerName.value }) : t('rel.title'),
  query: shareQuery({ id: entityId.value }),
}))

const REL_COLOR: Record<string, string> = {
  spec_correspondence: '--yb-rel-spec',
  succession: '--yb-rel-succession',
  source_mention: '--yb-rel-mention',
  audit_constraint: '--yb-rel-audit',
  same_class: '--yb-rel-class',
}
const REL_FALLBACK: Record<string, string> = {
  spec_correspondence: '#0f766e',
  succession: '#b54708',
  source_mention: '#2563eb',
  audit_constraint: '#7c3aed',
  same_class: '#64748b',
}

function relColor(type: string) {
  const variable = REL_COLOR[type]
  let read = ''
  if (variable && typeof document !== 'undefined') read = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  return read || REL_FALLBACK[type] || REL_FALLBACK.source_mention
}

function layoutGraph() {
  const rows = subset.value.shown
  const placed: GraphPoint[] = [{ id: entityId.value, x: 0, y: 0, center: true }]
  const seen: Record<string, boolean> = {}
  seen[entityId.value] = true
  rows.forEach((row) => {
    const other = otherEnd(row, entityId.value)
    if (!other || seen[other]) return
    seen[other] = true
    placed.push({ id: other, x: 0, y: 0, center: false })
  })
  const ring = placed.length - 1
  placed.forEach((point, index) => {
    if (index === 0) return
    const angle = -Math.PI / 2 + ((index - 1) * 2 * Math.PI) / Math.max(1, ring)
    point.x = Math.cos(angle)
    point.y = Math.sin(angle)
  })
  points.value = placed
}

function paintGraph() {
  if (!ctx || !canvasNode) return
  const width = canvasW.value
  const height = canvasH.value
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const dark = themeMode.value === 'dark'
  ctx.fillStyle = dark ? '#0b1220' : '#ffffff'
  ctx.fillRect(0, 0, width, height)
  const radius = Math.min(width, height) * 0.34
  const cx = width / 2 + viewX.value
  const cy = height / 2 + viewY.value
  const scale = viewScale.value
  const at = (point: GraphPoint) => ({ x: cx + point.x * radius * scale, y: cy + point.y * radius * scale })
  const byId: Record<string, GraphPoint> = {}
  points.value.forEach((point) => { byId[point.id] = point })
  subset.value.shown.forEach((row) => {
    const a = byId[row.fromId]
    const b = byId[row.toId]
    if (!a || !b) return
    const pa = at(a)
    const pb = at(b)
    ctx!.beginPath()
    ctx!.moveTo(pa.x, pa.y)
    ctx!.lineTo(pb.x, pb.y)
    ctx!.strokeStyle = relColor(row.type)
    ctx!.lineWidth = 1.5
    ctx!.stroke()
  })
  points.value.forEach((point) => {
    const p = at(point)
    const active = point.id === selected.value
    ctx!.beginPath()
    ctx!.arc(p.x, p.y, point.center ? 16 : 11, 0, Math.PI * 2)
    ctx!.fillStyle = point.center ? relColor('source_mention') : dark ? '#1e293b' : '#f8fafc'
    ctx!.fill()
    ctx!.lineWidth = active ? 3 : 1.5
    ctx!.strokeStyle = active ? relColor('audit_constraint') : dark ? '#94a3b8' : '#334155'
    ctx!.stroke()
    ctx!.fillStyle = dark ? '#e2e8f0' : '#0f172a'
    ctx!.font = '12px sans-serif'
    ctx!.textAlign = 'center'
    const label = nameOf(point.id)
    ctx!.fillText(label.length > 8 ? label.slice(0, 8) + '…' : label, p.x, p.y + (point.center ? 30 : 24))
  })
}

function stopMotion() {
  if (!motionFrame) return
  clearTimeout(motionFrame)
  motionFrame = 0
}

function fitView() {
  viewX.value = 0
  viewY.value = 0
  viewScale.value = 1
  paintGraph()
}

function initCanvas() {
  const query = uni.createSelectorQuery()
  query.select('#relgraph').fields({ node: true, size: true, rect: true }).exec((res) => {
    const first = res && res[0]
    if (!first || !first.node) return
    canvasNode = first.node
    dpr = uni.getSystemInfoSync().pixelRatio || 1
    canvasW.value = first.width
    canvasH.value = first.height
    canvasNode.width = first.width * dpr
    canvasNode.height = first.height * dpr
    ctx = canvasNode.getContext('2d') as CanvasRenderingContext2D
    layoutGraph()
    paintGraph()
  })
}

function touchPoint(touch: { clientX?: number; clientY?: number; x?: number; y?: number }) {
  return { x: touch.clientX || touch.x || 0, y: touch.clientY || touch.y || 0 }
}

function onTouchStart(event: { touches: Array<{ clientX?: number; clientY?: number; x?: number; y?: number }> }) {
  stopMotion()
  // 触点、间距都在函数顶层声明：块里的 const 降级成 var 时会顶掉压缩后的事件参数。
  let first: { clientX?: number; clientY?: number; x?: number; y?: number } | null = event.touches[0] || null
  if (!first) return
  let point = touchPoint(first)
  let second: { clientX?: number; clientY?: number; x?: number; y?: number } | null = event.touches[1] || null
  let gap = second ? Math.hypot(touchPoint(second).x - point.x, touchPoint(second).y - point.y) : 0
  gesture = { x: point.x, y: point.y, sx: point.x, sy: point.y, moved: false, pinch: gap }
}

function onTouchMove(event: { touches: Array<{ clientX?: number; clientY?: number; x?: number; y?: number }> }) {
  if (!gesture) return
  let first: { clientX?: number; clientY?: number; x?: number; y?: number } | null = event.touches[0] || null
  if (!first) return
  let point = touchPoint(first)
  let second: { clientX?: number; clientY?: number; x?: number; y?: number } | null = event.touches[1] || null
  let gap = 0
  if (second && gesture.pinch) {
    gap = Math.hypot(touchPoint(second).x - point.x, touchPoint(second).y - point.y)
    if (gap > 0) viewScale.value = Math.min(2.4, Math.max(0.6, viewScale.value * (gap / gesture.pinch)))
    gesture.pinch = gap
    gesture.moved = true
  } else {
    viewX.value += point.x - gesture.x
    viewY.value += point.y - gesture.y
    gesture.x = point.x
    gesture.y = point.y
    if (Math.hypot(point.x - gesture.sx, point.y - gesture.sy) > 8) gesture.moved = true
  }
  paintGraph()
}

function nodeAt(x: number, y: number) {
  let width = canvasW.value
  let height = canvasH.value
  let radius = Math.min(width, height) * 0.34
  let cx = width / 2 + viewX.value
  let cy = height / 2 + viewY.value
  let found = ''
  let px = 0
  let py = 0
  points.value.forEach((point) => {
    px = cx + point.x * radius * viewScale.value
    py = cy + point.y * radius * viewScale.value
    if (Math.hypot(x - px, y - py) <= (point.center ? 22 : 18)) found = point.id
  })
  return found
}

function onTouchEnd(event: { changedTouches: Array<{ clientX?: number; clientY?: number; x?: number; y?: number }> }) {
  let active = gesture
  gesture = null
  if (!active || active.moved) return
  let touch: { clientX?: number; clientY?: number; x?: number; y?: number } | null = (event.changedTouches && event.changedTouches[0]) || null
  if (!touch) return
  let point = touchPoint(touch)
  const query = uni.createSelectorQuery()
  query.select('#relgraph').boundingClientRect().exec((res) => {
    let rect: { left: number; top: number } | null = (res && res[0]) || null
    if (!rect) return
    let id = nodeAt(point.x - rect.left, point.y - rect.top)
    if (id) selectNode(id)
    paintGraph()
  })
}

function onTouchCancel() {
  gesture = null
}

function showGraph() {
  tab.value = 'graph'
  nextTick(() => initCanvas())
}

watch([themeMode, subset, names, tab], () => {
  if (tab.value !== 'graph' || !ctx) return
  layoutGraph()
  paintGraph()
})
</script>

<template>
  <view :class="[localeClass, { 'theme-dark': themeMode === 'dark' }]" class="yb-page rel-page wide-data-page">
    <HomePill />
    <LocalApiBadge />

    <view v-if="!entityId" class="rel-pick">
      <text class="rel-h">{{ t('rel.pickHead') }}</text>
      <text class="muted">{{ t('rel.pickNote') }}</text>
      <input class="rel-input" :placeholder="t('rel.searchPlaceholder')" :value="searchText" @input="searchText = ($event as { detail: { value: string } }).detail.value" @confirm="runSearch" />
      <view class="rel-hit" role="button" :aria-disabled="searching" hover-class="is-press" :hover-stay-time="80" @click="runSearch">{{ searching ? t('rel.searching') : t('tab.search') }}</view>
      <view v-if="searching" class="muted">{{ t('rel.searching') }}</view>
      <view v-else-if="searchMismatch" class="muted">{{ t('rel.searchVersionMismatch') }}</view>
      <view v-else-if="searchFailed" class="muted">{{ t('rel.searchFail') }}</view>
      <view v-else-if="searchText && !searchHits.length" class="muted">{{ t('rel.searchEmpty') }}</view>
      <view v-for="hit in searchHits" :key="hit.id" class="rel-hit rel-choice" hover-class="is-press" :hover-stay-time="80" @click="choose(hit)">{{ hit.name }}</view>
      <view v-if="recent.length" class="rel-block">
        <text class="rel-h">{{ t('rel.recent') }}</text>
        <view v-for="row in recent" :key="row.id" class="rel-hit rel-choice" hover-class="is-press" :hover-stay-time="80" @click="openEntity(row.id, false)">{{ row.name }}</view>
      </view>
      <view class="rel-block">
        <text class="rel-h">{{ t('rel.kinds') }}</text>
        <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="browseKind('drug')">{{ t('rel.kind.drug') }}</view>
        <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="browseKind('service')">{{ t('rel.kind.service') }}</view>
      </view>
    </view>

    <view v-else-if="unavailable" class="rel-pick">
      <text class="rel-h">{{ t('rel.unavailable') }}</text>
      <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="findAnother">{{ t('rel.findAnother') }}</view>
    </view>

    <view v-else class="rel-content">
      <view class="rel-center">
        <view class="rel-center-row">
          <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="backOrHome"><YbIcon name="chevron-left" :size="26" /></view>
          <text class="rel-h">{{ centerName }}</text>
        </view>
        <view v-if="centerItem" class="muted">{{ priceLine(centerItem) }}</view>
        <view v-if="dateLine(centerItem)" class="muted">{{ dateLine(centerItem) }}</view>
        <view v-if="echoed" class="muted">{{ echoed }}</view>
        <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="openDetail(entityId)">{{ t('rel.viewOriginal') }}</view>
      </view>

      <view class="rel-tabs">
        <view class="rel-hit" :class="{ 'is-on': tab === 'list' }" hover-class="is-press" :hover-stay-time="80" @click="tab = 'list'">{{ t('rel.tab.list') }}</view>
        <view class="rel-hit" :class="{ 'is-on': tab === 'graph' }" hover-class="is-press" :hover-stay-time="80" @click="showGraph">{{ t('rel.tab.graph') }}</view>
      </view>

      <scroll-view scroll-x class="rel-filters">
        <view v-for="key in FILTER_KEYS" :key="key" class="rel-hit" :class="{ 'is-on': typeFilter === key }" hover-class="is-press" :hover-stay-time="80" @click="typeFilter = key">{{ t('rel.filter.' + key) }}</view>
      </scroll-view>
      <view class="rel-filters">
        <view v-for="key in ['all', 'source', 'inferred']" :key="key" class="rel-hit" :class="{ 'is-on': basisFilter === key }" hover-class="is-press" :hover-stay-time="80" @click="basisFilter = key">{{ t('rel.basis.' + key) }}</view>
      </view>
      <view class="muted">{{ t('rel.count', { count: String(filtered.length) }) }}</view>
      <view v-if="partial" class="rel-note">{{ t('rel.partial') }}</view>

      <view v-if="loading" class="muted">{{ t('rel.loading') }}</view>
      <view v-else-if="failed" class="rel-block">
        <text class="muted">{{ versionMissing ? t('rel.versionUnavailable') : t('rel.failed') }}</text>
        <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="retryLoad">{{ t('rel.retry') }}</view>
      </view>
      <view v-else-if="!filtered.length" class="muted">{{ t('rel.empty') }}</view>
      <view v-else-if="tab === 'list'">
        <RelationList :groups="groups" :name-of="nameOf" :other-of="otherOf" @select="selectNode" @explore="explore" @evidence="evidenceId = $event" @detail="openDetail" />
      </view>
      <view v-else class="rel-graph">
        <canvas id="relgraph" canvas-id="relgraph" type="2d" class="rel-canvas" @touchstart="onTouchStart" @touchmove.stop.prevent="onTouchMove" @touchend="onTouchEnd" @touchcancel="onTouchCancel" />
        <view v-if="!subset.shown.length" class="muted">{{ t('rel.graphEmpty') }}</view>
        <view class="muted">{{ t('rel.graphShown', { shown: String(subset.shown.length), total: String(subset.total) }) }}</view>
        <view class="rel-filters">
          <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="expanded = !expanded">{{ expanded ? t('rel.graphCollapse') : t('rel.graphExpand') }}</view>
          <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="fitView">{{ t('rel.fitView') }}</view>
          <view v-if="origin && origin !== entityId" class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="backToStart">{{ t('rel.backToStart') }}</view>
          <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="reduceMotion = !reduceMotion">{{ reduceMotion ? t('rel.motion.full') : t('rel.motion.reduce') }}</view>
        </view>
      </view>

      <view v-if="selected" class="rel-summary">
        <text class="rel-h">{{ nameOf(selected) }}</text>
        <view v-if="selectedRelation" class="muted">{{ t('rel.type.' + selectedRelation.type) }} · {{ t('rel.basis.' + selectedRelation.basis) }}</view>
        <view class="rel-filters">
          <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="explore(selected)">{{ t('rel.setCenter') }}</view>
          <view class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="openDetail(selected)">{{ t('rel.openDetail') }}</view>
        </view>
      </view>

      <view v-if="trail.length" class="rel-hit" hover-class="is-press" :hover-stay-time="80" @click="backCenter">{{ t('rel.backCenter') }}</view>

      <AiInterpretation :entity-id="entityId" :version="echoed || pinned" :lang="lang" />
    </view>

    <EvidenceSheet :evidence-id="evidenceId" :version="echoed || pinned" @close="evidenceId = ''" />
    <AdNativeCard placement="search" />
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.rel-page { padding: 24rpx 28rpx calc(56rpx + env(safe-area-inset-bottom)); overflow-wrap: anywhere; }
.rel-h { display: block; font-size: 34rpx; font-weight: 720; margin-bottom: 10rpx; color: var(--yb-text); }
.muted { color: var(--yb-text-3); font-size: 24rpx; margin-top: 6rpx; }
.rel-note { color: var(--yb-text-3); font-size: 22rpx; margin: 12rpx 0; }
.rel-block { margin-top: 26rpx; }
.rel-input {
  box-sizing: border-box;
  width: 100%;
  min-height: 88rpx;
  margin: 18rpx 0;
  padding: 0 28rpx;
  border: 1.5rpx solid var(--yb-search-border);
  border-radius: 999rpx;
  background: var(--yb-search-bg);
  box-shadow: var(--yb-search-shadow);
  color: var(--yb-text);
  font-size: 27rpx;
}
.rel-hit {
  box-sizing: border-box;
  max-width: 100%;
  min-width: 72rpx;
  min-height: 68rpx;
  padding: 10rpx 22rpx;
  margin: 6rpx 12rpx 6rpx 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1rpx solid var(--yb-border);
  border-radius: 999rpx;
  background: var(--yb-glass);
  box-shadow: 0 2rpx 8rpx rgba(15, 23, 42, 0.03);
  color: var(--yb-text-2);
  font-size: 24rpx;
  font-weight: 500;
}
.rel-hit.is-on {
  background: var(--yb-primary);
  border-color: var(--yb-primary);
  color: #ffffff;
  font-weight: 650;
}
.rel-choice {
  display: flex;
  justify-content: flex-start;
  width: 100%;
  border-radius: 22rpx;
  padding: 18rpx 24rpx;
  margin: 10rpx 0;
}
.rel-tabs, .rel-filters, .rel-center-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6rpx; }
.rel-center {
  margin-bottom: 20rpx;
  padding: 24rpx;
  border-radius: 28rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  box-shadow: var(--yb-card-shadow);
}
.rel-summary {
  margin-top: 20rpx;
  padding: 24rpx;
  border-radius: 26rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  box-shadow: var(--yb-card-shadow);
}
.rel-tone-spec_correspondence { border-left: 3px solid var(--yb-rel-spec); }
.rel-tone-succession { border-left: 3px solid var(--yb-rel-succession); }
.rel-tone-source_mention { border-left: 3px solid var(--yb-rel-mention); }
.rel-tone-audit_constraint { border-left: 3px solid var(--yb-rel-audit); }
.rel-tone-same_class { border-left: 3px solid var(--yb-rel-class); }
.rel-canvas { width: 100%; height: 320px; border-radius: 24rpx; border: 1rpx solid var(--yb-border); }
@media (max-height: 500px) {
  .rel-canvas { height: 46vh; max-height: 320px; }
}
@media (prefers-reduced-motion: reduce) { .rel-canvas { transition: none; } }
</style>
