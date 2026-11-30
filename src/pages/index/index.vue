<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { onHide, onLoad, onPageScroll, onReachBottom, onShareAppMessage, onShareTimeline, onShow, onUnload } from '@dcloudio/uni-app'
import ResultCard from '../../components/ResultCard.vue'
import DrugLabelCard from '../../components/DrugLabelCard.vue'
import { createLabelSearch } from '../../lib/label-search'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import AdNativeCard from '../../components/AdNativeCard.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import ContentNotice from '../../components/ContentNotice.vue'
import LoadingBar from '../../components/LoadingBar.vue'
import SearchTermsNotice from '../../components/SearchTermsNotice.vue'
import YbIcon from '../../components/YbIcon.vue'
import {
  effectiveQuotaOf,
  grantLocalAdBonus,
  isUnlimitedProfile,
  playRewardedVideo,
  recordLocalQueryUse,
  resolveRewardedUnit,
} from '../../lib/ads'
import { loadSearchTerms } from '../../lib/search-terms'
import { useContentTranslation } from '../../lib/content'
import { failMessage } from '../../lib/fail'
import { clearHistory, loadHistory, pushHistory, removeHistory, type HistoryEntry } from '../../lib/history'
import { categoryLabel, drugKindText, hcKindText, localeClass, t } from '../../lib/i18n'
import { buildHopIndex, fetchItemDetail, prefetchDetail } from '../../lib/data'
import { drawerPrice, levelLabel } from '../../lib/price'
import { resolveCurrentHits, searchDirectory, type SearchScope, type DrugFilter, type ConsumableFilter } from '../../lib/search'
import { enableShare, shareQuery } from '../../lib/share'
import { isCurrentlyChargeable, isUpcoming, isUpcomingExecute, priceByLevel } from '../../lib/status'
import { mpCatalogSearch, mpNhcSpec, mpPharmacopoeia, type CatalogSearchCounts, type KgSymptomLab, type NhcSpecHit, type PharmaEntry, type PharmacopoeiaHit, type QuotaInfo, type RefItem } from '../../lib/api'
import { specAsSearchItem } from '../../lib/nhcSpec'
import { applyProfile, claimAdReward, consumeQuery, hospitalLevel, profile, registered, restoreSession, sessionBusy, setHospitalLevel } from '../../lib/session'
import { catalogReady, metaReady, refreshCatalogStatuses } from '../../lib/store'
import { catalogBar } from '../../lib/progress'
import { routeValue } from '../../lib/route'
import { takeHomeScope } from '../../lib/nav'
import { applyChrome, themeMode } from '../../lib/theme'
import { setTabBarHidden, syncTabBar } from '../../lib/tabbar'
import { splitHighlight } from '../../lib/highlight'
import { buildSuggestions, createSuperSearch, type SuggestRow } from '../../lib/super-search'
import { refScopeClass, refScopeLabel } from '../../lib/refData'
import { DRUG_KIND_LABEL, isConsumable, isDrug, isSpec, type DrugKind, type CatalogEdge, type CatalogMeta, type HospitalLevel, type SearchItem } from '../../lib/types'

type OmniTab = 'all' | 'service' | 'drug' | 'consumable' | 'symptom' | 'pharma' | 'spec' | 'ref'
type HomeMode = 'all' | 'catalog' | 'symptom' | 'pharma'

const q = ref('')
const tibetanQuery = computed(() => /[\u0f00-\u0fff]/.test(q.value))
const homeMode = ref<HomeMode>('all')
const omniTab = ref<OmniTab>('all')
const suggestOpen = ref(false)
let blurTimer = 0

onShow(() => {
  void loadSearchTerms()
  const nextScope = takeHomeScope()
  if (nextScope) { backHome(); setOmniTab(nextScope) }
})
const { ct, ctSoft } = useContentTranslation(true)
const committed = ref('')
const focused = ref(false)
const status = ref('current')
const scope = ref<SearchScope>('all')
const drugFilter = ref<DrugFilter>('all')
const consumableFilter = ref<ConsumableFilter>('all')
const cat1 = ref('全部')
const filterOpen = ref(false)
const draftStatus = ref('current')
const draftDrugFilter = ref<DrugFilter>('all')
const draftConsumableFilter = ref<ConsumableFilter>('all')
const draftCategory = ref('全部')
const browsing = ref(false)
const items = shallowRef<SearchItem[]>([])
const drugs = shallowRef<SearchItem[]>([])
const consumables = shallowRef<SearchItem[]>([])
const edges = shallowRef<CatalogEdge[]>([])
const hopEdges = shallowRef<CatalogEdge[]>([])
const byName = shallowRef(new Map<string, SearchItem>())
const byId = shallowRef(new Map<string, SearchItem>())
const history = ref<HistoryEntry[]>(loadHistory())
const meta = ref<CatalogMeta>({ stats: { total: 0, version: '', title: '' }, units: [], payTypes: [], payClasses: [], categories: [] })
const loading = ref(true)
const error = ref('')
const warnings = ref<string[]>([])
const catalogBusy = ref(false)
const searching = ref(false)
const wideViewport = ref(false)
function updateWideViewport(widthOverride?: number) {
  try {
    const w = typeof widthOverride === 'number' && widthOverride > 0
      ? widthOverride
      : Math.max(
          Number(typeof uni.getSystemInfoSync === 'function' ? uni.getSystemInfoSync().windowWidth : 0) || 0,
          Number(typeof window !== 'undefined' ? window.innerWidth : 0) || 0,
        )
    wideViewport.value = w >= 1024
  } catch {
    wideViewport.value = typeof window !== 'undefined' && Number(window.innerWidth) >= 1024
  }
}
function onUniWindowResize(res: { size?: { windowWidth?: number } }) {
  updateWideViewport(res?.size?.windowWidth)
}
function onDomWindowResize() {
  updateWideViewport()
}
const selectedItem = shallowRef<SearchItem | null>(null)
const selectedDetail = shallowRef<Awaited<ReturnType<typeof fetchItemDetail>> | null>(null)
const selectedLoading = ref(false)
let selectedRequest = 0
let searchVersion = 0
const pageSize = 20
const shown = ref(pageSize)
const showTop = ref(false)
const levels: HospitalLevel[] = ['L3', 'L2', 'L1']
function switchLevel(lv: HospitalLevel) {
  if (hospitalLevel.value === lv) return
  void setHospitalLevel(lv)
}
function scrollToTop() {
  uni.pageScrollTo({ scrollTop: 0, duration: 220 })
}
onPageScroll((e) => {
  const next = e.scrollTop > 520
  if (showTop.value !== next) showTop.value = next
})

// 全域并行聚合检索引擎（症状查检验 + 中国药典 2025 + 参考资料汇编）
const superSearch = createSuperSearch()
const kgItems = superSearch.kgItems
const kgSymptoms = superSearch.kgSymptoms
const kgTotal = superSearch.kgTotal
const kgPending = superSearch.kgPending
const kgFailed = superSearch.kgFailed
const pharmaItems = superSearch.pharmaItems
const pharmaTotal = superSearch.pharmaTotal
const pharmaPending = superSearch.pharmaPending
const pharmaFailed = superSearch.pharmaFailed
const refItems = superSearch.refItems
const refTotal = superSearch.refTotal
const refPending = superSearch.refPending
const refFailed = superSearch.refFailed

const labelSearch = createLabelSearch()
const labelHits = labelSearch.rows
const labelTotal = labelSearch.total
const labelPending = labelSearch.pending
const labelFailed = labelSearch.failed
const labelsAllowed = computed(() => Boolean(committed.value) && (omniTab.value === 'all' || omniTab.value === 'drug') && cat1.value === '全部' && drugFilter.value === 'all')
watch([committed, labelsAllowed], () => { void labelSearch.refresh(labelsAllowed.value ? committed.value : '') })

const onHome = computed(
  () => omniTab.value === 'all' && !browsing.value,
)

// 本地 0ms 实时联想下拉
const suggestions = computed<SuggestRow[]>(() => {
  if (!suggestOpen.value || !q.value.trim()) return []
  return buildSuggestions({
    query: q.value,
    items: items.value,
    drugs: drugs.value,
    consumables: consumables.value,
    byName: byName.value,
    history: history.value,
    level: hospitalLevel.value,
  })
})

function onFocusInput() {
  clearTimeout(blurTimer)
  focused.value = true
  if (q.value.trim()) suggestOpen.value = true
}

function onBlurInput() {
  focused.value = false
  clearTimeout(blurTimer)
  // 延迟关闭以便点击联想行时能正常触发 @click
  blurTimer = setTimeout(() => {
    suggestOpen.value = false
  }, 180) as unknown as number
}

function closeSuggest() {
  suggestOpen.value = false
}

// 首页「试试这样搜」跨域示例词（兼顾症状、药品、检验、价格项目）
const starterQueries = computed(() => {
  const presets = [
    { q: '血常规', tag: '检验' },
    { q: '贫血', tag: '症状' },
    { q: '阿莫西林', tag: '药品' },
    { q: '血液透析费', tag: '项目' },
    { q: 'CT平扫', tag: '影像' },
    { q: '当归', tag: '药典' },
  ]
  const common = meta.value.common || []
  if (localeClass.value === 'lang-en') {
    return common.slice(0, 6).map((row) => ({ q: row.q, tag: '' }))
  }
  return presets
})

const homeModes: Array<{ key: HomeMode; label: string; icon: 'sparkles' | 'flask' | 'stethoscope' | 'book' }> = [
  { key: 'all', label: '全站', icon: 'sparkles' },
  { key: 'catalog', label: '目录', icon: 'flask' },
  { key: 'symptom', label: '症状', icon: 'stethoscope' },
  { key: 'pharma', label: '药典', icon: 'book' },
]

const searchPlaceholderText = computed(() => {
  if (!onHome.value) return t('home.searchMore')
  if (homeMode.value === 'symptom') return '输入症状查 25 号文检验项，如 贫血、发热、胸痛'
  if (homeMode.value === 'pharma') return '输入药名、饮片或通则号查中国药典 2025'
  if (homeMode.value === 'catalog') return t('home.searchPlaceholder')
  return '搜诊疗项目、药品、耗材、症状、药典或编码…'
})

const scopeKeys: Record<SearchScope, string> = {
  all: 'common.all',
  service: 'common.medicalService',
  drug: 'common.drug',
  consumable: 'common.consumable',
  spec: 'common.spec',
}
const drugFilters: DrugFilter[] = ['all', 'classA', 'classB', 'limited', 'outside']
const hcFilters: ConsumableFilter[] = ['all', 'catalog', 'product', 'lot']
const hcFilterLabel = (filter: ConsumableFilter) => (filter === 'all' ? t('hc.filter.all') : hcKindText(filter))
const categories = computed(() => scope.value === 'drug'
  ? (Object.keys(DRUG_KIND_LABEL) as DrugKind[])
    .filter((kind) => drugs.value.some((item) => item.kind === kind))
    .map((kind) => ({ value: DRUG_KIND_LABEL[kind], label: drugKindText(kind) }))
  : meta.value.categories.map((value) => ({ value, label: categoryLabel(value) })))
const serviceFilters = computed(() => [
  { value: 'current', label: committed.value ? t('common.all') : t('home.statusCurrent') },
  ...(committed.value ? [{ value: 'active', label: t('status.active') }] : []),
  { value: 'pending', label: t('home.statusPending') },
  { value: 'stopped', label: t('home.statusStopped') },
  { value: 'merged', label: t('home.statusMerged') },
  { value: 'upcoming', label: t('home.statusUpcoming') },
])
const consumableFilters = computed(() => [
  { value: 'current', label: t('home.statusCurrent') },
  { value: 'pending', label: t('hc.status.pending') },
  { value: 'stopped', label: t('hc.status.stopped') },
])
const isCatalogTab = computed(() => omniTab.value === 'all' || omniTab.value === 'service' || omniTab.value === 'drug' || omniTab.value === 'consumable')
const filterCount = computed(() => {
  if (!isCatalogTab.value || omniTab.value === 'all') return 0
  if (scope.value === 'drug') return Number(cat1.value !== '全部') + Number(drugFilter.value !== 'all')
  if (scope.value === 'consumable') return Number(consumableFilter.value !== 'all') + Number(status.value !== 'current')
  return Number(cat1.value !== '全部') + Number(status.value !== 'current')
})
function statusLabelOf(scopeValue: string, statusValue: string) {
  const rows = scopeValue === 'consumable' ? consumableFilters.value : serviceFilters.value
  return rows.find((s) => s.value === statusValue)?.label || t('status.active')
}
const filterSummary = computed(() => {
  const labels: string[] = []
  if (!isCatalogTab.value || omniTab.value === 'all') return t('search.noFilters')
  if (scope.value !== 'consumable' && cat1.value !== '全部') labels.push(categories.value.find((c) => c.value === cat1.value)?.label || '')
  if (scope.value === 'drug' && drugFilter.value !== 'all') labels.push(t('search.drugFilter.' + drugFilter.value))
  if (scope.value === 'consumable' && consumableFilter.value !== 'all') labels.push(hcFilterLabel(consumableFilter.value))
  if (scope.value !== 'all' && scope.value !== 'spec' && status.value !== 'current') labels.push(statusLabelOf(scope.value, status.value))
  return labels.join(' · ') || t('search.noFilters')
})

const remoteRows = ref<SearchItem[]>([])
const remoteTotal = ref(0)
const remoteCounts = ref<CatalogSearchCounts>({ service: 0, drug: 0, consumable: 0 })
const remotePending = ref(false)
const remoteError = ref('')
let remoteVersion = 0
let remotePageVersion: number | null = null
let remoteKey = ''
const remoteCache = new Map<string, { total: number; counts: CatalogSearchCounts; items: SearchItem[] }>()

