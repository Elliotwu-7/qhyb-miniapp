import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { browserTest, installLoginStub, SESSION, sleep } from './h5env.mjs'
const root = process.env.QHYB_CONSENT_REPORT || 'G:/QYB/tmp/privacy-rectification-20261020'
await mkdir(root, { recursive: true })
const checks = [], accountRequests = []
const check = (name, value) => { assert.ok(value, name); checks.push(name); console.log('PASS', name) }
await browserTest({ width: 375, height: 812 }, async b => {
  await b.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true })
  b.on('Fetch.requestPaused', async ({ requestId, request }) => {
    const path = new URL(request.url).pathname
    if (path.startsWith('/api/mp/') && request.method !== 'OPTIONS') accountRequests.push(path)
    const body = path === '/api/mp/login' ? { ...SESSION, registered: false } : path === '/api/search/terms' ? { entries: [] } : path.startsWith('/api/mp/') ? SESSION : { ok: true, items: [] }
    await b.send('Fetch.fulfillRequest', { requestId, responseCode: request.method === 'OPTIONS' ? 204 : 200,
      responseHeaders: Object.entries({ 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' }).map(([name, value]) => ({ name, value })),
      body: Buffer.from(JSON.stringify(body)).toString('base64') })
  })
  await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://qhyb.lynkco.site/api/*' }] })
  await installLoginStub({ send: b.send })
  await b.send('Page.navigate', { url: `${b.origin}/#/pages/register/register` })
  await b.waitFor(`!!document.querySelector('.agreement-choice')`)
  await sleep(200)
  await sleep(500)
  await writeFile(`${root}/register-initial-375.png`, Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const checked = `!!document.querySelector('.agreement-choice .uni-checkbox-input svg')`
  for (const [width, height] of [[320, 720], [812, 375]]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true })
    check(`${width}px布局无横向溢出`, await b.eval(`document.documentElement.scrollWidth <= innerWidth + 1`))
  }
  await b.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true })
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  await b.eval(`document.querySelectorAll('.login-content *').forEach(e=>{e.dataset.testFont=e.style.fontSize;e.style.fontSize=(parseFloat(getComputedStyle(e).fontSize)*1.3)+'px'})`)
  check('130%大字及减少动态时协议和登录操作可完整显示', await b.eval(`document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.agreement-link,.yb-btn,.login-options button')].every(e=>e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1)`))
  await b.eval(`document.querySelectorAll('.login-content *').forEach(e=>{e.style.fontSize=e.dataset.testFont || '';delete e.dataset.testFont})`)
  await b.eval(`document.querySelector('.yb-page').classList.add('theme-dark')`)
  check('深色标题与按钮有可见对比', await b.eval(`getComputedStyle(document.querySelector('.login-title')).color !== getComputedStyle(document.querySelector('.yb-page')).backgroundColor && getComputedStyle(document.querySelector('.yb-btn')).backgroundColor !== getComputedStyle(document.querySelector('.yb-btn')).color`))
  await writeFile(`${root}/register-dark-375.png`, Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  await b.eval(`document.querySelector('.yb-page').classList.remove('theme-dark')`)
  check('首次进入默认不勾选且无账号请求', !(await b.eval(checked)) && accountRequests.length === 0)
  check('选择前昵称仅本地输入、头像接口不可用', await b.eval(`!document.querySelector('.nick-input input').disabled && document.querySelector('.nick-input input').type === 'text' && !document.querySelector('.avatar-pick').getAttribute('open-type') && (document.querySelector('.avatar-pick').getAttribute('disabled') !== null || document.querySelector('.avatar-pick').classList.contains('uni-button-disabled'))`))
  await b.eval(`(()=>{const e=document.querySelector('.nick-input input');e.value='本地昵称';e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  check('填写昵称不请求账号或保存同意记录', accountRequests.length === 0 && !(await b.eval(`localStorage.getItem('qhyb.agreements.v1')`)))
  await b.eval(`document.querySelector('.login-form > .yb-btn').click()`)
  await b.waitFor(`!!document.querySelector('.submit-error')`)
  check('未勾选点击登录被拦截', accountRequests.length === 0 && !(await b.eval(`localStorage.getItem('qhyb.agreements.v1')`)))
  check('375px协议区紧凑且触摸目标足够', await b.eval(`(()=>{const r=document.querySelector('.agreement-row').getBoundingClientRect();const targets=[...document.querySelectorAll('.agreement-label,.agreement-link')];return r.height <= 90 && targets.every(e=>e.getBoundingClientRect().height >= 44)})()`))
  for (const index of [0, 1]) {
    await b.eval(`document.querySelectorAll('.agreement-link')[${index}].click()`)
    await b.waitFor(`!!document.querySelector('.legal-section')`)
    check(`协议${index + 1}可在登录前完整阅读`, await b.eval(`document.querySelectorAll('.legal-section').length >= 6 && !!document.querySelector('.reader-note')`))
    await b.eval(`document.querySelector('.return-button').click()`)
    await b.waitFor(`!!document.querySelector('.agreement-choice')`)
    check(`阅读协议${index + 1}返回不自动勾选或登录`, !(await b.eval(checked)) && accountRequests.length === 0)
  }
  await b.eval(`document.querySelector('.agreement-label').click()`)
  await b.waitFor(checked)
  check('仅勾选不发起登录也不保存同意记录', accountRequests.length === 0 && !(await b.eval(`localStorage.getItem('qhyb.agreements.v1')`)))
  await b.eval(`document.querySelector('.agreement-label').click()`)
  await b.waitFor(`!(${checked})`)
  await b.eval(`document.querySelector('.login-form > .yb-btn').click()`)
  check('取消勾选后仍阻止登录', accountRequests.length === 0)
  await sleep(600)
  await writeFile(`${root}/register-unchecked-375.png`, Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  for (const language of ['zh', 'en', 'bo']) {
    await b.eval(`localStorage.setItem('qhyb.locale', JSON.stringify({type:'string', data:'${language}'}))`)
    await b.send('Page.navigate', { url: `${b.origin}/?lang=${language}#/pages/register/register` })
    await b.waitFor(`!!document.querySelector('.agreement-choice')`)
    check(`${language}协议选项默认不勾选且375px无横向溢出`, !(await b.eval(checked)) && await b.eval(`document.documentElement.scrollWidth <= innerWidth + 1`))
  }
  await b.eval(`document.querySelector('.agreement-label').click()`)
  await b.waitFor(checked)
  await b.eval(`(()=>{const e=document.querySelector('.nick-input input');e.value='隐私整改测试';e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
  await sleep(50)
  await b.eval(`document.querySelector('.login-form > .yb-btn').click()`)
  for (let i = 0; i < 80 && !accountRequests.includes('/api/mp/register'); i++) await sleep(100)
  check('主动勾选并提交后才发起登录和注册', accountRequests.includes('/api/mp/login') && accountRequests.includes('/api/mp/register'))
  check('保存本版主动同意的时间与版本', await b.eval(`(()=>{const v=JSON.parse(localStorage.getItem('qhyb.agreements.v1'));const x=v?.data || v;return x.version==='2026-10-20' && x.explicit===true && x.acceptedAt > 0})()`))
  await b.send('Page.navigate', { url: `${b.origin}/?read=final#/pages/agreement/agreement?kind=privacy` })
  await b.waitFor(`!!document.querySelector('.legal-section')`)
  await sleep(600)
  await writeFile(`${root}/privacy-reader.png`, Buffer.from((await b.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  await b.eval(`document.querySelector('.withdraw-button').click()`)
  await b.waitFor(`!!document.querySelector('.uni-modal__btn_primary')`)
  await b.eval(`document.querySelector('.uni-modal__btn_primary').click()`)
  await b.waitFor(`!localStorage.getItem('qhyb.agreements.v1') && !localStorage.getItem('qhyb.mpToken')`)
  check('可主动撤回同意并清除登录凭证', accountRequests.includes('/api/mp/logout'))
  check('无未捕获页面异常', b.errors.length === 0)
})
await writeFile(`${root}/ui-verification.json`, JSON.stringify({ checks, count: checks.length, accountRequests, mockedAccount: true }, null, 2))
console.log(`${checks.length}/${checks.length} passed`)
