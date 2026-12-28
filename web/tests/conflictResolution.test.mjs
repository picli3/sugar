import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import YAML from 'yaml'
import { componentLoader } from '../test-support/components.mjs'

const { load, render } = await componentLoader({ after })
const { decide, finishResolution, prepareResolution, resolveDiagrams, resolvedState } = await load('conflictResolution.ts')
const { conflictNotes, conflictTitle, issueText, levelChecks, resolutionLabels, versionLines } = await load('resolutionText.ts')
const { mergeDiagrams } = await load('diagramMerge.ts')

const port = (id, extra = {}) => ({ id, label: id.toUpperCase(), protocol: 'GPIO', direction: 'bidirectional', ...extra })
const node = (id, ports = [port('a'), port('b')], extra = {}) => ({ id, position: { x: 0, y: 0 }, block: { name: id, function: 'Prueba', ports }, ...extra })
const wire = (id, source, target, extra = {}) => ({ id, source, sourcePort: 'a', target, targetPort: 'a', ...extra })
const doc = (nodes, edges = []) => ({ name: 'Proyecto', nodes, edges })
const edit = (base, change) => { const copy = structuredClone(base); change(copy); return copy }
const ids = list => list.map(item => item.id)
const find = (list, id) => list.find(item => item.id === id)

// Decides every difference with `pick` until nothing new appears.
function settle(base, local, remote, pick) {
  const before = structuredClone([base, local, remote])
  let decisions = {}, resolved = resolveDiagrams(base, local, remote)
  for (let step = 0; resolved.pending && step < 20; step++) {
    const item = resolved.items.find(item => !item.choice)
    decisions = { ...decisions, [item.key]: typeof pick === 'string' ? pick : pick(item) }
    resolved = resolveDiagrams(base, local, remote, decisions)
  }
  assert.deepEqual([base, local, remote], before, 'the inputs are not modified')
  assert.equal(resolved.pending, 0)
  for (const list of [resolved.document.nodes, resolved.document.edges]) assert.equal(new Set(ids(list)).size, list.length, 'nothing is duplicated')
  return resolved
}

const level = (doc, volts) => edit(doc, d => { for (const n of d.nodes.slice(0, 2)) n.block.ports[0].logicVoltage = volts })
const gpio = level(doc([node('mcu'), node('imu'), node('adc')], [wire('w1', 'mcu', 'imu')]), 1.8)

test('a GPIO at 1.8 V changed to 3.3 V and 5 V shows the three values and checks the chosen one', () => {
  const local = edit(level(gpio, 3.3), d => { d.nodes[2].position.x = 50 }), remote = edit(level(gpio, 5), d => { d.nodes[2].block.name = 'ADC' })
  const open = resolveDiagrams(gpio, local, remote), docs = { base: gpio, local, remote }
  assert.equal(open.pending, 2); assert.equal(open.ready, false)
  assert.deepEqual(['base', 'local', 'remote'].map(version => versionLines(open.items[0], version, docs, 'es')), [['1.8 V'], ['3.3 V'], ['5 V']])
  assert.equal(conflictTitle(open.items[0], 'es'), 'mcu · A: nivel lógico')
  assert.deepEqual(open.items[0].target, { node: 'mcu', port: 'a' })
  assert.deepEqual(open.automatic.map(c => [c.side, c.path.join('/')]), [['local', 'nodes/adc/position'], ['remote', 'nodes/adc/block/name']])
  for (const [side, volts] of [['local', 3.3], ['remote', 5]]) {
    const result = settle(gpio, local, remote, side)
    assert.equal(result.ready, true)
    assert.deepEqual(result.document.nodes.slice(0, 2).map(n => n.block.ports[0].logicVoltage), [volts, volts])
    assert.deepEqual([result.document.nodes[2].position.x, result.document.nodes[2].block.name], [50, 'ADC'], 'combined changes stay')
    assert.match(levelChecks(result.items, result, 'es').get(result.items[0].key)[0], new RegExp(`^✓ .*${volts} V → .*${volts} V$`))
  }
  const mixed = settle(gpio, local, remote, item => item.path[1] === 'mcu' ? 'local' : 'remote')
  assert.equal(mixed.ready, false, 'each end with a different level is not a valid result')
  assert.deepEqual(mixed.issues.map(i => [i.kind, i.path.join('/'), i.status]), [['electrical', 'edges/w1', 'mismatch']])
  assert.match(issueText(mixed.issues[0], 'en'), /^mcu → imu: Level mismatch/)
})

