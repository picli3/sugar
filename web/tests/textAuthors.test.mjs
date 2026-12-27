import test from 'node:test'
import assert from 'node:assert/strict'
import { componentLoader } from '../test-support/components.mjs'

const note = (id, extra) => ({ id, position: { x: 0, y: 0 }, block: { name: 'Texto', function: 'annotation', ports: [] },
  annotation: { kind: 'text', text: 'VCC', width: 90, height: 40, fontSize: 16, fontWeight: 400, color: '', italic: false, align: 'left', ...extra } })
const image = () => ({ ...note('image'), annotation: { kind: 'image', width: 90, height: 40 } })

test('initials come only from the public name and stay empty without letters', async t => {
  const { authorInitials } = await (await componentLoader(t)).load('textAuthors.ts')
  assert.equal(authorInitials('Ana Ruiz'), 'AR')
  assert.equal(authorInitials('ana maría de la peña'), 'AP')
  assert.equal(authorInitials('Óscar'), 'Ó')
  assert.equal(authorInitials('(Equipo) 7'), 'E7')
  for (const empty of [null, undefined, '', '  ', '😀 —']) assert.equal(authorInitials(empty), '')
})

test('copies belong to whoever makes them and the original keeps its author', async t => {
  const { load } = await componentLoader(t)
  const { claimTexts } = await load('textAuthors.ts'), { copyDiagramNode } = await load('canvasShortcuts.ts')
  const { copyFragment, pasteFragment } = await load('editorCommands.ts')
  const doc = { name: 'Demo', nodes: [note('a', { author: 'ana', showAuthor: true }), image()], edges: [] }
  const [duplicate] = claimTexts([copyDiagramNode(doc.nodes[0], doc.nodes)], 'ben')
  const pasted = claimTexts(pasteFragment(doc, copyFragment(doc, new Set(['a', 'image']))).nodes, 'ben')
  for (const copy of [duplicate, pasted[0]]) {
    assert.notEqual(copy.id, 'a'); assert.equal(copy.annotation.author, 'ben'); assert.equal(copy.annotation.showAuthor, true)
  }
  assert.equal('author' in pasted[1].annotation, false)
  assert.equal(doc.nodes[0].annotation.author, 'ana')
})

test('the open copy adopts the stored authors and only reports real differences', async t => {
  const { applyTextAuthors } = await (await componentLoader(t)).load('textAuthors.ts')
  const nodes = [note('same', { author: 'ana' }), note('forged', { author: 'ana' }), note('old', { author: 'ben' }), note('new'), note('unsaved', { author: 'ben' }), image()]
  assert.equal(applyTextAuthors(nodes, { same: 'ana', forged: 'ben', old: null, new: 'ben', image: 'ben' }), true)
  assert.deepEqual(nodes.map(node => node.annotation.author), ['ana', 'ben', undefined, 'ben', 'ben', undefined])
  assert.equal('author' in nodes[2].annotation, false)
  assert.equal(applyTextAuthors(nodes, { same: 'ana', forged: 'ben', old: null, new: 'ben' }), false)
  assert.equal(applyTextAuthors(nodes), false)
})

test('downloaded YAML keeps the text and drops who wrote it, without touching the open diagram', async t => {
  const { withoutTextAuthors } = await (await componentLoader(t)).load('textAuthors.ts')
  const doc = { name: 'Demo', nodes: [note('a', { author: 'ana', showAuthor: true }), image()], edges: [] }
  const copy = withoutTextAuthors(doc)
  assert.equal('author' in copy.nodes[0].annotation, false)
  assert.equal(copy.nodes[0].annotation.text, 'VCC'); assert.equal(copy.nodes[0].annotation.showAuthor, true)
  assert.equal(doc.nodes[0].annotation.author, 'ana')
})
