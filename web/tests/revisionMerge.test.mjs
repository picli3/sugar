import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import YAML from 'yaml'
import { componentLoader } from '../test-support/components.mjs'

const { load, render } = await componentLoader({ after })
const { combineRevisions, conflictText, mergeAttempts, mergeLabels, saveRevision } = await load('revisionMerge.ts')

const node = (id, x = 0) => ({ id, position: { x, y: 0 }, block: { name: id, function: 'Prueba', ports: [{ id: 'a', label: 'A', protocol: 'SPI', direction: 'bidirectional' }] } })
const yaml = (...nodes) => YAML.stringify({ name: 'Proyecto', nodes, edges: [] })
const failure = (status, message = 'HTTP ' + status) => Object.assign(Error(message), { status })
const ids = text => YAML.parse(text).nodes.map(n => n.id + ':' + n.position.x)

// A server with the real contract: exact revisions, validation before the revision check and 409.
function server(...history) {
  const state = { revisions: new Map(history.map((text, index) => [10 + index, text])), calls: [], canEdit: true, before: {}, left: false }
  state.revision = 9 + history.length
  state.commit = text => { state.revisions.set(++state.revision, text); return { revision: state.revision } }
  const step = async (name, action) => { state.calls.push(name); await state.before[name]?.(); if (!state.canEdit) throw failure(403); return action() }
  state.sources = (text, baseRevision = 10) => ({
    yaml: text, baseRevision, active: () => !state.left,
    latest: () => step('latest', () => ({ revision: state.revision, yaml: state.revisions.get(state.revision) })),
    revision: wanted => step('revision', () => { if (!state.revisions.has(wanted)) throw failure(404); return state.revisions.get(wanted) }),
    validate: () => step('validate', () => ({ ok: true })),
    save: (content, expected) => step('save', () => { if (expected !== state.revision) throw failure(409); return state.commit(content) }),
  })
  return state
}
const v10 = yaml(node('mcu'), node('imu'))
const ana = yaml(node('mcu'), node('imu'), node('sensor')), leo = yaml(node('mcu', 90), node('imu'))

test('Ana adds a sensor, Leo moves a block and v12 has both while v11 is kept', async () => {
  const api = server(v10)
  assert.equal((await saveRevision(api.sources(leo))).remote, undefined)
  const result = await saveRevision(api.sources(ana))
  assert.deepEqual([result.status, result.saved.revision, result.remote.revision], ['saved', 12, 11])
  assert.deepEqual(ids(api.revisions.get(12)), ['mcu:90', 'imu:0', 'sensor:0'])
  assert.equal(result.yaml, api.revisions.get(12))
  assert.equal(api.revisions.get(11), leo); assert.equal(api.revisions.get(10), v10)
})

test('a save without other revisions sends the document untouched and downloads nothing', async () => {
  const api = server(v10)
  assert.equal((await saveRevision(api.sources(ana))).yaml, ana)
  assert.deepEqual(api.calls, ['validate', 'save'])
})

test('conflicts write nothing, however the person got there', async () => {
  for (const mine of [yaml(node('mcu', 5), node('imu')), yaml(node('imu'))]) {
    const api = server(v10, leo)
    for (const act of [saveRevision, combineRevisions]) {
      const result = await act(api.sources(mine))
      assert.deepEqual([result.status, result.reason, result.revision, result.conflicts.length], ['conflict', 'conflicts', 11, 1])
      assert.ok(result.proposal)
    }
    assert.equal(api.revision, 11)
  }
})

test('validation may refuse an outdated document before the revision check', async () => {
  const api = server(v10, leo)
  let refused = 0
  api.before.validate = () => { if (!refused++) throw failure(400, 'Conexión inválida') }
  const result = await saveRevision(api.sources(ana))
  assert.deepEqual([result.status, result.saved.revision], ['saved', 12])
  // With nothing newer, the refusal is about the document itself.
  const current = server(v10)
  current.before.validate = () => { throw failure(400, 'Voltaje inválido') }
  await assert.rejects(saveRevision(current.sources(ana)), { status: 400, message: 'Voltaje inválido' })
  assert.deepEqual(current.calls, ['validate', 'latest'])
})

test('a combination the server refuses is not saved and explains why', async () => {
  const api = server(v10, leo)
  api.before.validate = () => { throw failure(400, 'Límite de conexiones excedido') }
  for (const act of [saveRevision, combineRevisions]) {
    const result = await act(api.sources(ana))
    assert.deepEqual([result.status, result.reason, result.message], ['conflict', 'rules', 'Límite de conexiones excedido'])
  }
  assert.equal(api.revision, 11)
})

test('a race is compared again from the original base', async () => {
  const api = server(v10, leo)
  let raced = 0
  // Someone else saves between the first comparison and the write.
  api.before.save = () => { if (++raced === 2) api.commit(yaml(node('mcu', 90), node('imu', 40))) }
  const result = await saveRevision(api.sources(ana))
  assert.deepEqual([result.saved.revision, result.remote.revision], [13, 12])
  assert.deepEqual(ids(api.revisions.get(13)), ['mcu:90', 'imu:40', 'sensor:0'])
})

test('a project that never stops changing ends without writing', async () => {
  const api = server(v10, leo)
  let x = 100
  api.before.save = () => { api.commit(yaml(node('mcu', x++), node('imu'))) }
  const result = await saveRevision(api.sources(ana))
  assert.deepEqual([result.status, result.reason], ['conflict', 'race'])
  assert.equal(api.calls.filter(name => name === 'save').length, mergeAttempts)
  assert.ok([...api.revisions.values()].every(text => !text.includes('sensor')))
})

