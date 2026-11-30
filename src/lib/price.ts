import { catalogDate, isEffectivelyStopped, isFutureCatalogDate } from './status'
import { t } from './i18n'
import type { PriceEvent, SearchItem } from './types'

const MARKET_RE = /市场调节|自行定价/
const MILEAGE_RE = /按里程计|里程费用/
const BLOOD_RE = /参照血站|血液中心/
const PRIMARY_RE = /限基层|乡镇卫生院|社区卫生服务/
const BLANK = new Set(['', '—', '-', '–', '−', '/', 'none', 'null', 'None', '无'])

export type PriceKind = 'money' | 'market' | 'none' | 'note'
export type PriceShow = { kind: PriceKind; text: string }

export function isBlank(raw: string) {
  return BLANK.has((raw || '').trim())
}

export function showPrice(raw: string, note = ''): PriceShow {
  const v = (raw || '').trim()
  if (MARKET_RE.test(v) || (isBlank(v) && MARKET_RE.test(note))) {
    return { kind: 'market', text: t('price.market') }
  }
  if (v === '按里程计' || (isBlank(v) && MILEAGE_RE.test(note))) {
    return { kind: 'note', text: t('price.mileage') }
  }
  if (v === '参照血站价' || (isBlank(v) && BLOOD_RE.test(note))) {
    return { kind: 'note', text: t('price.blood') }
  }
  if (v === '限基层机构' || (isBlank(v) && PRIMARY_RE.test(note))) {
    return { kind: 'note', text: t('price.primary') }
  }
  if (isBlank(v)) return { kind: 'none', text: '/' }
  return { kind: 'money', text: v }
}

export function drawerPrice(raw: string, note = '') {
  const show = showPrice(raw, note)
  if (show.kind === 'money') return t('price.yuan', { value: show.text })
  if (show.kind === 'market' || show.kind === 'note') return show.text
  return t('price.none')
}

export function levelLabel(level: string) {
  if (level === 'L2') return t('price.level2')
  if (level === 'L1') return t('price.level1')
  return t('price.level3')
}

export function priceText(raw: string, note = '') {
  return showPrice(raw, note).text
}

export type HistoryKind = 'future' | 'now' | 'dead'
export type HistoryRow = PriceEvent & { kind: HistoryKind; refId?: string }

export function isStopEvent(event: string) {
  return event.includes('停用') || event.includes('不可再收费')
}

export function isOldEvent(event: string) {
  return event.startsWith('原') || event.includes('停用前') || event.includes('修订前')
}

export function historyStamp(at: string): number {
  const d = catalogDate(at)
  return d ? d.getTime() : 0
}

export function sortHistory<T extends { at: string; event: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const da = historyStamp(a.at)
    const db = historyStamp(b.at)
    if (db !== da) return db - da
    const ao = a.event.startsWith('原') ? 1 : 0
    const bo = b.event.startsWith('原') ? 1 : 0
    if (ao !== bo) return ao - bo
    const as = /停用/.test(a.event) ? 1 : 0
    const bs = /停用/.test(b.event) ? 1 : 0
    return as - bs
  })
}

export function historyTitle(row: PriceEvent) {
  if (row.event === '现行指导价' && isFutureCatalogDate(row.at)) return t('price.upcoming')
  if (row.event === '现行指导价') return t('result.livePrice')
  return row.event
}

function currentStamp(rows: PriceEvent[]): number {
  let max = 0
  // 用 forEach 而不是 for...of：见 README 的 ES5 降级说明
  rows.forEach((row) => {
    if (isFutureCatalogDate(row.at)) return
    if (row.event.startsWith('改用')) return
    if (isStopEvent(row.event) || isOldEvent(row.event)) return
    max = Math.max(max, historyStamp(row.at))
  })
  return max
}

export function historyKind(row: PriceEvent, nowMax: number, stopped: boolean): HistoryKind {
  if (isFutureCatalogDate(row.at)) return 'future'
  if (row.event.startsWith('改用')) return 'now'
  if (stopped || isStopEvent(row.event) || isOldEvent(row.event)) return 'dead'
  const stamp = historyStamp(row.at)
  if (stamp === nowMax) return 'now'
  return 'dead'
}

export function decorateHistory(
  history: PriceEvent[],
  item: SearchItem,
  findByName?: (name: string) => SearchItem | undefined,
  findById?: (id: string) => SearchItem | undefined,
): HistoryRow[] {
  const seenRefs = new Set<string>()
  const rows: Array<PriceEvent & { refId?: string }> = history.map((row) => {
    let pay = row.payType || ''
    let refId = ''
    if (row.ref && findByName) {
      const hit = findByName(row.ref)
      if (hit) {
        refId = hit.id
        if (!pay && row.event.startsWith('原')) pay = hit.payType || ''
      }
      seenRefs.add(row.ref)
    }
    if (!pay && !row.event.startsWith('原')) pay = item.payType || ''
    return { ...row, payType: pay, refId }
  })

  // 1. 详情分片里缺主价格节点时，从条目自身补出基准价格记录
  if (!rows.length && (item.priceL3 || item.priceL2 || item.priceL1)) {
    const isStopped = isEffectivelyStopped(item)
    rows.push({
      at: isStopped ? (item.stopAt || item.executeAt || '总表') : (item.executeAt || '总表'),
      event: isStopped ? '停用前价格' : '现行指导价',
      priceL3: item.priceL3 || '',
      priceL2: item.priceL2 || '',
      priceL1: item.priceL1 || '',
      ref: '',
      payType: item.payType || item.payClass || '',
    })
  }

  // 2. 合并项目（如 25 号文检验类整合项）分片未展开原项目历史价时，从本地目录自动补齐原项目对比价格
  if (findByName && item.mergeFrom && item.mergeFrom.length) {
    item.mergeFrom.forEach((origName) => {
      if (!origName || seenRefs.has(origName)) return
      const orig = findByName(origName)
      if (!orig || (!orig.priceL3 && !orig.priceL2 && !orig.priceL1)) return
      seenRefs.add(origName)
      rows.push({
        at: orig.stopAt || (item.executeAt ? item.executeAt.replace(/起$/, '停用') : '合并前'),
        event: `原「${orig.name}」`,
        priceL3: orig.priceL3 || '',
        priceL2: orig.priceL2 || '',
        priceL1: orig.priceL1 || '',
        ref: orig.name,
        payType: orig.payType || orig.payClass || '',
        refId: orig.id,
      })
    })
  }

  // 3. 已停用/将合并项目的后继替代项目（successors）若未出现在历史中，自动补全「改用」价格记录
  if (findById && item.successors && item.successors.length) {
    item.successors.forEach((suc) => {
      if (!suc.id || seenRefs.has(suc.name)) return
      const target = findById(suc.id)
      if (!target || (!target.priceL3 && !target.priceL2 && !target.priceL1)) return
      seenRefs.add(suc.name)
      rows.push({
        at: target.executeAt || item.stopAt || '',
        event: `改用「${target.name}」`,
        priceL3: target.priceL3 || '',
        priceL2: target.priceL2 || '',
        priceL1: target.priceL1 || '',
        ref: target.name,
        payType: target.payType || target.payClass || '',
        refId: target.id,
      })
    })
  }

  const sorted = sortHistory(rows)
  const nowMax = currentStamp(sorted)
  const stopped = isEffectivelyStopped(item)
  return sorted.map((row) => ({ ...row, kind: historyKind(row, nowMax, stopped) }))
}
