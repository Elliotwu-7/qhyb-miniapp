import assert from 'node:assert/strict'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
const root = process.env.QHYB_CONSENT_REPORT || 'G:/QYB/tmp/privacy-rectification-20261020'
const dist = process.env.QHYB_MINIAPP_DIST || 'G:/QYB/tmp/miniapp-privacy-release-1.2.9'
await mkdir(root, { recursive: true })
const wxml = await readFile(`${dist}/pages/register/register.wxml`, 'utf8')
const checkedKey = wxml.match(/checked="{{(\w+)}}"/)?.[1]
assert.ok(checkedKey)
const ws = new WebSocket('ws://127.0.0.1:' + (process.env.QHYB_AUTOMATION_PORT || '9431'))
let next = 0, saved = false, pageId
const pending = new Map(), checks = []
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
ws.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data), task = pending.get(message.id)
  if (!task) return
  clearTimeout(task.timer); pending.delete(message.id)
  message.error ? task.reject(Error(task.method + ': ' + JSON.stringify(message.error))) : task.resolve(message.result)
})
function rpc(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = String(++next), timer = setTimeout(() => { pending.delete(id); reject(Error('Timeout ' + method)) }, 30000)
    pending.set(id, { resolve, reject, timer, method }); ws.send(JSON.stringify({ id, method, params }))
  })
}
const call = async functionDeclaration => (await rpc('App.callFunction', { functionDeclaration, args: [] })).result
const check = (name, value) => { assert.ok(value, name); checks.push(name); console.log('PASS', name) }
async function find(selector) {
  for (let i = 0; i < 60; i++) {
    pageId = (await rpc('App.getCurrentPage')).pageId
    const result = (await rpc('Page.getElements', { pageId, selector })).elements
    if (result.length) return result[0]
    await sleep(200)
  }
  throw Error('Missing ' + selector)
}
async function tap(selector) { const e = await find(selector); await rpc('Element.tap', { pageId, elementId: e.elementId }); await sleep(300) }
const checked = () => call(`function(){var p=getCurrentPages();return !!p[p.length-1].data[${JSON.stringify(checkedKey)}]}`)
try {
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
  for (let i = 0; ; i++) {
    try { console.log('Native page', await rpc('App.getCurrentPage')); break }
    catch (error) { if (i >= 2) throw error; await sleep(1000) }
  }
  await call('function(){var s=require("lib/session.js"),l=require("lib/i18n.js"),c=require("lib/consent.js");getApp().__agreementProbe={profile:s.profile.value,busy:s.sessionBusy.value,locale:l.locale.value,consent:wx.getStorageSync("qhyb.agreements.v1"),storedToken:wx.getStorageSync("qhyb.mpToken")};s.profile.value=null;s.sessionBusy.value=false;wx.removeStorageSync("qhyb.agreements.v1");wx.removeStorageSync("qhyb.mpToken");l.setLocale("zh")}')
  saved = true
  await rpc('App.callWxMethod', { method: 'navigateTo', args: [{ url: '/pages/register/register' }] })
  await find('.agreement-choice'); await sleep(600)
  check('微信原生注册页协议默认未勾选', !(await checked()))
  await tap('.login-form > .yb-btn')
  await find('.submit-error')
  check('未勾选登录被拦截且未保存同意', await call('function(){return !require("lib/consent.js").hasAgreementConsent() && !require("lib/session.js").loggedIn.value}'))
  await writeFile(`${root}/wechat-register-unchecked.png`, Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  await tap('.agreement-link')
  await find('.legal-section')
  check('未登录可打开服务协议全文', (await rpc('App.getCurrentPage')).path === 'pages/agreement/agreement')
  await rpc('App.callWxMethod', { method: 'navigateBack', args: [{}] })
  await sleep(500)
  await find('.agreement-choice')
  check('阅读返回仍未勾选', !(await checked()))
  await tap('.agreement-label')
  check('用户可自行勾选但勾选不等于提交授权', (await checked()) && await call('function(){return !require("lib/consent.js").hasAgreementConsent()}'))
  await tap('.agreement-label')
  check('用户可取消勾选', !(await checked()))
  await tap('.agreement-decline')
  check('暂不同意可离开注册页', (await rpc('App.getCurrentPage')).path !== 'pages/register/register')
  await writeFile(`${root}/wechat-verification.json`, JSON.stringify({ checks, count: checks.length, realAccountAuthorized: false, realRegistrationSubmitted: false }, null, 2))
  console.log(`${checks.length}/${checks.length} native checks passed`)
} finally {
  if (saved) await call('function(){var p=getApp().__agreementProbe,s=require("lib/session.js"),l=require("lib/i18n.js"),c=require("lib/consent.js");if(p){s.profile.value=p.profile;s.sessionBusy.value=p.busy;l.setLocale(p.locale);if(p.consent)wx.setStorageSync("qhyb.agreements.v1",p.consent);else wx.removeStorageSync("qhyb.agreements.v1");if(p.storedToken)wx.setStorageSync("qhyb.mpToken",p.storedToken);else wx.removeStorageSync("qhyb.mpToken");delete getApp().__agreementProbe}}').catch(() => undefined)
  ws.close(); for (const task of pending.values()) clearTimeout(task.timer)
}
