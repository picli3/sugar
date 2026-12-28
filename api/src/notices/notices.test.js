import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import nodemailer from 'nodemailer'
import { errorHandler } from '../shared/http.js'
import { registerNotices } from './routes.js'
import { createProjectService } from '../projects/service.js'
import { createNoticeService, noticePageSize } from './service.js'
import { createNoticeWorker, mailOutcome, maxAttempts, renderNotice } from './mail.js'

const owner = { id: 'owner', role: 'dev' }, ana = 'ana'
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

function fixture({ failNotice = false, failCommit = false } = {}) {
  let state = { members: {}, notices: [] }, queue = Promise.resolve()
  const tx = () => { throw Error('Repositories receive the transaction, they do not run SQL here') }
  const same = value => assert.equal(value, tx)
  const service = createNoticeService({ mailEnabled: true, notices: { add: async (query, notice) => {
    same(query)
    state.notices.push(notice)
    if (failNotice) throw Error('notice failed')
  } } })
  const projects = createProjectService({
    recordNotice: service.record,
    // One transaction at a time, like the row lock on the project, with rollback on failure.
    transaction: fn => {
      const run = queue.then(async () => {
        const before = structuredClone(state)
        try { const result = await fn(tx); if (failCommit) throw Error('commit failed'); return result } catch (e) { state = before; throw e }
      })
      queue = run.catch(() => {})
      return run
    },
    projects: {
      find: async (_id, userId) => ({ id: 'p', name: 'Firefly-node', yaml: '', created_by: owner.id, visibility: 'private', member_role: state.members[userId] }),
      memberAccount: async (email, query) => { same(query); return email === 'ana@example.invalid' ? { id: ana, email, role: 'dev', active: true } : undefined },
      memberRole: async (_id, userId, query) => { same(query); return state.members[userId] ?? null },
      setMember: async (_id, userId, role, query) => { same(query); state.members[userId] = role },
      removeMember: async (_id, userId, query) => { same(query); const had = userId in state.members; delete state.members[userId]; return had ? userId : undefined },
    },
  })
  const share = (role, user = owner) => projects.setMember('p', user, { email: 'ana@example.invalid', role })
  return { projects, share, remove: () => projects.removeMember('p', owner, ana), state: () => state, kinds: () => state.notices.map(n => [n.kind, n.role]) }
}

test('only effective access changes produce a notice, and sharing again produces a new one', async () => {
  const f = fixture()
  await f.share('reader'); await f.share('reader'); await f.share('editor'); await f.remove(); await f.remove()
  assert.deepEqual(f.kinds(), [['granted', 'reader'], ['changed', 'editor'], ['revoked', null]])
  assert(f.state().notices.every(n => n.recipient === ana && n.actor === owner.id && n.projectName === 'Firefly-node' && n.mail === true))
  await f.share('reader')
  assert.deepEqual(f.kinds().at(-1), ['granted', 'reader'])
})

test('concurrent identical requests produce one notice', async () => {
  const f = fixture()
  await Promise.all([f.share('reader'), f.share('reader'), f.share('reader')])
  assert.equal(f.state().notices.length, 1)
  await Promise.all([f.remove(), f.remove()])
  assert.deepEqual(f.kinds(), [['granted', 'reader'], ['revoked', null]])
})

test('rejected or reverted operations leave neither access nor notices', async () => {
  const f = fixture()
  await assert.rejects(f.share('reader', { id: 'stranger', role: 'dev' }), { status: 403 })
  await assert.rejects(f.share('Admin'), { status: 400 })
  await assert.rejects(f.projects.setMember('p', owner, { email: 'nobody@example.invalid', role: 'reader' }), { status: 404 })
  assert.deepEqual(f.state(), { members: {}, notices: [] })
  for (const options of [{ failNotice: true }, { failCommit: true }]) {
    const broken = fixture(options)
    await assert.rejects(broken.share('reader'), /failed/)
    assert.deepEqual(broken.state(), { members: {}, notices: [] })
  }
})

