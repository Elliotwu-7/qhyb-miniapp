<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { onLoad, onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import ContentNotice from '../../components/ContentNotice.vue'
import AiInterpretation from '../../components/AiInterpretation.vue'
import LoadingBar from '../../components/LoadingBar.vue'
import { useContentTranslation } from '../../lib/content'
import { fitClass } from '../../lib/fit'
import HopList from '../../components/HopList.vue'
import HomePill from '../../components/HomePill.vue'
import LocalApiBadge from '../../components/LocalApiBadge.vue'
import PolicySheet from '../../components/PolicySheet.vue'
import AdNativeCard from '../../components/AdNativeCard.vue'
import ReactionBar from '../../components/ReactionBar.vue'
import SiteFoot from '../../components/SiteFoot.vue'
import YbIcon from '../../components/YbIcon.vue'
import { auditGroupsOf, fetchHcDetail, fetchItemDetail, relatedOf } from '../../lib/data'
import { formatPolicyDateLabel, primaryPolicyForEvent, resolveItemPolicies, type PolicyDoc } from '../../lib/policy'
import { enableShare, shareQuery } from '../../lib/share'
import { findParentItem, mergeAtNote, resolveGuide } from '../../lib/guide'
import { auditRuleText, categoryLabel, drugKindText, hcKindText, localeClass, payLabel, pharmacopoeiaText, t } from '../../lib/i18n'
import { CatalogVersionMismatch, loadItemSpecs, pinnedCatalogVersion, type NhcSpecItem, type SpecConstituent } from '../../lib/nhcSpec'
import { mpCatalogItem, mpKgItemSymptoms, mpPharmacopoeia, type KgItemSymptoms, type PharmacopoeiaHit } from '../../lib/api'
import { decorateHistory, drawerPrice, historyTitle, levelLabel, priceText, sortHistory } from '../../lib/price'
import { hospitalLevel, setHospitalLevel } from '../../lib/session'
import type { HospitalLevel } from '../../lib/types'
import { catalogCached, catalogReady } from '../../lib/store'
import { catalogBar } from '../../lib/progress'
import { routeValue } from '../../lib/route'
import { applyChrome, themeMode } from '../../lib/theme'
import {
  currentPriceOf,
  currentUseHint,
  isEffectivelyStopped,
  isUpcoming,
  isUpcomingExecute,
  laterDateText,
  nextPriceOf,
  priceByLevel,
} from '../../lib/status'
import { isConsumable, isDrug, isLimitedDrug, type AuditGroup, type HcDetail, type HcLink, type HcVariant, type ItemDetail, type SearchItem } from '../../lib/types'

const item = ref<SearchItem | null>(null)
const { ct, ctSoft } = useContentTranslation(true)
/** 此页所有资料使用同一个目录快照。 */
const pinned = ref('')

// 相关症状：只对实验室诊断/检验类项目取。拿不到就不显示，不影响详情其余部分。
const kgSymptoms = ref<KgItemSymptoms | null>(null)
const kgTierTag = computed(() => kgSymptoms.value?.tier === 'category' ? t('kg.category') : kgSymptoms.value?.tier === 'curated' ? t('kg.curated') : '')
watch(
  [() => (item.value && (item.value.cat1 === '实验室诊断' || item.value.cat1 === '检验类') ? item.value.id : ''), () => pinned.value],
  ([id, version]) => {
    kgSymptoms.value = null
    if (!id || !version) return
    mpKgItemSymptoms(id, version)
      .then((res) => {
        if (item.value && item.value.id === id && pinned.value === version && res.catalogVersion === version && res.found && res.symptoms && res.symptoms.length) kgSymptoms.value = res
      })
      .catch(() => {})
  },
  { immediate: true },
)
function openSymptom(word: string) {
  uni.navigateTo({ url: `/pkg-explore/symptom/symptom?q=${encodeURIComponent(word)}` })
}
/** 钉住的目录版本号。解读必须按它取，不能落到现行目录上。 */
const lang = computed(() => (localeClass.value.indexOf('bo') >= 0 ? 'bo' : localeClass.value.indexOf('en') >= 0 ? 'en' : 'zh'))
const detail = ref<ItemDetail | null>(null)
const parent = ref<SearchItem | null>(null)
const parentDetail = ref<ItemDetail | null>(null)
const hops = ref<Array<{ item: SearchItem; rel: string }>>([])
const byNameMap = shallowRef(new Map<string, SearchItem>())
const byIdMap = shallowRef(new Map<string, SearchItem>())
const error = ref('')
// 目录已经在本页/列表页载入时，条目本身（名称、价格、关联）是现成的，
// 只有内涵说明要走网络。这两件事分开记，详见模板开头。
const detailError = ref('')
const loading = ref(true)
const requestedId = ref('')
const requestedDrug = ref('')
const catalogWarnings = ref(false)
const mergeOpen = ref(false)
const histOpen = ref(false)
const specOpen = ref(false)
const shownSpecConstituents = computed(() => {
  const rows = specConstituents.value
  if (specOpen.value || rows.length <= 5) return rows
  return rows.slice(0, 4)
})
const specConstituentRest = computed(() => (specOpen.value ? 0 : Math.max(0, specConstituents.value.length - 4)))
/** 本条目对应的技术规范（定价的上游）。多条时直接在本页列出，逐条进规范页。 */
const specCodes = ref<string[]>([])
const specRows = ref<NhcSpecItem[]>([])
/** 规范这一块自己的失败：它挂了不能让整页详情跟着显示失败。 */
const specError = ref(false)
/** 规范没问到是因为目录版本对不上。正文照常显示，只在规范这一块加一句说明，并允许重试一次。 */
const specMismatch = ref(false)
/** 合并项目的全部组成项目，每条都能点进它自己的规范；没有规范的也列在这里。 */
const specConstituents = ref<SpecConstituent[]>([])
/** 只有合并项目才为真。非合并项目的 constituents 里也有一行（它自己），不能拿行数判断。 */
const specMerged = ref(false)
/** 规范版本早于收费项目的执行年份。旧规范照样显示，只加一句标注。 */
const specOlder = ref(false)
const specVersionText = ref('')
/** 药品在《中国药典》2025年版里的出处。药典库在服务端，按药品名单条问。 */
const pharmaHits = ref<PharmacopoeiaHit[]>([])
function openPharmacopoeia(id = 0) {
  const query = id ? 'id=' + id : 'q=' + encodeURIComponent(item.value?.name || '')
  uni.navigateTo({ url: '/pkg-docs/pharmacopoeia/pharmacopoeia?' + query })
}
/** 耗材明细（规格、价格、版本沿革）另走一个分片；服务项目和药品这边一直是空的。 */
const hcDetail = ref<HcDetail | null>(null)
/** 耗材分片里那几个长列表的展开状态，键是区块名。 */
const hcOpen = ref<Record<string, boolean>>({})
/** 医保智能审核规则原文，只服务项目用。 */
const auditLinks = shallowRef<HcLink[]>([])
const auditOpen = ref(false)

/** 标题太长就降一档字号，和卡片同一个分档（见 lib/fit.ts），但缩得少一点。 */
const levels: HospitalLevel[] = ['L3', 'L2', 'L1']
function pickLevel(lv: HospitalLevel) {
  if (hospitalLevel.value === lv) return
  void setHospitalLevel(lv)
}
const payTagClass = computed(() => {
  const raw = drug.value ? item.value?.payClass : item.value?.payType || item.value?.payClass
  if (!raw) return ''
  return raw.includes('甲') ? 'is-a' : raw.includes('乙') ? 'is-b' : 'is-c'
})
const nameFit = computed(() => (item.value ? fitClass(ctSoft(item.value.name)) : ''))
const drug = computed(() => isDrug(item.value))
const consumable = computed(() => isConsumable(item.value))
const guide = computed(() => {
  if (!item.value) return null
  return resolveGuide(item.value, detail.value, parent.value, parentDetail.value)
})

const stopped = computed(() => (item.value ? isEffectivelyStopped(item.value) : false))
const upcoming = computed(() => (item.value ? isUpcoming(item.value) : false))
const pending = computed(() => (item.value ? isUpcomingExecute(item.value) : false))
const note = computed(() => detail.value?.priceNote || '')
/** 类别级「使用说明」。目录里是按大类给的（旧章有「本章说明」、整合类有「使用说明」），
 *  不是每条项目都有，所以有才显示、没有不占位。 */
const usageNote = computed(() => (item.value?.usageNote || '').trim())
/** 超过 5 行才折起：短说明（如眼科类那条）直接看全，不摆一个没必要的「展开」。 */
const usageLong = computed(() => usageNote.value.length > 180)
const usageOpen = ref(false)
const categoryPath = computed(() => {
  if (!item.value) return ''
  return [categoryLabel(item.value.cat1), ct(detail.value?.cat2), ct(detail.value?.cat3)].filter(Boolean).join(' / ')
})
const hasServiceNotes = computed(() => {
  if (!item.value || drug.value || consumable.value) return false
  return Boolean(
    note.value
    || detail.value?.composition
    || detail.value?.consumables
    || detail.value?.excluded
    || item.value.remark
    || usageNote.value
    || item.value.mergeFrom.length,
  )
})

/**
 * 挂网产品的价格口径。
 * priceNote 是「挂网价：企业申报…（共 N 个规格，其中 M 个填了这项）」，中文整句没法翻，
 * 所以这里从 variants 重算同样的两个数 —— 实测 143/143 个注册证的 (N, M) 都和原文一致。
 */
const hcPriceLabel = computed(() => item.value?.hcPriceLabel || '')
const hcFilled = computed(() => {
  const rows = hcDetail.value?.variants || []
  const label = hcPriceLabel.value
  return { total: rows.length, filled: rows.filter((row) => row.price && row.priceLabel === label).length }
})
/** 同一个注册证下各规格的价格口径不一样时，只在有出入时才提一句。 */
const hcMixedLabels = computed(() => {
  const labels = new Set<string>()
  ;(hcDetail.value?.variants || []).forEach((row) => {
    if (row.price) labels.add(row.priceLabel)
  })
  return labels.size > 1
})
/** 企业：挂网产品的分片里是列表，带量采购只有条目上那一个，取到哪个用哪个。 */
const hcMakers = computed(() => {
  const rows = hcDetail.value?.makers || []
  if (rows.length) return rows
  return item.value?.hcMaker ? [item.value.hcMaker] : []
})
const hcSellers = computed(() => {
  const rows = hcDetail.value?.sellers || []
  if (rows.length) return rows
  return item.value?.hcSeller ? [item.value.hcSeller] : []
})
/** 分片还没到时上面几个都是空的，模板里一律走这几个常量视图，省去满页的 ?. 和 || []。 */
const hcVersionRows = computed(() => hcDetail.value?.history || [])
const hcSpecRows = computed(() => hcDetail.value?.specs || [])
const hcVariantRows = computed(() => hcDetail.value?.variants || [])
const hcCodeRows = computed(() => hcDetail.value?.codes || [])
const hcLotSpecRows = computed(() => hcDetail.value?.lotSpecs || [])
const hcAreas = computed(() => hcDetail.value?.area || [])
/** 挂网产品一行规格下面的小字：单位、批次、公布日期、耗材编码，有哪个写哪个。 */
function hcVariantMeta(row: HcVariant): string {
  const bits = [row.unit]
  if (row.batch) bits.push(t('hc.detail.batchNo', { batch: row.batch }))
  if (row.noticedAt) bits.push(t('hc.detail.noticedAt', { date: row.noticedAt }))
  if (row.code) bits.push(row.code)
  return bits.filter(Boolean).join(' · ')
}

/** 医保智能审核规则：只有收费项目会被命中，一个项目最多 210 条（腹腔镜辅助操作）。 */
const auditGroups = computed<AuditGroup[]>(() => {
  if (!item.value || drug.value || consumable.value) return []
  return auditGroupsOf(item.value.id, auditLinks.value)
})
const auditCount = computed(() => {
  let n = 0
  auditGroups.value.forEach((group) => {
    n += group.rows.length
  })
  return n
})
/** 单边记录的条数：这些涉及的项目在现行目录里查不到编码，只能列出来、点不进去。 */
const auditOneSided = computed(() => {
  let n = 0
  auditGroups.value.forEach((group) => {
    group.rows.forEach((row) => {
      if (!auditName(row.otherId)) n += 1
    })
  })
  return n
})
const AUDIT_GROUPS = 3
const AUDIT_ROWS = 5
const auditShownGroups = computed(() => (auditOpen.value ? auditGroups.value : auditGroups.value.slice(0, AUDIT_GROUPS)))
const auditRestGroups = computed(() => (auditOpen.value ? 0 : Math.max(0, auditGroups.value.length - AUDIT_GROUPS)))

/** 长列表按区块名折叠：耗材的规格、编码动辄几十上百条，一次全铺会把页面撑得很长。 */
function hcShown<T>(rows: T[], key: string, limit: number): T[] {
  return hcOpen.value[key] || rows.length <= limit ? rows : rows.slice(0, limit)
}
/** 折叠按钮上的字：没超出一屏就是空串，按钮不画；展开了就写「收起」。 */
function hcMore(rows: unknown[], key: string, limit: number): string {
  if (rows.length <= limit) return ''
  return hcOpen.value[key] ? t('hc.detail.less') : t('hc.detail.more', { count: rows.length - limit })
}
function hcToggle(key: string) {
  const next: Record<string, boolean> = {}
  Object.keys(hcOpen.value).forEach((k) => { next[k] = hcOpen.value[k] })
  next[key] = !next[key]
  hcOpen.value = next
}
function auditRows(group: AuditGroup) {
  return auditOpen.value ? group.rows : group.rows.slice(0, AUDIT_ROWS)
}
function auditRowRest(group: AuditGroup) {
  return auditOpen.value ? 0 : Math.max(0, group.rows.length - AUDIT_ROWS)
}

const livePrice = computed(() => {
  if (!item.value) return ''
  return pending.value ? nextPriceOf(item.value, hospitalLevel.value) : currentPriceOf(item.value, hospitalLevel.value)
})

const nowUse = computed(() => (item.value && pending.value ? currentUseHint(item.value) : []))

const mergeNames = computed(() => {
  const names = item.value?.mergeFrom || []
  if (mergeOpen.value || names.length <= 8) return names
  return names.slice(0, 6)
})

const historyRows = computed(() => {
  if (!item.value) return { shown: [], extra: 0 }
  const raw = detail.value?.history || []
  const decorated = decorateHistory(raw, item.value, (name) => byNameMap.value.get(name), (id) => byIdMap.value.get(id))
  const originals = decorated.filter((row) => row.event.startsWith('原'))
  const mains = decorated.filter((row) => !row.event.startsWith('原'))
  const shownOriginals = histOpen.value || originals.length <= 4 ? originals : originals.slice(0, 3)
  return {
    shown: sortHistory([...mains, ...shownOriginals]),
    extra: originals.length > 4 && !histOpen.value ? originals.length - 3 : 0,
  }
})

/** 本条目全部政策文件来源（统一格式 XXXX年XX号文件，可点击查看详情）。 */
const itemPolicies = computed<PolicyDoc[]>(() => {
  if (!item.value) return []
  return resolveItemPolicies(item.value, detail.value?.history || [])
})
const policySheetOpen = ref(false)
const activePolicyDoc = ref<PolicyDoc | null>(null)
function openPolicyDoc(doc: PolicyDoc | null) {
  if (!doc) return
  activePolicyDoc.value = doc
  policySheetOpen.value = true
}
function closePolicySheet() {
  policySheetOpen.value = false
  activePolicyDoc.value = null
}
function eventPolicy(at: string): PolicyDoc | null {
  return primaryPolicyForEvent(at, item.value)
}

function findByName(name: string) {
  return byNameMap.value.get(name)
}

function findById(id: string) {
  return byIdMap.value.get(id)
}

/** 审核规则里对面那一条的名称。单边记录（b 为空）和查不到编码的都返回空串。 */
function auditName(id: string): string {
  const hit = findById(id)
  return hit ? hit.name : ''
}

function successorNote(id: string, stopAt: string) {
  const hit = findById(id)
  if (!hit) return ''
  return ` · ${t('result.fromDate', { date: laterDateText(stopAt) })} ${priceText(priceByLevel(hit, hospitalLevel.value))}`
}

function nowUseNote(name: string) {
  const hit = findByName(name)
  if (!hit) return ''
  return `（${hit.code} · ${t('detail.currentUse')} ${priceText(currentPriceOf(hit, hospitalLevel.value))}）`
}

function detailUrl(target: SearchItem) {
  const key = isDrug(target) ? 'drug' : 'id'
  return `/pages/detail/detail?${key}=${encodeURIComponent(target.id)}`
}

function openByName(name: string) {
  const hit = findByName(name)
  if (hit) uni.redirectTo({ url: detailUrl(hit) })
}

function openItem(id: string) {
  const hit = findById(id)
  if (hit) uni.redirectTo({ url: detailUrl(hit) })
  else uni.redirectTo({ url: `/pages/detail/detail?id=${encodeURIComponent(id)}` })
}

function copyCode() {
  if (!item.value) return
  uni.setClipboardData({
    data: drug.value ? item.value.name : item.value.code || item.value.name,
    success: () => uni.showToast({ title: drug.value ? t('detail.copiedName') : t('detail.copiedCode'), icon: 'success' }),
  })
}

function copyText(text: string) {
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: t('detail.copiedCode'), icon: 'success' }),
  })
}

