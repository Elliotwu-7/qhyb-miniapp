import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const ws=new WebSocket('ws://127.0.0.1:9431')
let seq=0;let pageId;const pending=new Map();const checks=[]
ws.addEventListener('message',({data})=>{
  const message=JSON.parse(data);const task=pending.get(message.id)
  if(!task)return
  pending.delete(message.id);clearTimeout(task.timer)
  message.error?task.reject(new Error(JSON.stringify(message.error))):task.resolve(message.result)
})
function rpc(method,params={}){
  const id=String(++seq)
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Timeout '+method))},25000)
    pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}))
  })
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function elements(selector){pageId=(await rpc('App.getCurrentPage')).pageId;return (await rpc('Page.getElements',{pageId,selector})).elements}
async function textOf(elementId){const result=await rpc('Element.getDOMProperties',{pageId,elementId,names:['innerText']});return result.properties?.innerText??result.properties?.[0]??result.innerText??''}
async function waitFor(selector,word=''){
  for(let n=0;n<60;n++){
    for(const node of await elements(selector))if((await textOf(node.elementId)).includes(word))return node
    await sleep(400)
  }
  throw Error('Missing '+selector+' '+word)
}
async function go(route){await sleep(800);await rpc('App.callWxMethod',{method:'reLaunch',args:[{url:route}]});await sleep(1400)}
function check(name,ok=true){assert.ok(ok,name);checks.push(name);console.log('PASS',name)}
try{
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})})
  await rpc('App.callFunction',{functionDeclaration:'function(){require("lib/i18n.js").setLocale("zh")}',args:[]})
  await go('/pages/index/index')
  await waitFor('.search-submit')
  check('Native homepage has no separate pharmacopoeia or label entry',!(await elements('.pharma-entry,.label-library-entry')).length)
  await go('/pages/index/index?scope=drug&q=H19990280')
  await waitFor('.result-summary','药品 1')
  const hit=await waitFor('.label-result-row')
  check('Native existing Drug search finds one approval-number product',(await elements('.label-result-row')).length===1)
  await rpc('Element.tap',{pageId,elementId:hit.elementId});await sleep(1400)
  await waitFor('.label-hero-name','注射用盐酸表柔比星')
  check('Native product selection opens the matching product reader')
  await sleep(2000)
  await writeFile('G:/QYB/tmp/miniapp-labels-wechat.png',Buffer.from((await rpc('App.captureScreenshot')).data,'base64'))
  await go('/pages/index/index?scope=drug&q='+encodeURIComponent('阿司匹林'))
  await waitFor('.result-summary','药品 855')
  await waitFor('.label-result-row')
  check('Native existing catalog and full-library labels share one list',(await elements('.label-result-row')).length===20 && (await elements('.result-row')).length===23)
  await rpc('App.callWxMethod',{method:'pageScrollTo',args:[{scrollTop:100000,duration:0}]});await sleep(800)
  const more=await waitFor('.yb-btn','更多')
  await rpc('Element.tap',{pageId,elementId:more.elementId})
  for(let n=0;n<60 && (await elements('.label-result-row')).length<40;n++)await sleep(400)
  check('Native pagination appends 20 more products',(await elements('.label-result-row')).length===40)
  await go('/pages/label/label?drug=xiyao-220&name='+encodeURIComponent('阿司匹林'))
  await waitFor('.label-hero-name','阿司匹林')
  await sleep(2000)
  check('Native existing catalog label route remains accessible',!(await elements('.label-hint')).length)
  await go('/pages/label/label?product=invalid')
  await waitFor('.label-hint','重试')
  check('Native invalid deep links show recoverable errors')
  await writeFile('G:/QYB/tmp/miniapp-labels-wechat.json',JSON.stringify({checks},null,2))
}catch(error){
  await writeFile('G:/QYB/tmp/miniapp-labels-wechat-error.png',Buffer.from((await rpc('App.captureScreenshot')).data,'base64')).catch(()=>{})
  throw error
}finally{ws.close();for(const task of pending.values())clearTimeout(task.timer)}
