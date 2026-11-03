// Exercise expanded UI, not just initial route rendering. Writes are isolated.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { browserTest, installLoginStub, SESSION, sleep } from './h5env.mjs'

const output = process.env.UI_OUTPUT || 'G:/QYB/tmp/ui-operations-before'
await mkdir(output, { recursive: true })
const reports = [], checks = [], cache = new Map()
const check = (name, ok) => { checks.push({ name, ok }); console.log(ok ? 'PASS' : 'FAIL', name) }
await browserTest({ width: 375, height: 812 }, async b => {
  let guest = false
  b.on('Fetch.requestPaused', async ({ requestId, request }) => {
    const url = new URL(request.url)
    const fulfill = (body, status = 200, type = 'application/json') => b.send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: [
      { name: 'content-type', value: type }, { name: 'access-control-allow-origin', value: '*' }, { name: 'access-control-allow-headers', value: '*' },
    ], body: Buffer.from(body).toString('base64') })
    try {
      if (request.method === 'OPTIONS') return await fulfill('', 204)
      // Deliberately long evidence exercises native-style scroll containers.
      if (url.pathname === '/api/knowledge/relations') {
        const entityId = url.searchParams.get('entityId'), version = url.searchParams.get('version')
        return await fulfill(JSON.stringify({ ok: true, entityId, catalogVersion: version, schemaVersion: 1, nodes: [{ id: entityId }], relations: [{ id: 'ui-relation', fromId: entityId, toId: entityId, type: 'source_mention', basis: 'source_mention', evidenceIds: ['ui-evidence'], reviewStatus: 'pending', region: '全国', sourceVersion: version }], groups: [{ type: 'source_mention', count: 1 }], total: 1, nextCursor: '', partial: false }))
      }
      if (url.pathname === '/api/knowledge/evidence/ui-evidence') return await fulfill(JSON.stringify({ ok: true, evidence: { id: 'ui-evidence', quoteAvailable: true, quote: Array.from({ length: 300 }, (_, i) => `${i + 1}. 界面滚动验证：保留长篇依据，关闭按钮始终可见。`).join('\n'), basis: 'source_mention', scope: '界面验证', reviewStatus: 'pending', sourceHash: 'a'.repeat(64) } }))
      if (url.pathname.startsWith('/api/mp/')) return await fulfill(JSON.stringify({ ...SESSION, registered: !guest, nickname: guest ? '' : SESSION.nickname, quota: { ...SESSION.quota, limitsEnabled: false } }))
      if (url.pathname === '/api/content/translate') { const data = JSON.parse(request.postData); return await fulfill(JSON.stringify({ ok: true, language: data.language, translations: data.texts })) }
      if (request.method !== 'GET') return await fulfill(JSON.stringify({ ok: true, up: 1, down: 0, mine: 'up' }))
      if (!cache.has(request.url)) cache.set(request.url, fetch(request.url, { signal: AbortSignal.timeout(30000) }).then(async r => ({ status: r.status, type: r.headers.get('content-type'), body: Buffer.from(await r.arrayBuffer()) })))
      const r = await cache.get(request.url); await fulfill(r.body, r.status, r.type)
    } catch { await fulfill('{}', 503).catch(() => {}) }
  })
  await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://qhyb.lynkco.site/*' }] })
  await installLoginStub({ send: b.send })
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.privacyProbe={answers:[]};let sdk={onNeedPrivacyAuthorization(fn){window.privacyProbe.listener=fn},openPrivacyContract(){}};
    Object.defineProperty(window,'wx',{configurable:true,get:()=>sdk,set:value=>{Object.assign(value,sdk);sdk=value}});
    window.privacyProbe.request=()=>window.privacyProbe.listener(value=>window.privacyProbe.answers.push(value));
  ` })
  let visit = 0
  async function go(path, ready) {
    await b.send('Page.navigate', { url: `${b.origin}/?ui=${++visit}#${path}` }); await sleep(200)
    await b.waitFor(`!!document.querySelector(${JSON.stringify(ready)})`, 45000)
    await sleep(250)
  }
  const tap = selector => b.eval(`document.querySelector(${JSON.stringify(selector)}).click()`)
  const input = (selector, value) => b.eval(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));})()`)
  async function capture(name, locale, width, height, modal = '') {
    await sleep(200)
    const report = await b.eval(`(()=>{
      const root=document.querySelector(${JSON.stringify(modal || '.yb-page')});
      const visible=e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(e).visibility!=='hidden'};
      const describe=e=>{const r=e.getBoundingClientRect();return {cls:e.className,text:(e.innerText||e.value||'').slice(0,70),x:r.x,y:r.y,w:r.width,h:r.height}};
      const es=[...root.querySelectorAll('*')].filter(visible);
      const targets=es.filter(e=>e.matches('button,.hop-jump,.usage-toggle,.source-picker,.source-input,.filter-trigger,.filter-close,.filter-option,.react-send,.guide-spec,.spec-item,.graph-related-row,.ref-more,.nick-input,.ref-search,.rel-input,.search-box,.ev-head .rel-hit'));
      const body=document.querySelector('.privacy-dialog,.filter-sheet');
      const footer=document.querySelector('.privacy-actions,.filter-sheet-actions');
      return {overflow:es.filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+2||r.left< -2}).slice(0,10).map(describe),
        small:targets.filter(e=>e.getBoundingClientRect().height<43 || e.getBoundingClientRect().width<43).map(describe),
        modal:body?describe(body):null,footer:footer?describe(footer):null,
        hiddenFooter:footer?footer.getBoundingClientRect().bottom>innerHeight+1 || footer.getBoundingClientRect().top<44:false};
    })()`)
    reports.push({ name, locale, width, height, ...report })
    await writeFile(`${output}/${locale}-${width}-${name}.png`, Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
    console.log(JSON.stringify({ name, locale, width, overflow: report.overflow.length, small: report.small.length, hiddenFooter: report.hiddenFooter }))
  }
  for (const [locale, width, height] of [['zh', 320, 740], ['en', 375, 812], ['bo', 667, 375]]) {
    const langScript = await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('qhyb.locale',JSON.stringify({type:'string',data:${JSON.stringify(locale)}}))` })
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    guest = false
    await go('/pages/index/index?scope=service&q=透析', '.result-card')
    await tap('.filter-trigger'); await b.waitFor(`!!document.querySelector('.filter-sheet')`)
    await capture('filters', locale, width, height, '.filter-sheet')
    await b.eval(`document.querySelectorAll('.service-filters .filter-option')[1].click()`)
    await tap('.filter-close'); await b.waitFor(`!document.querySelector('.filter-sheet')`)
    check(`${locale} cancelling a draft leaves active filters unchanged`, await b.eval(`!document.querySelector('.filter-count')`))
    await tap('.filter-trigger'); await b.waitFor(`!!document.querySelector('.filter-sheet')`)
    check(`${locale} reopening filters discards a cancelled draft`, await b.eval(`document.querySelector('.service-filters .filter-option').classList.contains('is-on')`))
    await tap('.filter-apply'); await b.waitFor(`!document.querySelector('.filter-sheet')`)
    await tap('.react-btn.is-flag'); await b.waitFor(`!!document.querySelector('.react-text textarea')`)
    await input('.react-text textarea', '界面操作检查：不发送')
    await capture('feedback', locale, width, height)
    check(`${locale} feedback stays in the result card`, await b.eval(`location.hash.includes('/pages/index/index') && document.querySelector('.react-text textarea').value.includes('不发送')`))

    await go('/pages/label/label?drug=xiyao-220&name=阿司匹林', '.source-input input')
    await input('.source-input input', '无匹配产品UI审查')
    await b.waitFor(`!document.querySelector('.source-picker')`)
    check(`${locale} product filter exposes an empty state`, await b.eval(`!!document.querySelector('.source-note') && !document.querySelector('.source-pages')`))
    await input('.source-input input', '')
    await b.waitFor(`!!document.querySelector('.source-picker')`)
    await capture('product-picker', locale, width, height)

    await go('/pages/detail/detail?id=reform%3A013106000020000', '.drawer-head')
    await capture('detail-links', locale, width, height)
    await go('/pages/ref/ref', '.ref-card-main')
    await tap('.ref-card-main'); await b.waitFor(`!!document.querySelector('.ref-detail .ref-fields')`)
    await capture('reference-expanded', locale, width, height)
    await tap('.ref-card-main'); check(`${locale} reference collapses after a second tap`, await b.eval(`!document.querySelector('.ref-detail')`))

    await go('/pages/relations/relations?id=reform%3A013106000020000', '.rel-row-actions .rel-hit')
    await tap('.rel-row-actions .rel-hit'); await b.waitFor(`!!document.querySelector('.ev-quote')`)
    await capture('long-evidence', locale, width, height, '.ev-sheet')
    check(`${locale} long evidence scrolls while its close button remains visible`, await b.eval(`(()=>{const candidates=[...document.querySelectorAll('.ev-body,.ev-body *')];const s=candidates.find(e=>/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight);const h=document.querySelector('.ev-head').getBoundingClientRect();if(!s)return false;s.scrollTop=1000;return s.scrollTop>0 && h.top>=0 && h.bottom<=innerHeight})()`))
    await tap('.ev-head .rel-hit'); await b.waitFor(`!document.querySelector('.ev-mask')`)
    await tap('.rel-row-actions .rel-hit'); await b.waitFor(`!!document.querySelector('.ev-quote')`)
    await tap('.ev-backdrop'); await b.waitFor(`!document.querySelector('.ev-mask')`)
    check(`${locale} evidence can reopen and close from the backdrop`, true)

    guest = true
    await go('/pages/register/register', '.nick-input')
    await b.waitFor(`!!window.privacyProbe.listener`)
    await b.eval(`window.privacyProbe.request()`); await b.waitFor(`!!document.querySelector('.privacy-dialog')`)
    await capture('privacy', locale, width, height, '.privacy-dialog')
    await tap('.privacy-decline'); await b.waitFor(`!document.querySelector('.privacy-dialog')`)
    check(`${locale} privacy dismisses without authorizing`, await b.eval(`window.privacyProbe.answers[0].event==='disagree'`))
    await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: langScript.identifier })
  }
  await writeFile(`${output}/report.json`, JSON.stringify({ reports, checks, errors: b.errors }, null, 2))
  assert(checks.every(c => c.ok), 'Operation checks pass')
  if (!process.env.UI_BASELINE) assert.deepEqual(reports.filter(r => r.overflow.length || r.small.length || r.hiddenFooter), [], 'Expanded controls fit, remain usable, and keep modal actions visible')
  assert.deepEqual(b.errors, [])
  console.log(`${checks.length}/${checks.length} operation checks; ${reports.length} expanded layouts`)
})
