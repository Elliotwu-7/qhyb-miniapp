import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { browserTest, installLoginStub, SESSION, sleep } from './h5env.mjs'

const root = 'G:/QYB/tmp/kg-release-20261018'
const local = 'G:/QYB/tmp/notice-2025-46/corrected-catalog'
const fixtures = JSON.parse(await readFile(join(root, 'ui-fixtures.json'), 'utf8'))
const version = 'v20261018000000-202546202546'
const checks = [], requests = []
const check = (name, pass) => { assert.ok(pass, name); checks.push(name); console.log('PASS', name) }
let fail = false, wrongVersion = false, delay = false, visits = 0

await browserTest({ width: 375, height: 900 }, async b => {
  b.on('Fetch.requestPaused', async ({ requestId, request }) => {
    const url = new URL(request.url)
    const headers = Object.entries({ 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' }).map(([name, value]) => ({ name, value }))
    const fulfill = (body, status = 200) => b.send('Fetch.fulfillRequest', { requestId, responseCode: status, responseHeaders: headers, body: Buffer.from(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)).toString('base64') })
    try {
      if (request.method === 'OPTIONS') return await fulfill('', 204)
      if (url.pathname === '/api/kg/symptom-labs') {
        requests.push(url.href)
        if (fail) { fail = false; return await fulfill({ error: 'unavailable' }, 503) }
        const q = url.searchParams.get('q'), offset = Number(url.searchParams.get('offset') || 0)
        const result = fixtures.queries[q]?.[Math.floor(offset / 50)] || { ok: true, items: [], symptoms: [], total: 0, offset, hasMore: false }
        const catalogVersion = wrongVersion ? 'v20261018000001-202546202546' : version
        if (delay && q === '黄疸') await sleep(700)
        return await fulfill({ ...result, catalogVersion })
      }
      if (url.pathname.startsWith('/api/mp/')) return await fulfill(SESSION)
      if (url.pathname.startsWith('/api/')) return await fulfill({ ok: true, items: [], specs: [], item: null, catalogVersion: version })
      if (url.pathname === '/data/release.json') return await fulfill({ id: version, base: `/catalog/${version}` })
      const relative = url.pathname.replace(/^\/catalog\/[^/]+\//, '').replace(/^\/data\//, '')
      assert.ok(!relative.includes('..'))
      return await fulfill(await readFile(join(local, relative)))
    } catch { return await fulfill('', 404) }
  })
  await b.send('Fetch.enable', { patterns: ['data', 'catalog', 'api'].map(path => ({ urlPattern: `https://qhyb.lynkco.site/${path}/*`, requestStage: 'Request' })) })
  await installLoginStub({ send: b.send })
  const count = n => `document.querySelectorAll('.symptom-page .row').length === ${n}`
  async function navigate(q) {
    await b.send('Page.navigate', { url: `${b.origin}/?kgtest=${++visits}#/pages/symptom/symptom?q=${encodeURIComponent(q)}` })
    await b.waitFor(`!!document.querySelector('.symptom-page')`)
  }
  async function search(q) {
    await b.eval(`(()=>{const e=document.querySelector('.symptom-page input');e.value=${JSON.stringify(q)};e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
    await sleep(30)
    await b.eval(`document.querySelector('.search-row .yb-btn').click()`)
  }
  await navigate('黄疸')
  await b.waitFor(count(50))
  check('深链首屏显示50条检验，携带目录版本', requests.every(r => new URL(r).searchParams.get('v') === version))
  await b.eval(`document.querySelector('.load-more').click()`)
  await b.waitFor(count(100))
  await b.eval(`document.querySelector('.load-more').click()`)
  await b.waitFor(count(fixtures.queries['黄疸'][0].total))
  check('全部分页可达，末页隐藏加载按钮，无重复项目', await b.eval(`!document.querySelector('.load-more') && new Set([...document.querySelectorAll('.row-sub')].map(x=>x.innerText)).size === ${fixtures.queries['黄疸'][0].total}`))
  check('375px窄屏无横向溢出', await b.eval(`document.documentElement.scrollWidth <= innerWidth + 1`))
  await b.eval(`document.querySelector('.symptom-page').classList.add('theme-dark')`)
  check('深色输入框使用深色表面', await b.eval(`getComputedStyle(document.querySelector('.search-input')).backgroundColor === 'rgb(26, 32, 48)'`))
  const shot = await b.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  await writeFile(join(root, 'symptom-dark-375.png'), Buffer.from(shot.data, 'base64'))
  fail = true
  await search('头晕')
  await b.waitFor(`!!document.querySelector('.status .yb-btn')`)
  await b.eval(`document.querySelector('.status .yb-btn').click()`)
  await b.waitFor(count(fixtures.queries['头晕'][0].total))
  check('接口失败可重试恢复', true)
  wrongVersion = true
  await search('黄疸')
  await b.waitFor(`!!document.querySelector('.status .yb-btn')`)
  check('目录版本不匹配时拒绝展示结果', await b.eval(count(0)))
  wrongVersion = false; delay = true
  const before = requests.length
  await search('黄疸')
  for (let i = 0; i < 50 && requests.length === before; i++) await sleep(20)
  await search('头晕')
  try { await b.waitFor(count(fixtures.queries['头晕'][0].total)) }
  catch (e) { console.log('Race diagnostic', requests, await b.eval(`document.querySelector('.symptom-page').innerText`)); throw e }
  await sleep(900)
  check('过期请求不能覆盖新查询', await b.eval(count(fixtures.queries['头晕'][0].total)))
  delay = false
  await navigate('100%')
  await b.waitFor(`!!document.querySelector('.status') && !document.querySelector('.loading-bar')`)
  check('百分号深链正常解码', requests.some(r => new URL(r).searchParams.get('q') === '100%'))
  check('页面无未捕获异常', b.errors.length === 0)
})
await writeFile(join(root, 'ui-verification.json'), JSON.stringify({ version, checks, count: checks.length }, null, 2))
console.log(`${checks.length}/${checks.length} passed`)
