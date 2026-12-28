import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createAccessService } from './access.js'
import { createAccessRepository } from './access-repository.js'
import { createExternalService } from './service.js'
import { externalLogin } from './repository.js'
import { generateRecoveryCodes } from '../mfa/recovery.js'
import { createAccountMailer } from '../registration/mail.js'

// In-memory tables behind the SQL of these modules. Transactions run one at a time, as the
// account lock makes them, and roll back on errors. Real locking is covered by the integration test.
function database() {
  const db = { users: [], sessions: [], identities: [], mfa: [], github: [] }
  const find = rows => ({ rows, rowCount: rows.length })
  async function q(sql, [a, b, c] = []) {
    const user = db.users.find(row => row.id === a), factor = db.mfa.find(row => row.user_id === a)
    if (sql.startsWith('SELECT * FROM users')) return find(user ? [{ ...user }] : [])
    if (sql.startsWith('SELECT id FROM user_sessions')) return find(db.sessions.filter(s => s.id === a && s.user_id === b && !s.revoked && s.auth_version === c))
    if (sql.startsWith('SELECT created_at>')) return find([{ recent: db.sessions.find(s => s.id === a).recent }])
    if (sql.startsWith('SELECT * FROM mfa_credentials')) return find(factor ? [{ ...factor }] : [])
    if (sql.startsWith('SELECT clock_timestamp()')) return find([{ now: new Date() }])
    if (sql.startsWith('SELECT provider FROM external_identities')) return find(db.identities.filter(row => row.user_id === a))
    if (sql.startsWith('SELECT provider,linked_at')) return find(db.identities.filter(row => row.user_id === a))
    if (sql.startsWith('SELECT 1 FROM external_identities')) return find(db.identities.filter(row => row.provider === a && row.subject === b && row.user_id === c))
    if (sql.startsWith('SELECT u.password_hash IS NOT NULL')) return find([{ password: user.password_hash !== null, mfa: !!factor?.enabled, recent: db.sessions.find(s => s.id === b).recent }])
    if (sql.startsWith('INSERT INTO external_identities')) {
      if (db.identities.some(row => row.provider === a && (row.subject === b || row.user_id === c))) throw Object.assign(Error('duplicate'), { code: '23505' })
      db.identities.push({ provider: a, subject: b, user_id: c, linked_at: new Date(0) })
      return find([])
    }
    if (sql.startsWith('DELETE FROM external_identities')) { db.identities = db.identities.filter(row => row.user_id !== a || row.provider !== b); return find([]) }
    if (sql.startsWith('UPDATE user_sessions')) {
      for (const s of db.sessions) if (s.user_id === a && (!sql.includes('id<>$2') || s.id !== b)) s.revoked = true
      return find([])
    }
    if (sql.startsWith('INSERT INTO user_sessions')) { db.sessions.push({ id: a, user_id: b, auth_version: c, recent: true }); return find([]) }
    if (sql.startsWith('UPDATE mfa_credentials SET failures=')) { factor.failures = b; return find([]) }
    if (sql.startsWith('UPDATE mfa_credentials SET last_step=')) { factor.recovery_hashes = c; factor.failures = 0; return find([]) }
    if (sql.startsWith('UPDATE mfa_credentials SET challenge_hash=NULL')) { if (factor) factor.challenge_hash = null; return find([]) }
    if (sql.startsWith('UPDATE users SET password_hash')) {
      Object.assign(user, { password_hash: b, auth_version: user.auth_version + 1 })
      db.github = db.github.filter(id => id !== a) // Same effect as the sugar_invalidate_github trigger.
      return find([{ auth_version: user.auth_version }])
    }
    throw Error('Unexpected query: ' + sql)
  }
  let queue = Promise.resolve()
  const transaction = task => {
    const result = queue.then(async () => {
      const saved = structuredClone(db)
      try { return await task(q) } catch (e) { Object.assign(db, saved); throw e }
    })
    queue = result.catch(() => {})
    return result
  }
  return { db, q, transaction }
}

