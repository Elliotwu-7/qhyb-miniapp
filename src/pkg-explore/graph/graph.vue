<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import ContentNotice from '../../components/ContentNotice.vue'
import HomePill from '../../components/HomePill.vue'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import AdNativeCard from '../../components/AdNativeCard.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import SearchTermsNotice from '../../components/SearchTermsNotice.vue'
import YbIcon from '../../components/YbIcon.vue'
import { drawerPrice } from '../../lib/price'
import { hospitalLevel } from '../../lib/session'
import { priceByLevel } from '../../lib/status'
import { loadSearchTerms, searchTermRevision } from '../../lib/search-terms'
import { useContentTranslation, contentRevision } from '../../lib/content'
import { tibetanFontReady } from '../../lib/font'
import { onHide, onLoad, onReady, onResize, onShareAppMessage, onShareTimeline, onShow, onUnload } from '@dcloudio/uni-app'
import {
  addDrugClassEdges,
  buildStar,
  drugColor,
  HC_COLOR,
  LABEL_FONT,
  nodeRadius,
  REL_COLOR,
  rankRelations,
  REL_ORDER,
  SPEC_COLOR,
  starLabel,
  topHub,
  type GraphData,
  type GraphNode,
} from '../../lib/graph'
import { categoryLabel, drugKindText, edgeRelText, hcKindText, locale, localeClass, t } from '../../lib/i18n'
import { CatalogVersionMismatch, loadItemSpecs, loadSpec, specAsSearchItem, specCodeOf, specNodeId, isSpecNode, type ItemSpecs, type SpecDetail } from '../../lib/nhcSpec'
import { enableShare, shareQuery } from '../../lib/share'
import { catalogReady } from '../../lib/store'
import { routeValue } from '../../lib/route'
import { orderDirectoryHits, searchCatalog } from '../../lib/search'
import { applyChrome, themeMode } from '../../lib/theme'
import { isConsumable, isDrug, isLimitedDrug, isSpec, type CatalogEdge, type SearchItem } from '../../lib/types'

const MAX_VISIBLE_LINKS = 8
onShow(() => { void loadSearchTerms() })
const { ct, original } = useContentTranslation(true)
/** 标签行高：字号 10 再留一点行距，两行才不会糊成一片。 */
const LABEL_LINE = LABEL_FONT + 6

/**
 * 一个节点的标签折行和宽度。换中心、入场、视图过渡、拖动、捏合每一帧都要画标签，
 * 而折行只取决于「译文 + 限/规前缀」，跟帧无关：算一次记在节点上，后面的帧直接取。
 * 用 WeakMap 而不是挂到节点对象上 —— 节点是布局算出来的共享结构，不往里塞字段。
 * 节点对象每次换中心都是新建的，旧的自然被回收；译文变了（语言、翻译批次、
 * 审定术语、显示原文、藏文字体）由下面的 watch 整张丢掉重算。
 * draw 和 fitView 必须用同一份：适配视图按的宽度和画出来的宽度要是同一个数。
 */
type LabelLayout = { rows: string[]; width: number }
let labelLayouts = new WeakMap<Node, LabelLayout>()

function labelLayout(node: Node): LabelLayout {
  const cached = labelLayouts.get(node)
  if (cached) return cached
  const rows = starLabel(ct(node.label), Boolean(node.limited), Boolean(node.spec))
  let widest = 0
  rows.forEach((row) => {
    let pixels = 0
    Array.from(row).forEach((char) => {
      // 藏文元音和上下加字算在前一个基字上，不另占宽度；西文按半个字宽。
      // 和 starLabelWidth 里的估算用同一套规则，环半径才不会算偏。
      if (/[ཱ-྄྆-྇ྍ-ྼ]/.test(char)) return
      pixels += /[\x00-\xff]/.test(char) ? LABEL_FONT * 0.5 : LABEL_FONT
    })
    if (pixels > widest) widest = pixels
  })
  const laid = { rows, width: widest + 14 }
  labelLayouts.set(node, laid)
  return laid
}

const graph = ref<GraphData | null>(null)
const seed = ref('')
const center = ref('')
/** 点着节点一路走下去的路径，用来「返回」 */
const trail = ref<string[]>([])
const error = ref('')
const catalogWarnings = ref(false)
const catalogLoading = ref(false)
const ready = ref(false)
const showAllLinks = ref(false)
/** 关联节点的入场只在换中心时播一次。showAllLinks 一变列表就重渲染，
 *  动画挂在列表上的话，展开「另外 N 条」会把前 8 条也从头播一遍。 */
const relatedFresh = ref(false)
let relatedFreshTimer = 0

function replayRelated() {
  relatedFresh.value = false
  clearTimeout(relatedFreshTimer)
  relatedFreshTimer = setTimeout(() => {
    relatedFresh.value = true
  }, 30) as unknown as number
}
const graphQuery = ref('')
const tibetanQuery = computed(() => /[\u0f00-\u0fff]/.test(graphQuery.value))
const activeRel = ref('')
const legendRelations = ['spec', 'name', 'audit', 'indication', 'consumable', 'hcclass', 'class', 'text']

type Node = GraphData['nodes'][number]
type Point = { x: number; y: number }
type TouchLike = { clientX?: number; clientY?: number; pageX?: number; pageY?: number; x?: number; y?: number }

const nodesRef = ref<Node[]>([])
const linksRef = ref<GraphData['links']>([])
const viewRef = ref({ x: 0, y: 0, zoom: 1 })
const canvasRef = ref<unknown>(null)
const ctxRef = ref<unknown>(null)
const dprRef = ref(1)
const sizeRef = ref({ w: 0, h: 0, left: 0, top: 0 })
const byIdRef = ref<Map<string, SearchItem>>(new Map())
const edgesRef = ref<CatalogEdge[]>([])
/** 耗材那两类边：耗材分类相近（推断）和医保智能审核规则（官方）。和目录边分开存。 */
const hcEdgesRef = ref<CatalogEdge[]>([])
/** 技术规范的节点和边：按当前中心临时取，和目录数据分开存，不混进目录。 */
const specByIdRef = ref<Map<string, SearchItem>>(new Map())
const specEdgesRef = ref<CatalogEdge[]>([])
/** 已经问过规范的中心（哪怕答案是「没有」）：避免每次切中心都重问一遍。 */
const specFetched = new Set<string>()
/** 取规范的请求序号：晚返回的旧请求不能覆盖新中心。 */
let specRequest = 0
const specWaiters: Record<string, Array<() => void>> = {}

/** 作废还在等的回调：换目录或页面收尾时，旧请求回来不该再换中心。 */
function dropSpecWaiters() {
  const keys = Object.keys(specWaiters)
  let keyIndex = 0
  while (keyIndex < keys.length) {
    specWaiters[keys[keyIndex]] = []
    keyIndex += 1
  }
}

function deliverSpec(id: string) {
  const waiting = specWaiters[id] || []
  specWaiters[id] = []
  let waiterIndex = 0
  let waiter: (() => void) | undefined
  while (waiterIndex < waiting.length) {
    waiter = waiting[waiterIndex]
    waiterIndex += 1
    waiter()
  }
}

function loadSpecsFor(id: string, onReady?: () => void) {
  if (specFetched.has(id)) {
    if (onReady) onReady()
    return
  }
  if (onReady) specWaiters[id] = (specWaiters[id] || []).concat([onReady])
  if ((specWaiters[id] || []).length > (onReady ? 1 : 0)) return
  // 只读当前的作废序号，不在这里递增：同一个编号的请求合并成一次，
  // 但每个等待方都要收到回调。递增只发生在换目录和页面收尾，那两处会先清空等待方。
  const version = specRequest
  const asked = center.value
  void fetchSpecNeighbors(id).then((result) => {
    if (version !== specRequest) return
    // 失败（result 为 null）不记入「已查询」：下一次进这个中心还要再问，不能把没问到当成没有规范。
    // 等待方也先放掉，否则下一次会以为请求还在飞、不再问。
    if (!result) {
      specWaiters[id] = []
      return
    }
    specFetched.add(id)
    const added = addSpecNeighbors(result.items, result.edges)
    deliverSpec(id)
    // 没有等待方的那次是为当前中心补规范。补完时中心已经换过，就只把数据留下，不挪图。
    if (!onReady && added && center.value === asked) applyCenter(id, false)
  }).catch((err) => {
    if (version !== specRequest) return
    specWaiters[id] = []
    // 版本对不上是明确的状态，不是普通的没取到：告诉用户这一页是旧目录，别把两版关系混着看。
    if (err instanceof CatalogVersionMismatch) specError.value = t('graph.versionMismatch')
  })
}

const allEdges = computed(() => edgesRef.value.concat(specEdgesRef.value, hcEdgesRef.value))

function graphItem(id: string): SearchItem | undefined {
  return specByIdRef.value.get(id) || byIdRef.value.get(id)
}

const dark = computed(() => themeMode.value === 'dark')
const palette = computed(() =>
  dark.value
    ? {
        surface: '#0f172a',
        surfaceGlow: 'rgba(59, 130, 246, 0.14)',
        text: '#f1f5f9',
        muted: '#94a3b8',
        border: 'rgba(148, 163, 184, 0.22)',
        primary: '#60a5fa',
        primarySoft: 'rgba(59, 130, 246, 0.22)',
        service: '#1e293b',
        serviceStroke: '#60a5fa',
        spec: '#818cf8',
        specStroke: '#0f172a',
        hc: '#2dd4bf',
        hcStroke: '#0f172a',
        dot: 'rgba(148, 163, 184, 0.16)',
        orbit: 'rgba(96, 165, 250, 0.14)',
        labelBg: 'rgba(20, 30, 48, 0.92)',
        labelBorder: 'rgba(148, 163, 184, 0.26)',
        edgePillBg: 'rgba(15, 23, 42, 0.88)',
      }
    : {
        surface: '#f8fbff',
        surfaceGlow: 'rgba(37, 99, 235, 0.08)',
        text: '#0f172a',
        muted: '#64748b',
        border: 'rgba(15, 23, 42, 0.09)',
        primary: '#2563eb',
        primarySoft: '#eef4ff',
        service: '#eff6ff',
        serviceStroke: '#3b82f6',
        spec: SPEC_COLOR,
        specStroke: '#ffffff',
        hc: HC_COLOR,
        hcStroke: '#ffffff',
        dot: 'rgba(100, 116, 139, 0.18)',
        orbit: 'rgba(37, 99, 235, 0.1)',
        labelBg: 'rgba(255, 255, 255, 0.94)',
        labelBorder: 'rgba(15, 23, 42, 0.09)',
        edgePillBg: 'rgba(255, 255, 255, 0.9)',
      },
)

