import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const source=readFileSync(new URL('../src/lib/drug-labels.ts',import.meta.url),'utf8')
const typesSource=readFileSync(new URL('../src/lib/labelSourceTypes.ts',import.meta.url),'utf8')
const transpile=text=>ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
const types={exports:{}};vm.runInNewContext(transpile(typesSource),{module:types,exports:types.exports})
const ref=(id,match='same_name')=>({id:id.repeat(24),name:'测试片',company:'厂家',approval:'国药准字1',strength:'5mg',match})
const cde=[{name:'既有批准适应症'}]
let old={info:{products:[ref('a','different_name')],cde}};let extra=[ref('a'),ref('b')];let oldFail=false;let newFail=false
const module={exports:{}}
vm.runInNewContext(transpile(source),{module,exports:module.exports,require:name=>({
  './api':{mpDrugLabelNames:async()=>{if(newFail)throw Error('offline');return {products:extra}}},
  './data':{fetchDrugLabels:async()=>{if(oldFail)throw Error('offline');return {test:old}},unpackLabel:row=>({info:{products:row.products,cde:row.cde}})},
  './labelSourceTypes':types.exports,
}[name])})
const merge=module.exports.mergedDrugLabel
let result=await merge('test','测试片')
assert.equal(result.label.info.products.length,2)
assert.equal(result.label.info.products[0].match,'different_name')
assert.equal(result.label.info.cde,cde)
assert.equal(old.info.products.length,1)
assert.equal(result.partial,false)
console.log('PASS stable ID union, name distinction, CDE preservation and no mutation')
extra=[{id:'malformed'}];result=await merge('test','测试片')
assert.equal(result.label.info.products.length,1);assert(result.partial)
console.log('PASS malformed library responses keep existing records available')
extra=[ref('b')];oldFail=true;result=await merge('test','测试片')
assert.equal(result.label.info.products[0].id,ref('b').id);assert(result.partial)
newFail=true;await assert.rejects(merge('test','测试片'))
console.log('PASS one-source fallback and complete outage error')
