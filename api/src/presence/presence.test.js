import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { errorHandler } from '../shared/http.js'
import { teamLimit } from './repository.js'
import { registerPresence } from './routes.js'
import { createPresenceService, presenceWindowMs } from './service.js'

const rey = { id: 'rey', role: 'dev' }, ana = { id: 'ana', role: 'dev' }, luis = { id: 'luis', role: 'view' }, third = { id: 'third', role: 'dev' }

function fixture() {
  let clock = Date.parse('2026-12-28T15:00:00Z')
  const members = { ana: 'editor', luis: 'reader' }, sessions = {}
  const open = (id, user, expires = Infinity) => { sessions[id] = { user: user.id, expires, seen: 0, revoked: false } }
  const newest = id => Math.max(0, ...Object.values(sessions).filter(s => s.user === id && !s.revoked && s.expires > clock).map(s => s.seen))
  const service = createPresenceService({
    now: () => new Date(clock),
    access: async (id, userId) => id === 'missing' ? undefined : { created_by: rey.id, visibility: id, member_role: members[userId] ?? null },
    presence: {
      beat: async (id, now, quiet) => { if (sessions[id].seen < Date.parse(now) - quiet) sessions[id].seen = Date.parse(now) },
      team: async () => [['rey', 'owner'], ...Object.entries(members)].map(([id, role]) => ({
        id, role, name: id, avatar: null, seen_at: newest(id) ? new Date(newest(id)) : null, email: id + '@example.invalid', auth_version: 4, position: '1',
      })),
    },
  })
  return { service, sessions, members, open, wait: seconds => { clock += seconds * 1000 }, now: () => clock,
    online: async () => (await service.status('private', rey)).items.filter(p => p.online).map(p => p.id) }
}

test('a person is online while any valid session signals, wherever they are in the application', async () => {
  const f = fixture()
  f.open('laptop', ana); f.open('phone', ana)
  assert.deepEqual(await f.online(), [])
  await f.service.beat('laptop'); await f.service.beat('phone')
  assert.deepEqual(await f.online(), ['ana'])
  // Closing one device leaves the other one signalling.
  for (let i = 0; i < 6; i++) { f.wait(30); await f.service.beat('phone') }
  assert.deepEqual(await f.online(), ['ana'])
  // A background tab reduced to one signal per minute, with one of them lost.
  f.wait(60); assert.deepEqual(await f.online(), ['ana'])
  f.wait(59); assert.deepEqual(await f.online(), ['ana'])
  // Last tab closed or network lost, then reconnected.
  f.wait(1); assert.deepEqual(await f.online(), [])
  await f.service.beat('phone'); assert.deepEqual(await f.online(), ['ana'])
  assert.equal(presenceWindowMs, 120000)
})

test('revoked and expired sessions stop counting immediately', async () => {
  const f = fixture()
  f.open('laptop', ana); f.open('phone', ana, f.now() + 60000)
  await f.service.beat('laptop'); await f.service.beat('phone')
  f.sessions.laptop.revoked = true; assert.deepEqual(await f.online(), ['ana'])
  f.wait(60); assert.deepEqual(await f.online(), [])
})

test('only the team can read it, and removed members lose it at once', async () => {
  const f = fixture()
  for (const method of ['team', 'status']) {
    for (const user of [rey, ana, luis]) assert.equal((await f.service[method]('private', user)).items.length, 3)
    await assert.rejects(f.service[method]('private', { id: 'root', role: 'Admin' }), { status: 403 })
    for (const project of ['private', 'public']) await assert.rejects(f.service[method](project, third), { status: 403 })
    await assert.rejects(f.service[method]('missing', rey), { status: 404 })
  }
  delete f.members.ana
  await assert.rejects(f.service.team('private', ana), { status: 403 })
  assert.deepEqual((await f.service.team('private', rey)).items.map(p => p.id), ['rey', 'luis'])
})

test('responses carry only the public fields and say when the list is cut', async () => {
  const f = fixture()
  assert.deepEqual((await f.service.team('private', rey)).items[1], { id: 'ana', role: 'editor', online: false, name: 'ana', avatar: null })
  assert.deepEqual((await f.service.status('private', rey)).items[1], { id: 'ana', role: 'editor', online: false })
  const crowd = createPresenceService({ access: async () => ({ created_by: rey.id }), presence: { team: async () => Array.from({ length: teamLimit + 1 }, (_, id) => ({ id, role: 'reader' })) } })
  const { items, more } = await crowd.team('p', rey)
  assert.equal(items.length, teamLimit); assert.equal(more, true)
})

test('HTTP: the signal uses the session only, whatever the body says', async t => {
  const app = express(), beats = []
  app.use(express.json(), (req, _res, next) => { req.user = ana; req.sessionId = 'laptop'; next() })
  registerPresence(app, { beat: async (...args) => { beats.push(args) }, team: async (id, user) => ({ id, user: user.id }), status: async id => ({ status: id }) })
  app.use(errorHandler)
  const server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(() => new Promise(resolve => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}/api`
  const res = await fetch(base + '/presence', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sessionId: 'other', project: 'p', at: 0 }) })
  assert.deepEqual(await res.json(), { ok: true }); assert.match(res.headers.get('cache-control'), /no-store/)
  assert.deepEqual(beats, [['laptop']])
  assert.deepEqual(await (await fetch(base + '/projects/p/team')).json(), { id: 'p', user: 'ana' })
  assert.deepEqual(await (await fetch(base + '/projects/p/team/status')).json(), { status: 'p' })
})
