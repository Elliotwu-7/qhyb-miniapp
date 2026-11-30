import { ref, shallowRef } from 'vue'
import {
  mpKgSymptomLabs,
  mpPharmaSearch,
  mpRefSearch,
  type KgSymptomLab,
  type PharmaEntry,
  type RefItem,
} from './api'
import { pinnedCatalogVersion } from './nhcSpec'
import { searchDirectory } from './search'
import { currentPriceOf } from './status'
import { levelLabel } from './price'
import { isConsumable, isDrug, type HospitalLevel, type SearchItem } from './types'
import type { HistoryEntry } from './history'

/** 常见临床症状高频词表：用于本地 0ms 识别用户的「症状查检验」意图。 */
const COMMON_SYMPTOMS = [
  '贫血', '发热', '发烧', '咳嗽', '咳痰', '胸痛', '胸闷', '腹痛', '腹泻', '恶心',
  '呕吐', '黄疸', '水肿', '浮肿', '头晕', '头痛', '心悸', '乏力', '消瘦', '血尿',
  '蛋白尿', '尿频', '尿痛', '咯血', '呕血', '便血', '黑便', '关节痛', '皮疹', '瘙痒',
  '呼吸困难', '气短', '抽搐', '昏迷', '多饮', '多尿', '高血压', '低血压', '高血糖', '低血糖',
  '肝大', '脾大', '淋巴结肿大', '紫癜', '出血', '感染', '休克', '败血症', '甲状腺肿大', '肥胖',
]

export type SuggestRow =
  | { kind: 'symptom'; key: string; title: string; sub: string; query: string }
  | { kind: 'history'; key: string; title: string; sub: string; query: string }
  | { kind: 'item'; key: string; title: string; sub: string; badge: string; badgeTone: 'service' | 'drug' | 'consumable'; item: SearchItem }
  | { kind: 'all'; key: string; title: string; sub: string; query: string }

/**
 * 本地 0ms 实时联想与意图识别：
 * 在用户输入过程中不发任何网络请求，直接基于本地目录索引 + 常见症状词表 + 历史记录给出最多 7 条精准建议。
 */
export function buildSuggestions(params: {
  query: string
  items: SearchItem[]
  drugs: SearchItem[]
  consumables: SearchItem[]
  byName: Map<string, SearchItem>
  history: HistoryEntry[]
  level: HospitalLevel
}): SuggestRow[] {
  const raw = (params.query || '').trim()
  if (!raw) return []
  const lower = raw.toLowerCase()
  const out: SuggestRow[] = []
  const seenQuery = new Set<string>()

  // 1. 症状意图识别（中文输入命中常见症状时优先提示「症状查检验」）
  let symHit = ''
  if (!/^[a-z0-9]+$/i.test(raw)) {
    let i = 0
    while (i < COMMON_SYMPTOMS.length) {
      const sym = COMMON_SYMPTOMS[i]
      i += 1
      if (sym === raw || sym.indexOf(raw) >= 0 || (raw.length >= 2 && raw.indexOf(sym) >= 0)) {
        symHit = sym
        break
      }
    }
  }
  if (symHit) {
    out.push({
      kind: 'symptom',
      key: `sym:${symHit}`,
      title: symHit,
      sub: '症状查检验 · 查看 25 号文相关检验项目',
      query: symHit,
    })
    seenQuery.add(symHit)
  }

  // 2. 历史词快速命中（最多 1 条）
  let hi = 0
  while (hi < params.history.length) {
    const hq = params.history[hi].q
    hi += 1
    if (hq && hq.toLowerCase().indexOf(lower) >= 0 && !seenQuery.has(hq)) {
      out.push({
        kind: 'history',
        key: `his:${hq}`,
        title: hq,
        sub: '最近搜索',
        query: hq,
      })
      seenQuery.add(hq)
      break
    }
  }

  // 3. 本地全量目录实体联想（诊疗 / 药品 / 耗材，最多 5 条）
  if (params.items.length || params.drugs.length) {
    const hits = searchDirectory(
      params.items,
      params.drugs,
      {
        query: raw,
        scope: 'all',
        category: '',
        status: '',
        drugFilter: 'all',
        consumables: params.consumables,
        consumableFilter: 'all',
      },
      params.byName,
    ).slice(0, 5)
    hits.forEach((item) => {
      const drug = isDrug(item)
      const hc = isConsumable(item)
      const badge = drug ? '药品' : hc ? '耗材' : '诊疗'
      const badgeTone = drug ? 'drug' : hc ? 'consumable' : 'service'
      let sub = ''
      if (drug) {
        sub = [item.payClass, (item.forms || []).slice(0, 2).join('/')].filter(Boolean).join(' · ') || '医保药品'
      } else if (hc) {
        sub = [item.code, item.hcPrice].filter(Boolean).join(' · ') || '医用耗材'
      } else {
        const p = currentPriceOf(item, params.level)
        sub = [item.cat1, p ? `${p}元 (${levelLabel(params.level)})` : '', item.code].filter(Boolean).join(' · ')
      }
      out.push({
        kind: 'item',
        key: `it:${item.id}`,
        title: item.name,
        sub,
        badge,
        badgeTone,
        item,
      })
    })
  }

  // 4. 兜底全站聚合搜索行
  out.push({
    kind: 'all',
    key: `all:${raw}`,
    title: raw,
    sub: '搜全站：目录 · 症状检验 · 中国药典 · 规范 · 参考汇编',
    query: raw,
  })
  return out
}

