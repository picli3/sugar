import test from 'node:test'
import assert from 'node:assert/strict'
import { componentLoader } from '../test-support/components.mjs'

const text = extra => ({ kind: 'text', text: 'Revisar VCC', width: 240, height: 88, fontSize: 22, fontWeight: 700, color: '#ff0000', italic: true, align: 'center', ...extra })
const block = { name: 'Texto', function: 'annotation', ports: [] }
const people = {
  ana: { name: 'Ana Ruiz', avatar: 'data:image/webp;base64,AAAA', tag: 'A1B2C' },
  ben: { name: null, avatar: null, tag: '3F2AB' },
}

test('the signature resolves the public name, or a stable tag, only for known text authors', async t => {
  const { textSignature } = await (await componentLoader(t)).load('textAuthors.ts')
  assert.deepEqual(textSignature(text({ author: 'ana' }), people, 'Colaborador'), { label: 'Ana Ruiz', name: 'Ana Ruiz', image: people.ana.avatar })
  assert.deepEqual(textSignature(text({ author: 'ben' }), people, 'Colaborador'), { label: 'Colaborador 3F2AB', name: null, image: null })
  for (const annotation of [text(), text({ author: 'unknown' }), text({ author: 'toString' }), { kind: 'image', width: 9, height: 9, author: 'ana' }, undefined]) {
    assert.equal(textSignature(annotation, people, 'Colaborador'), undefined)
  }
  assert.equal(textSignature(text({ author: 'ana' }), {}, 'Colaborador'), undefined)
})

test('the signature renders above the text inside the same box and keeps the text format', async t => {
  const { render } = await componentLoader(t)
  const signature = { label: 'Ana <b>Ruiz</b> ' + 'x'.repeat(50), name: 'Ana Ruiz', image: null }
  const html = await render('BoardAnnotation.vue', { annotation: text(), block, active: true, signature })
  assert.equal(html.match(/class="[^"]*\bboard-annotation\b/g).length, 1)
  assert.ok(html.indexOf('note-author') < html.indexOf('note-text'))
  assert.ok(html.includes('Ana &lt;b&gt;Ruiz'))
  for (const style of ['width:240px', 'height:88px', 'font-size:22px', 'font-weight:700', 'color:#ff0000', 'font-style:italic', 'text-align:center']) assert.ok(html.replaceAll(': ', ':').includes(style), style)
  assert.match(html, /resize-grip/)
})

test('texts without a signature and images render as before', async t => {
  const { render } = await componentLoader(t)
  const plain = await render('BoardAnnotation.vue', { annotation: text(), block })
  assert.doesNotMatch(plain, /note-author|signed|author-avatar/); assert.match(plain, /note-text/)
  // Public viewers receive no author data: the preference alone shows nothing.
  assert.doesNotMatch(await render('BoardAnnotation.vue', { annotation: text({ showAuthor: true }), block }), /note-author|signed/)
  const image = await render('BoardAnnotation.vue', { annotation: { kind: 'image', width: 90, height: 40 }, block: { ...block, image: '/x' } })
  assert.match(image, /<img/); assert.doesNotMatch(image, /note-text|note-author/)
})

test('the text properties offer the option in both languages and only for signed texts', async t => {
  const { load, render } = await componentLoader(t)
  const { messages } = await load('i18n.ts')
  const inspect = (value, signature, language = 'es') => render('AnnotationInspector.vue', { value, signature, disabled: false, language, t: key => messages[language][key] ?? key })
  const signature = { label: 'Ana Ruiz', name: 'Ana Ruiz', image: null }
  const checkbox = html => html.match(/<input type="checkbox"[^>]*>/)?.[0]
  assert.match(await inspect(text(), signature), /Mostrar autor/)
  assert.match(await inspect(text(), signature, 'en'), /Show author/)
  assert.doesNotMatch(checkbox(await inspect(text(), signature)), /checked|disabled/)
  const shown = await inspect(text({ showAuthor: true }), signature)
  assert.match(checkbox(shown), /checked/); assert.match(shown, /min="96"/); assert.match(shown, /min="56"/)
  const old = await inspect(text({ showAuthor: true }), undefined)
  assert.match(checkbox(old), /disabled/); assert.ok(old.includes(messages.es.unsignedText)); assert.doesNotMatch(old, /min="96"/)
  assert.equal(checkbox(await inspect({ kind: 'image', width: 90, height: 40 }, undefined)), undefined)
})

test('showing and hiding the signature keeps the space of the message', async t => {
  const { toggleSignature } = await (await componentLoader(t)).load('annotationSize.ts')
  const shown = toggleSignature({ width: 240, height: 88 }, true)
  assert.deepEqual(shown, { showAuthor: true, width: 240, height: 114 })
  assert.deepEqual(toggleSignature(shown, false), { showAuthor: false, width: 240, height: 88 })
  assert.deepEqual(toggleSignature({ width: 32, height: 32 }, true), { showAuthor: true, width: 96, height: 58 })
  assert.equal(toggleSignature({ width: 240, height: 4090 }, true).height, 4096)
  assert.equal(toggleSignature({ width: 240, height: 40 }, false).height, 32)
})

test('the board only signs texts that ask for it and exported pictures drop the signature', async () => {
  const { readFileSync } = await import('node:fs')
  const source = name => readFileSync(new URL('../src/' + name, import.meta.url), 'utf8')
  assert.match(source('App.vue'), /:signature="data\.annotation\.showAuthor \? textSignature/)
  assert.doesNotMatch(source('EmbedViewer.vue'), /signature|text_authors/)
  assert.match(source('exportFrame.ts'), /querySelectorAll\('\.note-author'\)\.forEach\(author => author\.remove\(\)\)/)
})