test('decisions can be changed and undone before confirming', () => {
  const local = level(gpio, 3.3), remote = level(gpio, 5), { items: [item] } = resolveDiagrams(gpio, local, remote)
  let resolution = { base: gpio, local, remote, decisions: {} }
  resolution = decide(resolution, item.key, 'local'); assert.equal(resolvedState(resolution).pending, 1)
  resolution = decide(resolution, item.key, 'remote'); assert.equal(resolvedState(resolution).items[0].choice, 'remote')
  resolution = decide(resolution, item.key); assert.equal(resolvedState(resolution).pending, 2)
  assert.deepEqual(resolution.decisions, {})
})

test('without decisions the result is the same as the automatic combination', () => {
  const local = edit(gpio, d => { d.nodes[0].block.name = 'A'; d.edges.push(wire('w2', 'mcu', 'adc')) }), remote = edit(gpio, d => { d.nodes[0].block.name = 'B' })
  const merged = mergeDiagrams(gpio, local, remote), resolved = resolveDiagrams(gpio, local, remote)
  assert.deepEqual(resolved.document, merged.document)
  assert.deepEqual(resolved.items.map(i => [i.kind, i.path, i.label]), merged.conflicts.map(i => [i.kind, i.path, i.label]))
})

test('deleting against editing keeps the block with its connections or removes both', () => {
  const removed = edit(gpio, d => { d.nodes = d.nodes.filter(n => n.id !== 'imu'); d.edges = []; d.nodes[1].position.x = 8 })
  const changed = edit(gpio, d => { d.nodes[1].block.model = 'M2' })
  for (const [local, remote, deleting] of [[removed, changed, 'local'], [changed, removed, 'remote']]) {
    const keeping = deleting === 'local' ? 'remote' : 'local'
    const [item] = resolveDiagrams(gpio, local, remote).items
    assert.deepEqual([item.kind, item.affected], ['delete', ['mcu → imu']])
    assert.equal(!!item.target, deleting === 'remote', 'a block deleted here can’t be shown on the board')
    assert.deepEqual(versionLines(item, deleting, { base: gpio, local, remote }, 'es'), ['Borrado'])
    assert.deepEqual(versionLines(item, keeping, { base: gpio, local, remote }, 'es'), ['modelo: M2'])
    assert.match(conflictNotes(item, 'es').join(' '), /Si se borra.*mcu → imu/)
    const gone = settle(gpio, local, remote, deleting), kept = settle(gpio, local, remote, keeping)
    assert.deepEqual([ids(gone.document.nodes), ids(gone.document.edges), gone.ready], [['mcu', 'adc'], [], true])
    assert.deepEqual([ids(kept.document.nodes), ids(kept.document.edges), kept.ready], [['mcu', 'imu', 'adc'], ['w1'], true])
    assert.equal(find(kept.document.nodes, 'imu').block.model, 'M2')
    for (const result of [gone, kept]) assert.equal(find(result.document.nodes, 'adc').position.x, 8)
  }
})

test('deleting a block that the other version connected takes that connection with it', () => {
  const local = edit(gpio, d => { d.nodes.pop() }), remote = edit(gpio, d => { d.edges.push(wire('w2', 'mcu', 'adc')); d.nodes[0].position.y = 4 })
  const gone = settle(gpio, local, remote, 'local'), kept = settle(gpio, local, remote, 'remote')
  assert.deepEqual([gone.items[0].kind, ids(gone.document.edges), gone.ready], ['reference', ['w1'], true])
  assert.equal(gone.document.nodes[0].position.y, 4)
  assert.ok(!gone.automatic.some(c => c.path[1] === 'w2'), 'a connection that was not kept is not announced as combined')
  assert.deepEqual([ids(kept.document.nodes), ids(kept.document.edges)], [['mcu', 'imu', 'adc'], ['w1', 'w2']])
})

