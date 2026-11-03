// Native compiled miniapp against the deployed full archive.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const ws = new WebSocket('ws://127.0.0.1:' + (process.env.QHYB_AUTOMATION_PORT || '9431'))
let seq = 0
const pending = new Map()
ws.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data)
  const task = pending.get(message.id)
  if (!task) return
  pending.delete(message.id)
  clearTimeout(task.timer)
  message.error ? task.reject(new Error(JSON.stringify(message.error))) : task.resolve(message.result)
})
function rpc(method, params = {}) {
  const id = String(++seq)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('Timeout: ' + method)) }, 25000)
    pending.set(id, { resolve, reject, timer })
    ws.send(JSON.stringify({ id, method, params }))
  })
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
let pageId
const elements = async selector => {
  pageId = (await rpc('App.getCurrentPage')).pageId
  return (await rpc('Page.getElements', { pageId, selector })).elements
}
const textOf = async elementId => {
  const result = await rpc('Element.getDOMProperties', { pageId, elementId, names: ['innerText'] })
  return result.properties?.innerText ?? result.properties?.[0] ?? result.innerText ?? ''
}
const checks = []
const check = (name, ok) => { assert.ok(ok, name); checks.push(name); console.log('PASS', name) }
async function waitFor(selector, word) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const nodes = await elements(selector)
    for (const el of nodes) { if ((await textOf(el.elementId)).includes(word)) return el }
    await sleep(400)
  }
  throw new Error('Missing native element: ' + selector + ' ' + word)
}
async function go(route) {
  // Wait for the previous native page transition to finish before reLaunch.
  await sleep(700)
  console.log('Navigate', route, await rpc('App.callWxMethod', { method: 'reLaunch', args: [{ url: route }] }))
  await sleep(1500)
  pageId = (await rpc('App.getCurrentPage')).pageId
}
try {
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
  // Give the IDE's logic bridge time to initialize.
  for (let attempt = 0; attempt < 8; attempt++) {
    try { await rpc('App.getCurrentPage'); break } catch { await sleep(700) }
  }
  await go('/pages/index/index')
  await waitFor('.search-submit', '查询')
  check('Homepage removes the separate pharmacopoeia entry', !(await elements('.pharma-entry,.label-library-entry')).length)
  await go('/pages/pharmacopoeia/pharmacopoeia')
  await waitFor('.pharma-note', '10784 个搜索入口')
  check('Native page reads the full live archive', true)
  await go('/pages/pharmacopoeia/pharmacopoeia?q=' + encodeURIComponent('酒大黄'))
  const hit = await waitFor('.pharma-card', '酒大黄')
  await rpc('Element.tap', { pageId, elementId: hit.elementId })
  await sleep(900)
  pageId = (await rpc('App.getCurrentPage')).pageId
  await waitFor('.pharma-text', '0.50%')
  check('Native detail opens the independent wine rhubarb text', true)
  const parent = await waitFor('.pharma-card', '来源条目：大黄')
  await rpc('Element.tap', { pageId, elementId: parent.elementId })
  await sleep(900)
  pageId = (await rpc('App.getCurrentPage')).pageId
  await waitFor('.pharma-title', '大黄')
  await waitFor('.pharma-text', '0.35%')
  check('Native source-document navigation preserves parent limit', true)
  await go('/pages/pharmacopoeia/pharmacopoeia?q=8062')
  await waitFor('.pharma-card', '8062 标准品与对照品')
  check('Native search includes newly restored volume-four materials', true)
  await go('/pages/detail/detail?drug=xiyao-220')
  const source = await waitFor('.usage-body', '阅读正文')
  await rpc('Element.tap', { pageId, elementId: source.elementId })
  await waitFor('.pharma-title', '阿司匹林')
  await waitFor('.pharma-text', '阿司匹林')
  check('Existing drug detail opens the full pharmacopoeia text', true)
  await writeFile('G:/QYB/tmp/miniapp-pharmacopoeia-wechat.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  await writeFile('G:/QYB/tmp/miniapp-pharmacopoeia-wechat.json', JSON.stringify({ checks }, null, 2))
} catch (err) {
  const diagnostics = []
  for (const el of await elements('.pharma-note, .pharma-error')) diagnostics.push(await textOf(el.elementId))
  console.log('Native page diagnostics:', diagnostics)
  await writeFile('G:/QYB/tmp/miniapp-pharmacopoeia-wechat-error.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  throw err
} finally {
  ws.close()
  for (const task of pending.values()) clearTimeout(task.timer)
}
