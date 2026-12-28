import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { googleAdapter } from './google.js'
import { enabledProviders } from './provider.js'
import { createExternalService } from './service.js'

const origin = 'https://sugar.invalid', issuer = 'https://accounts.google.com'
const news = { features: false, updates: false, tutorials: false }
const env = { EXTERNAL_GOOGLE_ENABLED: 'true', GOOGLE_CLIENT_ID: '123-synthetic.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'synthetic-secret' }

// Google's servers are replaced by a local double; accounts live in memory.
function setup() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const google = { claims: {}, nonce: null, requests: [], down: false }, accounts = [], mailbox = [], registration = { enabled: true, origin }
  const request = async (url, options) => {
    google.requests.push(url)
    if (google.down) throw new TypeError('synthetic outage')
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [publicKey.export({ format: 'jwk' })] })
    assert.equal(url, 'https://oauth2.googleapis.com/token')
    assert.equal(options.body.get('client_id'), env.GOOGLE_CLIENT_ID)
    assert.equal(options.body.get('client_secret'), env.GOOGLE_CLIENT_SECRET)
    assert.equal(options.body.get('redirect_uri'), origin + '/auth/external/google')
    const id_token = jwt.sign({ iss: issuer, aud: env.GOOGLE_CLIENT_ID, nonce: google.nonce, ...google.claims }, privateKey, { algorithm: 'RS256', expiresIn: 60 })
    return Response.json({ access_token: 'unused', token_type: 'Bearer', id_token })
  }
  const service = createExternalService({
    providers: enabledProviders(env, origin, { google: { ...googleAdapter(env), request } }), registration,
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
  async function visit(claims, answer = { code: 'synthetic' }) {
    const { url, cookie } = await service.start({ provider: 'google' })
    const target = new URL(url)
    google.claims = claims
    google.nonce = target.searchParams.get('nonce')
    const result = () => service.callback(cookie, { provider: 'google', state: target.searchParams.get('state'), ...answer })
    return { target, cookie, result }
  }
  const enter = async claims => (await visit(claims)).result()
  return { google, accounts, mailbox, registration, service, visit, enter }
}
const person = { sub: '1001', email: 'person@gmail.com', email_verified: true }

test('signup, return and a changed address keep the same Google account', async () => {
  const { accounts, registration, service, visit, enter } = setup()
  const { target, cookie, result } = await visit(person, { code: 'synthetic', iss: issuer })
  assert.equal(target.origin + target.pathname, issuer + '/o/oauth2/v2/auth')
  assert.equal(target.searchParams.get('scope'), 'openid email profile')
  assert.equal(target.searchParams.get('access_type'), null)
  assert.deepEqual(await result(), { next: 'confirm' })
  assert.equal(accounts.length, 0)
  assert.deepEqual(await service.confirm(cookie, { language: 'es', news }), { user: 'user-0' })
  registration.enabled = false
  assert.deepEqual(await enter(person), { user: 'user-0' })
  assert.deepEqual(await enter({ ...person, email: 'renamed@gmail.com' }), { user: 'user-0' })
  assert.equal(accounts[0].email, person.email)
  accounts[0].mfa = true
  assert.deepEqual(await enter(person), { mfaRequired: true })
})

test('a matching address never links and an address Google does not control is verified by mail', async () => {
  const { accounts, mailbox, service, visit } = setup()
  accounts.push({ id: 'local', email: person.email })
  const match = await visit(person)
  assert.deepEqual(await match.result(), { next: 'confirm' })
  await assert.rejects(service.confirm(match.cookie, { language: 'es', news }), { status: 409, message: 'externalSignInToLink' })
  assert.deepEqual(accounts, [{ id: 'local', email: person.email }])
  const other = await visit({ ...person, email: 'person@other.invalid' })
  assert.deepEqual(await other.result(), { next: 'email' })
  await service.email(other.cookie, { email: 'person@other.invalid', language: 'es' })
  assert.equal(mailbox.length, 1)
  await assert.rejects(service.confirm(other.cookie, { language: 'es', news }), { status: 400 })
  assert.equal(accounts.length, 1)
})

test('cancellation, revoked consent, forged claims and outages create no session', async () => {
  const { google, accounts, visit, enter } = setup()
  accounts.push({ id: 'user-0', email: person.email, provider: 'google', subject: person.sub })
  await assert.rejects((await visit(person, { error: 'access_denied' })).result(), { status: 400, message: 'externalCancelled' })
  await assert.rejects((await visit(person, { code: 'synthetic', iss: 'https://other.invalid' })).result(), { status: 400 })
  assert.deepEqual(google.requests, [])
  for (const change of [{ iss: 'https://other.invalid' }, { aud: 'other' }, { nonce: 'other' }, { sub: '' }]) {
    await assert.rejects(enter({ ...person, ...change }), { status: 400, message: 'externalInvalid' })
  }
  google.down = true
  await assert.rejects(enter(person), { status: 400, message: 'externalInvalid' })
  google.down = false
  // Consent given again after revoking it returns the same stable subject.
  assert.deepEqual(await enter(person), { user: 'user-0' })
})