function remoteParams() {
  return {
    q: committed.value,
    scope: scope.value === 'spec' ? 'all' : scope.value,
    category: cat1.value === '全部' ? '' : cat1.value,
    status: status.value === 'current' ? '' : status.value,
    drug: drugFilter.value,
    hc: consumableFilter.value,
  }
}

async function refreshRemote() {
  const version = ++remoteVersion
  remotePageVersion = null
  const params = remoteParams()
  const key = JSON.stringify(params)
  remoteKey = key
  remoteError.value = ''
  if ((items.value.length && hits.value.length) || !params.q || scope.value === 'spec') {
    remotePending.value = false
    return
  }
  const cached = remoteCache.get(key)
  if (cached) {
    remoteRows.value = cached.items
    remoteTotal.value = cached.total
    remoteCounts.value = cached.counts
    remotePending.value = false
    return
  }
  remoteRows.value = []
  remoteTotal.value = 0
  remotePending.value = true
  let data: Awaited<ReturnType<typeof mpCatalogSearch>> | null = null
  try {
    data = await mpCatalogSearch({ ...params, offset: 0, limit: pageSize })
  } catch {
    if (version === remoteVersion) {
      remotePending.value = false
      remoteError.value = t('home.searchFail')
    }
    return
  }
  if (version !== remoteVersion) return
  remoteRows.value = data.items || []
  remoteTotal.value = data.total || 0
  remoteCounts.value = data.counts || remoteCounts.value
  remotePending.value = false
  remoteError.value = ''
  remoteCache.set(key, { total: remoteTotal.value, counts: remoteCounts.value, items: remoteRows.value })
}

async function loadMoreRemote() {
  if (remotePageVersion === remoteVersion || remotePending.value || (items.value.length && hits.value.length) || !committed.value || scope.value === 'spec' || remoteRows.value.length >= remoteTotal.value) return
  const version = remoteVersion
  remotePageVersion = version
  const key = remoteKey
  const offset = remoteRows.value.length
  let data: Awaited<ReturnType<typeof mpCatalogSearch>> | null = null
  try {
    data = await mpCatalogSearch({ ...remoteParams(), offset, limit: pageSize })
  } catch {
    return
  } finally {
    if (remotePageVersion === version) remotePageVersion = null
  }
  if (version !== remoteVersion || key !== remoteKey) return
  const more = data.items || []
  const seen = new Set(remoteRows.value.map((row) => row.id))
  const fresh = more.filter((row) => {
    if (!row.id || seen.has(row.id)) return false
    seen.add(row.id)
    return true
  })
  if (fresh.length) {
    remoteRows.value = remoteRows.value.concat(fresh)
    remoteTotal.value = data.total || remoteTotal.value
  } else {
    remoteTotal.value = remoteRows.value.length
  }
  remoteCache.set(key, { total: remoteTotal.value, counts: remoteCounts.value, items: remoteRows.value })
}

const nhcHits = ref<NhcSpecHit[]>([])
const nhcTotal = ref(0)
const nhcPending = ref(false)
const nhcFailed = ref(false)
let nhcQuery = ''
let nhcVersion = 0
let nhcPageVersion: number | null = null
const nhcCache = new Map<string, { total: number; items: NhcSpecHit[] }>()
const specFresh = ref(false)
let specFreshTimer = 0

function replaySpec() {
  specFresh.value = false
  clearTimeout(specFreshTimer)
  specFreshTimer = setTimeout(() => {
    specFresh.value = true
  }, 30) as unknown as number
}

const pharmaByName = ref<Record<string, PharmacopoeiaHit[]>>({})
let pharmaVersion = 0

async function refreshPharmacopoeia(rows: SearchItem[]) {
  const version = ++pharmaVersion
  const names: string[] = []
  const seen = new Set<string>()
  rows.forEach((row) => {
    if (!isDrug(row) || !row.name || seen.has(row.name) || pharmaByName.value[row.name]) return
    seen.add(row.name)
    names.push(row.name)
  })
  if (!names.length) return
  let data: Awaited<ReturnType<typeof mpPharmacopoeia>> | null = null
  try {
    data = await mpPharmacopoeia(names.slice(0, 40))
  } catch {
    return
  }
  if (version !== pharmaVersion || !data.ok) return
  pharmaByName.value = { ...pharmaByName.value, ...(data.byName || {}) }
}

async function refreshNhc(query: string) {
  const version = ++nhcVersion
  nhcPageVersion = null
  const text = query.trim()
  let data: Awaited<ReturnType<typeof mpNhcSpec>> | null = null
  nhcQuery = text
  nhcPending.value = false
  nhcFailed.value = false
  if (text.length < 2) {
    nhcHits.value = []
    nhcTotal.value = 0
    return
  }
  const cached = nhcCache.get(text)
  if (cached) {
    nhcHits.value = cached.items
    nhcTotal.value = cached.total
    if (cached.items.length) replaySpec()
    return
  }
  nhcHits.value = []
  nhcTotal.value = 0
  nhcPending.value = true
  try {
    data = await mpNhcSpec(text)
    if (version === nhcVersion) {
      nhcHits.value = data.items || []
      nhcTotal.value = data.total || 0
      nhcCache.set(text, { total: nhcTotal.value, items: nhcHits.value })
      if (nhcHits.value.length) replaySpec()
    }
  } catch {
    if (version === nhcVersion) {
      nhcFailed.value = true
      nhcHits.value = []
      nhcTotal.value = 0
    }
  } finally {
    if (version === nhcVersion) nhcPending.value = false
  }
}

async function loadMoreNhc() {
  if (nhcPending.value || nhcPageVersion === nhcVersion || nhcQuery.length < 2 || nhcHits.value.length >= nhcTotal.value) return
  const version = nhcVersion
  nhcPageVersion = version
  nhcPending.value = true
  nhcFailed.value = false
  const offset = nhcHits.value.length
  let data: Awaited<ReturnType<typeof mpNhcSpec>> | null = null
  try {
    data = await mpNhcSpec(nhcQuery, offset)
  } catch {
    if (version === nhcVersion) nhcFailed.value = true
    return
  } finally {
    if (nhcPageVersion === version) nhcPageVersion = null
    if (version === nhcVersion) nhcPending.value = false
  }
  if (version !== nhcVersion) return
  const more = data.items || []
  const seen = new Set(nhcHits.value.map((row) => row.code))
  const fresh = more.filter((row) => {
    if (!row.code || seen.has(row.code)) return false
    seen.add(row.code)
    return true
  })
  if (fresh.length) {
    nhcHits.value = nhcHits.value.concat(fresh)
    nhcTotal.value = data.total || nhcTotal.value
  } else {
    nhcTotal.value = nhcHits.value.length
  }
  nhcCache.set(nhcQuery, { total: nhcTotal.value, items: nhcHits.value })
}

const hits = computed(() => {
  if (onHome.value) return []
  return searchDirectory(items.value, drugs.value, {
    query: committed.value,
    scope: scope.value,
    category: cat1.value === '全部' ? '' : cat1.value,
    status: status.value === 'current' ? '' : status.value,
    drugFilter: drugFilter.value,
    consumables: consumables.value,
    consumableFilter: consumableFilter.value,
  }, byName.value)
})

const remoteActive = computed(() => {
  if (!committed.value || scope.value === 'spec') return false
  return Boolean(remotePending.value || remoteRows.value.length) && (!items.value.length || !hits.value.length)
})
const pageRows = computed(() => (remoteActive.value ? remoteRows.value : hits.value.slice(0, shown.value)))
const specActive = computed(() => omniTab.value === 'spec')
const specRows = computed(() => nhcHits.value.map(specAsSearchItem))
const listRows = computed(() => (specActive.value ? specRows.value : pageRows.value))

watch(pageRows, (rows) => {
  if (specActive.value) return
  void refreshPharmacopoeia(rows)
})

const listHasMore = computed(() => {
  if (specActive.value) return nhcHits.value.length < nhcTotal.value
  if (!isCatalogTab.value) return false
  if (labelsAllowed.value && labelHits.value.length < labelTotal.value) return true
  if (remoteActive.value) return remoteRows.value.length < remoteTotal.value
  return shown.value < hits.value.length
})

const listFresh = ref(false)
let listFreshTimer = 0
watch([committed, scope, status, cat1, drugFilter, consumableFilter], () => {
  if (shown.value !== pageSize) return
  listFresh.value = false
  clearTimeout(listFreshTimer)
  listFreshTimer = setTimeout(() => {
    listFresh.value = true
  }, 30) as unknown as number
  if (!items.value.length) void refreshRemote()
})

const drugCount = computed(() => (remoteActive.value ? remoteCounts.value.drug : hits.value.filter(isDrug).length))
const consumableCount = computed(() => (remoteActive.value ? remoteCounts.value.consumable : hits.value.filter(isConsumable).length))
const serviceCount = computed(() => (remoteActive.value ? remoteCounts.value.service : hits.value.filter((item) => !isDrug(item) && !isConsumable(item) && !isSpec(item)).length))
const catalogTotalCount = computed(() => (remoteActive.value ? remoteTotal.value : hits.value.length) + (labelsAllowed.value ? labelTotal.value : 0))

// 综合工作台顶部动态维度标签（自带各源实时命中数）
const omniTabs = computed(() => {
  const en = localeClass.value === 'lang-en'
  const rows: Array<{ key: OmniTab; label: string; count: number; pending?: boolean }> = [
    { key: 'all', label: en ? 'All' : '综合', count: 0 },
    { key: 'service', label: en ? 'Services' : '诊疗', count: serviceCount.value },
    { key: 'drug', label: en ? 'Drugs' : '药品', count: drugCount.value + (labelsAllowed.value ? labelTotal.value : 0) },
    { key: 'consumable', label: en ? 'Devices' : '耗材', count: consumableCount.value },
  ]
  if (committed.value) {
    rows.push(
      { key: 'symptom', label: en ? 'Symptoms' : '症状检验', count: kgTotal.value, pending: kgPending.value },
      { key: 'pharma', label: en ? 'Pharma' : '药典', count: pharmaTotal.value, pending: pharmaPending.value },
      { key: 'spec', label: en ? 'Specs' : '规范', count: nhcTotal.value, pending: nhcPending.value },
      { key: 'ref', label: en ? 'Refs' : '参考', count: refTotal.value, pending: refPending.value },
    )
  } else {
    rows.push({ key: 'spec', label: en ? 'Specs' : '规范', count: nhcTotal.value })
  }
  return rows
})

const anyOmniHit = computed(() => Boolean(
  pageRows.value.length || labelHits.value.length || kgItems.value.length || pharmaItems.value.length || nhcHits.value.length || refItems.value.length,
))
const anyOmniPending = computed(() => Boolean(
  loading.value || remotePending.value || kgPending.value || pharmaPending.value || nhcPending.value || refPending.value || labelPending.value,
))
const kgPreviewLimit = computed(() => (pageRows.value.length === 0 ? 8 : 4))

const soonStop = computed(() => (items.value.length ? items.value.filter((it) => isUpcoming(it)).length : meta.value.stats.upcomingStop || 0))
const soonExec = computed(() => (items.value.length ? items.value.filter((it) => isUpcomingExecute(it)).length : meta.value.stats.upcomingExecute || 0))
const liveCount = computed(() => {
  if (!items.value.length) return 0
  if (!soonExec.value) {
    let n = 0
    items.value.forEach((it) => {
      if (isCurrentlyChargeable(it)) n += 1
    })
    return n
  }
  const found = items.value.filter((it) => isCurrentlyChargeable(it))
  return resolveCurrentHits(items.value, found, '', '', byName.value).length
})
const liveHcCount = computed(() => consumables.value.filter((it) => isCurrentlyChargeable(it)).length)

const heroMeta = computed(() => {
  if (error.value) return error.value
  if (!meta.value.stats.version) return loading.value ? t('home.loading') : ''
  const ver = meta.value.stats.version
  if (!items.value.length) return loading.value ? t('home.loading') : t('home.updatedLoading', { version: ver })
  return t('home.updated', { version: ver, count: liveCount.value, drugs: drugs.value.length, hc: liveHcCount.value })
})

const homeNotice = computed(() => {
  const changes: string[] = []
  if (soonStop.value) changes.push(t('home.stopSoon', { count: soonStop.value }))
  if (soonExec.value) changes.push(t('home.executeSoon', { count: soonExec.value }))
  return changes.length ? t('home.timeNotice', { changes: changes.join(' · ') }) : ''
})

function ensureCatalog(force = false) {
  if (catalogBusy.value || (!force && items.value.length && !warnings.value.length)) return
  catalogBusy.value = true
  loading.value = true
  error.value = ''
  void catalogReady()
    .then((data) => {
      items.value = data.items
      drugs.value = data.drugs
      consumables.value = data.consumables
      edges.value = data.edges
      hopEdges.value = data.hopEdges
      byName.value = data.byName
      byId.value = data.byId
      meta.value = data.meta
      warnings.value = data.warnings
    })
    .catch((err) => {
      error.value = failMessage(err, t('home.loadFail'))
    })
    .finally(() => {
      loading.value = false
      catalogBusy.value = false
    })
}

function scrollResultsTop() {
  void nextTick(() => {
    uni.pageScrollTo({ scrollTop: 0, duration: 0 })
  })
}

