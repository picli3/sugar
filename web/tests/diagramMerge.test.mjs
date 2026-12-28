import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import YAML from 'yaml'
import { componentLoader } from '../test-support/components.mjs'

const { load } = await componentLoader({ after })
const { mergeDiagrams, readDiagram, sameContent } = await load('diagramMerge.ts')

const port = (id, extra = {}) => ({ id, label: id.toUpperCase(), protocol: 'SPI', direction: 'bidirectional', ...extra })
const node = (id, extra = {}, ports = [port('a'), port('b')]) => ({ id, position: { x: 0, y: 0 }, block: { name: id, function: 'Prueba', ports }, ...extra })
const text = (id, annotation = {}, extra = {}) => ({ id, position: { x: 0, y: 0 }, block: { name: 'Texto', function: 'annotation', ports: [] },
  annotation: { kind: 'text', width: 240, height: 88, text: 'Nota', fontSize: 22, fontWeight: 500, align: 'left', italic: false, color: '', ...annotation }, ...extra })
const wire = (id, source, target, extra = {}) => ({ id, source, sourcePort: 'a', target, targetPort: 'a', ...extra })
const doc = (nodes, edges = [], extra = {}) => ({ name: 'Proyecto', nodes, edges, ...extra })
// Applies an edit to a copy, as each person does from the same base.
const edit = (base, change) => { const copy = structuredClone(base); return change(copy) || copy }
const byId = (list, id) => list.find(item => item.id === id)

// Every merge is checked from both sides: same document when clean, mirrored conflicts otherwise.
function merge(base, local, remote) {
  const before = structuredClone([base, local, remote])
  const result = mergeDiagrams(base, local, remote), mirror = mergeDiagrams(base, remote, local)
  assert.deepEqual([base, local, remote], before, 'the inputs are not modified')
  assert.deepEqual(mergeDiagrams(base, local, remote), result, 'the result is deterministic')
  const flip = ({ local, remote, ...rest }) => ({ ...rest, ...(remote === undefined ? {} : { local: remote }), ...(local === undefined ? {} : { remote: local }) })
  if (result.conflicts.length) {
    const sorted = list => list.map(item => JSON.stringify([item.kind, item.path, item.fields, item.base, item.local, item.remote])).sort()
    assert.deepEqual(sorted(mirror.conflicts.map(flip)), sorted(result.conflicts))
  } else assert.equal(YAML.stringify(mirror.document), YAML.stringify(result.document))
  return result
}
function clean(base, local, remote) {
  const { document, conflicts } = merge(base, local, remote)
  assert.deepEqual(conflicts, [])
  return document
}
const kinds = result => result.conflicts.map(({ kind, path }) => [kind, path.join('/')])

const base = doc([node('mcu'), node('imu'), node('adc')], [wire('w1', 'mcu', 'imu')])

test('equal or one-sided changes keep the only value', () => {
  const moved = edit(base, d => { d.nodes[0].position = { x: 50, y: 60 } })
  assert.deepEqual(clean(base, base, base), base)
  assert.deepEqual(clean(base, moved, base), moved)
  assert.deepEqual(clean(base, moved, moved), moved)
})

test('a new sensor and a moved block are both kept', () => {
  const ana = edit(base, d => { d.nodes.push(node('sensor')) })
  const leo = edit(base, d => { d.nodes[1].position = { x: 300, y: 40 } })
  const result = clean(base, ana, leo)
  assert.deepEqual(result.nodes.map(n => n.id), ['mcu', 'imu', 'adc', 'sensor'])
  assert.deepEqual(result.nodes[1].position, { x: 300, y: 40 })
})

