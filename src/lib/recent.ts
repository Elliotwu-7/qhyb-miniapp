/**
 * 最近浏览的条目。搜索历史（history.ts）记的是查询词，这里记的是打开过的条目，
 * 关联浏览页在没有指定条目时用它，而不是替用户挑一个热门条目。
 */

export type RecentEntry = { id: string; name: string; at: number }

const RECENT_KEY = 'qhyb.recent.v1'
const MAX_RECENT = 8

export function loadRecent(): RecentEntry[] {
  // 声明在 try 外面：块里的 const 降级成 ES5 时会提升成 var，见 README
  let raw: unknown
  let parsed: unknown
  try {
    raw = uni.getStorageSync(RECENT_KEY)
    parsed = typeof raw === 'string' ? (JSON.parse(raw) as RecentEntry[]) : raw
    return Array.isArray(parsed) ? parsed.filter((row) => row && row.id && row.name) : []
  } catch {
    return []
  }
}

function save(next: RecentEntry[]) {
  uni.setStorageSync(RECENT_KEY, next)
  return next
}

export function pushRecent(id: string, name: string): RecentEntry[] {
  const ident = id.trim()
  const label = name.trim()
  if (!ident || !label) return loadRecent()
  return save([{ id: ident, name: label, at: Date.now() }, ...loadRecent().filter((row) => row.id !== ident)].slice(0, MAX_RECENT))
}