test('a deleted port gives way to the wiring and references of whoever deleted it', () => {
  const psu = doc([node('psu', [port('vin', { protocol: 'POWER', direction: 'in' }), port('vout', { protocol: 'POWER', direction: 'out', voltage: 5 })])])
  const local = edit(psu, d => { d.nodes[0].block.ports.shift() })
  const remote = edit(psu, d => { const out = d.nodes[0].block.ports[1]; delete out.voltage; out.voltageFrom = 'vin'; out.label = 'SALIDA' })
  const gone = settle(psu, local, remote, 'local'), kept = settle(psu, local, remote, 'remote')
  const [out] = gone.document.nodes[0].block.ports
  assert.deepEqual([out.id, out.voltage, 'voltageFrom' in out, out.label, gone.ready], ['vout', 5, false, 'SALIDA', true])
  assert.deepEqual(kept.document.nodes[0].block.ports.map(p => [p.id, p.voltageFrom]), [['vin', undefined], ['vout', 'vin']])
})

test('contradictory decisions are explained and never leave a broken reference to save', () => {
  const local = edit(gpio, d => { d.nodes = d.nodes.filter(n => n.id !== 'imu'); d.edges = [] })
  const remote = edit(gpio, d => { d.edges[0].route = { x: 5, y: 5 } })
  const result = settle(gpio, local, remote, item => item.path[0] === 'edges' ? 'remote' : 'local')
  assert.equal(result.ready, false)
  assert.deepEqual(result.issues.map(i => [i.kind, i.path]), [['reference', ['edges', 'w1']]])
  assert.match(issueText(result.issues[0], 'es'), /necesita imu/)
  assert.equal(settle(gpio, local, remote, 'local').ready, true); assert.equal(settle(gpio, local, remote, 'remote').ready, true)
})

test('a port changed on one side and connected on the other is one decision', () => {
  const local = edit(gpio, d => { d.edges.push(wire('w2', 'mcu', 'adc')); d.nodes[2].position.x = 3 })
  const remote = edit(gpio, d => { d.nodes[2].block.ports[0].protocol = 'ANALOG'; d.nodes[2].block.ports[0].label = 'AIN' })
  const [item] = resolveDiagrams(gpio, local, remote).items
  assert.deepEqual([item.kind, item.status, item.group], ['port', 'protocol', 'connection'])
  assert.match(versionLines(item, 'remote', { base: gpio, local, remote }, 'es').join('\n'), /Sin conexión[^]*ANALOG/)
  const mine = settle(gpio, local, remote, 'local'), theirs = settle(gpio, local, remote, 'remote')
  assert.deepEqual([ids(mine.document.edges), mine.document.nodes[2].block.ports[0].protocol, mine.ready], [['w1', 'w2'], 'GPIO', true])
  assert.deepEqual([ids(theirs.document.edges), theirs.document.nodes[2].block.ports[0].protocol, theirs.ready], [['w1'], 'ANALOG', true])
  for (const { document } of [mine, theirs]) assert.deepEqual([document.nodes[2].position.x, document.nodes[2].block.ports[0].label], [3, 'AIN'])
})

test('two connections over the limit of one port leave the chosen one', () => {
  const start = edit(gpio, d => { d.edges = []; d.nodes[0].block.ports[0].maxConnections = 1 })
  const local = edit(start, d => { d.edges.push(wire('mine', 'mcu', 'imu')) }), remote = edit(start, d => { d.edges.push(wire('theirs', 'mcu', 'adc')) })
  for (const [side, id] of [['local', 'mine'], ['remote', 'theirs']]) {
    const result = settle(start, local, remote, side)
    assert.deepEqual([result.items[0].status, ids(result.document.edges), result.ready], ['limit', [id], true])
  }
})