test('independent properties of one block are combined, including ports and nested properties', () => {
  const start = edit(base, d => { d.nodes[0].block.properties = { notes: 'x', limits: { hot: 80, cold: -20 } } })
  const ana = edit(start, d => { d.nodes[0].position.x = 9; d.nodes[0].block.ports[0].logicVoltage = 3.3; d.nodes[0].block.properties.limits.hot = 85; d.nodes[0].block.image = '/api/images/1/content' })
  const leo = edit(start, d => { d.nodes[0].block.ports[1].logicVoltage = 1.8; d.nodes[0].block.name = 'MCU'; d.nodes[0].block.properties.limits.cold = -40; d.nodes[0].custom = { by: 'Leo' } })
  const { position, custom, block } = clean(start, ana, leo).nodes[0]
  assert.deepEqual([position.x, custom, block.name, block.image], [9, { by: 'Leo' }, 'MCU', '/api/images/1/content'])
  assert.deepEqual(block.ports.map(p => p.logicVoltage), [3.3, 1.8])
  assert.deepEqual(block.properties.limits, { hot: 85, cold: -40 })
})

test('absence, deletion and null are different', () => {
  const start = edit(base, d => { d.nodes[0].block.model = 'M1' })
  const removed = edit(start, d => { delete d.nodes[0].block.model })
  const nulled = edit(start, d => { d.nodes[0].block.model = null })
  assert.equal('model' in clean(start, removed, start).nodes[0].block, false)
  assert.equal(clean(start, nulled, start).nodes[0].block.model, null)
  const [conflict] = merge(start, removed, nulled).conflicts
  assert.deepEqual([conflict.kind, 'local' in conflict, conflict.remote, conflict.base], ['delete', false, null, 'M1'])
})

test('divergent values are conflicts and coordinates are never mixed', () => {
  const ana = edit(base, d => { d.nodes[0].position = { x: 10, y: 0 }; d.nodes[0].block.name = 'A' })
  const leo = edit(base, d => { d.nodes[0].position = { x: 0, y: 10 }; d.nodes[0].block.name = 'B' })
  const result = merge(base, ana, leo)
  assert.deepEqual(kinds(result).sort(), [['field', 'nodes/mcu/block/name'], ['field', 'nodes/mcu/position']])
  assert.deepEqual(result.document.nodes[0].position, { x: 0, y: 10 }, 'the proposal keeps the server value')
})

test('a fixed voltage and an inherited one exclude each other', () => {
  const start = doc([node('psu', {}, [port('vin', { protocol: 'POWER', direction: 'in' }), port('vout', { protocol: 'POWER', direction: 'out', voltage: 5 })])])
  const ana = edit(start, d => { d.nodes[0].block.ports[1].voltage = 3.3 })
  const leo = edit(start, d => { const p = d.nodes[0].block.ports[1]; delete p.voltage; p.voltageFrom = 'vin' })
  const [conflict] = merge(start, ana, leo).conflicts
  assert.deepEqual([conflict.kind, conflict.fields, conflict.local, conflict.remote, conflict.label],
    ['field', ['voltage', 'voltageFrom'], { voltage: 3.3 }, { voltageFrom: 'vin' }, 'psu · VOUT'])
})

test('deleting an untouched block applies, and deleting an edited one is a conflict that keeps it', () => {
  const removed = edit(base, d => { d.nodes = d.nodes.filter(n => n.id !== 'adc') })
  assert.deepEqual(clean(base, removed, base).nodes.map(n => n.id), ['mcu', 'imu'])
  const result = merge(base, removed, edit(base, d => { d.nodes[2].position.x = 5 }))
  assert.deepEqual(kinds(result), [['delete', 'nodes/adc']])
  assert.equal(byId(result.document.nodes, 'adc').position.x, 5)
})

test('a new connection to a deleted block or port is a conflict and nothing is dropped', () => {
  const wired = edit(base, d => { d.edges.push(wire('w2', 'mcu', 'adc')) })
  const noBlock = edit(base, d => { d.nodes = d.nodes.filter(n => n.id !== 'adc') })
  const block = merge(base, noBlock, wired)
  assert.deepEqual(kinds(block), [['reference', 'nodes/adc']])
  assert.deepEqual(block.conflicts[0].usedBy, [['edges', 'w2']])
  assert.ok(byId(block.document.nodes, 'adc') && byId(block.document.edges, 'w2'))
  const noPort = edit(base, d => { d.nodes[2].block.ports.shift() })
  const missing = merge(base, noPort, wired)
  assert.deepEqual(kinds(missing), [['reference', 'nodes/adc/block/ports/a']])
  assert.deepEqual(missing.document.nodes[2].block.ports.map(p => p.id), ['a', 'b'])
})

