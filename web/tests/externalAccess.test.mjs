import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Script } from 'node:vm'
import { createExternalFlow, enabledExternal, externalFailure, isProviderUrl, returnTarget, saveExternalReturn, startExternal, takeExternalEntry, takeExternalReturn } from '../src/externalAccess.ts'
import { takeGithubCallback } from '../src/github.ts'
import { componentLoader } from '../test-support/components.mjs'

const source = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
const state = 's'.repeat(43), proof = 'p'.repeat(43)
const owner = '22ff1d19-878b-42da-bd27-ac4caaee99bb', id = 'f6a5b219-2bab-4620-88ad-9a66c3cf0d82'
const user = { id: owner, email: 'demo@example.invalid', role: 'dev', language: 'es', theme: 'light' }

function take(pathname, search = '', hash = '') {
  const calls = []
  const entry = takeExternalEntry({ pathname, search, hash }, { replaceState: (...args) => calls.push(args) })
  return { entry, calls }
}
// Synthetic API: answers in order and records what the browser sent.
function api(...answers) {
  const sent = []
  const request = async (path, init) => {
    sent.push([path, JSON.parse(init.body)])
    assert.equal(init.method, 'POST')
    assert.equal(init.credentials, 'same-origin')
    const [status, body, headers] = answers.shift()
    if (status === 0) throw new TypeError('network')
    return new Response(JSON.stringify(body), { status, headers })
  }
  return { sent, request }
}
const callbackEntry = () => take('/auth/external/google', `?code=synthetic&state=${state}`).entry
function flow(entry, ...answers) {
  const server = api(...answers), done = []
  return { ...server, done, flow: createExternalFlow(entry, result => { done.push(result) }, server.request) }
}

test('the provider return is read once and the address is cleaned at once', () => {
  const { entry, calls } = take('/auth/external/google', `?code=synthetic&state=${state}&iss=https%3A%2F%2Fissuer.invalid&scope=email&next=https%3A%2F%2Fevil.invalid`, '#x')
  // Unknown values, such as a destination, are dropped.
  assert.deepEqual(entry, { kind: 'callback', provider: 'google', params: { state, code: 'synthetic', iss: 'https://issuer.invalid' } })
  assert.deepEqual(calls, [[null, '', '/']])
  assert.deepEqual(take('/auth/external/x', `?error=access_denied&state=${state}`).entry.params, { state, error: 'access_denied' })
})

test('malformed returns are cleaned and never sent', async () => {
  for (const [path, search] of [
    ['/auth/external/google', ''], ['/auth/external/google', '?code=a'], ['/auth/external/google', '?state=a'],
    ['/auth/external/google', '?code=a&code=b&state=c'], ['/auth/external/google', '?code=a&error=b&state=c'],
    ['/auth/external/google', '?state=c&code=' + 'a'.repeat(2049)], ['/auth/external/other', '?code=a&state=c'],
    ['/auth/external/toString', '?code=a&state=c'], ['/auth/external', '?code=a&state=c'],
  ]) {
    const { entry, calls } = take(path, search)
    assert.equal(entry.params, null, path + search)
    assert.deepEqual(calls, [[null, '', '/']])
    const attempt = flow(entry)
    await attempt.flow.callback()
    assert.equal(attempt.flow.state.step, 'failed')
    assert.equal(attempt.flow.state.failure.key, 'externalInvalid')
    assert.equal(attempt.sent.length, 0)
  }
})

test('the email proof is removed from the address and malformed proofs do not spend the attempt', () => {
  const { entry, calls } = take('/', '', '#external-verify=' + proof)
  assert.deepEqual(entry, { kind: 'proof', proof })
  assert.deepEqual(calls, [[null, '', '/']])
  const broken = take('/', '?a=1', '#external-verify=short')
  assert.deepEqual(broken.entry, { kind: 'proof', proof: null })
  assert.deepEqual(broken.calls, [[null, '', '/?a=1']])
  assert.equal(createExternalFlow(broken.entry, () => {}).state.step, 'failed')
  const other = take('/', '?share=x', '#verify-email=1')
  assert.equal(other.entry, null)
  assert.equal(other.calls.length, 0)
})

test('sign-in and repository callbacks never take each other', () => {
  const history = { replaceState: () => assert.fail('must not touch the address') }
  assert.equal(takeExternalEntry({ pathname: '/oauth/github/callback', search: `?code=a&state=${state}`, hash: '' }, history), null)
  assert.equal(takeGithubCallback({ pathname: '/auth/external/github', search: `?code=a&state=${state}`, hash: '' }, history), null)
})

