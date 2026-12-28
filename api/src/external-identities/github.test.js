import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadSecretFiles } from '../config/secrets.js'
import { githubLinkConfig } from '../github-link/config.js'
import { githubCallbackUri } from '../github-link/protocol.js'
import { githubAdapter } from './github.js'
import { enabledProviders } from './provider.js'

const origin = 'https://sugar.invalid'
const env = { EXTERNAL_GITHUB_ENABLED: 'true', GITHUB_LOGIN_CLIENT_ID: 'Ov23synthetic', GITHUB_LOGIN_CLIENT_SECRET: 'synthetic-secret' }

test('GitHub sign-in stays off by default and ignores unused credentials', () => {
  for (const flag of [undefined, '', 'false']) {
    assert.equal(githubAdapter({ ...env, EXTERNAL_GITHUB_ENABLED: flag, GITHUB_LOGIN_CLIENT_ID: 'not valid' }), undefined)
  }
  // The repository connection does not enable it either.
  assert.equal(githubAdapter({ GITHUB_CONNECT_ENABLED: 'true', GITHUB_CLIENT_ID: 'Iv23repositories', GITHUB_CLIENT_SECRET: 'repository-secret' }), undefined)
})

test('enabling it requires its own client and never echoes the values', () => {
  const repositories = { GITHUB_CLIENT_ID: 'Iv23repositories', GITHUB_CLIENT_SECRET: 'repository-secret' }
  for (const [name, value] of [['GITHUB_LOGIN_CLIENT_ID', ''], ['GITHUB_LOGIN_CLIENT_ID', 'not valid'], ['GITHUB_LOGIN_CLIENT_ID', env.GITHUB_LOGIN_CLIENT_ID + '\n'],
    ['GITHUB_LOGIN_CLIENT_ID', repositories.GITHUB_CLIENT_ID], ['GITHUB_LOGIN_CLIENT_SECRET', ''], ['GITHUB_LOGIN_CLIENT_SECRET', 'private\nvalue']]) {
    assert.throws(() => githubAdapter({ ...repositories, ...env, [name]: value }), e => {
      assert.equal(e.code, 'SECRET_CONFIG')
      assert.ok(e.message.endsWith(name))
      return !value || !e.message.includes(value)
    })
  }
})

test('sign-in and repositories have separate clients, callbacks and switches', async () => {
  const both = { ...env, GITHUB_CLIENT_ID: 'Iv23repositories', GITHUB_CLIENT_SECRET: 'repository-secret', GITHUB_CONNECT_ENABLED: 'true',
    GITHUB_USER_ENCRYPTION_KEY: 'ab'.repeat(32), PUBLIC_ORIGIN: origin }
  const github = enabledProviders(both, origin, { github: githubAdapter(both) }).get('github')
  const url = new URL((await github.authorize()).url)
  assert.equal(url.origin + url.pathname, 'https://github.com/login/oauth/authorize')
  assert.equal(url.searchParams.get('client_id'), env.GITHUB_LOGIN_CLIENT_ID)
  assert.equal(url.searchParams.get('redirect_uri'), origin + '/auth/external/github')
  assert.notEqual(url.searchParams.get('redirect_uri'), githubCallbackUri(origin))
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  // No scope means public information only: no code, repositories or email addresses.
  assert.equal(url.searchParams.has('scope'), false)
  const connection = config => { const { clientId, clientSecret, available, connectEnabled } = githubLinkConfig(config); return { clientId, clientSecret, available, connectEnabled } }
  const repositories = { clientId: 'Iv23repositories', clientSecret: 'repository-secret', available: true, connectEnabled: true }
  assert.deepEqual(connection(both), repositories)
  assert.deepEqual(connection({ ...both, EXTERNAL_GITHUB_ENABLED: 'false', GITHUB_LOGIN_CLIENT_ID: '', GITHUB_LOGIN_CLIENT_SECRET: '' }), repositories)
  assert.ok(githubAdapter({ ...both, GITHUB_CONNECT_ENABLED: 'false', GITHUB_CLIENT_ID: '', GITHUB_CLIENT_SECRET: '' }))
})

test('the numeric id identifies the account and login is only a display default', async () => {
  const seen = [], reply = { value: { id: 1001, login: 'one', type: 'User', email: 'one@example.invalid' }, status: 200 }
  const { profile } = githubAdapter(env, async (url, options) => { seen.push([url, options]); return Response.json(reply.value, { status: reply.status }) })
  assert.deepEqual(await profile('synthetic-token'), { subject: '1001', defaults: { name: 'one', picture: null } })
  const [url, options] = seen[0]
  assert.equal(url, 'https://api.github.com/user')
  assert.equal(options.headers.Authorization, 'Bearer synthetic-token')
  assert.equal(options.redirect, 'error')
  assert.ok(options.signal instanceof AbortSignal)
  for (const change of [{ id: '1001' }, { id: 0 }, { id: 1.5 }, { id: 2 ** 53 }, { id: undefined }, { type: 'Organization' }, { type: undefined }]) {
    reply.value = { id: 1001, type: 'User', ...change }
    await assert.rejects(profile('synthetic-token'))
  }
  reply.value = { id: 1001, type: 'User' }
  for (reply.status of [401, 403, 429, 500]) await assert.rejects(profile('synthetic-token'))
})

test('the client secret can come from a protected file', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sugar-github-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, 'private-input')
  fs.writeFileSync(file, env.GITHUB_LOGIN_CLIENT_SECRET + '\n', { mode: 0o600 })
  const loaded = { ...env, GITHUB_LOGIN_CLIENT_SECRET: '', GITHUB_LOGIN_CLIENT_SECRET_FILE: file }
  loadSecretFiles(loaded)
  assert.equal(githubAdapter(loaded).clientSecret, env.GITHUB_LOGIN_CLIENT_SECRET)
})
