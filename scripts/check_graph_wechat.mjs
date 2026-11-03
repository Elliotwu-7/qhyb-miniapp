// Native graph rendering, related-item navigation and return lifecycle.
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
  await go('/pages/graph/graph?id=hc%3AABAG01')
  await waitFor('.graph-selection-name', '导丝')
  await waitFor('.graph-related-icon', '耗')
  check('Native consumable graph renders center and related nodes', true)
  await writeFile('G:/QYB/tmp/miniapp-graph-consumable-wechat.png',Buffer.from((await rpc('App.captureScreenshot')).data,'base64'))
  await go('/pages/graph/graph?id=nhc%3AHHL6U303')
  await waitFor('.graph-selection-name', '腮腺浅叶肿物切除术')
  await rpc('App.callWxMethod', { method: 'pageScrollTo', args: [{ selector: '.graph-related-list', duration: 0 }] })
  await sleep(500)
  const link = await waitFor('.graph-related-row', '腮腺')
  await rpc('Element.tap', {pageId,elementId:link.elementId})
  let opened
  for (let attempt = 0; attempt < 30; attempt++) {
    await sleep(400)
    opened = await rpc('App.getCurrentPage')
    if (opened.path === 'pages/detail/detail') break
  }
  await writeFile('G:/QYB/tmp/miniapp-graph-navigation-wechat.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  check('Native graph opens item detail', (opened.path || opened.route || '').replace(/^\//, '') === 'pages/detail/detail')
  await rpc('App.callWxMethod', {method:'navigateBack',args:[{delta:1}]})
  await sleep(900)
  await waitFor('.graph-selection-name', '腮腺浅叶肿物切除术')
  check('Returning to native graph restores its center', true)
  await writeFile('G:/QYB/tmp/miniapp-graph-audit-wechat.png', Buffer.from((await rpc('App.captureScreenshot')).data,'base64'))
  await writeFile('G:/QYB/tmp/miniapp-graph-audit-wechat.json',JSON.stringify({checks,canvasVerification:"Screenshots saved for visual inspection"},null,2))
} finally {
  ws.close()
  for (const task of pending.values()) clearTimeout(task.timer)
}
