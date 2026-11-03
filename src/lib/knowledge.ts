/**
 * 通用关联的展示规则。服务端按目录版本回答，这里只做筛选、分组和画图时的上限，
 * 不补任何服务端没有给的关系。
 */

import type { KnowledgeRelation } from './api'

export const RELATION_TYPES = ['source_mention', 'spec_correspondence', 'succession', 'audit_constraint', 'same_class'] as const
export type RelationType = (typeof RELATION_TYPES)[number]

/** 筛选条上的一组对应哪些关系类型。 */
export const FILTER_TYPES: Record<string, RelationType[]> = {
  all: [...RELATION_TYPES],
  spec: ['spec_correspondence'],
  succession: ['succession'],
  drug: ['source_mention'],
  consumable: ['source_mention'],
  audit: ['audit_constraint'],
  class: ['same_class'],
}

export const FILTER_KEYS = ['all', 'spec', 'succession', 'drug', 'consumable', 'audit', 'class'] as const

/** 依据筛选。原文依据是明确对应和原文提及，推断参考是规则推断和模型候选。 */
export const BASIS_GROUPS: Record<string, string[]> = {
  all: [],
  source: ['explicit_mapping', 'source_mention'],
  inferred: ['rule_inferred', 'ai_candidate'],
}

export type RelationGroup = { type: string; rows: KnowledgeRelation[] }

/** 按类型分组，组内保持服务端给的顺序。 */
export function groupRelations(rows: KnowledgeRelation[]): RelationGroup[] {
  const order: string[] = []
  const byType = new Map<string, KnowledgeRelation[]>()
  rows.forEach((row) => {
    const bucket = byType.get(row.type)
    if (bucket) bucket.push(row)
    else {
      byType.set(row.type, [row])
      order.push(row.type)
    }
  })
  return order.map((type) => ({ type, rows: byType.get(type) || [] }))
}

export function applyFilters(rows: KnowledgeRelation[], typeFilter: string, basisFilter: string): KnowledgeRelation[] {
  const types = FILTER_TYPES[typeFilter] || FILTER_TYPES.all
  const bases = BASIS_GROUPS[basisFilter] || []
  return rows.filter((row) => types.indexOf(row.type as RelationType) >= 0 && (bases.length === 0 || bases.indexOf(row.basis) >= 0))
}

/** 图上一跳最多画这么多邻居。手机 6，桌面 10；其余留在列表里。 */
export function graphCap(wide: boolean): number {
  return wide ? 10 : 6
}

/**
 * 以 center 为中心取一跳邻居。第二跳只有 expand 为真时才加，
 * 并且只从第一跳里度数最高的那一个节点向外扩。
 */
export function graphSubset(rows: KnowledgeRelation[], center: string, cap: number, expand: boolean): { shown: KnowledgeRelation[]; total: number } {
  const first = rows.filter((row) => row.fromId === center || row.toId === center)
  const drawn = first.slice(0, cap)
  if (!expand || !drawn.length) return { shown: drawn, total: first.length }
  const counts = new Map<string, number>()
  drawn.forEach((row) => {
    const other = row.fromId === center ? row.toId : row.fromId
    counts.set(other, (counts.get(other) || 0) + 1)
  })
  let best = ''
  let bestCount = 0
  counts.forEach((count, id) => {
    if (count > bestCount) {
      best = id
      bestCount = count
    }
  })
  const firstSet = new Set(first)
  const second = rows.filter((row) => !firstSet.has(row) && (row.fromId === best || row.toId === best))
  return { shown: drawn.concat(second.slice(0, cap)), total: first.length }
}

/** 一条关系里不是 center 的那一端。两端都不是时返回空串。 */
export function otherEnd(row: KnowledgeRelation, center: string): string {
  if (row.fromId === center) return row.toId
  if (row.toId === center) return row.fromId
  return ''
}