const quotaTick = ref(0)
const effectiveQuota = computed(() => {
  void quotaTick.value
  return effectiveQuotaOf(profile.value)
})
const quotaModalOpen = ref(false)
const quotaAdBusy = ref(false)
let pendingQuotaSearch: { text: string; targetTab?: OmniTab } | null = null

function openMeTab() {
  quotaModalOpen.value = false
  uni.switchTab({ url: '/pages/me/me' })
}

async function onWatchAdForQuota() {
  if (quotaAdBusy.value) return
  quotaAdBusy.value = true
  let next: Awaited<ReturnType<typeof claimAdReward>> | null = null
  let granted = 0
  let resume: { text: string; targetTab?: OmniTab } | null = null
  try {
    await playRewardedVideo(resolveRewardedUnit(profile.value))
    grantLocalAdBonus(effectiveQuota.value.adBonus)
    quotaTick.value += 1
    try {
      next = await claimAdReward()
    } catch {
      next = null
    }
    granted = next?.granted || next?.quota?.adBonus || effectiveQuota.value.adBonus
    quotaModalOpen.value = false
    uni.showToast({ title: t('me.adAdded', { count: granted }), icon: 'success' })
    resume = pendingQuotaSearch
    pendingQuotaSearch = null
    if (resume) void commitSearch(resume.text, resume.targetTab)
  } catch (err) {
    uni.showToast({ title: failMessage(err, t('me.adFail')), icon: 'none' })
  } finally {
    quotaAdBusy.value = false
  }
}

async function commitSearch(text: string, targetTab?: OmniTab) {
  const next = text.trim()
  const version = ++searchVersion
  suggestOpen.value = false
  if (!next) {
    searching.value = false
    q.value = ''
    committed.value = ''
    browsing.value = true
    omniTab.value = targetTab || 'all'
    scope.value = (omniTab.value === 'service' || omniTab.value === 'drug' || omniTab.value === 'consumable' || omniTab.value === 'spec') ? omniTab.value : 'all'
    shown.value = pageSize
    clearSearchRequests()
    ensureCatalog()
    return
  }
  // 已配置不限次数的用户直接放行；其余普通用户严格执行每日查询次数限制，用尽时引导看激励视频加次数
  const unlimited = isUnlimitedProfile(profile.value)
  if (!unlimited && effectiveQuota.value.remaining <= 0) {
    pendingQuotaSearch = { text: next, targetTab }
    quotaModalOpen.value = true
    return
  }
  searching.value = true
  q.value = next
  committed.value = next
  browsing.value = true
  const resolvedTab: OmniTab = targetTab || (homeMode.value === 'symptom' ? 'symptom' : homeMode.value === 'pharma' ? 'pharma' : 'all')
  omniTab.value = resolvedTab
  scope.value = (resolvedTab === 'service' || resolvedTab === 'drug' || resolvedTab === 'consumable' || resolvedTab === 'spec') ? resolvedTab : 'all'
  shown.value = pageSize
  history.value = pushHistory(next)
  scrollResultsTop()
  ensureCatalog()
  void refreshRemote()
  void refreshNhc(next)
  superSearch.refresh(next)
  searching.value = false
  if (!unlimited) {
    recordLocalQueryUse()
    quotaTick.value += 1
  }
  if (registered.value) {
    void consumeQuery(next).catch((err) => {
      if (version !== searchVersion) return
      const denied = err as { quota?: QuotaInfo; statusCode?: number }
      if (denied.quota && profile.value) applyProfile({ ...profile.value, quota: denied.quota })
      quotaTick.value += 1
      if (!isUnlimitedProfile(profile.value) && (denied.statusCode === 429 || denied.quota?.remaining === 0)) {
        pendingQuotaSearch = { text: next, targetTab }
        quotaModalOpen.value = true
        return
      }
      uni.showToast({ title: failMessage(err, t('home.searchFail')), icon: 'none' })
    })
  }
}

function goLogin() {
  uni.navigateTo({ url: '/pages/register/register' })
}

async function requestSearch(text: string, targetTab?: OmniTab) {
  suggestOpen.value = false
  if (!registered.value && !sessionBusy.value) await restoreSession().catch(() => undefined)
  if (!registered.value) {
    uni.showToast({ title: t('home.loginRequired'), icon: 'none' })
    goLogin()
    return
  }
  void commitSearch(text, targetTab)
}

async function onConfirm() {
  await requestSearch(q.value)
}

function onPickSuggestion(row: SuggestRow) {
  suggestOpen.value = false
  if (row.kind === 'item') {
    history.value = pushHistory(row.item.name)
    openCard(row.item)
    return
  }
  if (row.kind === 'symptom') {
    if (registered.value) {
      void commitSearch(row.query, 'symptom')
    } else {
      uni.navigateTo({ url: `/pkg-explore/symptom/symptom?q=${encodeURIComponent(row.query)}` })
    }
    return
  }
  void requestSearch(row.query, 'all')
}

function applySharedQuery(text: string) {
  const next = text.trim()
  if (!next) return
  q.value = next
  committed.value = next
  browsing.value = true
  omniTab.value = 'all'
  scope.value = 'all'
  shown.value = pageSize
  scrollResultsTop()
  history.value = pushHistory(next)
  ensureCatalog()
  void refreshRemote()
  void refreshNhc(next)
  superSearch.refresh(next)
  if (registered.value) void consumeQuery(next).catch(() => undefined)
}

function backHome() {
  searchVersion += 1
  searching.value = false
  suggestOpen.value = false
  q.value = ''
  committed.value = ''
  homeMode.value = 'all'
  omniTab.value = 'all'
  scope.value = 'all'
  status.value = 'current'
  cat1.value = '全部'
  drugFilter.value = 'all'
  consumableFilter.value = 'all'
  browsing.value = false
  shown.value = pageSize
  clearSearchRequests()
  nhcCache.clear()
  ensureCatalog()
}

function onClear() {
  searchVersion += 1
  searching.value = false
  suggestOpen.value = false
  q.value = ''
  committed.value = ''
  shown.value = pageSize
  if (omniTab.value === 'all' || omniTab.value === 'symptom' || omniTab.value === 'pharma' || omniTab.value === 'ref') {
    omniTab.value = 'all'
    scope.value = 'all'
    browsing.value = false
  }
  clearSearchRequests()
}

function browseCatalog() {
  searchVersion += 1
  searching.value = false
  suggestOpen.value = false
  q.value = ''
  committed.value = ''
  status.value = 'current'
  omniTab.value = 'all'
  scope.value = 'all'
  drugFilter.value = 'all'
  consumableFilter.value = 'all'
  cat1.value = '全部'
  browsing.value = true
  shown.value = pageSize
  clearSearchRequests()
  ensureCatalog()
}

function setOmniTab(next: OmniTab) {
  if (omniTab.value === next && !onHome.value) return
  omniTab.value = next
  if (next === 'service' || next === 'drug' || next === 'consumable' || next === 'spec' || next === 'all') {
    scope.value = next
  } else {
    scope.value = 'all'
  }
  status.value = 'current'
  cat1.value = '全部'
  drugFilter.value = 'all'
  consumableFilter.value = 'all'
  browsing.value = true
  shown.value = pageSize
  ensureCatalog()
  if (next === 'spec' && !nhcHits.value.length && committed.value) void refreshNhc(committed.value)
  if ((next === 'symptom' || next === 'pharma' || next === 'ref') && committed.value) superSearch.refresh(committed.value)
}

function openFilters() {
  draftStatus.value = status.value
  draftDrugFilter.value = drugFilter.value
  draftConsumableFilter.value = consumableFilter.value
  draftCategory.value = cat1.value
  uni.hideKeyboard()
  uni.hideTabBar({ animation: false, fail: () => undefined })
  setTabBarHidden(true)
  filterOpen.value = true
}

function closeFilters() {
  if (!filterOpen.value) return
  filterOpen.value = false
  uni.showTabBar({ animation: false, fail: () => undefined })
  setTabBarHidden(false)
}

function resetDraftFilters() {
  draftStatus.value = 'current'
  draftDrugFilter.value = 'all'
  draftConsumableFilter.value = 'all'
  draftCategory.value = '全部'
}

function applyFilters() {
  status.value = draftStatus.value
  drugFilter.value = draftDrugFilter.value
  consumableFilter.value = draftConsumableFilter.value
  cat1.value = draftCategory.value
  shown.value = pageSize
  closeFilters()
}

function detailUrl(item: SearchItem) {
  const key = isDrug(item) ? 'drug' : 'id'
  return `/pages/detail/detail?${key}=${encodeURIComponent(item.id)}`
}

function openDetail(item: SearchItem) {
  uni.navigateTo({ url: detailUrl(item) })
}

function openKgLab(row: KgSymptomLab) {
  uni.navigateTo({ url: `/pages/detail/detail?id=${encodeURIComponent(row.itemId)}` })
}

function openGraph() {
  uni.navigateTo({ url: '/pkg-explore/graph/graph' })
}

function openSymptom(word = '') {
  const target = word || committed.value
  uni.navigateTo({ url: `/pkg-explore/symptom/symptom${target ? `?q=${encodeURIComponent(target)}` : ''}` })
}

function openRef(itemId = '') {
  uni.navigateTo({ url: `/pkg-docs/ref/ref${itemId ? `?ref=${encodeURIComponent(itemId)}` : ''}` })
}

function openRelations() {
  uni.navigateTo({ url: '/pkg-explore/relations/relations' })
}

function openPharmacopoeia(id = 0) {
  if (id) {
    uni.navigateTo({ url: `/pkg-docs/pharmacopoeia/pharmacopoeia?id=${id}` })
    return
  }
  const target = committed.value
  uni.navigateTo({ url: `/pkg-docs/pharmacopoeia/pharmacopoeia${target ? `?q=${encodeURIComponent(target)}` : ''}` })
}

function openSpec(code: string) {
  uni.navigateTo({ url: `/pkg-docs/spec/spec?code=${encodeURIComponent(code)}` })
}

function openCard(item: SearchItem) {
  if (!wideViewport.value) {
    if (isSpec(item)) openSpec(item.code)
    else openDetail(item)
    return
  }
  selectedItem.value = item
  selectedDetail.value = null
  if (isSpec(item)) return
  const request = ++selectedRequest
  selectedLoading.value = true
  fetchItemDetail(item.id).then((detail) => {
    if (request === selectedRequest && selectedItem.value?.id === item.id) selectedDetail.value = detail
  }).catch(() => undefined).finally(() => {
    if (request === selectedRequest) selectedLoading.value = false
  })
}
function openSelectedDetail() {
  const cur = selectedItem.value
  if (!cur) return
  if (isSpec(cur)) openSpec(cur.code)
  else openDetail(cur)
}
function copySelectedCode() {
  const cur = selectedItem.value
  if (!cur) return
  uni.setClipboardData({
    data: isDrug(cur) ? cur.name : cur.code || cur.name,
    success: () => uni.showToast({ title: isDrug(cur) ? t('detail.copiedName') : t('detail.copiedCode'), icon: 'success' }),
  })
}
function clearSelected() {
  selectedRequest += 1
  selectedItem.value = null
  selectedDetail.value = null
}
function openLabelProduct(id: string) { uni.navigateTo({ url: `/pkg-docs/label/label?product=${id}` }) }

const EMPTY_HOPS: Array<{ item: SearchItem; rel: string }> = []
const NO_PHARMA: PharmacopoeiaHit[] = []
const hopsIndex = computed(() => buildHopIndex(hopEdges.value, byId.value))

function hopsOf(item: SearchItem) {
  return hopsIndex.value.get(item.id) || EMPTY_HOPS
}

function jumpTo(id: string) {
  const hit = byId.value.get(id)
  if (hit) uni.navigateTo({ url: detailUrl(hit) })
  else uni.navigateTo({ url: `/pages/detail/detail?id=${encodeURIComponent(id)}` })
}

function loadMore() {
  if (labelsAllowed.value) void labelSearch.more()
  if (specActive.value) {
    void loadMoreNhc()
    return
  }
  if (remoteActive.value) {
    void loadMoreRemote()
    return
  }
  if (listHasMore.value) shown.value += pageSize
}

onReachBottom(() => {
  if (browsing.value && listHasMore.value) loadMore()
})

function wipeHistory() {
  history.value = clearHistory()
}

function dropHistory(text: string) {
  history.value = removeHistory(text)
}

function onInput(e: { detail: { value: string } }) {
  searchVersion += 1
  searching.value = false
  q.value = e.detail.value
  suggestOpen.value = Boolean(q.value.trim())
  schedulePreview()
}

let previewTimer = 0
function schedulePreview() {
  clearTimeout(previewTimer)
  const version = searchVersion
  previewTimer = setTimeout(() => {
    if (version !== searchVersion) return
    applyPreview()
  }, 110) as unknown as number
}

function applyPreview() {
  if (!registered.value) return
  const next = q.value.trim()
  if (committed.value === next && (next || browsing.value)) return
  committed.value = next
  browsing.value = Boolean(next) || omniTab.value !== 'all'
  shown.value = pageSize
  if (next) {
    scrollResultsTop()
    void refreshRemote()
    void refreshNhc(next)
    superSearch.refresh(next)
  } else {
    clearSearchRequests()
  }
}

function clearSearchRequests() {
  labelSearch.clear()
  superSearch.clear()
  clearTimeout(previewTimer)
  remoteVersion += 1
  remotePageVersion = null
  remoteRows.value = []
  remoteTotal.value = 0
  remoteCounts.value = { service: 0, drug: 0, consumable: 0 }
  remotePending.value = false
  remoteError.value = ''
  remoteKey = ''
  nhcVersion += 1
  nhcPending.value = false
  nhcFailed.value = false
  nhcPageVersion = null
  nhcQuery = ''
  nhcHits.value = []
  nhcTotal.value = 0
}