function openGraph() {
  const cur = item.value
  if (!cur) return
  uni.navigateTo({ url: `/pkg-explore/graph/graph?id=${encodeURIComponent(cur.id)}` })
}

function openGuide() {
  const cur = item.value
  if (!cur) return
  uni.navigateTo({ url: `/pkg-docs/guide/guide?id=${encodeURIComponent(cur.id)}` })
}

/** 规范页一次只讲一条，所以多条时也直接进规范页，不绕道关联网络。 */
function openSpec(code: string) {
  uni.navigateTo({ url: `/pkg-docs/spec/spec?code=${encodeURIComponent(code)}` })
}

/** 组成项目这一行的第二行字：规范名和版本，或「暂无技术规范」。 */
function specRowMeta(part: SpecConstituent, code: string) {
  if (!code) return t('spec.none')
  const row = specRows.value.find((item) => item.code === code)
  const head = `${part.code} · ${row ? row.name : code}`
  return part.specVersion ? `${head} · ${part.specVersion}` : head
}

/** 规范这一块单独重问一遍：只动规范，不让整页详情重新加载。版本对不上也照样把规范画出来。 */
async function retrySpecs() {
  const cur = item.value
  let again: Awaited<ReturnType<typeof loadItemSpecs>> | null = null
  if (!cur) return
  specError.value = false
  specMismatch.value = false
  try {
    again = await loadItemSpecs(cur.id)
  } catch (err) {
    specError.value = true
    return err
  }
  if (again.failed) {
    specError.value = true
    return
  }
  specCodes.value = again.codes
  specRows.value = again.specs
  specConstituents.value = again.constituents
  specMerged.value = again.merged
  specMismatch.value = again.mismatch
  specOlder.value = again.constituents.some((row) => row.olderThanItem)
  specVersionText.value = (again.constituents.find((row) => row.specVersion) || { specVersion: '' }).specVersion
}

function openLabel() {
  const cur = item.value
  if (!cur) return
  uni.navigateTo({ url: `/pkg-docs/label/label?drug=${encodeURIComponent(cur.id)}&name=${encodeURIComponent(cur.name)}` })
}

onShow(() => {
  applyChrome()
})

