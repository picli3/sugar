import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import pg from 'pg'
import { createTransaction } from '../db.js'
import { createUserRepository } from '../users/repository.js'
import { createUserService } from '../users/service.js'
import { createAuthService } from '../auth/service.js'
import { initSessionDb, createSessionRepository } from '../auth/sessions.js'
import { initRegistrationDb } from '../registration/repository.js'
import { initRecoveryDb, createRecoveryRepository } from '../recovery/repository.js'
import { createRecoveryService } from '../recovery/service.js'
import { createAccountClosure } from '../account/closure.js'
import { initExternalIdentities, rollbackExternalIdentities } from './migration.js'
import { createExternalIdentities } from './repository.js'

const url = process.env.API_TEST_DATABASE_URL
test('external identities migrate safely and keep the original account across access methods', { skip: !url }, async t => {
  const schema = 'identities_' + randomUUID().replaceAll('-', '')
  const owner = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema })
  const sql = (text, values) => owner.query(text, values), migrate = createTransaction(owner)
  await sql('CREATE SCHEMA ' + schema)
  const runtime = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema + ' -c role=sugar_runtime' })
  t.after(async () => { await runtime.end(); await sql('DROP SCHEMA ' + schema + ' CASCADE'); await owner.end() })
  await sql(`CREATE TABLE users(id uuid PRIMARY KEY,email text UNIQUE,password_hash text NOT NULL,role text,
    language text,theme text DEFAULT 'light',active boolean DEFAULT true,closed_at timestamptz)`)
  await initRegistrationDb(sql)
  await initRecoveryDb(sql)
  await initSessionDb(sql)
  await sql('CREATE TABLE projects(created_by uuid REFERENCES users(id),deleted_at timestamptz,share_token text,share_expires_at timestamptz)')
  await sql('CREATE TABLE blocks(owner_id uuid,deleted_at timestamptz)')
  await sql('CREATE TABLE images(owner_id uuid,scope text,deleted_at timestamptz)')
  await sql('CREATE TABLE user_avatars(user_id uuid)')
  const old = randomUUID(), local = { email: 'local@example.invalid', password: 'local-password' }
  const news = { features: false, updates: true, tutorials: false }
  await sql("INSERT INTO users(id,email,password_hash,role,language) VALUES($1,$2,$3,'Admin','en')", [old, local.email, await bcrypt.hash(local.password, 4)])
  await sql('INSERT INTO projects(created_by) VALUES($1)', [old])
  await sql("INSERT INTO news_preferences(user_id,choices,source) VALUES($1,$2,'registration')", [old, news])
  const snapshot = async () => (await sql('SELECT u.*,p.created_by,n.choices FROM users u JOIN projects p ON p.created_by=u.id JOIN news_preferences n ON n.user_id=u.id')).rows
  const before = await snapshot()
  await migrate(initExternalIdentities)
  await migrate(rollbackExternalIdentities)
  await assert.rejects(sql('INSERT INTO users(id) VALUES($1)', [randomUUID()]), { code: '23502' })
  await migrate(initExternalIdentities)
  await migrate(initExternalIdentities)
  assert.deepEqual(await snapshot(), before)

  await sql('GRANT USAGE ON SCHEMA ' + schema + ' TO sugar_runtime')
  await sql('GRANT SELECT,INSERT,UPDATE,DELETE ON users,projects,blocks,images,user_sessions,user_avatars,account_actions,news_preferences,mfa_credentials TO sugar_runtime')
  await sql('GRANT SELECT,INSERT ON external_identities TO sugar_runtime')
  const q = (text, values) => runtime.query(text, values), transaction = createTransaction(runtime)
  assert.equal((await q('SELECT current_user')).rows[0].current_user, 'sugar_runtime')
  const identities = createExternalIdentities(q, transaction), users = createUserRepository(q, transaction)
  const auth = createAuthService({ users, sessions: createSessionRepository(q, transaction), secret: randomUUID() })
  assert.equal((await auth.login(local)).user.id, old)
  const identity = { provider: 'google', subject: 'Case-123' }
  const signup = (verifiedEmail, fields = {}) => identities.createVerified({ ...identity, verifiedEmail, news, ...fields })
  assert.equal(await signup(local.email.toUpperCase()), null)
  assert.equal(await identities.activeUserId(identity), null)
  const results = await Promise.allSettled(['first','second'].map(name => signup(name + '@example.invalid')))
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(results.find(r => r.status === 'rejected').reason.code, '23505')
  const id = await identities.activeUserId(identity)
  assert.equal(id, results.find(r => r.status === 'fulfilled').value)
  assert.equal((await q('SELECT * FROM users')).rowCount, 2)
  assert.equal((await q('SELECT * FROM news_preferences')).rowCount, 2)
  assert.equal(await identities.activeUserId({ ...identity, subject: 'case-123' }), null)
  const account = (await q('SELECT * FROM users WHERE id=$1', [id])).rows[0]
  assert.equal(account.role, 'dev')
  assert.equal(account.password_hash, null)
  assert.ok(account.email_verified_at)
  for (const provider of ['github','x']) {
    await q('INSERT INTO external_identities(provider,subject,user_id) VALUES($1,$2,$3)', [provider, identity.subject, id])
    assert.equal(await identities.activeUserId({ ...identity, provider }), id)
  }
  await assert.rejects(q("INSERT INTO external_identities(provider,subject,user_id) VALUES('x','another',$1)", [id]), { code: '23505' })
  await assert.rejects(q('DELETE FROM external_identities'), { code: '42501' })
  await assert.rejects(q('UPDATE external_identities SET user_id=$1', [old]), { code: '42501' })
  await assert.rejects(migrate(rollbackExternalIdentities), /still in use/)
  await assert.rejects(signup('bad@example.invalid', { provider: 'other' }), { code: '23514' })
  const sameEmail = await Promise.all(['a','b'].map(subject => signup('same@example.invalid', { subject })))
  assert.equal(sameEmail.filter(Boolean).length, 1)

  const password = 'first-local-password', login = { email: account.email, password }
  await assert.rejects(auth.login(login), { status: 401 })
  await assert.rejects(createUserService(users).password(account, { currentPassword: 'any', newPassword: password }), { status: 400 })
  const repository = createRecoveryRepository(q, transaction)
  const recovery = createRecoveryService({ repository, config: { enabled: true } })
  await assert.rejects(recovery.requestEmail(account, { currentPassword: 'any', email: 'new@example.invalid' }), { status: 400 })
  await users.archive(id)
  assert.equal(await identities.activeUserId(identity), null)
  await users.reactivate(id)
  const tokenHash = 'f'.repeat(64)
  await repository.reserve({ kind: 'reset', email: account.email, language: 'es', tokenHash })
  assert.equal((await repository.reset(tokenHash, await bcrypt.hash(password, 4))).id, id)
  assert.equal((await auth.login(login)).user.id, id)
  const closure = createAccountClosure({ query: q, transaction })
  await closure.close(account, { currentPassword: password, confirm: account.email })
  assert.equal(await identities.activeUserId(identity), null)
  await assert.rejects(signup('different@example.invalid'), { code: '23505' })
  await closure.reopen({ role: 'Admin' }, id)
  assert.equal(await identities.activeUserId(identity), id)
  assert.deepEqual(await snapshot(), before)
})
