import test from 'node:test'
import assert from 'node:assert/strict'
import { componentLoader } from '../test-support/components.mjs'

test('avatars show the photo, the initials of the public name or a neutral icon', async t => {
  const { render } = await componentLoader(t)
  const image = 'data:image/webp;base64,AAAA'
  const photo = await render('AuthorAvatar.vue', { name: 'Ana Ruiz', image })
  assert.ok(photo.includes(`src="${image}"`)); assert.doesNotMatch(photo, /AR/)
  assert.match(await render('AuthorAvatar.vue', { name: 'Ana Ruiz' }), />.*AR.*</s)
  assert.match(await render('AuthorAvatar.vue', { name: null }), /<svg/)
})

test('the profile offers the photo in both languages next to the public name', async t => {
  const { render } = await componentLoader(t)
  for (const [language, add, name] of [['es', 'Añadir foto', 'Nombre público'], ['en', 'Add photo', 'Public name']]) {
    const html = await render('PublicProfileSettings.vue', { language, displayName: 'Ana Ruiz' })
    assert.ok(html.includes(add) && html.includes(name), language)
    assert.match(html, /accept="image\/png,image\/jpeg,image\/webp"/)
    assert.doesNotMatch(html, /photo[A-Z]|profilePhoto/)
  }
})