async function loadDetail() {
  loading.value = true
  error.value = ''
  detailError.value = ''
  const drugId = requestedDrug.value
  const id = requestedId.value
  // 结果变量声明在 try 外面：留在块里的话，压缩后可能和模块级引用（applyChrome 等）
  // 撞名，微信开发者工具降级 ES5 时提升成 var 会把上面的引用顶成 undefined。
  let found: SearchItem | undefined
  let detailTasks: Array<Promise<ItemDetail>> = []
  let details: ItemDetail[] = []
  let data: Awaited<ReturnType<typeof catalogReady>> | null = null
  let itemSpecs: Awaited<ReturnType<typeof loadItemSpecs>> | null = null
  let pharma: Awaited<ReturnType<typeof mpPharmacopoeia>> | null = null
  let preview: Awaited<ReturnType<typeof mpCatalogItem>> | null = null
  // 内涵分片、技术规范、药典出处这三件事只认「是哪一条」，不认整份目录。
  // 目录是好几兆，它们各自几十 KB，所以一知道条目就发出去、和目录同时在路上，
  // 不再排在 await catalogPromise 后面白等。声明同样留在 try 外面（见上一条）。
  let previewHit: SearchItem | undefined
  let pharmaName = ''
  let specsPromise: Promise<Awaited<ReturnType<typeof loadItemSpecs>>> | null = null
  let pharmaPromise: Promise<Awaited<ReturnType<typeof mpPharmacopoeia>> | null> | null = null
  let hcPromise: Promise<HcDetail> | null = null
  let firstDetail: Promise<ItemDetail> | null = null
  let parentItem: SearchItem | null = null
  // 钉住的版本号同样声明在 try 外面：留在里面会被压成和参数撞名的 const/let，
  // 降级 ES5 时提升成 var 会把上面的引用顶掉。取值逻辑没变。
  let pinnedVersion = ''
  // 目录请求和已知编号也留在 try 外面，理由同上（见 321 行）。
  let catalogPromise: ReturnType<typeof catalogReady> | null = null
  let knownId = ''
  try {
    // 目录还没下完时，先按 id 问服务端要这一条，把名称和价格画出来。
    // 整份目录是好几兆的包，点一条详情不该白等它全部到齐。
    // 关联、父项和审核规则仍要等目录，它们依赖整本关系表，不是这一条能给的。
    // 先把目录下载发起去，再决定要不要问这一条：目录已在内存里时不再多走一趟；
    // 没缓存时，这一条和整包同时在路上，哪条先到就先画哪条。
    catalogPromise = catalogReady()
    knownId = drugId || id
    // 版本号只是 release.json 里的几十个字节，和整份目录无关。解读块按它渲染，
    // 所以一拿到就赋值，不等目录下完：目录是好几兆，等它的话详情页会空着这一块。
    pinnedVersion = ''
    try {
      pinnedVersion = await pinnedCatalogVersion()
    } catch {
      pinnedVersion = ''
    }
    pinned.value = pinnedVersion
    // 目录已经在内存里（先在首页搜过）时不必多走这一趟；重试时条目已经在手上，同理。
    previewHit = item.value || undefined
    // knownId 为空说明路由上既没带 id 也没带 drug（分享链接被截断、或从历史里点了
    // 一条已经没了的记录）。以前这里照样发一趟 ?id=，服务端只能回 200 + 空，
    // 白等一个来回；线上日志里那两条 `GET /api/catalog-search?id= HTTP/1.1` 就是它。
    if (!previewHit && knownId && !catalogCached()) {
      // 预览的名称和价格必须来自钉住的那一版。版本号上面已经取过了，这里只判断
      // 取没取到：取不到就停在这里，不带空版本去问现行目录，也不把现行目录的
      // 名称和价格画出来。下面的重试按钮会再走一遍 loadDetail。
      if (!pinnedVersion) {
        error.value = t('detail.versionUnknown')
        return
      }
      try {
        preview = await mpCatalogItem(knownId, pinnedVersion)
      } catch {
        preview = null
      }
      if (!preview || preview.catalogVersion !== pinnedVersion) {
        preview = null
        error.value = t('detail.previewMismatch')
        return
      }
      previewHit = preview.item || undefined
    }
    found = previewHit
    if (found && !(drugId && !isDrug(found))) {
      item.value = found
      // 条目一确定就把不依赖目录的几件事发出去，和整包下载并行。
      // 药品只有药典出处（说明书在 pages/label，没有分片、也没有技术规范链）；
      // 耗材有自己的一份分片；收费项目有内涵分片加技术规范链。
      if (isDrug(found)) {
        pharmaName = found.name
        pharmaPromise = mpPharmacopoeia([pharmaName]).catch(() => null)
      } else if (isConsumable(found)) {
        hcPromise = fetchHcDetail(found.id, found.hcKind || 'catalog')
      } else {
        firstDetail = fetchItemDetail(found.id)
        specsPromise = loadItemSpecs(found.id)
      }
    }
    data = await catalogPromise
    catalogWarnings.value = Boolean(data.warnings.length)
    byNameMap.value = data.byName
    byIdMap.value = data.byId
    found = drugId ? data.byId.get(drugId) : data.byId.get(id)
    if (!found || (drugId && !isDrug(found))) {
      error.value = t('detail.notFound')
      return
    }
    // 预览那一条和目录里的不是同一个对象（一条来自服务端单条，一条来自整包解出来），
    // 所以要换成目录里那条。名称要是跟着变了，按名字问的药典那一趟就白问了，重发一次。
    if (item.value !== found) item.value = found
    if (isDrug(found)) {
      if (!pharmaPromise || pharmaName !== found.name) {
        pharmaName = found.name
        pharmaPromise = mpPharmacopoeia([pharmaName]).catch(() => null)
      }
    } else {
      if (isConsumable(found)) {
        if (!hcPromise) hcPromise = fetchHcDetail(found.id, found.hcKind || 'catalog')
      } else {
        if (!firstDetail) firstDetail = fetchItemDetail(found.id)
        // 技术规范只挂在服务项目上，耗材那套分片里没有规范链，
        // 在这里发出去没人 await，纯属白发一趟。
        if (!specsPromise) specsPromise = loadItemSpecs(found.id)
      }
    }
    // 耗材的「分类相近」只连耗材，服务项目那条链上不会多出东西，所以三种条目
    // 都走这一份（目录关系 + 耗材分类），审核规则不进这里，它有自己的一块。
    hops.value = relatedOf(found, data.hopEdges, data.byId)
    // 药品只看名称、价格、限定支付范围和关联关系，这些目录里都是现成的。
    // 说明书改成点进去再看（pages/label），所以这里直接收工：
    // 不拉分片、也不去找「项目内涵」那一套（那是诊疗项目才有的）。
    // 药典出处是唯一多要的一块，问不到就空着，不挡页面。
    if (isDrug(found)) {
      try {
        pharma = await pharmaPromise
        pharmaHits.value = (pharma?.ok && pharma.byName[pharmaName]) || []
      } catch {
        pharmaHits.value = []
      }
      return
    }
    // 耗材走自己那套分片：规格、单价、版本沿革都在里面，没有「项目内涵」。
    if (isConsumable(found)) {
      hcDetail.value = await (hcPromise || fetchHcDetail(found.id, found.hcKind || 'catalog'))
      return
    }
    auditLinks.value = data.auditLinks
    parentItem = findParentItem(found, (code) => data.byCode.get(code), (name) => data.byName.get(name)) || null
    parent.value = parentItem
    detailTasks = []
    if (firstDetail) detailTasks.push(firstDetail)
    // 父项只有目录里才知道是谁，它那一份分片只能等这一步。
    if (parentItem) detailTasks.push(fetchItemDetail(parentItem.id))
    try {
      details = await Promise.all(detailTasks)
      detail.value = details[0]
      parentDetail.value = parentItem ? details[1] : null
    } catch (err) {
      // 只有内涵/调价历史这一块没拿到，上面的条目信息照常显示
      detailError.value = err instanceof Error ? err.message : t('detail.loadFail')
    }
    // 规范这一块自己算成败：没问到只在这里记一笔，不让整页详情变成加载失败。
    // 失败结果不带 failed 之外的内容，也不能当成「这个项目没有规范」显示。
    // 版本对不上不再把规范整块换成一句话：正文照常显示，只加一句说明，并留着重试。
    try {
      itemSpecs = await specsPromise
    } catch (err) {
      if (!(err instanceof CatalogVersionMismatch)) throw err
      specMismatch.value = true
      itemSpecs = null
    }
    if (itemSpecs && !itemSpecs.failed) {
      specError.value = false
      specCodes.value = itemSpecs.codes
      specRows.value = itemSpecs.specs
      specConstituents.value = itemSpecs.constituents
      specMerged.value = itemSpecs.merged
      specMismatch.value = itemSpecs.mismatch
      specOlder.value = itemSpecs.constituents.some((row) => row.olderThanItem)
      specVersionText.value = (itemSpecs.constituents.find((row) => row.specVersion) || { specVersion: '' }).specVersion
    } else if (itemSpecs) {
      specError.value = true
      specCodes.value = []
      specRows.value = []
      specConstituents.value = []
      specMerged.value = false
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : t('detail.loadFail')
  } finally {
    loading.value = false
  }
}

onLoad((query) => {
  applyChrome()
  enableShare()
  requestedDrug.value = routeValue(query?.drug)
  requestedId.value = routeValue(query?.id)
  void loadDetail()
})

/**
 * 分享标题带上现行价格：光一个项目名，对面不知道值不值得点开。
 * 药品不印价格（同一通用名下不同厂牌价差大，目录价是支付标准不是零售价），
 * 尚未执行的条目现在也没有可报的价，这两种都退回纯名字。
 */
const shareTitle = computed(() => {
  const cur = item.value
  if (!cur) return t('home.share')
  if (drug.value) return `${cur.name} · ${t('app.catalog')}`
  // 耗材的价是采购价（挂网价/企业报价/参考价），带上口径别让人当成医保支付标准。
  if (consumable.value) {
    if (!cur.hcPrice || !cur.hcPriceLabel) return `${cur.name} · ${t('app.catalog')}`
    return `${cur.name} ${cur.hcPrice}（${t(`hc.price.${cur.hcPriceLabel}`)}） · ${t('app.catalog')}`
  }
  const now = currentPriceOf(cur, hospitalLevel.value)
  const price = drawerPrice(now)
  if (!now || price === t('price.none')) return `${cur.name} · ${t('app.catalog')}`
  return `${cur.name} ${price}${cur.unit ? `/${cur.unit}` : ''} · ${t('app.catalog')}`
})

onShareAppMessage(() => ({
  title: shareTitle.value,
  path: item.value ? detailUrl(item.value) : '/pages/index/index',
}))

onShareTimeline(() => {
  const cur = item.value
  // id 和 drug 不能混：药品的 id 塞进 id= 会当成诊疗项目去找，落空成「未找到该项目」。
  const key = cur && isDrug(cur) ? 'drug' : 'id'
  return {
    title: shareTitle.value,
    query: cur ? shareQuery({ [key]: cur.id }) : '',
  }
})
</script>

<template>
  <view class="yb-page detail-page wide-data-page" :class="[{ 'theme-dark': themeMode === 'dark' }, localeClass]">
    <HomePill />
    <LocalApiBadge />
    <ContentNotice />

    <!-- 首屏加载 / 报错态 -->
    <view v-if="!item && loading" class="detail-card state-card">
      <text class="state-text">{{ t('detail.loading') }}</text>
      <LoadingBar :percent="catalogBar" />
    </view>
    <view v-else-if="!item && error" class="detail-card state-card">
      <text class="state-text">{{ error }}</text>
      <view class="yb-btn is-ghost state-retry" hover-class="is-press" :hover-stay-time="70" @click="loadDetail">{{ t('audit.retry') }}</view>
    </view>

    <!-- 主内容 -->
    <view v-else-if="item && (drug || guide || consumable)" class="drawer-block yb-in">
      <view v-if="error || detailError || catalogWarnings" class="home-notice detail-notice">
        <text class="detail-notice-text">{{ error || (detailError ? t('detail.loadFail') : t('audit.partialCatalog')) }}</text>
        <view class="detail-notice-btn" hover-class="is-press" :hover-stay-time="70" @click="loadDetail">{{ t('audit.retry') }}</view>
      </view>

      <!-- 1. Hero 磨砂主卡 -->
      <view class="drawer-head detail-hero-card">
        <view class="detail-head-badges">
          <text v-if="!drug && !consumable && item.cat1" class="detail-cat-pill">{{ categoryLabel(item.cat1) }}</text>
          <text v-else-if="drug && item.kind" class="detail-cat-pill">{{ drugKindText(item.kind) }}</text>
          <text v-else-if="consumable && item.hcKind" class="detail-cat-pill">{{ hcKindText(item.hcKind) }}</text>
          <text v-if="payTagClass" class="pay-pill" :class="payTagClass">{{ payLabel(drug ? item.payClass : (item.payType || item.payClass)) }}</text>
          <view v-if="item.code" class="detail-code-pill" hover-class="is-press" :hover-stay-time="70" @click="copyCode">
            <text>{{ item.code }}</text>
            <YbIcon name="copy" :size="20" />
          </view>
        </view>

        <view class="name detail-title" :class="[nameFit, { 'is-stopped': !drug && stopped }]">
          <text>{{ ctSoft(item.name) }}</text>
          <text v-if="isLimitedDrug(item)" class="limit-badge">{{ t('common.limitedShort') }}</text>
        </view>

        <!-- 药品状态横幅 -->
        <template v-if="drug">
          <view v-if="item.paid === false" class="banner banner-stop">
            <text class="t">{{ item.kind === 'excluded' ? t('result.fundExcluded') : item.kind === 'selfpay' ? t('result.selfpay') : t('result.commercial') }}</text>
            <text class="s">{{ item.kind === 'selfpay' ? t('detail.selfpayNoPay') : t('detail.fundNoPay') }}</text>
          </view>
          <view v-if="item.special" class="banner banner-pending">
            <text class="t">{{ t('result.special') }}</text>
            <text class="s">{{ t('detail.specialManaged') }}</text>
          </view>
        </template>

        <!-- 耗材状态与价格块 -->
        <template v-else-if="consumable">
          <view v-if="stopped" class="banner banner-stop">
            <text class="t">{{ t('hc.status.stopped') }}</text>
            <text class="s">{{ ct(item.remark) || t('detail.stoppedFallback') }}</text>
          </view>
          <view v-if="pending" class="banner banner-pending">
            <text class="t">{{ t('hc.status.pending') }}</text>
            <text class="s">{{ ct(item.remark) }}</text>
          </view>
          <view v-if="item.hcPrice" class="hc-price-box">
            <text class="hc-price-label">{{ hcPriceLabel ? t(`hc.price.${hcPriceLabel}`) : '' }}</text>
            <text class="hc-price-value">{{ item.hcPrice }}</text>
            <text v-if="item.hcPrice.indexOf('~') >= 0" class="hc-price-sub">{{ t('hc.price.range') }}</text>
          </view>
          <view v-else-if="item.hcKind === 'product'" class="hc-price-empty">{{ t('hc.card.noPrice') }}</view>
          <view v-else-if="item.hcKind === 'lot'" class="hc-price-empty">{{ t('hc.card.noLotPrice') }}</view>
          <view v-if="item.hcPrice && hcPriceLabel" class="hero-footnote">{{ t(`hc.price.warn.${hcPriceLabel}`) }}</view>
          <view v-if="hcPriceLabel && hcDetail" class="hero-footnote">{{ t('hc.price.filled', { total: hcFilled.total, filled: hcFilled.filled, label: t(`hc.price.${hcPriceLabel}`) }) }}</view>
          <view v-if="hcMixedLabels" class="hero-footnote">{{ t('hc.price.mixed') }}</view>
        </template>

        <!-- 诊疗项目：状态 + 三级价格矩阵 + 紧凑核心元数据 -->
        <template v-else>
          <view v-if="stopped" class="banner banner-stop">
            <text class="t">{{ t('detail.stoppedTitle') }}</text>
            <text class="s">{{ ct(item.stopAt) || t('detail.stoppedFallback') }}</text>
          </view>
          <view v-if="pending" class="banner banner-pending">
            <text class="t">{{ t('detail.pendingTitle') }}</text>
            <text class="s">{{ t('detail.pendingBody', { date: ct(item.executeAt) }) }}</text>
          </view>
          <view v-if="upcoming" class="banner banner-now">
            <text class="t">{{ t('detail.chargeNow') }}</text>
            <text class="s">{{ t('detail.upcomingBody', { merge: mergeAtNote(item, ct) }) }}</text>
          </view>
          <view v-if="item.merged && !pending" class="banner banner-merge">
            <text class="t">{{ t('detail.mergedTitle') }}</text>
            <text class="s">{{ t('detail.mergedBody') }}</text>
          </view>

          <view v-if="pending" class="pending-price-box">
            <view class="price-blocked">{{ t('detail.nowBlocked') }}</view>
            <view class="current-price is-next">{{ t('detail.futurePrice', { date: ct(item.executeAt), price: drawerPrice(livePrice, note), level: levelLabel(hospitalLevel) }) }}</view>
          </view>
          <view v-else class="price-matrix">
            <view
              v-for="lv in levels"
              :key="lv"
              class="price-cell"
              :class="{ 'is-on': hospitalLevel === lv, 'is-dead': stopped }"
              hover-class="is-press"
              :hover-stay-time="70"
              @click="pickLevel(lv)"
            >
              <text class="price-cell-lv">{{ levelLabel(lv) }}</text>
              <text class="price-cell-val">{{ drawerPrice(priceByLevel(item, lv), note) }}</text>
              <text v-if="item.unit" class="price-cell-unit">/{{ ct(item.unit) }}</text>
            </view>
          </view>

          <view v-if="categoryPath || item.unit || item.executeAt || item.stopAt" class="hero-meta-strip">
            <view v-if="categoryPath" class="hero-meta-item is-wide">
              <text class="hero-meta-k">{{ t('detail.category') }}</text>
              <text class="hero-meta-v">{{ categoryPath }}</text>
            </view>
            <view v-if="item.unit" class="hero-meta-item">
              <text class="hero-meta-k">{{ t('detail.unit') }}</text>
              <text class="hero-meta-v">{{ ct(item.unit) }}</text>
            </view>
            <view v-if="item.executeAt" class="hero-meta-item">
              <text class="hero-meta-k">{{ t('detail.executeAt') }}</text>
              <text class="hero-meta-v">{{ ct(item.executeAt) }}</text>
            </view>
            <view v-if="item.stopAt" class="hero-meta-item">
              <text class="hero-meta-k">{{ t('detail.stopAt') }}</text>
              <text class="hero-meta-v is-danger">{{ ct(item.stopAt) }}</text>
            </view>
          </view>
        </template>

        <!-- 数据来源（统一格式 XXXX年XX号文件，点击可查看文件详情与文号） -->
        <view v-if="itemPolicies.length" class="hero-policy-bar">
          <view class="hero-policy-label">
            <YbIcon name="file-text" :size="22" />
            <text>文件依据</text>
          </view>
          <view class="hero-policy-pills">
            <view
              v-for="doc in itemPolicies"
              :key="doc.id"
              class="policy-pill"
              role="button"
              hover-class="is-press"
              :hover-stay-time="70"
              @click="openPolicyDoc(doc)"
            >
              <text>{{ doc.label }}</text>
              <YbIcon name="chevron-right" :size="18" />
            </view>
          </view>
        </view>
      </view>

      <!-- 宽屏右侧悬浮栏 -->
      <view class="detail-side-rail">
        <view class="detail-side-top">
          <text class="detail-side-kicker">{{ drug ? drugKindText(item.kind) : consumable ? hcKindText(item.hcKind) : categoryLabel(item.cat1) }}</text>
          <text v-if="payTagClass" class="pay-pill" :class="payTagClass">{{ payLabel(drug ? item.payClass : (item.payType || item.payClass)) }}</text>
        </view>
        <view class="detail-side-title">{{ ctSoft(item.name) }}</view>
        <view class="detail-side-price" :class="{ 'is-dead': stopped }">
          {{ consumable ? (item.hcPrice || t('hc.card.noPrice')) : pending ? t('detail.notExecuted') : drawerPrice(stopped ? priceByLevel(item, hospitalLevel) : livePrice, note) }}
          <text v-if="!drug && !consumable && !pending && item.unit" class="detail-side-unit">/{{ ct(item.unit) }}</text>
        </view>
        <view v-if="!drug && !consumable && !pending" class="detail-side-levels">
          <view
            v-for="lv in levels"
            :key="lv"
            class="detail-side-lv"
            :class="{ 'is-on': hospitalLevel === lv }"
            @click="pickLevel(lv)"
          >{{ levelLabel(lv) }}</view>
        </view>
        <view v-if="item.code" class="detail-side-row"><text>{{ t('detail.itemCode') }}</text><text class="is-mono">{{ item.code }}</text></view>
        <view v-if="item.unit" class="detail-side-row"><text>{{ t('detail.unit') }}</text><text>{{ ct(item.unit) }}</text></view>
        <view v-if="item.executeAt" class="detail-side-row"><text>{{ t('detail.executeAt') }}</text><text>{{ ct(item.executeAt) }}</text></view>
        <view v-if="item.stopAt" class="detail-side-row"><text>{{ t('detail.stopAt') }}</text><text class="is-danger">{{ ct(item.stopAt) }}</text></view>
        <view v-if="itemPolicies.length" class="detail-side-row is-col">
          <text>文件依据</text>
          <view class="side-policy-list">
            <view v-for="doc in itemPolicies" :key="doc.id" class="policy-pill is-sm" @click="openPolicyDoc(doc)">
              <text>{{ doc.label }}</text>
              <YbIcon name="chevron-right" :size="16" />
            </view>
          </view>
        </view>
        <view class="detail-side-actions">
          <view v-if="!drug && !consumable" class="yb-btn detail-side-btn" hover-class="is-press" :hover-stay-time="70" @click="openGuide">
            <YbIcon name="layers" :size="20" />
            <text>{{ t('guide.source') }}</text>
          </view>
          <view v-else-if="drug" class="yb-btn detail-side-btn" hover-class="is-press" :hover-stay-time="70" @click="openLabel">
            <YbIcon name="file-text" :size="20" />
            <text>{{ t('label.title') }}</text>
          </view>
          <view class="yb-btn is-ghost detail-side-btn" hover-class="is-press" :hover-stay-time="70" @click="openGraph">
            <YbIcon name="network" :size="20" />
            <text>{{ t('detail.graph') }}</text>
          </view>
          <view class="yb-btn is-ghost detail-side-btn" hover-class="is-press" :hover-stay-time="70" @click="copyCode">
            <YbIcon name="copy" :size="20" />
            <text>{{ drug ? t('detail.copyName') : t('detail.copyCode') }}</text>
          </view>
        </view>
      </view>

      <!-- 2. 顶部快捷工具栏（无需滚到底部即可直达原文/说明书/图谱/复制） -->
      <view class="detail-quick-dock" :class="{ 'is-two': consumable }">
        <view v-if="!drug && !consumable" class="quick-btn" hover-class="is-press" :hover-stay-time="70" @click="openGuide">
          <view class="quick-ico is-indigo"><YbIcon name="layers" :size="28" /></view>
          <text class="quick-label">{{ t('guide.source') }}</text>
        </view>
        <view v-else-if="drug" class="quick-btn" hover-class="is-press" :hover-stay-time="70" @click="openLabel">
          <view class="quick-ico is-blue"><YbIcon name="file-text" :size="28" /></view>
          <text class="quick-label">{{ t('label.title') }}</text>
        </view>
        <view class="quick-btn" hover-class="is-press" :hover-stay-time="70" @click="openGraph">
          <view class="quick-ico is-teal"><YbIcon name="network" :size="28" /></view>
          <text class="quick-label">{{ t('detail.graph') }}</text>
        </view>
        <view class="quick-btn" hover-class="is-press" :hover-stay-time="70" @click="copyCode">
          <view class="quick-ico is-slate"><YbIcon name="copy" :size="28" /></view>
          <text class="quick-label">{{ drug ? t('detail.copyName') : t('detail.copyCode') }}</text>
        </view>
      </view>

      <!-- 3. 重要替代/执行提醒（始终置顶不埋没） -->
      <view v-if="!drug && !consumable && stopped && item.successors.length" class="alert alert-danger detail-alert">
        <view class="t">{{ t('detail.useMerged') }}</view>
        <view v-for="s in item.successors" :key="s.id" class="merge-row">
          <text class="jump" role="button" hover-class="is-press" :hover-stay-time="70" @click="openItem(s.id)">{{ ct(s.name) }}</text>
          <text class="alert-code">（{{ s.code }}）</text>
        </view>
      </view>

      <view v-if="!drug && !consumable && upcoming && item.successors.length" class="alert alert-info detail-alert">
        <view class="t">{{ t('detail.mergeFromDate', { date: laterDateText(item.stopAt) }) }}</view>
        <view v-for="s in item.successors" :key="s.id" class="merge-row">
          <text class="jump" role="button" hover-class="is-press" :hover-stay-time="70" @click="openItem(s.id)">{{ ct(s.name) }}</text>
          <text class="alert-code">（{{ s.code }}{{ successorNote(s.id, item.stopAt) }}）</text>
        </view>
      </view>

      <view v-if="!drug && !consumable && pending && nowUse.length" class="alert alert-ok detail-alert">
        <view class="t">{{ t('detail.useOriginalNow') }}</view>
        <view v-for="name in nowUse" :key="name" class="merge-row">
          <text v-if="findByName(name)" class="jump" role="button" hover-class="is-press" :hover-stay-time="70" @click="openByName(name)">{{ ct(name) }}</text>
          <text v-else>{{ ct(name) }}</text>
          <text v-if="findByName(name)" class="alert-code">{{ nowUseNote(name) }}</text>
        </view>
      </view>

      <!-- 4. 诊疗项目：合并后的「说明与构成」单卡（消灭旧版 6~7 个碎卡片堆叠） -->
      <view v-if="hasServiceNotes" class="detail-card notes-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="info" :size="26" />
            <text class="card-title">{{ lang === 'zh' ? '项目说明' : t('guide.priceNote') }}</text>
          </view>
          <text v-if="!drug && !consumable" class="card-head-link" hover-class="is-press" :hover-stay-time="70" @click="openGuide">{{ t('guide.source') }} ›</text>
        </view>

        <view v-if="note" class="note-section">
          <text class="note-k">{{ t('guide.priceNote') }}</text>
          <text class="note-v">{{ ct(note) }}</text>
        </view>
        <view v-if="detail?.composition" class="note-section">
          <text class="note-k">{{ t('detail.priceComposition') }}</text>
          <text class="note-v">{{ ct(detail.composition) }}</text>
        </view>
        <view v-if="detail?.consumables" class="note-section">
          <text class="note-k">{{ t('detail.consumables') }}</text>
          <text class="note-v">{{ ct(detail.consumables) }}</text>
        </view>
        <view v-if="detail?.excluded" class="note-section">
          <text class="note-k">{{ t('detail.excluded') }}</text>
          <text class="note-v">{{ ct(detail.excluded) }}</text>
        </view>
        <view v-if="item.remark" class="note-section">
          <text class="note-k">{{ t('detail.remark') }}</text>
          <text class="note-v">{{ ct(item.remark) }}</text>
        </view>
        <view v-if="usageNote" class="note-section">
          <view class="note-k-row">
            <text class="note-k">{{ t('guide.usage') }}</text>
            <text v-if="usageLong" class="card-head-link" hover-class="is-press" :hover-stay-time="70" @click="usageOpen = !usageOpen">{{ usageOpen ? t('guide.collapse') : t('guide.expand') }}</text>
          </view>
          <view class="note-v" :class="{ 'is-clamp': usageLong && !usageOpen }">{{ ct(usageNote) }}</view>
        </view>
        <view v-if="item.mergeFrom.length" class="note-section">
          <text class="note-k">{{ pending ? t('detail.originalPending', { count: item.mergeFrom.length }) : t('detail.originalMerged', { count: item.mergeFrom.length }) }}</text>
          <view class="note-v">{{ mergeNames.map(ct).join(' / ') }}</view>
          <view v-if="item.mergeFrom.length > 8 && !mergeOpen" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="mergeOpen = true">
            {{ t('detail.expandAll', { count: item.mergeFrom.length }) }}
          </view>
        </view>
      </view>

      <!-- 药品基本信息卡 -->
      <view v-if="drug" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="pill" :size="26" />
            <text class="card-title">{{ t('detail.catalog') }}</text>
          </view>
        </view>
        <view class="kv-list">
          <view class="desc-row"><text class="k">{{ t('detail.catalog') }}</text><text class="v">{{ item.kind ? drugKindText(item.kind) : '/' }}</text></view>
          <view class="desc-row"><text class="k">{{ t('detail.payClass') }}</text><text class="v">{{ payLabel(item.payClass) || '/' }}</text></view>
          <view class="desc-row"><text class="k">{{ t('detail.category') }}</text><text class="v">{{ [item.classCode, ct(item.className)].filter(Boolean).join(' ') || '/' }}</text></view>
          <view v-if="item.forms && item.forms.length" class="desc-row"><text class="k">{{ t('detail.forms') }}</text><text class="v">{{ item.forms.map(ct).join(' / ') }}</text></view>
          <view v-if="item.brand" class="desc-row"><text class="k">{{ t('detail.brand') }}</text><text class="v">{{ ct(item.brand) }}</text></view>
          <view v-if="item.indication" class="desc-row"><text class="k">{{ t('detail.indication') }}</text><text class="v">{{ ct(item.indication) }}</text></view>
          <view v-if="item.protocol" class="desc-row"><text class="k">{{ t('detail.protocol') }}</text><text class="v">{{ ct(item.protocol) }}</text></view>
          <view v-if="item.executeAt" class="desc-row"><text class="k">{{ t('detail.executeAt') }}</text><text class="v">{{ ct(item.executeAt) }}</text></view>
          <view v-if="item.remark" class="desc-row"><text class="k">{{ t('detail.remark') }}</text><text class="v">{{ ct(item.remark) }}</text></view>
        </view>
      </view>

      <!-- 药品：中国药典 2025 -->
      <view v-if="drug" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="book" :size="26" />
            <text class="card-title">{{ t('drug.pharmacopoeia') }}</text>
          </view>
        </view>
        <view v-for="hit in pharmaHits" :key="hit.id" class="pharma-link-row" hover-class="is-press" @click="openPharmacopoeia(hit.id)">
          <text class="pharma-link-text">{{ hit.name }} · {{ pharmacopoeiaText(hit) }}</text>
          <YbIcon name="chevron-right" :size="24" />
        </view>
        <view class="pharma-link-row" hover-class="is-press" @click="openPharmacopoeia()">
          <text class="pharma-link-text">在四部药典中检索此药品</text>
          <YbIcon name="chevron-right" :size="24" />
        </view>
      </view>

      <!-- 耗材基本信息卡 -->
      <view v-if="consumable" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="bandage" :size="26" />
            <text class="card-title">{{ t('search.hcKind') }}</text>
          </view>
        </view>
        <view class="kv-list">
          <view v-if="item.source" class="desc-row"><text class="k">{{ t('hc.detail.source') }}</text><text class="v">{{ ct(item.source) }}</text></view>
          <view class="desc-row"><text class="k">{{ t('search.hcKind') }}</text><text class="v">{{ item.hcKind ? hcKindText(item.hcKind) : '' }}</text></view>
          <view v-if="item.hcPath" class="desc-row"><text class="k">{{ t('hc.detail.path') }}</text><text class="v">{{ ct(item.hcPath) }}</text></view>
          <view v-if="item.hcKind === 'catalog' && item.code" class="desc-row"><text class="k">{{ t('hc.detail.code') }}</text><text class="v">{{ item.code }}</text></view>
          <view v-if="item.hcCert" class="desc-row"><text class="k">{{ t('hc.detail.cert') }}</text><text class="v">{{ item.hcCert }}</text></view>
          <view v-if="item.payClass" class="desc-row"><text class="k">{{ t('detail.payClass') }}</text><text class="v">{{ payLabel(item.payClass) }}</text></view>
          <view v-if="hcDetail?.lotBatch" class="desc-row"><text class="k">{{ t('hc.detail.lotBatch') }}</text><text class="v">{{ ct(hcDetail.lotBatch) }}</text></view>
          <view v-if="hcAreas.length" class="desc-row"><text class="k">{{ t('hc.detail.area') }}</text><text class="v">{{ hcAreas.map(ct).join(' / ') }}</text></view>
          <view v-if="item.remark" class="desc-row"><text class="k">{{ t('detail.remark') }}</text><text class="v">{{ ct(item.remark) }}</text></view>
        </view>
        <view v-if="item.hcPublicOk" class="hc-ok">{{ t('hc.detail.publicOk') }}</view>
      </view>

      <!-- 5. 检验类相关症状（25号文） -->
      <view v-if="kgSymptoms" class="detail-card">
        <view class="card-head">
          <view class="card-head-left is-teal">
            <YbIcon name="stethoscope" :size="26" />
            <text class="card-title">{{ t('kg.related') }}</text>
          </view>
          <text v-if="kgTierTag" class="kg-tag">{{ kgTierTag }}</text>
        </view>
        <view class="kg-chips">
          <view v-for="word in kgSymptoms.symptoms" :key="word" class="kg-chip" role="button" hover-class="is-press" :hover-stay-time="70" @click="openSymptom(word)">{{ ct(word) }}</view>
        </view>
        <view class="muted kg-note">{{ t('kg.disclaimerShort') }}</view>
      </view>

      <!-- 6. AI 解读 -->
      <AiInterpretation v-if="pinned" :entity-id="item.id" :version="pinned" :lang="lang" />

      <!-- 7. 国家技术规范 -->
      <view v-if="specError" class="detail-card">
        <view class="card-head">
          <view class="card-head-left is-teal">
            <YbIcon name="file-text" :size="26" />
            <text class="card-title">{{ t('spec.head') }}</text>
          </view>
          <text class="card-head-link" hover-class="is-press" :hover-stay-time="70" @click="retrySpecs">{{ t('graph.specRetry') }}</text>
        </view>
        <view class="note-v spec-gap">{{ t('graph.specLoadFail') }}</view>
      </view>

      <view v-else-if="!specMerged && specCodes.length === 1" class="detail-card">
        <view class="spec-one-entry" hover-class="is-press" :hover-stay-time="70" @click="openSpec(specCodes[0])">
          <view class="entry-ico is-teal"><YbIcon name="file-text" :size="28" /></view>
          <view class="label-entry-main">
            <view class="label-entry-title">{{ t('spec.head') }}</view>
            <view class="label-entry-sub">{{ t('spec.openOne') }}</view>
          </view>
          <view class="label-entry-arrow"><YbIcon name="chevron-right" :size="26" /></view>
        </view>
        <view v-if="specOlder" class="note-v spec-gap">{{ t('spec.older', { version: specVersionText }) }}</view>
        <view v-if="specMismatch" class="note-v spec-gap">{{ t('spec.versionNote') }}</view>
      </view>

      <view v-else-if="specRows.length || specConstituents.length" class="detail-card">
        <view class="card-head">
          <view class="card-head-left is-teal">
            <YbIcon name="file-text" :size="26" />
            <text class="card-title">{{ t('spec.head') }}</text>
          </view>
          <text v-if="specMismatch" class="card-head-link" hover-class="is-press" :hover-stay-time="70" @click="retrySpecs">{{ t('graph.specRetry') }}</text>
        </view>
        <view v-if="specMerged" class="note-sub">{{ t('spec.constituents', { count: specConstituents.length }) }}</view>
        <view v-else-if="!specConstituents.length" class="note-sub">{{ t('spec.openMany', { count: specRows.length }) }}</view>
        <view v-if="specOlder" class="note-sub">{{ t('spec.older', { version: specVersionText }) }}</view>
        <view v-if="specMismatch" class="note-sub">{{ t('spec.versionNote') }}</view>
        <view class="spec-list">
          <template v-if="specConstituents.length">
            <template v-for="part in shownSpecConstituents" :key="part.id || part.name">
              <view v-for="code in (part.specCodes.length ? part.specCodes : [''])" :key="part.id + ':' + code" class="detail-spec" :hover-class="code ? 'is-press' : ''" :hover-stay-time="70" @click="code && openSpec(code)">
                <view class="detail-spec-main">
                  <text class="detail-spec-name">{{ ct(part.name) }}</text>
                  <text class="detail-spec-meta">{{ specRowMeta(part, code) }}</text>
                </view>
                <view v-if="code" class="detail-spec-arrow"><YbIcon name="chevron-right" :size="24" /></view>
              </view>
            </template>
            <view v-if="specConstituentRest" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="specOpen = true">{{ t('hc.detail.more', { count: specConstituentRest }) }}</view>
            <view v-else-if="specOpen && specConstituents.length > 5" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="specOpen = false">{{ t('hc.detail.less') }}</view>
          </template>
          <template v-else>
            <view v-for="row in specRows" :key="row.code" class="detail-spec" hover-class="is-press" :hover-stay-time="70" @click="openSpec(row.code)">
              <view class="detail-spec-main">
                <text class="detail-spec-name">{{ row.name }}</text>
                <text class="detail-spec-meta">{{ row.code }} · {{ t('spec.pageLabel', { page: row.page }) }}</text>
              </view>
              <view class="detail-spec-arrow"><YbIcon name="chevron-right" :size="24" /></view>
            </view>
          </template>
        </view>
      </view>

      <!-- 8. 关联项目 / 药品 / 耗材（仅在有数据时外包磨砂卡） -->
      <view v-if="hops.length" class="detail-card">
        <HopList :hops="hops" :as-drug="drug" :note-key="consumable ? 'hop.noteConsumable' : undefined" @jump="openItem" />
      </view>

      <!-- 9. 耗材分片明细区块 -->
      <view v-if="consumable && hcVersionRows.length" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="clock" :size="24" />
            <text class="card-title">{{ t('hc.detail.versions') }}</text>
          </view>
        </view>
        <view v-for="(row, i) in hcVersionRows" :key="`${row.version}-${i}`" class="hc-row">
          <view class="hc-row-top">
            <text class="hc-row-main">{{ ct(row.version) }}</text>
            <text v-if="row.payClass" class="hc-row-tag">{{ payLabel(row.payClass) }}</text>
          </view>
          <text v-if="row.source" class="hc-row-side">{{ ct(row.source) }}</text>
          <text v-if="row.note" class="hc-row-side">{{ ct(row.note) }}</text>
        </view>
      </view>

      <view v-if="consumable && hcSpecRows.length" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="layers" :size="24" />
            <text class="card-title">{{ t('hc.detail.specs', { count: hcSpecRows.length }) }}</text>
          </view>
        </view>
        <view v-for="(row, i) in hcShown(hcSpecRows, 'specs', 10)" :key="`${row.spec}-${i}`" class="hc-row">
          <text class="hc-row-main">{{ ct(row.spec) }}</text>
          <text v-if="row.material" class="hc-row-side">{{ t('hc.detail.material') }}：{{ ct(row.material) }}</text>
        </view>
        <view v-if="hcMore(hcSpecRows, 'specs', 10)" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="hcToggle('specs')">{{ hcMore(hcSpecRows, 'specs', 10) }}</view>
      </view>

      <view v-if="consumable && hcVariantRows.length" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="layers" :size="24" />
            <text class="card-title">{{ t('hc.detail.variants', { count: hcVariantRows.length }) }}</text>
          </view>
        </view>
        <view v-for="(row, i) in hcShown(hcVariantRows, 'variants', 8)" :key="`${row.code}-${i}`" class="hc-row">
          <view class="hc-row-top">
            <text class="hc-row-main">{{ [ct(row.spec), ct(row.model)].filter(Boolean).join(' / ') || ct(row.name) || ct(item.name) }}</text>
            <text v-if="row.price" class="hc-row-price">{{ row.price }}</text>
          </view>
          <text v-if="row.name && row.name !== item.name && row.name !== row.spec" class="hc-row-side">{{ ct(row.name) }}</text>
          <text v-if="row.priceLabel && row.priceLabel !== item.hcPriceLabel" class="hc-row-side">{{ t(`hc.price.${row.priceLabel}`) }}</text>
          <text class="hc-row-side">{{ hcVariantMeta(row) }}</text>
          <text v-if="row.provinces.length" class="hc-row-side">{{ t('hc.detail.provinces', { list: row.provinces.join('、') }) }}</text>
          <text v-if="row.table" class="hc-row-side">{{ row.table }}</text>
        </view>
        <view v-if="hcMore(hcVariantRows, 'variants', 8)" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="hcToggle('variants')">{{ hcMore(hcVariantRows, 'variants', 8) }}</view>
        <view class="note-sub">{{ t('hc.detail.warn') }}</view>
      </view>

      <view v-if="consumable && hcLotSpecRows.length" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="layers" :size="24" />
            <text class="card-title">{{ t('hc.detail.lotSpecs', { count: hcLotSpecRows.length }) }}</text>
          </view>
        </view>
        <view class="hc-chips">
          <text v-for="(spec, i) in hcShown(hcLotSpecRows, 'lotSpecs', 12)" :key="`${spec}-${i}`" class="hc-chip">{{ spec }}</text>
        </view>
        <view v-if="hcMore(hcLotSpecRows, 'lotSpecs', 12)" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="hcToggle('lotSpecs')">{{ hcMore(hcLotSpecRows, 'lotSpecs', 12) }}</view>
      </view>

      <view v-if="consumable && (hcMakers.length || hcSellers.length)" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="info" :size="24" />
            <text class="card-title">{{ t('hc.detail.firms') }}</text>
          </view>
        </view>
        <view class="kv-list">
          <view v-if="hcMakers.length" class="desc-row"><text class="k">{{ t('hc.detail.makers') }}</text><text class="v">{{ hcMakers.map(ct).join(' / ') }}</text></view>
          <view v-if="hcSellers.length" class="desc-row"><text class="k">{{ t('hc.detail.sellers') }}</text><text class="v">{{ hcSellers.map(ct).join(' / ') }}</text></view>
        </view>
      </view>

      <view v-if="consumable && hcCodeRows.length" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="copy" :size="24" />
            <text class="card-title">{{ t('hc.detail.codes', { count: hcCodeRows.length }) }}</text>
          </view>
        </view>
        <view class="hc-chips">
          <text v-for="(code, i) in hcShown(hcCodeRows, 'codes', 12)" :key="`${code}-${i}`" class="hc-chip is-code" hover-class="is-press" :hover-stay-time="70" @click="copyText(code)">{{ code }}</text>
        </view>
        <view v-if="hcMore(hcCodeRows, 'codes', 12)" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="hcToggle('codes')">{{ hcMore(hcCodeRows, 'codes', 12) }}</view>
      </view>

      <!-- 10. 调价历史时间线（自动补全合并原项目与改用后继价格，带可点击政策文件依据） -->
      <view v-if="!drug && !consumable" class="detail-card">
        <view class="card-head">
          <view class="card-head-left">
            <YbIcon name="clock" :size="24" />
            <text class="card-title">{{ t('detail.priceHistory') }}</text>
          </view>
          <text v-if="historyRows.shown.length" class="card-count-pill">{{ historyRows.shown.length + historyRows.extra }} 条</text>
        </view>
        <view v-if="detailError && !historyRows.shown.length" class="note-sub">{{ t('detail.historyFail') }}</view>
        <view v-else-if="!detail && !historyRows.shown.length" class="note-sub">{{ t('detail.historyLoading') }}<LoadingBar inline /></view>
        <view v-else-if="!historyRows.shown.length" class="note-sub">{{ t('detail.historyEmpty') }}</view>
        <view v-else class="history-list">
          <view v-for="(row, i) in historyRows.shown" :key="`${row.event}-${row.at}-${i}`" class="history-item" :class="`is-${row.kind}`">
            <view class="history-dot" />
            <view class="history-top">
              <text
                class="ht"
                :class="{ 'is-jump': Boolean(row.refId) }"
                @click="row.refId && openItem(row.refId)"
              >{{ ct(historyTitle(row)) }}<text v-if="row.refId" class="ht-arrow"> ›</text></text>
              <text class="at">{{ ct(formatPolicyDateLabel(row.at)) || t('common.current') }}</text>
            </view>
            <view class="history-prices">
              {{ t('detail.historyPrices', { l3: priceText(row.priceL3, note), l2: priceText(row.priceL2, note), l1: priceText(row.priceL1, note), pay: row.payType ? ` · ${payLabel(row.payType)}` : '' }) }}
            </view>
            <view v-if="eventPolicy(row.at)" class="history-policy-row">
              <view class="policy-pill is-xs" hover-class="is-press" :hover-stay-time="70" @click.stop="openPolicyDoc(eventPolicy(row.at))">
                <YbIcon name="file-text" :size="18" />
                <text>{{ eventPolicy(row.at)?.label }}</text>
                <YbIcon name="chevron-right" :size="16" />
              </view>
            </view>
          </view>
        </view>
        <view v-if="historyRows.extra" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="histOpen = true">{{ t('detail.expandHistory', { count: historyRows.extra }) }}</view>
        <view v-else-if="histOpen" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="histOpen = false">{{ t('hc.detail.less') }}</view>
      </view>

      <!-- 11. 医保智能审核规则 -->
      <view v-if="!drug && !consumable && auditGroups.length" class="detail-card">
        <view class="card-head">
          <view class="card-head-left is-indigo">
            <YbIcon name="shield" :size="24" />
            <text class="card-title">{{ t('audit.title') }}</text>
          </view>
          <text class="card-count-pill">{{ t('audit.count', { count: auditCount }) }}</text>
        </view>
        <view class="note-sub">{{ t('audit.note') }}</view>
        <view v-for="group in auditShownGroups" :key="group.rule" class="audit-group">
          <view class="audit-rule">
            <text class="audit-rule-name">{{ auditRuleText(group.rule) }}</text>
            <text class="audit-rule-hit">{{ t('audit.hit') }}</text>
          </view>
          <view v-for="(row, i) in auditRows(group)" :key="`${row.otherId}-${i}`" class="audit-row">
            <text v-if="auditName(row.otherId)" class="jump" role="button" hover-class="is-press" :hover-stay-time="70" @click="openItem(row.otherId)">{{ ct(auditName(row.otherId)) }}</text>
            <text v-else class="audit-other">{{ t('audit.other') }}</text>
            <text v-if="row.condition" class="audit-cond">{{ row.condition }}</text>
            <text v-if="row.note" class="audit-note">{{ row.note }}</text>
          </view>
          <view v-if="auditRowRest(group)" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="auditOpen = true">{{ t('hc.detail.more', { count: auditRowRest(group) }) }}</view>
        </view>
        <view v-if="auditRestGroups" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="auditOpen = true">{{ t('audit.more', { count: auditRestGroups }) }}</view>
        <view v-else-if="auditOpen" class="history-more" hover-class="is-press" :hover-stay-time="70" @click="auditOpen = false">{{ t('hc.detail.less') }}</view>
        <view v-if="auditOneSided" class="note-sub">{{ t('audit.oneSided', { count: auditOneSided }) }}</view>
      </view>

      <!-- 12. 重构后的赞 / 踩 / 反馈磨砂卡 -->
      <view class="detail-card detail-react-card">
        <ReactionBar :item="item" />
      </view>

      <!-- 13. 详情页克制原生模板广告（位于评价条下方，失败或关闭自动无痕折叠） -->
      <AdNativeCard placement="detail" />
    </view>

    <!-- 兜底错误态 -->
    <view v-else class="detail-card state-card">
      <text class="state-text">{{ t('detail.loadFail') }}</text>
      <view class="yb-btn is-ghost state-retry" hover-class="is-press" :hover-stay-time="70" @click="loadDetail">{{ t('audit.retry') }}</view>
    </view>

    <PolicySheet :open="policySheetOpen" :doc="activePolicyDoc" :docs="itemPolicies" @close="closePolicySheet" />
    <SiteFoot />
  </view>
</template>

<style lang="scss" scoped>
.drawer-block {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18rpx;
  padding: 48rpx 32rpx;
  text-align: center;
}

.state-text {
  color: var(--yb-text-3);
  font-size: 26rpx;
}

.state-retry {
  margin-top: 4rpx;
}

.detail-notice {
  margin: 0;
  justify-content: space-between;
}

.detail-notice-text {
  flex: 1;
  min-width: 0;
}

.detail-notice-btn {
  flex: none;
  padding: 6rpx 18rpx;
  border-radius: 999rpx;
  background: var(--yb-surface);
  color: var(--yb-primary);
  font-size: 22rpx;
  font-weight: 650;
}

/* 统一 Apple Health 磨砂玻璃卡 */
.detail-hero-card,
.detail-card {
  padding: 26rpx 28rpx;
  border-radius: 30rpx;
  background: var(--yb-glass);
  backdrop-filter: saturate(180%) blur(20px);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  border: 1rpx solid var(--yb-glass-border);
  box-shadow: var(--yb-card-shadow);
}

.detail-hero-card {
  padding: 30rpx 28rpx 26rpx;
  border-radius: 34rpx;
  background: var(--yb-glass-strong);
}

.detail-head-badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10rpx;
  margin-bottom: 16rpx;
}

