import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import pg from 'pg'
import { initSessionDb } from '../auth/sessions.js'
import { initAvatarDb } from '../profile/avatar.js'
import { createProjectRepository } from '../projects/repository.js'
import { createPresenceRepository, initPresence } from './repository.js'
import { createPresenceService } from './service.js'

const url = process.env.API_TEST_DATABASE_URL
test('presence groups valid sessions per person and follows membership (isolated PostgreSQL)', { skip: !url }, async t => {
  const schema = 'presence_' + crypto.randomBytes(8).toString('hex')
  const pool = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema }), q = (sql, params) => pool.query(sql, params)
  await q('CREATE SCHEMA ' + schema)
  t.after(async () => { await q('DROP SCHEMA ' + schema + ' CASCADE'); await pool.end() })
  await q(`CREATE TABLE users(id uuid PRIMARY KEY,email text,password_hash text,role text DEFAULT 'dev',display_name text,active boolean DEFAULT true)`)
  await q(`CREATE TABLE projects(id uuid PRIMARY KEY,created_by uuid REFERENCES users(id),visibility text DEFAULT 'private',revision integer DEFAULT 1,deleted_at timestamptz)`)
  await q('CREATE TABLE project_members(project_id uuid REFERENCES projects(id),user_id uuid REFERENCES users(id),role text,PRIMARY KEY(project_id,user_id))')
  await initSessionDb(q); await initAvatarDb(q); await initPresence(q); await initPresence(q)

  const [rey, ana, luis] = ['Rey', 'Ana', null].map(name => ({ id: crypto.randomUUID(), role: 'dev', name }))
  for (const user of [rey, ana, luis]) await q('INSERT INTO users(id,email,display_name) VALUES($1,$2,$3)', [user.id, user.id + '@example.invalid', user.name])
  const project = crypto.randomUUID()
  await q('INSERT INTO projects(id,created_by) VALUES($1,$2)', [project, rey.id])
  await q("INSERT INTO project_members VALUES($1,$2,'editor'),($1,$3,'reader')", [project, ana.id, luis.id])
  await q("INSERT INTO user_avatars(user_id,image) VALUES($1,'data:image/webp;base64,AAAA')", [ana.id])
  let clock = Date.now()
  const session = async (user, minutes = 60) => {
    const id = crypto.randomUUID()
    await q('INSERT INTO user_sessions(id,user_id,auth_version,expires_at) VALUES($1,$2,0,$3)', [id, user.id, new Date(clock + minutes * 60000)])
    return id
  }
  const service = createPresenceService({ presence: createPresenceRepository(q), access: createProjectRepository(q).access, now: () => new Date(clock) })
  const online = async () => (await service.status(project, rey)).items.filter(p => p.online).map(p => p.id)

  const { items, more } = await service.team(project, ana)
  assert.equal(more, false)
  assert.deepEqual(items, [
    { id: rey.id, role: 'owner', online: false, name: 'Rey', avatar: null },
    { id: ana.id, role: 'editor', online: false, name: 'Ana', avatar: 'data:image/webp;base64,AAAA' },
    { id: luis.id, role: 'reader', online: false, name: null, avatar: null },
  ])
  const laptop = await session(ana), phone = await session(ana, 5)
  await Promise.all([service.beat(laptop), service.beat(laptop), service.beat(phone)])
  assert.deepEqual(await online(), [ana.id])
  await q('UPDATE user_sessions SET revoked_at=now() WHERE id=$1', [laptop]); assert.deepEqual(await online(), [ana.id])
  await q('UPDATE users SET auth_version=1 WHERE id=$1', [ana.id]); assert.deepEqual(await online(), [])
  await q('UPDATE users SET auth_version=0 WHERE id=$1', [ana.id]); assert.deepEqual(await online(), [ana.id])
  // A session opened before enabling the second factor is no longer accepted.
  await q('INSERT INTO mfa_credentials(user_id,enabled,secret_box) VALUES($1,true,$2)', [ana.id, { v: 1, iv: 'a'.repeat(24), tag: 'b'.repeat(32), data: 'c'.repeat(64) }])
  assert.deepEqual(await online(), [])
  await q('DELETE FROM mfa_credentials'); assert.deepEqual(await online(), [ana.id])
  clock += 120000; assert.deepEqual(await online(), [])
  await service.beat(phone); assert.deepEqual(await online(), [ana.id])
  clock += 180000; await service.beat(phone); assert.deepEqual(await online(), [], 'an expired session never counts')

  // Only one timestamp per session is kept, and old ones disappear.
  assert.equal((await q('SELECT count(*)::int AS n FROM session_presence')).rows[0].n, 2)
  clock += 2 * 86400000; await service.beat(await session(rey))
  assert.equal((await q('SELECT count(*)::int AS n FROM session_presence')).rows[0].n, 1)
  await q('DELETE FROM project_members WHERE user_id=$1', [ana.id])
  await assert.rejects(service.team(project, ana), { status: 403 })
  await q('UPDATE users SET active=false WHERE id=$1', [luis.id])
  assert.deepEqual((await service.team(project, rey)).items.map(p => p.id), [rey.id])
})
