// Render every registered page at phone widths. API reads are proxied with CORS;
// authentication, votes and feedback stay inside this harness.
import { mkdir, writeFile } from 'node:fs/promises'
import { browserTest, installLoginStub, SESSION, sleep } from './h5env.mjs'
import assert from 'node:assert/strict'

const output = process.env.AUDIT_OUTPUT || 'G:/QYB/tmp/page-layout-audit'
const accessibility = !!process.env.AUDIT_ACCESSIBILITY
await mkdir(output, { recursive: true })
const cache = new Map()
const reports = []
const routes = [
  ['home', '/pages/index/index', '.hero-meta'],
  ['search', '/pages/index/index?q=阿司匹林&scope=drug', '.result-card.is-drug'],
  ['me', '/pages/me/me', '.member-card'],
  ['register', '/pages/register/register', '.login-form'],
  ['about', '/pages/about/about', '.surface'],
  ['detail', '/pages/detail/detail?id=reform%3A013106000020000', '.drawer-head'],
  ['label', '/pages/label/label?drug=xiyao-220&name=阿司匹林', '.product-sources'],
  ['guide', '/pages/guide/guide?id=reform%3A013106000020000', '.guide-sheet'],
  ['spec', '/pages/spec/spec?code=HHL6U303', '.spec-title'],
  ['graph', '/pages/graph/graph', '.graph-canvas'],
  ['ref', '/pages/ref/ref', '.ref-card'],
  ['relations', '/pages/relations/relations', '.rel-input'],
  ['pharmacopoeia', '/pages/pharmacopoeia/pharmacopoeia?q=阿司匹林', '.pharma-card'],
]
await browserTest({ width: 375, height: 900 }, async b => {
  let guest = false
  b.on('Fetch.requestPaused', async ({ requestId, request }) => {
    const url = new URL(request.url)
    const headers = [{ name: 'access-control-allow-origin', value: '*' }, { name: 'access-control-allow-headers', value: '*' }, { name: 'content-type', value: 'application/json' }]
    const fulfill = (body, code = 200, type = 'application/json') => b.send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: headers.map(h => h.name === 'content-type' ? { ...h, value: type } : h), body: Buffer.from(body).toString('base64') })
    try {
      if (request.method === 'OPTIONS') { await fulfill('', 204); return }
      if (url.pathname.startsWith('/api/mp/')) { await fulfill(JSON.stringify(guest ? { ...SESSION, registered: false, nickname: '' } : { ...SESSION, quota: { ...SESSION.quota, limitsEnabled: false } })); return }
      if (url.pathname === '/api/content/translate') { const data = JSON.parse(request.postData); await fulfill(JSON.stringify({ ok: true, language: data.language, translations: data.texts })); return }
      if (request.method !== 'GET') { await fulfill(JSON.stringify({ ok: true, up: 1, down: 0, mine: 'up' })); return }
      if (!cache.has(request.url)) cache.set(request.url, fetch(request.url, { signal: AbortSignal.timeout(30000) }).then(async res => ({ code: res.status, type: res.headers.get('content-type') || 'application/octet-stream', body: Buffer.from(await res.arrayBuffer()) })))
      const data = await cache.get(request.url)
      await fulfill(data.body, data.code, data.type)
    } catch (error) { await fulfill(JSON.stringify({ ok: false, error: String(error) }), 503).catch(() => {}) }
  })
  await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://qhyb.lynkco.site/*' }] })
  await installLoginStub({ send: b.send })
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `new PerformanceObserver(list=>{window.__longTasks=(window.__longTasks||[]).concat(list.getEntries().map(e=>Math.round(e.duration)))}).observe({type:'longtask',buffered:true})` })
  let visit = 0
  const waitStable = async (expression, timeout = 30000) => {
    const until = Date.now() + timeout
    while (Date.now() < until) {
      try { if (await b.eval(expression)) return } catch (error) {
        if (!/navigated|context|closed/i.test(String(error))) throw error
      }
      await sleep(100)
    }
    throw new Error('Not ready: ' + expression)
  }
  const configurations = accessibility ? [['zh', 375, false, 900], ['en', 375, true, 900]] : process.env.AUDIT_RESPONSIVE ? [['zh', 884, false, 900], ['en', 1440, false, 1000]] : process.env.AUDIT_LANDSCAPE ? [['en', 667, false, 375]] : [['zh', 320, false, 900], ['en', 375, false, 900], ['bo', 430, true, 900]]
  for (const [locale, width, dark, height] of configurations) {
    const localeScript = await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('qhyb.locale',JSON.stringify({type:'string',data:${JSON.stringify(locale)}}))` })
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: accessibility ? 'reduce' : 'no-preference' }] })
    for (const [name, path, ready] of routes) {
      guest = name === 'register'
      await b.send('Page.navigate', { url: `${b.origin}/?audit=${++visit}#${path}` })
      await sleep(150)
      await waitStable(`!!document.querySelector('.yb-page,.rel-page')`)
      let failure = ''
      try { await waitStable(`!!document.querySelector(${JSON.stringify(ready)})`, 45000) } catch (error) { failure = String(error) }
      if (dark) await b.eval(`document.querySelector('.yb-page,.rel-page').classList.add('theme-dark')`)
      // Browser text enlargement is a layout stress test; native system font
      // scaling still needs a physical-device check.
      if (accessibility) await b.eval(`(() => {
        const nodes=[...document.querySelectorAll('.yb-page,.yb-page *')];
        const sizes=nodes.map(e=>parseFloat(getComputedStyle(e).fontSize));
        nodes.forEach((e,i)=>e.style.fontSize=(sizes[i]*1.3)+'px');
      })()`)
      await sleep(500)
      const report = await b.eval(`(() => {
        const root=document.querySelector('.yb-page,.rel-page');
        const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'};
        const elements=[...root.querySelectorAll('*')].filter(visible);
        const describe=e=>{const r=e.getBoundingClientRect();return {tag:e.tagName,cls:e.className,text:(e.innerText||'').slice(0,70),x:Math.round(r.x),w:Math.round(r.width),h:Math.round(r.height)}};
        return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,text:root.innerText.slice(0,300),nodes:elements.length,
          overflow:elements.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+2||r.left< -2}).slice(0,12).map(describe),
          small:elements.filter(e=>e.matches('.yb-btn,.react-btn,.search-submit,.search-clear,.scope-tab,.rel-hit,.chip-x,.graph-tool,.back-home,.history-more,.spec-action,.spec-more,.graph-more,.site-link,.privacy-link,.account-row .link')&&e.getBoundingClientRect().height<43).map(describe),
          animations:elements.filter(e=>getComputedStyle(e).animationName!=='none').map(describe),
          longTasks:window.__longTasks||[],home:!!root.querySelector('.back-home')}
      })()`)
      reports.push({ name, locale, dark, ...report, failure })
      await writeFile(`${output}/report.json`, JSON.stringify({ reports, errors: b.errors }, null, 2))
      console.log(JSON.stringify({ name, locale, overflow: report.overflow.length, small: report.small.length, failure, longTasks: report.longTasks }))
      await writeFile(`${output}/${locale}-${name}.png`, Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    }
    await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: localeScript.identifier })
  }
  await writeFile(`${output}/report.json`, JSON.stringify({ reports, errors: b.errors }, null, 2))
  assert.deepEqual(reports.filter(report => report.failure || report.overflow.length || report.small.length), [], 'Every page must load, fit and expose usable controls')
  assert.deepEqual(b.errors, [])
  if (accessibility) assert.deepEqual(reports.filter(report=>report.animations.length), [], 'Reduced motion disables decorative CSS animations')
  console.log(`${reports.length}/${reports.length} page and language layouts passed`)
})
