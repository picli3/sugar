import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import sharp from 'sharp'
import { credentials, environment, names, person, simulatedProviders } from '../../test-support/external-providers.js'
import { createApp } from '../app.js'
import { createTransaction } from '../db.js'
import { createSecretBox } from '../mfa/secrets.js'
import { generateSecret, decodeSecret, hotp } from '../mfa/totp.js'
import { limitsConfig } from '../security/limits.js'

// Acceptance by provider (#77): the real adapters over the complete migrated schema and the restricted
// runtime role. Uses the administrator of the disposable CI installation. Never point it at a real one.
const url = process.env.API_TEST_DATABASE_URL
const origin = 'https://sugar.invalid', mfaKey = '34'.repeat(32), secret = randomUUID()
const password = 'synthetic-local-password', news = { features: false, updates: false, tutorials: false }

// A new instance is what an operator gets after changing the flags and restarting.
function harness(t) {
  const owner = new pg.Pool({ connectionString: url }), runtime = new pg.Pool({ connectionString: url, options: '-c role=sugar_runtime' })
  const providers = simulatedProviders(), audit = [], mailbox = []
  t.after(() => Promise.all([owner.end(), runtime.end()]))
  const message = async mail => { mailbox.push(mail) }
  async function open(enabled, { registration = true, recovery = true } = {}) {
    const env = environment(enabled)
    const app = createApp({ q: (sql, args) => runtime.query(sql, args), transaction: createTransaction(runtime), origin, secret, mfaKey, sessionSecure: true,
      enqueue: async () => {}, auditWriter: event => { audit.push(event) }, mailService: { sendAccountMessage: message, sendVerification: message },
      registrationConfig: { enabled: registration, origin }, recoveryConfig: { enabled: recovery, origin },
      accessConfig: limitsConfig({ API_IP_LIMIT: '1000', AUTH_IP_LIMIT: '1000', AUTH_GLOBAL_LIMIT: '1000', AUTH_CREDENTIAL_LIMIT: '100' }),
      profileRequest: async () => new Response(await sharp({ create: { width: 12, height: 12, channels: 3, background: '#203060' } }).png().toBuffer(), { headers: { 'content-type': 'image/png' } }),
      externalEnv: env, externalAdapters: providers.adapters(env) })
    const listener = app.listen(0, '127.0.0.1')
    await new Promise(resolve => listener.once('listening', resolve))
    t.after(() => new Promise(resolve => { listener.close(resolve); listener.closeAllConnections() }))
    const base = 'http://127.0.0.1:' + listener.address().port + '/api'
    async function req(method, path, cookie = '', body) {
      const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', origin, cookie }, ...(body ? { body: JSON.stringify(body) } : {}) })
      const cookies = Object.fromEntries(res.headers.getSetCookie().map(value => value.split(';')[0].split('=')))
      return { status: res.status, body: await res.json(), session: cookies.session && 'session=' + cookies.session, cookies }
    }
    async function visit(name, who) {
      const start = await req('POST', '/auth/external/start', '', { provider: name })
      assert.equal(start.status, 200)
      const flow = 'external_flow=' + start.cookies.external_flow
      return { flow, ...await req('POST', '/auth/external/callback', flow, { provider: name, ...providers.accept(start.body.url, who) }) }
    }
    // Google controls gmail.com. For GitHub and X the address is proved with the link Sugar mails.
    async function prepare(name, who, email = who.email) {
      const { flow, status, body } = await visit(name, who)
      assert.equal(status, 202)
      if (name === 'google') { assert.deepEqual(body, { next: 'confirm' }); return { flow } }
      assert.deepEqual(body, { next: 'email' })
      assert.equal((await req('POST', '/auth/external/email', flow, { email, language: 'es' })).status, 202)
      return { flow, proof: mailbox.findLast(mail => mail.email === email).url.split('#external-verify=')[1] }
    }
    const confirm = ({ flow, proof }) => req('POST', '/auth/external/confirm', flow, { language: 'es', news, ...(proof ? { proof } : {}) })
    const login = (email, value = password) => req('POST', '/login', '', { email, password: value })
    const administrator = async () => {
      const { session } = await login('admin@local', 'local-icons-verification-password')
      assert.ok(session, 'needs the disposable CI installation')
      return session
    }
    return { req, visit, prepare, confirm, login, administrator }
  }
  return { sql: (text, args) => owner.query(text, args), runtime, providers, audit, mailbox, open }
}

