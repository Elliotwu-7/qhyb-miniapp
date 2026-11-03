import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { browserTest, installLoginStub, SESSION, sleep } from './h5env.mjs'

const root = 'G:/QYB/tmp/notice-2025-46'
const local = join(root, 'corrected-catalog')
const version = 'v20261017000000-202546202546'
const pack = JSON.parse(await readFile(join(local, 'search.json'), 'utf8'))
const ids = new Map(pack.r.map(row => [row[pack.f.indexOf('code')], row[0]]))
const results = []
const check = (label, pass) => { assert.ok(pass, label); results.push(label); console.log('PASS', label) }

await browserTest({ width: 375, height: 900 }, async b => {
  b.on('Fetch.requestPaused', async ({ requestId, request }) => {
    const url = new URL(request.url)
    const headers = Object.entries({ 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' }).map(([name, value]) => ({ name, value }))
    const fulfill = (body, status = 200) => b.send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: headers, body: Buffer.from(body).toString('base64') })
    try {
      if (request.method === 'OPTIONS') return await fulfill('', 204)
      if (url.pathname.startsWith('/api/')) {
        if (url.pathname === '/api/catalog-search') return await fulfill(JSON.stringify({ ok: true, item: null, catalogVersion: version }))
        if (url.pathname.startsWith('/api/mp/')) return await fulfill(JSON.stringify(SESSION))
        return await fulfill(JSON.stringify({ ok: true, specs: [], items: [], catalogVersion: version, interpretation: null }))
      }
      if (url.pathname === '/data/release.json') return await fulfill(JSON.stringify({ id: version, base: `/catalog/${version}` }))
      const relative = url.pathname.replace(/^\/catalog\/[^/]+\//, '').replace(/^\/data\//, '')
      assert.ok(!relative.includes('..'))
      return await fulfill(await readFile(join(local, relative)))
    } catch { return await fulfill('', 404) }
  })
  await b.send('Fetch.enable', { patterns: ['data', 'catalog', 'api'].map(path => ({ urlPattern: `https://qhyb.lynkco.site/${path}/*`, requestStage: 'Request' })) })
  await installLoginStub({ send: b.send })
  let visit = 0
  async function navigate(page, code) {
    await b.send('Page.navigate', { url: `${b.origin}/?notice46=${++visit}#/pages/${page}/${page}?id=${encodeURIComponent(ids.get(code))}` })
    await b.waitFor(`!!document.querySelector('${page === 'guide' ? '.guide-sheet' : '.drawer-head'}')`)
    await sleep(300)
  }
  const detailNote = `([...document.querySelectorAll('.usage-block')].find(n => n.querySelector('.usage-title')?.innerText === '计价说明')?.querySelector('.usage-body')?.innerText || '')`
  const guideNote = `([...document.querySelectorAll('.guide-row')].find(n => n.querySelector('.dt')?.innerText === '计价说明')?.querySelector('.dd')?.innerText || '')`
  await navigate('detail', '013115000010000')
  await b.waitFor(`${detailNote} === '不与心理咨询同时收取。'`)
  check('心理治疗详情恢复实际计价说明', true)
  check('三级二级一级价格仍为90/76/65', await b.eval(`['90','76','65'].every(p => document.querySelector('.drawer-head').parentElement.innerText.includes(p))`))
  const shot = await b.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(join(root, 'miniapp-corrected-psychology.png'), Buffer.from(shot.data, 'base64'))
  await navigate('guide', '013115000010000')
  await b.waitFor(`${guideNote} === '不与心理咨询同时收取。'`)
  check('目录原文页与详情说明一致', true)
  await navigate('detail', '013115000010001')
  await sleep(600)
  check('原文无独立说明的子项不再把一级价显示为说明', await b.eval(`${detailNote} === ''`))
  await navigate('guide', 'QHXZ0242')
  await b.waitFor(`${guideNote}.includes('4508元')`)
  check('辅助生殖封顶说明含全部三个等级', await b.eval(`['6240元','5304元','4508元'].every(v => ${guideNote}.includes(v))`))
  await navigate('detail', '013108000100000')
  await b.waitFor(`${detailNote}.includes('不再另收血液辐照费')`)
  check('血液辐照说明恢复计费限制', true)
  await navigate('guide', '013115000030000')
  await b.waitFor(`${guideNote}.includes('20分钟')`)
  check('心理治疗团体内涵移除错误半小时基数', await b.eval(`![...document.querySelectorAll('.guide-row')].find(n => n.querySelector('.dt')?.innerText === '项目内涵')?.innerText.includes('半小时')`))
  check('页面无未捕获异常', b.errors.length === 0)
})
await writeFile(join(root, 'ui-verification.json'), JSON.stringify({ version, checks: results, count: results.length }, null, 2))
console.log(`${results.length}/${results.length} passed`)
