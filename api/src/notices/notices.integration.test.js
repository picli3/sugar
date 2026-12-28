import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import pg from 'pg'
import { createTransaction } from '../db.js'
import { createProjectRepository } from '../projects/repository.js'
import { createProjectService } from '../projects/service.js'
import { createNoticeRepository, initNotices } from './repository.js'
import { createNoticeService } from './service.js'
import { createNoticeWorker } from './mail.js'

const url = process.env.API_TEST_DATABASE_URL
test('access notices commit with the membership change, stay private and send one email each', { skip: !url }, async t => {
  const schema = 'notices_' + crypto.randomBytes(8).toString('hex')
  const pool = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema })
  const q = (sql, params) => pool.query(sql, params), transaction = createTransaction(pool)
  await q('CREATE SCHEMA ' + schema)
  t.after(async () => { await q('DROP SCHEMA ' + schema + ' CASCADE'); await pool.end() })
  await q(`CREATE TABLE users(id uuid PRIMARY KEY,email text UNIQUE,role text DEFAULT 'dev',language text DEFAULT 'es',display_name text,active boolean DEFAULT true,closed_at timestamptz)`)
  await q(`CREATE TABLE projects(id uuid PRIMARY KEY,name text,yaml text DEFAULT '',revision integer DEFAULT 1,visibility text DEFAULT 'private',created_by uuid REFERENCES users(id),
    sync_repository text,sync_branch text,settings_version integer DEFAULT 1,created_at timestamptz DEFAULT now(),deleted_at timestamptz)`)
  await q('CREATE TABLE project_members(project_id uuid REFERENCES projects(id),user_id uuid REFERENCES users(id),role text,PRIMARY KEY(project_id,user_id))')
  await initNotices(q); await initNotices(q)

  const [rey, ana, luis] = ['Rey', 'Ana', 'Luis'].map(name => ({ id: crypto.randomUUID(), role: 'dev', name, email: name.toLowerCase() + '@example.invalid' }))
  for (const user of [rey, ana, luis]) await q('INSERT INTO users(id,email,display_name) VALUES($1,$2,$3)', [user.id, user.email, user.name])
  const id = crypto.randomUUID()
  await q("INSERT INTO projects(id,name,created_by) VALUES($1,'Firefly-node',$2)", [id, rey.id])

  const repository = createNoticeRepository(q), notices = createNoticeService({ notices: repository, mailEnabled: true })
  const build = recordNotice => createProjectService({ projects: createProjectRepository(q), transaction, recordNotice })
  const projects = build(notices.record)
  const share = role => projects.setMember(id, rey, { email: ana.email, role }), remove = () => projects.removeMember(id, rey, ana.id)
  const mailbox = []
  let fail
  const tick = createNoticeWorker({ notices: repository, transaction, config: { enabled: true, origin: 'https://sugar.invalid' },
    mail: { sendNews: async (address, message) => { if (fail) throw fail; mailbox.push({ address, ...message }) } } })
  const drain = async () => { while (await tick()); }

  await share('reader'); await share('reader'); await share('editor')
  let list = (await notices.list(ana)).items
  assert.deepEqual(list.map(n => [n.kind, n.role, n.actor, n.can_open]), [['changed', 'editor', 'Rey', true], ['granted', 'reader', 'Rey', true]])
  await remove(); await remove()
  await Promise.all([drain(), drain()])
  assert.deepEqual(mailbox.map(m => m.address), [ana.email, ana.email, ana.email])
  await drain(); assert.equal(mailbox.length, 3)

  list = (await notices.list(ana)).items
  assert.deepEqual(list.map(n => n.kind), ['revoked', 'changed', 'granted']); assert(list.every(n => !n.can_open))
  await assert.rejects(projects.get(id, ana), { status: 403 })
  assert.deepEqual(await notices.count(ana), { unread: 3 }); assert.deepEqual(await notices.count(luis), { unread: 0 })
  assert.deepEqual((await notices.list(luis)).items, [])
  await assert.rejects(notices.read(luis, list[0].id), { status: 404 }); assert.deepEqual(await notices.count(ana), { unread: 3 })
  assert.deepEqual(await notices.read(ana, list[0].id), { unread: 2 }); assert.deepEqual(await notices.read(ana, list[0].id), { unread: 2 })

  // Concurrent requests: one effective change, one notice.
  await Promise.all([share('reader'), share('reader'), share('reader')])
  assert.equal((await notices.count(ana)).unread, 3)
  // A failure after recording the notice reverts everything.
  const failing = build(async (...args) => { await notices.record(...args); throw Error('Injected failure') })
  await assert.rejects(failing.setMember(id, rey, { email: ana.email, role: 'editor' }), /Injected/)
  await assert.rejects(failing.removeMember(id, rey, ana.id), /Injected/)
  assert.equal((await notices.count(ana)).unread, 3); assert.equal((await projects.get(id, ana)).permissions.role, 'reader')

  // A temporary mail failure keeps access and notice, then is retried once.
  const state = async () => (await q('SELECT mail_state,mail_attempts,mail_error FROM project_notices ORDER BY created_at DESC LIMIT 1')).rows[0]
  fail = { responseCode: 451, response: '451 ' + ana.email }
  await drain()
  assert.deepEqual(await state(), { mail_state: 'pending', mail_attempts: 1, mail_error: 'SMTP_451' })
  fail = null
  await drain(); assert.equal(mailbox.length, 3)
  await q("UPDATE project_notices SET mail_next_at=now() WHERE mail_state='pending'")
  await drain(); assert.equal(mailbox.length, 4); assert.equal((await state()).mail_state, 'accepted')
  // An interrupted send is never repeated.
  await q("UPDATE project_notices SET mail_state='sending',mail_next_at=now()-interval '1 second' WHERE mail_attempts=2")
  await drain(); assert.equal(mailbox.length, 4); assert.equal((await state()).mail_state, 'uncertain')

  // Pages don't overlap, and purging the project keeps the notices.
  for (let i = 0; i < 11; i++) { await share('editor'); await share('reader') }
  const first = await notices.list(ana), second = await notices.list(ana, first.next)
  assert.equal(first.items.length, 20); assert.equal(second.next, null)
  assert.equal(new Set([...first.items, ...second.items].map(n => n.id)).size, 26)
  await q('DELETE FROM project_members'); await q('DELETE FROM projects')
  const kept = (await notices.list(ana)).items[0]
  assert.equal(kept.project_id, null); assert.equal(kept.project_name, 'Firefly-node'); assert.equal(kept.can_open, false)
})