test('a supply and a connection that only fail together are decided with their voltages', () => {
  const power = (id, direction, extra) => port(id, { protocol: 'POWER', direction, ...extra })
  const start = doc([node('psu', [power('a', 'out', { voltage: 5 })]), node('load', [power('a', 'in', { voltageRange: { min: 4, max: 6 } })])])
  const local = edit(start, d => { d.edges.push(wire('rail', 'psu', 'load')) })
  const remote = edit(start, d => { d.nodes[0].block.ports[0].voltage = 12; d.nodes[0].block.name = 'Fuente' })
  const [item] = resolveDiagrams(start, local, remote).items, docs = { base: start, local, remote }
  assert.deepEqual([item.kind, item.status], ['electrical', 'range'])
  assert.match(versionLines(item, 'local', docs, 'es').join('\n'), /5 V[^]*admite 4–6 V/); assert.match(versionLines(item, 'remote', docs, 'es').join('\n'), /12 V/)
  const mine = settle(start, local, remote, 'local'), theirs = settle(start, local, remote, 'remote')
  assert.deepEqual([ids(mine.document.edges), mine.document.nodes[0].block.ports[0].voltage, mine.ready], [['rail'], 5, true])
  assert.deepEqual([ids(theirs.document.edges), theirs.document.nodes[0].block.ports[0].voltage, theirs.ready], [[], 12, true])
  for (const { document } of [mine, theirs]) assert.equal(document.nodes[0].block.name, 'Fuente')
})

test('several kinds of conflicts are resolved together, with both orders and both additions', () => {
  const local = edit(gpio, d => { d.name = 'Mío'; d.nodes.reverse(); d.nodes.push(node('new', [port('a')])); d.nodes.push(node('mine')) })
  const remote = edit(gpio, d => { d.name = 'Suyo'; d.nodes = [d.nodes[1], d.nodes[0], d.nodes[2], node('new', [port('z')]), node('theirs')] })
  const open = resolveDiagrams(gpio, local, remote)
  assert.deepEqual(open.items.map(i => i.kind).sort(), ['add', 'field', 'order'])
  assert.deepEqual([...new Set(open.items.map(i => i.group))].sort(), ['block', 'project'])
  const mine = settle(gpio, local, remote, 'local').document, theirs = settle(gpio, local, remote, 'remote').document
  assert.deepEqual([mine.name, find(mine.nodes, 'new').block.ports[0].id, ids(mine.nodes).slice(0, 3)], ['Mío', 'a', ['adc', 'imu', 'mcu']])
  assert.deepEqual([theirs.name, find(theirs.nodes, 'new').block.ports[0].id, ids(theirs.nodes).slice(0, 3)], ['Suyo', 'z', ['imu', 'mcu', 'adc']])
  for (const { nodes } of [mine, theirs]) assert.ok(find(nodes, 'mine') && find(nodes, 'theirs'))
})

const failure = (status, message = 'HTTP ' + status) => Object.assign(Error(message), { status })
// The real contract: exact revisions, permission on every request, validation and 409.
function server(...history) {
  const state = { revisions: new Map(history.map((item, index) => [10 + index, YAML.stringify(item)])), calls: [], before: {}, canEdit: true, left: false }
  state.revision = 9 + history.length
  state.commit = text => { state.revisions.set(++state.revision, typeof text === 'string' ? text : YAML.stringify(text)); return { revision: state.revision } }
  const step = async (name, action) => { state.calls.push(name); await state.before[name]?.(); if (!state.canEdit) throw failure(403); return action() }
  state.sources = local => ({
    yaml: YAML.stringify(local), baseRevision: 10, active: () => !state.left,
    latest: () => step('latest', () => ({ revision: state.revision, yaml: state.revisions.get(state.revision) })),
    revision: wanted => step('revision', () => { if (!state.revisions.has(wanted)) throw failure(404); return state.revisions.get(wanted) }),
    validate: () => step('validate', () => ({ ok: true })), author: async () => 'Leo',
  })
  state.save = (text, expected) => step('save', () => { if (expected !== state.revision) throw failure(409); return state.commit(text) })
  state.current = () => YAML.parse(state.revisions.get(state.revision))
  return state
}
const all = (resolution, side) => {
  for (let state = resolvedState(resolution); state.pending; state = resolvedState(resolution)) resolution = decide(resolution, state.items.find(i => !i.choice).key, side)
  return resolution
}

test('confirming writes exactly one revision, and nothing is written before', async () => {
  const api = server(gpio, level(gpio, 5)), sources = api.sources(level(gpio, 3.3))
  const { resolution } = await prepareResolution(sources)
  assert.equal(resolution.author, 'Leo')
  assert.equal((await finishResolution(sources, resolution, api.save)).status, 'pending')
  const decided = all(resolution, 'local')
  assert.equal((await finishResolution(sources, decided)).status, 'valid', 'the result can be reviewed without saving')
  assert.deepEqual([api.revision, api.calls.includes('save')], [11, false])
  const result = await finishResolution(sources, decided, api.save)
  assert.deepEqual([result.status, result.saved.revision, api.revision], ['saved', 12, 12])
  assert.equal(api.current().nodes[0].block.ports[0].logicVoltage, 3.3)
})