.detail-cat-pill {
  padding: 5rpx 16rpx;
  border-radius: 999rpx;
  background: var(--yb-primary-soft);
  color: var(--yb-primary);
  font-size: 21rpx;
  font-weight: 700;
}

.detail-code-pill {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  padding: 5rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 21rpx;
}

.detail-title {
  margin: 0 0 18rpx;
  color: var(--yb-text);
  font-size: 40rpx;
  font-weight: 750;
  line-height: 1.32;
  letter-spacing: -0.02em;
}

.detail-title.fit-1 { font-size: 36rpx; }
.detail-title.fit-2 { font-size: 33rpx; }
.detail-title.fit-3 { font-size: 30rpx; }

.limit-badge {
  display: inline-flex;
  align-items: center;
  min-height: 36rpx;
  margin-left: 12rpx;
  padding: 0 12rpx;
  border-radius: 999rpx;
  background: var(--yb-badge-limit-bg);
  color: var(--yb-badge-limit-fg);
  font-size: 21rpx;
  font-weight: 750;
  vertical-align: middle;
}

/* 三级指导价矩阵 */
.price-matrix {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12rpx;
  margin-top: 8rpx;
}

.price-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20rpx 10rpx 18rpx;
  border-radius: 24rpx;
  background: var(--yb-surface-subtle);
  border: 2rpx solid var(--yb-border);
  transition: border-color 0.18s ease, background-color 0.18s ease, transform 0.12s ease, box-shadow 0.18s ease;
}

