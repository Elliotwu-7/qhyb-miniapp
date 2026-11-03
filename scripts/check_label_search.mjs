import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { ref } from 'vue'
const requests=[]
const module={exports:{}}
const code=ts.transpileModule(readFileSync(new URL('../src/lib/label-search.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
vm.runInNewContext(code,{module,exports:module.exports,require:name=>name==='vue'?{ref}:{mpDrugLabelSearch:(q,offset)=>new Promise((resolve,reject)=>requests.push({q,offset,resolve,reject}))}})
const search=module.exports.createLabelSearch()
const product=id=>({id:id.repeat(24),name:'测试片',company:'厂家',approval:'文号',strength:'规格',brand:''})
const response=(items,total=items.length,offset=0)=>({results:items,total,offset})
let first=search.refresh('旧词');let second=search.refresh('新词')
requests[1].resolve(response([product('b')],3));await second
requests[0].resolve(response([product('a')]));await first
assert.equal(search.rows.value[0].id,product('b').id)
console.log('PASS unified search accepts only the latest query')
const more=search.more();await search.more()
assert.equal(requests.length,3);assert.equal(requests[2].offset,1)
requests[2].resolve(response([product('b'),product('c')],3,1));await more
assert.equal(search.rows.value.length,2)
console.log('PASS pagination locks pending pages and removes duplicate product IDs')
first=search.refresh('失败');requests[3].reject(Error('offline'));await first
assert(search.failed.value);assert.equal(search.rows.value.length,0)
second=search.retry();requests[4].resolve(response([product('d')]));await second
assert.equal(search.failed.value,false);assert.equal(search.rows.value.length,1)
console.log('PASS outages remain distinct from empty results and can be retried')
first=search.refresh('清空');search.clear();requests[5].resolve(response([product('a')]));await first
assert.equal(search.rows.value.length,0);assert.equal(search.total.value,0);assert.equal(search.pending.value,false)
console.log('PASS clearing or leaving a scope invalidates in-flight responses')
first=search.refresh('坏数据');requests[6].resolve(response([{id:'broken'}]));await first
assert(search.failed.value);assert.equal(search.rows.value.length,0)
console.log('PASS malformed product search payloads are rejected')
