import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { componentLoader } from '../test-support/components.mjs'

const source = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
function memory() {
  const data = new Map()
  return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) }
}
function api(...answers) {
  const sent = []
  return { sent, request: async (path, init) => {
    sent.push([path, init.body ? JSON.parse(init.body) : null])
    const [status, body, headers] = answers.shift()
    return new Response(JSON.stringify(body), { status, headers })
  } }
}
const entry = { kind: 'callback', provider: 'google', params: { state: 'synthetic-state', code: 'synthetic-code' } }

test('only the return of the link started in this tab opens Settings, once', async t => {
  const { markLink, takeLinkReturn } = await (await componentLoader(t)).load('accessMethods.ts')
  const store = memory()
  assert.equal(takeLinkReturn(entry, store), null)
  markLink('google', store)
  assert.deepEqual([...store.data.values()], ['google'])
  assert.equal(takeLinkReturn(entry, store), entry)
  assert.equal(takeLinkReturn(entry, store), null)
  for (const other of [null, { kind: 'proof', proof: 'p' }, { ...entry, provider: 'x' }, { ...entry, provider: null }]) {
    markLink('google', store)
    assert.equal(takeLinkReturn(other, store), null)
    assert.equal(store.data.size, 0)
  }
  markLink('google', store); markLink(null, store)
  assert.equal(takeLinkReturn(entry, store), null)
  assert.equal(takeLinkReturn(entry, null), null)
})

test('linking opens only the chosen provider and returns through its own endpoint', async t => {
  const { accessFailure, finishLink, startLink } = await (await componentLoader(t)).load('accessMethods.ts')
  const server = api([200, { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=1' }], [200, { linked: 'google' }], [200, { url: 'https://evil.invalid/' }])
  assert.match(await startLink('google', { currentPassword: 'p' }, server.request), /^https:\/\/accounts\.google\.com\//)
  await finishLink(entry, server.request)
  await assert.rejects(startLink('google', {}, server.request), error => accessFailure(error).key === 'accessFailed')
  assert.deepEqual(server.sent.slice(0, 2), [['/api/me/access/link', { provider: 'google', currentPassword: 'p' }],
    ['/api/me/access/link/complete', { provider: 'google', ...entry.params }]])
  await assert.rejects(finishLink({ ...entry, params: null }, server.request), error => accessFailure(error).key === 'accessInvalid')
  assert.equal(server.sent.length, 3)
})

test('answers are reduced to known values and failures to translated messages', async t => {
  const { load } = await componentLoader(t)
  const { accessFailure, accessStatus, addPassword, unlinkMethod } = await load('accessMethods.ts')
  const status = await accessStatus(api([200, { password: 'yes', methods: [{ provider: 'evil' }, { provider: 'x', available: true, linkedAt: null, removable: false }] }]).request)
  assert.deepEqual(status, { password: false, mfa: false, recent: false, methods: [{ provider: 'x', available: true, linkedAt: null, removable: false }] })
  const { messages } = await load('i18n.ts')
  assert.deepEqual(Object.keys(messages.es).filter(key => key.startsWith('access')), Object.keys(messages.en).filter(key => key.startsWith('access')))
  for (const [code, error, key] of [[409, 'accessLastMethod', 'accessLastMethod'], [409, 'accessIdentityTaken', 'accessIdentityTaken'], [403, 'accessRecentRequired', 'accessRecentRequired'],
    [400, 'accessPasswordInvalid', 'mfaPasswordInvalid'], [400, 'mfaInvalid', 'mfaInvalid'], [429, 'mfaRateLimited', 'mfaRateLimited'], [400, 'externalCancelled', 'accessCancelled'],
    [429, 'other', 'rateLimitWait'], [500, 'internal detail', 'accessFailed'], [400, 'toString', 'accessFailed']]) {
    await assert.rejects(unlinkMethod('x', {}, api([code, { error }, { 'Retry-After': '9' }]).request), failure => {
      assert.deepEqual(accessFailure(failure), { key, wait: '9' })
      return true
    })
    for (const language of ['es', 'en']) assert.ok(messages[language][key], key)
  }
  const added = api([200, { password: true }])
  await addPassword('a-long-password', { code: '1' }, added.request)
  assert.deepEqual(added.sent, [['/api/me/access/password', { newPassword: 'a-long-password', code: '1' }]])
})

test('the card renders in both languages and the screens never log or keep the provider return', async t => {
  const { load, render } = await componentLoader(t)
  const { messages } = await load('i18n.ts')
  for (const language of ['es', 'en']) assert.ok((await render('AccessMethods.vue', { language, callback: null })).includes(messages[language].accessTitle))
  for (const name of ['accessMethods.ts', 'AccessMethods.vue']) assert.doesNotMatch(source(name), /console\.|localStorage|v-html/, name)
  assert.equal(source('accessMethods.ts').match(/\.setItem\(/g).length, 1)
  assert.match(source('App.vue'), /if \(externalEntry && !linkReturn\.value\)/)
})
