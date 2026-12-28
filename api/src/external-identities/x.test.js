import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createApp } from '../app.js'
import { loadSecretFiles } from '../config/secrets.js'
import { enabledProviders } from './provider.js'
import { xAdapter } from './x.js'

const origin = 'https://sugar.invalid'
const env = { EXTERNAL_X_ENABLED: 'true', X_CLIENT_ID: 'c3ludGhl-dGlj_MTpjaQ', X_CLIENT_SECRET: 'synthetic-secret_value' }

test('X stays off by default and ignores unused credentials', () => {
  for (const flag of [undefined, '', 'false']) assert.equal(xAdapter({ ...env, EXTERNAL_X_ENABLED: flag, X_CLIENT_ID: 'not valid' }), undefined)
})

test('enabling X requires its own valid client and never echoes the values', () => {
  for (const [name, value] of [['X_CLIENT_ID', ''], ['X_CLIENT_ID', 'with:colon'], ['X_CLIENT_ID', env.X_CLIENT_ID + '\n'],
    ['X_CLIENT_SECRET', ''], ['X_CLIENT_SECRET', 'private\nvalue']]) {
    assert.throws(() => xAdapter({ ...env, [name]: value }), e => {
      assert.equal(e.code, 'SECRET_CONFIG')
      assert.ok(e.message.endsWith(name))
      return !value || !e.message.includes(value)
    })
  }
})

test('the authorization asks only for the two read scopes that identification needs', async () => {
  const url = new URL((await enabledProviders(env, origin, { x: xAdapter(env) }).get('x').authorize()).url)
  assert.equal(url.origin + url.pathname, 'https://x.com/i/oauth2/authorize')
  assert.deepEqual(url.searchParams.get('scope').split(' ').sort(), ['tweet.read', 'users.read'])
  assert.equal(url.searchParams.get('redirect_uri'), origin + '/auth/external/x')
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.has('nonce'), false)
})

test('the client authenticates with the plain Base64 header that X documents', () => {
  const headers = new Headers(), body = new URLSearchParams()
  xAdapter(env).authenticate({}, {}, body, headers)
  assert.equal(headers.get('authorization'), 'Basic ' + btoa(env.X_CLIENT_ID + ':' + env.X_CLIENT_SECRET))
  assert.equal(body.size, 0)
})

test('the identity is the id, read once, and provider limits are never retried', async () => {
  const seen = [], reply = { value: { data: { id: '2244994945', name: 'One', username: 'one' } }, status: 200 }
  const { profile } = xAdapter(env, async (url, options) => { seen.push([url, options]); return Response.json(reply.value, { status: reply.status }) })
  assert.deepEqual(await profile('synthetic-token'), { subject: '2244994945' })
  const [url, options] = seen[0]
  assert.equal(url, 'https://api.x.com/2/users/me')
  assert.equal(options.headers.Authorization, 'Bearer synthetic-token')
  assert.equal(options.redirect, 'error')
  assert.ok(options.signal instanceof AbortSignal)
  for (const value of [{ data: { id: 2244994945 } }, { data: { id: '' } }, { data: { id: '0' } }, { data: { id: 'one' } }, { data: { id: '1\n' } },
    { data: { id: '1'.repeat(21) } }, { data: { username: 'one' } }, { errors: [{ title: 'Not Found Error' }] }, null]) {
    reply.value = value
    await assert.rejects(profile('synthetic-token'))
  }
  reply.value = { data: { id: '2244994945' } }
  // Revoked, out of credits, app without access, rate limited and overloaded.
  for (reply.status of [401, 402, 403, 429, 503]) {
    const before = seen.length
    await assert.rejects(profile('synthetic-token'))
    assert.equal(seen.length, before + 1)
  }
})

test('the API offers X only when it is enabled with its own credentials', async t => {
  const create = externalEnv => createApp({ secret: 'synthetic-external-x-secret', origin, externalEnv, registrationConfig: { enabled: false }, recoveryConfig: { enabled: false } })
  assert.throws(() => create({ EXTERNAL_X_ENABLED: 'true' }), { code: 'SECRET_CONFIG' })
  for (const [externalEnv, providers] of [[{ ...env, EXTERNAL_X_ENABLED: 'false' }, []], [env, ['x']]]) {
    const server = create(externalEnv).listen(0, '127.0.0.1')
    t.after(() => new Promise(resolve => server.close(resolve)))
    await new Promise(resolve => server.once('listening', resolve))
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/auth/external`)
    assert.deepEqual((await response.json()).providers, providers)
  }
})

test('the client secret can come from a protected file', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sugar-x-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'private-input')
  fs.writeFileSync(file, env.X_CLIENT_SECRET + '\n', { mode: 0o600 })
  const loaded = { ...env, X_CLIENT_SECRET: '', X_CLIENT_SECRET_FILE: file }
  loadSecretFiles(loaded)
  assert.equal(loaded.X_CLIENT_SECRET, env.X_CLIENT_SECRET)
  assert.throws(() => loadSecretFiles({ ...env, X_CLIENT_SECRET_FILE: file }), { code: 'SECRET_CONFIG' })
})
