/**
 * AI 解读的展示规则。
 *
 * 服务端给的每句都带证据编号，这里原样保留，包括价格、支付类别和日期：
 * 那三样现在同样逐字引用目录原文，藏起来反而把核对过的内容丢掉。
 * 只有完全没绑证据的句子不显示，并且记下来告诉调用方有句子被隐藏。
 */

import type { AiBlock, AiInterpretation } from './api'

export type VisibleStatement = { text: string; evidenceIds: string[] }
export type VisibleBlock = { title: string; statements: VisibleStatement[]; dropped: boolean }

/** 证据为空的句子整段丢掉，并记下来告诉调用方有句子被隐藏。 */
export function visibleBlocks(doc: AiInterpretation | null): { blocks: VisibleBlock[]; hidden: boolean } {
  const blocks: VisibleBlock[] = []
  let hidden = false
  if (!doc) return { blocks, hidden }
  ;(doc.blocks || []).forEach((block: AiBlock) => {
    const kept: VisibleStatement[] = []
    let dropped = false
    ;(block.statements || []).forEach((statement) => {
      const evids = statement.evidenceIds || []
      if (!evids.length) {
        dropped = true
        hidden = true
        return
      }
      kept.push({ text: statement.text, evidenceIds: evids })
    })
    if (kept.length) blocks.push({ title: block.title, statements: kept, dropped })
  })
  return { blocks, hidden }
}

/** 还没有可显示内容的状态。 */
export function isPending(state: string): boolean {
  return state === 'queued' || state === 'running' || state === ''
}
