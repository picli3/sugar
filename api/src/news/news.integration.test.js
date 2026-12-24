import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import pg from 'pg'
import { createTransaction } from '../db.js'
import { initRegistrationDb } from '../registration/repository.js'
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
})