function retrySearch() {
  ensureCatalog(true)
  void refreshRemote()
  superSearch.retryAll()
}

onShow(() => {
  applyChrome()
  syncTabBar(0)
  refreshCatalogStatuses()
})
onHide(closeFilters)
onUnload(() => {
  clearSearchRequests()
  pharmaVersion += 1
  clearTimeout(listFreshTimer)
  clearTimeout(specFreshTimer)
  clearTimeout(blurTimer)
  if (typeof uni.offWindowResize === 'function') uni.offWindowResize(onUniWindowResize)
  if (typeof window !== 'undefined') window.removeEventListener('resize', onDomWindowResize)
})

onLoad((query) => {
  applyChrome()
  enableShare()
  updateWideViewport()
  if (typeof uni.onWindowResize === 'function') uni.onWindowResize(onUniWindowResize)
  if (typeof window !== 'undefined') window.addEventListener('resize', onDomWindowResize)
  applySharedQuery(routeValue(query?.q))
  const sharedScope = routeValue(query?.scope)
  if (sharedScope === 'drug' || sharedScope === 'service') {
    omniTab.value = sharedScope
    scope.value = sharedScope
    browsing.value = true
  }
  void metaReady().then((data) => { meta.value = data }).catch(() => undefined)
  ensureCatalog()
})

const shareTitle = computed(() =>
  committed.value ? `${t('app.catalog')}: ${committed.value}` : t('home.share'),
)

onShareAppMessage(() => ({
  title: shareTitle.value,
  path: `/pages/index/index${committed.value ? `?q=${encodeURIComponent(committed.value)}` : ''}`,
}))

onShareTimeline(() => ({
  title: shareTitle.value,
  query: shareQuery({ q: committed.value }),
}))
</script>

