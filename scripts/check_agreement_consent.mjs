import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
const require = createRequire(import.meta.url)
function setup(stored = {}) {
  const storage = new Map(Object.entries(stored)), calls = [], cache = new Map()
  const uni = {
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key),
    login(o) { calls.push('wx.login'); o.success({ code: 'fixture' }) },
  }
  const api = new Proxy({}, { get: (_, name) => async () => {
    calls.push(name)
    return { ok: true, token: 'fixture-token', openid: 'fixture-openid', registered: true, hospitalLevel: 'L3' }
  } })
  function load(name) {
    if (name === './api') return api
    if (name === './i18n') return { t: key => key }
    if (name === './fail') return { failError: e => e, failMessage: (e, fallback) => e?.message || fallback }
    if (!name.startsWith('./')) return require(name)
    if (cache.has(name)) return cache.get(name)
    const module = { exports: {} }
    const code = ts.transpileModule(readFileSync(new URL('../src/lib/' + name.slice(2) + '.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES5 } }).outputText
    vm.runInNewContext(code, { module, exports: module.exports, require: load, uni, Promise, Date, Error })
    cache.set(name, module.exports)
    return module.exports
  }
  return { consent: load('./consent'), session: load('./session'), calls, storage }
}
let count = 0
async function check(name, test) { await test(); count++; console.log('PASS', name) }
await check('first launch sends no login or account requests', async () => {
  const { session, consent, calls } = setup()
  await session.restoreSession()
  assert.equal(consent.hasAgreementConsent(), false); assert.deepEqual(calls, [])
  await assert.rejects(session.loginWithWeChat(), /consent.required/)
  await assert.rejects(session.registerAccount({ nickname: 'fixture' }), /consent.required/)
  await assert.rejects(session.withAuth(() => { throw Error('must not run') }), /consent.required/)
  assert.deepEqual(calls, [])
})
await check('legacy tokens do not count as consent and are not refreshed', async () => {
  const { session, calls, storage } = setup({ 'qhyb.mpToken': 'old-token' })
  await session.restoreSession()
  assert.deepEqual(calls, []); assert.equal(session.token.value, ''); assert.equal(storage.has('qhyb.mpToken'), false)
})
await check('false, malformed and old-version choices are never accepted', async () => {
  for (const value of [true, { explicit: true }, { version: '2026-10-19', explicit: true, acceptedAt: 1 }, { version: '2026-10-20', explicit: false, acceptedAt: 1 }]) {
    const { consent, calls, session } = setup({ 'qhyb.agreements.v1': value })
    assert.equal(consent.hasAgreementConsent(), false)
    assert.equal(consent.acceptAgreements(false), false)
    await session.restoreSession(); assert.deepEqual(calls, [])
  }
})
await check('explicit choice stores version and time, then permits login', async () => {
  const { consent, session, storage, calls } = setup()
  assert.equal(consent.acceptAgreements(true), true)
  const record = storage.get(consent.CONSENT_KEY)
  assert.equal(record.version, consent.CONSENT_VERSION); assert.equal(record.explicit, true); assert.ok(record.acceptedAt > 0)
  await session.loginWithWeChat(); assert.deepEqual(calls, ['wx.login', 'mpLogin'])
})
await check('consent without a session does not silently log in on startup', async () => {
  const { consent, session, calls } = setup()
  consent.acceptAgreements(true); await session.restoreSession(); assert.deepEqual(calls, [])
})
await check('previous explicit consent permits restoring an existing session', async () => {
  const { consent, session, storage, calls } = setup()
  consent.acceptAgreements(true); storage.set('qhyb.mpToken', 'old-token')
  await session.restoreSession(); assert.deepEqual(calls, ['mpMe'])
})
await check('withdrawal clears consent and token without creating another login', async () => {
  const { consent, session, storage, calls } = setup()
  consent.acceptAgreements(true); await session.loginWithWeChat()
  calls.length = 0
  await session.withdrawAgreementConsent()
  assert.deepEqual(calls, ['mpLogout']); assert.equal(consent.hasAgreementConsent(), false)
  assert.equal(session.token.value, ''); assert.equal(storage.has('qhyb.mpToken'), false)
  await session.restoreSession(); assert.deepEqual(calls, ['mpLogout'])
})
console.log(`${count}/${count} consent checks passed`)
