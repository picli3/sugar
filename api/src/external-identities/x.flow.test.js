import test from 'node:test'
import assert from 'node:assert/strict'
import { enabledProviders } from './provider.js'
import { createExternalService } from './service.js'
import { xAdapter } from './x.js'

const origin = 'https://sugar.invalid', profileUrl = 'https://api.x.com/2/users/me'
const news = { features: false, updates: false, tutorials: false }
const env = { EXTERNAL_X_ENABLED: 'true', X_CLIENT_ID: 'c3ludGhl-dGlj_MTpjaQ', X_CLIENT_SECRET: 'synthetic-secret_value' }

// X's servers are replaced by a local double; accounts live in memory.
function setup() {
  const x = { user: null, status: 200, tokenStatus: 200, requests: [], down: false }
  const accounts = [], mailbox = [], registration = { enabled: true, origin }
  const request = async (url, options) => {
    x.requests.push(url)
    if (x.down) throw new TypeError('synthetic outage')
    if (url === profileUrl) return Response.json(x.status === 200 ? { data: x.user } : { title: 'synthetic problem' }, { status: x.status })
    assert.equal(url, 'https://api.x.com/2/oauth2/token')
    assert.equal(new Headers(options.headers).get('authorization'), 'Basic ' + btoa(env.X_CLIENT_ID + ':' + env.X_CLIENT_SECRET))
    assert.equal(options.body.get('client_secret'), null)
    assert.equal(options.body.get('redirect_uri'), origin + '/auth/external/x')
    assert.match(options.body.get('code_verifier'), /^[\w-]{43}$/)
    if (x.tokenStatus !== 200) return Response.json({ error: 'invalid_request' }, { status: x.tokenStatus })
    return Response.json({ access_token: 'synthetic-token', token_type: 'bearer', expires_in: 7200, scope: 'users.read tweet.read' })
  }
  const providers = enabledProviders(env, origin, { x: xAdapter(env, request) })
  // Any other provider, to check that it does not depend on X.
  providers.set('google', { authorize: async () => ({ url: origin, state: 'state' }), exchange: async () => ({ subject: 'other' }) })
  const service = createExternalService({
    providers, registration,
    sendVerification: async message => { mailbox.push(message) },
    identities: { async createVerified({ provider, subject, verifiedEmail }) {
      if (accounts.some(a => a.email === verifiedEmail)) return null
      accounts.push({ id: 'user-' + accounts.length, email: verifiedEmail, provider, subject })
      return accounts.at(-1).id
    } },
    async login({ provider, subject }) {
      const account = accounts.find(a => a.provider === provider && a.subject === subject)
      return account && (account.mfa ? { mfaRequired: true } : { user: account.id })
    },
  })
  async function visit(user, answer = { code: 'synthetic' }, begin = () => service.start({ provider: 'x' })) {
    const { url, cookie } = await begin()
    x.user = user
    const input = { provider: 'x', state: new URL(url).searchParams.get('state'), ...answer }
    return { cookie, input, result: () => service.callback(cookie, input) }
  }
  const enter = async (user, answer) => (await visit(user, answer)).result()
  // Signup always goes through the link that Sugar mails to the address the person writes.
  async function join(user, email) {
    const { cookie, result } = await visit(user)
    assert.deepEqual(await result(), { next: 'email' })
    assert.deepEqual(await service.email(cookie, { email, language: 'en' }), { next: 'verify' })
    const proof = new URL(mailbox.at(-1).url).hash.split('=')[1]
    return { confirm: input => service.confirm(cookie, { language: 'en', news, ...input }), proof }
  }
  return { x, accounts, mailbox, registration, service, visit, enter, join }
}
const person = { id: '2244994945', name: 'Person', username: 'person' }

test('signup verifies the email in Sugar and a changed alias keeps the account', async () => {
  const { accounts, mailbox, registration, enter, join } = setup()
  const { confirm, proof } = await join(person, 'person@example.invalid')
  assert.equal(accounts.length, 0)
  assert.equal(mailbox[0].email, 'person@example.invalid')
  assert.deepEqual(await confirm({ proof }), { user: 'user-0' })
  assert.deepEqual(accounts, [{ id: 'user-0', email: 'person@example.invalid', provider: 'x', subject: person.id }])
  registration.enabled = false
  assert.deepEqual(await enter({ ...person, username: 'renamed' }), { user: 'user-0' })
  // Someone else taking the old alias is another person.
  await assert.rejects(enter({ ...person, id: '3355' }), { status: 403, message: 'externalRegistrationClosed' })
  accounts[0].mfa = true
  assert.deepEqual(await enter(person), { mfaRequired: true })
})

test('signup needs the mailed proof and a local account with that address is never linked', async () => {
  const { accounts, enter, join } = setup(), email = 'person@example.invalid'
  accounts.push({ id: 'local', email })
  assert.deepEqual(await enter({ ...person, confirmed_email: email }), { next: 'email' })
  const unproved = await join(person, email)
  await assert.rejects(unproved.confirm({}), { status: 400 })
  const { confirm, proof } = await join(person, email)
  await assert.rejects(confirm({ proof }), { status: 409, message: 'externalSignInToLink' })
  assert.deepEqual(accounts, [{ id: 'local', email }])
})

test('linking returns only the identity to the same account and session', async () => {
  const { service, visit } = setup(), owner = { userId: 'local', sessionId: 'one' }
  const begin = () => service.startLink(owner, 'x')
  const { cookie, input } = await visit(person, undefined, begin)
  assert.deepEqual(await service.finishLink(owner, cookie, input), { provider: 'x', subject: person.id })
  const stolen = await visit(person, undefined, begin)
  await assert.rejects(service.finishLink({ ...owner, sessionId: 'two' }, stolen.cookie, stolen.input), { status: 400 })
})

test('cancellation, revocation, provider limits and outages create no session and leave other providers working', async () => {
  const { x, accounts, service, enter } = setup(), invalid = { status: 400, message: 'externalInvalid' }
  accounts.push({ id: 'user-0', email: 'person@example.invalid', provider: 'x', subject: person.id },
    { id: 'user-1', email: 'other@example.invalid', provider: 'google', subject: 'other' })
  await assert.rejects(enter(person, { error: 'access_denied' }), { status: 400, message: 'externalCancelled' })
  await assert.rejects(enter(person, { code: 'synthetic', iss: 'https://other.invalid' }), invalid)
  assert.deepEqual(x.requests, [])
  x.tokenStatus = 400 // Expired code: X gives 30 seconds.
  await assert.rejects(enter(person), invalid)
  assert.equal(x.requests.includes(profileUrl), false)
  x.tokenStatus = 200
  for (x.status of [401, 402, 403, 429, 503]) {
    x.requests.length = 0
    await assert.rejects(enter(person), invalid)
    assert.equal(x.requests.length, 2)
  }
  x.down = true
  await assert.rejects(enter(person), invalid)
  const { cookie } = await service.start({ provider: 'google' })
  assert.deepEqual(await service.callback(cookie, { provider: 'google', state: 'state', code: 'synthetic' }), { user: 'user-1' })
  x.down = false
  x.status = 200
  // Authorizing again after revoking it returns the same id.
  assert.deepEqual(await enter(person), { user: 'user-0' })
})