test('withdrawn permission stops everything', async () => {
  const api = server(v10, leo)
  api.before.revision = () => { api.canEdit = false }
  await assert.rejects(saveRevision(api.sources(ana)), { status: 403 })
  await assert.rejects(combineRevisions(api.sources(ana)), { status: 403 })
  assert.equal(api.revision, 11)
})

test('leaving the project stops before any further request', async () => {
  for (const moment of ['validate', 'latest', 'revision']) {
    const api = server(v10, leo)
    api.before[moment] = () => { api.left = true }
    assert.equal(await saveRevision(api.sources(ana)), undefined, moment)
    assert.equal(api.calls.at(-1), moment); assert.equal(api.revision, 11)
  }
})

test('synchronization discards late validation results when the user leaves', async () => {
  for (const refused of [false, true]) {
    const api = server(v10, leo)
    api.before.validate = () => { api.left = true; if (refused) throw failure(400) }
    assert.equal(await combineRevisions(api.sources(ana)), undefined)
    assert.deepEqual(api.calls, ['latest', 'revision', 'validate'])
  }
})

test('an old draft uses its own base revision, and a missing one is not guessed', async () => {
  const api = server(v10, leo, yaml(node('mcu', 90), node('imu', 70)))
  const result = await combineRevisions(api.sources(ana, 10))
  assert.deepEqual(ids(result.yaml), ['mcu:90', 'imu:70', 'sensor:0'])
  assert.equal(api.revision, 12, 'synchronizing never writes')
  api.revisions.delete(10)
  for (const act of [saveRevision, combineRevisions]) assert.equal((await act(api.sources(ana, 10))).reason, 'base')
  api.revisions.set(10, 'nodes: [')
  assert.equal((await combineRevisions(api.sources(ana, 10))).reason, 'invalid')
})

test('a save whose answer was lost is recognized instead of repeated', async () => {
  const api = server(v10)
  await saveRevision(api.sources(ana))
  const result = await saveRevision(api.sources(ana))
  assert.deepEqual([result.status, result.remote.revision, api.revision], ['same', 11, 11])
})

test('replacing a revision never replaces a newer one', async () => {
  const api = server(v10, leo)
  api.commit(yaml(node('mcu', 1), node('imu')))
  const result = await saveRevision({ ...api.sources(ana, 11), combine: false })
  assert.deepEqual([result.reason, result.revision, api.revision], ['race', 12, 12])
})

test('other failures are reported as they are', async () => {
  for (const status of [undefined, 413, 500]) {
    const api = server(v10, leo)
    api.before.save = () => { throw failure(status, 'fallo') }
    await assert.rejects(saveRevision(api.sources(ana)), { message: 'fallo' })
    assert.equal(api.calls.includes('latest'), false)
  }
  const offline = server(v10)
  offline.before.validate = () => { throw failure(400, 'original') }
  offline.before.latest = () => { throw TypeError('Failed to fetch') }
  await assert.rejects(saveRevision(offline.sources(ana)), { message: 'original' })
})

test('messages exist in both languages and name what collided', async () => {
  assert.deepEqual(Object.keys(mergeLabels.es), Object.keys(mergeLabels.en))
  const field = { kind: 'field', path: ['nodes', 'x', 'position'], label: '$& IMU' }
  assert.equal(conflictText(field, 'es'), '$& IMU: valores distintos en posición')
  assert.equal(conflictText({ kind: 'delete', path: ['nodes', 'x'], label: 'IMU' }, 'en'), 'IMU: deleted in one version and changed in the other')
  assert.match(conflictText({ kind: 'delete', path: ['nodes', 'x', 'block', 'properties', 'constructor'], label: 'IMU' }, 'es'), /quitó constructor/)
  assert.match(conflictText({ kind: 'field', path: ['name'], label: '' }, 'es'), /^Proyecto: valores distintos en nombre$/)

  const props = { language: 'es', draft: null, revision: 10, busy: false,
    conflict: { revision: 11, optional: true, reason: 'conflicts', conflicts: Array.from({ length: 7 }, () => field) } }
  const shown = await render('DraftNotices.vue', props)
  assert.match(shown, /No se pudieron combinar los cambios/); assert.match(shown, /revisión 11/)
  assert.match(shown, /Y 2 más/); assert.match(shown, /Seguir editando/); assert.match(shown, /Descargar mi versión/)
  assert.match(shown, /<button class="primary"[^>]*>Resolver diferencias/)
  assert.doesNotMatch(await render('DraftNotices.vue', { ...props, conflict: { revision: 11, reason: 'base' } }), /Resolver diferencias/)
  const rules = await render('DraftNotices.vue', { ...props, language: 'en', conflict: { revision: 11, reason: 'rules', message: '<b>límite</b>' } })
  assert.match(rules, /breaks the project rules/); assert.match(rules, /&lt;b&gt;límite/)
})

// App.vue has no unit harness: these guard the order that protects local work.
test('the editor applies combinations only over the board that was compared', async () => {
  const app = await readFile(new URL('../src/App.vue', import.meta.url), 'utf8')
  const part = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)))
  const sync = part('async function combineRevision(', '// Shows a document that includes')
  assert.ok(sync.indexOf('graphSnapshot() !== yaml') < sync.indexOf('applyRevision('))
  assert.doesNotMatch(sync, /'PUT'|submitRevision|saveProject/, 'synchronizing never saves')
  const save = part('async function submitRevision(', 'async function applyYaml(')
  assert.match(save, /combine: replaced === undefined/)
  assert.equal(save.match(/'PUT'/g).length, 1)
  assert.match(part('function mergeSources(', 'function showConflict('), /permissions\?\.canEdit/)
})
