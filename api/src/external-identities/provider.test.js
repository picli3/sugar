import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import jwt from 'jsonwebtoken'
import * as oauth from 'oauth4webapi'
import { enabledProviders } from './provider.js'
import { createExternalService, lifetime } from './service.js'

const origin = 'https://sugar.invalid', issuer = 'https://provider.invalid'
const env = { EXTERNAL_GOOGLE_ENABLED: 'true' }

test('providers are opt-in and require a trusted server adapter and origin', () => {
  assert.equal(enabledProviders({}, '', {}).size, 0)
  for (const [config, base] of [[env, origin], [env, 'http://sugar.invalid'], [{ EXTERNAL_X_ENABLED: 'yes' }, origin]]) {
    assert.throws(() => enabledProviders(config, base, {}), { code: 'SECRET_CONFIG' })
  }
})

test('OIDC binds the callback, PKCE, nonce, issuer, audience and signing key', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const otherKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
  let flow, overrides, key, challenge
  const google = {
    server: { issuer, authorization_endpoint: issuer + '/auth', token_endpoint: issuer + '/token', jwks_uri: issuer + '/keys' },
    client: { client_id: 'test-client' }, authenticate: oauth.None(), scopes: ['openid','email'],
    request: async (url, options) => {
      if (url === issuer + '/keys') return Response.json({ keys: [publicKey.export({ format: 'jwk' })] })
      assert.equal(url, issuer + '/token')
      assert.equal(options.body.get('redirect_uri'), origin + '/auth/external/google')
      assert.equal(await oauth.calculatePKCECodeChallenge(options.body.get('code_verifier')), challenge)
      const id_token = jwt.sign({ iss: issuer, sub: 'one', aud: 'test-client', nonce: flow.nonce,
        email: 'one@example.invalid', email_verified: true, ...overrides }, key, { algorithm: 'RS256', expiresIn: 60 })
      return Response.json({ access_token: 'unused', token_type: 'Bearer', id_token })
    },
  }
  const adapter = enabledProviders(env, origin, { google }).get('google')
  flow = await adapter.authorize()
  const params = new URL(flow.url).searchParams
  challenge = params.get('code_challenge')
  assert.equal(params.get('code_challenge_method'), 'S256')
  assert.equal(params.get('nonce'), flow.nonce)
  const exchange = () => adapter.exchange(flow, { state: flow.state, code: 'synthetic' })
  key = privateKey
  assert.deepEqual(await exchange(), { subject: 'one', verifiedEmail: 'one@example.invalid' })
  overrides = { email_verified: false }
  assert.equal((await exchange()).verifiedEmail, undefined)
  for (overrides of [{ nonce: 'unexpected' }, { iss: 'https://other.invalid' }, { aud: 'other' }]) await assert.rejects(exchange)
  overrides = {}
  key = otherKey
  await assert.rejects(exchange)
})

test('attempts expire and never accept linking, a custom return URL, a foreign browser or a replay', async () => {
  let now = 0, exchanges = 0
  const adapter = { authorize: async () => ({ url: origin, state: 'state' }),
    exchange: async () => { exchanges++; return { subject: '123' } } }
  const service = createExternalService({ providers: new Map([['github', adapter]]), clock: () => now,
    registration: { enabled: false }, login: async () => null })
  const start = () => service.start({ provider: 'github' })
  const callback = (cookie, extra = {}) => service.callback(cookie, { provider: 'github', state: 'state', code: 'demo', ...extra })
  for (const extra of [{ intent: 'link' }, { redirect: 'https://other.invalid' }]) {
    await assert.rejects(service.start({ provider: 'github', ...extra }), { status: 400 })
  }
  const { cookie } = await start()
  await assert.rejects(callback('a'.repeat(43)), { status: 400 })
  now += lifetime
  await assert.rejects(callback(cookie), { status: 400 })
  for (const invalid of [{ state: 'other' }, { provider: 'x' }, { error: 'access_denied', code: '' }]) {
    const attempt = await start()
    await assert.rejects(callback(attempt.cookie, invalid), { status: 400 })
    await assert.rejects(callback(attempt.cookie), { status: 400 })
  }
  assert.equal(exchanges, 0)
  const fresh = await start()
  await Promise.all([403,400].map(status => assert.rejects(callback(fresh.cookie), { status })))
  assert.equal(exchanges, 1)
})
