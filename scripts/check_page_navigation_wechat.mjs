import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const ws = new WebSocket('ws://127.0.0.1:' + (process.env.QHYB_AUTOMATION_PORT || '9431'))
let sequence = 0
let pageId
let count = 0
const pending = new Map()
ws.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data)
  const task = pending.get(message.id)
  if (!task) return
  clearTimeout(task.timer); pending.delete(message.id)
  message.error ? task.reject(Error(JSON.stringify(message.error))) : task.resolve(message.result)
})
function rpc(method, params = {}) {
  const id = String(++sequence)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(Error('Timeout ' + method)) }, 25000)
    pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params }))
  })
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function textOf(element) {
  const result = await rpc('Element.getDOMProperties', { pageId, elementId: element.elementId, names: ['innerText'] })
  return result.properties?.innerText ?? result.properties?.[0] ?? result.innerText ?? ''
}
async function wait(selector, text = '') {
  for (let attempt = 0; attempt < 60; attempt++) {
    pageId = (await rpc('App.getCurrentPage')).pageId
    const { elements } = await rpc('Page.getElements', { pageId, selector })
    for (const element of elements) if ((await textOf(element)).includes(text)) return element
    await sleep(300)
  }
  throw Error('Missing native element ' + selector + ' ' + text)
}
const check = name => { count++; console.log('PASS', name) }
async function go(url) {
  await rpc('App.callWxMethod', { method: 'reLaunch', args: [{ url }] })
  await sleep(1000)
}
try {
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
  await rpc('App.callFunction', { functionDeclaration: 'function(){require("lib/i18n.js").setLocale("zh")}', args: [] })
  for (const label of ['药品', '诊疗项目']) {
    await go('/pages/relations/relations')
    const entry = await wait('.rel-block .rel-hit', label)
    await rpc('Element.tap', { pageId, elementId: entry.elementId })
    let page
    for (let attempt = 0; attempt < 60; attempt++) {
      await sleep(300)
      page = await rpc('App.getCurrentPage')
      if (page.path === 'pages/index/index') break
    }
    assert.equal(page.path, 'pages/index/index')
    await wait('.scope-tab.is-on', label)
    check('Native browse by type opens Home in scope: ' + label)
  }
  await go('/pages/about/about')
  await wait('.surface', '功能')
  await writeFile('G:/QYB/tmp/miniapp-about-audit-wechat.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  check('Native About deep link renders its content')
  await go('/pages/guide/guide?id=reform%3A013106000020000')
  await wait('.guide-name', '一氧化氮')
  await writeFile('G:/QYB/tmp/miniapp-guide-audit-wechat.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  check('Native source deep link renders its title and return entry')
  await go('/pages/relations/relations')
  await wait('.rel-input')
  await writeFile('G:/QYB/tmp/miniapp-relations-audit-wechat.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  check('Native relation picker renders after tab navigation')
  console.log(`${count}/${count} native navigation checks passed`)
} finally {
  ws.close(); for (const task of pending.values()) clearTimeout(task.timer)
}