test('another revision needs a new confirmation and keeps only the decisions that still apply', async () => {
  const both = (doc, name, volts) => edit(level(doc, volts), d => { d.name = name })
  const api = server(gpio, both(gpio, 'Suyo', 5)), sources = api.sources(both(gpio, 'Mío', 3.3))
  const decided = all((await prepareResolution(sources)).resolution, 'local')
  api.before.save = () => { api.before.save = undefined; api.commit(both(gpio, 'Suyo', 2.5)) }
  const moved = await finishResolution(sources, decided, api.save)
  assert.equal(moved.status, 'moved'); assert.equal(api.revision, 12, 'the decision taken for v11 does not replace v12')
  assert.deepEqual([moved.next.kept, moved.next.dropped, moved.next.resolution.server.revision], [1, 2, 12])
  const { items } = resolvedState(moved.next.resolution)
  assert.deepEqual(items.filter(i => i.choice).map(i => i.path), [['name']])
  const result = await finishResolution(sources, all(moved.next.resolution, 'remote'), api.save)
  assert.deepEqual([result.saved.revision, api.current().name, api.current().nodes[0].block.ports[0].logicVoltage], [13, 'Mío', 2.5])
})

test('deleting a block is asked again when someone connects something else to it', async () => {
  const wired = edit(gpio, d => { d.edges.push(wire('w2', 'mcu', 'adc')) })
  const api = server(gpio, wired), sources = api.sources(edit(gpio, d => { d.nodes.pop() }))
  const decided = all((await prepareResolution(sources)).resolution, 'local')
  api.commit(edit(wired, d => { d.edges.push(wire('w3', 'imu', 'adc', { sourcePort: 'b', targetPort: 'b' })) }))
  const next = await prepareResolution(sources, decided)
  assert.deepEqual([next.kept, next.dropped, resolvedState(next.resolution).pending], [0, 1, 1])
})

test('reopening after more editing keeps the decisions about what did not change', async () => {
  const api = server(gpio, level(gpio, 5)), local = level(gpio, 3.3)
  const decided = all((await prepareResolution(api.sources(local))).resolution, 'local')
  const next = await prepareResolution(api.sources(edit(local, d => { d.nodes[2].position.x = 77 })), decided)
  assert.deepEqual([next.kept, next.dropped], [2, 0])
  assert.equal(resolvedState(next.resolution).document.nodes[2].position.x, 77)
})

test('refusals, lost permission and network failures keep the decisions and write nothing', async () => {
  const api = server(gpio, level(gpio, 5)), sources = api.sources(level(gpio, 3.3))
  const decided = all((await prepareResolution(sources)).resolution, 'local'), copy = structuredClone(decided)
  api.before.validate = () => { throw failure(400, 'Límite') }
  assert.deepEqual(await finishResolution(sources, decided, api.save), { status: 'refused', message: 'Límite' })
  api.before.validate = undefined
  api.before.save = () => { throw TypeError('Failed to fetch') }
  await assert.rejects(finishResolution(sources, decided, api.save), /Failed to fetch/)
  api.before.save = () => { api.canEdit = false }
  await assert.rejects(finishResolution(sources, decided, api.save), { status: 403 })
  assert.equal(api.revision, 11); assert.deepEqual(decided, copy)
  api.canEdit = true
  api.before.save = undefined; api.before.validate = () => { api.left = true }
  assert.equal(await finishResolution(sources, decided, api.save), undefined)
  assert.equal(api.revision, 11)
})

test('a save whose answer was lost is not repeated', async () => {
  const api = server(gpio, level(gpio, 5)), sources = api.sources(level(gpio, 3.3))
  const decided = all((await prepareResolution(sources)).resolution, 'local')
  const lost = async (text, expected) => { await api.save(text, expected); throw TypeError('Failed to fetch') }
  await assert.rejects(finishResolution(sources, decided, lost), /Failed to fetch/)
  const moved = await finishResolution(sources, decided, api.save)
  assert.equal(moved.status, 'moved')
  assert.equal((await finishResolution(sources, moved.next.resolution, api.save)).status, 'same')
  assert.equal(api.revision, 12)
})

