import test from 'node:test'
import assert from 'node:assert/strict'
import { editorCommand, copyFragment, pasteFragment, createDiagramHistory } from '../src/editorCommands.ts'
import { templateDiagram } from '../src/projectTemplates.ts'
import { stringify, validateProject } from '../../api/src/model.js'

const diagram = () => templateDiagram('sensor-node', 'es')
test('phase one shortcuts accept Control or Command and ignore unsupported combinations', () => {
  for (const mod of ['ctrlKey', 'metaKey']) {
    const event = { ctrlKey: false, metaKey: false, [mod]: true }
    for (const [key, action] of Object.entries({ z: 'undo', c: 'copy', x: 'cut', v: 'paste', a: 'all', s: 'save' })) {
      assert.equal(editorCommand({ ...event, key }), action)
      for (const flag of ['altKey', 'defaultPrevented', 'isComposing']) assert.equal(editorCommand({ ...event, key, [flag]: true }), null)
    }
    assert.equal(editorCommand({ ...event, key: 'Z', shiftKey: true }), 'redo')
    assert.equal(editorCommand({ ...event, key: 'S', shiftKey: true }), null)
  }
  assert.equal(editorCommand({ key: '?', shiftKey: true }), 'help')
  assert.equal(editorCommand({ key: 's' }), null)
  assert.equal(editorCommand({ key: 's', metaKey: true, ctrlKey: true }), null)
})
test('copy keeps internal connections, independent properties, and translated routes with new IDs', () => {
  const doc = diagram()
  const edge = doc.edges[0]
  edge.route = { x: 10, y: 20, targetX: 100 }
  const source = doc.nodes.find(n => n.id === edge.source)
  source.libraryId = 'library'
  source.libraryVersion = 2
  source.block.properties = { notes: 'original' }
  const clip = copyFragment(doc, new Set([edge.source, edge.target]))
  source.block.properties.notes = 'changed'
  assert.equal(clip.edges.length, 1)
  const pasted = pasteFragment(doc, clip)
  assert.equal(pasted.nodes.length, 2)
  const copy = pasted.nodes.find(n => n.id === pasted.edges[0].source)
  assert.equal(copy.libraryVersion, 2)
  assert.equal(copy.block.properties.notes, 'original')
  assert.notEqual(copy.id, source.id)
  assert.notEqual(edge.id, pasted.edges[0].id)
  assert.deepEqual(pasted.edges[0].route, { x: 50, y: 60, targetX: 140 })
  doc.nodes.push(...pasted.nodes)
  doc.edges.push(...pasted.edges)
  validateProject(stringify(doc))
  const next = pasteFragment(doc, clip)
  assert.notDeepEqual(next.nodes[0].position, pasted.nodes[0].position)
  assert.notEqual(next.edges[0].id, pasted.edges[0].id)
  assert.equal(copyFragment(doc, new Set([edge.source])).edges.length, 0)
})
test('a drag is a single undo step and editing after undo drops redo', () => {
  const history = createDiagramHistory()
  const doc = diagram(), group = {}
  const start = doc.nodes[0].position.x
  history.record(doc)
  for (let i = 1; i <= 12; i++) {
    doc.nodes[0].position.x = start + i
    history.record(doc, group)
  }
  history.record(doc)
  assert.equal(history.step(-1).nodes[0].position.x, start)
  assert.equal(history.step(-1), undefined)
  assert.equal(history.step(1).nodes[0].position.x, start + 12)
  history.step(-1)
  history.record({ ...doc, name: 'Other edit' })
  assert.equal(history.step(1), undefined)
  history.reset()
  assert.equal(history.step(-1), undefined)
})
test('history is bounded by count and total size', () => {
  for (const history of [createDiagramHistory(1), createDiagramHistory(5, 16)]) {
    for (const n of [1, 2, 3]) history.record({ n })
    assert.deepEqual(history.step(-1), { n: 2 })
    assert.equal(history.step(-1), undefined)
  }
})
