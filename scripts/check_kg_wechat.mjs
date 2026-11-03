import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
const ws = new WebSocket('ws://127.0.0.1:' + (process.env.QHYB_AUTOMATION_PORT || '9431'))
const pending = new Map(), checks = []
let sequence = 0, pageId
ws.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data), task = pending.get(message.id)
  if (!task) return
  clearTimeout(task.timer); pending.delete(message.id)
  message.error ? task.reject(Error(JSON.stringify(message.error))) : task.resolve(message.result)
})
function rpc(method, params = {}) {
  const id = String(++sequence)
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(id); reject(Error('Timeout ' + method)) }, 30000)
    pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params }))
  })
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function elements(selector) {
  pageId = (await rpc('App.getCurrentPage')).pageId
  return (await rpc('Page.getElements', { pageId, selector })).elements
}
async function wait(selector, count = 1) {
  for (let i = 0; i < 100; i++) {
    const result = await elements(selector)
    if (result.length === count) return result
    await sleep(300)
  }
  throw Error('Missing native element ' + selector + ' count ' + count)
}
const check = name => { checks.push(name); console.log('PASS', name) }
try {
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
  await rpc('App.callFunction', { functionDeclaration: 'function(){require("lib/i18n.js").setLocale("zh")}', args: [] })
  await rpc('App.callWxMethod', { method: 'reLaunch', args: [{ url: '/pages/symptom/symptom?q=%E9%BB%84%E7%96%B8' }] })
  await wait('.row', 50)
  check('微信原生症状深链通过线上接口显示50项')
  for (const count of [100, 128]) {
    const [button] = await wait('.load-more')
    await rpc('Element.tap', { pageId, elementId: button.elementId })
    await wait('.row', count)
  }
  assert.equal((await elements('.load-more')).length, 0)
  check('微信原生全部128项分页可达且末页收起按钮')
  await writeFile('G:/QYB/tmp/kg-release-20261018/wechat-symptom.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  const [row] = await elements('.row')
  await rpc('Element.tap', { pageId, elementId: row.elementId })
  for (let i = 0; i < 60; i++) {
    if ((await rpc('App.getCurrentPage')).path === 'pages/detail/detail') break
    await sleep(300)
  }
  assert.equal((await rpc('App.getCurrentPage')).path, 'pages/detail/detail')
  await wait('.kg-chips')
  check('检验结果进入详情并显示相关症状')
  await writeFile('G:/QYB/tmp/kg-release-20261018/wechat-detail.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64'))
  await rpc('App.callWxMethod', { method: 'navigateBack', args: [{}] })
  await wait('.row', 128)
  check('详情返回保留查询和已加载分页')
  await writeFile('G:/QYB/tmp/kg-release-20261018/wechat-verification.json', JSON.stringify({ checks, count: checks.length }, null, 2))
  console.log(`${checks.length}/${checks.length} native checks passed`)
} finally { ws.close(); for (const task of pending.values()) clearTimeout(task.timer) }