<template>
  <page-meta :page-style="filterOpen ? 'overflow: hidden;' : ''" />
  <view class="yb-page" :class="[{ 'theme-dark': themeMode === 'dark', 'is-home': onHome }, localeClass]">
    <LocalApiBadge />

    <!-- ==================== 极简居中大搜索首页 ==================== -->
    <template v-if="onHome">
      <view class="home-topbar yb-in">
        <view v-if="meta.stats.version" class="top-ver-pill">
          <view class="top-ver-dot" />
          <text>{{ meta.stats.version }}</text>
        </view>
        <view v-else class="top-ver-pill">
          <text>{{ t('home.loading') }}</text>
        </view>
        <view class="top-right-tools">
          <view class="mini-lv-switch" role="radiogroup">
            <view
              v-for="lv in levels"
              :key="lv"
              class="mini-lv-opt"
              :class="{ 'is-on': hospitalLevel === lv }"
              hover-class="is-press"
              :hover-stay-time="80"
              @click="switchLevel(lv)"
            >{{ levelLabel(lv) }}</view>
          </view>
          <view
            v-if="registered && !effectiveQuota.unlimited"
            class="top-quota-pill"
            :class="{ 'is-low': effectiveQuota.remaining <= 2 }"
            hover-class="is-press"
            :hover-stay-time="70"
            @click="quotaModalOpen = true"
          >
            <text>余 {{ effectiveQuota.remaining }} 次</text>
          </view>
          <view
            v-if="!registered && !sessionBusy"
            class="top-login-pill"
            hover-class="is-press"
            :hover-stay-time="80"
            @click="goLogin"
          >
            <YbIcon name="user" :size="26" />
            <text>{{ t('me.freeLogin') }}</text>
          </view>
        </view>
      </view>

      <!-- 视觉居中大搜索舞台 -->
      <view class="hero-stage yb-in" :class="{ 'is-lifted': focused || suggestions.length }">
        <view class="brand-center">
          <image class="center-logo" src="/static/logo.png" mode="aspectFit" />
          <text class="center-title">青保查</text>
          <text class="center-sub">诊疗价格 · 医保药品 · 症状检验 · 药典规范 · 一框全搜</text>
        </view>

        <!-- 超大双层玻璃搜索盒 -->
        <view class="mega-search-wrap">
          <view class="mega-search" :class="{ 'is-on': focused }">
            <view class="mega-input-row">
              <view class="mega-ico"><YbIcon name="search" :size="40" /></view>
              <input
                class="mega-input"
                :class="{ 'is-tibetan': tibetanQuery }"
                :maxlength="80"
                :value="q"
                confirm-type="search"
                hold-keyboard
                adjust-position
                :cursor-spacing="28"
                :placeholder="searchPlaceholderText"
                placeholder-class="search-placeholder"
                @input="onInput"
                @confirm="onConfirm"
                @focus="onFocusInput"
                @blur="onBlurInput"
              />
              <view
                class="search-clear"
                :class="{ 'is-hidden': !q }"
                hover-class="is-press"
                :hover-stay-time="80"
                @click="onClear"
              >
                <YbIcon name="close" :size="24" />
              </view>
            </view>

            <view class="mega-foot-row">
              <scroll-view scroll-x :show-scrollbar="false" class="mode-scroll">
                <view class="mode-pills">
                  <view
                    v-for="m in homeModes"
                    :key="m.key"
                    class="mode-pill"
                    :class="{ 'is-on': homeMode === m.key }"
                    hover-class="is-press"
                    :hover-stay-time="80"
                    @click="homeMode = m.key"
                  >
                    <YbIcon :name="m.icon" :size="26" />
                    <text>{{ m.label }}</text>
                  </view>
                </view>
              </scroll-view>
              <button class="mega-submit" :loading="searching" hover-class="is-press" @click="onConfirm">
                <YbIcon name="search" :size="28" />
                <text>{{ t('tab.search') }}</text>
              </button>
            </view>
          </view>

          <!-- 实时联想下拉面板 -->
          <view v-if="suggestions.length" class="suggest-dropdown">
            <view
              v-for="row in suggestions"
              :key="row.key"
              class="suggest-row"
              hover-class="is-press"
              :hover-stay-time="60"
              @click="onPickSuggestion(row)"
            >
              <view class="suggest-ico" :class="`is-${row.kind === 'item' ? row.badgeTone : row.kind}`">
                <YbIcon
                  :name="row.kind === 'symptom' ? 'stethoscope' : row.kind === 'history' ? 'clock' : row.kind === 'all' ? 'sparkles' : row.badgeTone === 'drug' ? 'pill' : row.badgeTone === 'consumable' ? 'box' : 'flask'"
                  :size="30"
                />
              </view>
              <view class="suggest-main">
                <view class="suggest-title">
                  <template v-for="(seg, idx) in splitHighlight(ctSoft(row.title), q)" :key="idx">
                    <text :class="{ hl: seg.hit }">{{ seg.text }}</text>
                  </template>
                </view>
                <text class="suggest-sub">{{ row.sub }}</text>
              </view>
              <text v-if="row.kind === 'item'" class="suggest-badge" :class="`is-${row.badgeTone}`">{{ row.badge }}</text>
              <text v-else-if="row.kind === 'symptom'" class="suggest-badge is-symptom">症状</text>
              <view v-else class="suggest-arrow"><YbIcon name="chevron-right" :size="24" /></view>
            </view>
          </view>
        </view>

        <SearchTermsNotice :query="q" />

        <!-- 搜索框下方：极轻历史词 + 跨域示例词 -->
        <view v-if="history.length" class="quiet-block yb-in yb-in-2">
          <view class="quiet-head">
            <text class="quiet-label">{{ t('home.history') }}</text>
            <view class="quiet-action" hover-class="is-press" @click="wipeHistory">
              <YbIcon name="trash" :size="22" />
              <text>{{ t('home.clear') }}</text>
            </view>
          </view>
          <scroll-view scroll-x :show-scrollbar="false" class="quiet-scroll">
            <view class="quiet-track">
              <view v-for="row in history" :key="row.q" class="quiet-chip is-his" hover-class="is-press">
                <text class="quiet-chip-text" @click="requestSearch(row.q)">{{ ctSoft(row.q) }}</text>
                <view class="quiet-chip-x" @click="dropHistory(row.q)"><YbIcon name="close" :size="18" /></view>
              </view>
            </view>
          </scroll-view>
        </view>

        <view class="quiet-block yb-in yb-in-2">
          <view class="quiet-head">
            <text class="quiet-label">试试这样搜</text>
          </view>
          <view class="starter-chips">
            <view
              v-for="item in starterQueries"
              :key="item.q"
              class="quiet-chip"
              hover-class="is-press"
              :hover-stay-time="80"
              @click="requestSearch(item.q)"
            >
              <text>{{ ctSoft(item.q) }}</text>
              <text v-if="item.tag" class="starter-tag">{{ item.tag }}</text>
            </view>
          </view>
        </view>

        <view v-if="homeNotice" class="home-notice"><YbIcon name="info" :size="26" /><text class="notice-text">{{ homeNotice }}</text></view>
        <view v-if="error" class="home-notice"><text class="notice-text">{{ error }}</text><button class="yb-btn is-ghost notice-btn" @click="ensureCatalog(true)">{{ t('audit.retry') }}</button></view>
        <LoadingBar v-if="loading && !error" :percent="catalogBar" :label="t('home.loadingCatalog')" />
      </view>

      <!-- 底部极低调单排专题入口（不喧宾夺主） -->
      <view class="dock-section yb-in yb-in-3">
        <scroll-view scroll-x :show-scrollbar="false" class="dock-scroll">
          <view class="dock-track">
            <view class="dock-pill" hover-class="is-press" @click="browseCatalog">
              <YbIcon name="grid" :size="28" />
              <text>全部目录</text>
            </view>
            <view class="dock-pill" hover-class="is-press" @click="openSymptom()">
              <YbIcon name="stethoscope" :size="28" />
              <text>症状查检验</text>
            </view>
            <view class="dock-pill" hover-class="is-press" @click="openPharmacopoeia()">
              <YbIcon name="book" :size="28" />
              <text>中国药典</text>
            </view>
            <view class="dock-pill" hover-class="is-press" @click="openGraph">
              <YbIcon name="network" :size="28" />
              <text>关联网络</text>
            </view>
            <view class="dock-pill" hover-class="is-press" @click="openRef()">
              <YbIcon name="layers" :size="28" />
              <text>参考汇编</text>
            </view>
            <view class="dock-pill" hover-class="is-press" @click="openRelations">
              <YbIcon name="link" :size="28" />
              <text>关联浏览</text>
            </view>
          </view>
        </scroll-view>
        <view v-if="heroMeta && !loading" class="catalog-footnote">{{ heroMeta }}</view>
      </view>
      <SiteFoot />
    </template>

    <!-- ==================== 全域聚合搜索工作台 ==================== -->
    <template v-else>
      <view class="top-bar">
        <view class="back-home" hover-class="is-press" :hover-stay-time="80" @click="backHome">
          <YbIcon name="chevron-left" :size="28" />
          <text class="back-text">{{ t('home.backHome') }}</text>
        </view>
        <text class="back-where">{{ committed ? `全站检索 · ${committed}` : t('home.browse') }}</text>
      </view>

      <!-- 工作台搜索框（同样支持实时联想下拉） -->
      <view class="mega-search-wrap is-work">
        <view class="search-box" :class="{ 'is-on': focused }">
          <view class="search-icon"><YbIcon name="search" :size="32" /></view>
          <input
            class="search-input"
            :class="{ 'is-tibetan': tibetanQuery }"
            :maxlength="80"
            :value="q"
            confirm-type="search"
            hold-keyboard
            adjust-position
            :cursor-spacing="24"
            :placeholder="t('home.searchMore')"
            placeholder-class="search-placeholder"
            @input="onInput"
            @confirm="onConfirm"
            @focus="onFocusInput"
            @blur="onBlurInput"
          />
          <view class="search-clear" :class="{ 'is-hidden': !q }" hover-class="is-press" :hover-stay-time="80" @click="onClear">
            <YbIcon name="close" :size="22" />
          </view>
          <button class="search-submit" :loading="searching" hover-class="is-press" @click="onConfirm">{{ t('tab.search') }}</button>
        </view>

        <view v-if="suggestions.length" class="suggest-dropdown">
          <view
            v-for="row in suggestions"
            :key="row.key"
            class="suggest-row"
            hover-class="is-press"
            :hover-stay-time="60"
            @click="onPickSuggestion(row)"
          >
            <view class="suggest-ico" :class="`is-${row.kind === 'item' ? row.badgeTone : row.kind}`">
              <YbIcon
                :name="row.kind === 'symptom' ? 'stethoscope' : row.kind === 'history' ? 'clock' : row.kind === 'all' ? 'sparkles' : row.badgeTone === 'drug' ? 'pill' : row.badgeTone === 'consumable' ? 'box' : 'flask'"
                :size="24"
              />
            </view>
            <view class="suggest-main">
              <view class="suggest-title">
                <template v-for="(seg, idx) in splitHighlight(ctSoft(row.title), q)" :key="idx">
                  <text :class="{ hl: seg.hit }">{{ seg.text }}</text>
                </template>
              </view>
              <text class="suggest-sub">{{ row.sub }}</text>
            </view>
            <text v-if="row.kind === 'item'" class="suggest-badge" :class="`is-${row.badgeTone}`">{{ row.badge }}</text>
          </view>
        </view>
      </view>

      <SearchTermsNotice :query="q" />

      <!-- 全域维度切换条（自带实时命中数） -->
      <scroll-view scroll-x :show-scrollbar="false" class="omni-tabs-scroll">
        <view class="omni-tabs">
          <view
            v-for="tab in omniTabs"
            :key="tab.key"
            class="omni-tab"
            :class="{ 'is-on': omniTab === tab.key }"
            hover-class="is-press"
            :hover-stay-time="80"
            @click="setOmniTab(tab.key)"
          >
            <text>{{ tab.label }}</text>
            <text v-if="tab.count > 0" class="omni-tab-cnt">{{ tab.count > 99 ? '99+' : tab.count }}</text>
            <text v-else-if="tab.pending" class="omni-tab-dot">·</text>
          </view>
        </view>
      </scroll-view>

      <view class="search-layout">
        <view class="search-main-column">
          <ContentNotice />
          <view v-if="warnings.length && !error" class="home-notice">
            <text class="notice-text">{{ t('audit.partialCatalog') }}</text>
            <button class="yb-btn is-ghost notice-btn" :disabled="catalogBusy" @click="ensureCatalog(true)">{{ t('audit.retry') }}</button>
          </view>

          <!-- ========== 专属板块：症状查检验 ========== -->
          <template v-if="omniTab === 'symptom'">
            <view class="omni-panel-head">
              <view class="omni-panel-title">
                <YbIcon name="stethoscope" :size="28" />
                <text>症状查检验 · {{ kgTotal }} 项</text>
              </view>
              <view class="omni-more-link" hover-class="is-press" @click="openSymptom()">
                <text>打开专页</text>
                <YbIcon name="chevron-right" :size="24" />
              </view>
            </view>
            <LoadingBar v-if="kgPending" :label="t('kg.loading')" />
            <view v-else-if="kgFailed" class="home-notice">
              <text class="notice-text">{{ t('kg.failure') }}</text>
              <button class="yb-btn is-ghost notice-btn" @click="superSearch.retryAll()">{{ t('audit.retry') }}</button>
            </view>
            <view v-else-if="!kgItems.length" class="muted pad">{{ t('kg.empty') }}</view>
            <template v-else>
              <view v-if="kgSymptoms.length" class="kg-match-row">
                <text v-for="s in kgSymptoms.slice(0, 6)" :key="s" class="kg-pill">{{ ctSoft(s) }}</text>
              </view>
              <view class="omni-cards">
                <view v-for="row in kgItems" :key="row.itemId" class="omni-item-card" hover-class="is-press" @click="openKgLab(row)">
                  <view class="omni-item-main">
                    <text class="omni-item-name">{{ ctSoft(row.name) }}</text>
                    <text class="omni-item-meta">{{ row.code }} · {{ ctSoft(row.symptom) }}</text>
                  </view>
                  <YbIcon name="chevron-right" :size="26" />
                </view>
              </view>
              <button v-if="kgTotal > kgItems.length" class="yb-btn is-ghost more-btn" @click="openSymptom()">在症状专页查看全部 {{ kgTotal }} 项</button>
            </template>
          </template>

          <!-- ========== 专属板块：中国药典 2025 ========== -->
          <template v-else-if="omniTab === 'pharma'">
            <view class="omni-panel-head">
              <view class="omni-panel-title">
                <YbIcon name="book" :size="28" />
                <text>中国药典 2025 · {{ pharmaTotal }} 条</text>
              </view>
              <view class="omni-more-link" hover-class="is-press" @click="openPharmacopoeia()">
                <text>打开药典</text>
                <YbIcon name="chevron-right" :size="24" />
              </view>
            </view>
            <LoadingBar v-if="pharmaPending" label="正在检索药典四部…" />
            <view v-else-if="pharmaFailed" class="home-notice">
              <text class="notice-text">药典检索失败</text>
              <button class="yb-btn is-ghost notice-btn" @click="superSearch.retryAll()">{{ t('audit.retry') }}</button>
            </view>
            <view v-else-if="!pharmaItems.length" class="muted pad">中国药典 2025 中未找到“{{ committed }}”</view>
            <template v-else>
              <view class="omni-cards">
                <view v-for="entry in pharmaItems" :key="entry.id" class="omni-item-card is-col" hover-class="is-press" @click="openPharmacopoeia(entry.id)">
                  <view class="omni-card-top">
                    <text class="omni-item-name">{{ entry.name }}</text>
                    <YbIcon name="chevron-right" :size="26" />
                  </view>
                  <text class="omni-item-meta">{{ entry.volume }} · {{ entry.part }} · 印刷页 {{ entry.bookPage ?? '未标注' }}</text>
                  <text v-if="entry.preview" class="omni-item-preview">{{ entry.preview }}</text>
                </view>
              </view>
              <button v-if="pharmaTotal > pharmaItems.length" class="yb-btn is-ghost more-btn" @click="openPharmacopoeia()">在药典页查看全部 {{ pharmaTotal }} 条</button>
            </template>
          </template>

          <!-- ========== 专属板块：参考资料汇编 ========== -->
          <template v-else-if="omniTab === 'ref'">
            <view class="omni-panel-head">
              <view class="omni-panel-title">
                <YbIcon name="layers" :size="28" />
                <text>参考资料汇编 · {{ refTotal }} 条</text>
              </view>
              <view class="omni-more-link" hover-class="is-press" @click="openRef()">
                <text>打开汇编</text>
                <YbIcon name="chevron-right" :size="24" />
              </view>
            </view>
            <LoadingBar v-if="refPending" label="正在检索全国/上海/山东参考目录…" />
            <view v-else-if="refFailed" class="home-notice">
              <text class="notice-text">参考资料检索失败</text>
              <button class="yb-btn is-ghost notice-btn" @click="superSearch.retryAll()">{{ t('audit.retry') }}</button>
            </view>
            <view v-else-if="!refItems.length" class="muted pad">参考资料汇编中未找到“{{ committed }}”</view>
            <template v-else>
              <view class="omni-cards">
                <view v-for="row in refItems" :key="row.id" class="omni-item-card is-col" hover-class="is-press" @click="openRef(row.id)">
                  <view class="omni-card-top">
                    <view class="ref-mini-head">
                      <text class="ref-mini-badge" :class="refScopeClass(row.scope)">{{ refScopeLabel(row.scope) }}</text>
                      <text class="omni-item-name">{{ row.name }}</text>
                    </view>
                    <YbIcon name="chevron-right" :size="26" />
                  </view>
                  <text class="omni-item-meta">{{ [row.code, row.payClass, row.price ? `${row.price}元` : ''].filter(Boolean).join(' · ') }}</text>
                </view>
              </view>
              <button v-if="refTotal > refItems.length" class="yb-btn is-ghost more-btn" @click="openRef()">在参考资料页查看全部 {{ refTotal }} 条</button>
            </template>
          </template>

          <!-- ========== 综合 / 诊疗 / 药品 / 耗材 / 规范 ========== -->
          <template v-else>
            <!-- 医院等级快捷切换 -->
            <view v-if="omniTab === 'all' || omniTab === 'service'" class="quick-level-bar">
              <text class="quick-level-label">{{ t('home.priceHint', { level: levelLabel(hospitalLevel) }) }}</text>
              <view class="quick-level-pills">
                <view
                  v-for="lv in levels"
                  :key="lv"
                  class="quick-level-pill"
                  :class="{ 'is-on': hospitalLevel === lv }"
                  hover-class="is-press"
                  :hover-stay-time="80"
                  @click="switchLevel(lv)"
                >{{ levelLabel(lv) }}</view>
              </view>
            </view>

            <!-- 筛选工具栏 -->
            <view v-if="omniTab === 'service' || omniTab === 'drug' || omniTab === 'consumable'" class="filter-toolbar">
              <text class="filter-summary">{{ filterSummary }}</text>
              <button class="filter-trigger" :class="{ 'is-on': filterCount }" hover-class="is-press" @click="openFilters">
                <YbIcon name="filter" :size="26" />
                <text>{{ t('search.filters') }}</text>
                <text v-if="filterCount" class="filter-count">{{ filterCount }}</text>
                <YbIcon name="chevron-down" :size="22" />
              </button>
            </view>

            <!-- 综合页聚合板块 1：症状查检验直达卡（搜症状时一眼置顶！） -->
            <view v-if="omniTab === 'all' && committed && kgItems.length" class="surface agg-card is-teal yb-in">
              <view class="agg-head">
                <view class="agg-title-left is-teal">
                  <YbIcon name="stethoscope" :size="28" />
                  <text class="agg-title">症状查检验</text>
                  <text class="agg-pill-tag">25号文 · {{ kgTotal }}项</text>
                </view>
                <view class="agg-more" hover-class="is-press" @click="setOmniTab('symptom')">
                  <text>全部</text>
                  <YbIcon name="chevron-right" :size="22" />
                </view>
              </view>
              <view v-if="kgSymptoms.length" class="kg-match-row is-tight">
                <text v-for="s in kgSymptoms.slice(0, 5)" :key="s" class="kg-pill">{{ ctSoft(s) }}</text>
              </view>
              <view class="agg-rows">
                <view v-for="row in kgItems.slice(0, kgPreviewLimit)" :key="row.itemId" class="agg-row" hover-class="is-press" @click="openKgLab(row)">
                  <view class="agg-row-main">
                    <text class="agg-row-name">{{ ctSoft(row.name) }}</text>
                    <text class="agg-row-meta">{{ row.code }} · {{ ctSoft(row.symptom) }}</text>
                  </view>
                  <YbIcon name="chevron-right" :size="24" />
                </view>
              </view>
            </view>

            <LoadingBar v-if="specActive && nhcPending" :label="t('guide.loading')" />
            <view v-if="specActive && nhcFailed" class="home-notice spec-search-error">
              <text class="notice-text">{{ t('home.searchFail') }}</text>
              <button class="yb-btn is-ghost notice-btn" @click="nhcHits.length ? loadMoreNhc() : refreshNhc(committed)">{{ t('audit.retry') }}</button>
            </view>

            <!-- 骨架屏 -->
            <view v-if="(loading || remotePending) && !specActive && !anyOmniHit">
              <LoadingBar v-if="loading" :percent="catalogBar" :label="t('home.loadingCatalog')" />
              <view class="yb-skel-list">
                <view v-for="n in 4" :key="n" class="yb-skel-card">
                  <view class="yb-skel-line is-title" />
                  <view class="yb-skel-line is-meta" />
                  <view class="yb-skel-line is-price" />
                </view>
              </view>
            </view>
            <view v-else-if="(error || remoteError) && !specActive && !anyOmniHit" class="muted pad">
              {{ error || remoteError }}
              <button class="yb-btn is-ghost retry-pad-btn" @click="retrySearch">{{ t('audit.retry') }}</button>
            </view>
            <view v-else-if="specActive ? (!specRows.length && !nhcPending && !nhcFailed) : (!anyOmniHit && !anyOmniPending)" class="muted pad">
              {{ specActive ? (committed ? t('spec.searchEmpty') : t('spec.search')) : committed ? t('home.notFound', { query: committed }) : t('common.none') }}
              <button v-if="!specActive && filterCount" class="yb-btn is-ghost retry-pad-btn" @click="openFilters">{{ t('audit.adjustFilters') }}</button>
            </view>
            <view v-else>
              <view v-if="specActive" class="result-summary yb-in">{{ t('search.specCount', { count: nhcTotal }) }}</view>
              <view v-else-if="pageRows.length || labelHits.length" class="result-summary yb-in">
                <text>{{ t('search.resultCount', { count: catalogTotalCount, services: serviceCount, drugs: drugCount + (labelsAllowed ? labelTotal : 0), consumables: consumableCount }) }}</text>
                <text v-if="omniTab === 'all' && (kgPending || pharmaPending || refPending)" class="agg-sync-hint">· 正在同步药典与参考…</text>
              </view>
              <view v-if="specActive" class="muted spec-note">{{ t('spec.note') }}</view>
              <view v-if="listRows.length || labelHits.length" class="result-list" :class="{ 'is-fresh': listFresh }">
                <template v-for="(item, idx) in listRows" :key="item.id">
                  <view class="result-row" :class="{ 'is-selected': selectedItem?.id === item.id }">
                    <ResultCard
                      :item="item"
                      :level="hospitalLevel"
                      :query="committed"
                      :hops="hopsOf(item)"
                      :pharmacopoeia="pharmaByName[item.name] || NO_PHARMA"
                      @open="openCard(item)"
                      @warm="prefetchDetail(item)"
                      @jump="jumpTo"
                    />
                  </view>
                  <view v-if="idx === 3 && listRows.length > 3" class="result-row is-ad-row">
                    <AdNativeCard placement="search" compact />
                  </view>
                </template>
                <view v-for="product in labelHits" :key="'label-'+product.id" class="result-row label-result-row" @click="openLabelProduct(product.id)">
                  <DrugLabelCard :product="product" />
                </view>
              </view>
              <LoadingBar v-if="labelPending" :label="t('label.loading')" />
              <view v-if="labelsAllowed && labelFailed" class="home-notice label-search-error">
                <text class="notice-text">{{ t('label.failed') }}</text>
                <button class="yb-btn is-ghost notice-btn" @click="labelSearch.retry">{{ t('audit.retry') }}</button>
              </view>
              <button v-if="listHasMore" class="yb-btn is-ghost more-btn" :disabled="labelPending || (specActive && nhcPending)" hover-class="is-press" :hover-stay-time="80" @click="loadMore">{{ t('home.loadMore') }}</button>
            </view>

            <!-- 综合页聚合板块 2：中国药典 2025 -->
            <view v-if="omniTab === 'all' && committed && pharmaItems.length" class="surface agg-card yb-in">
              <view class="agg-head">
                <view class="agg-title-left is-emerald">
                  <YbIcon name="book" :size="28" />
                  <text class="agg-title">中国药典 · 2025</text>
                  <text class="agg-pill-tag">{{ pharmaTotal }}条</text>
                </view>
                <view class="agg-more" hover-class="is-press" @click="setOmniTab('pharma')">
                  <text>全部</text>
                  <YbIcon name="chevron-right" :size="22" />
                </view>
              </view>
              <view class="agg-rows">
                <view v-for="entry in pharmaItems.slice(0, 3)" :key="entry.id" class="agg-row is-col" hover-class="is-press" @click="openPharmacopoeia(entry.id)">
                  <view class="agg-row-top">
                    <text class="agg-row-name">{{ entry.name }}</text>
                    <YbIcon name="chevron-right" :size="24" />
                  </view>
                  <text class="agg-row-meta">{{ entry.volume }} · {{ entry.part }} · 印刷页 {{ entry.bookPage ?? '未标注' }}</text>
                  <text v-if="entry.preview" class="agg-row-preview">{{ entry.preview }}</text>
                </view>
              </view>
            </view>

            <!-- 综合页聚合板块 3：国家技术规范 -->
            <view v-if="nhcHits.length && !specActive" class="surface agg-card yb-in">
              <view class="agg-head">
                <view class="agg-title-left is-indigo">
                  <YbIcon name="file-text" :size="28" />
                  <text class="agg-title">{{ t('spec.title') }}</text>
                  <text class="agg-pill-tag">{{ nhcTotal }}条</text>
                </view>
                <view class="agg-more" hover-class="is-press" @click="setOmniTab('spec')">
                  <text>全部</text>
                  <YbIcon name="chevron-right" :size="22" />
                </view>
              </view>
              <view class="agg-rows">
                <view v-for="row in nhcHits.slice(0, 4)" :key="row.code" class="agg-row" hover-class="is-press" :hover-stay-time="80" @click="openSpec(row.code)">
                  <view class="agg-row-main">
                    <text class="agg-row-name">{{ row.name }}</text>
                    <text class="agg-row-meta">{{ row.code }} · {{ t('spec.pageLabel', { page: row.page }) }}</text>
                  </view>
                  <YbIcon name="chevron-right" :size="24" />
                </view>
              </view>
            </view>

            <!-- 综合页聚合板块 4：参考资料汇编（全国/上海/山东） -->
            <view v-if="omniTab === 'all' && committed && refItems.length" class="surface agg-card yb-in">
              <view class="agg-head">
                <view class="agg-title-left is-amber">
                  <YbIcon name="layers" :size="28" />
                  <text class="agg-title">参考资料汇编</text>
                  <text class="agg-pill-tag">{{ refTotal }}条</text>
                </view>
                <view class="agg-more" hover-class="is-press" @click="setOmniTab('ref')">
                  <text>全部</text>
                  <YbIcon name="chevron-right" :size="22" />
                </view>
              </view>
              <view class="agg-rows">
                <view v-for="row in refItems.slice(0, 3)" :key="row.id" class="agg-row" hover-class="is-press" @click="openRef(row.id)">
                  <view class="agg-row-main">
                    <view class="ref-mini-head">
                      <text class="ref-mini-badge" :class="refScopeClass(row.scope)">{{ refScopeLabel(row.scope) }}</text>
                      <text class="agg-row-name">{{ row.name }}</text>
                    </view>
                    <text class="agg-row-meta">{{ [row.code, row.payClass, row.price ? `${row.price}元` : ''].filter(Boolean).join(' · ') }}</text>
                  </view>
                  <YbIcon name="chevron-right" :size="24" />
                </view>
              </view>
            </view>
          </template>
        </view>

        <!-- 宽屏右侧预览栏 -->
        <view class="search-side-column">
          <view class="wide-search-panel">
            <text class="wide-search-kicker">{{ t('search.filters') }}</text>
            <text class="wide-search-scope">{{ t(scopeKeys[scope]) }}</text>
            <button v-if="omniTab === 'service' || omniTab === 'drug' || omniTab === 'consumable'" class="filter-trigger wide-filter-trigger" :class="{ 'is-on': filterCount }" hover-class="is-press" @click="openFilters">
              <YbIcon name="filter" :size="26" />
              <text>{{ t('search.filters') }}</text>
              <text v-if="filterCount" class="filter-count">{{ filterCount }}</text>
              <YbIcon name="chevron-down" :size="22" />
            </button>
            <text v-else class="wide-search-note">{{ scope === 'spec' ? t('spec.note') : t('home.priceHint', { level: levelLabel(hospitalLevel) }) }}</text>
          </view>
          <view v-if="wideViewport && selectedItem" class="wide-preview-panel" aria-live="polite">
            <view class="wide-preview-head">
              <view>
                <text class="wide-preview-kicker">{{ t('detail.catalog') }}</text>
                <view class="wide-preview-title">{{ ctSoft(selectedItem.name) }}</view>
              </view>
              <button class="wide-preview-close" aria-label="Close preview" hover-class="is-press" @click="clearSelected">
                <YbIcon name="close" :size="26" />
              </button>
            </view>
            <view class="wide-preview-meta">
              <text>{{ selectedItem.code || t('result.noCode') }}</text>
              <text v-if="isDrug(selectedItem)">{{ drugKindText(selectedItem.kind) }}</text>
              <text v-else-if="isConsumable(selectedItem)">{{ hcKindText(selectedItem.hcKind) }}</text>
              <text v-else>{{ categoryLabel(selectedItem.cat1) }}</text>
            </view>
            <view v-if="selectedLoading" class="wide-preview-loading"><LoadingBar inline /></view>
            <template v-else>
              <view v-if="!isDrug(selectedItem) && !isConsumable(selectedItem) && !isSpec(selectedItem)" class="wide-preview-matrix">
                <view
                  v-for="lv in levels"
                  :key="lv"
                  class="wide-preview-tier"
                  :class="{ 'is-on': hospitalLevel === lv }"
                  @click="switchLevel(lv)"
                >
                  <text class="wide-preview-tier-lv">{{ levelLabel(lv) }}</text>
                  <text class="wide-preview-tier-val">{{ drawerPrice(priceByLevel(selectedItem, lv), selectedDetail?.priceNote || '') }}</text>
                </view>
              </view>
              <view v-else-if="isConsumable(selectedItem)" class="wide-preview-price">
                <text>{{ t('detail.livePrice') }}</text>
                <text>{{ selectedItem.hcPrice || t('hc.card.noPrice') }}</text>
              </view>
              <view v-if="selectedDetail?.priceNote" class="wide-preview-block">
                <text class="wide-preview-label">{{ t('guide.priceNote') }}</text>
                <text>{{ ct(selectedDetail.priceNote) }}</text>
              </view>
              <view v-if="selectedItem.remark" class="wide-preview-block">
                <text class="wide-preview-label">{{ t('detail.remark') }}</text>
                <text>{{ ct(selectedItem.remark) }}</text>
              </view>
              <view v-if="selectedDetail?.composition" class="wide-preview-block">
                <text class="wide-preview-label">{{ t('detail.priceComposition') }}</text>
                <text>{{ ct(selectedDetail.composition) }}</text>
              </view>
            </template>
            <view class="wide-preview-actions">
              <button class="yb-btn is-ghost wide-preview-action" hover-class="is-press" @click="copySelectedCode">{{ isDrug(selectedItem) ? t('detail.copyName') : t('detail.copyCode') }}</button>
              <button class="yb-btn wide-preview-action" hover-class="is-press" @click="openSelectedDetail">{{ t('graph.open') }}</button>
            </view>
          </view>
          <view v-else-if="wideViewport" class="wide-preview-empty">
            <view class="wide-preview-empty-mark"><YbIcon name="search" :size="28" /></view>
            <view class="wide-preview-empty-title">{{ t('common.none') }}</view>
            <view class="wide-preview-empty-note">{{ localeClass.includes('en') ? 'Select a result to preview its details here.' : '点击左侧结果，在这里展开查看详情。' }}</view>
          </view>
        </view>
      </view>
    </template>

    <!-- 底部筛选抽屉 -->
    <view v-if="filterOpen" class="filter-layer">
      <view class="filter-backdrop" @click="closeFilters" @touchmove.stop.prevent />
      <view class="filter-sheet" role="dialog" aria-modal="true" :aria-label="t('search.filters')" @touchmove.stop>
        <view class="filter-sheet-head">
          <view class="filter-sheet-title">{{ t('search.filters') }} · {{ t(scopeKeys[scope]) }}</view>
          <button class="filter-close" hover-class="is-press" @click="closeFilters">{{ t('search.cancel') }}</button>
        </view>
        <scroll-view scroll-y :show-scrollbar="false" class="filter-options">
          <view v-if="scope === 'consumable'" class="filter-section">
            <view class="filter-section-title">{{ t('search.hcKind') }}</view>
            <view class="filter-grid hc-filters">
              <button v-for="filter in hcFilters" :key="filter" class="filter-option" :class="{ 'is-on': draftConsumableFilter === filter }"
                hover-class="is-press" @click="draftConsumableFilter = filter">{{ hcFilterLabel(filter) }}</button>
            </view>
          </view>
          <view v-if="scope !== 'spec'" class="filter-section">
            <view class="filter-section-title">{{ scope === 'drug' ? t('search.coverage') : t('search.status') }}</view>
            <view v-if="scope === 'drug'" class="filter-grid drug-filters">
              <button v-for="filter in drugFilters" :key="filter" class="filter-option" :class="{ 'is-on': draftDrugFilter === filter }"
                hover-class="is-press" @click="draftDrugFilter = filter">{{ t('search.drugFilter.' + filter) }}</button>
            </view>
            <view v-else-if="scope === 'consumable'" class="filter-grid hc-status-filters">
              <button v-for="filter in consumableFilters" :key="filter.value" class="filter-option" :class="{ 'is-on': draftStatus === filter.value }"
                hover-class="is-press" @click="draftStatus = filter.value">{{ filter.label }}</button>
            </view>
            <view v-else class="filter-grid service-filters">
              <button v-for="filter in serviceFilters" :key="filter.value" class="filter-option" :class="{ 'is-on': draftStatus === filter.value }"
                hover-class="is-press" @click="draftStatus = filter.value">{{ filter.label }}</button>
            </view>
          </view>
          <view v-if="scope !== 'consumable' && scope !== 'spec'" class="filter-section">
            <view class="filter-section-title">{{ t('search.category') }}</view>
            <view class="filter-grid category-filters">
              <button class="filter-option" :class="{ 'is-on': draftCategory === '全部' }" hover-class="is-press" @click="draftCategory = '全部'">{{ t('common.all') }}</button>
              <button v-for="c in categories" :key="c.value" class="filter-option" :class="{ 'is-on': draftCategory === c.value }"
                hover-class="is-press" @click="draftCategory = c.value">{{ c.label }}</button>
            </view>
          </view>
        </scroll-view>
        <view class="filter-sheet-actions">
          <button class="filter-reset" hover-class="is-press" @click="resetDraftFilters">{{ t('search.reset') }}</button>
          <button class="filter-apply" hover-class="is-press" @click="applyFilters">{{ t('search.apply') }}</button>
        </view>
      </view>
    </view>

    <!-- 回到顶部 FAB -->
    <view v-if="showTop && !onHome" class="fab-top" hover-class="is-press" :hover-stay-time="80" @click="scrollToTop">
      <YbIcon name="arrow-up" :size="34" />
    </view>

    <!-- 非无限用户查询次数补充弹窗（看激励视频 adunit-cf3def0a6208c346 加次数） -->
    <view v-if="quotaModalOpen" class="quota-layer" @touchmove.stop.prevent>
      <view class="quota-backdrop" @click="quotaModalOpen = false" />
      <view class="quota-sheet" role="dialog" aria-modal="true" @touchmove.stop>
        <view class="quota-head">
          <view class="quota-ico"><YbIcon name="sparkles" :size="32" /></view>
          <view class="quota-head-text">
            <text class="quota-title">{{ effectiveQuota.remaining <= 0 ? '今日免费查询次数已用完' : `今日剩余 ${effectiveQuota.remaining} 次查询` }}</text>
            <text class="quota-sub">已使用 {{ effectiveQuota.dailyUsed }} / {{ effectiveQuota.dailyLimit }} 次{{ effectiveQuota.extra ? `（含视频奖励 +${effectiveQuota.extra} 次）` : '' }}</text>
          </view>
        </view>
        <view class="quota-desc">完整观看一次激励视频即可立即增加 {{ effectiveQuota.adBonus }} 次查询额度，也可每日签到免费领取次数。</view>
        <view class="quota-actions">
          <view class="yb-btn quota-btn-primary" :class="{ 'is-off': quotaAdBusy }" hover-class="is-press" @click="onWatchAdForQuota">
            <text>{{ quotaAdBusy ? '正在加载视频…' : `看视频免费 +${effectiveQuota.adBonus} 次` }}</text>
          </view>
          <view class="quota-secondary-row">
            <view class="yb-btn is-ghost quota-btn-sub" hover-class="is-press" @click="openMeTab">去签到领次数</view>
            <view class="yb-btn is-ghost quota-btn-sub" hover-class="is-press" @click="quotaModalOpen = false">稍后再说</view>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* ==================== 首页：极简居中大搜索舞台 ==================== */
