import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const source = readFileSync(new URL('../src/lib/session.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES5 } }).outputText
const fixture = (extra = {}) => ({ ok: true, openid: 'test', registered: true, hospitalLevel: 'L3', quota: { remaining: 0 }, ...extra })
const deferred = () => Promise.withResolvers()
const authError = () => Object.assign(new Error('未登录'), { statusCode: 401 })
const tick = async () => { for (let i = 0; i < 8; i++) await Promise.resolve() }

function setup(overrides = {}, stored = {}) {
  const storage = new Map(Object.entries(stored))
  const api = { mpLogin: async () => fixture({ token: 'renewed' }), mpMe: async () => fixture(), mpLogout: async () => ({}), mpCancel: async () => ({}), mpSettings: async (_token, level) => fixture({ hospitalLevel: level }), ...overrides }
  const module = { exports: {} }
  let logins = 0
  vm.runInNewContext(code, { module, exports: module.exports, Promise, Error, uni: {
    getStorageSync: key => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: key => storage.delete(key),
    login(options) { logins++; options.success({ code: 'test-code' }) },
  }, require(name) {
    if (name === './api') return api
    if (name === './i18n') return { t: key => key }
    if (name === './consent') return { hasAgreementConsent: () => true, clearAgreementConsent() {} }
    if (name === './fail') return { failError: err => err, failMessage: (err, fallback) => err?.message || fallback }
    return require(name)
  } })
  return { session: module.exports, storage, logins: () => logins }
}

let passed = 0, failed = 0
async function check(name, fn) {
  try { await fn(); passed++; console.log('PASS ' + name) }
  catch (err) { failed++; console.error('FAIL ' + name + ': ' + err.message) }
}

await check('stored sessions load the profile without issuing another WeChat session', async () => {
  const { session, logins } = setup({}, { 'qhyb.mpToken': 'valid-existing' })
  await session.restoreSession()
  assert.equal(logins(), 0)
  assert.equal(session.token.value, 'valid-existing')
  assert.equal(session.registered.value, true)
})
await check('profile refresh marks the account busy so check-in cannot race stale data', async () => {
  const response = deferred()
  const { session } = setup({ mpMe: () => response.promise })
  session.applyProfile(fixture(), 'valid-token')
  const pending = session.refreshProfile()
  assert.equal(session.sessionBusy.value, true)
  response.resolve(fixture({ checkinTotal: 3 })); await pending
  assert.equal(session.sessionBusy.value, false)
  assert.equal(session.profile.value.checkinTotal, 3)
})
await check('logout invalidates a login that is already in flight', async () => {
  const response = deferred()
  const { session } = setup({ mpLogin: () => response.promise })
  const pending = session.loginWithWeChat().catch(() => undefined)
  await tick(); await session.logoutAccount()
  response.resolve(fixture({ token: 'late-token' })); await pending
  assert.equal(session.token.value, '')
  assert.equal(session.profile.value, null)
})
await check('logout discards late query profiles', async () => {
  const response = deferred()
  const { session } = setup({ mpQuery: () => response.promise })
  session.applyProfile(fixture(), 'old-token')
  const pending = session.consumeQuery('aspirin').catch(() => undefined)
  await tick(); await session.logoutAccount()
  response.resolve(fixture({ nickname: 'late response' })); await pending
  assert.equal(session.profile.value, null)
})
await check('late unauthorized responses reuse an already renewed token', async () => {
  const { session, logins } = setup()
  session.applyProfile(fixture(), 'old-token')
  const first = deferred(), second = deferred()
  const attempts = []
  const a = session.withAuth(tok => { attempts.push(tok); return tok === 'old-token' ? first.promise : Promise.resolve('first') })
  const b = session.withAuth(tok => { attempts.push(tok); return tok === 'old-token' ? second.promise : Promise.resolve('second') })
  first.reject(authError()); assert.equal(await a, 'first')
  second.reject(authError()); assert.equal(await b, 'second')
  assert.equal(logins(), 1)
  assert.deepEqual(attempts, ['old-token', 'old-token', 'renewed', 'renewed'])
})
await check('request text containing 401 does not trigger login on a 503 response', async () => {
  const { session, logins } = setup()
  session.applyProfile(fixture(), 'valid-token')
  const error = Object.assign(new Error('upstream error id 4012'), { statusCode: 503 })
  await assert.rejects(session.withAuth(() => Promise.reject(error)), err => err === error)
  assert.equal(logins(), 0)
  assert.equal(session.token.value, 'valid-token')
})
await check('query with zero local quota still reaches the backend', async () => {
  let calls = 0
  const { session } = setup({ mpQuery: async () => { calls++; return fixture() } })
  session.applyProfile(fixture(), 'valid-token')
  await session.consumeQuery('aspirin'); assert.equal(calls, 1)
})
await check('queued level changes cannot silently sign in after logout', async () => {
  const response = deferred(); let writes = 0
  const { session, logins } = setup({ mpSettings: () => { writes++; return response.promise } })
  session.applyProfile(fixture(), 'old-token')
  const first = session.setHospitalLevel('L2'), second = session.setHospitalLevel('L1')
  await tick(); await session.logoutAccount()
  response.resolve(fixture({ hospitalLevel: 'L2' })); await Promise.all([first, second])
  assert.equal(logins(), 0)
  assert.equal(writes, 1)
  assert.equal(session.profile.value, null)
  assert.equal(session.hospitalLevel.value, 'L1')
})
await check('guest hospital level is synchronized when login succeeds', async () => {
  const writes = []
  const { session } = setup({ mpSettings: async (_token, level) => { writes.push(level); return fixture({ hospitalLevel: level }) } })
  await session.setHospitalLevel('L1')
  await session.loginWithWeChat(); await tick()
  assert.deepEqual(writes, ['L1'])
  assert.equal(session.hospitalLevel.value, 'L1')
})

console.log(`${passed} passed, ${failed} failed session lifecycle checks`)
if (failed) process.exitCode = 1
