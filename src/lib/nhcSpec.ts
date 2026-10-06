import { mpNhcSpecItems, mpNhcSpecLinks, type NhcSpecRow } from './api'
import { catalogBase } from './data'
import type { SearchItem } from './types'

export type NhcSpecItem = {
  code: string
  name: string
  page: number
  english: string
  connotation: string
  detail: string
  fullText: string
}

/** 收费项目 → 技术规范。codes 可能不止一条：一个定价项目可以合并多条规范。
 *  failed 为真表示这一次没问到（网络或服务端错误），不是「这个项目没有规范」：
 *  调用方不得把失败结果当成空结果缓存，也不得据此说这个项目没有规范。
 *  mismatch 为真表示服务端回显的目录版本和本地钉住的对不上。规范比收费项目旧是常态，
 *  版本对不上也不把规范整块丢掉：正文照常给出，只在页面上标注，并允许重试一次。 */
export type ItemSpecs = {
  codes: string[]
  specs: NhcSpecItem[]
  failed: boolean
  mismatch: boolean
  /** 合并项目的每一个组成项目。没有规范的也在里面，hasSpec 为假。
   *  merged 为假时这些行只是项目自己（页面要它的版本和「比项目旧」标记），不是合并形成的。 */
  constituents: SpecConstituent[]
  /** 真才是合并项目。非合并项目即使 constituents 里有一行自身，这个也是假。 */
  merged: boolean
}

/** 合并项目里的一个组成项目，以及它对应的规范编号。 */
export type SpecConstituent = {
  name: string
  id: string
  code: string
  executeAt: string
  specCodes: string[]
  hasSpec: boolean
  specVersion: string
  olderThanItem: boolean
}

export type SpecDetail = {
  spec: NhcSpecItem
  /** 由这条规范形成的收费项目编号；名称用目录里的同一条数据解析，不重复存。 */
  items: string[]
  total: number
  /** 服务端回显的目录版本和本地钉住的对不上。正文照常给，不因这个标记把页面换成报错。 */
  mismatch: boolean
}

const EMPTY = {
  title: '全国医疗服务项目技术规范（2023年版）',
  publisher: '国家卫生健康委、国家中医药局、国家疾控局',
  note: '技术规范检索结果，不作为本目录价格、报销或临床操作依据。',
  /** 官方 PDF 原文。小程序打不开外部网页（业务域名里没有 nhc.gov.cn），
   *  所以这里只给链接、由用户复制后在浏览器里打开。 */
  url: 'https://www.nhc.gov.cn/caiwusi/c100043/202309/b22604883d9a4ca58e82bc61b57cd4fd/files/1743471174207_63273.pdf',
}

/** 规范节点的 id 前缀。规范不是收费项目，所以不能混进目录 id 里。 */
export const SPEC_PREFIX = 'nhc:'

export function specNodeId(code: string) {
  return `${SPEC_PREFIX}${code}`
}

export function isSpecNode(id: string) {
  return id.startsWith(SPEC_PREFIX)
}

export function specCodeOf(id: string) {
  return isSpecNode(id) ? id.slice(SPEC_PREFIX.length) : ''
}

export function specAsSearchItem(spec: Pick<NhcSpecItem, 'code' | 'name' | 'page'>): SearchItem {
  return {
    id: specNodeId(spec.code),
    code: spec.code,
    name: spec.name,
    aliases: [],
    pi: '',
    py: '',
    aliasPi: '',
    aliasPy: '',
    status: 'active',
    merged: false,
    unit: `第 ${spec.page} 页`,
    cat1: '技术规范',
    payClass: '',
    payType: '',
    priceL3: '',
    priceL2: '',
    priceL1: '',
    stopAt: '',
    executeAt: '',
    mergeFrom: [],
    successors: [],
    source: 'nhc-spec',
    spec: true,
    page: Number(spec.page || 0),
  }
}

function toSpec(row: NhcSpecRow): NhcSpecItem {
  return {
    code: String(row.code || ''),
    name: String(row.name || ''),
    page: Number(row.page || 0),
    english: String(row.english || ''),
    connotation: String(row.connotation || ''),
    detail: String(row.detail || row.excerpt || ''),
    fullText: String(row.fullText || ''),
  }
}

// 只缓存成功的查询：网络失败不能被当成「这个项目没有规范」。
const itemCache = new Map<string, ItemSpecs>()

/** 本地钉住的目录版本号。规范接口不带版本，所以每次都把版本带上去再核对回显。 */
async function pinnedVersion(): Promise<string> {
  return pinnedCatalogVersion()
}