test('only known providers are listed and only their HTTPS addresses are opened', async () => {
  assert.deepEqual(enabledExternal(['x', 'evil', 'google', '__proto__']), ['google', 'x'])
  for (const value of [undefined, null, 'google', {}, []]) assert.deepEqual(enabledExternal(value), [])
  assert.ok(isProviderUrl('google', 'https://accounts.google.com/o/oauth2/v2/auth?state=1'))
  assert.ok(isProviderUrl('github', 'https://github.com/login/oauth/authorize'))
  assert.ok(isProviderUrl('x', 'https://x.com/i/oauth2/authorize'))
  for (const url of ['http://accounts.google.com/', 'https://accounts.google.com.evil.invalid/', 'https://a@accounts.google.com/', 'https://accounts.google.com:8443/',
    'https://github.com/', '//accounts.google.com/', 'javascript:alert(1)', '/relative', undefined]) {
    assert.equal(isProviderUrl('google', url), false, String(url))
    await assert.rejects(startExternal('google', api([200, { url }]).request), error => externalFailure(error).key === 'externalTemporary')
  }
  const ok = api([200, { url: 'https://github.com/login/oauth/authorize?state=1' }])
  assert.match(await startExternal('github', ok.request), /^https:\/\/github\.com\//)
  assert.deepEqual(ok.sent, [['/api/auth/external/start', { provider: 'github' }]])
})

test('the tab only keeps the language and a validated project, once', () => {
  const data = new Map()
  const store = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) }
  saveExternalReturn('en', { owner, id, code: 'secret', url: 'https://evil.invalid' }, store)
  assert.deepEqual(JSON.parse([...data.values()][0]), { language: 'en', target: { owner, id } })
  assert.deepEqual(takeExternalReturn(store), { language: 'en', target: { owner, id } })
  assert.equal(data.size, 0)
  for (const saved of ['{', 'null', '{"language":"fr","target":{"owner":"a","id":"//evil.invalid"}}']) {
    data.set('sugar:external-return', saved)
    assert.deepEqual(takeExternalReturn(store), { language: null, target: null })
    assert.equal(data.size, 0)
  }
  assert.equal(returnTarget({ owner, id: '../users' }), null)
  assert.deepEqual(takeExternalReturn(null), { language: null, target: null })
})

test('a linked account signs in without asking for preferences, and MFA goes to its own screen', async () => {
  const linked = flow(callbackEntry(), [200, user])
  await linked.flow.callback()
  await linked.flow.callback()
  assert.deepEqual(linked.sent, [['/api/auth/external/callback', { provider: 'google', state, code: 'synthetic' }]])
  assert.deepEqual(linked.done, [user])
  assert.ok(!JSON.stringify(linked.flow.state).includes('synthetic'))
  const challenge = { mfaRequired: true, challenge: 'c', expiresAt: '2030-01-01T00:00:00Z' }
  const second = flow(callbackEntry(), [202, challenge])
  await second.flow.callback()
  assert.deepEqual(second.done, [challenge])
})

test('a new account confirms its language and the three preferences, enabled by default', async () => {
  const signup = flow(callbackEntry(), [202, { next: 'confirm' }], [429, {}, { 'Retry-After': '7' }], [200, user])
  await signup.flow.callback()
  assert.equal(signup.flow.state.step, 'confirm')
  assert.deepEqual({ ...signup.flow.state.news }, { features: true, updates: true, tutorials: true })
  signup.flow.state.news.updates = false
  await signup.flow.confirm('en')
  // A rate limit doesn't use the attempt: the form and choices stay.
  assert.equal(signup.flow.state.step, 'confirm')
  assert.deepEqual({ ...signup.flow.state.failure }, { key: 'rateLimitWait', wait: '7' })
  await signup.flow.confirm('en')
  assert.deepEqual(signup.sent[2], ['/api/auth/external/confirm', { language: 'en', news: { features: true, updates: false, tutorials: true } }])
  assert.deepEqual(signup.done, [user])
})

test('a provider without a verified email goes through the mailbox', async () => {
  const signup = flow(callbackEntry(), [202, { next: 'email' }], [400, { error: 'Correo inválido / Invalid email' }], [202, { next: 'verify' }])
  await signup.flow.callback()
  signup.flow.state.email = 'demo@example.invalid'
  await signup.flow.email('es')
  assert.equal(signup.flow.state.step, 'email')
  assert.equal(signup.flow.state.failure.key, 'externalEmailInvalid')
  await signup.flow.email('es')
  assert.deepEqual(signup.sent[2], ['/api/auth/external/email', { email: 'demo@example.invalid', language: 'es' }])
  assert.equal(signup.flow.state.step, 'sent')
  const link = flow({ kind: 'proof', proof }, [200, user])
  await link.flow.callback()
  assert.equal(link.flow.state.step, 'confirm')
  await link.flow.confirm('es')
  assert.equal(link.sent.length, 1)
  assert.equal(link.sent[0][1].proof, proof)
  assert.deepEqual(link.done, [user])
})

