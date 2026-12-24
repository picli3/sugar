import test from 'node:test'
import assert from 'node:assert/strict'
import { validateContent, newsService } from './service.js'
const content = { topic: 'updates', language: 'es', title: 'Texto', body: 'Hola', summary: 'Resumen' }

test('news rejects unsafe links, private image references and incomplete publications', async () => {
  for (const change of [{ link: 'javascript:alert(1)' }, { image: '/api/images/private', alt: 'x' }, { title: 'a\nb' }, { body: '' }]) {
    await assert.rejects(validateContent({ ...content, ...change }, true), { status: 400 })
  }
  assert.equal((await validateContent({ ...content, body: '' }, false)).body, '')
})

test('publication requires a saved draft and the current version', async () => {
  const editor = newsService({ find: async () => ({ version: 2, state: 'draft' }) })
  for (const id of [null, '00000000-0000-0000-0000-000000000000']) {
    await assert.rejects(editor.save({}, id, { content, version: 1, state: 'published' }), { status: 409 })
  }
})