type KgSnap = { items: KgSymptomLab[]; symptoms: string[]; total: number; hasMore: boolean }
type PharmaSnap = { items: PharmaEntry[]; total: number }
type RefSnap = { items: RefItem[]; total: number }

/**
 * 全域并行聚合检索引擎：
 * 在一个搜索词下并行查询「症状查检验 (KG)」「中国药典 2025」「参考资料汇编 (全国/上海/山东)」，
 * 带会话缓存、防竞态 seq 和互不阻塞的独立容错。
 */
export function createSuperSearch() {
  const kgItems = shallowRef<KgSymptomLab[]>([])
  const kgSymptoms = ref<string[]>([])
  const kgTotal = ref(0)
  const kgPending = ref(false)
  const kgFailed = ref(false)

  const pharmaItems = shallowRef<PharmaEntry[]>([])
  const pharmaTotal = ref(0)
  const pharmaPending = ref(false)
  const pharmaFailed = ref(false)

  const refItems = shallowRef<RefItem[]>([])
  const refTotal = ref(0)
  const refPending = ref(false)
  const refFailed = ref(false)

  const kgCache = new Map<string, KgSnap>()
  const pharmaCache = new Map<string, PharmaSnap>()
  const refCache = new Map<string, RefSnap>()

  let seq = 0
  let lastQuery = ''

  function clear() {
    seq += 1
    lastQuery = ''
    kgItems.value = []
    kgSymptoms.value = []
    kgTotal.value = 0
    kgPending.value = false
    kgFailed.value = false
    pharmaItems.value = []
    pharmaTotal.value = 0
    pharmaPending.value = false
    pharmaFailed.value = false
    refItems.value = []
    refTotal.value = 0
    refPending.value = false
    refFailed.value = false
  }

  async function runKg(text: string, mine: number) {
    // 纯数字编码不查症状图谱，节省请求
    if (/^[0-9\s-]+$/.test(text) || text.length < 2) {
      if (mine === seq) {
        kgItems.value = []
        kgSymptoms.value = []
        kgTotal.value = 0
        kgPending.value = false
        kgFailed.value = false
      }
      return
    }
    const cached = kgCache.get(text)
    if (cached) {
      if (mine === seq) {
        kgItems.value = cached.items
        kgSymptoms.value = cached.symptoms
        kgTotal.value = cached.total
        kgPending.value = false
        kgFailed.value = false
      }
      return
    }
    kgPending.value = true
    kgFailed.value = false
    let version = ''
    let res: Awaited<ReturnType<typeof mpKgSymptomLabs>> | null = null
    try {
      version = await pinnedCatalogVersion()
      if (mine !== seq) return
      res = await mpKgSymptomLabs(text, 20, version, 0)
      if (mine !== seq) return
      const snap: KgSnap = {
        items: res.items || [],
        symptoms: res.symptoms || [],
        total: res.total || 0,
        hasMore: Boolean(res.hasMore),
      }
      kgCache.set(text, snap)
      kgItems.value = snap.items
      kgSymptoms.value = snap.symptoms
      kgTotal.value = snap.total
    } catch {
      if (mine === seq) {
        kgFailed.value = true
        kgItems.value = []
        kgSymptoms.value = []
        kgTotal.value = 0
      }
    } finally {
      if (mine === seq) kgPending.value = false
    }
  }

  async function runPharma(text: string, mine: number) {
    if (text.length < 2) {
      if (mine === seq) {
        pharmaItems.value = []
        pharmaTotal.value = 0
        pharmaPending.value = false
        pharmaFailed.value = false
      }
      return
    }
    const cached = pharmaCache.get(text)
    if (cached) {
      if (mine === seq) {
        pharmaItems.value = cached.items
        pharmaTotal.value = cached.total
        pharmaPending.value = false
        pharmaFailed.value = false
      }
      return
    }
    pharmaPending.value = true
    pharmaFailed.value = false
    let res: Awaited<ReturnType<typeof mpPharmaSearch>> | null = null
    try {
      res = await mpPharmaSearch(text, '', '', 0)
      if (mine !== seq) return
      const snap: PharmaSnap = {
        items: (res && res.ok && res.results) ? res.results : [],
        total: (res && res.ok && res.total) ? res.total : 0,
      }
      pharmaCache.set(text, snap)
      pharmaItems.value = snap.items
      pharmaTotal.value = snap.total
    } catch {
      if (mine === seq) {
        pharmaFailed.value = true
        pharmaItems.value = []
        pharmaTotal.value = 0
      }
    } finally {
      if (mine === seq) pharmaPending.value = false
    }
  }

  async function runRef(text: string, mine: number) {
    if (text.length < 2) {
      if (mine === seq) {
        refItems.value = []
        refTotal.value = 0
        refPending.value = false
        refFailed.value = false
      }
      return
    }
    const cached = refCache.get(text)
    if (cached) {
      if (mine === seq) {
        refItems.value = cached.items
        refTotal.value = cached.total
        refPending.value = false
        refFailed.value = false
      }
      return
    }
    refPending.value = true
    refFailed.value = false
    let res: Awaited<ReturnType<typeof mpRefSearch>> | null = null
    try {
      res = await mpRefSearch({ q: text, limit: 12, offset: 0 })
      if (mine !== seq) return
      const snap: RefSnap = {
        items: (res && res.items) ? res.items : [],
        total: (res && res.total) ? res.total : 0,
      }
      refCache.set(text, snap)
      refItems.value = snap.items
      refTotal.value = snap.total
    } catch {
      if (mine === seq) {
        refFailed.value = true
        refItems.value = []
        refTotal.value = 0
      }
    } finally {
      if (mine === seq) refPending.value = false
    }
  }

  function refresh(query: string) {
    const text = (query || '').trim()
    if (!text) {
      clear()
      return
    }
    if (text === lastQuery) return
    lastQuery = text
    const mine = ++seq
    void runKg(text, mine)
    void runPharma(text, mine)
    void runRef(text, mine)
  }

  function retryAll() {
    const text = lastQuery
    if (!text) return
    kgCache.delete(text)
    pharmaCache.delete(text)
    refCache.delete(text)
    lastQuery = ''
    refresh(text)
  }

  return {
    kgItems,
    kgSymptoms,
    kgTotal,
    kgPending,
    kgFailed,
    pharmaItems,
    pharmaTotal,
    pharmaPending,
    pharmaFailed,
    refItems,
    refTotal,
    refPending,
    refFailed,
    refresh,
    retryAll,
    clear,
  }
}