test('failures use fixed messages and never repeat the provider return', async () => {
  for (const [answer, key] of [
    [[400, { error: 'externalCancelled' }], 'externalCancelled'], [[409, { error: 'externalSignInToLink' }], 'externalSignInToLink'],
    [[403, { error: 'externalRegistrationClosed' }], 'externalRegistrationClosed'], [[401, { error: 'externalDenied' }], 'externalDenied'],
    [[400, { error: 'externalInvalid' }], 'externalInvalid'], [[429, { error: 'mfaRateLimited' }], 'mfaRateLimited'],
    [[429, { error: 'externalBusy' }], 'rateLimitWait'], [[503, { error: 'internal detail' }], 'externalTemporary'],
    [[0], 'externalTemporary'], [[200, {}], 'externalTemporary'], [[202, { next: 'verify' }], 'externalTemporary'],
  ]) {
    const attempt = flow(callbackEntry(), answer)
    await attempt.flow.callback()
    await attempt.flow.callback()
    assert.equal(attempt.flow.state.step, 'failed', key)
    assert.equal(attempt.flow.state.failure.key, key)
    assert.equal(attempt.flow.state.busy, false)
    assert.equal(attempt.sent.length, 1)
    assert.equal(attempt.done.length, 0)
  }
  const conflict = flow({ kind: 'proof', proof }, [0], [409, { error: 'externalSignInToLink' }])
  await conflict.flow.confirm('es')
  assert.equal(conflict.flow.state.step, 'confirm')
  await conflict.flow.confirm('es')
  assert.equal(conflict.flow.state.step, 'failed')
})

test('screens show only enabled providers, with labels, in both languages', async t => {
  const { load, render } = await componentLoader(t)
  const { messages } = await load('i18n.ts')
  const external = Object.keys(messages.es).filter(key => key.startsWith('external'))
  assert.deepEqual(external, Object.keys(messages.en).filter(key => key.startsWith('external')))
  assert.ok(external.length > 20)
  const registration = { token: '', enabled: true, target: null }
  for (const language of ['es', 'en']) {
    const none = await render('RegistrationForm.vue', { ...registration, language, providers: [] })
    assert.doesNotMatch(none, /external-/)
    assert.equal(none, await render('RegistrationForm.vue', { token: '', enabled: true, language }))
    for (const hidden of [{ enabled: false }, { token: 'a'.repeat(64) }]) {
      assert.doesNotMatch(await render('RegistrationForm.vue', { ...registration, language, providers: ['google'], ...hidden }), /external-/)
    }
    const html = await render('RegistrationForm.vue', { ...registration, language, providers: ['google', 'x'] })
    assert.ok(html.includes(messages[language].externalContinue.replace('{provider}', 'Google')))
    assert.ok(html.includes(messages[language].externalContinue.replace('{provider}', 'X')))
    assert.doesNotMatch(html, /GitHub/)
    assert.match(html, /role="group" aria-label="[^"]+"/)
    assert.equal(html.match(/<svg[^>]*aria-hidden="true"/g).length, 2)

    const { createExternalFlow: create } = await load('externalAccess.ts')
    const access = (flow, providers = ['google']) => render('ExternalAccess.vue', { flow, providers, target: null, language })
    const attempt = create(callbackEntry(), () => {}, api([202, { next: 'email' }]).request)
    const waiting = await access(attempt)
    assert.match(waiting, /role="status"/)
    assert.doesNotMatch(waiting, /<button|synthetic/)
    await attempt.callback()
    assert.match(await access(attempt), /<input[^>]*type="email"/)
    const confirm = await access(create({ kind: 'proof', proof }, () => {}))
    assert.equal(confirm.match(/role="checkbox"[^>]*aria-checked="true"|aria-checked="true"[^>]*role="checkbox"/g)?.length, 3)
    assert.match(confirm, /role="combobox"/)
    assert.ok(!confirm.includes(proof))
    const retryable = create(callbackEntry(), () => {}, api([503, {}]).request)
    await retryable.callback()
    assert.match(await access(retryable), /role="alert"[\s\S]*data-provider="google"/)
    assert.doesNotMatch(await access(retryable, []), /external-providers/)
    const closed = create(callbackEntry(), () => {}, api([403, { error: 'externalRegistrationClosed' }]).request)
    await closed.callback()
    assert.doesNotMatch(await access(closed), /data-provider/)
  }
})

test('the browser walkthrough parses, since it runs outside this suite', () => {
  assert.doesNotThrow(() => new Script(readFileSync(new URL('../test-support/external-access.cjs', import.meta.url), 'utf8')))
})

test('the shell hides the block without providers and never logs or stores the return', () => {
  assert.match(source('App.vue'), /<ExternalProviders v-if="externalProviders\.length"/)
  for (const name of ['externalAccess.ts', 'ExternalAccess.vue', 'ExternalProviders.vue']) assert.doesNotMatch(source(name), /console\.|localStorage|v-html/, name)
  assert.equal(source('externalAccess.ts').match(/\.setItem\(/g).length, 1)
})
