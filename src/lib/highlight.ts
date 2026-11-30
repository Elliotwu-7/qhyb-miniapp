import type { SearchItem } from './types'

export type TextSegment = { text: string; hit: boolean }

/**
 * 把文本按搜索词切成普通/高亮片段，供小程序 <text> 安全渲染（不用 rich-text/v-html）。
 * 大小写不敏感；未命中时返回单段原文本。
 */
export function splitHighlight(text: string, query: string): TextSegment[] {
  const raw = String(text || '')
  const needle = String(query || '').trim()
  if (!raw || !needle || needle.length > raw.length) {
    return raw ? [{ text: raw, hit: false }] : []
  }
  const lower = raw.toLowerCase()
  const qLower = needle.toLowerCase()
  const segments: TextSegment[] = []
  let cursor = 0
  let hits = 0
  let idx = lower.indexOf(qLower, cursor)
  while (idx >= 0 && hits < 8) {
    if (idx > cursor) segments.push({ text: raw.slice(cursor, idx), hit: false })
    segments.push({ text: raw.slice(idx, idx + qLower.length), hit: true })
    cursor = idx + qLower.length
    hits += 1
    idx = lower.indexOf(qLower, cursor)
  }
  if (cursor < raw.length) segments.push({ text: raw.slice(cursor), hit: false })
  return segments.length ? segments : [{ text: raw, hit: false }]
}

/**
 * 标题和编码没直接包含查询词，但别名/整合原项命中时，返回最贴合的那一条原项名，
 * 让用户一眼看懂「为什么搜旧名字会出这条整合新项目」（例如 25 号文检验整合）。
 */
export function matchedAliasHint(item: SearchItem, query: string): string {
  const q = String(query || '').trim().toLowerCase()
  if (!q || q.length < 2) return ''
  const name = String(item.name || '').toLowerCase()
  const code = String(item.code || '').toLowerCase()
  if (name.includes(q) || code.includes(q)) return ''
  const pool = item.mergeFrom && item.mergeFrom.length ? item.mergeFrom : item.aliases || []
  let found = ''
  pool.some((alias) => {
    if (String(alias || '').toLowerCase().includes(q)) {
      found = alias
      return true
    }
    return false
  })
  return found
}