const stats = computed(() => {
  const g = graph.value
  if (!g || !g.nodes.length) return { drugs: 0, services: 0, specs: 0, hc: 0, links: 0, dropped: 0 }
  const drugs = g.nodes.filter((node) => node.drug).length
  const specs = g.nodes.filter((node) => node.spec).length
  const hc = g.nodes.filter((node) => node.hc).length
  return { drugs, services: g.nodes.length - drugs - specs - hc, specs, hc, links: g.links.length, dropped: g.dropped }
})

const selectedItem = computed(() => (center.value ? graphItem(center.value) || null : null))
const backItem = computed(() => {
  const id = trail.value[trail.value.length - 1]
  return id ? graphItem(id) || null : null
})

const headText = computed(() => {
  const g = graph.value
  if (!g || g.nodes.length <= 1) return t('graph.emptyHead')
  return t('graph.centerHead', { name: ct(selectedItem.value?.name), count: g.nodes.length - 1 })
})

const zoomLabel = computed(() => `${Math.round(viewRef.value.zoom * 100)}%`)
const graphEmpty = computed(() => Boolean(graph.value && graph.value.nodes.length <= 1))

let graphSearchTimer = 0
let graphSearchVersion = 0
const graphResults = ref<SearchItem[]>([])
/** 下拉结果的入场只在「换了一批结果」时播一次。挂在列表上又每敲一个字
 *  重渲染的话，边打字边看会一直从头淡入。 */
const resultsFresh = ref(false)
let resultsFreshTimer = 0

function replayResults() {
  resultsFresh.value = false
  clearTimeout(resultsFreshTimer)
  resultsFreshTimer = setTimeout(() => {
    resultsFresh.value = true
  }, 30) as unknown as number
}

function refreshGraphResults() {
  const version = ++graphSearchVersion
  const query = graphQuery.value
  if (graphSearchTimer) clearTimeout(graphSearchTimer)
  if (!query.trim()) {
    graphResults.value = []
    return
  }
  // 目录有几万条，每敲一个字就整库检索会把输入卡住。等一拍再算，连着打字只算最后一次。
  graphSearchTimer = setTimeout(() => {
    if (version !== graphSearchVersion) return
    const next = orderDirectoryHits(searchCatalog(graphCatalog(), query)).slice(0, 6)
    const prev = graphResults.value
    graphResults.value = next
    if (next.length && next.map((item) => item.id).join('\u0000') !== prev.map((item) => item.id).join('\u0000')) replayResults()
  }, 80) as unknown as number
}

watch(graphQuery, refreshGraphResults)

// 同一对节点可能同时有多条关系（官方审核规则和推断名称可以并存）。
// 列表里每条关系各占一行，不按关系类型高低取舍：关系类型不是可信度。
const selectedLinks = computed(() => {
  const id = center.value
  if (!id) return []
  const rows: Array<{ id: string; name: string; rel: string; src: string; code: string; spec: boolean; page: number }> = []
  allEdges.value.forEach((edge) => {
    let other = ''
    if (edge.drugId === id) other = edge.serviceId
    else if (edge.serviceId === id) other = edge.drugId
    if (!other) return
    const item = graphItem(other)
    if (!item) return
    rows.push({ id: other, name: item.name, rel: edge.rel, src: edge.src, code: item.code || '', spec: isSpec(item), page: Number(item.page || 0) })
  })
  // rankRelations 只是把同一批对象重新排个序，返回类型比行窄，这里按行的类型看回去。
  const ranked = rankRelations(rows) as typeof rows
  ranked.forEach((row, i) => { rows[i] = row })
  return rows
})

const relChips = computed(() => {
  const counts = new Map<string, number>()
  selectedLinks.value.forEach((row) => {
    counts.set(row.rel, (counts.get(row.rel) || 0) + 1)
  })
  const out: Array<{ rel: string; label: string; count: number; color: string }> = []
  legendRelations.forEach((rel) => {
    const count = counts.get(rel) || 0
    if (count > 0) out.push({ rel, label: edgeRelText(rel), count, color: REL_COLOR[rel] || '#64748b' })
  })
  return out
})

const filteredSelectedLinks = computed(() => {
  if (!activeRel.value) return selectedLinks.value
  return selectedLinks.value.filter((row) => row.rel === activeRel.value)
})

const visibleSelectedLinks = computed(() =>
  showAllLinks.value ? filteredSelectedLinks.value : filteredSelectedLinks.value.slice(0, MAX_VISIBLE_LINKS),
)
const hiddenSelectedLinks = computed(() => Math.max(0, filteredSelectedLinks.value.length - MAX_VISIBLE_LINKS))

const selectedPriceSummary = computed(() => {
  const cur = selectedItem.value
  if (!cur || isDrug(cur) || isSpec(cur)) return ''
  if (isConsumable(cur)) return cur.hcPrice || ''
  return drawerPrice(priceByLevel(cur, hospitalLevel.value))
})

function toggleRelFilter(rel: string) {
  activeRel.value = activeRel.value === rel ? '' : rel
  showAllLinks.value = false
  draw()
}

