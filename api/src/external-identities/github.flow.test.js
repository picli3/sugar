import test from 'node:test'
import assert from 'node:assert/strict'
import { githubAdapter } from './github.js'
import { enabledProviders } from './provider.js'
import { createExternalService } from './service.js'

const origin = 'https://sugar.invalid', issuer = 'https://github.com/login/oauth'
const news = { features: false, updates: false, tutorials: false }
const env = { EXTERNAL_GITHUB_ENABLED: 'true', GITHUB_LOGIN_CLIENT_ID: 'Ov23synthetic', GITHUB_LOGIN_CLIENT_SECRET: 'synthetic-secret' }

// GitHub's servers are replaced by a local double; accounts live in memory.
function setup() {
  const github = { user: null, token: { access_token: 'synthetic-token', token_type: 'bearer', scope: '' }, requests: [], down: false }
  const accounts = [], mailbox = [], registration = { enabled: true, origin }
  const request = async (url, options) => {
    github.requests.push(url)
    if (github.down) throw new TypeError('synthetic outage')
    if (url === 'https://api.github.com/user') return Response.json(github.user)
    assert.equal(url, issuer + '/access_token')
    assert.equal(new Headers(options.headers).get('accept'), 'application/json')
    assert.equal(options.body.get('client_id'), env.GITHUB_LOGIN_CLIENT_ID)
    assert.equal(options.body.get('client_secret'), env.GITHUB_LOGIN_CLIENT_SECRET)
    assert.equal(options.body.get('redirect_uri'), origin + '/auth/external/github')
    assert.match(options.body.get('code_verifier'), /^[\w-]{43}$/)
    return Response.json(github.token)
  }
  const service = createExternalService({
    providers: enabledProviders(env, origin, { github: githubAdapter(env, request) }), registration,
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
  async function visit(user, answer = { code: 'synthetic' }, begin = () => service.start({ provider: 'github' })) {
    const { url, cookie } = await begin()
    github.user = user
    const input = { provider: 'github', state: new URL(url).searchParams.get('state'), ...answer }
    return { cookie, input, result: () => service.callback(cookie, input) }
  }
  const enter = async (user, answer) => (await visit(user, answer)).result()
  // Signup always goes through the link that Sugar mails to the address the person writes.
  async function join(user, email) {
    const { cookie, result } = await visit(user)
    assert.deepEqual(await result(), { next: 'email' })
    assert.deepEqual(await service.email(cookie, { email, language: 'es' }), { next: 'verify' })
    const proof = new URL(mailbox.at(-1).url).hash.split('=')[1]
    return { confirm: input => service.confirm(cookie, { language: 'es', news, ...input }), proof }
  }
  return { github, accounts, mailbox, registration, service, visit, enter, join }
}
const person = { id: 1001, login: 'person', type: 'User', email: null }

test('a person with a private email signs up through Sugar and keeps the account after a rename', async () => {
  const { accounts, mailbox, registration, enter, join } = setup()
  const { confirm, proof } = await join(person, 'person@example.invalid')
  assert.equal(accounts.length, 0)
  assert.equal(mailbox[0].email, 'person@example.invalid')
  assert.deepEqual(await confirm({ proof }), { user: 'user-0' })
  assert.deepEqual(accounts, [{ id: 'user-0', email: 'person@example.invalid', provider: 'github', subject: '1001' }])
  registration.enabled = false
  assert.deepEqual(await enter({ ...person, login: 'renamed', email: 'new@example.invalid' }), { user: 'user-0' })
  assert.equal(accounts[0].email, 'person@example.invalid')
  // Someone else taking the old username is another person.
  await assert.rejects(enter({ ...person, id: 2002 }), { status: 403, message: 'externalRegistrationClosed' })
  accounts[0].mfa = true
  assert.deepEqual(await enter(person), { mfaRequired: true })
})

test('a public address is not taken as proof and a matching one never links accounts', async () => {
  const { accounts, enter, join } = setup(), email = 'person@example.invalid'
  accounts.push({ id: 'local', email })
  assert.deepEqual(await enter({ ...person, email }), { next: 'email' })
  const unproved = await join({ ...person, email }, email)
  await assert.rejects(unproved.confirm({}), { status: 400 })
  const { confirm, proof } = await join({ ...person, email }, email)
  await assert.rejects(confirm({ proof }), { status: 409, message: 'externalSignInToLink' })
  assert.deepEqual(accounts, [{ id: 'local', email }])
})

test('linking returns only the identity to the same account and session', async () => {
  const { accounts, service, visit } = setup(), owner = { userId: 'local', sessionId: 'one' }
  const begin = () => service.startLink(owner, 'github')
  const { cookie, input } = await visit(person, undefined, begin)
  assert.deepEqual(await service.finishLink(owner, cookie, input), { provider: 'github', subject: '1001', defaults: { name: 'person', picture: null } })
  const stolen = await visit(person, undefined, begin)
  await assert.rejects(service.finishLink({ ...owner, sessionId: 'two' }, stolen.cookie, stolen.input), { status: 400 })
  const mixed = await visit(person, undefined, begin)
  await assert.rejects(mixed.result(), { status: 400 })
  assert.deepEqual(accounts, [])
})

test('cancellation, foreign issuers, rejected codes and outages create no session', async () => {
  const { github, accounts, enter } = setup()
  accounts.push({ id: 'user-0', email: 'person@example.invalid', provider: 'github', subject: '1001' })
  await assert.rejects(enter(person, { error: 'access_denied' }), { status: 400, message: 'externalCancelled' })
  await assert.rejects(enter(person, { code: 'synthetic', iss: 'https://other.invalid' }), { status: 400, message: 'externalInvalid' })
  assert.deepEqual(github.requests, [])
  // The issuer is optional in the return, and checked when present.
  assert.deepEqual(await enter(person, { code: 'synthetic', iss: issuer }), { user: 'user-0' })
  const token = github.token
  github.token = { error: 'bad_verification_code' } // GitHub reports these with status 200.
  await assert.rejects(enter(person), { status: 400, message: 'externalInvalid' })
  github.token = token
  await assert.rejects(enter({ message: 'Bad credentials' }), { status: 400, message: 'externalInvalid' })
  github.down = true
  await assert.rejects(enter(person), { status: 400, message: 'externalInvalid' })
  github.down = false
  // Authorizing again after revoking it returns the same id.
  assert.deepEqual(await enter(person), { user: 'user-0' })
})