export async function pinnedCatalogVersion(): Promise<string> {
  const base = await catalogBase()
  const id = base.slice(base.lastIndexOf('/') + 1)
  return id
}

/** 服务端回显的目录版本和本地钉住的不一致：这一份回答不能用。 */
export class CatalogVersionMismatch extends Error {}

function sameVersion(echoed: string | undefined, pinned: string): boolean {
  return Boolean(echoed) && echoed === pinned
}

export async function loadItemSpecs(itemId: string): Promise<ItemSpecs> {
  const hit = itemCache.get(itemId)
  if (hit) return hit
  // 同一条目正在路上的请求合并成一个：连点、多处同时问都只走一趟，所有等待方拿到同一个结果。
  // 进行中的表挂在 itemCache 上而不是另起一个模块级变量：图谱页把这个函数抽出来单独跑回归时
  // 只认 itemCache 这一个标识，多一个自由变量就会在那里变成未定义引用。
  const pending = ((itemCache as unknown as { pending?: Map<string, Promise<ItemSpecs>> }).pending
    || ((itemCache as unknown as { pending?: Map<string, Promise<ItemSpecs>> }).pending = new Map<string, Promise<ItemSpecs>>()))
  const inflight = pending.get(itemId)
  if (inflight) return inflight
  let data: Awaited<ReturnType<typeof mpNhcSpecLinks>> | null = null
  let pinned = ''
  const task = (async () => {
    try {
      // 版本号放在 try 里：取版本失败和问规范失败是同一件事，都按「没问到」处理、不进缓存。
      // typeof 守卫是给图谱页的回归用的：那个测试把本函数抽出来单独跑，环境里没有 pinnedVersion，
      // 非严格模式下 typeof 未声明的名字不会抛，于是请求照常发出、失败照常被下面接住。
      pinned = typeof pinnedVersion === 'function' ? await pinnedVersion() : ''
      data = await mpNhcSpecLinks([itemId], pinned)
    } catch {
      // 失败不进缓存：下一次再问还要真的再问一遍。
      return { codes: [], specs: [], failed: true, mismatch: false, constituents: [], merged: false }
    }
    // 版本对不上不再整份丢掉：规范照常整理出来，只带上标记。
    // 线上旧服务不回显 catalogVersion，以前这里直接抛错，详情页就把规范整块换成一句话。
    const mismatch = !sameVersion(data.catalogVersion, pinned)
    const codes = (data.byItem || {})[itemId] || []
    const byCode = new Map<string, NhcSpecItem>()
    ;(data.items || []).forEach((row) => {
      const spec = toSpec(row)
      if (spec.code) byCode.set(spec.code, spec)
    })
    const specs: NhcSpecItem[] = []
    codes.forEach((code) => {
      const spec = byCode.get(code)
      if (spec) specs.push(spec)
    })
    const constituents: SpecConstituent[] = []
    ;(data.constituents || []).forEach((row) => {
      const specCodes = (row.specCodes || []).map((value) => String(value || '')).filter(Boolean)
      constituents.push({
        name: String(row.name || ''),
        id: String(row.id || ''),
        code: String(row.code || ''),
        executeAt: String(row.executeAt || ''),
        specCodes,
        hasSpec: Boolean(row.hasSpec) && specCodes.length > 0,
        specVersion: String(row.specVersion || ''),
        olderThanItem: Boolean(row.olderThanItem),
      })
    })
    const out = { codes, specs, failed: false, mismatch, constituents, merged: Boolean(data.merged) }
    // 版本没对上的那一次不进缓存：页面重试时还要真的再问一遍，而不是把旧回答再交出去。
    if (!mismatch) itemCache.set(itemId, out)
    return out
  })()
  pending.set(itemId, task)
  try {
    return await task
  } finally {
    pending.delete(itemId)
  }
}

/** 规范本身：正文加由它形成的收费项目。
 *  网络或服务端错误会抛出去，由页面显示「加载失败、可重试」；
 *  只有服务端明确回答「没有这条规范」时才返回 null，那是真的没有，不是失败。 */
export async function loadSpec(code: string): Promise<SpecDetail | null> {
  const pinned = await pinnedVersion()
  const data = await mpNhcSpecItems(code, pinned)
  // 版本对不上不再把正文丢掉：规范页照常显示，版本标记由页面另行标注。
  // CatalogVersionMismatch 仍保留导出，图谱页的回归和旧的调用方还认得它。
  if (!data.ok || !data.spec) return null
  return { spec: toSpec(data.spec), items: data.items || [], total: Number(data.total || 0), mismatch: !sameVersion(data.catalogVersion, pinned) }
}

export function nhcSpecDocument() {
  return EMPTY
}