test('people get no notice about a change they made to their own access', async () => {
  const added = [], service = createNoticeService({ notices: { add: async (_tx, notice) => added.push(notice) } })
  await service.record(null, { project: { id: 'p', name: 'P' }, recipient: 'admin', actor: 'admin', kind: 'granted', role: 'reader' })
  assert.deepEqual(added, [])
  await service.record(null, { project: { id: 'p', name: 'P' }, recipient: 'ana', actor: 'admin', kind: 'revoked' })
  assert.equal(added[0].mail, false); assert.equal(added[0].role, null)
})

test('listing, counting and reading are bound to the signed-in recipient', async () => {
  const calls = [], rows = Array.from({ length: noticePageSize + 1 }, (_, i) => ({ id: uuid(i), read_at: i ? null : new Date(), cursor: 'cursor' + i, kind: 'revoked' }))
  const service = createNoticeService({ notices: {
    unread: async user => { calls.push(user); return 2 },
    page: async (user, limit, at, id) => { calls.push(user); assert.equal(limit, noticePageSize + 1); return at ? [rows[0]] : rows },
    markRead: async (user, id) => { calls.push(user); return user === ana && id === uuid(1) ? 1 : 0 },
  } })
  const first = await service.list({ id: ana })
  assert.equal(first.items.length, noticePageSize); assert.equal(first.next, 'cursor' + (noticePageSize - 1))
  assert.deepEqual(first.items[0], { id: uuid(0), kind: 'revoked', unread: false }); assert.equal(first.items[1].unread, true)
  assert.equal((await service.list({ id: ana }, `2026-01-01 00:00:00+00|${uuid(1)}`)).next, null)
  assert.deepEqual(await service.read({ id: ana }, uuid(1)), { unread: 2 })
  assert(calls.every(id => id === ana))
  await assert.rejects(service.read({ id: 'third' }, uuid(1)), { status: 404 })
  for (const id of [undefined, null, 'x', 4]) await assert.rejects(service.read({ id: ana }, id), { status: 400 })
  for (const before of ['x', '|', `2026-01-01|${uuid(1)}|x`, `never|${uuid(1)}`, ['a', 'b']]) await assert.rejects(service.list({ id: ana }, before), { status: 400 })
})

