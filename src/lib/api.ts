import { failErrorAt } from './fail'
import { t } from './i18n'
import type { MemberInfo } from './member'
import { QYB_ORIGIN } from './origin'
import type { SearchItem } from './types'
import type { ProductRef, LabelProduct } from './labelSourceTypes'

export type DrugLabelHit = Omit<ProductRef, 'match'> & { brand: string }
export function mpDrugLabelSearch(q: string, offset = 0) {
  return request<{ ok: boolean; results: DrugLabelHit[]; total: number; offset: number; limit: number }>(
    `/drug-labels/search?q=${encodeURIComponent(q)}&offset=${offset}&limit=20`, 'GET')
}
export function mpDrugLabelNames(name: string) {
  return request<{ ok: boolean; products: ProductRef[] }>(`/drug-labels/by-name?name=${encodeURIComponent(name)}`, 'GET')
}
export function mpDrugLabelProduct(id: string) {
  return request<{ ok: boolean; product: LabelProduct }>(`/drug-labels/product?id=${encodeURIComponent(id)}`, 'GET')
}

export type { MemberInfo, MemberTier } from './member'

export const API_BASE = `${QYB_ORIGIN}/api`

export type AdsConfig = {
  enabled: boolean
  rewarded: { unitId: string | null; reserved: boolean }
}

export type QuotaInfo = {
  limitsEnabled?: boolean
  dailyLimit: number
  dailyUsed: number
  dailyLeft: number
  extra: number
  remaining: number
  adBonus: number
}

export type MpProfile = {
  ok: boolean
  token?: string
  openid?: string
  hospitalLevel: 'L3' | 'L2' | 'L1'
  lastCheckinDate: string
  checkedInToday: boolean
  checkinStreak: number
  checkinTotal: number
  ads: AdsConfig
  member?: MemberInfo
  registered?: boolean
  nickname?: string
  avatar?: string
  phone?: string
  quota?: QuotaInfo
  already?: boolean
  reward?: string
  granted?: number
  source?: string
  error?: string
}

const wxNet = {
  enableHttp2: false,
  enableQuic: false,
  useHighPerformanceMode: false,
} as const

function request<T>(path: string, method: 'GET' | 'POST', body?: unknown, token?: string): Promise<T> {
  const { promise, resolve, reject } = Promise.withResolvers<T>()
  const header: Record<string, string> = { 'content-type': 'application/json' }
  if (token) {
    header.Authorization = `Bearer ${token}`
    header['x-mp-token'] = token
  }
  uni.request({
    url: `${API_BASE}${path}`,
    method,
    header,
    data: body as string | AnyObject | ArrayBuffer | undefined,
    ...wxNet,
    success: (res) => {
      // 声明提到回调顶层：放在 if 块里降级成 ES5 时会提升成 var，见 README
      const payload = (res.data || {}) as { ok?: boolean; error?: string; quota?: QuotaInfo }
      const err = new Error(payload.error || `${path} ${res.statusCode}`) as Error & { quota?: QuotaInfo; statusCode?: number }
      err.statusCode = res.statusCode
      // Proxies occasionally turn an upstream failure into HTTP 200. Do not
      // let an `{ok:false,error}` body enter the success path and overwrite
      // the current account/profile with an error payload.
      if ((res.statusCode && res.statusCode >= 400) || payload.ok === false || Boolean(payload.error)) {
        if (payload.quota) err.quota = payload.quota
        reject(err)
        return
      }
      resolve(res.data as T)
    },
    fail: (err) => reject(failErrorAt(err, t('error.request', { target: `${API_BASE}${path}` }))),
  })
  return promise
}

export function mpLogin(code: string) {
  return request<MpProfile>('/mp/login', 'POST', { code })
}

export function mpMe(token: string) {
  return request<MpProfile>('/mp/me', 'GET', undefined, token)
}

export function mpCheckin(token: string) {
  return request<MpProfile>('/mp/checkin', 'POST', {}, token)
}

