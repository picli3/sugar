import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import * as oauth from 'oauth4webapi'
import { createApp } from '../app.js'
import { createTransaction } from '../db.js'
import { initSessionDb } from '../auth/sessions.js'
import { initRegistrationDb } from '../registration/repository.js'
import { initGithubLinkDb } from '../github-link/migration.js'
import { createSecretBox } from '../mfa/secrets.js'
import { generateSecret } from '../mfa/totp.js'
import { generateRecoveryCodes } from '../mfa/recovery.js'
import { limitsConfig } from '../security/limits.js'
import { initExternalIdentities } from './migration.js'

const url = process.env.API_TEST_DATABASE_URL
test('two accounts link, use and remove sign-in methods without merging, lockout or losing GitHub sync', { skip: !url }, async t => {
  const schema = 'access_' + randomUUID().replaceAll('-', '')
  const pool = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema })
  const q = (sql, args) => pool.query(sql, args), transaction = createTransaction(pool)
  await q('CREATE SCHEMA ' + schema)
  t.after(async () => { await q('DROP SCHEMA ' + schema + ' CASCADE'); await pool.end() })
  await q(`CREATE TABLE users(id uuid PRIMARY KEY,email text UNIQUE,password_hash text NOT NULL,role text,display_name text,
    language text DEFAULT 'es',theme text DEFAULT 'light',active boolean DEFAULT true,closed_at timestamptz)`)
  await q('CREATE TABLE settings(key text PRIMARY KEY,value jsonb NOT NULL)')
  await initRegistrationDb(q)
  await initSessionDb(q)
  await transaction(initExternalIdentities)
  await initGithubLinkDb(q)

  const password = 'local-password', hash = await bcrypt.hash(password, 4), ana = randomUUID(), beto = randomUUID()
  await q(`INSERT INTO users(id,email,password_hash,role,email_verified_at) VALUES($1,'ana@example.invalid',$3,'dev',now()),($2,'beto@example.invalid',$3,'dev',now())`, [ana, beto, hash])
  await q("INSERT INTO github_links(user_id,id,client_id,auth_version) VALUES($1,$2,'synthetic',0)", [ana, randomUUID()])

  const origin = 'https://sugar.invalid', issuer = 'https://issuer.invalid', mfaKey = '34'.repeat(32), audit = [], mailbox = []
  let subject = 'shared-subject'
  const adapter = {
    server: { issuer, authorization_endpoint: issuer + '/start', token_endpoint: issuer + '/token' },
    client: { client_id: 'synthetic' }, scopes: ['profile'], authenticate: oauth.None(),
    request: async () => Response.json({ token_type: 'Bearer', access_token: 'synthetic-secret' }),
    // The address matches the other account on purpose: it must never select or merge it.
    profile: async () => ({ subject, verifiedEmail: 'beto@example.invalid' }),
  }
  const app = createApp({ q, transaction, origin, mfaKey, secret: randomUUID(), sessionSecure: true,
    registrationConfig: { enabled: false }, recoveryConfig: { enabled: false },
    accessConfig: limitsConfig({ AUTH_IP_LIMIT: '1000', AUTH_CREDENTIAL_LIMIT: '1000' }), auditWriter: event => audit.push(event),
    mailService: { sendAccountMessage: async message => { mailbox.push(message) } },
    externalEnv: { EXTERNAL_GITHUB_ENABLED: 'true', EXTERNAL_X_ENABLED: 'true' }, externalAdapters: { github: adapter, x: adapter } })
  const listener = app.listen(0, '127.0.0.1')
  await new Promise(resolve => listener.once('listening', resolve))
  t.after(() => new Promise(resolve => listener.close(resolve)))
  const base = 'http://127.0.0.1:' + listener.address().port + '/api'
  async function req(path, body, cookie = '') {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', cookie, origin }, ...(body ? { body: JSON.stringify(body) } : {}) })
    const cookies = Object.fromEntries(res.headers.getSetCookie().map(value => value.split(';')[0].split('=')))
    return { status: res.status, body: await res.json(), cookies }
  }
  const signIn = async email => 'session=' + (await req('/login', { email, password })).cookies.session
  const begin = (session, provider, more = {}) => req('/me/access/link', { provider, currentPassword: password, ...more }, session)
  const params = attempt => new URL(attempt.body.url).searchParams
  const complete = (session, provider, attempt) => req('/me/access/link/complete', { provider, state: params(attempt).get('state'), code: 'synthetic-code' }, session + '; external_link=' + attempt.cookies.external_link)
  async function external(provider) {
    const start = await req('/auth/external/start', { provider })
    return req('/auth/external/callback', { provider, state: params(start).get('state'), code: 'synthetic-code' }, 'external_flow=' + start.cookies.external_flow)
  }
  const unlink = (session, provider, more = {}) => req('/me/access/unlink', { provider, ...more }, session)

  assert.equal((await req('/me/access')).status, 401)
  assert.equal((await external('github')).status, 403)
  const a = await signIn('ana@example.invalid'), copy = await signIn('ana@example.invalid'), b = await signIn('beto@example.invalid')
  assert.equal((await begin(a, 'github', { currentPassword: 'wrong' })).status, 400)

  // Both accounts try to claim the same identity at once.
  const attempts = [await begin(a, 'github'), await begin(b, 'github')]
  const claims = await Promise.all([complete(a, 'github', attempts[0]), complete(b, 'github', attempts[1])])
  assert.deepEqual(claims.map(r => r.status).sort(), [200, 409])
  await q('UPDATE external_identities SET user_id=$1', [ana])
  assert.equal((await external('github')).body.id, ana)
  const taken = await complete(b, 'github', await begin(b, 'github'))
  assert.deepEqual([taken.status, taken.body], [409, { error: 'accessIdentityTaken' }])
  assert.equal((await complete(b, 'x', await begin(b, 'x'))).status, 200)
  assert.equal((await external('x')).body.id, beto)

  // Removing GitHub as a sign-in method keeps the repository connection and this session.
  const pending = await external('github')
  assert.equal((await unlink(a, 'github', { currentPassword: password })).status, 200)
  assert.equal((await req('/me', null, a)).status, 200)
  for (const closed of [copy, 'session=' + pending.cookies.session]) assert.equal((await req('/me', null, closed)).status, 401)
  assert.equal((await q('SELECT 1 FROM github_links WHERE user_id=$1', [ana])).rowCount, 1)
  assert.equal((await external('github')).status, 403)

  // Without a password, simultaneous removals always leave one method.
  subject = 'ana-subject'
  for (const provider of ['github', 'x']) assert.equal((await complete(a, provider, await begin(a, provider))).status, 200)
  await q('UPDATE users SET password_hash=NULL WHERE id=$1', [ana])
  const removed = await Promise.all(['github', 'x'].map(provider => unlink(a, provider)))
  assert.deepEqual(removed.map(r => r.status).sort(), [200, 409])
  const left = (await q('SELECT provider FROM external_identities WHERE user_id=$1', [ana])).rows
  assert.equal(left.length, 1)

  await q("UPDATE user_sessions SET created_at=now()-interval '11 minutes' WHERE user_id=$1", [ana])
  const newPassword = 'first-local-password'
  assert.equal((await req('/me/access/password', { newPassword }, a)).status, 403)
  const recent = await external(left[0].provider)
  const set = await req('/me/access/password', { newPassword }, 'session=' + recent.cookies.session)
  assert.equal(set.status, 200)
  const current = 'session=' + set.cookies.session
  assert.equal((await req('/me', null, current)).status, 200)
  assert.equal((await req('/me', null, 'session=' + recent.cookies.session)).status, 401)
  assert.equal((await req('/login', { email: 'ana@example.invalid', password: newPassword })).body.id, ana)

  // An enrolled factor is required, and removing the method cancels its pending challenge.
  const codes = generateRecoveryCodes(beto)
  await q('INSERT INTO mfa_credentials(user_id,enabled,secret_box,recovery_hashes) VALUES($1,true,$2,$3)', [beto, createSecretBox(mfaKey).encrypt(beto, generateSecret()), codes.hashes])
  subject = 'shared-subject'
  const verify = async (challenge, code) => req('/login/mfa', { challenge, code, recovery: true })
  const strong = 'session=' + (await verify((await external('x')).body.challenge, codes.codes[0])).cookies.session
  const waiting = (await external('x')).body.challenge
  assert.deepEqual((await unlink(strong, 'x', { currentPassword: password })).body, { error: 'mfaInvalid' })
  assert.equal((await unlink(strong, 'x', { currentPassword: password, code: codes.codes[1], recovery: true })).status, 200)
  assert.equal((await verify(waiting, codes.codes[2])).status, 401)
  assert.equal((await req('/me', null, strong)).status, 200)

  assert.deepEqual(new Set(mailbox.map(message => message.purpose)), new Set(['method_linked', 'method_unlinked', 'password_added']))
  for (const operation of ['method_link_begin', 'method_link', 'method_unlink', 'password_set']) assert.ok(audit.some(event => event.operation === 'auth.' + operation && event.status === 200 && [ana, beto].includes(event.actor)), operation)
  for (const value of [subject, 'ana-subject', 'synthetic-code', 'synthetic-secret', password, newPassword, codes.codes[1], '@example.invalid']) assert.ok(!JSON.stringify(audit).includes(value))
})