for (const name of names) {
  test(`${name}: signup, access, linking, MFA, deactivation, recovery without the provider and closure keep two accounts apart`, { skip: !url }, async t => {
    const { sql, runtime, providers, audit, mailbox, open } = harness(t)
    assert.equal((await runtime.query('SELECT current_user')).rows[0].current_user, 'sugar_runtime')
    const sugar = await open([name]), { req, visit } = sugar, admin = await sugar.administrator()
    assert.deepEqual((await req('GET', '/auth/external')).body, { providers: [name] })

    // The same person confirms twice at once: one account, never two.
    const ana = person('ana'), beto = person('beto')
    const attempts = [await sugar.prepare(name, ana), await sugar.prepare(name, ana, name === 'google' ? ana.email : 'other-' + ana.email)]
    const created = await Promise.all(attempts.map(sugar.confirm))
    assert.deepEqual(created.map(r => r.status).sort(), [200, 409])
    const a = created.find(r => r.status === 200), b = await sugar.confirm(await sugar.prepare(name, beto))
    ana.email = a.body.email
    assert.equal(b.status, 200)
    assert.notEqual(a.body.id, b.body.id)
    assert.deepEqual([a.body.role, b.body.role], ['dev', 'dev'])
    assert.equal((await sql('SELECT 1 FROM external_identities WHERE provider=$1 AND subject=ANY($2)', [name, [ana.subject, beto.subject]])).rowCount, 2)

    const expected = { google: 'Ana Ruiz', github: 'synthetic', x: null }[name]
    const profile = async session => (await req('GET', '/me/avatar', session)).body
    const initial = await profile(a.session)
    assert.equal(initial.display_name, expected)
    if (name !== 'x') {
      assert.match(initial.avatar, /^data:image\/webp;base64,/)
      assert.equal((await req('PATCH', '/me', a.session, { displayName: 'Mi nombre' })).status, 200)
      assert.equal((await req('DELETE', '/me/avatar', a.session)).status, 200)
      await visit(name, ana)
      assert.deepEqual(await profile(a.session), { display_name: 'Mi nombre', avatar: null })
      assert.equal((await req('PATCH', '/me', a.session, { displayName: '' })).status, 200)
      await visit(name, ana)
      assert.deepEqual(await profile(a.session), { display_name: null, avatar: null })
    } else assert.equal(initial.avatar, null)

    // Projects, usage and permissions of each account stay apart.
    const project = (await req('POST', '/projects', a.session, { name: 'Synthetic ' + name })).body.id
    assert.ok(project)
    const usage = async session => Number((await req('GET', '/me/document-storage', session)).body.usage.projects)
    assert.deepEqual([await usage(a.session), await usage(b.session)], [1, 0])
    const listed = async session => (await req('GET', '/projects', session)).body.some(item => item.id === project)
    assert.deepEqual([await listed(a.session), await listed(b.session)], [true, false])
    const yaml = (await req('GET', '/projects/' + project, a.session)).body.yaml
    assert.equal((await req('GET', '/projects/' + project, b.session)).status, 403)
    assert.equal((await req('PUT', `/projects/${project}/members`, a.session, { email: beto.email, role: 'reader' })).status, 200)
    assert.equal((await req('GET', '/projects/' + project, b.session)).status, 200)
    assert.equal((await req('PUT', '/projects/' + project, b.session, { yaml, expectedRevision: 1 })).status, 403)
    assert.equal((await req('DELETE', `/projects/${project}/members/${b.body.id}`, a.session)).status, 200)
    assert.equal((await req('GET', '/projects/' + project, b.session)).status, 403)
    assert.equal((await req('GET', '/users', a.session)).status, 403)

    // Returning opens the same account. A local account links another identity, never a taken one.
    assert.equal((await visit(name, ana)).body.id, a.body.id)
    const local = person('local'), localId = (await req('POST', '/users', admin, { email: local.email, password, role: 'dev' })).body.id
    const localSession = (await sugar.login(local.email)).session
    const link = async who => {
      const start = await req('POST', '/me/access/link', localSession, { provider: name, currentPassword: password })
      assert.equal(start.status, 200)
      return req('POST', '/me/access/link/complete', localSession + '; external_link=' + start.cookies.external_link, { provider: name, ...providers.accept(start.body.url, who) })
    }
    assert.equal((await link(ana)).status, 409)
    assert.equal((await profile(localSession)).display_name, null)
    assert.equal((await link(local)).status, 200)
    assert.equal((await profile(localSession)).display_name, expected)
    assert.equal((await visit(name, local)).body.id, localId)

    // The provider never replaces an enrolled second factor.
    const factor = generateSecret()
    await sql('INSERT INTO mfa_credentials(user_id,enabled,secret_box) VALUES($1,true,$2)', [b.body.id, createSecretBox(mfaKey).encrypt(b.body.id, factor)])
    // Simulate an empty legacy profile, before a first authenticated import.
    await sql('UPDATE users SET display_name=NULL,profile_name_set=false WHERE id=$1', [b.body.id])
    const challenge = await visit(name, beto)
    assert.equal((await sql('SELECT display_name FROM users WHERE id=$1', [b.body.id])).rows[0].display_name, null)
    assert.deepEqual([challenge.status, challenge.body.mfaRequired], [202, true])
    assert.ok(!challenge.session, 'no session before the second factor')
    const code = hotp(decodeSecret(factor), Math.floor(Date.now() / 30000))
    assert.equal((await req('POST', '/login/mfa', '', { challenge: challenge.body.challenge, code })).body.id, b.body.id)
    assert.equal((await sql('SELECT display_name FROM users WHERE id=$1', [b.body.id])).rows[0].display_name, expected)
    await sql('DELETE FROM mfa_credentials WHERE user_id=$1', [b.body.id])

    // Deactivation closes the open session and the provider cannot reopen it.
    assert.equal((await req('DELETE', '/users/' + a.body.id, admin)).status, 200)
    assert.equal((await req('GET', '/me', a.session)).status, 401)
    assert.equal((await visit(name, ana)).status, 401)
    assert.equal((await visit(name, beto)).body.id, b.body.id)
    assert.equal((await req('POST', `/users/${a.body.id}/reactivate`, admin)).status, 200)
    const back = await visit(name, ana)
    assert.equal(back.body.id, a.body.id)

    // Rollback: with the provider off, passwords still work and Ana recovers the same account by email.
    const off = await open([])
    assert.deepEqual((await off.req('GET', '/auth/external')).body, { providers: [] })
    assert.equal((await off.req('POST', '/auth/external/start', '', { provider: name })).status, 404)
    assert.equal((await off.login(local.email)).body.id, localId)
    assert.equal((await off.req('GET', '/me', back.session)).status, 200)
    assert.equal((await off.login(ana.email)).status, 401)
    const { methods } = (await off.req('GET', '/me/access', back.session)).body
    assert.deepEqual(methods.map(m => [m.provider, m.available, m.removable]), [[name, false, false]])
    assert.equal((await off.req('POST', '/recovery/request', '', { email: ana.email, language: 'es' })).status, 202)
    const reset = mailbox.findLast(mail => mail.purpose === 'reset' && mail.email === ana.email).url.split('#reset-password=')[1]
    assert.equal((await off.req('POST', '/recovery/reset', '', { token: reset, newPassword: password })).status, 200)
    assert.equal((await off.req('GET', '/me', back.session)).status, 401)
    const recovered = await off.login(ana.email)
    assert.equal(recovered.body.id, a.body.id)
    assert.equal((await off.req('GET', '/projects/' + project, recovered.session)).status, 200)
    // Without recovery there is no way back for someone who only uses the provider.
    const locked = await open([], { recovery: false })
    assert.equal((await locked.req('POST', '/recovery/request', '', { email: beto.email, language: 'es' })).status, 403)

    // Reactivation needs no migration, even with registration closed.
    const again = await open([name], { registration: false })
    assert.equal((await again.visit(name, ana)).body.id, a.body.id)
    assert.equal((await again.visit(name, person('new'))).status, 403)

    // Closure blocks the identity and leaves the other account untouched. Only Admin reopens it.
    assert.equal((await again.req('POST', '/me/close', recovered.session, { currentPassword: password, confirm: ana.email })).status, 200)
    assert.equal((await again.visit(name, ana)).status, 401)
    assert.equal((await again.visit(name, beto)).body.id, b.body.id)
    assert.equal((await again.req('POST', `/users/${a.body.id}/reopen`, admin)).body.restored.projects, 1)
    const reopened = await again.visit(name, ana)
    assert.equal(reopened.body.id, a.body.id)
    assert.equal((await again.req('GET', '/projects/' + project, reopened.session)).status, 200)

    assert.ok(audit.length > 0)
    for (const value of [ana.subject, beto.subject, ana.email, 'code-', 'token-', reset, password, credentials.X_CLIENT_SECRET]) assert.ok(!JSON.stringify(audit).includes(value))
  })
}

