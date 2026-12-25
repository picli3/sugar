import test from 'node:test'
import assert from 'node:assert/strict'
import { canvasShortcut, copyDiagramNode } from '../src/canvasShortcuts.ts'

const key = (key, mods = {}) => ({ key, ctrlKey: false, metaKey: false, ...mods })
test('Delete and Mac Backspace remove only the selected canvas element', () => {
  for (const name of ['Delete', 'Backspace']) {
    for (const kind of ['node', 'edge']) assert.equal(canvasShortcut(key(name), kind), 'remove')
    assert.equal(canvasShortcut(key(name), null), null)
    for (const mod of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey', 'isComposing', 'defaultPrevented']) {
      assert.equal(canvasShortcut(key(name, { [mod]: true }), 'node'), null)
    }
  }
})
test('Ctrl+D and Command+D only duplicate blocks without other modifiers', () => {
  for (const mod of ['ctrlKey', 'metaKey']) {
    const shortcut = key('D', { [mod]: true })
    assert.equal(canvasShortcut(shortcut, 'node'), 'duplicate')
    assert.equal(canvasShortcut(shortcut, null), null)
    assert.equal(canvasShortcut(shortcut, 'edge'), null)
    for (const extra of ['altKey', 'shiftKey', 'isComposing', 'defaultPrevented']) {
      assert.equal(canvasShortcut({ ...shortcut, [extra]: true }, 'node'), null)
    }
  }
  assert.equal(canvasShortcut(key('d'), 'node'), null)
  assert.equal(canvasShortcut(key('d', { ctrlKey: true, metaKey: true }), 'node'), null)
})
test('a duplicate preserves the library version and has independent ports, notes, ID and position', () => {
  const source = {
    id: 'original', libraryId: 'sensor', libraryVersion: 2, position: { x: 10, y: 30 },
    block: { name: 'Sensor', properties: { notes: 'original' }, ports: [{ id: 'vcc' }] },
  }
  const first = copyDiagramNode(source, [source])
  const second = copyDiagramNode(source, [source, first])
  assert.equal(new Set([source.id, first.id, second.id]).size, 3)
  assert.notDeepEqual(first.position, source.position)
  assert.notDeepEqual(first.position, second.position)
  assert.equal(first.libraryId, source.libraryId)
  assert.equal(first.libraryVersion, source.libraryVersion)
  assert.deepEqual(first.block, source.block)
  first.block.properties.notes = 'copy'
  first.block.ports[0].id = 'power'
  assert.equal(source.block.properties.notes, 'original')
  assert.equal(source.block.ports[0].id, 'vcc')
})