export function mpSettings(token: string, hospitalLevel: 'L3' | 'L2' | 'L1') {
  return request<MpProfile>('/mp/settings', 'POST', { hospitalLevel }, token)
}

export function mpRegister(token: string, body: { nickname: string; avatar?: string; phoneCode?: string }) {
  return request<MpProfile>('/mp/register', 'POST', body, token)
}

export function mpLogout(token: string) {
  return request<{ ok: boolean }>('/mp/logout', 'POST', {}, token)
}

export function mpCancel(token: string) {
  return request<{ ok: boolean }>('/mp/cancel', 'POST', {}, token)
}

export type NhcSpecHit = { code: string; name: string; page: number }

export type NhcSpecRow = {
  code: string
  name: string
  page: number
  english?: string
  connotation?: string
  detail?: string
  fullText?: string
  excerpt?: string
  catalogIds?: string[]
}

/** 规范检索。total 是命中总数，items 只给一页；翻页靠 offset（见 index 的 loadMoreNhc）。 */
export function mpNhcSpec(query: string, offset = 0) {
  const q = encodeURIComponent(query.trim())
  const from = Math.max(0, Math.floor(offset) || 0)
  return request<{ ok: boolean; total: number; items: NhcSpecHit[]; note?: string }>(`/nhc-spec?q=${q}&offset=${from}`, 'GET')
}

/**
 * 目录检索。整份目录不再先下到手机上建索引：手机只拿这一页，打字预览和翻页都走这里。
 * 和规范检索一样是公开的 GET，不扣查询配额 —— 配额只在点查询、热词、历史词时扣。
 */
export type CatalogSearchCounts = { service: number; drug: number; consumable: number }

export type CatalogSearchPage = {
  ok: boolean
  version: string
  total: number
  counts: CatalogSearchCounts
  items: SearchItem[]
  /** 服务端回显的实际取数版本。带了 version 的调用方拿来和自己钉住的版本核对。 */
  catalogVersion?: string
}

export function mpCatalogSearch(params: {
  q: string
  scope?: string
  category?: string
  status?: string
  drug?: string
  hc?: string
  offset?: number
  limit?: number
  /** 钉住的目录版本。带上后服务端只回答那一版，并回显 catalogVersion。 */
  version?: string
}) {
  const parts: string[] = []
  const add = (key: string, value: string) => {
    if (value) parts.push(`${key}=${encodeURIComponent(value)}`)
  }
  add('q', params.q)
  add('scope', params.scope || '')
  add('category', params.category || '')
  add('status', params.status || '')
  add('drug', params.drug || '')
  add('hc', params.hc || '')
  add('version', params.version || '')
  parts.push(`offset=${Math.max(0, Math.floor(params.offset || 0) || 0)}`)
  parts.push(`limit=${params.limit || 40}`)
  return request<CatalogSearchPage>(`/catalog-search?${parts.join('&')}`, 'GET')
}

/**
 * 按 id 只要这一条。详情页在整份目录还没下完时用它先画出名称和价格，
 * 不用等搜索包、关系包和耗材包全部到齐。查不到时 item 是 null。
 * version 是调用方钉住的目录版本：带上后服务端只回答那一版，并回显 catalogVersion。
 */
export function mpCatalogItem(id: string, version = '') {
  const v = version ? `&version=${encodeURIComponent(version)}` : ''
  return request<{ ok: boolean; item: SearchItem | null; catalogVersion?: string }>(`/catalog-search?id=${encodeURIComponent(id)}${v}`, 'GET')
}

/** 合并项目里的一个组成项目，以及它对应的规范编号。hasSpec 为假表示没有规范，页面照样要列出来。 */
export type NhcConstituent = {
  name: string
  id: string
  code: string
  executeAt?: string
  specCodes: string[]
  hasSpec: boolean
  specVersion?: string
  olderThanItem?: boolean
}

export type KgTier = 'exact' | 'synonym' | 'category' | 'curated'