/** 技术规范和医保智能审核规则都是原文对应，不是推断，别跟着别的边一起标「推断关系」。 */
function relatedRel(row: { rel: string; spec: boolean; page: number }) {
  if (row.spec) return t('graph.specRel', { page: row.page })
  if (row.rel === 'audit') return `${edgeRelText('audit')} · ${t('graph.official')}`
  return `${edgeRelText(row.rel)} · ${t('graph.inferred')}`
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function traceRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function draw() {
  const ctx = ctxRef.value as CanvasRenderingContext2D | null
  const canvas = canvasRef.value as { width: number; height: number } | null
  if (!ctx || !canvas) return
  const w = sizeRef.value.w
  const h = sizeRef.value.h
  const zoom = viewRef.value.zoom
  const p = palette.value
  const filterRel = activeRel.value
  ctx.setTransform(dprRef.value, 0, 0, dprRef.value, 0, 0)
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = p.surface
  ctx.fillRect(0, 0, w, h)

  // 柔和星云径向氛围光
  const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 10, w * 0.5, h * 0.45, Math.max(w, h) * 0.68)
  bgGrad.addColorStop(0, p.surfaceGlow)
  bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, w, h)

  ctx.save()
  ctx.translate(w / 2 + viewRef.value.x, h / 2 + viewRef.value.y)
  ctx.scale(zoom, zoom)

  // 极简点阵底纹（替代传统死板方格线）
  const reach = Math.max(w, h) / zoom + 60
  const dotStep = 34
  const startX = Math.floor(-reach / dotStep) * dotStep
  const startY = Math.floor(-reach / dotStep) * dotStep
  ctx.fillStyle = p.dot
  let gx = startX
  let gy = startY
  while (gx <= reach) {
    gy = startY
    while (gy <= reach) {
      ctx.fillRect(gx - 0.8 / zoom, gy - 0.8 / zoom, 1.6 / zoom, 1.6 / zoom)
      gy += dotStep
    }
    gx += dotStep
  }

  // 同心轨道环：让中心—邻居星形结构更具层次感
  let orbitR = 0
  if (nodesRef.value.length > 1) {
    const firstOuter = nodesRef.value[1]
    orbitR = Math.sqrt(firstOuter.x * firstOuter.x + firstOuter.y * firstOuter.y)
    if (orbitR > 20) {
      ctx.save()
      ctx.strokeStyle = p.orbit
      ctx.lineWidth = 1.2 / zoom
      ctx.setLineDash?.([4 / zoom, 6 / zoom])
      ctx.beginPath()
      ctx.arc(0, 0, orbitR, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }
  }

  // 筛选态下记住哪些外围节点有匹配边
  const matchedNodeIds = new Set<string>()
  if (filterRel) {
    linksRef.value.forEach((link) => {
      if (link.rel !== filterRel) return
      const a = nodesRef.value[link.a]
      const b = nodesRef.value[link.b]
      if (a) matchedNodeIds.add(a.id)
      if (b) matchedNodeIds.add(b.id)
    })
  }

  // 柔和微弧连线 + 关系胶囊标签
  let linkAlpha = 0
  let linkAlphaB = 0
  let midX = 0
  let midY = 0
  let ctrlX = 0
  let ctrlY = 0
  let dx = 0
  let dy = 0
  let edgeColor = ''
  let linkDim = 1
  const drawnMidKeys = new Set<string>()
  linksRef.value.forEach((link, idx) => {
    const a = nodesRef.value[link.a]
    const b = nodesRef.value[link.b]
    if (!a || !b) return
    linkAlpha = nodeRevealOf(a.id, link.a === 0)
    linkAlphaB = nodeRevealOf(b.id, link.b === 0)
    if (linkAlphaB < linkAlpha) linkAlpha = linkAlphaB
    linkDim = !filterRel || link.rel === filterRel ? 1 : 0.14
    dx = b.x - a.x
    dy = b.y - a.y
    const bend = (idx % 2 === 0 ? 1 : -1) * 0.1
    ctrlX = (a.x + b.x) / 2 - dy * bend
    ctrlY = (a.y + b.y) / 2 + dx * bend
    edgeColor = REL_COLOR[link.rel] || p.muted
    ctx.strokeStyle = edgeColor
    ctx.globalAlpha = (filterRel && link.rel === filterRel ? 0.85 : 0.52) * linkAlpha * linkDim
    ctx.lineWidth = (filterRel && link.rel === filterRel ? 2.2 : 1.6) / zoom
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.quadraticCurveTo(ctrlX, ctrlY, b.x, b.y)
    ctx.stroke()

    // 在弧线中点绘制轻量关系标签（缩放清晰且节点不拥挤时）
    const pairKey = `${link.a}-${link.b}`
    if (zoom >= 0.72 && linkDim > 0.5 && !drawnMidKeys.has(pairKey)) {
      drawnMidKeys.add(pairKey)
      midX = 0.25 * a.x + 0.5 * ctrlX + 0.25 * b.x
      midY = 0.25 * a.y + 0.5 * ctrlY + 0.25 * b.y
      const relTxt = edgeRelText(link.rel).split('/')[0].slice(0, 4)
      ctx.font = `600 ${8.5}px sans-serif`
      const tw = relTxt.length * 8.5 + 10
      const th = 14
      ctx.globalAlpha = 0.9 * linkAlpha
      ctx.fillStyle = p.edgePillBg
      traceRoundRect(ctx, midX - tw / 2, midY - th / 2, tw, th, 7)
      ctx.fill()
      ctx.strokeStyle = edgeColor
      ctx.lineWidth = 0.8 / zoom
      ctx.globalAlpha = 0.4 * linkAlpha
      ctx.stroke()
      ctx.globalAlpha = 0.92 * linkAlpha
      ctx.fillStyle = edgeColor
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(relTxt, midX, midY + 0.4)
    }
  })

  // 绘制节点（中心节点带双层呼吸光晕）
  let nodeDim = 1
  nodesRef.value.forEach((node, i) => {
    const isCenter = i === 0
    const r = nodeRadius(node) + (isCenter ? 3.5 : 1)
    const reveal = nodeRevealOf(node.id, isCenter)
    nodeDim = isCenter || !filterRel || matchedNodeIds.has(node.id) ? 1 : 0.2
    ctx.globalAlpha = reveal * nodeDim
    ctx.save()
    ctx.translate(node.x, node.y)
    ctx.scale(0.84 + 0.16 * reveal, 0.84 + 0.16 * reveal)
    ctx.translate(-node.x, -node.y)
    if (isCenter) {
      ctx.globalAlpha = 0.1 * reveal
      ctx.fillStyle = p.primary
      ctx.beginPath()
      ctx.arc(node.x, node.y, r + 14, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 0.2 * reveal
      ctx.beginPath()
      ctx.arc(node.x, node.y, r + 7, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = reveal
    }
    ctx.fillStyle = node.drug ? drugColor(node.drugKind, p.primary) : node.spec ? p.spec : node.hc ? p.hc : p.service
    ctx.strokeStyle = isCenter ? p.primary : node.drug ? '#ffffff' : node.spec ? p.specStroke : node.hc ? p.hcStroke : p.serviceStroke
    ctx.lineWidth = (isCenter ? 2.8 : 1.5) / zoom
    if (node.drug) {
      ctx.beginPath()
      ctx.arc(node.x, node.y, r, 0, Math.PI * 2)
    } else if (node.spec) {
      ctx.beginPath()
      ctx.moveTo(node.x, node.y - r * 1.08)
      ctx.lineTo(node.x + r * 1.08, node.y)
      ctx.lineTo(node.x, node.y + r * 1.08)
      ctx.lineTo(node.x - r * 1.08, node.y)
      ctx.closePath()
    } else if (node.hc) {
      ctx.beginPath()
      ctx.moveTo(node.x, node.y - r * 1.15)
      ctx.lineTo(node.x + r * 1.05, node.y + r * 0.82)
      ctx.lineTo(node.x - r * 1.05, node.y + r * 0.82)
      ctx.closePath()
    } else {
      traceRoundRect(ctx, node.x - r, node.y - r, r * 2, r * 2, Math.max(4, r * 0.42))
    }
    ctx.fill()
    ctx.stroke()
    if (node.limited) {
      ctx.fillStyle = '#f59e0b'
      ctx.beginPath()
      ctx.arc(node.x + r * 0.72, node.y - r * 0.72, 3.2 / zoom, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  })

  // 圆角磨砂胶囊标签底盘
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `600 ${LABEL_FONT}px ${locale.value === 'bo' ? '"QhybTibetan", ' : ''}sans-serif`
  let labelReveal = 0
  let labelScale = 0
  let labelTop = 0
  let pillW = 0
  let pillH = 0
  nodesRef.value.forEach((node, i) => {
    const isCenter = i === 0
    const laid = labelLayout(node)
    const rows = laid.rows
    pillW = laid.width + 6
    pillH = rows.length * LABEL_LINE + 6
    labelReveal = nodeRevealOf(node.id, isCenter)
    nodeDim = isCenter || !filterRel || matchedNodeIds.has(node.id) ? 1 : 0.22
    labelScale = 0.84 + 0.16 * labelReveal
    labelTop = node.y * labelScale + nodeRadius(node) + (isCenter ? 10 : 7)
    ctx.globalAlpha = 0.95 * labelReveal * nodeDim
    ctx.fillStyle = isCenter ? p.primary : p.labelBg
    traceRoundRect(ctx, node.x * labelScale - pillW / 2, labelTop - 3, pillW, pillH, 8)
    ctx.fill()
    if (!isCenter) {
      ctx.strokeStyle = p.labelBorder
      ctx.lineWidth = 0.9 / zoom
      ctx.stroke()
    }
    ctx.fillStyle = isCenter ? '#ffffff' : p.text
    rows.forEach((row, rowIndex) => {
      ctx.fillText(row, node.x * labelScale, labelTop + LABEL_LINE * (rowIndex + 0.5))
    })
  })

  ctx.globalAlpha = 1
  ctx.restore()
}

function localPoint(touch: TouchLike): Point {
  const left = sizeRef.value.left
  const top = sizeRef.value.top
  // 只用 clientX/clientY：它和量到的画布 rect 是同一个坐标系。
  // pageX/pageY 含滚动偏移，减一个视口 rect 会在页面滚动后点偏。
  // 两者都没有时退回 x/y，微信 2d 画布里那是相对画布的坐标。
  if (typeof touch.clientX === 'number' && typeof touch.clientY === 'number') return { x: touch.clientX - left, y: touch.clientY - top }
  return { x: Number(touch.x || 0), y: Number(touch.y || 0) }
}

/** 重新量画布在页面上的位置。异步的，所以手势开始时发起，后续移动用新量到的值。 */
function refreshCanvasRect() {
  if (!graphPageActive || !graphPageReady) return
  const query = uni.createSelectorQuery()
  query
    .select('#graph')
    .fields({ rect: true, size: true })
    .exec((res) => {
      if (!graphPageActive || !graphPageReady) return
      const first = res && res[0]
      if (!first || typeof first.left !== 'number') return
      sizeRef.value = { w: first.width || sizeRef.value.w, h: first.height || sizeRef.value.h, left: first.left, top: first.top }
    })
}

function toWorld(localX: number, localY: number) {
  const w = sizeRef.value.w
  const h = sizeRef.value.h
  return {
    x: (localX - w / 2 - viewRef.value.x) / viewRef.value.zoom,
    y: (localY - h / 2 - viewRef.value.y) / viewRef.value.zoom,
  }
}

function nodeAt(localX: number, localY: number): number {
  const p = toWorld(localX, localY)
  let hit = -1
  nodesRef.value.forEach((node, i) => {
    const r = nodeRadius(node) + 14
    const dx = p.x - node.x
    const dy = p.y - node.y
    if (dx * dx + dy * dy <= r * r) hit = i
  })
  return hit
}

let panning = false
let moved = false
let lastPoint: Point = { x: 0, y: 0 }
let pinching = false
let pinchDistance = 0
let pinchZoom = 1
let pinchWorld: Point = { x: 0, y: 0 }
/** 换中心时的视图过渡。拖动或捏合一开始就把进行中的过渡作废，免得手指和动画抢位置。 */
let viewTweenToken = 0
let viewTweenTimer = 0
const VIEW_TWEEN_MS = 260
/** 节点入场：中心先亮，邻居按环上的顺序错开一小拍淡入并放大到原位。 */
let nodeRevealToken = 0
let nodeRevealTimer = 0
let nodeRevealAt = 0
let nodeRevealOrder: string[] = []
/** 节点编号到入场顺序的对照，跟着 nodeRevealOrder 一起换。
 *  draw 一帧里每个节点、每条边都要查一次顺序，数组 indexOf 是从头找，
 *  这一下提到换中心时算好，帧里只剩一次取数。 */
let nodeRevealIndex = new Map<string, number>()
const NODE_REVEAL_MS = 240
const NODE_REVEAL_STAGGER = 26

function nodeRevealOf(id: string, centerNode: boolean): number {
  if (!nodeRevealAt) return 1
  const order = nodeRevealIndex.get(id)
  const delay = (centerNode ? 0 : (order === undefined ? 0 : order) + 1) * NODE_REVEAL_STAGGER
  const t = (Date.now() - nodeRevealAt - delay) / NODE_REVEAL_MS
  if (t >= 1) return 1
  if (t <= 0) return 0
  return 1 - (1 - t) * (1 - t) * (1 - t)
}

function startNodeReveal() {
  const token = ++nodeRevealToken
  nodeRevealAt = Date.now()
  nodeRevealOrder = nodesRef.value.map((node) => node.id)
  nodeRevealIndex = new Map<string, number>()
  nodeRevealOrder.forEach((nodeId, i) => {
    nodeRevealIndex.set(nodeId, i)
  })
  // 用画布自己的逐帧回调而不是 setTimeout 每隔 16 毫秒重画：setTimeout 没有跟屏幕刷新对齐，
  // 到点了才排进队列，帧就挤在一起，入场看起来一顿一顿。回调里不另开块级声明，
  // 降级 ES5 时 var 提升会顶掉上面的参数，见 README。
  const canvas = canvasRef.value as { requestAnimationFrame?: (cb: () => void) => number } | null
  const schedule = canvas && canvas.requestAnimationFrame
    ? (cb: () => void) => canvas.requestAnimationFrame!(cb)
    : (cb: () => void) => setTimeout(cb, 16) as unknown as number
  const step = () => {
    if (token !== nodeRevealToken) return
    draw()
    if (Date.now() - nodeRevealAt < NODE_REVEAL_MS + NODE_REVEAL_STAGGER * nodeRevealOrder.length) {
      nodeRevealTimer = schedule(step)
    } else {
      nodeRevealAt = 0
      draw()
    }
  }
  nodeRevealTimer = schedule(step)
}

function distance(a: Point, b: Point) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2)
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/**
 * 捏合的开头和后续各自成函数，而不是在 onTouchStart/onTouchMove 里写成 if 块。
 * 块里的 const 被压缩器改名后可能和外面的参数同名（e/a/u 之类），微信把 ES6 降成 ES5 时
 * `var` 提升会顶掉参数 —— scripts/check_es5_shadow.mjs 专门拦这个，实测就是这么报出来的。
 * 拆成独立函数后函数体内没有嵌套的块级声明，压缩器怎么改名都撞不上参数。
 */
function beginPinch(touches: TouchLike[]): boolean {
  if (touches.length < 2) return false
  viewTweenToken += 1
  const first = localPoint(touches[0])
  const second = localPoint(touches[1])
  const spot = midpoint(first, second)
  pinching = true
  pinchDistance = Math.max(1, distance(first, second))
  pinchZoom = viewRef.value.zoom
  pinchWorld = toWorld(spot.x, spot.y)
  panning = false
  moved = true
  return true
}

function trackPinch(touches: TouchLike[]): boolean {
  if (touches.length < 2) return false
  const first = localPoint(touches[0])
  const second = localPoint(touches[1])
  const spot = midpoint(first, second)
  // 两指中点钉在原来的世界坐标上，缩放才不会往左上角跑
  const zoom = clamp((pinchZoom * distance(first, second)) / pinchDistance, 0.6, 2.4)
  viewRef.value.zoom = zoom
  viewRef.value.x = spot.x - sizeRef.value.w / 2 - pinchWorld.x * zoom
  viewRef.value.y = spot.y - sizeRef.value.h / 2 - pinchWorld.y * zoom
  draw()
  return true
}

/** 窗口尺寸变化只重量画布位置，不改缩放。单独声明是因为解绑要和注册用同一个函数引用。 */
function onGraphWindowResize() {
  refreshCanvasRect()
}

let startPoint: Point = { x: 0, y: 0 }

function onTouchStart(e: { touches: TouchLike[] }) {
  const touches = e.touches || []
  // 手势一开始就重新量画布位置：页面上方内容很高，滚动之后当初量的 rect 已经不准。
  refreshCanvasRect()
  if (beginPinch(touches)) return
  const touch = touches[0]
  if (!touch) return
  viewTweenToken += 1
  startPoint = localPoint(touch)
  lastPoint = startPoint
  panning = true
  moved = false
}

function onTouchMove(e: { touches: TouchLike[] }) {
  const touches = e.touches || []
  if (pinching && trackPinch(touches)) return
  const touch = touches[0]
  if (!touch) return
  const point = localPoint(touch)
  const dx = point.x - lastPoint.x
  const dy = point.y - lastPoint.y
  // 按从起点算起的总位移判断是不是拖动：一连串各自不到 3px 的慢拖加起来照样是拖动，
  // 不能因为每一步都很小就在松手时当成一次点击。
  const totalX = point.x - startPoint.x
  const totalY = point.y - startPoint.y
  if (totalX * totalX + totalY * totalY > 36) moved = true
  lastPoint = point
  if (panning) {
    viewRef.value.x += dx
    viewRef.value.y += dy
    draw()
  }
}

function onTouchEnd() {
  if (pinching) {
    pinching = false
    panning = false
    return
  }
  // 判断和取点都摊在函数体一层：块里的 const 会被压缩器改成短名，
  // 降级 ES5 时提到函数顶，压掉同名引用（同 check_es5_shadow 的那类）。
  const wasTap = panning && !moved
  panning = false
  if (!wasTap) return
  // 0 是中心自己，点它没有意义
  const hit = nodeAt(lastPoint.x, lastPoint.y)
  if (hit > 0) focusNode(nodesRef.value[hit].id)
}

/** 系统取消手势（来电、手势被打断）只收尾，不当成一次点击。 */
function onTouchCancel() {
  pinching = false
  panning = false
  moved = false
}

/** 电脑端鼠标拖拽、滚轮缩放与点击节点聚焦支持 */
function onMouseDown(e: { clientX?: number; clientY?: number }) {
  refreshCanvasRect()
  viewTweenToken += 1
  startPoint = localPoint(e)
  lastPoint = startPoint
  panning = true
  moved = false
}

function onMouseMove(e: { clientX?: number; clientY?: number }) {
  if (!panning) return
  const point = localPoint(e)
  const dx = point.x - lastPoint.x
  const dy = point.y - lastPoint.y
  const totalX = point.x - startPoint.x
  const totalY = point.y - startPoint.y
  if (totalX * totalX + totalY * totalY > 25) moved = true
  lastPoint = point
  viewRef.value.x += dx
  viewRef.value.y += dy
  draw()
}

function onMouseUp() {
  if (!panning) return
  const wasClick = !moved
  panning = false
  if (!wasClick) return
  const hit = nodeAt(lastPoint.x, lastPoint.y)
  if (hit > 0) focusNode(nodesRef.value[hit].id)
}

function onWheel(e: { deltaY?: number }) {
  const delta = (e.deltaY || 0) > 0 ? -0.12 : 0.12
  zoomBy(delta)
}

/** 换中心：重算星形、视图平滑过渡过去。位置是确定算出来的，过渡只改缩放和平移，不会跳错。
 *  历史只在切换真的成功之后记：编号在目录里不存在时 applyCenter 返回 false，
 *  中心没动，路径也不该被这一下改写。 */
function focusNode(id: string, push = true) {
  if (id === center.value) return false
  const previous = center.value
  const ready = !isSpecNode(id) || specFetched.has(id)
  if (ready) {
    const switched = applyCenter(id)
    if (!switched) return false
    if (push && previous) trail.value = [...trail.value, previous]
    loadSpecsFor(id)
    return true
  }
  // 规范节点要等数据到了才画得出，那就等到了再换中心 —— 先换会闪一个空图。
  // 等到的时候中心可能已经变过，变过就不再换、也不补记历史。
  loadSpecsFor(id, () => {
    if (center.value !== previous) return
    const switched = applyCenter(id)
    if (!switched) return
    if (push && previous) trail.value = [...trail.value, previous]
  })
  return false
}

function applyCenter(id: string, resetQuery = true) {
  const built = buildStar(allEdges.value, mergedById(), id)
  if (!built.nodes.length) return false
  graph.value = built
  nodesRef.value = built.nodes
  linksRef.value = built.links
  center.value = built.center
  activeRel.value = ''
  showAllLinks.value = false
  replayRelated()
  if (resetQuery) graphQuery.value = ''
  // 先开入场计时再适配：fitView 在位移很小的时候会当场 draw 一次，
  // 计时还没开的话那一帧节点是满不透明的，下一帧才跳回 0 开始淡入。
  startNodeReveal()
  fitView()
  return true
}

/** 合并后的节点表按两张源表的身份记一份。
 *  buildStar 的邻接缓存认的就是这张表的身份：每次调用都 new Map 的话，
 *  换中心时整张邻接表都会重算一遍。规范节点是后来才并进去的，所以规范表变了也要重做。 */
let mergedByIdCache: { base: Map<string, SearchItem>; spec: Map<string, SearchItem>; out: Map<string, SearchItem> } | null = null

function mergedById(): Map<string, SearchItem> {
  const base = byIdRef.value
  const spec = specByIdRef.value
  if (mergedByIdCache && mergedByIdCache.base === base && mergedByIdCache.spec === spec) return mergedByIdCache.out
  const out = new Map<string, SearchItem>(base)
  spec.forEach((item, id) => out.set(id, item))
  mergedByIdCache = { base, spec, out }
  return out
}

/** 图谱搜索框每敲一个字都要把整张节点表摊成数组再检索。节点表只在目录
 *  重新加载时才换，摊出来的数组按表的身份记一份，连着打字就不用每次重摊。 */
let graphCatalogCache: { base: Map<string, SearchItem>; out: SearchItem[] } | null = null

function graphCatalog(): SearchItem[] {
  const base = byIdRef.value
  if (graphCatalogCache && graphCatalogCache.base === base) return graphCatalogCache.out
  const out = Array.from(base.values())
  graphCatalogCache = { base, out }
  return out
}

/**
 * 取这个中心的规范关系。规范是定价的上游，所以两个方向都要：
 * 收费项目问「我由哪些规范形成」，规范问「我形成了哪些收费项目」。
 */
async function fetchSpecNeighbors(id: string): Promise<{ items: SearchItem[]; edges: CatalogEdge[] } | null> {
  const items: SearchItem[] = []
  const edges: CatalogEdge[] = []
  let detail: SpecDetail | null = null
  let node: SearchItem | null = null
  let links: ItemSpecs | null = null
  if (isSpecNode(id)) {
    // 网络错误在这里抛出去：调用方不把这次记成已查询，下一次还能再问。
    // 只有服务端明确说「没有这条规范」才是真的空，那种才记下来不再问。
    detail = await loadSpec(specCodeOf(id))
    if (!detail) return { items, edges }
    node = specAsSearchItem(detail.spec)
    items.push(node)
    detail.items.forEach((serviceId) => {
      edges.push({ drugId: id, serviceId, rel: 'spec', src: 'nhc-spec' })
    })
    return { items, edges }
  }
  links = await loadItemSpecs(id)
  if (links.failed) return null
  links.specs.forEach((spec) => {
    const specNode = specAsSearchItem(spec)
    items.push(specNode)
    edges.push({ drugId: specNode.id, serviceId: id, rel: 'spec', src: 'nhc-spec' })
  })
  return { items, edges }
}

/** 已经取到的规范节点只增不减：来回切中心时不必重取，也不会把上一张图撕掉。 */
function addSpecNeighbors(items: SearchItem[], edges: CatalogEdge[]): boolean {
  const next = new Map(specByIdRef.value)
  const seen = new Set<string>()
  const added: CatalogEdge[] = []
  let changed = false
  items.forEach((item) => {
    if (!next.has(item.id)) {
      next.set(item.id, item)
      changed = true
    }
  })
  if (changed) specByIdRef.value = next
  if (!edges.length) return changed
  allEdges.value.forEach((edge) => seen.add(`${edge.drugId}\u0000${edge.serviceId}`))
  edges.forEach((edge) => {
    const key = `${edge.drugId}\u0000${edge.serviceId}`
    if (seen.has(key)) return
    seen.add(key)
    added.push(edge)
  })
  if (added.length) {
    specEdgesRef.value = specEdgesRef.value.concat(added)
    changed = true
  }
  return changed
}

function goBack() {
  const previous = trail.value[trail.value.length - 1]
  if (!previous) return
  trail.value = trail.value.slice(0, -1)
  focusNode(previous, false)
}

function focusSearchItem(item: SearchItem) {
  graphQuery.value = ''
  graphResults.value = []
  focusNode(item.id)
}

function beginViewTween(targetZoom: number, targetX: number, targetY: number) {
  const fromZoom = viewRef.value.zoom
  const fromX = viewRef.value.x
  const fromY = viewRef.value.y
  if (Math.abs(fromZoom - targetZoom) < 0.01 && Math.abs(fromX - targetX) < 1 && Math.abs(fromY - targetY) < 1) {
    viewRef.value.zoom = targetZoom
    viewRef.value.x = targetX
    viewRef.value.y = targetY
    draw()
    return
  }
  const token = ++viewTweenToken
  const started = Date.now()
  // 和入场同一套逐帧回调：setTimeout 不跟屏幕刷新对齐，平移会一顿一顿。
  // 回调里不另开块级声明，降级 ES5 时 var 提升会顶掉上面的参数，见 README。
  const canvas = canvasRef.value as { requestAnimationFrame?: (cb: () => void) => number } | null
  const schedule = canvas && canvas.requestAnimationFrame
    ? (cb: () => void) => canvas.requestAnimationFrame!(cb)
    : (cb: () => void) => setTimeout(cb, 16) as unknown as number
  const step = () => {
    if (token !== viewTweenToken) return
    const t = Math.min(1, (Date.now() - started) / VIEW_TWEEN_MS)
    const k = 1 - (1 - t) * (1 - t) * (1 - t)
    viewRef.value.zoom = fromZoom + (targetZoom - fromZoom) * k
    viewRef.value.x = fromX + (targetX - fromX) * k
    viewRef.value.y = fromY + (targetY - fromY) * k
    draw()
    if (t < 1) viewTweenTimer = schedule(step)
  }
  viewTweenTimer = schedule(step)
}

/**
 * 把整张图缩放到刚好装下。布局是确定的，所以这一次适配就是终态 ——
 * 旧版只在 initCanvas 里调一次，那时节点还摆在初始圆环上，力导向随后把图摊开，
 * 缩放就永远停在了错误的档位上（实测总览被撑到 140%，四周全被裁掉）。
 * 边界按「节点圆 + 标签」一起算，标签也就不会被切掉。
 */
function fitView() {
  const nodes = nodesRef.value
  if (!nodes.length) return
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  nodes.forEach((node) => {
    const r = nodeRadius(node)
    const laid = labelLayout(node)
    const half = laid.width / 2
    const left = Math.min(node.x - r, node.x - half)
    const right = Math.max(node.x + r, node.x + half)
    const top = node.y - r
    // 标签一律画在节点下方，两行时底盘要按两行留，否则最低那个节点的第二行会被切掉。
    const bottom = node.y + r + 6 + laid.rows.length * LABEL_LINE
    if (left < minX) minX = left
    if (right > maxX) maxX = right
    if (top < minY) minY = top
    if (bottom > maxY) maxY = bottom
  })
  const width = Math.max(80, maxX - minX)
  const height = Math.max(80, maxY - minY)
  const pad = 16
  const targetZoom = clamp(
    Math.min((sizeRef.value.w - pad * 2) / width, (sizeRef.value.h - pad * 2) / height),
    0.6,
    1.6,
  )
  beginViewTween(targetZoom, -((minX + maxX) / 2) * targetZoom, -((minY + maxY) / 2) * targetZoom)
}

function zoomBy(delta: number) {
  // 手动缩放是点一下到位，不跟视图过渡抢：先把进行中的过渡停掉，再直接落在新档位上。
  viewTweenToken += 1
  viewRef.value.zoom = clamp(viewRef.value.zoom + delta, 0.6, 2.4)
  draw()
}
function resetView() {
  trail.value = []
  if (seed.value && seed.value !== center.value) focusNode(seed.value, false)
  else fitView()
}

function openItem(id: string) {
  // 技术规范没有价格，也没有目录详情页，进的是规范自己的页面。
  if (isSpecNode(id)) {
    uni.navigateTo({ url: `/pkg-docs/spec/spec?code=${encodeURIComponent(specCodeOf(id))}` })
    return
  }
  const hit = byIdRef.value.get(id)
  if (!hit) return
  const key = isDrug(hit) ? 'drug' : 'id'
  uni.navigateTo({ url: `/pages/detail/detail?${key}=${encodeURIComponent(id)}` })
}

function initCanvas() {
  if (!graphPageActive || !graphPageReady) return
  const query = uni.createSelectorQuery()
  query
    .select('#graph')
    .fields({ node: true, size: true, rect: true })
    .exec((res) => {
      if (!graphPageActive || !graphPageReady) return
      const first = res && res[0]
      if (!first || !first.node) {
        error.value = t('graph.canvasFail')
        return
      }
      const canvas = first.node
      const dpr = uni.getSystemInfoSync().pixelRatio || 1
      canvasRef.value = canvas
      ctxRef.value = canvas.getContext('2d')
      dprRef.value = dpr
      // 位图按 dpr 放大，但这里不再 ctx.scale(dpr)：变换交给 draw() 自己用
      // setTransform 铺，免得这里被调用多次时一层层叠上去。
      canvas.width = first.width * dpr
      canvas.height = first.height * dpr
      sizeRef.value = { w: first.width, h: first.height, left: first.left, top: first.top }
      ready.value = true
      // 第一次适配是从空白画布落位，直接到位，不从 0 过渡。
      viewTweenToken += 1
      // 入场计时要在这一次 draw 之前开：showGraph 在画布还没出来时就开过一次，
      // 那一轮多半已经走完，不在这里重开，第一次打开图谱节点就是直接出现的。
      if (nodesRef.value.length) startNodeReveal()
      fitView()
    })
}

function applyCatalog(data: Awaited<ReturnType<typeof catalogReady>>, id: string) {
  edgesRef.value = addDrugClassEdges(data.edges, data.byId)
  hcEdgesRef.value = data.hcEdges
  byIdRef.value = data.byId
  // 目录换了，规范节点和边要重新取：它们的对端就是目录条目。
  // 序号也要往前推一格，让换目录前发出去的请求回来时认不出自己。
  specRequest += 1
  specByIdRef.value = new Map()
  specEdgesRef.value = []
  specFetched.clear()
  dropSpecWaiters()
  const wanted = id || topHub(edgesRef.value, data.byId)
  if (isSpecNode(wanted)) {
    // 分享链接直接指向技术规范：规范本身不在目录里，取回来才画得出。
    loadSpecsFor(wanted, () => applyCenter(wanted, false))
    return
  }
  showStar(wanted)
}

/**
 * 以这个条目为中心画一张星形图。
 * 目录里查得到它、它却一个邻居都没有，那不是「查无此人」：关系可能在规范那边，
 * 而规范不在目录包里，这一刻还没取回来。等规范到了再画一次，确实还是空的就只画它自己，
 * 空状态文案会说明「没有可验证的关联」。
 * 编号在目录里根本不存在（分享链接指向已下架或改名的条目）时不再换成热门条目：
 * 那会让人以为打开的就是自己要的那一条。明确告诉用户这条不可用，并给出搜索入口。
 */
const unavailable = ref(false)
/** 规范回答的目录版本和本地钉住的不是同一份：这一页停在旧版本，关系没有混用。 */
const specError = ref('')
// onShow runs before the first render. Query the canvas only after onReady;
// otherwise the H5 selector adapter dereferences a page whose $el is still null.
let graphPageActive = true
let graphPageReady = false
let graphPageDisposed = false

function showStar(id: string) {
  unavailable.value = false
  specError.value = ''
  let built = buildStar(allEdges.value, mergedById(), id)
  if (!built.nodes.length && byIdRef.value.has(id)) {
    loadSpecsFor(id, () => {
      const retry = buildStar(allEdges.value, mergedById(), id)
      showGraph(retry.nodes.length ? retry : loneNode(id))
    })
    return
  }
  if (!built.nodes.length) {
    unavailable.value = true
    graph.value = null
    nodesRef.value = []
    linksRef.value = []
    center.value = ''
    return
  }
  showGraph(built)
}

/** 目录里有、关系一条都没有的条目：以它自己为唯一节点，让空状态说真话，而不是换个条目。 */
function loneNode(id: string): GraphData {
  const item = mergedById().get(id)
  const nodes: GraphNode[] = []
  if (!item) return { nodes, links: [], center: id, dropped: 0 }
  nodes.push({
    id,
    label: item.name,
    drug: isDrug(item),
    spec: isSpec(item),
    hc: isConsumable(item),
    hcKind: isConsumable(item) ? item.hcKind : undefined,
    drugKind: isDrug(item) ? item.kind : undefined,
    limited: isLimitedDrug(item),
    degree: 0,
    rel: '',
    x: 0,
    y: 0,
  })
  return { nodes, links: [], center: id, dropped: 0 }
}

function showGraph(built: GraphData) {
  graph.value = built
  nodesRef.value = built.nodes
  linksRef.value = built.links
  center.value = built.center
  // 这条路径是「等规范数据到了才画得出来」：initCanvas 早跑完了，那时一个节点都没有，
  // 它的 fitView 直接空转返回。不在这里补一次，画布会一直是白的（要等用户拖一下才画），
  // 而且就算被 watch 顺手画出来，也是没适配过的原始缩放。
  // 入场计时先开：fitView 位移很小会当场 draw，计时没开的那一帧节点是满不透明的。
  startNodeReveal()
  if (ready.value) fitView()
  // 中心定了再把它的技术规范接上来：先有规范，才有这一屏的定价项目。
  loadSpecsFor(built.center)
}

function loadGraph() {
  if (catalogLoading.value) return
  catalogLoading.value = true
  error.value = ''
  void catalogReady()
    .then((data) => {
      if (graphPageDisposed) return
      catalogWarnings.value = Boolean(data.warnings.length)
      applyCatalog(data, center.value || seed.value)
      void nextTick(initCanvas)
    })
    .catch((err) => {
      error.value = err instanceof Error ? err.message : t('home.loadFail')
    })
    .finally(() => { catalogLoading.value = false })
}

onLoad((query) => {
  graphPageActive = true
  applyChrome()
  enableShare()
  seed.value = routeValue(query?.id)
  loadGraph()
})

onReady(() => {
  graphPageReady = true
  initCanvas()
})

onShow(() => {
  graphPageActive = true
  applyChrome()
  // 没有常驻的动画循环，回到页面时得自己重画一遍，否则画布可能是空的。
  // 同时重新量画布位置：离开期间页面可能滚过、窗口可能变过。
  void nextTick(() => {
    if (!ready.value) initCanvas()
    else refreshCanvasRect()
    draw()
  })
  uni.onWindowResize(onGraphWindowResize)
})

// 横竖屏切换时画布的宽高比变了。只重量位置会把旧缩放留在新尺寸上，四周被裁或缩成一团，
// 所以按新尺寸重取画布节点再适配一遍。
onResize(() => {
  if (!graphPageActive || !graphPageReady) return
  initCanvas()
})

onHide(() => {
  graphPageActive = false
  uni.offWindowResize(onGraphWindowResize)
  stopGraphMotion()
})

/** 语言、术语、字体变了，标签宽度跟着变，得重新适配才能保证不裁切；主题只影响颜色，重画即可。 */
watch([locale, contentRevision, searchTermRevision, original, tibetanFontReady], () => {
  labelLayouts = new WeakMap<Node, LabelLayout>()
  draw()
  fitView()
})

/** 主题只改颜色，不改标签宽度，重画就够了，不必重新适配。 */
watch(themeMode, () => {
  draw()
})

/** 页面隐藏或卸载时停掉还在跑的过渡、入场和延时检索，并让在途的规范请求回来时认不出自己。 */
function stopGraphMotion() {
  viewTweenToken += 1
  nodeRevealToken += 1
  specRequest += 1
  dropSpecWaiters()
  clearTimeout(viewTweenTimer)
  clearTimeout(nodeRevealTimer)
  clearTimeout(graphSearchTimer)
  clearTimeout(resultsFreshTimer)
  clearTimeout(relatedFreshTimer)
}

onUnload(() => {
  graphPageActive = false
  graphPageReady = false
  graphPageDisposed = true
  uni.offWindowResize(onGraphWindowResize)
  stopGraphMotion()
})

const shareTitle = computed(() => {
  const item = selectedItem.value
  return item ? t('graph.share', { name: ct(item.name) }) : t('graph.shareDefault')
})

onShareAppMessage(() => ({
  title: shareTitle.value,
  path: `/pkg-explore/graph/graph${center.value ? `?id=${encodeURIComponent(center.value)}` : ''}`,
}))

onShareTimeline(() => ({
  title: shareTitle.value,
  query: shareQuery({ id: center.value }),
}))
</script>

<template>
  <view class="yb-page graph-page wide-data-page" :class="[{ 'theme-dark': dark }, localeClass]">
    <HomePill />
    <LocalApiBadge />

    <!-- 顶部极简标题与实时搜索条 -->
    <view class="graph-hero">
      <view class="graph-hero-head">
        <view class="graph-hero-titles">
          <view class="graph-eyebrow">
            <YbIcon name="network" :size="22" />
            <text>{{ t('graph.eyebrow') }}</text>
          </view>
          <view class="graph-title">{{ t('graph.title') }}</view>
          <view class="graph-sub">{{ headText }}</view>
        </view>
        <view v-if="graph && graph.nodes.length" class="graph-mini-badges">
          <text v-if="stats.services" class="gm-pill is-svc">诊疗 {{ stats.services }}</text>
          <text v-if="stats.drugs" class="gm-pill is-drug">药品 {{ stats.drugs }}</text>
          <text v-if="stats.specs" class="gm-pill is-spec">规范 {{ stats.specs }}</text>
          <text v-if="stats.hc" class="gm-pill is-hc">耗材 {{ stats.hc }}</text>
        </view>
      </view>

      <view class="graph-search-wrap">
        <view class="graph-search-icon"><YbIcon name="search" :size="28" /></view>
        <input
          v-model="graphQuery"
          class="graph-search-input"
          :class="{ 'is-tibetan': tibetanQuery }"
          type="text"
          :placeholder="t('graph.search')"
          placeholder-class="graph-search-placeholder"
          confirm-type="search"
        />
        <view v-if="graphQuery" class="graph-search-clear" hover-class="is-press" :hover-stay-time="70" @click="graphQuery = ''">
          <YbIcon name="close" :size="20" />
        </view>
        <view v-if="graphResults.length" class="graph-search-results" :class="{ 'is-fresh': resultsFresh }">
          <view
            v-for="item in graphResults"
            :key="item.id"
            class="graph-search-result"
            hover-class="is-press"
            :hover-stay-time="70"
            @click="focusSearchItem(item)"
          >
            <view class="graph-search-kind" :class="{ drug: isDrug(item), hc: isConsumable(item) }">
              {{ isDrug(item) ? t('graph.drugShort') : isConsumable(item) ? t('graph.hcShort') : t('graph.serviceShort') }}
            </view>
            <view class="graph-search-result-main">
              <text>
                <text>{{ ct(item.name) }}</text>
                <text v-if="isLimitedDrug(item)" class="graph-limit-badge">{{ t('common.limitedShort') }}</text>
              </text>
              <text class="graph-search-code">{{ item.code || (isDrug(item) ? drugKindText(item.kind) : isConsumable(item) ? hcKindText(item.hcKind) : categoryLabel(item.cat1)) }}</text>
            </view>
            <YbIcon name="chevron-right" :size="22" />
          </view>
        </view>
      </view>
    </view>

    <ContentNotice />
    <SearchTermsNotice :query="graphQuery" />
    <view v-if="catalogWarnings && !error" class="home-notice">{{ t('audit.partialCatalog') }}<button class="yb-btn is-ghost" :disabled="catalogLoading" @click="loadGraph">{{ t('audit.retry') }}</button></view>
    <view v-if="error" class="graph-error">{{ error }}<button class="yb-btn is-ghost" @click="loadGraph">{{ t('audit.retry') }}</button></view>
    <view v-else-if="unavailable" class="graph-error">{{ t('graph.unavailable') }}</view>
    <view v-if="specError" class="graph-error">{{ specError }}</view>

    <!-- 主工作区：左画布（星云图谱 + 悬浮磨砂控件）+ 右节点探索面板 -->
    <view v-if="!error && !unavailable" class="graph-workspace">
      <view class="graph-shell">
        <!-- 交互式关系筛选条 -->
        <scroll-view v-if="relChips.length" scroll-x :show-scrollbar="false" class="rel-filter-scroll">
          <view class="rel-filter-track">
            <view class="rel-chip" :class="{ 'is-on': !activeRel }" hover-class="is-press" @click="toggleRelFilter('')">
              <text>全部关系</text>
              <text class="rel-chip-n">{{ selectedLinks.length }}</text>
            </view>
            <view
              v-for="chip in relChips"
              :key="chip.rel"
              class="rel-chip"
              :class="{ 'is-on': activeRel === chip.rel }"
              hover-class="is-press"
              @click="toggleRelFilter(chip.rel)"
            >
              <view class="rel-chip-dot" :style="{ background: chip.color }" />
              <text>{{ chip.label }}</text>
              <text class="rel-chip-n">{{ chip.count }}</text>
            </view>
          </view>
        </scroll-view>

        <!-- 星云图谱画布 -->
        <view class="graph-canvas-box">
          <canvas
            id="graph"
            canvas-id="graph"
            type="2d"
            class="graph-canvas"
            @touchstart="onTouchStart"
            @touchmove="onTouchMove"
            @touchend="onTouchEnd"
            @touchcancel="onTouchCancel"
            @mousedown="onMouseDown"
            @mousemove="onMouseMove"
            @mouseup="onMouseUp"
            @mouseleave="onMouseUp"
            @wheel.prevent="onWheel"
          />

          <!-- 左上悬浮返回轨迹胶囊 -->
          <view v-if="backItem" class="graph-back" hover-class="is-press" :hover-stay-time="70" @click="goBack">
            <YbIcon name="chevron-left" :size="22" />
            <text class="graph-back-name">{{ ct(backItem.name) }}</text>
          </view>

          <!-- 右上悬浮手势提示 -->
          <view class="graph-float-tip">点击节点切换中心 · 拖动缩放</view>

          <!-- 右下悬浮磨砂缩放控制岛 -->
          <view class="graph-float-dock">
            <view class="gf-btn" hover-class="is-press" @click="zoomBy(0.18)">＋</view>
            <text class="gf-zoom">{{ zoomLabel }}</text>
            <view class="gf-btn" hover-class="is-press" @click="zoomBy(-0.18)">−</view>
            <view class="gf-div" />
            <view class="gf-btn is-txt" hover-class="is-press" @click="fitView">{{ t('graph.fit') }}</view>
            <view class="gf-btn is-txt" hover-class="is-press" @click="resetView">{{ t('graph.reset') }}</view>
          </view>

          <view v-if="!ready" class="graph-canvas-hint">{{ t('graph.loading') }}</view>
          <view v-else-if="graphEmpty" class="graph-canvas-hint">{{ t('graph.empty') }}</view>
        </view>

        <!-- 底部简洁节点形状图例 -->
        <view class="graph-legend">
          <view class="graph-legend-item"><view class="graph-legend-dot drug" />{{ t('common.drug') }}</view>
          <view class="graph-legend-item"><view class="graph-legend-dot service" />{{ t('common.service') }}</view>
          <view class="graph-legend-item"><view class="graph-legend-diamond" :style="{ background: SPEC_COLOR }" />{{ t('graph.specTag') }}</view>
          <view class="graph-legend-item"><view class="graph-legend-triangle" :style="{ background: HC_COLOR }" />{{ t('common.consumable') }}</view>
        </view>

        <view v-if="stats.dropped" class="graph-truncation">
          <YbIcon name="info" :size="22" />
          <text>{{ t('graph.truncated', { count: stats.dropped }) }}</text>
        </view>
      </view>

      <!-- 当前中心与关联节点探索卡（桌面端右侧 Sticky 面板） -->
      <view v-if="selectedItem" class="graph-selection">
        <view class="graph-selection-top">
          <view class="graph-selection-kicker">{{ t('graph.currentCenter') }}</view>
          <view class="graph-tag" :class="{ spec: isSpec(selectedItem), hc: isConsumable(selectedItem), drug: isDrug(selectedItem) }">
            {{ isSpec(selectedItem) ? t('graph.specTag') : isConsumable(selectedItem) ? hcKindText(selectedItem.hcKind) : isDrug(selectedItem) ? drugKindText(selectedItem.kind) || t('common.drug') : categoryLabel(selectedItem.cat1) || t('common.medicalService') }}
          </view>
        </view>

        <view class="graph-selection-name">
          <text>{{ ct(selectedItem.name) }}</text>
          <text v-if="isLimitedDrug(selectedItem)" class="graph-limit-badge">{{ t('common.limitedShort') }}</text>
        </view>

        <view v-if="selectedItem.code || selectedPriceSummary" class="graph-center-meta">
          <text v-if="selectedItem.code" class="gc-code">{{ selectedItem.code }}</text>
          <text v-if="selectedPriceSummary" class="gc-price">{{ selectedPriceSummary }}</text>
        </view>

        <view v-if="isDrug(selectedItem) && selectedItem.remark" class="graph-limit">{{ t('graph.limitRange', { text: ct(selectedItem.remark) }) }}</view>
        <view v-if="isSpec(selectedItem)" class="graph-limit">{{ t('graph.specPage', { page: selectedItem.page }) }}</view>
        <view v-if="isConsumable(selectedItem) && selectedItem.source" class="graph-limit">{{ t('hc.detail.source') }}：{{ ct(selectedItem.source) }}</view>

        <view class="graph-selection-actions">
          <view class="graph-open" hover-class="is-press" :hover-stay-time="70" @click="openItem(selectedItem.id)">
            <text>{{ isSpec(selectedItem) ? t('graph.openSpec') : t('graph.open') }}</text>
            <YbIcon name="chevron-right" :size="22" />
          </view>
          <view class="graph-focus" hover-class="is-press" :hover-stay-time="70" @click="fitView">{{ t('graph.fitView') }}</view>
        </view>

        <view class="graph-related-head">
          <text>{{ activeRel ? edgeRelText(activeRel) : t('graph.relatedNodes') }}</text>
          <text class="graph-related-count">{{ t('common.count', { count: filteredSelectedLinks.length }) }}</text>
        </view>

        <scroll-view v-if="visibleSelectedLinks.length" scroll-y class="graph-related-list" :class="{ 'is-fresh': relatedFresh }">
          <view
            v-for="row in visibleSelectedLinks"
            :key="row.id + '|' + row.rel"
            class="graph-related-row"
            hover-class="is-press"
            :hover-stay-time="70"
            @click="focusNode(row.id)"
          >
            <view class="graph-related-icon" :class="{ drug: isDrug(graphItem(row.id)), spec: row.spec, hc: isConsumable(graphItem(row.id)) }">
              {{ row.spec ? t('graph.specShort') : isDrug(graphItem(row.id)) ? t('graph.drugShort') : isConsumable(graphItem(row.id)) ? t('graph.hcShort') : t('graph.serviceShort') }}
            </view>
            <view class="graph-related-main">
              <text class="graph-related-name">{{ ct(row.name) }}</text>
              <view class="graph-related-rel-row">
                <view class="rel-dot-sm" :style="{ background: REL_COLOR[row.rel] || '#94a3b8' }" />
                <text class="graph-related-rel">{{ relatedRel(row) }}</text>
              </view>
            </view>
            <view class="graph-row-open" hover-class="is-press" @click.stop="openItem(row.id)">
              <text>详情</text>
              <YbIcon name="chevron-right" :size="18" />
            </view>
          </view>
        </scroll-view>
        <view v-else class="graph-empty-related">{{ isSpec(selectedItem) ? t('graph.specEmpty') : t('graph.noRelated') }}</view>

        <view v-if="hiddenSelectedLinks && !showAllLinks" class="graph-more" hover-class="is-press" :hover-stay-time="70" @click="showAllLinks = true">
          {{ t('graph.expandMore', { count: hiddenSelectedLinks }) }}
        </view>
        <view v-if="showAllLinks && hiddenSelectedLinks" class="graph-more" hover-class="is-press" :hover-stay-time="70" @click="showAllLinks = false">
          {{ t('graph.collapse') }}
        </view>
      </view>
    </view>

    <AdNativeCard placement="search" />
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.graph-page {
  padding: 24rpx 24rpx calc(52rpx + env(safe-area-inset-bottom));
}

.graph-hero {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  margin-bottom: 18rpx;
}

.graph-hero-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12rpx;
  padding: 0 6rpx;
}

.graph-hero-titles {
  min-width: 0;
  flex: 1;
}

.graph-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  color: var(--yb-primary);
  font-size: 21rpx;
  font-weight: 700;
  letter-spacing: 0.06em;
}

.graph-title {
  margin-top: 6rpx;
  color: var(--yb-text);
  font-size: 42rpx;
  font-weight: 760;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.graph-sub {
  margin-top: 6rpx;
  color: var(--yb-text-3);
  font-size: 23rpx;
  line-height: 1.5;
}

.graph-mini-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 8rpx;
}

.gm-pill {
  padding: 5rpx 14rpx;
  border-radius: 999rpx;
  font-size: 20rpx;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.gm-pill.is-svc { background: var(--yb-primary-soft); color: var(--yb-primary); }
.gm-pill.is-drug { background: var(--yb-pay-a-bg); color: var(--yb-pay-a-fg); }
.gm-pill.is-spec { background: var(--yb-indigo-soft); color: var(--yb-indigo); }
.gm-pill.is-hc { background: var(--yb-teal-soft); color: var(--yb-teal); }

.graph-search-wrap {
  position: relative;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 0 14rpx 0 22rpx;
  min-height: 82rpx;
  border-radius: 999rpx;
  background: var(--yb-search-bg);
  backdrop-filter: saturate(180%) blur(20px);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  border: 1.5rpx solid var(--yb-search-border);
  box-shadow: var(--yb-card-shadow);
}

.graph-search-icon { flex: none; display: inline-flex; align-items: center; color: var(--yb-primary); }
.graph-search-input { min-width: 0; flex: 1; height: 74rpx; border: 0; background: transparent; color: var(--yb-text); font-size: 26rpx; }
.graph-search-input.is-tibetan { font-family: 'QhybTibetan', 'Microsoft Himalaya', serif; font-size: 30rpx; }
.graph-search-clear { display: inline-flex; align-items: center; justify-content: center; width: 50rpx; height: 50rpx; flex: none; border-radius: 50%; background: var(--yb-clear-bg); color: var(--yb-text-3); }

.graph-search-results {
  position: absolute;
  z-index: 30;
  left: 0;
  right: 0;
  top: 90rpx;
  overflow: hidden;
  border-radius: 24rpx;
  background: var(--yb-glass-strong);
  backdrop-filter: saturate(180%) blur(24px);
  -webkit-backdrop-filter: saturate(180%) blur(24px);
  border: 1rpx solid var(--yb-border-strong);
  box-shadow: 0 18rpx 44rpx rgba(15, 23, 42, 0.14);
}

.graph-search-result {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-height: 80rpx;
  padding: 10rpx 18rpx;
  border-bottom: 1rpx solid var(--yb-border);
  color: var(--yb-text-4);
}
.graph-search-result:last-child { border-bottom: 0; }
.graph-search-kind { display: flex; align-items: center; justify-content: center; width: 42rpx; height: 42rpx; flex: none; border-radius: 12rpx; background: var(--yb-primary-soft); color: var(--yb-primary); font-size: 21rpx; font-weight: 700; }
.graph-search-kind.drug { border-radius: 50%; background: var(--yb-pay-a-bg); color: var(--yb-pay-a-fg); }
.graph-search-kind.hc { background: var(--yb-teal-soft); color: var(--yb-teal); }
.graph-search-result-main { min-width: 0; flex: 1; }
.graph-search-result-main > text { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.graph-search-result-main > text:first-child { color: var(--yb-text); font-size: 26rpx; font-weight: 600; }
.graph-search-code { margin-top: 2rpx; color: var(--yb-text-3); font-size: 20rpx; }

.graph-limit-badge {
  display: inline-flex;
  align-items: center;
  margin-left: 8rpx;
  padding: 2rpx 10rpx;
  border-radius: 999rpx;
  background: var(--yb-badge-limit-bg);
  color: var(--yb-badge-limit-fg);
  font-size: 19rpx;
  font-weight: 750;
  vertical-align: middle;
}

.graph-error {
  padding: 48rpx 24rpx;
  border: 1rpx solid var(--yb-border);
  border-radius: 26rpx;
  background: var(--yb-glass);
  color: var(--yb-text-3);
  text-align: center;
}

.graph-workspace {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.graph-shell {
  overflow: hidden;
  border: 1rpx solid var(--yb-glass-border);
  border-radius: 32rpx;
  background: var(--yb-glass-strong);
  backdrop-filter: saturate(180%) blur(20px);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  box-shadow: var(--yb-card-shadow);
}

/* 关系筛选胶囊条 */
.rel-filter-scroll {
  width: 100%;
  white-space: nowrap;
  overflow-wrap: normal;
  border-bottom: 1rpx solid var(--yb-border);
}

.rel-filter-track {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 10rpx;
  width: max-content;
  padding: 14rpx 18rpx;
}

.rel-chip {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 8rpx;
  padding: 8rpx 18rpx;
  border-radius: 999rpx;
  background: var(--yb-surface-subtle);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-2);
  font-size: 22rpx;
  font-weight: 600;
  white-space: nowrap;
  overflow-wrap: normal;
  word-break: keep-all;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.rel-chip.is-on {
  background: var(--yb-primary);
  border-color: var(--yb-primary);
  color: #ffffff;
}

.rel-chip-dot {
  width: 12rpx;
  height: 12rpx;
  border-radius: 50%;
  flex: none;
}

.rel-chip.is-on .rel-chip-dot {
  background: #ffffff !important;
}

.rel-chip-n {
  font-size: 19rpx;
  opacity: 0.78;
  font-variant-numeric: tabular-nums;
}

/* 星云画布容器与悬浮控件 */
.graph-canvas-box {
  position: relative;
  width: 100%;
  height: 760rpx;
}

.graph-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.graph-back {
  position: absolute;
  left: 16rpx;
  top: 16rpx;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  max-width: 300rpx;
  padding: 8rpx 18rpx 8rpx 12rpx;
  border-radius: 999rpx;
  background: var(--yb-glass-strong);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1rpx solid var(--yb-glass-border);
  box-shadow: 0 6rpx 18rpx rgba(15, 23, 42, 0.08);
  color: var(--yb-text);
  font-size: 22rpx;
  font-weight: 600;
}

.graph-back-name {
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.graph-float-tip {
  position: absolute;
  right: 16rpx;
  top: 18rpx;
  z-index: 3;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-3);
  font-size: 19rpx;
  pointer-events: none;
}

.graph-float-dock {
  position: absolute;
  right: 16rpx;
  bottom: 16rpx;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 6rpx 10rpx;
  border-radius: 999rpx;
  background: var(--yb-glass-strong);
  backdrop-filter: saturate(180%) blur(18px);
  -webkit-backdrop-filter: saturate(180%) blur(18px);
  border: 1rpx solid var(--yb-glass-border);
  box-shadow: 0 10rpx 26rpx rgba(15, 23, 42, 0.1);
}

.gf-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 54rpx;
  height: 54rpx;
  padding: 0 10rpx;
  border-radius: 999rpx;
  color: var(--yb-text);
  font-size: 26rpx;
  font-weight: 650;
}

.gf-btn.is-txt {
  padding: 0 14rpx;
  font-size: 21rpx;
  color: var(--yb-primary);
}

.gf-zoom {
  padding: 0 6rpx;
  color: var(--yb-text-3);
  font-size: 20rpx;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.gf-div {
  width: 1rpx;
  height: 26rpx;
  background: var(--yb-border-strong);
}

.graph-canvas-hint {
  position: absolute;
  left: 50%;
  top: 50%;
  padding: 12rpx 22rpx;
  border-radius: 999rpx;
  background: var(--yb-glass-strong);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-3);
  font-size: 22rpx;
  transform: translate(-50%, -50%);
  pointer-events: none;
  white-space: nowrap;
}

.graph-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx 22rpx;
  padding: 14rpx 20rpx;
  border-top: 1rpx solid var(--yb-border);
  color: var(--yb-text-3);
  font-size: 21rpx;
}

.graph-legend-item { display: inline-flex; align-items: center; gap: 8rpx; white-space: nowrap; }
.graph-legend-dot { width: 14rpx; height: 14rpx; border: 2rpx solid #fff; border-radius: 50%; background: var(--yb-primary); box-shadow: 0 0 0 1rpx rgba(37, 99, 235, 0.3); }
.graph-legend-dot.service { border-radius: 4rpx; background: #dbeafe; border-color: #3b82f6; }
.graph-legend-diamond { width: 12rpx; height: 12rpx; border: 2rpx solid #fff; transform: rotate(45deg); }
.graph-legend-triangle { width: 15rpx; height: 13rpx; clip-path: polygon(50% 0, 100% 100%, 0 100%); }

.graph-truncation {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 12rpx 20rpx;
  border-top: 1rpx solid var(--yb-border);
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  font-size: 21rpx;
}

/* 当前中心探索卡 */
.graph-selection {
  padding: 24rpx 26rpx;
  border-radius: 30rpx;
  background: var(--yb-glass-strong);
  backdrop-filter: saturate(180%) blur(20px);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  border: 1rpx solid var(--yb-glass-border);
  box-shadow: var(--yb-card-shadow);
}

.graph-selection-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.graph-selection-kicker {
  color: var(--yb-primary);
  font-size: 21rpx;
  font-weight: 700;
}

.graph-tag {
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  font-size: 20rpx;
  font-weight: 650;
}
.graph-tag.drug { background: var(--yb-pay-a-bg); color: var(--yb-pay-a-fg); }
.graph-tag.spec { background: var(--yb-indigo-soft); color: var(--yb-indigo); }
.graph-tag.hc { background: var(--yb-teal-soft); color: var(--yb-teal); }

.graph-selection-name {
  margin-top: 10rpx;
  color: var(--yb-text);
  font-size: 34rpx;
  font-weight: 750;
  line-height: 1.35;
}

.graph-center-meta {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 10rpx;
}

.gc-code {
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-3);
  font-size: 21rpx;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.gc-price {
  color: var(--yb-now-strong);
  font-size: 28rpx;
  font-weight: 750;
  font-variant-numeric: tabular-nums;
}

.graph-limit {
  margin-top: 10rpx;
  color: var(--yb-text-3);
  font-size: 23rpx;
  line-height: 1.55;
}

.graph-selection-actions {
  display: flex;
  align-items: center;
  gap: 12rpx;
  margin-top: 18rpx;
}

.graph-open,
.graph-focus {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6rpx;
  min-height: 76rpx;
  border-radius: 999rpx;
  font-size: 25rpx;
  font-weight: 650;
}

.graph-open {
  flex: 1.4;
  background: var(--yb-primary);
  color: #ffffff;
}

.graph-focus {
  flex: 1;
  background: var(--yb-primary-soft);
  border: 1rpx solid var(--yb-chip-on-border);
  color: var(--yb-primary);
}

.graph-related-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 22rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid var(--yb-border);
  color: var(--yb-text);
  font-size: 25rpx;
  font-weight: 720;
}

.graph-related-count {
  color: var(--yb-text-3);
  font-size: 22rpx;
  font-weight: 500;
}

.graph-related-list {
  max-height: 460rpx;
  margin-top: 8rpx;
}

.graph-related-row {
  display: flex;
  align-items: center;
  gap: 12rpx;
  padding: 14rpx 4rpx;
  border-bottom: 1rpx solid var(--yb-border);
}

.graph-related-row:last-child { border-bottom: 0; }

.graph-related-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44rpx;
  height: 44rpx;
  flex: none;
  border-radius: 12rpx;
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  font-size: 20rpx;
  font-weight: 700;
}
.graph-related-icon.drug { border-radius: 50%; background: var(--yb-pay-a-bg); color: var(--yb-pay-a-fg); }
.graph-related-icon.spec { background: var(--yb-indigo-soft); color: var(--yb-indigo); }
.graph-related-icon.hc { background: var(--yb-teal-soft); color: var(--yb-teal); }

.graph-related-main { min-width: 0; flex: 1; }
.graph-related-name { display: block; color: var(--yb-text); font-size: 25rpx; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.graph-related-rel-row { display: flex; align-items: center; gap: 6rpx; margin-top: 4rpx; }
.rel-dot-sm { width: 10rpx; height: 10rpx; border-radius: 50%; flex: none; }
.graph-related-rel { color: var(--yb-text-3); font-size: 20rpx; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }

.graph-row-open {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2rpx;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-surface-subtle);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-primary);
  font-size: 21rpx;
  font-weight: 600;
}

.graph-empty-related {
  padding: 20rpx 0;
  color: var(--yb-text-3);
  font-size: 23rpx;
}

.graph-more {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 68rpx;
  color: var(--yb-primary);
  font-size: 24rpx;
  font-weight: 600;
}

/* ==================== 折叠屏与电脑端全幅画布布局 ==================== */
@media (min-width: 751px) {
  .graph-hero {
    width: 100%;
    max-width: 1180px;
    margin: 0 auto 18px;
    gap: 14px;
  }
  .graph-eyebrow { font-size: 12px; }
  .graph-title { font-size: 26px; }
  .graph-sub { font-size: 13px; }
  .gm-pill { padding: 4px 10px; font-size: 12px; }
  .graph-search-wrap { width: 100%; box-sizing: border-box; min-height: 48px; padding: 0 10px 0 16px; }
  .graph-search-input { height: 44px; font-size: 14px; }
  .graph-search-results { top: 54px; border-radius: 16px; }
  .graph-search-result { min-height: 52px; padding: 8px 14px; cursor: pointer; }
  .graph-search-result-main > text:first-child { font-size: 14px; }
  .graph-search-code { font-size: 12px; }
  .graph-workspace {
    max-width: 1180px;
    margin: 0 auto;
    gap: 18px;
  }
  .graph-shell { border-radius: 24px; }
  .rel-filter-track { padding: 10px 14px; gap: 8px; }
  .rel-chip { padding: 5px 12px; font-size: 12px; cursor: pointer; }
  .rel-chip-dot { width: 8px; height: 8px; }
  .rel-chip-n { font-size: 11px; }
  .graph-canvas-box { height: 520px; }
  .graph-back { left: 14px; top: 14px; padding: 6px 14px 6px 10px; font-size: 12px; cursor: pointer; }
  .graph-float-tip { right: 14px; top: 14px; padding: 4px 10px; font-size: 11px; }
  .graph-float-dock { right: 14px; bottom: 14px; padding: 4px 8px; gap: 4px; }
  .gf-btn { min-width: 32px; height: 32px; font-size: 15px; cursor: pointer; }
  .gf-btn.is-txt { padding: 0 10px; font-size: 12px; }
  .gf-zoom { font-size: 12px; }
  .graph-legend { padding: 10px 16px; font-size: 12px; gap: 10px 16px; }
  .graph-selection { padding: 20px 22px; border-radius: 22px; }
  .graph-selection-kicker { font-size: 12px; }
  .graph-tag { padding: 3px 10px; font-size: 11px; }
  .graph-selection-name { font-size: 20px; }
  .gc-code { font-size: 12px; padding: 2px 8px; }
  .gc-price { font-size: 17px; }
  .graph-open, .graph-focus { min-height: 42px; font-size: 14px; cursor: pointer; }
  .graph-related-head { font-size: 14px; }
  .graph-related-name { font-size: 14px; }
  .graph-related-rel { font-size: 12px; }
  .graph-related-row { padding: 10px 6px; cursor: pointer; border-radius: 12px; }
  .graph-row-open { padding: 4px 10px; font-size: 12px; cursor: pointer; }
}

@media (min-width: 1024px) {
  .graph-page {
    display: block;
  }
  .graph-workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    align-items: start;
    gap: 24px;
  }
  .graph-canvas-box {
    height: min(68vh, 640px);
    min-height: 520px;
    cursor: grab;
  }
  .graph-canvas-box:active {
    cursor: grabbing;
  }
  .graph-selection {
    position: sticky;
    top: 20px;
  }
  .graph-related-list {
    max-height: 360px;
  }
}

@media (hover: hover) and (pointer: fine) {
  .graph-related-row:hover {
    background: var(--yb-surface-subtle);
  }
  .graph-row-open:hover {
    background: var(--yb-primary-soft);
    border-color: var(--yb-chip-on-border);
  }
  .gf-btn:hover {
    background: var(--yb-level-track);
  }
  .rel-chip:not(.is-on):hover {
    border-color: var(--yb-chip-on-border);
    color: var(--yb-primary);
  }
}
</style>