function setup({ providers = ['google', 'github'] } = {}) {
  const { db, q, transaction } = database(), mail = []
  let subject = 'subject-one', exchanges = 0
  const adapter = { authorize: async () => ({ url: 'https://provider.invalid/', state: 'state', verifier: 'v' }),
    exchange: async () => { exchanges++; return { subject, verifiedEmail: 'a@example.invalid' } } }
  const external = createExternalService({ providers: new Map(providers.map(name => [name, adapter])), registration: { enabled: false }, login: async () => null })
  const access = createAccessService({ repository: createAccessRepository({ q, transaction, secretBox: {} }), external,
    users: { activePasswordHash: async id => db.users.find(row => row.id === id)?.password_hash ?? null },
    mail: { sendAccountMessage: async message => { mail.push(message); throw Error('synthetic SMTP failure') } },
    comparePassword: async (value, hash) => value === hash })
  function account(fields = {}) {
    const user = { id: randomUUID(), email: 'a@example.invalid', language: 'es', email_verified_at: new Date(), active: true, password_hash: 'password', auth_version: 0, ...fields }
    db.users.push(user)
    const session = (recent = true) => { const id = randomUUID(); db.sessions.push({ id, user_id: user.id, auth_version: user.auth_version, recent }); return id }
    return { user, session }
  }
  const linkTo = (user, provider, subject = randomUUID()) => db.identities.push({ provider, subject, user_id: user.id, linked_at: new Date(0) })
  const finish = (user, sid, cookie, provider = 'google', extra = {}) => access.complete(user, sid, cookie, { provider, state: 'state', code: 'code', ...extra })
  return { db, transaction, access, external, account, linkTo, finish, mail, exchanges: () => exchanges, subject: value => { subject = value } }
}

test.beforeEach(t => { t.mock.method(console, 'error', () => {}) })

test('linking needs the current password and keeps the account; a mail failure does not undo it', async () => {
  const { db, access, account, finish, mail } = setup()
  const { user, session } = account(), sid = session()
  for (const input of [{}, { currentPassword: 'wrong' }, { currentPassword: 1 }]) await assert.rejects(access.begin(user, sid, { provider: 'google', ...input }), { status: 400, message: 'accessPasswordInvalid' })
  await assert.rejects(access.begin(user, sid, { provider: 'x', currentPassword: 'password' }), { status: 404 })
  await assert.rejects(access.begin(user, sid, { provider: 'google', currentPassword: 'password', userId: randomUUID() }), { status: 400 })
  const { cookie } = await access.begin(user, sid, { provider: 'google', currentPassword: 'password' })
  assert.equal(db.identities.length, 0)
  assert.deepEqual(await finish(user, sid, cookie), { linked: 'google' })
  assert.deepEqual(db.identities.map(row => [row.provider, row.subject, row.user_id]), [['google', 'subject-one', user.id]])
  assert.deepEqual(mail, [{ email: user.email, language: 'es', purpose: 'method_linked', provider: 'google' }])
  await assert.rejects(finish(user, sid, cookie), { status: 400, message: 'externalInvalid' })
  await assert.rejects(access.begin(user, sid, { provider: 'google', currentPassword: 'password' }), { status: 409, message: 'accessAlreadyLinked' })
  assert.deepEqual((await access.status(user, sid)).methods, [
    { provider: 'google', available: true, linkedAt: new Date(0), removable: true }, { provider: 'github', available: true, linkedAt: null, removable: false }])
})