export type KgItemSymptoms = {
  ok: boolean
  catalogVersion?: string
  found: boolean
  disclaimer: string
  itemId?: string
  code?: string
  name?: string
  tier?: KgTier
  tierLabel?: string
  class?: string
  symptoms?: string[]
  diseases?: string[]
  source?: string | string[]
}

export type KgSymptomLab = { itemId: string; code: string; name: string; tier: KgTier; tierLabel: string; symptom: string }

/** 检验项目的「相关症状」（知识图谱经疾病推断，仅供参考）。id 用目录 id 或项目编码。 */
export function mpKgItemSymptoms(id: string, version = '') {
  return request<KgItemSymptoms>(`/kg/item-symptoms?id=${encodeURIComponent(id)}&v=${encodeURIComponent(version)}`, 'GET')
}

/** 症状反查「可能相关检验」，结果按 tier 排序（项目级匹配在前，同类推断、人工整理在后）。 */
export function mpKgSymptomLabs(q: string, limit = 30, version = '', offset = 0) {
  return request<{ ok: boolean; query: string; symptoms: string[]; total: number; items: KgSymptomLab[]; disclaimer: string; catalogVersion?: string; hasMore?: boolean }>(
    `/kg/symptom-labs?q=${encodeURIComponent(q)}&limit=${limit}&v=${encodeURIComponent(version)}&offset=${offset}`,
    'GET',
  )
}

/** 收费项目对应的技术规范。byItem 给出全部规范编号，合并项不会被截成其中一条。
 *  catalogVersion 是服务端回答时在用的目录版本，调用方拿来和自己钉住的版本核对。
 *  constituents 是合并项目的全部组成项目，数量不限，没有规范的也在里面。 */
export function mpNhcSpecLinks(ids: string[], version = '') {
  const list = encodeURIComponent(ids.join(','))
  const v = version ? `&v=${encodeURIComponent(version)}` : ''
  return request<{ ok: boolean; items: NhcSpecRow[]; byItem: Record<string, string[]>; constituents?: NhcConstituent[]; merged?: boolean; catalogVersion?: string }>(`/nhc-spec?ids=${list}${v}`, 'GET')
}

/** 一条技术规范，以及由它形成的收费项目（只给编号，名称用本地目录解析）。 */
export function mpNhcSpecItems(code: string, version = '') {
  const v = version ? `&v=${encodeURIComponent(version)}` : ''
  return request<{ ok: boolean; spec?: NhcSpecRow; items: string[]; total: number; error?: string; catalogVersion?: string }>(
    `/nhc-spec?code=${encodeURIComponent(code)}${v}`,
    'GET',
  )
}

/** 药品在《中国药典》2025年版里的出处。药典库在服务端，这里按药品名批量问。 */
export type PharmacopoeiaHit = {
  id: number
  name: string
  volume: string
  part: string
  bookPage: number | null
  pdfPage: number | null
}

export function mpPharmacopoeia(names: string[]) {
  const list = encodeURIComponent(names.join(','))
  return request<{ ok: boolean; byName: Record<string, PharmacopoeiaHit[]> }>(`/pharmacopoeia?names=${list}`, 'GET')
}

export type PharmaEntry = PharmacopoeiaHit & {
  volumeId: string; kind: string; parentId: number | null
  preview: string; pinyin: string; english: string; latin: string
}
export type PharmaDocument = PharmaEntry & {
  text: string; pages: number[]; lowConfidenceLines: number
  parent?: { id: number; name: string }
  children: { id: number; name: string; part: string }[]
  references: { code: string; targetId: number | null; name: string | null; status: string }[]
}
export function mpPharmaSearch(q: string, volume = '', part = '', offset = 0, parent = 0) {
  return request<{ ok: boolean; total: number; results: PharmaEntry[] }>(
    `/pharmacopoeia/search?q=${encodeURIComponent(q)}&volume=${encodeURIComponent(volume)}&part=${encodeURIComponent(part)}&offset=${offset}&limit=30&parent=${parent}`, 'GET')
}
export function mpPharmaDocument(id: number) {
  return request<{ ok: boolean; document: PharmaDocument }>(`/pharmacopoeia/document?id=${id}&format=reader`, 'GET')
}
export function mpPharmaStats() {
  return request<{ ok: boolean; parts: { volume: string; part: string; count: number }[] }>(`/pharmacopoeia/stats`, 'GET')
}
export function mpPharmaPage(volume: string, pdfPage: number) {
  return request<{ ok: boolean; page: { text: string; pdf_page: number; book_page: number | null; status: string } }>(
    `/pharmacopoeia/page?volume=${encodeURIComponent(volume)}&pdfPage=${pdfPage}&format=reader`, 'GET')
}