.price-cell.is-press {
  transform: scale(0.96);
}

.price-cell.is-on {
  border-color: var(--yb-primary);
  background: var(--yb-primary-soft);
  box-shadow: 0 8rpx 20rpx rgba(37, 99, 235, 0.12);
}

.price-cell-lv {
  color: var(--yb-text-3);
  font-size: 21rpx;
  font-weight: 650;
}

.price-cell.is-on .price-cell-lv {
  color: var(--yb-primary);
}

.price-cell-val {
  margin-top: 6rpx;
  color: var(--yb-now);
  font-size: 34rpx;
  font-weight: 780;
  line-height: 1.18;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.price-cell.is-dead .price-cell-val {
  color: var(--yb-stopped-title);
  text-decoration: line-through;
}

.price-cell-unit {
  margin-top: 4rpx;
  color: var(--yb-text-4);
  font-size: 19rpx;
}

.pending-price-box {
  padding: 18rpx 22rpx;
  border-radius: 22rpx;
  background: var(--yb-pending-banner-bg);
  border: 1rpx solid var(--yb-pending-border);
}

.pending-price-box .price-blocked {
  margin-top: 0;
}

/* Hero 底部紧凑元数据网格（替代旧版重复 3 档价表） */
.hero-meta-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14rpx 20rpx;
  margin-top: 22rpx;
  padding-top: 20rpx;
  border-top: 1rpx solid var(--yb-border);
}

