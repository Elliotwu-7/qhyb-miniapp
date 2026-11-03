import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { browserTest, sleep, SESSION, installLoginStub } from './h5env.mjs'
const api='https://qhyb.lynkco.site/api/drug-labels/'
const lookup=await (await fetch(api+'search?q=H19990280')).json()
assert.equal(lookup.total,1)
const hit=lookup.results[0]
const product=(await (await fetch(api+'product?id='+hit.id)).json()).product
let fail=false;let slow=false;let delayCatalog=true;let count=0
const check=(name,ok=true) => {assert.ok(ok,name);console.log('PASS',name);count++}
await browserTest({root:'G:/qhyb-miniapp/dist/build/h5',width:375,height:900},async b => {
  b.on('Fetch.requestPaused',async ({requestId,request}) => {
    const url=new URL(request.url)
    const headers=[{name:'content-type',value:'application/json'},{name:'access-control-allow-origin',value:'*'},{name:'access-control-allow-headers',value:'*'}]
    const fulfill=(data,status=200) => b.send('Fetch.fulfillRequest',{requestId,responseCode:status,responseHeaders:headers,body:Buffer.from(JSON.stringify(data)).toString('base64')})
    try {
      if(request.method==='OPTIONS'){await fulfill({},204);return}
      if(delayCatalog && /\/(?:catalog|data)\//.test(url.pathname))await sleep(1800)
      if(url.pathname.startsWith('/api/mp/')){await fulfill(SESSION);return}
      if(url.pathname==='/api/content/translate'){
        const body=JSON.parse(request.postData)
        await fulfill({ok:true,language:body.language,translations:body.texts});return
      }
      if(url.pathname.startsWith('/api/drug-labels/')){
        if(fail && url.pathname.endsWith('/search')){await fulfill({ok:false,error:'Test unavailable'},503);return}
        if(slow && url.searchParams.get('q')==='阿司匹林')await sleep(1500)
        const response=await fetch(request.url);await fulfill(await response.json(),response.status);return
      }
      // The test origin is localhost; proxy the real pinned catalog with CORS.
      // Production H5 shares its origin, and WeChat requests do not use CORS.
      const response=await fetch(request.url,{signal:AbortSignal.timeout(25000)})
      await b.send('Fetch.fulfillRequest',{requestId,responseCode:response.status,responseHeaders:[...headers.filter(h=>h.name!=='content-type'),{name:'content-type',value:response.headers.get('content-type')||'application/octet-stream'}],body:Buffer.from(await response.arrayBuffer()).toString('base64')})
    }catch(error){await fulfill({ok:false,error:String(error)},503).catch(()=>{})}
  })
  await b.send('Fetch.enable',{patterns:[{urlPattern:'https://qhyb.lynkco.site/*'}]})
  await installLoginStub({send:b.send})
  await b.send('Emulation.setDeviceMetricsOverride',{width:375,height:900,deviceScaleFactor:1,mobile:false})
  let visit=0
  const go=async path=>{await b.send('Page.navigate',{url:`${b.origin}/?labels=${++visit}#${path}`});await sleep(200)}
  const submit=async text=>{
    await b.eval(`(()=>{const input=document.querySelector('.search-input input')||document.querySelector('input.search-input');input.value=${JSON.stringify(text)};input.dispatchEvent(new Event('input',{bubbles:true}))})()`)
    await sleep(150)
    await b.eval(`document.querySelector('.search-submit').click()`)
  }
  await go('/pages/index/index')
  await b.waitFor(`!!document.querySelector('.search-submit')`)
  check('首页移除药典与独立说明书入口',!await b.eval(`!!document.querySelector('.pharma-entry,.label-library-entry')`))
  await b.waitFor(`!!document.querySelector('.load-status')`)
  check('加载改为轻量状态提示，移除横向进度条',!await b.eval(`!!document.querySelector('.load-track,.load-fill')`))
  await writeFile('G:/QYB/tmp/miniapp-loading-h5.png',Buffer.from((await b.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  delayCatalog=false
  await go('/pages/index/index?scope=drug&q=H19990280')
  await b.waitFor(`document.querySelectorAll('.label-result').length===1`)
  check('原有药品搜索按批准文号查到产品',await b.eval(`document.querySelector('.label-result').innerText.includes(${JSON.stringify(hit.company)})`))
  await writeFile('G:/QYB/tmp/miniapp-unified-drug-search-h5.png',Buffer.from((await b.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await b.eval(`document.querySelector('.label-result').click()`)
  await b.waitFor(`!!document.querySelector('.source-product')`)
  const body=await b.eval(`document.querySelector('.source-product').innerText`)
  for(const [key,values] of Object.entries(product.fields)){
    if(['通用名称','生产企业','批准文号','规格'].includes(key))continue
    const text=values.filter(v=>v.trim()).join('\n\n')
    if(text)assert(body.includes(text),key+' preserved')
  }
  check('产品页自动打开对应原文，完整字段未截断')
  check('原文保留厂家、规格及批准文号',body.includes(hit.approval) && body.includes(hit.company))
  check('375px 原文页面无横向溢出',await b.eval(`document.documentElement.scrollWidth<=innerWidth+1`))
  await writeFile('G:/QYB/tmp/miniapp-label-product-h5.png',Buffer.from((await b.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
  await go('/pages/index/index?scope=drug&q='+encodeURIComponent('阿司匹林'))
  await b.waitFor(`document.querySelectorAll('.label-result').length===20`)
  try {await b.waitFor(`document.querySelectorAll('.result-card.is-drug').length>0`,30000)} catch(error){
    console.log('Page diagnostic:',await b.eval(`document.body.innerText.slice(0,2400)`))
    await writeFile('G:/QYB/tmp/miniapp-search-labels-h5-error.png',Buffer.from((await b.send('Page.captureScreenshot',{format:'png'})).data,'base64'))
    throw error
  }
  check('原有目录药品与全库说明书在同一结果列表展示')
  await b.eval(`[...document.querySelectorAll('button.yb-btn,uni-button.yb-btn')].find(e=>e.innerText.includes('更多')).click()`)
  await b.waitFor(`document.querySelectorAll('.label-result').length===40`)
  check('统一结果列表分页追加产品')
  slow=true
  await submit('阿司匹林');await sleep(50);await submit('H19990280')
  await b.waitFor(`document.querySelectorAll('.label-result').length===1`);await sleep(1800)
  check('晚返回的搜索响应不会覆盖新结果',await b.eval(`document.querySelectorAll('.label-result').length===1 && document.querySelector('.label-result').innerText.includes('H19990280')`))
  slow=false;fail=true;await submit('感冒')
  await b.waitFor(`!!document.querySelector('.label-search-error .yb-btn')`)
  check('查询失败明确提示并保留重试入口')
  fail=false;await b.eval(`document.querySelector('.label-search-error .yb-btn').click()`)
  await b.waitFor(`document.querySelectorAll('.label-result').length===20`)
  check('重试恢复查询结果')
  await submit('不存在的药品xyz987')
  try {await b.waitFor(`[...document.querySelectorAll('.muted.pad')].some(e=>e.innerText.includes('不存在'))`,30000)} catch(error){console.log('Empty-query diagnostic:',await b.eval(`document.body.innerText.slice(0,1800)`));throw error}
  check('无结果与网络失败分别显示',!await b.eval(`!!document.querySelector('.label-search-error')`))
  await go('/pages/label/label?drug=xiyao-220&name='+encodeURIComponent('阿司匹林'))
  await b.waitFor(`!!document.querySelector('.product-sources')`)
  check('已有目录药品仍可打开合并后的产品资料',await b.eval(`document.querySelector('.source-muted')?.innerText.includes('份产品归档')`))
  await go('/pages/label/label?product=invalid')
  await b.waitFor(`!!document.querySelector('.label-hint .yb-btn')`)
  check('非法说明书深链可恢复，无白屏')
  assert.deepEqual(b.errors,[])
  check('全部说明书流程无未捕获异常')
})
console.log(`${count}/${count} passed`)