/**
 * 参考资料汇编（全国／上海市／山东省）。和技术规范同理：整包 59,359 条、光搜索包 18 MB，
 * 不进小程序包，只在服务端建索引，这里按需问。
 */
export type RefMetaDataset = {
  key: string
  title: string
  short: string
  scope: string
  kind: string
  issuer: string
  effectiveAt: string
  sourceFile: string
  note: string
  count: number
  parts: Record<string, number>
}

export type RefMeta = {
  ok: boolean
  total: number
  scopeOrder: string[]
  datasets: RefMetaDataset[]
  withheld: string[]
  withheldNote: string
}

export type RefItem = {
  id: string
  ds: string
  scope: string
  kind: string
  part: string
  code: string
  name: string
  form: string
  payClass: string
  classCode: string
  className: string
  remark: string
  protocol: string
  price: string
  unit: string
  status: string
  alias: string
  pi: string
  py: string
  /** 只有按 id 取单条时才带回来：搜索包里不发行这几栏长文本。 */
  detail?: Record<string, string>
}

export function mpRefMeta() {
  return request<RefMeta>('/ref-datasets', 'GET')
}

export function mpRefSearch(params: { q?: string; scope?: string; ds?: string; part?: string; limit?: number; offset?: number }) {
  const parts: string[] = []
  const add = (key: string, value: string) => {
    if (value) parts.push(`${key}=${encodeURIComponent(value)}`)
  }
  add('q', params.q || '')
  add('scope', params.scope || '')
  add('ds', params.ds || '')
  add('part', params.part || '')
  parts.push(`limit=${params.limit || 20}`)
  parts.push(`offset=${params.offset || 0}`)
  return request<{ ok: boolean; total: number; items: RefItem[]; query: string }>(`/ref?${parts.join('&')}`, 'GET')
}

export function mpRefItem(id: string) {
  return request<{ ok: boolean; item: RefItem | null }>(`/ref?id=${encodeURIComponent(id)}`, 'GET')
}

export function mpVote(body: { id: string; action: '' | 'up' | 'down'; client: string }) {
  return request<{ ok: boolean; up: number; down: number; mine: '' | 'up' | 'down' }>('/vote', 'POST', body)
}

export function mpFeedback(body: { id: string; code: string; name: string; text: string; client: string; snapshot: Record<string, string> }) {
  return request<{ ok: boolean; id: string }>('/feedback', 'POST', body)
}

export function mpQuery(token: string, q: string) {
  return request<MpProfile>('/mp/query', 'POST', { q }, token)
}

export function mpAdReward(token: string) {
  return request<MpProfile>('/mp/ad-reward', 'POST', {}, token)
}

/**
 * 通用关联接口。version 是小程序钉住的目录版本，服务端按它回答并回显 catalogVersion；
 * 要一个历史版本而那一版不在时，服务端报错而不是退回最新。
 */
export type KnowledgeRelation = {
  id: string
  fromId: string
  toId: string
  type: string
  basis: string
  evidenceIds: string[]
  reviewStatus: string
  region: string
  sourceVersion: string
  effectiveFrom?: string
  effectiveTo?: string
  ruleVersion?: string
  legacyRel?: string
}

export type KnowledgePage = {
  ok: boolean
  entityId: string
  nodes: Array<{ id: string }>
  relations: KnowledgeRelation[]
  groups: Array<{ type: string; count: number }>
  total: number
  nextCursor: string
  partial: boolean
  partialReason: string
  schemaVersion: string
  catalogVersion: string
}