test('a port that another port now follows can’t disappear', () => {
  const start = doc([node('psu', {}, [port('vin', { protocol: 'POWER', direction: 'in' }), port('vout', { protocol: 'POWER', direction: 'out' })])])
  const ana = edit(start, d => { d.nodes[0].block.ports.shift() })
  const leo = edit(start, d => { d.nodes[0].block.ports[1].voltageFrom = 'vin' })
  assert.deepEqual(kinds(merge(start, ana, leo)), [['reference', 'nodes/psu/block/ports/vin']])
})

test('simultaneous additions combine, and the same ID needs the same content', () => {
  const ana = edit(base, d => { d.nodes.push(node('x'), node('y')); d.edges.push(wire('wx', 'mcu', 'x')) })
  const leo = edit(base, d => { d.nodes.push(node('k')); d.edges.push(wire('wk', 'imu', 'k')) })
  const result = clean(base, ana, leo)
  assert.deepEqual(result.nodes.map(n => n.id), ['mcu', 'imu', 'adc', 'k', 'x', 'y'])
  assert.deepEqual(result.edges.map(e => e.id), ['w1', 'wk', 'wx'])
  assert.equal(clean(base, ana, edit(ana, d => { d.nodes.push(node('z')) })).nodes.length, 6, 'a save whose answer was lost')
  const other = edit(base, d => { d.nodes.push(node('x', {}, [port('other')])) })
  assert.deepEqual(kinds(merge(base, edit(base, d => { d.nodes.push(node('x')) }), other)), [['add', 'nodes/x']])
})

test('the same connection drawn twice becomes one', () => {
  const ana = edit(base, d => { d.edges.push(wire('w-ana', 'mcu', 'adc')) })
  const leo = edit(base, d => { d.edges.push(wire('w-leo', 'mcu', 'adc')) })
  assert.deepEqual(clean(base, ana, leo).edges.map(e => e.id), ['w1', 'w-ana'])
  leo.edges[1].route = { x: 5, y: 6 }
  assert.deepEqual(clean(base, ana, leo).edges[1].route, { x: 5, y: 6 })
  ana.edges[1].route = { x: 1, y: 1 }
  assert.deepEqual(kinds(merge(base, ana, leo)), [['add', 'edges/w-ana']])
})

test('groups created at the same time combine, and overlapping groups conflict', () => {
  const group = (ids, name) => edit(base, d => { for (const n of d.nodes) if (ids.includes(n.id)) n.groupId = name })
  assert.deepEqual(clean(base, group(['mcu', 'imu'], 'g2'), group(['mcu', 'imu'], 'g1')).nodes.map(n => n.groupId), ['g1', 'g1', undefined])
  assert.deepEqual(kinds(merge(base, group(['mcu', 'imu'], 'g1'), group(['imu', 'adc'], 'g2'))), [['field', 'nodes/imu/groupId']])
})

test('the order of blocks and properties is respected', () => {
  const reversed = edit(base, d => { d.nodes.reverse() })
  const added = edit(base, d => { d.nodes.splice(1, 0, node('new')) })
  assert.deepEqual(clean(base, reversed, added).nodes.map(n => n.id), ['adc', 'imu', 'mcu', 'new'])
  const other = edit(base, d => { d.nodes = [d.nodes[1], d.nodes[0], d.nodes[2]] })
  assert.deepEqual(kinds(merge(base, reversed, other)), [['order', 'nodes']])
  const start = edit(base, d => { d.nodes[0].block.properties = { b: 1, a: 2 } })
  const more = clean(start, edit(start, d => { d.nodes[0].block.properties.c = 3 }), edit(start, d => { d.nodes[0].block.properties.a = 5 }))
  assert.deepEqual(Object.entries(more.nodes[0].block.properties), [['b', 1], ['a', 5], ['c', 3]])
})

