// Exercise real compiled UI; evidence is a local fixture and no writes are sent.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
const ws = new WebSocket('ws://127.0.0.1:' + (process.env.QHYB_AUTOMATION_PORT || '9431'))
let sequence = 0, pageId
const pending = new Map(), checks = []
ws.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data), task = pending.get(message.id)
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
const call = async functionDeclaration => (await rpc('App.callFunction', { functionDeclaration, args: [] })).result
const check = (name, value) => { assert.ok(value, name); checks.push(name); console.log('PASS', name) }
async function wait(selector) {
  for (let attempt = 0; attempt < 65; attempt++) {
    pageId = (await rpc('App.getCurrentPage')).pageId
    const { elements } = await rpc('Page.getElements', { pageId, selector })
    if (elements.length) return elements[0]
    await sleep(300)
  }
  throw Error('Missing native element ' + selector)
}
async function tap(selector) { const element = await wait(selector); await rpc('Element.tap', { pageId, elementId: element.elementId }); await sleep(300) }
async function go(url) { await rpc('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await sleep(1000) }
async function screenshot(name) { await writeFile('G:/QYB/tmp/ui-native-' + name + '.png', Buffer.from((await rpc('App.captureScreenshot')).data, 'base64')) }
let saved = false
try {
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }) })
  await call('function(){var api=require("lib/api.js"),lang=require("lib/i18n.js"),s=require("lib/session.js");getApp().__uiSaved={relations:api.mpKnowledgeRelations,evidence:api.mpKnowledgeEvidence,locale:lang.locale.value,profile:s.profile.value,busy:s.sessionBusy.value};lang.setLocale("zh");api.mpKnowledgeRelations=function(p){return Promise.resolve({ok:true,entityId:p.entityId,catalogVersion:p.version,schemaVersion:1,nodes:[],relations:[{id:"ui-relation",fromId:p.entityId,toId:p.entityId,type:"source_mention",basis:"source_mention",evidenceIds:["ui-evidence"],reviewStatus:"pending"}],total:1,partial:false,nextCursor:""})};api.mpKnowledgeEvidence=function(){return Promise.resolve({ok:true,evidence:{id:"ui-evidence",quoteAvailable:true,quote:Array(301).join("界面滚动验证：长篇依据完整保留。\\n"),basis:"source_mention",scope:"界面验证",reviewStatus:"pending"}})}}')
  saved = true
  await go('/pages/index/index?scope=service&q=' + encodeURIComponent('透析'))
  await tap('.filter-trigger'); await wait('.filter-sheet')
  await screenshot('filters')
  await tap('.filter-close')
  check('Native filter opens and cancels without leaving search', (await rpc('App.getCurrentPage')).path === 'pages/index/index')

  await go('/pages/relations/relations?id=reform%3A013106000020000')
  await wait('.rel-center')
  await screenshot('relations')
  const relationsWxml = await readFile(new URL('../dist/build/mp-weixin/pages/relations/relations.wxml', import.meta.url), 'utf8')
  const relationListWxml = await readFile(new URL('../dist/build/mp-weixin/components/RelationList.wxml', import.meta.url), 'utf8')
  check('Native relation list wires its evidence action', /bindevidence=/.test(relationsWxml) && /rel-row-actions/.test(relationListWxml))
  const evidenceWxml = await readFile(new URL('../dist/build/mp-weixin/components/EvidenceSheet.wxml', import.meta.url), 'utf8')
  check('Native evidence compiles to a scroll-view with a separate close header', /<scroll-view[^>]*scroll-y[^>]*class="ev-body/.test(evidenceWxml) && evidenceWxml.indexOf('ev-head') < evidenceWxml.indexOf('<scroll-view'))

  await call('function(){var s=require("lib/session.js");s.profile.value=null;s.sessionBusy.value=true}')
  await go('/pages/register/register'); await wait('.nick-input')
  await call('function(){require("lib/privacy.js").privacyVisible.value=true}')
  await sleep(400); await screenshot('privacy')
  await call('function(){require("lib/privacy.js").declinePrivacy()}')
  check('Native privacy decline closes without authorization', await call('function(){return !require("lib/privacy.js").privacyVisible.value}'))
  await writeFile('G:/QYB/tmp/ui-native-operations.json', JSON.stringify({ checks, realRegistrationSubmitted: false, realConsentGranted: false }, null, 2))
} finally {
  if (saved) await call('function(){var old=getApp().__uiSaved,api=require("lib/api.js"),s=require("lib/session.js"),lang=require("lib/i18n.js");if(old){api.mpKnowledgeRelations=old.relations;api.mpKnowledgeEvidence=old.evidence;s.profile.value=old.profile;s.sessionBusy.value=old.busy;lang.setLocale(old.locale);delete getApp().__uiSaved}require("lib/privacy.js").declinePrivacy()}').catch(() => {})
  ws.close(); for (const task of pending.values()) clearTimeout(task.timer)
}