export type KnowledgeEvidence = {
  id: string
  relationId: string
  fromId: string
  toId: string
  legacyRel?: string
  quote: string
  quoteAvailable: boolean
  nature: string
  basis: string
  region: string
  scope: string
  reviewStatus: string
  sourceVersion: string
  ruleVersion?: string
  sourceHash: string
}

export function mpKnowledgeRelations(params: { entityId: string; version?: string; type?: string; basis?: string; cursor?: string }) {
  const parts: string[] = []
  const add = (key: string, value: string) => {
    if (value) parts.push(`${key}=${encodeURIComponent(value)}`)
  }
  add('entityId', params.entityId)
  add('version', params.version || '')
  add('type', params.type || '')
  add('basis', params.basis || '')
  add('cursor', params.cursor || '')
  return request<KnowledgePage>(`/knowledge/relations?${parts.join('&')}`, 'GET')
}

export function mpKnowledgeEvidence(id: string, version = '') {
  const v = version ? `?version=${encodeURIComponent(version)}` : ''
  return request<{ ok: boolean; evidence: KnowledgeEvidence; catalogVersion: string }>(`/knowledge/evidence/${encodeURIComponent(id)}${v}`, 'GET')
}

/** AI 解读。每句都带证据编号，价格、支付类别和日期同样引用目录原文，不隐藏。 */
export type AiStatement = { text: string; evidenceIds: string[] }
export type AiBlock = { title: string; statements: AiStatement[] }
export type AiEvidence = {
  id: string
  quote: string
  field: string
  label: string
  value: string
  sourceHash: string
  entityId: string
  catalogVersion: string
  region: string
}
export type AiInterpretation = {
  entityId: string
  productId?: string
  catalogVersion: string
  knowledgeRevision: string
  language: string
  state: string
  blocks: AiBlock[]
  missing: string[]
  sourceHashes: string[]
  // 这份解读实际引用的证据，带原文和 sourceHash。没有离线产物时是空数组。
  evidences?: AiEvidence[]
  model: string
  promptVersion: string
  schemaVersion: string
  generatedAt: string
  reviewStatus: string
}

export function mpAiInterpretation(entityId: string, version = '', lang = 'zh', token?: string) {
  const parts = [`lang=${encodeURIComponent(lang)}`]
  if (version) parts.push(`version=${encodeURIComponent(version)}`)
  return request<{ ok: boolean; interpretation: AiInterpretation; catalogVersion: string }>(
    `/ai/interpretations/${encodeURIComponent(entityId)}?${parts.join('&')}`,
    'GET',
    undefined,
    token,
  )
}

/** 提问。回答按目录原文逐字引用，或者明确说明为什么不答。token 是当前登录身份。 */
export function mpAiAsk(body: { question: string; entityId: string; version?: string; language?: string }, token?: string) {
  return request<{ ok: boolean; answer: { id: string; state: string; reused: boolean } }>('/ai/questions', 'POST', body, token)
}

/** 取一份回答。answer 为空表示这个问题被拒绝了，原因在 reason 里，不是还没生成。 */
export type AiAnswer = {
  id: string
  state: string
  question: string
  entityId: string
  language: string
  catalogVersion: string
  region: string
  answer: string
  statements: AiStatement[]
  citations: AiEvidence[]
  missing: string[]
  conflicts: string[]
  reason: string
  code: string
  created: number
}

export function mpAiAnswer(id: string, token?: string) {
  return request<{ ok: boolean; answer: AiAnswer }>(`/ai/answers/${encodeURIComponent(id)}`, 'GET', undefined, token)
}

export function avatarSrc(path?: string) {
  if (!path) return ''
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('wxfile://') || path.startsWith('http://tmp') || path.startsWith('/static/')) {
    return path
  }
  if (path.startsWith('/')) return `${QYB_ORIGIN}${path}`
  return path
}