test('a failure or the removal of one provider leaves the others and the password working', { skip: !url }, async t => {
  const { providers, open } = harness(t), all = await open(names)
  const admin = await all.administrator(), local = person('local'), people = {}
  assert.equal((await all.req('POST', '/users', admin, { email: local.email, password, role: 'dev' })).status, 201)
  for (const name of names) {
    const who = person(name)
    people[name] = { ...who, id: (await all.confirm(await all.prepare(name, who))).body.id }
    assert.ok(people[name].id)
  }
  for (const failed of names) {
    const rest = names.filter(name => name !== failed)
    providers.down.add(failed)
    const denied = await all.visit(failed, people[failed])
    assert.deepEqual([denied.status, denied.body, denied.session], [400, { error: 'externalInvalid' }, undefined])
    for (const name of rest) assert.equal((await all.visit(name, people[name])).body.id, people[name].id)
    assert.equal((await all.login(local.email)).status, 200)
    providers.down.delete(failed)
    assert.equal((await all.visit(failed, people[failed])).body.id, people[failed].id)

    const partial = await open(rest)
    assert.deepEqual((await partial.req('GET', '/auth/external')).body, { providers: rest })
    assert.equal((await partial.req('POST', '/auth/external/start', '', { provider: failed })).status, 404)
    for (const name of rest) assert.equal((await partial.visit(name, people[name])).body.id, people[name].id)
    assert.equal((await partial.login(local.email)).status, 200)
  }
})

test('the documented metrics run on the current schema', { skip: !url }, async t => {
  const { sql } = harness(t), guide = readFileSync(new URL('../../../docs/acceso-externo.md', import.meta.url), 'utf8')
  const queries = [...guide.matchAll(/```sql\n([\s\S]*?)```/g)].map(match => match[1])
  assert.equal(queries.length, 3)
  for (const query of queries) assert.ok((await sql(query)).fields.length > 1)
})
