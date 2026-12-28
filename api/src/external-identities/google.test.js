import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadSecretFiles } from '../config/secrets.js'
import { googleAdapter, googleEmail } from './google.js'

const env = { EXTERNAL_GOOGLE_ENABLED: 'true', GOOGLE_CLIENT_ID: '123-synthetic.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'synthetic-secret' }

test('Google stays off by default and ignores unused credentials', () => {
  for (const flag of [undefined, '', 'false']) {
    assert.equal(googleAdapter({ ...env, EXTERNAL_GOOGLE_ENABLED: flag, GOOGLE_CLIENT_ID: 'broken' }), undefined)
  }
})

test('enabling Google requires its own valid client and never echoes the values', () => {
  for (const change of [{ GOOGLE_CLIENT_ID: '' }, { GOOGLE_CLIENT_ID: 'Iv1.github' }, { GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID + '\n' },
    { GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID + '.evil.invalid' }, { GOOGLE_CLIENT_SECRET: '' }, { GOOGLE_CLIENT_SECRET: 'private\nvalue' }]) {
    const [name, value] = Object.entries(change)[0]
    assert.throws(() => googleAdapter({ ...env, ...change }), e => {
      assert.equal(e.code, 'SECRET_CONFIG')
      assert.ok(e.message.endsWith(name))
      return !value || !e.message.includes(value)
    })
  }
})

test('the adapter requests identity and profile using fixed Google endpoints', () => {
  const { server, client, scopes } = googleAdapter(env)
  assert.deepEqual(scopes, ['openid', 'email', 'profile'])
  assert.equal(client.client_id, env.GOOGLE_CLIENT_ID)
  assert.equal(server.issuer, 'https://accounts.google.com')
  for (const url of [server.authorization_endpoint, server.token_endpoint, server.jwks_uri]) {
    assert.match(new URL(url).hostname, /^(accounts\.google|oauth2\.googleapis|www\.googleapis)\.com$/)
    assert.equal(new URL(url).protocol, 'https:')
  }
})

test('only addresses Google controls skip verification by mail', () => {
  const claims = { email: 'One@gmail.com', email_verified: true }
  assert.equal(googleEmail(claims), claims.email)
  assert.equal(googleEmail({ ...claims, email: 'one@work.invalid', hd: 'work.invalid' }), 'one@work.invalid')
  for (const change of [{ email_verified: false }, { email_verified: 'true' }, { email_verified: undefined }, { email: undefined },
    { email: 'one@other.invalid' }, { email: 'one@notgmail.com' }, { email: 'one@gmail.com.evil.invalid' },
    { email: 'one@other.invalid', hd: '' }, { email: 'one@other.invalid', hd: true }]) {
    assert.equal(googleEmail({ ...claims, ...change }), undefined)
  }
})

test('the client secret can come from a protected file', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sugar-google-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'private-input')
  fs.writeFileSync(file, env.GOOGLE_CLIENT_SECRET + '\n', { mode: 0o600 })
  const loaded = { ...env, GOOGLE_CLIENT_SECRET: '', GOOGLE_CLIENT_SECRET_FILE: file }
  loadSecretFiles(loaded)
  assert.equal(googleAdapter(loaded).clientSecret, env.GOOGLE_CLIENT_SECRET)
  assert.throws(() => loadSecretFiles({ ...env, GOOGLE_CLIENT_SECRET_FILE: file }), { code: 'SECRET_CONFIG' })
})