.yb-page.is-home {
  display: flex;
  flex-direction: column;
}

.home-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 4rpx 0 8rpx;
}

.top-ver-pill {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-3);
  font-size: 20rpx;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.top-ver-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: var(--yb-now);
}

.top-right-tools {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.mini-lv-switch {
  display: inline-flex;
  padding: 4rpx;
  border-radius: 999rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
}

.mini-lv-opt {
  padding: 5rpx 14rpx;
  border-radius: 999rpx;
  color: var(--yb-text-3);
  font-size: 20rpx;
  font-weight: 600;
}

.mini-lv-opt.is-on {
  background: var(--yb-primary);
  color: #ffffff;
  font-weight: 700;
}

.top-login-pill {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 7rpx 16rpx;
  border-radius: 999rpx;
  background: var(--yb-primary-soft);
  border: 1rpx solid var(--yb-chip-on-border);
  color: var(--yb-primary);
  font-size: 20rpx;
  font-weight: 650;
}

.top-quota-pill {
  display: inline-flex;
  align-items: center;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-2);
  font-size: 20rpx;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.top-quota-pill.is-low {
  background: var(--yb-soon-bg);
  border-color: var(--yb-soon-border);
  color: var(--yb-soon-fg);
}

.result-row.is-ad-row {
  grid-column: 1 / -1;
}

/* 次数补充磨砂弹窗 */
.quota-layer {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 36rpx;
  box-sizing: border-box;
}

.quota-backdrop {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

.quota-sheet {
  position: relative;
  z-index: 2;
  width: 100%;
  max-width: 620rpx;
  padding: 32rpx 28rpx 26rpx;
  border-radius: 32rpx;
  background: var(--yb-surface);
  border: 1rpx solid var(--yb-glass-border);
  box-shadow: 0 24rpx 60rpx rgba(15, 23, 42, 0.22);
}

.quota-head {
  display: flex;
  align-items: center;
  gap: 16rpx;
}

.quota-ico {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  flex: none;
  border-radius: 20rpx;
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
}

.quota-head-text {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.quota-title {
  color: var(--yb-text);
  font-size: 30rpx;
  font-weight: 740;
}

.quota-sub {
  color: var(--yb-text-3);
  font-size: 22rpx;
}

.quota-desc {
  margin-top: 18rpx;
  color: var(--yb-text-2);
  font-size: 24rpx;
  line-height: 1.6;
}

.quota-actions {
  display: flex;
  flex-direction: column;
  gap: 12rpx;
  margin-top: 24rpx;
}

.quota-btn-primary {
  width: 100%;
  min-height: 84rpx;
  font-size: 27rpx;
  font-weight: 700;
}

.quota-secondary-row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12rpx;
}

.quota-btn-sub {
  min-height: 74rpx;
  font-size: 24rpx;
}

.hero-stage {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding-top: 7vh;
  transition: padding-top 0.22s var(--yb-ease);
}

.hero-stage.is-lifted {
  padding-top: 20rpx;
}

.brand-center {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  margin-bottom: 34rpx;
}

.center-logo {
  width: 136rpx;
  height: 136rpx;
  padding: 12rpx;
  box-sizing: border-box;
  border-radius: 36rpx;
  background: var(--yb-glass-strong);
  border: 1.5rpx solid var(--yb-border);
  box-shadow: 0 12rpx 34rpx rgba(37, 99, 235, 0.12), 0 2rpx 8rpx rgba(15, 23, 42, 0.04);
}

.center-title {
  margin-top: 20rpx;
  color: var(--yb-text);
  font-size: 48rpx;
  font-weight: 760;
  line-height: 1.2;
  letter-spacing: -0.02em;
}

.center-sub {
  margin-top: 10rpx;
  color: var(--yb-text-3);
  font-size: 23rpx;
  line-height: 1.5;
}

/* 超大双层玻璃搜索盒（Perplexity / 夸克大搜索质感） */
.mega-search-wrap {
  position: relative;
  z-index: 30;
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
}

.mega-search-wrap.is-work {
  max-width: 1080px;
}

.mega-search {
  display: flex;
  flex-direction: column;
  padding: 16rpx 18rpx 16rpx 24rpx;
  border-radius: 36rpx;
  background: var(--yb-search-bg);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border: 1.5rpx solid var(--yb-search-border);
  box-shadow: 0 18rpx 52rpx rgba(15, 23, 42, 0.08), 0 4rpx 14rpx rgba(37, 99, 235, 0.05);
  transition: border-color 0.2s var(--yb-ease), box-shadow 0.2s var(--yb-ease);
}

.mega-search.is-on {
  border-color: var(--yb-search-focus-border);
  box-shadow: 0 22rpx 60rpx rgba(37, 99, 235, 0.16), 0 0 0 6rpx rgba(37, 99, 235, 0.08);
}

.mega-input-row {
  display: flex;
  align-items: center;
  gap: 14rpx;
  min-height: 92rpx;
}

.mega-ico {
  flex: none;
  display: inline-flex;
  align-items: center;
  color: var(--yb-primary);
}

.mega-input {
  flex: 1;
  min-width: 0;
  height: 88rpx;
  border: 0;
  background: transparent;
  color: var(--yb-text);
  font-size: 32rpx;
  font-weight: 500;
}

.mega-foot-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 12rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid var(--yb-border);
}

.mode-scroll {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow-wrap: normal;
}

.mode-pills {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8rpx;
  width: max-content;
}

.mode-pill {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 6rpx;
  padding: 10rpx 18rpx;
  border-radius: 999rpx;
  color: var(--yb-text-3);
  font-size: 22rpx;
  font-weight: 600;
  white-space: nowrap;
  overflow-wrap: normal;
  word-break: keep-all;
  transition: background 0.16s ease, color 0.16s ease;
}

.mode-pill.is-on {
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  font-weight: 700;
}

.mega-submit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8rpx;
  flex: none;
  min-height: 74rpx;
  margin: 0;
  padding: 0 28rpx;
  border-radius: 999rpx;
  background: var(--yb-primary);
  color: #ffffff;
  font-size: 26rpx;
  font-weight: 650;
  line-height: 1;
  box-shadow: 0 8rpx 20rpx rgba(37, 99, 235, 0.28);
}