.hero-meta-item {
  display: flex;
  flex-direction: column;
  gap: 4rpx;
  min-width: 0;
}

.hero-meta-item.is-wide {
  grid-column: 1 / -1;
}

.hero-meta-k {
  color: var(--yb-text-4);
  font-size: 21rpx;
  font-weight: 600;
}

.hero-meta-v {
  color: var(--yb-text-2);
  font-size: 24rpx;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.hero-meta-v.is-danger {
  color: var(--yb-danger);
}

/* 可点击政策文件依据条 */
.hero-policy-bar {
  display: flex;
  flex-direction: column;
  gap: 10rpx;
  margin-top: 20rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid var(--yb-border);
}

.hero-policy-label {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  color: var(--yb-text-4);
  font-size: 21rpx;
  font-weight: 600;
}

.hero-policy-pills,
.side-policy-list {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
}

.policy-pill {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
  background: var(--yb-primary-soft);
  border: 1rpx solid var(--yb-chip-on-border);
  color: var(--yb-primary);
  font-size: 22rpx;
  font-weight: 650;
  line-height: 1.4;
}

.policy-pill.is-xs {
  padding: 4rpx 12rpx;
  font-size: 20rpx;
}

.policy-pill.is-sm {
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
}

.history-policy-row {
  margin-top: 8rpx;
}

.ht.is-jump {
  color: var(--yb-primary);
}

.ht-arrow {
  opacity: 0.7;
}

.detail-side-row.is-col {
  flex-direction: column;
  gap: 8px;
}

/* 耗材 Hero 价格盒 */
.hc-price-box {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  padding: 20rpx 24rpx;
  border-radius: 24rpx;
  background: var(--yb-surface-subtle);
  border: 1rpx solid var(--yb-border);
}

.hc-price-label {
  color: var(--yb-text-3);
  font-size: 22rpx;
  font-weight: 600;
}

.hc-price-value {
  color: var(--yb-now);
  font-size: 44rpx;
  font-weight: 780;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}

.hc-price-sub {
  color: var(--yb-future);
  font-size: 22rpx;
  font-weight: 600;
}

.hc-price-empty {
  margin-top: 6rpx;
  color: var(--yb-text-3);
  font-size: 26rpx;
  font-weight: 600;
}

.hero-footnote {
  margin-top: 10rpx;
  color: var(--yb-text-3);
  font-size: 22rpx;
  line-height: 1.5;
}

/* 顶部快捷操作条 */
.detail-quick-dock {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14rpx;
}

.detail-quick-dock.is-two {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.quick-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  min-height: 86rpx;
  padding: 12rpx 16rpx;
  border-radius: 24rpx;
  background: var(--yb-glass);
  backdrop-filter: saturate(180%) blur(18px);
  -webkit-backdrop-filter: saturate(180%) blur(18px);
  border: 1rpx solid var(--yb-glass-border);
  box-shadow: var(--yb-card-shadow);
  transition: transform 0.12s ease;
}

.quick-btn.is-press {
  transform: scale(0.96);
}

.quick-ico {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 50rpx;
  height: 50rpx;
  border-radius: 16rpx;
  flex: none;
}

.quick-ico.is-blue { background: var(--yb-primary-soft); color: var(--yb-primary); }
.quick-ico.is-indigo { background: var(--yb-indigo-soft); color: var(--yb-indigo); }
.quick-ico.is-teal { background: var(--yb-teal-soft); color: var(--yb-teal); }
.quick-ico.is-slate { background: var(--yb-level-track); color: var(--yb-text-2); }

.quick-label {
  color: var(--yb-text);
  font-size: 24rpx;
  font-weight: 650;
  white-space: nowrap;
}

/* 通用卡片头部 */
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14rpx;
}

