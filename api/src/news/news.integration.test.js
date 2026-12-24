import { createChannel } from './channel.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import pg from 'pg'
import { createTransaction } from '../db.js'
import { initRegistrationDb } from '../registration/repository.js'
import { createCampaigns, createNewsWorker } from './campaigns.js'
import { initNews, newsRepository } from './repository.js'
import { newsService } from './service.js'
import { createFeed } from './feed.js'

const url = process.env.API_TEST_DATABASE_URL
test('news visibility, conflicts, per-user read state and bounded mark-all', { skip: !url }, async t => {
  const schema = 'news_' + crypto.randomBytes(8).toString('hex')
  const pool = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema })
  const q = (sql, params) => pool.query(sql, params), transaction = createTransaction(pool)
  await q('CREATE SCHEMA ' + schema)
  t.after(async () => { await q('DROP SCHEMA ' + schema + ' CASCADE'); await pool.end() })
  await q("CREATE TABLE users(id uuid PRIMARY KEY,email text,active boolean DEFAULT true,closed_at timestamptz,created_at timestamptz DEFAULT now(),role text DEFAULT 'dev')")
  await q('CREATE TABLE settings(key text PRIMARY KEY, value jsonb NOT NULL)')
  await initRegistrationDb(q)
  await initNews(q)
  await initNews(q)
  const user = { id: crypto.randomUUID() }, other = crypto.randomUUID()
  await q("INSERT INTO users(id,email,email_verified_at) VALUES($1,'a@example.invalid',now()),($2,'b@example.invalid',now())", [user.id, other])
  const repo = newsRepository(q, transaction), editor = newsService(repo), feed = createFeed(q)
  const content = { language: 'es', topic: 'updates', title: 'Hola', summary: 'Texto', body: 'Novedad' }
  const draft = await editor.save(user, null, { state: 'draft', content })
  assert.equal(await repo.find(draft.id), undefined)
  const publish = { state: 'published', version: 1, content }
  const post = await editor.save(user, draft.id, publish)
  await assert.rejects(editor.save(user, draft.id, publish), { status: 409 })
  assert.equal((await feed.list(user.id, 'updates')).items.length, 1)
  assert.equal((await feed.list(user.id, 'features')).items.length, 0)
  const { snapshot } = await feed.count(user.id)
  const second = await editor.save(user, null, { state: 'draft', content })
  await editor.save(user, second.id, publish)
  await feed.mark(user.id, null, snapshot)
  assert.equal((await feed.count(user.id)).unread, 1)
  assert.equal((await feed.count(other)).unread, 2)
  await feed.mark(other, post.id)
  await editor.save(user, post.id, { ...publish, version: 2 })
  assert.equal((await feed.count(other)).unread, 1)
  await editor.save(user, second.id, { state: 'withdrawn', version: 2 })
  assert.equal((await feed.count(other)).unread, 0)
  assert.equal(await repo.find(second.id), undefined)
  const late = crypto.randomUUID()
  await q('INSERT INTO users(id) VALUES($1)', [late])
  assert.equal((await feed.count(late)).unread, 0)

  const mailbox = []
  let fail
  const options = { q, transaction, secret: crypto.randomUUID(), config: { enabled: true, origin: 'https://test.invalid' },
    mail: { assertConfigured: async () => {}, sendNews: async (email, message) => {
      if (fail) throw fail
      mailbox.push({ email, message })
    } } }
  const campaigns = createCampaigns(options), tick = createNewsWorker(options)
  const prepare = async () => {
    const draft = await editor.save(user, null, { state: 'draft', content })
    const item = await editor.save(user, draft.id, publish)
    const review = await campaigns.preview(user.id, item.id)
    return { item, accept: { stamp: review.stamp, confirm: true } }
  }
  const choices = { updates: true, features: false, tutorials: false }
  await q("INSERT INTO news_preferences(user_id,choices,source) VALUES($1,$3,'registration'),($2,$3,'settings')", [user.id, other, choices])
  const { item, accept } = await prepare()
  const approve = () => campaigns.approve(user.id, item.id, accept)
  await assert.rejects(createCampaigns({ ...options, config: { enabled: false } }).approve(user.id, item.id, accept), { status: 403 })
  await q('UPDATE users SET active=false WHERE id=$1', [other])
  await assert.rejects(approve(), { status: 409 })
  await q('UPDATE users SET active=true WHERE id=$1', [other])
  const channel = createChannel(options)
  const before = await channel.status()
  assert.equal(before.enabled, true)
  await approve()
  const paused = await channel.change({ ...before, enabled: false })
  assert.equal(paused.pending, 2)
  await tick()
  assert.equal(mailbox.length, 0)
  const preview = await campaigns.preview(user.id, item.id)
  assert.equal(preview.enabled, false)
  assert.ok(preview.text.includes(options.config.origin + '/#news=' + item.id))
  await assert.rejects(approve(), { status: 403 })
  await assert.rejects(campaigns.test(user, item.id, accept), { status: 403 })
  await assert.rejects(channel.change(before), { status: 409 })
  await assert.rejects(channel.change({ ...paused, enabled: true, pending: 0 }), { status: 409 })
  await channel.change({ ...paused, enabled: true })
  await assert.rejects(approve(), { status: 409 })
  await q("UPDATE news_preferences SET choices='{}' WHERE user_id=$1", [other])
  await Promise.all([tick(), tick()])
  assert.equal(mailbox.length, 1)
  assert.equal(mailbox[0].email, 'a@example.invalid')
  assert.match(mailbox[0].message.text, /#unsubscribe=[a-f0-9]{64}/)
  assert.deepEqual((await campaigns.history(item.id))[0].counts, { accepted: 1, skipped: 1 })
  const scheduled = await prepare()
  const campaign = await campaigns.approve(user.id, scheduled.item.id, { ...scheduled.accept, at: new Date(Date.now()+3600000).toISOString() })
  await tick()
  assert.equal(mailbox.length, 1)
  await campaigns.cancel(user.id, scheduled.item.id, campaign.id)
  assert.deepEqual((await campaigns.history(scheduled.item.id))[0].counts, { skipped: 1 })
  const changed = await prepare()
  await campaigns.approve(user.id, changed.item.id, changed.accept)
  await editor.save(user, changed.item.id, { ...publish, version: 2 })
  await tick()
  assert.deepEqual((await campaigns.history(changed.item.id))[0].counts, { skipped: 1 })
  const retry = await prepare()
  await campaigns.approve(user.id, retry.item.id, retry.accept)
  fail = { responseCode: 450 }
  await tick()
  assert.deepEqual((await campaigns.history(retry.item.id))[0].counts, { pending: 1 })
  await q("UPDATE news_deliveries SET next_at=now() WHERE state='pending'")
  fail = Error('timeout')
  await tick()
  await tick()
  assert.deepEqual((await campaigns.history(retry.item.id))[0].counts, { uncertain: 1 })
  await q("UPDATE users SET email='changed@example.invalid' WHERE id=$1", [user.id])
  assert.equal((await q('SELECT * FROM news_preferences WHERE user_id=$1', [user.id])).rowCount, 0)
})
