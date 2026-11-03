import { ref } from 'vue'
import { mpDrugLabelSearch, type DrugLabelHit } from './api'

/** A single product stream shared by the existing All/Drug search scopes. */
export function createLabelSearch() {
  const rows=ref<DrugLabelHit[]>([]);const total=ref(0);const pending=ref(false);const failed=ref(false)
  let query='';let serial=0;let offset=0
  function clear() {serial++;query='';offset=0;rows.value=[];total.value=0;pending.value=false;failed.value=false}
  async function load(text: string,more=false) {
    let response: Awaited<ReturnType<typeof mpDrugLabelSearch>>
    let seen: Set<string>
    const next=text.trim()
    if (!next) {clear();return}
    if (more && (pending.value || offset>=total.value || next!==query)) return
    if (!more && next===query && !failed.value && (pending.value || offset>0)) return
    const run=++serial
    if (!more) {query=next;offset=0;rows.value=[];total.value=0}
    const start=offset
    pending.value=true;failed.value=false
    try {
      response=await mpDrugLabelSearch(next,start)
      if (!Array.isArray(response.results) || !Number.isInteger(response.total) || response.total<0 || response.offset!==start || response.results.some((p) => !p || !/^[a-f0-9]{24}$/.test(p.id) || ['name','company','approval','strength','brand'].some((key) => typeof p[key as keyof DrugLabelHit]!=='string'))) throw Error('Invalid product search')
      if (run!==serial) return
      seen=new Set(rows.value.map((p)=>p.id))
      rows.value=rows.value.concat(response.results.filter((p)=>{if(seen.has(p.id))return false;seen.add(p.id);return true}))
      offset=start+response.results.length
      total.value=response.results.length ? response.total : start
    } catch {if(run===serial)failed.value=true}
    finally {if(run===serial)pending.value=false}
  }
  return {rows,total,pending,failed,clear,refresh:(text:string)=>load(text),more:()=>load(query,true),retry:()=>load(query,offset>0)}
}