.card-head-left {
  display: inline-flex;
  align-items: center;
  gap: 10rpx;
  color: var(--yb-primary);
  min-width: 0;
}

.card-head-left.is-teal { color: var(--yb-teal); }
.card-head-left.is-indigo { color: var(--yb-indigo); }

.card-title {
  color: var(--yb-text);
  font-size: 27rpx;
  font-weight: 720;
}

.card-head-link {
  flex: none;
  color: var(--yb-primary);
  font-size: 23rpx;
  font-weight: 650;
}

.card-count-pill {
  flex: none;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-3);
  font-size: 21rpx;
  font-weight: 650;
}

/* 整合后的说明卡片内部分区 */
.note-section {
  display: flex;
  flex-direction: column;
  gap: 6rpx;
  margin-top: 18rpx;
  padding-top: 18rpx;
  border-top: 1rpx solid var(--yb-border);
}

.note-k-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
}

.note-k {
  color: var(--yb-text-3);
  font-size: 22rpx;
  font-weight: 650;
}

.note-v {
  color: var(--yb-text-2);
  font-size: 25rpx;
  line-height: 1.7;
  overflow-wrap: anywhere;
}

.note-v.is-clamp {
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.note-sub {
  margin-top: 10rpx;
  color: var(--yb-text-3);
  font-size: 23rpx;
  line-height: 1.55;
}

.spec-gap {
  margin-top: 12rpx;
}

/* 键值对列表 */
.kv-list {
  margin-top: 12rpx;
}

.kv-list .desc-row:first-child {
  border-top: 1rpx solid var(--yb-border);
}

/* 单条技术规范入口 */
.spec-one-entry {
  display: flex;
  align-items: center;
  gap: 18rpx;
}

.entry-ico {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 58rpx;
  height: 58rpx;
  flex: none;
  border-radius: 18rpx;
}

.entry-ico.is-teal { background: var(--yb-teal-soft); color: var(--yb-teal); }

.label-entry-main {
  min-width: 0;
  flex: 1;
}

.label-entry-title {
  color: var(--yb-text);
  font-size: 27rpx;
  font-weight: 700;
}

.label-entry-sub {
  margin-top: 4rpx;
  color: var(--yb-text-3);
  font-size: 22rpx;
  line-height: 1.45;
}

.label-entry-arrow {
  flex: none;
  color: var(--yb-text-4);
  display: inline-flex;
  align-items: center;
}

.spec-list {
  margin-top: 10rpx;
}

.detail-spec {
  display: flex;
  align-items: center;
  gap: 12rpx;
  min-height: 82rpx;
  padding: 12rpx 0;
  border-top: 1rpx solid var(--yb-border);
}

.detail-spec-main {
  min-width: 0;
  flex: 1;
}

.detail-spec-name {
  display: block;
  overflow: hidden;
  color: var(--yb-text);
  font-size: 26rpx;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.detail-spec-meta {
  display: block;
  margin-top: 4rpx;
  color: var(--yb-text-3);
  font-size: 21rpx;
}

.detail-spec-arrow {
  flex: none;
  color: var(--yb-text-4);
  display: inline-flex;
  align-items: center;
}

/* 药典行 */
.pharma-link-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  margin-top: 14rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid var(--yb-border);
  color: var(--yb-text-2);
  font-size: 25rpx;
  line-height: 1.5;
}

.pharma-link-text {
  flex: 1;
  min-width: 0;
}

/* 提醒卡与跳转链接 */
.detail-alert {
  border-radius: 26rpx;
}

.merge-row {
  margin-top: 8rpx;
  font-size: 27rpx;
  line-height: 1.5;
}

.jump {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  max-width: 100%;
  min-height: 44px;
  overflow-wrap: anywhere;
}

/* 相关症状标签 */
.kg-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  margin-top: 16rpx;
}