test('a link attempt only works for its session and never crosses into sign-in', async () => {
  const { db, access, external, account, finish, exchanges } = setup()
  const { user, session } = account(), sid = session(), other = account(), otherSid = other.session()
  const begin = () => access.begin(user, sid, { provider: 'google', currentPassword: 'password' })
  const callback = { provider: 'google', state: 'state', code: 'code' }
  for (const [who, id] of [[other.user, otherSid], [user, session()]]) {
    const { cookie } = await begin()
    await assert.rejects(finish(who, id, cookie), { status: 400, message: 'externalInvalid' })
    await assert.rejects(finish(user, sid, cookie), { status: 400 }) // Spent by the wrong session.
  }
  await assert.rejects(external.callback((await begin()).cookie, callback), { status: 400, message: 'externalInvalid' })
  await assert.rejects(finish(user, sid, (await external.start({ provider: 'google' })).cookie), { status: 400, message: 'externalInvalid' })
  await assert.rejects(finish(user, sid, undefined), { status: 400 })
  await assert.rejects(finish(user, sid, (await begin()).cookie, 'google', { code: undefined, error: 'access_denied' }), { status: 400 })
  assert.equal(exchanges(), 0)
  const { cookie } = await begin()
  db.sessions.find(s => s.id === sid).revoked = true
  await assert.rejects(finish(user, sid, cookie), { status: 401 })
  assert.equal(db.identities.length, 0)
})

test('an identity never moves between two accounts, even when both link it at once', async () => {
  const { db, access, account, finish } = setup()
  const people = [account(), account()].map(({ user, session }) => ({ user, sid: session() }))
  const attempts = await Promise.all(people.map(({ user, sid }) => access.begin(user, sid, { provider: 'google', currentPassword: 'password' })))
  const results = await Promise.allSettled(people.map(({ user, sid }, i) => finish(user, sid, attempts[i].cookie)))
  const failed = results.filter(result => result.status === 'rejected')
  assert.equal(failed.length, 1)
  assert.equal(failed[0].reason.status, 409)
  assert.equal(failed[0].reason.message, 'accessIdentityTaken')
  assert.equal(db.identities.length, 1)
})

test('the last usable method stays, also under simultaneous removals', async () => {
  const { db, access, account, linkTo } = setup()
  const { user, session } = account({ password_hash: null }), sid = session()
  linkTo(user, 'google'); linkTo(user, 'github'); linkTo(user, 'x')
  // X is not enabled here, so it never counts as a way back in, but it can be removed.
  assert.deepEqual((await access.status(user, sid)).methods.map(m => [m.provider, m.available, m.removable]), [['google', true, true], ['github', true, true], ['x', false, true]])
  const results = await Promise.allSettled(['google', 'github'].map(provider => access.unlink(user, sid, { provider })))
  assert.deepEqual(results.map(r => r.reason?.message), [undefined, 'accessLastMethod'])
  assert.deepEqual(db.identities.map(row => row.provider), ['github', 'x'])
  await access.unlink(user, sid, { provider: 'x' })
  await assert.rejects(access.unlink(user, sid, { provider: 'x' }), { status: 404 })
  await assert.rejects(access.unlink(user, sid, { provider: 'github' }), { status: 409 })
  assert.equal((await access.status(user, sid)).methods.find(m => m.provider === 'github').removable, false)
})

test('unlinking closes other sessions and pending challenges but keeps the repository connection', async () => {
  const { db, access, account, linkTo, mail } = setup()
  const { user, session } = account(), sid = session(), copy = session(), other = account(), otherSid = other.session()
  linkTo(user, 'github'); linkTo(other.user, 'github')
  db.github.push(user.id)
  db.mfa.push({ user_id: user.id, enabled: false, challenge_hash: 'pending' })
  await assert.rejects(access.unlink(user, sid, { provider: 'github' }), { message: 'accessPasswordInvalid' })
  assert.deepEqual(await access.unlink(user, sid, { provider: 'github', currentPassword: 'password' }), { unlinked: 'github' })
  assert.deepEqual(db.sessions.map(s => [s.id, !!s.revoked]), [[sid, false], [copy, true], [otherSid, false]])
  assert.equal(db.mfa[0].challenge_hash, null)
  assert.deepEqual(db.github, [user.id])
  assert.equal(user.auth_version, 0)
  assert.deepEqual(db.identities.map(row => row.user_id), [other.user.id])
  assert.equal(mail[0].purpose, 'method_unlinked')
})

