import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import pg from 'pg'
import { createTransaction } from '../db.js'
import { createBlockRepository } from '../blocks/repository.js'
import { createLibraryUpdates, initLibraryReferences, recordLibraryReferences } from './library-references.js'

const url = process.env.API_TEST_DATABASE_URL
test('library updates respect visibility, saved versions, rollback and legacy projects', { skip: !url }, async t => {
  const schema = 'refs_' + crypto.randomBytes(8).toString('hex')
  const pool = new pg.Pool({ connectionString: url, options: '-c search_path=' + schema })
  const q = (sql, args) => pool.query(sql, args)
  const transaction = createTransaction(pool)
  await q('CREATE SCHEMA ' + schema)
  t.after(async () => { await q('DROP SCHEMA ' + schema + ' CASCADE'); await pool.end() })
  await q('CREATE TABLE projects(id uuid PRIMARY KEY,revision int,yaml text)')
  await q('CREATE TABLE blocks(id uuid PRIMARY KEY,name text,owner_id uuid,latest_version int,deleted_at timestamptz)')
  const [id, owner, shared, personal, archived] = Array.from({ length: 5 }, () => crypto.randomUUID())
  await q("INSERT INTO blocks VALUES($1,'Sensor',NULL,1,NULL),($2,'Private',$3,2,NULL),($4,'Archived',NULL,3,now())", [shared, personal, owner, archived])
  const node = (libraryId, libraryVersion = 1) => ({ libraryId, libraryVersion })
  const doc = { nodes: [node(shared), node(shared), node(shared, 2), node(personal), node(archived), node('bad'), {}] }
  await q('INSERT INTO projects VALUES($1,1,$2)', [id, JSON.stringify(doc)])
  await initLibraryReferences(q, transaction)
  await initLibraryReferences(q, transaction)
  const updates = createLibraryUpdates(q, createBlockRepository(q))
  const read = async (user = { id: crypto.randomUUID(), role: 'dev' }, revision = 1) =>
    (await updates({ items: [{ id, revision }] }, user)).items[0].block_updates
  assert.equal(await read(), undefined)
  await q('UPDATE blocks SET latest_version=2 WHERE id=$1', [shared])
  const expected = { count: 2, names: ['Sensor'], more: 0 }
  assert.deepEqual(await read(), expected)
  for (const user of [{ id: owner, role: 'dev' }, { id: crypto.randomUUID(), role: 'Admin' }]) {
    assert.deepEqual(await read(user), { count: 3, names: ['Sensor', 'Private'], more: 0 })
  }
  assert.equal(await read(undefined, 2), undefined)
  await assert.rejects(transaction(async tx => {
    await recordLibraryReferences(tx, id, 2, { nodes: [] })
    throw Error('abort')
  }), /abort/)
  assert.deepEqual(await read(), expected)
  await transaction(tx => recordLibraryReferences(tx, id, 2, { nodes: [node(shared, 2)] }))
  assert.equal(await read(undefined, 2), undefined)
})
