import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import * as oauth from 'oauth4webapi'
import { createApp } from '../app.js'
import { createTransaction } from '../db.js'
import { initSessionDb } from '../auth/sessions.js'
import { initRegistrationDb } from '../registration/repository.js'
import { createSecretBox } from '../mfa/secrets.js'
import { generateSecret, decodeSecret, hotp } from '../mfa/totp.js'
import { limitsConfig } from '../security/limits.js'
import { initExternalIdentities } from './migration.js'

const url = process.env.API_TEST_DATABASE_URL
test('external login, verified signup and MFA share Sugar sessions and never link by email', { skip: !url }, async t => {
  const schema = 'external_' + randomUUID().replaceAll('-', '')
  const pool = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema })
  const q = (sql, args) => pool.query(sql, args), transaction = createTransaction(pool)
  await q('CREATE SCHEMA ' + schema)
  t.after(async () => { await q('DROP SCHEMA ' + schema + ' CASCADE'); await pool.end() })
  await q(`CREATE TABLE users(id uuid PRIMARY KEY,email text UNIQUE,password_hash text NOT NULL,role text,display_name text,
    language text,theme text DEFAULT 'light',active boolean DEFAULT true,closed_at timestamptz)`)
  await initRegistrationDb(q)
  await initSessionDb(q)
  await transaction(initExternalIdentities)

  const origin = 'https://sugar.invalid', issuer = 'https://issuer.invalid'
  const mfaKey = '34'.repeat(32), registrationConfig = { enabled: true, origin }, audit = [], mailbox = []
  const news = { features: true, updates: false, tutorials: true }
  let profile = { subject: 'external-one', verifiedEmail: 'first@example.invalid' }
  const github = {
    server: { issuer, authorization_endpoint: issuer + '/start', token_endpoint: issuer + '/token' },
    client: { client_id: 'synthetic' }, scopes: ['profile'], authenticate: oauth.None(),
    request: async () => Response.json({ token_type: 'Bearer', access_token: 'synthetic-secret' }),
    profile: async token => { assert.equal(token, 'synthetic-secret'); return profile },
  }
  const app = createApp({ q, transaction, origin, registrationConfig, mfaKey, secret: randomUUID(),
    sessionSecure: true, accessConfig: limitsConfig({ AUTH_IP_LIMIT: '100' }), auditWriter: event => audit.push(event),
    sendVerification: async message => mailbox.push(message),
    externalEnv: { EXTERNAL_GITHUB_ENABLED: 'true' }, externalAdapters: { github } })
  const listener = app.listen(0, '127.0.0.1')
  await new Promise(resolve => listener.once('listening', resolve))
  t.after(() => new Promise(resolve => listener.close(resolve)))
  const base = 'http://127.0.0.1:' + listener.address().port + '/api'
  const path = '/auth/external'
  const post = async (route, body, cookie = '') => {
    const res = await fetch(base + route, { method: 'POST', headers: { 'content-type': 'application/json', cookie, origin }, body: JSON.stringify(body) })
    return { status: res.status, body: await res.json(), cookies: res.headers.getSetCookie() }
  }
  assert.deepEqual(await (await fetch(base + path)).json(), { providers: ['github'] })
  assert.equal((await post(path + '/start', { provider: 'x' })).status, 404)
  const callback = async () => {
    const start = await post(path + '/start', { provider: 'github' })
    assert.equal(start.status, 200)
    assert.match(start.cookies[0], /HttpOnly; Secure; SameSite=Strict/)
    const cookie = start.cookies[0].split(';')[0], params = new URL(start.body.url).searchParams
    const input = { provider: 'github', state: params.get('state'), code: 'synthetic-code' }
    const answer = await post(path + '/callback', input, cookie)
    assert.equal((await post(path + '/callback', input, cookie)).status, 400)
    return { ...answer, cookie }
  }
  const first = await callback(), second = await callback()
  assert.deepEqual(first.body, { next: 'confirm' })
  const confirm = (attempt, more = {}) => post(path + '/confirm', { news, language: 'en', ...more }, attempt.cookie)
  const results = await Promise.all([confirm(first), confirm(second)])
  assert.deepEqual(results.map(r => r.status).sort(), [200,409])
  const created = results.find(r => r.status === 200)
  assert.equal(created.body.role, 'dev')
  assert.equal(created.body.language, 'en')
  const id = created.body.id
  const session = created.cookies.find(c => c.startsWith('session=')).split(';')[0]
  assert.equal((await fetch(base + '/me/sessions', { headers: { cookie: session } })).status, 200)
  assert.deepEqual((await q('SELECT choices FROM news_preferences')).rows, [{ choices: news }])
  assert.equal((await confirm(first)).status, 400)
  const original = profile
  profile = { ...profile, subject: 'new-subject' }
  assert.deepEqual((await confirm(await callback())).body, { error: 'externalSignInToLink' })
  assert.equal((await q('SELECT 1 FROM external_identities')).rowCount, 1)
  registrationConfig.enabled = false
  assert.equal((await callback()).status, 403)
  profile = { subject: original.subject }
  assert.equal((await callback()).body.id, id)
  await q('UPDATE users SET active=false WHERE id=$1', [id])
  assert.equal((await callback()).status, 401)
  await q('UPDATE users SET active=true,closed_at=now() WHERE id=$1', [id])
  assert.equal((await callback()).status, 401)
  await q('UPDATE users SET closed_at=NULL WHERE id=$1', [id])

  const secret = generateSecret(), box = createSecretBox(mfaKey)
  await q('INSERT INTO mfa_credentials(user_id,enabled,secret_box) VALUES($1,true,$2)', [id, box.encrypt(id, secret)])
  const count = async () => (await q('SELECT 1 FROM user_sessions')).rowCount
  const before = await count(), challenge = await callback()
  assert.equal(challenge.body.mfaRequired, true)
  assert.equal(await count(), before)
  assert.ok(!challenge.cookies.some(c => /^session=[^;]/.test(c)))
  const code = hotp(decodeSecret(secret), Math.floor(Date.now() / 30000))
  const proof = { code, challenge: challenge.body.challenge }
  assert.equal((await post('/login/mfa', proof)).body.id, id)
  assert.equal(await count(), before + 1)
  assert.equal((await post('/login/mfa', proof)).status, 401)

  registrationConfig.enabled = true
  profile = { subject: 'external-two' }
  const wrong = await callback()
  await post(path + '/email', { email: 'wrong@example.invalid' }, wrong.cookie)
  assert.equal((await confirm(wrong, { proof: 'incorrect' })).status, 400)
  assert.equal((await q('SELECT 1 FROM users')).rowCount, 1)
  mailbox.length = 0
  const pending = await callback()
  assert.deepEqual(pending.body, { next: 'email' })
  assert.equal((await confirm(pending)).status, 400)
  const email = 'other@example.invalid'
  assert.equal((await post(path + '/email', { email }, pending.cookie)).status, 202)
  assert.equal(mailbox.length, 1)
  const token = mailbox[0].url.split('#external-verify=')[1]
  assert.equal((await confirm(second, { proof: token })).status, 400)
  assert.equal((await confirm(pending, { proof: token })).body.email, email)
  assert.equal((await confirm(pending, { proof: token })).status, 400)
  for (const value of [email, token, profile.subject, 'synthetic-code','synthetic-secret']) assert.ok(!JSON.stringify(audit).includes(value))
})