test('without a password a recent session is required, and the first password rotates it', async () => {
  const { db, access, account, linkTo } = setup()
  const { user, session } = account({ password_hash: null }), old = session(false), sid = session()
  linkTo(user, 'google')
  const newPassword = 'a-long-new-password'
  for (const action of [() => access.begin(user, old, { provider: 'github' }), () => access.unlink(user, old, { provider: 'google' }), () => access.password(user, old, { newPassword })]) {
    await assert.rejects(action(), { status: 403, message: 'accessRecentRequired' })
  }
  for (const bad of [undefined, 'short', 'á'.repeat(40)]) await assert.rejects(access.password(user, sid, { newPassword: bad }), { message: 'accessPasswordRules' })
  const fresh = await access.password(user, sid, { newPassword })
  assert.match(db.users[0].password_hash, /^\$2/)
  assert.deepEqual(db.sessions.filter(s => !s.revoked).map(s => s.id), [fresh.id])
  await assert.rejects(access.password(user, fresh.id, { newPassword }), { status: 409 })
})

test('MFA is checked, counted and spent before any change', async () => {
  const { db, access, account, linkTo } = setup()
  const { user, session } = account(), sid = session(), input = { provider: 'google', currentPassword: 'password' }
  const { codes: [first, code], hashes } = generateRecoveryCodes(user.id)
  linkTo(user, 'google')
  db.mfa.push({ user_id: user.id, enabled: true, recovery_hashes: hashes, last_step: -1, failures: 0, failures_since: new Date() })
  await assert.rejects(access.unlink(user, sid, input), { status: 400, message: 'mfaInvalid' })
  await assert.rejects(access.begin(user, sid, { ...input, provider: 'github' }), { status: 400, message: 'mfaInvalid' })
  await access.begin(user, sid, { ...input, provider: 'github', code: first, recovery: true })
  assert.equal(db.mfa[0].recovery_hashes.length, 9)
  await assert.rejects(access.unlink(user, sid, { ...input, code: first, recovery: true }), { status: 400, message: 'mfaInvalid' })
  db.mfa[0].failures = 0
  for (let i = 1; i <= 5; i++) {
    await assert.rejects(access.unlink(user, sid, { ...input, code: 'wrong', recovery: true }), { status: i === 5 ? 429 : 400 })
    assert.equal(db.mfa[0].failures, i)
  }
  await assert.rejects(access.unlink(user, sid, { ...input, code, recovery: true }), { status: 429 })
  assert.equal(db.identities.length, 1)
  db.mfa[0].failures = 0
  await access.unlink(user, sid, { ...input, code, recovery: true })
  assert.equal(db.identities.length, 0)
  assert.equal(db.mfa[0].recovery_hashes.length, 8)
})

test('a sign-in that waited for the account lock fails if its method was removed', async () => {
  const user = { id: randomUUID(), active: true }
  const tx = async sql => sql.startsWith('SELECT u.id') ? { rows: [user], rowCount: 1 } : sql.startsWith('SELECT 1 FROM external') ? { rows: [], rowCount: 0 } : assert.fail(sql)
  await assert.rejects(externalLogin(task => task(tx), {})({ provider: 'google', subject: 'one' }), { status: 400, message: 'externalInvalid' })
})

test('notices name the method in both languages without links or identifiers', async () => {
  const sent = []
  const env = { SMTP_HOST: 'smtp.example.invalid', SMTP_USER: 'u', SMTP_PASSWORD: 'p', SMTP_FROM: 'sugar@example.invalid' }
  const send = createAccountMailer(env, () => ({ sendMail: async message => sent.push(message), close() {} }))
  for (const language of ['es', 'en']) for (const purpose of ['method_linked', 'method_unlinked', 'password_added']) await send({ email: 'a@example.invalid', language, purpose, provider: 'google' })
  assert.equal(new Set(sent.map(message => message.subject)).size, 6)
  assert.equal(sent.filter(message => message.text.includes('Google')).length, 4)
  assert.ok(sent.every(message => !/undefined|https?:/.test(message.text)))
})
