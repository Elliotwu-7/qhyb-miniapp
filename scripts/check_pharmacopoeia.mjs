// Exercise the real Vue pages against the complete SQLite API, with no OCR fixtures.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { freePort, startStatic, launchEdge, interceptApi, sessionHandler, installLoginStub, sleep } from './h5env.mjs'

const API = process.env.PHARMA_API || 'http://127.0.0.1:8793/api'
const port = await freePort()
const staticServer = startStatic()
await staticServer.listen(port)
const browser = await launchEdge(await freePort())
const { cdp } = browser
const checks = []
let failNext = false
let delayNext = false
const check = (name, ok) => { assert.ok(ok, name); checks.push(name); console.log('PASS', name) }
const wait = async expr => {
  const until = Date.now() + 45000
  while (Date.now() < until) { if (await cdp.eval(expr)) return; await sleep(150) }
  console.log('PAGE AT TIMEOUT', await cdp.eval('document.body.innerText'))
  throw new Error('Timeout: ' + expr)
}
const text = () => cdp.eval('document.body.innerText')
const click = async (selector, includes) => {
  assert.equal(await cdp.eval(`(() => { const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})]; const n = nodes.find(el => el.innerText.trim() === ${JSON.stringify(includes)}) || nodes.find(el => el.innerText.includes(${JSON.stringify(includes)})); if (!n) return false; n.click(); return true })()`), true, `click ${includes}`)
}
let hop = 0
const goto = async route => { await cdp.goto(`http://127.0.0.1:${port}/?run=${++hop}#${route}`); await wait(`!!document.querySelector('.pharma-page')`) }
const search = async word => {
  await cdp.eval(`(() => { const input=document.querySelector('.pharma-search input'); input.value=${JSON.stringify(word)}; input.dispatchEvent(new Event('input',{bubbles:true})); document.querySelector('.pharma-search uni-button').click() })()`)
}
try {
  await installLoginStub(cdp)
  await interceptApi(cdp, async p => {
    const url = new URL(p.request.url)
    if (url.pathname.startsWith('/api/pharmacopoeia')) {
      if (p.request.method !== 'OPTIONS' && url.pathname.endsWith('/search') && failNext) { failNext = false; return { json: { ok: false, error: 'test interruption' } } }
      if (url.pathname.endsWith('/search') && delayNext) { delayNext = false; await sleep(1500) }
      return { proxy: API + url.pathname.slice(4) + url.search }
    }
    return sessionHandler()(p)
  })
  await goto('/pages/pharmacopoeia/pharmacopoeia')
  await wait(`document.querySelectorAll('.pharma-preview').length === 30`)
  check('All four volumes: 10,784 searchable entries, first page 30', (await text()).includes('10784 个搜索入口'))
  await click('uni-button', '加载更多')
  await wait(`document.querySelectorAll('.pharma-preview').length === 60`)
  check('Pagination appends a second page', true)
  await click('.pharma-volumes uni-button', '四部')
  await wait(`document.querySelectorAll('.pharma-preview').length === 30 && !document.body.innerText.includes('正在读取药典')`)
  check('Volume filter returns only volume four', await cdp.eval(`[...document.querySelectorAll('.pharma-card .pharma-note')].every(el => el.innerText.includes('四部'))`))
  await search('8062')
  await wait(`!![...document.querySelectorAll('.pharma-name')].find(el=>el.innerText.includes('8062 标准品与对照品'))`)
  await click('.pharma-card', '8062 标准品与对照品')
  await wait(`!!document.querySelector('.pharma-text')`)
  check('8062 has its own complete text and child entries', (await text()).includes('相关子条目'))
  await click('uni-button', '更多子条目')
  check('Long child lists can be expanded', await cdp.eval(`document.querySelectorAll('.pharma-card').length >= 60`))
  await goto('/pages/pharmacopoeia/pharmacopoeia?q=酒大黄')
  await wait(`!![...document.querySelectorAll('.pharma-name')].find(el=>el.innerText.includes('酒大黄'))`)
  await click('.pharma-card', '酒大黄')
  await wait(`!!document.querySelector('.pharma-text')`)
  check('Wine rhubarb retains its 0.50% limit', (await text()).includes('0.50%'))
  check('Child links to source document', (await text()).includes('来源条目：大黄'))
  await click('.pharma-card', '来源条目：大黄')
  await wait(`document.querySelector('.pharma-title')?.innerText === '大黄' && !!document.querySelector('.pharma-text')`)
  check('Parent document keeps its 0.35% limit', (await text()).includes('0.35%'))
  await click('.pharma-volumes uni-button', 'PDF')
  await wait(`document.querySelectorAll('.pharma-text').length >= 2 && !document.body.innerText.includes('正在读取来源页')`)
  check('Source-page OCR can be read', (await text()).includes('以下不是 PDF 原图'))
  await goto('/pages/pharmacopoeia/pharmacopoeia?q=4201')
  await wait(`!![...document.querySelectorAll('.pharma-name')].find(el=>el.innerText.includes('玻璃颗粒耐水性'))`)
  check('Previously missing 4201 is searchable', true)
  await search('不存在的药典品种xyz987')
  await wait(`document.body.innerText.includes('未找到匹配条目')`)
  check('Empty search has an explicit result', true)
  failNext = true
  await search('三七粉')
  await wait(`!!document.querySelector('.pharma-error')`)
  check('Failed request is shown, not treated as absent content', true)
  await click('uni-button', '重试')
  await wait(`!![...document.querySelectorAll('.pharma-name')].find(el=>el.innerText.includes('三七粉'))`)
  check('Retry restores search results', true)
  delayNext = true
  await search('阿司匹林')
  await sleep(100)
  await search('酒大黄')
  await wait(`!![...document.querySelectorAll('.pharma-name')].find(el=>el.innerText.includes('酒大黄'))`)
  await sleep(1800)
  check('Late responses cannot replace the current query', !(await cdp.eval(`[...document.querySelectorAll('.pharma-name')].some(el=>el.innerText.includes('阿司匹林'))`)))
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true })
  check('Mobile layout has no horizontal overflow', await cdp.eval(`document.documentElement.scrollWidth <= 375`))
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
  await writeFile('G:/QYB/tmp/miniapp-pharmacopoeia.png', Buffer.from(shot.data, 'base64'))
  await writeFile('G:/QYB/tmp/miniapp-pharmacopoeia-check.json', JSON.stringify({ checks, api: API, errors: cdp.errors }, null, 2))
  check('No unhandled page exceptions', cdp.errors.length === 0)
} finally { browser.kill(); staticServer.close() }
