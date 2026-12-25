import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutBlocks, organizeBlocks } from '../src/blockLayout.ts'
import { editorCommand, copyFragment, pasteFragment, createDiagramHistory } from '../src/editorCommands.ts'
import { templateDiagram } from '../src/projectTemplates.ts'
import { stringify, validateProject } from '../../api/src/model.js'

test('organization shortcuts respect modifiers, input methods and cancelled events', () => {
  for (const mod of ['ctrlKey', 'metaKey']) {
    assert.equal(editorCommand({ key: 'g', [mod]: true }), 'group')
    assert.equal(editorCommand({ key: 'G', shiftKey: true, [mod]: true }), 'ungroup')
    assert.equal(editorCommand({ key: 'l', [mod]: true }), null)
    assert.equal(editorCommand({ key: 'ArrowLeft', altKey: true, [mod]: true }), null)
  }
  assert.equal(editorCommand({ key: 'l' }), 'lock')
  assert.equal(editorCommand({ key: 'H', shiftKey: true }), 'spaceX')
  assert.equal(editorCommand({ key: 'V', shiftKey: true }), 'spaceY')
  for (const [key, edge, center] of [['ArrowLeft','left','centerX'], ['ArrowRight','right','centerX'], ['ArrowUp','top','centerY'], ['ArrowDown','bottom','centerY']]) {
    assert.equal(editorCommand({ key, altKey: true }), edge)
    assert.equal(editorCommand({ key, altKey: true, shiftKey: true }), center)
    assert.equal(editorCommand({ key, altKey: true, defaultPrevented: true }), null)
    assert.equal(editorCommand({ key, altKey: true, isComposing: true }), null)
  }
})

test('group membership and locks survive YAML and history while pasted groups are independent', () => {
  const doc = templateDiagram('sensor-node', 'es')
  const ids = new Set(doc.nodes.slice(0, 2).map(n => n.id))
  const history = createDiagramHistory()
  history.record(doc)
  doc.nodes = organizeBlocks(doc.nodes, ids, 'group')
  const group = doc.nodes[0].groupId
  assert.ok(group)
  assert.equal(doc.nodes[1].groupId, group)
  assert.equal(doc.nodes[2].groupId, undefined)
  doc.nodes = organizeBlocks(doc.nodes, ids, 'lock')
  history.record(doc)
  const saved = validateProject(stringify(doc))
  assert.equal(saved.nodes[0].groupId, group)
  assert.equal(saved.nodes[1].positionLocked, true)
  assert.equal(history.step(-1).nodes[1].groupId, undefined)
  assert.equal(history.step(1).nodes[1].positionLocked, true)
  const copy = pasteFragment(doc, copyFragment(doc, ids))
  assert.notEqual(copy.nodes[0].groupId, group)
  assert.equal(copy.nodes[0].groupId, copy.nodes[1].groupId)
  doc.nodes = organizeBlocks(doc.nodes, ids, 'ungroup')
  assert.equal(doc.nodes[0].groupId, undefined)
  assert.equal(doc.nodes[1].positionLocked, true)
  assert.equal(organizeBlocks(doc.nodes, ids, 'lock')[0].positionLocked, undefined)
})

const nodes = [0, 45, 100, 200].map((x, i) => ({ id: String(i), position: { x, y: x * 2 } }))
const sizes = new Map([10, 20, 30, 40].map((width, i) => [String(i), { width, height: width * 2 }]))
test('alignment measures groups as a unit and excludes locked blocks', () => {
  const grouped = organizeBlocks(nodes, new Set(['0', '1']), 'group')
  grouped[3] = { ...grouped[3], positionLocked: true }
  const right = layoutBlocks(grouped, sizes, 'right')
  assert.deepEqual(right.get('0'), { x: 65, y: 0 })
  assert.deepEqual(right.get('1'), { x: 110, y: 90 })
  assert.equal(right.has('3'), false)
  assert.equal(layoutBlocks(grouped, sizes, 'spaceY').size, 0)
  assert.equal(layoutBlocks(grouped, sizes, 'centerY').get('2').y, 100)
})
test('distribution uses equal clear gaps on each axis without moving the extremes', () => {
  for (const [command, axis, scale] of [['spaceX', 'x', 1], ['spaceY', 'y', 2]]) {
    const result = layoutBlocks(nodes, sizes, command)
    const positions = nodes.map(n => result.get(n.id)[axis] / scale)
    assert.equal(positions[0], 0)
    assert.equal(positions[3], 200)
    for (let i = 1; i < 4; i++) assert.ok(Math.abs(positions[i] - positions[i-1] - i * 10 - 140 / 3) < 1e-8)
  }
})