.mega-submit::after,
.search-submit::after { border: 0; }

/* 实时联想下拉面板 */
.suggest-dropdown {
  position: relative;
  z-index: 40;
  margin-top: 12rpx;
  padding: 8rpx 0;
  border-radius: 28rpx;
  background: var(--yb-glass-strong);
  backdrop-filter: blur(24px);
  -webkit-backdrop-filter: blur(24px);
  border: 1rpx solid var(--yb-border-strong);
  box-shadow: 0 18rpx 48rpx rgba(15, 23, 42, 0.12);
  overflow: hidden;
}

.suggest-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
  padding: 18rpx 24rpx;
  border-bottom: 1rpx solid var(--yb-border);
}

.suggest-row:last-child { border-bottom: 0; }

.suggest-ico {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52rpx;
  height: 52rpx;
  border-radius: 16rpx;
  flex: none;
  background: var(--yb-level-track);
  color: var(--yb-text-3);
}

.suggest-ico.is-symptom { background: var(--yb-teal-soft); color: var(--yb-teal); }
.suggest-ico.is-service { background: var(--yb-primary-soft); color: var(--yb-primary); }
.suggest-ico.is-drug { background: var(--yb-pay-a-bg); color: var(--yb-pay-a-fg); }
.suggest-ico.is-consumable { background: var(--yb-badge-hc-bg); color: var(--yb-badge-hc-fg); }
.suggest-ico.is-all { background: var(--yb-indigo-soft); color: var(--yb-indigo); }

.suggest-main {
  flex: 1;
  min-width: 0;
}

.suggest-title {
  color: var(--yb-text);
  font-size: 27rpx;
  font-weight: 600;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.suggest-sub {
  display: block;
  margin-top: 4rpx;
  color: var(--yb-text-3);
  font-size: 21rpx;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.suggest-badge {
  flex: none;
  padding: 4rpx 12rpx;
  border-radius: 999rpx;
  font-size: 19rpx;
  font-weight: 700;
}

.suggest-badge.is-service { background: var(--yb-primary-soft); color: var(--yb-primary); }
.suggest-badge.is-drug { background: var(--yb-pay-a-bg); color: var(--yb-pay-a-fg); }
.suggest-badge.is-consumable { background: var(--yb-badge-hc-bg); color: var(--yb-badge-hc-fg); }
.suggest-badge.is-symptom { background: var(--yb-teal-soft); color: var(--yb-teal); }

.suggest-arrow {
  flex: none;
  color: var(--yb-text-4);
  display: inline-flex;
  align-items: center;
}

/* 搜索框下方的极轻历史与示例词 */
.quiet-block {
  width: 100%;
  max-width: 720px;
  margin: 28rpx auto 0;
}

.quiet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14rpx;
  padding: 0 6rpx;
}

.quiet-label {
  color: var(--yb-text-4);
  font-size: 22rpx;
  font-weight: 600;
}

.quiet-action {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  color: var(--yb-text-3);
  font-size: 22rpx;
}

.quiet-scroll {
  white-space: nowrap;
  overflow-wrap: normal;
}

.quiet-track {
  display: inline-flex;
  flex-wrap: nowrap;
  gap: 12rpx;
  width: max-content;
}

.starter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
}

.quiet-chip {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 8rpx;
  padding: 10rpx 20rpx;
  border-radius: 999rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-2);
  font-size: 24rpx;
  font-weight: 500;
  white-space: nowrap;
  overflow-wrap: normal;
  word-break: keep-all;
}

.quiet-chip.is-his {
  padding: 8rpx 10rpx 8rpx 20rpx;
}

.quiet-chip-text {
  max-width: 12em;
  overflow: hidden;
  text-overflow: ellipsis;
}

.quiet-chip-x {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40rpx;
  height: 40rpx;
  color: var(--yb-text-4);
}

.starter-tag {
  color: var(--yb-text-4);
  font-size: 19rpx;
}

/* 底部低调专题直达行 */
.dock-section {
  margin-top: 44rpx;
}

.dock-scroll {
  width: calc(100% + 56rpx);
  margin: 0 -28rpx;
  white-space: nowrap;
  overflow-wrap: normal;
}

.dock-track {
  display: inline-flex;
  flex-wrap: nowrap;
  gap: 12rpx;
  width: max-content;
  padding: 4rpx 28rpx 8rpx;
}

.dock-pill {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 8rpx;
  padding: 12rpx 22rpx;
  border-radius: 999rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-2);
  font-size: 23rpx;
  font-weight: 600;
  white-space: nowrap;
  overflow-wrap: normal;
  word-break: keep-all;
  box-shadow: 0 2rpx 8rpx rgba(15, 23, 42, 0.025);
}

.catalog-footnote {
  margin-top: 22rpx;
  color: var(--yb-text-4);
  font-size: 21rpx;
  line-height: 1.5;
  text-align: center;
}

/* ==================== 搜索工作台与聚合板块 ==================== */
.search-submit {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  flex: none;
  min-height: 74rpx;
  margin: 0;
  padding: 0 26rpx;
  border-radius: 999rpx;
  background: var(--yb-primary);
  color: #ffffff;
  font-size: 25rpx;
  font-weight: 650;
  line-height: 1;
}

.search-input.is-tibetan,
.mega-input.is-tibetan {
  font-family: 'QhybTibetan', 'Microsoft Himalaya', serif;
  font-size: 30rpx;
}

.omni-tabs-scroll {
  width: calc(100% + 56rpx);
  margin: 16rpx -28rpx 14rpx;
  white-space: nowrap;
  overflow-wrap: normal;
}

.omni-tabs {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 10rpx;
  width: max-content;
  padding: 4rpx 28rpx;
}

.omni-tab {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 8rpx;
  padding: 12rpx 22rpx;
  border-radius: 999rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  color: var(--yb-text-2);
  font-size: 24rpx;
  font-weight: 600;
  white-space: nowrap;
  overflow-wrap: normal;
  word-break: keep-all;
  transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.omni-tab.is-on {
  background: var(--yb-primary);
  border-color: var(--yb-primary);
  color: #ffffff;
  font-weight: 700;
  box-shadow: 0 6rpx 16rpx rgba(37, 99, 235, 0.22);
}

.omni-tab-cnt {
  padding: 1rpx 10rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-3);
  font-size: 19rpx;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.omni-tab.is-on .omni-tab-cnt {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}

.omni-tab-dot {
  opacity: 0.6;
}

/* 聚合板块卡片 */
.agg-card {
  margin-bottom: 20rpx;
  padding: 24rpx 24rpx 18rpx;
}

.agg-card.is-teal {
  border-color: rgba(13, 148, 136, 0.22);
}

.agg-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-bottom: 14rpx;
}

.agg-title-left {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  min-width: 0;
}

.agg-title-left.is-teal { color: var(--yb-teal); }
.agg-title-left.is-emerald { color: var(--yb-pay-a-fg); }
.agg-title-left.is-indigo { color: var(--yb-indigo); }
.agg-title-left.is-amber { color: var(--yb-amber); }

.agg-title {
  color: var(--yb-text);
  font-size: 27rpx;
  font-weight: 720;
}

.agg-pill-tag {
  padding: 2rpx 12rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-3);
  font-size: 20rpx;
  font-weight: 600;
}

.agg-more {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  color: var(--yb-primary);
  font-size: 23rpx;
  font-weight: 650;
  flex: none;
}

.kg-match-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-bottom: 14rpx;
}

.kg-match-row.is-tight {
  margin-bottom: 12rpx;
}

.kg-pill {
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-teal-soft);
  color: var(--yb-teal);
  font-size: 21rpx;
  font-weight: 600;
}

.agg-rows {
  display: flex;
  flex-direction: column;
}

