import test from 'node:test'
import assert from 'node:assert/strict'
import { canRemoveImage, sharedImageUrl } from '../src/imageAccess.ts'
test('share images carry only the current link credential without changing canonical YAML URLs', () => {
  const url = '/api/images/11111111-1111-1111-1111-111111111111/content', token = 'a'.repeat(43)
  assert.equal(sharedImageUrl(url, token), `/api/shared/${token}/images/11111111-1111-1111-1111-111111111111/content`)
  assert.equal(sharedImageUrl(url, null), url)
  assert.equal(sharedImageUrl(url, '../invalid'), url)
  assert.equal(sharedImageUrl('https://example.org/image.png', token), 'https://example.org/image.png')
})

test('gallery trash action respects personal ownership, catalog scope and read-only access', () => {
  const user = { id: 'a', role: 'dev' }
  const personal = { owner_id: 'a', scope: 'personal' }
  const shared = { ...personal, scope: 'catalog' }
  assert.equal(canRemoveImage(user, personal), true)
  assert.equal(canRemoveImage({ ...user, role: 'view' }, personal), false)
  assert.equal(canRemoveImage(user, { ...personal, owner_id: 'b' }), false)
  assert.equal(canRemoveImage(user, shared), false)
  assert.equal(canRemoveImage({ ...user, role: 'Admin' }, shared), true)
})