test('HTTP routes use the session identity, ignore other recipients and are never cached', async t => {
  const app = express(), seen = []
  app.use(express.json(), (req, _res, next) => { req.user = { id: ana }; next() })
  registerNotices(app, createNoticeService({ notices: {
    unread: async user => { seen.push(user); return 1 }, page: async user => { seen.push(user); return [] }, markRead: async user => { seen.push(user); return 1 },
  } }))
  app.use(errorHandler)
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const request = (path, body) => fetch(`http://127.0.0.1:${server.address().port}/api/notices${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})
  const list = await request('?recipient=third')
  assert.match(list.headers.get('cache-control'), /no-store/); assert.deepEqual(await list.json(), { items: [], next: null })
  assert.deepEqual(await (await request('/count?user=third')).json(), { unread: 1 })
  assert.deepEqual(await (await request('/read', { id: uuid(1), recipient: 'third' })).json(), { unread: 1 })
  assert.equal((await request('/read', {})).status, 400); assert.equal((await request('?before=x')).status, 400)
  assert.deepEqual([...new Set(seen)], [ana])
})

const notice = { id: uuid(9), kind: 'granted', role: 'editor', project_id: uuid(3), project_name: 'Firefly-node', actor: 'Rey', created_at: '2026-12-28T15:00:00Z', language: 'es' }

test('messages cover each event in both languages, and removals carry no link', () => {
  const origin = 'https://sugar.invalid', link = `${origin}/#project=${uuid(3)}`
  for (const [language, kind, expected] of [
    ['es', 'granted', /Rey te dio acceso de edición al proyecto «Firefly-node»/], ['en', 'granted', /Rey gave you edit access to the project “Firefly-node”/],
    ['es', 'changed', /Ahora tienes acceso de edición/], ['en', 'changed', /You now have edit access/],
    ['es', 'revoked', /Rey retiró tu acceso/], ['en', 'revoked', /Rey removed your access/],
  ]) {
    const message = renderNotice({ ...notice, language, kind, role: kind === 'revoked' ? null : 'editor' }, origin)
    assert.match(message.text, expected); assert.match(message.text, /2026/); assert.match(message.subject, /Firefly-node/)
    assert.equal(message.text.includes(link), kind !== 'revoked'); assert.equal(message.text.includes('http'), kind !== 'revoked')
    assert.doesNotMatch(message.text, /undefined|null/)
  }
  const hostile = renderNotice({ ...notice, actor: null, project_name: 'A\r\nBcc: x@example.invalid\n' + 'é'.repeat(300) }, origin)
  assert.doesNotMatch(hostile.subject, /[\r\n]/); assert([...hostile.subject].length < 180)
  assert.match(hostile.text, /^Un usuario de Sugar te dio/)
})

test('only failures that precede acceptance are retried, up to a limit and without private data', () => {
  const connect = Object.assign(Error('connect ECONNREFUSED'), { code: 'ESOCKET', syscall: 'connect', command: 'CONN' })
  for (const error of [connect, { code: 'EAUTH', responseCode: 535 }, { code: 'EENVELOPE', responseCode: 451 }, { code: 'ETIMEDOUT', timeoutType: 'CONNECT_TIMEOUT' }, { code: 'SECRET_CONFIG' }]) {
    assert.equal(mailOutcome(error, 1).state, 'pending')
    assert.equal(mailOutcome(error, maxAttempts).state, 'failed')
  }
  assert.deepEqual(mailOutcome({ code: 'EENVELOPE', responseCode: 550, response: '550 ana@example.invalid unknown' }, 1), { state: 'failed', code: 'SMTP_550' })
  // The server may have accepted the message in these cases.
  for (const error of [Error('Delivery timeout'), { code: 'ECONNECTION', command: 'CONN' }, { code: 'ETIMEDOUT', command: 'CONN', timeoutType: 'SOCKET_TIMEOUT' }, undefined]) assert.equal(mailOutcome(error, 1).state, 'uncertain')
  assert.equal(mailOutcome({ code: 'ana@example.invalid' }, 1).code, 'UNKNOWN')
})

test('a real refused connection is recognized as safe to retry', async () => {
  const transport = nodemailer.createTransport({ host: '127.0.0.1', port: 1, connectionTimeout: 2000 })
  const failure = await transport.sendMail({ from: 'a@example.invalid', to: 'b@example.invalid', text: 'x' }).catch(e => e)
  assert.equal(mailOutcome(failure, 1).state, 'pending')
})

test('the worker sends each claimed message once and records the outcome', async () => {
  const settled = [], sent = [], jobs = [{ ...notice, email: 'ana@example.invalid', allowed: true, attempt: 1 }, { ...notice, allowed: false }, { ...notice, email: 'ana@example.invalid', allowed: true, attempt: 1 }]
  let fail, inside = false
  const options = {
    notices: { claim: async () => { assert(inside); return jobs.shift() }, settle: async (...args) => settled.push(args) },
    transaction: async fn => { inside = true; try { return await fn() } finally { inside = false } },
    mail: { sendNews: async (address, message) => { assert.equal(inside, false); if (fail) throw fail; sent.push([address, message.subject]) } },
    config: { enabled: true, origin: 'https://sugar.invalid' },
  }
  assert.equal(await createNoticeWorker({ ...options, config: { enabled: false } })(), false); assert.equal(jobs.length, 3)
  const tick = createNoticeWorker(options)
  assert.equal(await tick(), true); assert.equal(await tick(), true)
  fail = { responseCode: 451 }
  assert.equal(await tick(), true); assert.equal(await tick(), false)
  assert.deepEqual(sent, [['ana@example.invalid', 'Sugar · Ya tienes acceso a Firefly-node']])
  assert.deepEqual(settled, [[notice.id, 'accepted', null], [notice.id, 'pending', 'SMTP_451']])
})
