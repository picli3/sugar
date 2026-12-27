import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import sharp from 'sharp'

// Explicit opt-in: disposable API installation only.
const url = process.env.API_TEST_URL
const photo = async background => (await sharp({ create: { width: 40, height: 20, channels: 3, background } }).png().toBuffer()).toString('base64')

test('each account manages only its own profile photo', { skip: !url }, async () => {
  const suffix = crypto.randomUUID().slice(0, 8), password = 'isolated-avatar-password'
  async function req(path, cookie, method = 'GET', body) {
    const res = await fetch(url + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined })
    return { status: res.status, cache: res.headers.get('cache-control'), cookie: res.headers.get('set-cookie')?.split(';')[0], body: await res.json().catch(() => null) }
  }
  const admin = (await req('/login', null, 'POST', { email: 'admin@local', password: 'local-icons-verification-password' })).cookie
  const accounts = {}
  for (const role of ['dev', 'view']) {
    const email = `avatar-${role}-${suffix}@local`
    const created = await req('/users', admin, 'POST', { email, password, role })
    accounts[role] = { id: created.body.id, cookie: (await req('/login', null, 'POST', { email, password })).cookie }
  }
  const { dev, view } = accounts
  for (const method of ['GET', 'PUT', 'DELETE']) assert.equal((await req('/me/avatar', null, method, method === 'PUT' ? {} : undefined)).status, 401)
  assert.equal((await req('/me/avatar', dev.cookie)).body.avatar, null)

  const first = await req('/me/avatar', dev.cookie, 'PUT', { mime: 'image/png', data: await photo('#d02020') })
  assert.equal(first.status, 200); assert.match(first.body.avatar, /^data:image\/webp;base64,/)
  const second = await req('/me/avatar', dev.cookie, 'PUT', { mime: 'image/png', data: await photo('#2020d0') })
  assert.notEqual(second.body.avatar, first.body.avatar)
  const read = await req('/me/avatar', dev.cookie)
  assert.equal(read.body.avatar, second.body.avatar); assert.match(read.cache, /no-store/)

  // A rejected file keeps the previous photo.
  for (const body of [{}, { mime: 'image/gif', data: 'R0lG' }, { mime: 'image/png', data: Buffer.from('not an image').toString('base64') }]) {
    assert.equal((await req('/me/avatar', dev.cookie, 'PUT', body)).status, 400)
  }
  assert.equal((await req('/me/avatar', dev.cookie)).body.avatar, second.body.avatar)

  // Any role may have a photo. Naming another account in the request has no effect, even for Admin.
  assert.equal((await req('/me/avatar', view.cookie)).body.avatar, null)
  assert.equal((await req('/me/avatar', view.cookie, 'PUT', { mime: 'image/png', data: await photo('#20d020'), user_id: dev.id })).status, 200)
  assert.equal((await req('/me/avatar', dev.cookie)).body.avatar, second.body.avatar)
  assert.equal((await req(`/users/${dev.id}/avatar`, admin, 'DELETE')).status, 404)

  assert.equal((await req('/me/avatar', dev.cookie, 'DELETE')).body.avatar, null)
  assert.equal((await req('/me/avatar', dev.cookie)).body.avatar, null)
  assert.ok((await req('/me/avatar', view.cookie)).body.avatar)
})
