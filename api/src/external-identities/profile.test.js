import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { profileDefaults, fetchAvatar, createProfileDefaults } from './profile.js'

test('public labels are normalized, never email or control text', () => {
  assert.equal(profileDefaults('google', '1', '  Ana   Ruiz ').defaults.name, 'Ana Ruiz')
  for (const label of ['user@example.org', 'A\u202eB', 'a'.repeat(61), null, {}, '']) {
    assert.deepEqual(profileDefaults('google', '1', label), {})
  }
})

test('only matching HTTPS avatar hosts are eligible, without credentials or alternate ports', () => {
  const google = 'https://lh3.googleusercontent.com/a/abc=s96-c'
  const github = 'https://avatars.githubusercontent.com/u/17?v=4'
  assert.equal(profileDefaults('google', '1', '', google).defaults.picture, google)
  assert.equal(profileDefaults('github', '17', '', github).defaults.picture, github + '&s=192')
  for (const url of [github, 'https://lh3.googleusercontent.com.invalid/a', 'https://lh3.googleusercontent.com@other.invalid/',
    'http://lh3.googleusercontent.com/a', 'https://lh3.googleusercontent.com:8443/a', 'data:,hi', 'https://localhost/', google.repeat(100)]) {
    assert.deepEqual(profileDefaults('google', '1', '', url), {})
  }
  assert.deepEqual(profileDefaults('github', '18', '', github), {})
})

test('thumbnail download is limited and failures leave login usable', async () => {
  const url = 'https://lh3.googleusercontent.com/a/test'
  const headers = { 'Content-Type': 'image/png' }
  const bytes = await sharp({ create: { width: 90, height: 45, channels: 3, background: '#fe9200' } }).png().toBuffer()
  const image = await fetchAvatar(url, async (address, options) => {
    assert.equal(address, url)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers, undefined)
    return new Response(bytes, { headers })
  })
  assert.match(image, /^data:image\/webp;base64,/)
  for (const response of [new Response(bytes), new Response('broken', { headers }), new Response(Buffer.alloc(1000001), { headers }),
    Response.redirect('https://example.invalid/'), new Response(bytes, { headers: { ...headers, 'content-length': '1000001' } })]) {
    assert.equal(await fetchAvatar(url, async () => response), null)
  }
  assert.equal(await fetchAvatar(url, async () => { throw Error('offline') }), null)
})

test('edits made during download win and subsequent visits skip the download', async () => {
  let updated = false, downloads = 0
  const state = { display_name: null, profile_name_set: false, profile_photo_set: false, has_photo: false }
  const q = async sql => {
    if (!sql.startsWith('SELECT')) updated = true
    return { rows: [{ ...state }] }
  }
  const profiles = createProfileDefaults({ q, transaction: task => task(q), request: async () => {
    downloads++
    state.profile_photo_set = true
    state.display_name = 'My own'
    return new Response(await sharp({ create: { width: 6, height: 6, channels: 3, background: 'red' } }).png().toBuffer(), { headers: { 'Content-Type': 'image/png' } })
  } })
  const person = { provider: 'google', subject: '7', ...profileDefaults('google', '7', 'Provider name', 'https://lh3.googleusercontent.com/a/test') }
  for (let i = 0; i < 2; i++) await profiles.apply({ id: 'account' }, person)
  assert.equal(downloads, 1)
  assert.equal(updated, false)
})
