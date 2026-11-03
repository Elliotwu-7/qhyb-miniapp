import { mpDrugLabelNames } from './api'
import { fetchDrugLabels, unpackLabel, type DrugLabel } from './data'
import { unpackSources } from './labelSourceTypes'

/** Keep product identities and CDE records; never combine medical paragraphs. */
export async function mergedDrugLabel(id: string, name: string): Promise<{label: DrugLabel | null; partial: boolean}> {
  const catalog=fetchDrugLabels([id])
  const library=(async()=>{
    const key=name || (await catalog)[id]?.source || ''
    if (!key) return undefined
    const data=await mpDrugLabelNames(key)
    return unpackSources({schema:2,products:data.products,cde:[]})
  })()
  const results = await Promise.allSettled([
    catalog,
    library,
  ])
  const old = results[0].status === 'fulfilled' ? results[0].value[id] || null : null
  const extra = results[1].status === 'fulfilled' ? results[1].value : undefined
  const products = old?.info?.products.slice() || []
  const seen = new Set(products.map((p) => p.id))
  ;(extra?.products || []).forEach((p) => {
    if (seen.has(p.id)) return
    seen.add(p.id);products.push(p)
  })
  const cde = old?.info?.cde || []
  const label = products.length || cde.length
    ? unpackLabel({schema:2,t:'A',name:name || old?.source || '',products,cde})
    : old
  if (results.every((result) => result.status === 'rejected')) throw new Error('Label sources unavailable')
  return {label, partial: results.some((result) => result.status === 'rejected')}
}