test('lists of names combine by name', () => {
  const start = edit(base, d => { d.nodes[0].visibleProperties = ['p', 'q'] })
  const ana = edit(start, d => { d.nodes[0].visibleProperties = ['p', 'q', 'r'] })
  const leo = edit(start, d => { d.nodes[0].visibleProperties = ['q'] })
  assert.deepEqual(clean(start, ana, leo).nodes[0].visibleProperties, ['q', 'r'])
  const hidden = edit(start, d => { delete d.nodes[0].visibleProperties })
  assert.equal('visibleProperties' in clean(start, hidden, leo).nodes[0], false)
})

test('image and text are independent, and the author always comes from the server', () => {
  const start = doc([text('note'), node('mcu')])
  const local = edit(start, d => { d.nodes[0].annotation.text = 'Editado'; d.nodes.push(text('mine', { author: 'ana' })) })
  const remote = edit(start, d => { d.nodes[0].annotation.author = 'leo'; d.nodes[0].annotation.fontSize = 30; d.nodes[1].block.image = '/api/images/2/content' })
  const { document, conflicts } = mergeDiagrams(start, local, remote)
  assert.deepEqual(conflicts, [])
  const note = byId(document.nodes, 'note').annotation
  assert.deepEqual([note.text, note.fontSize, note.author, byId(document.nodes, 'mine').annotation.author], ['Editado', 30, 'leo', 'ana'])
  // A signature added by the server is not an edit that protects a text from being deleted.
  const signed = edit(start, d => { d.nodes[0].annotation.author = 'leo' })
  assert.deepEqual(mergeDiagrams(start, doc([node('mcu')]), signed).document.nodes.map(n => n.id), ['mcu'])
})

const power = (volts, extra = {}) => node('psu', {}, [port('out', { protocol: 'POWER', direction: 'out', voltage: volts, ...extra })])
const load5 = node('load', {}, [port('in', { protocol: 'POWER', direction: 'in', voltageRange: { min: 4, max: 6 } })])
const rail = { id: 'rail', source: 'psu', sourcePort: 'out', target: 'load', targetPort: 'in' }

test('changes that are valid apart but break a wire together are an electrical conflict', () => {
  const start = doc([power(5), load5])
  const result = merge(start, edit(start, d => { d.edges.push(rail) }), edit(start, d => { d.nodes[0].block.ports[0].voltage = 12 }))
  assert.deepEqual(kinds(result), [['electrical', 'edges/rail']])
  assert.deepEqual([result.conflicts[0].status, result.conflicts[0].label], ['range', 'psu → load'])
})

test('a problem that was already accepted in one version does not block the merge', () => {
  const start = doc([power(12), load5], [rail])
  const result = clean(start, edit(start, d => { d.nodes[1].position.x = 7 }), edit(start, d => { d.name = 'Otro' }))
  assert.deepEqual([result.name, result.nodes[1].position.x, result.edges.length], ['Otro', 7, 1])
})

test('unknown data survives and special keys stay plain data', () => {
  const start = readDiagram('name: P\nextra: {a: 1}\nnodes: []\nedges: []\n')
  const local = readDiagram('name: P\nextra: {a: 1, __proto__: {polluted: 1}}\nnodes: []\nedges: []\n')
  const remote = readDiagram('name: P\nextra: {a: 2}\nnodes: []\nedges: []\n')
  const { extra } = mergeDiagrams(start, local, remote).document
  assert.equal(extra.a, 2)
  assert.equal({}.polluted, undefined); assert.equal(Object.getPrototypeOf(extra), Object.prototype)
  const wired = edit(base, d => { d.edges[0].comment = 'Cable largo' })
  assert.equal(clean(base, edit(base, d => { d.edges[0].route = { x: 1, y: 2 } }), wired).edges[0].comment, 'Cable largo')
})

test('reading rejects documents that can’t be matched by ID', () => {
  for (const bad of ['a: [', 'null', 'name: P\nnodes: []', YAML.stringify(doc([node('x'), node('x')])),
    YAML.stringify(doc([node('x', {}, [port('a'), port('a')])])), YAML.stringify(doc([], [{ id: 'e' }]))]) assert.throws(() => readDiagram(bad))
  assert.equal(sameContent(readDiagram(YAML.stringify(base)), base), true)
  assert.equal(sameContent({ a: 1, b: null }, { b: null, a: 1 }), true)
  assert.equal(sameContent({ a: null }, {}), false)
})
