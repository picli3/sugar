import test from 'node:test'
import assert from 'node:assert/strict'
import { componentLoader } from '../test-support/components.mjs'
import { emptyCollectionFilters } from '../src/collectionView.ts'

const tags = (html, name) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) || []
const attribute = (tag, name) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1]
const filters = values => ({ ...emptyCollectionFilters(), ...values })

test('collection filters label every control in both languages', async t => {
  const { render } = await componentLoader(t)
  for (const [language, searchLabel] of [['es', 'Buscar proyectos'], ['en', 'Search projects']]) {
    const html = await render('CollectionControls.vue', { language, mode: 'grid', filters: filters(), busy: false, searchLabel })
    const labels = new Set([...html.matchAll(/<label[^>]* for="([^"]+)"/g)].map(match => match[1]))
    const inputs = tags(html, 'input').filter(tag => !tag.includes('aria-hidden="true"'))
    assert.equal(inputs.length, 7)
    for (const input of inputs) assert.ok(attribute(input, 'aria-label') === searchLabel || labels.has(attribute(input, 'id')), input)
    const combos = tags(html, 'button').filter(tag => tag.includes('role="combobox"'))
    assert.equal(combos.length, 2)
    for (const combo of combos) assert.ok(labels.has(attribute(combo, 'id')), combo)
    assert.equal(html.match(/type="submit"/g).length, 2)
  }
})

test('the filter toggle points to its panel and the current view is announced', async t => {
  const { render } = await componentLoader(t)
  const html = await render('CollectionControls.vue', { language: 'es', mode: 'list', filters: filters(), busy: false, searchLabel: 'Buscar' })
  const toggle = tags(html, 'button').find(tag => tag.includes('aria-controls') && !tag.includes('combobox'))
  assert.equal(attribute(toggle, 'aria-expanded'), 'false')
  assert.ok(html.includes(`id="${attribute(toggle, 'aria-controls')}"`))
  const views = tags(html, 'button').filter(tag => tag.includes('aria-pressed'))
  assert.deepEqual(views.map(tag => [attribute(tag, 'aria-label'), attribute(tag, 'aria-pressed')]), [['Mosaico', 'false'], ['Lista', 'true']])
})

test('a search by name alone does not report hidden advanced filters', async t => {
  const { render } = await componentLoader(t)
  const show = values => render('CollectionControls.vue', { language: 'en', mode: 'grid', filters: filters(values), busy: false, searchLabel: 'Search' })
  assert.doesNotMatch(await show({ name: 'Sensor' }), /Advanced filters \(applied\)/)
  assert.match(await show({ name: 'Sensor', minBytes: '10' }), /Advanced filters \(applied\)/)
})

test('loading does not disable the controls that hold the keyboard focus', async t => {
  const { render } = await componentLoader(t)
  const props = { filters: filters(), busy: true }
  const header = await render('CollectionSortHeader.vue', { ...props, field: 'created', label: 'Created' })
  assert.match(header, /aria-sort="descending"/)
  const controls = await render('CollectionControls.vue', { ...props, language: 'es', mode: 'grid', searchLabel: 'Buscar' })
  for (const html of [header, controls]) {
    assert.match(html, /<button[^>]* aria-disabled="true"/)
    // Classes such as `disabled:opacity-75` are not the attribute.
    assert.doesNotMatch(html.replace(/ class="[^"]*"/g, ''), /<button[^>]* disabled/)
  }
})

test('gallery keeps names and permitted actions in grid and list views', async t => {
  const { render } = await componentLoader(t)
  const name = 'long-image-name-'.repeat(12) + '.png'
  const user = { id: 'u1', email: 'demo@example.invalid', role: 'dev', language: 'en', theme: 'dark' }
  const image = { id: 'i1', name, url: '/api/images/i1', scope: 'personal', owner_id: 'u1', created_by: 'u1', creator: null,
    size_bytes: 2048, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' }
  const props = { user, busy: false, loading: false, hasMore: true, storageVersion: 0, filters: filters() }
  for (const mode of ['grid', 'list']) {
    const html = await render('GalleryPage.vue', { ...props, mode, images: [image] })
    for (const action of ['Copy URL · ', 'Enlarge image · ']) assert.ok(tags(html, 'button').some(tag => tag.includes(action) && tag.includes(name)), action)
    assert.match(html, /Load more images/)
    assert.equal(html.includes('<table'), mode === 'list')
  }
  const empty = await render('GalleryPage.vue', { ...props, mode: 'list', images: [], filters: filters({ name: 'none' }) })
  assert.match(empty, /No results match these filters/)
  assert.doesNotMatch(empty, /<table/)
})

test('the trash has its own heading and a status that can receive the focus', async t => {
  const { render } = await componentLoader(t)
  for (const [language, title] of [['es', 'Papelera'], ['en', 'Trash']]) {
    const html = await render('TrashPanel.vue', { language, admin: false })
    assert.match(html, new RegExp(`<h1[^>]*>${title}</h1>`))
    assert.match(html, /role="status" tabindex="-1"/)
  }
})