.kg-chip {
  display: inline-flex;
  align-items: center;
  min-height: 60rpx;
  box-sizing: border-box;
  max-width: 100%;
  padding: 8rpx 22rpx;
  border-radius: 999rpx;
  background: var(--yb-teal-soft);
  border: 1rpx solid rgba(13, 148, 136, 0.2);
  color: var(--yb-teal);
  font-size: 24rpx;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.kg-tag {
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  font-size: 20rpx;
  font-weight: 650;
  color: var(--yb-text-3);
  background: var(--yb-level-track);
}

.kg-note {
  margin-top: 14rpx;
  font-size: 22rpx;
}

/* 耗材明细行 */
.hc-ok {
  margin-top: 14rpx;
  padding: 10rpx 16rpx;
  border-radius: 14rpx;
  background: var(--yb-badge-hc-bg);
  color: var(--yb-badge-hc-fg);
  font-size: 23rpx;
  font-weight: 600;
  line-height: 1.5;
}

.hc-row {
  margin-top: 14rpx;
  padding-top: 14rpx;
  border-top: 1rpx solid var(--yb-border);
}

.hc-row-top {
  display: flex;
  align-items: baseline;
  gap: 12rpx;
}

.hc-row-main {
  min-width: 0;
  flex: 1;
  color: var(--yb-text);
  font-size: 26rpx;
  font-weight: 600;
  line-height: 1.5;
  word-break: break-all;
}

.hc-row-price {
  flex: none;
  color: var(--yb-now);
  font-size: 30rpx;
  font-weight: 720;
  font-variant-numeric: tabular-nums;
}

.hc-row-tag {
  flex: none;
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-2);
  font-size: 21rpx;
}

.hc-row-side {
  display: block;
  margin-top: 4rpx;
  color: var(--yb-text-3);
  font-size: 23rpx;
  line-height: 1.5;
  word-break: break-all;
}

.hc-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 10rpx;
  margin-top: 14rpx;
}

.hc-chip {
  padding: 8rpx 16rpx;
  border: 1rpx solid var(--yb-border);
  border-radius: 14rpx;
  background: var(--yb-surface-subtle);
  color: var(--yb-text-2);
  font-size: 23rpx;
  line-height: 1.45;
  word-break: break-all;
}

.hc-chip.is-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

/* 智能审核规则 */
.audit-group {
  margin-top: 18rpx;
  padding-top: 16rpx;
  border-top: 1rpx solid var(--yb-border);
}

.audit-rule {
  display: flex;
  align-items: baseline;
  gap: 12rpx;
}

.audit-rule-name {
  min-width: 0;
  flex: 1;
  color: var(--yb-text);
  font-size: 26rpx;
  font-weight: 650;
}

.audit-rule-hit {
  flex: none;
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  background: var(--yb-badge-hc-bg);
  color: var(--yb-badge-hc-fg);
  font-size: 20rpx;
  font-weight: 650;
}

.audit-row {
  margin-top: 10rpx;
  font-size: 25rpx;
  line-height: 1.6;
}

.audit-other {
  color: var(--yb-text-2);
}

.audit-cond {
  margin-left: 10rpx;
  padding: 3rpx 12rpx;
  border-radius: 999rpx;
  background: var(--yb-level-track);
  color: var(--yb-text-2);
  font-size: 21rpx;
}

.audit-note {
  display: block;
  margin-top: 4rpx;
  color: var(--yb-text-3);
  font-size: 22rpx;
}

/* 反馈磨砂卡：配合新 ReactionBar 零外边距 */
.detail-react-card {
  padding: 20rpx 24rpx;
}

.detail-side-rail {
  display: none;
}

@media (min-width: 751px) {
  /* 折叠屏展开态 / 平板：稳定 px 标尺 + 舒适阅读宽度 */
  .detail-page > .drawer-block {
    width: 100%;
    max-width: 820px;
    margin: 0 auto;
    gap: 16px;
  }
  .detail-hero-card {
    padding: 24px 26px 22px;
    border-radius: 24px;
  }
  .detail-card {
    padding: 20px 24px;
    border-radius: 22px;
  }
  .detail-react-card {
    padding: 16px 22px;
  }
  .detail-head-badges {
    gap: 8px;
    margin-bottom: 12px;
  }
  .detail-cat-pill,
  .detail-code-pill {
    padding: 4px 12px;
    font-size: 12px;
  }
  .detail-title {
    margin: 0 0 14px;
    font-size: 24px;
  }
  .detail-title.fit-1 { font-size: 22px; }
  .detail-title.fit-2 { font-size: 20px; }
  .detail-title.fit-3 { font-size: 18px; }
  .price-matrix {
    gap: 12px;
    margin-top: 8px;
  }
  .price-cell {
    padding: 14px 10px 12px;
    border-radius: 16px;
  }
  .price-cell-lv { font-size: 12px; }
  .price-cell-val { margin-top: 4px; font-size: 22px; }
  .price-cell-unit { margin-top: 2px; font-size: 12px; }
  .hero-meta-strip {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px 20px;
    margin-top: 18px;
    padding-top: 16px;
  }
  .hero-meta-item.is-wide { grid-column: auto; }
  .hero-meta-k { font-size: 12px; }
  .hero-meta-v { font-size: 14px; }
  .detail-quick-dock { gap: 12px; }
  .quick-btn {
    min-height: 52px;
    padding: 8px 14px;
    border-radius: 16px;
    gap: 10px;
  }
  .quick-ico { width: 32px; height: 32px; border-radius: 10px; }
  .quick-label { font-size: 14px; }
  .card-title { font-size: 15px; }
  .card-head-link { font-size: 13px; }
  .card-count-pill { padding: 2px 10px; font-size: 12px; }
  .note-section { margin-top: 14px; padding-top: 14px; gap: 4px; }
  .note-k { font-size: 12px; }
  .note-v { font-size: 14px; line-height: 1.75; }
  .note-sub { margin-top: 8px; font-size: 13px; }
  .kg-chips { gap: 8px; margin-top: 12px; }
  .kg-chip { min-height: 34px; padding: 5px 14px; font-size: 13px; }
  .kg-tag { padding: 3px 10px; font-size: 11px; }
  .kg-note { margin-top: 10px; font-size: 12px; }
  .detail-spec { min-height: 54px; padding: 10px 0; }
  .detail-spec-name { font-size: 14px; }
  .detail-spec-meta { font-size: 12px; }
  .pharma-link-row { margin-top: 10px; padding-top: 10px; font-size: 14px; }
  .hc-price-value { font-size: 26px; }
  .hc-row-main,
  .audit-rule-name { font-size: 14px; }
  .hc-row-side,
  .audit-row { font-size: 13px; }
}

@media (min-width: 1024px) {
  .detail-page > .drawer-block {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 336px;
    max-width: 1120px;
    gap: 18px 28px;
    align-items: start;
  }
  .detail-page > .drawer-block > .drawer-head {
    grid-column: 1;
  }
  .detail-page > .drawer-block > .detail-side-rail {
    display: block;
    grid-column: 2;
    grid-row: 1 / span 10;
    align-self: start;
    position: sticky;
    top: 24px;
    padding: 22px;
    border: 1px solid var(--yb-glass-border);
    border-radius: 24px;
    background: var(--yb-glass-strong);
    backdrop-filter: saturate(180%) blur(20px);
    -webkit-backdrop-filter: saturate(180%) blur(20px);
    box-shadow: var(--yb-card-shadow);
  }
  .detail-page > .drawer-block > view:not(.drawer-head):not(.detail-side-rail) {
    grid-column: 1;
  }
  .detail-quick-dock {
    display: none;
  }
  .detail-side-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .detail-side-kicker {
    color: var(--yb-primary);
    font-size: 12px;
    font-weight: 700;
  }
  .detail-side-title {
    margin-top: 8px;
    color: var(--yb-text);
    font-size: 17px;
    font-weight: 720;
    line-height: 1.4;
  }
  .detail-side-price {
    margin: 14px 0 12px;
    color: var(--yb-now-strong);
    font-size: 26px;
    font-weight: 780;
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.02em;
  }
  .detail-side-price.is-dead {
    color: var(--yb-text-3);
    text-decoration: line-through;
  }
  .detail-side-unit {
    margin-left: 4px;
    color: var(--yb-text-4);
    font-size: 13px;
    font-weight: 500;
  }
  .detail-side-levels {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
    padding: 4px;
    margin-bottom: 14px;
    border-radius: 999px;
    background: var(--yb-level-track);
  }
  .detail-side-lv {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 30px;
    border-radius: 999px;
    color: var(--yb-text-3);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.16s ease, color 0.16s ease;
  }
  .detail-side-lv.is-on {
    background: var(--yb-surface);
    color: var(--yb-primary);
    font-weight: 700;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08);
  }
  .detail-side-row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 0;
    border-top: 1px solid var(--yb-border);
    color: var(--yb-text-3);
    font-size: 13px;
  }
  .detail-side-row text:last-child {
    color: var(--yb-text);
    font-weight: 550;
    text-align: right;
    overflow-wrap: anywhere;
  }
  .detail-side-row text.is-mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
  }
  .detail-side-row text.is-danger {
    color: var(--yb-danger);
  }
  .detail-side-actions {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 16px;
  }
  .detail-side-btn {
    width: 100%;
    min-height: 42px;
    gap: 8px;
    font-size: 14px;
    box-sizing: border-box;
  }
}

@media (hover: hover) and (pointer: fine) {
  .price-cell:not(.is-on):hover,
  .quick-btn:hover {
    border-color: var(--yb-chip-on-border);
    background: var(--yb-glass-strong);
  }
  .detail-code-pill:hover {
    background: var(--yb-primary-soft);
    color: var(--yb-primary);
  }
  .kg-chip:hover {
    background: var(--yb-teal);
    color: #ffffff;
  }
  .detail-spec:hover,
  .pharma-link-row:hover {
    color: var(--yb-primary);
  }
}
</style>