test('a missing base or an unreadable document is reported instead of guessed', async () => {
  const api = server(gpio, level(gpio, 5))
  assert.equal((await prepareResolution({ ...api.sources(gpio), yaml: 'nodes: [' })).reason, 'invalid')
  api.revisions.delete(10)
  assert.equal((await prepareResolution(api.sources(gpio))).reason, 'base')
  const unnamed = server(gpio, level(gpio, 5))
  const { resolution } = await prepareResolution({ ...unnamed.sources(gpio), author: async () => { throw failure(500) } })
  assert.equal(resolution.author, null)
})

test('the view names versions, authors and choices in both languages without relying on color', async () => {
  assert.deepEqual(Object.keys(resolutionLabels.es), Object.keys(resolutionLabels.en))
  const api = server(gpio, level(gpio, 5)), { resolution } = await prepareResolution(api.sources(level(gpio, 3.3)))
  const props = { language: 'es', open: true, resolution, busy: false, me: 'Ana' }
  const shown = await render('ConflictResolver.vue', props)
  assert.match(shown, /<dialog[^>]*aria-labelledby="resolver-title"/)
  assert.match(shown, /Quedan 2 por decidir/); assert.match(shown, /v11 · guardada por Leo/); assert.match(shown, /Ana · sin guardar/)
  for (const text of ['1.8 V', '3.3 V', '5 V', 'Conservar el mío', 'Usar el del servidor', 'Descargar mi YAML', 'Volver a editar']) assert.ok(shown.includes(text), text)
  assert.equal(shown.match(/type="radio"/g).length, 4)
  assert.match(shown, /<button[^>]*class="primary"[^>]*disabled/, 'pending differences can’t be saved')
  const decided = await render('ConflictResolver.vue', { ...props, language: 'en', resolution: { ...all(resolution, 'local'), author: 'leo@example.invalid' }, me: 'ana@example.invalid', refused: '<b>limit</b>' })
  assert.match(decided, /✓ Keep mine/); assert.match(decided, /Every difference is decided/); assert.match(decided, /&lt;b&gt;limit/)
  assert.doesNotMatch(decided, /example\.invalid/); assert.doesNotMatch(decided, /<button[^>]*class="primary"[^>]*disabled/)
})

// App.vue has no unit harness: these guard the order that protects local work.
test('the editor applies a resolution only over the board that was compared', async () => {
  const app = await readFile(new URL('../src/App.vue', import.meta.url), 'utf8')
  const part = (from, to) => app.slice(app.indexOf(from), app.indexOf(to, app.indexOf(from)))
  const confirm = part('async function confirmResolution(', '// Without access, a board')
  assert.ok(confirm.indexOf('graphSnapshot() !== current.yaml') < confirm.indexOf('finishResolution<'))
  assert.equal(confirm.match(/'PUT'/g).length, 1)
  assert.doesNotMatch(confirm, /discardDraft|removeDraft/)
  assert.doesNotMatch(part('async function openResolution(', 'async function resolveConflict('), /'PUT'|applyRevision|discardDraft/, 'opening changes nothing')
  assert.match(part('async function combineRevision(', '// Shows a document that includes'), /resolveConflict\(\)/)
  assert.match(part('async function submitRevision(', 'async function applyYaml('), /resolveConflict\(\)/)
})

test('accepting the server version or reviewing a draft must not dismiss a newer conflict', async () => {
  for (const side of ['local', 'remote']) {
    const api = server(gpio, level(gpio, 5)), sources = api.sources(level(gpio, 3.3))
    const decided = all((await prepareResolution(sources)).resolution, side)
    api.commit(level(gpio, 2.5))
    const moved = await finishResolution(sources, decided, side === 'local' ? undefined : api.save)
    assert.equal(moved.status, 'moved')
    assert.equal(moved.next.kept, 0)
    assert.equal(moved.next.resolution.server.revision, 12)
    assert.ok(resolvedState(moved.next.resolution).pending)
    assert.equal(api.calls.includes('save'), false)
  }
})