.agg-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  padding: 16rpx 0;
  border-top: 1rpx solid var(--yb-border);
  color: var(--yb-text-4);
}

.agg-row.is-col {
  flex-direction: column;
  align-items: stretch;
  gap: 6rpx;
}

.agg-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.agg-row-main {
  flex: 1;
  min-width: 0;
}

.agg-row-name {
  display: block;
  color: var(--yb-text);
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1.4;
}

.agg-row-meta {
  display: block;
  margin-top: 4rpx;
  color: var(--yb-text-3);
  font-size: 21rpx;
}

.agg-row-preview {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--yb-text-2);
  font-size: 23rpx;
  line-height: 1.55;
}

.agg-sync-hint {
  color: var(--yb-primary);
  font-size: 22rpx;
}

/* 专属 Tab 列表 */
.omni-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin: 8rpx 4rpx 16rpx;
}

.omni-panel-title {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  color: var(--yb-text);
  font-size: 28rpx;
  font-weight: 720;
}

.omni-more-link {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  color: var(--yb-primary);
  font-size: 24rpx;
  font-weight: 600;
}

.omni-cards {
  display: flex;
  flex-direction: column;
  gap: 14rpx;
}

.omni-item-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  padding: 22rpx 24rpx;
  border-radius: 26rpx;
  background: var(--yb-glass);
  border: 1rpx solid var(--yb-border);
  box-shadow: var(--yb-card-shadow);
  color: var(--yb-text-4);
}

.omni-item-card.is-col {
  flex-direction: column;
  align-items: stretch;
  gap: 8rpx;
}

.omni-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.omni-item-main { flex: 1; min-width: 0; }
.omni-item-name { color: var(--yb-text); font-size: 28rpx; font-weight: 650; line-height: 1.4; }
.omni-item-meta { display: block; margin-top: 4rpx; color: var(--yb-text-3); font-size: 22rpx; }
.omni-item-preview {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  color: var(--yb-text-2);
  font-size: 24rpx;
  line-height: 1.6;
}

.ref-mini-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10rpx;
}

.ref-mini-badge {
  padding: 2rpx 10rpx;
  border-radius: 8rpx;
  font-size: 19rpx;
  font-weight: 700;
}

.ref-mini-badge.is-cn { background: #e8f0ff; color: #1d4ed8; }
.ref-mini-badge.is-sh { background: #fdeee4; color: #c2410c; }
.ref-mini-badge.is-sd { background: #e3f5ec; color: #047857; }
.theme-dark .ref-mini-badge.is-cn { background: #1e2f52; color: #9dbcff; }
.theme-dark .ref-mini-badge.is-sh { background: #3d2617; color: #f0a878; }
.theme-dark .ref-mini-badge.is-sd { background: #14342a; color: #6fd2a6; }

/* 快捷医院等级与筛选 */
.quick-level-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
  margin: 4rpx 0 10rpx;
  padding: 0 4rpx;
}

.quick-level-label {
  flex: 1;
  min-width: 0;
  color: var(--yb-text-3);
  font-size: 23rpx;
}

.quick-level-pills {
  display: inline-flex;
  flex: none;
  padding: 4rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
}

.quick-level-pill {
  padding: 7rpx 16rpx;
  border-radius: 999rpx;
  color: var(--yb-text-2);
  font-size: 22rpx;
  font-weight: 600;
}

.quick-level-pill.is-on {
  background: var(--yb-surface);
  color: var(--yb-primary);
  font-weight: 700;
  box-shadow: 0 2rpx 8rpx rgba(15, 23, 42, 0.08);
}

.filter-toolbar { display: flex; align-items: center; gap: 16rpx; margin: 12rpx 0; }
.filter-summary { flex: 1; min-width: 0; font-size: 23rpx; color: var(--yb-text-3); overflow-wrap: anywhere; }
.filter-trigger {
  display: inline-flex; align-items: center; gap: 8rpx; flex-shrink: 0;
  min-height: 70rpx; margin: 0; padding: 0 22rpx; border-radius: 999rpx;
  font-size: 24rpx; font-weight: 600; color: var(--yb-text-2);
  background: var(--yb-glass-strong); border: 1rpx solid var(--yb-border);
}
.filter-trigger.is-on { color: var(--yb-primary); background: var(--yb-primary-soft); border-color: var(--yb-chip-on-border); }
.filter-count { padding: 0 10rpx; border-radius: 999rpx; background: var(--yb-primary); color: #ffffff; font-size: 20rpx; font-weight: 700; }

.filter-layer { position: fixed; inset: 0; z-index: 1000; }
.filter-backdrop { position: absolute; inset: 0; background: rgba(15, 23, 42, 0.42); backdrop-filter: blur(4px); }
.filter-sheet {
  position: absolute; bottom: 0; left: 0; right: 0;
  display: flex; flex-direction: column; height: 78vh; max-height: 640px; max-width: 750px;
  margin: 0 auto; border-radius: 36rpx 36rpx 0 0; background: var(--yb-surface); color: var(--yb-text);
  box-shadow: 0 -16rpx 48rpx rgba(15, 23, 42, 0.16); overflow: hidden;
}
.filter-sheet-head { display: flex; flex-shrink: 0; align-items: center; gap: 20rpx; padding: 24rpx 32rpx 18rpx; border-bottom: 1rpx solid var(--yb-border); }
.filter-sheet-title { flex: 1; min-width: 0; font-size: 30rpx; font-weight: 720; overflow-wrap: anywhere; }
.filter-close { display: flex; align-items: center; justify-content: center; flex-shrink: 0; min-height: 64rpx; margin: 0; padding: 0 12rpx; background: transparent; color: var(--yb-text-3); font-size: 26rpx; }
.filter-options { flex: 1; height: 0; min-height: 0; }
.filter-section { padding: 24rpx 32rpx 10rpx; }
.filter-section:last-child { padding-bottom: 28rpx; }
.filter-section-title { margin-bottom: 16rpx; color: var(--yb-text-3); font-size: 24rpx; font-weight: 650; }
.filter-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14rpx; }
.filter-option {
  display: flex; align-items: center; justify-content: center; box-sizing: border-box;
  width: 100%; min-width: 0; min-height: 76rpx; margin: 0; padding: 14rpx 16rpx;
  border: 1.5rpx solid transparent; border-radius: 18rpx; background: var(--yb-bg);
  color: var(--yb-text-2); font-size: 25rpx; line-height: 1.45; white-space: normal; overflow-wrap: anywhere;
}
.filter-option.is-on { border-color: var(--yb-primary); color: var(--yb-primary); background: var(--yb-primary-soft); font-weight: 650; }
.filter-sheet-actions { display: flex; flex-shrink: 0; gap: 16rpx; padding: 20rpx 32rpx; padding-bottom: calc(20rpx + env(safe-area-inset-bottom)); border-top: 1rpx solid var(--yb-border); }
.filter-reset, .filter-apply { display: flex; align-items: center; justify-content: center; margin: 0; padding: 16rpx; min-width: 0; min-height: 84rpx; border-radius: 999rpx; font-size: 27rpx; font-weight: 650; line-height: 1.4; }
.filter-reset { flex: 1; background: var(--yb-bg); color: var(--yb-text-2); }
.filter-apply { flex: 2; background: var(--yb-primary); color: var(--yb-btn-fg); }
.filter-layer button::after, .filter-trigger::after { border: 0; }

.notice-text { flex: 1; min-width: 0; }
.notice-btn { flex: none; min-height: 60rpx; padding: 0 22rpx; font-size: 23rpx; }
.retry-pad-btn, .more-btn { margin-top: 18rpx; }
.spec-note { margin: 0 0 18rpx; padding: 0 6rpx; font-size: 22rpx; }

@media (min-width: 751px) {
  /* 折叠屏展开态 / 平板：稳定 px 标尺，拒绝 rpx 膨胀 */
  .home-topbar {
    width: 100%;
    max-width: 1120px;
    margin: 0 auto;
    padding: 4px 0 8px;
  }
  .top-ver-pill {
    padding: 5px 12px;
    font-size: 12px;
  }
  .top-ver-dot {
    width: 7px;
    height: 7px;
  }
  .mini-lv-opt {
    padding: 4px 12px;
    font-size: 12px;
  }
  .top-login-pill {
    padding: 5px 12px;
    font-size: 12px;
  }
  .hero-stage {
    padding-top: 8vh;
  }
  .hero-stage.is-lifted {
    padding-top: 16px;
  }
  .brand-center {
    margin-bottom: 24px;
  }
  .center-logo {
    width: 76px;
    height: 76px;
    padding: 7px;
    border-radius: 22px;
  }
  .center-title {
    margin-top: 14px;
    font-size: 32px;
  }
  .center-sub {
    margin-top: 8px;
    font-size: 14px;
  }
  .mega-search-wrap {
    max-width: 740px;
  }
  .mega-search-wrap.is-work {
    max-width: 1120px;
  }
  .mega-search {
    padding: 12px 14px 12px 20px;
    border-radius: 26px;
    border-width: 1px;
  }
  .mega-input-row {
    min-height: 52px;
    gap: 10px;
  }
  .mega-input {
    height: 48px;
    font-size: 17px;
  }
  .mega-foot-row {
    margin-top: 8px;
    padding-top: 10px;
    gap: 10px;
  }
  .mode-pills {
    gap: 6px;
  }
  .mode-pill {
    padding: 6px 13px;
    font-size: 13px;
    gap: 5px;
  }
  .mega-submit {
    min-height: 40px;
    padding: 0 20px;
    font-size: 14px;
    gap: 6px;
  }
  .suggest-dropdown {
    margin-top: 8px;
    border-radius: 20px;
    padding: 4px 0;
  }
  .suggest-row {
    padding: 12px 18px;
    gap: 12px;
  }
  .suggest-ico {
    width: 34px;
    height: 34px;
    border-radius: 10px;
  }
  .suggest-title {
    font-size: 15px;
  }
  .suggest-sub {
    font-size: 12px;
  }
  .suggest-badge {
    padding: 3px 9px;
    font-size: 11px;
  }
  .quiet-block {
    max-width: 740px;
    margin-top: 20px;
  }
  .quiet-label,
  .quiet-action {
    font-size: 12px;
  }
  .starter-chips {
    gap: 8px;
  }
  .quiet-chip {
    padding: 6px 14px;
    font-size: 13px;
    gap: 6px;
  }
  .quiet-chip.is-his {
    padding: 5px 8px 5px 14px;
  }
  .starter-tag {
    font-size: 11px;
  }
  .dock-section {
    margin-top: 32px;
  }
  .dock-scroll,
  .omni-tabs-scroll {
    width: 100%;
    max-width: 1120px;
    margin-left: auto;
    margin-right: auto;
  }
  .dock-track,
  .omni-tabs {
    padding-left: 0;
    padding-right: 0;
  }
  .dock-track {
    display: flex;
    justify-content: center;
    flex-wrap: wrap;
    width: 100%;
    gap: 10px;
  }
  .dock-pill {
    padding: 8px 16px;
    font-size: 13px;
    gap: 6px;
  }
  .catalog-footnote {
    margin-top: 16px;
    font-size: 12px;
  }
  /* 工作台维度条、等级条、专属卡片双列网格 */
  .omni-tabs {
    display: flex;
    flex-wrap: wrap;
    width: 100%;
    gap: 8px;
  }
  .omni-tab {
    padding: 7px 14px;
    font-size: 13px;
    gap: 6px;
  }
  .omni-tab-cnt {
    padding: 1px 7px;
    font-size: 11px;
  }
  .quick-level-bar {
    margin: 4px 0 12px;
  }
  .quick-level-label {
    font-size: 13px;
  }
  .quick-level-pill {
    padding: 5px 12px;
    font-size: 12px;
  }
  .omni-cards {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .omni-item-card {
    padding: 16px 18px;
    border-radius: 18px;
  }
  .omni-item-name {
    font-size: 15px;
  }
  .omni-item-meta {
    font-size: 12px;
  }
  .omni-item-preview {
    font-size: 13px;
  }
  .agg-card {
    padding: 18px 20px 14px;
    border-radius: 20px;
    margin-bottom: 16px;
  }
  .agg-title {
    font-size: 15px;
  }
  .agg-row-name {
    font-size: 14px;
  }
  .agg-row-meta {
    font-size: 12px;
  }
  .agg-more {
    font-size: 13px;
  }
  .search-submit {
    min-height: 40px;
    padding: 0 18px;
    font-size: 14px;
  }
}

@media (min-width: 1024px) {
  .mega-search-wrap.is-work,
  .omni-tabs-scroll,
  .top-bar {
    max-width: 1200px;
  }
  .hero-stage {
    padding-top: 10vh;
  }
  .center-title {
    font-size: 36px;
  }
  /* 电脑端右侧开启详情预览栏，左侧专属 Tab 保持清爽单列 */
  .search-main-column .omni-cards {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
}

@media (hover: hover) and (pointer: fine) {
  .suggest-row:hover {
    background: var(--yb-primary-soft);
  }
  .quiet-chip:hover,
  .dock-pill:hover,
  .omni-item-card:hover {
    border-color: var(--yb-chip-on-border);
    background: var(--yb-glass-strong);
    color: var(--yb-primary);
    transform: translateY(-1px);
  }
  .mode-pill:not(.is-on):hover,
  .omni-tab:not(.is-on):hover {
    background: var(--yb-level-track);
    color: var(--yb-text);
  }
  .agg-row:hover {
    background: var(--yb-surface-subtle);
    border-radius: 12px;
    padding-left: 10px;
    padding-right: 10px;
    margin-left: -10px;
    margin-right: -10px;
  }
}
</style>
