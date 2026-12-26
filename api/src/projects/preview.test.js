import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { createProjectPreview } from './preview.js'
import { renderDiagram } from './preview-renderer.js'
import { stringify } from '../model.js'

const id = 'aa651f15-39fd-43a8-b30f-2d1937244970'
const share = 'a'.repeat(43)
const origin = 'https://sugar.example'
const title = 'Café & "LED" </title><script>1</script>'
const doc = { name: title, description: 'Entradas & salidas', nodes: [], edges: [] }
function fixture(render) {
  const row = { id, name: title, revision: 1, yaml: stringify(doc), share_token: share, visible: true }
  const repo = {
    public: async key => key === id && row.visible ? row : null,
    shared: async key => key === row.share_token ? row : null,
    previewAccess: async (key, shared) => key === id && (shared ? row.share_token : row.visible) ? row : null,
  }
  const preview = createProjectPreview(repo, {}, origin, render)
  const key = async () => {
    const metadata = await preview.metadata({ share: row.share_token })
    const image = metadata.match(/property="og:image" content="([^"]+)"/)[1]
    assert.ok(!image.includes(row.share_token))
    return new URL(image).searchParams.get('access')
  }
  return { row, preview, key }
}

test('initial metadata is escaped and scoped to the chosen link and revision', async () => {
  const { row, preview } = fixture()
  const html = await preview.metadata({ public: id })
  assert.ok(html.includes('Café &amp; &quot;LED&quot; &lt;/title&gt;'))
  assert.ok(html.includes('Entradas &amp; salidas'))
  assert.ok(html.includes(origin + '/?public=' + id))
  assert.ok(html.includes(origin + '/api/project-preview/' + id + '/1.png'))
  assert.doesNotMatch(html, /<script>|noindex|access=/)
  const privateHtml = await preview.metadata({ share })
  assert.ok(privateHtml.includes(origin + '/?share=' + share))
  assert.match(privateHtml, /noindex,nofollow/)
  row.visible = false
  for (const query of [{ public: id }, { public: 'invalid' }, { share: [share] }, { share: 'bad' }]) {
    assert.doesNotMatch(await preview.metadata(query), /Café|og:image/)
  }
})

test('authorizes cache hits, coalesces work and discards stale revisions', async () => {
  let count = 0
  const { preview, row } = fixture(async () => ++count)
  const get = () => preview.image(id, '1')
  assert.deepEqual(await Promise.all([get(), get(), get()]), [1,1,1])
  assert.equal(await get(), 1)
  row.revision++
  await assert.rejects(get, { status: 404 })
  assert.equal(await preview.image(id, '2'), 2)
  row.visible = false
  await assert.rejects(preview.image(id, '2'), { status: 404 })
})

test('private thumbnails require a current grant, even after a cache hit or token rotation', async () => {
  const { preview, row, key } = fixture(async () => 'preview')
  row.visible = false
  const first = await key()
  await assert.rejects(preview.image(id, '1'), { status: 404 })
  await assert.rejects(preview.image(id, '1', 'b'.repeat(43)), { status: 404 })
  assert.equal(await preview.image(id, '1', first), 'preview')
  row.share_token = 'c'.repeat(43)
  await assert.rejects(preview.image(id, '1', first), { status: 404 })
  const second = await key()
  assert.notEqual(first, second)
  row.share_token = null
  await assert.rejects(preview.image(id, '1', second), { status: 404 })
  assert.doesNotMatch(await preview.metadata({ share }), /og:image/)
})

test('a grant revoked during rendering is checked again before serving the image', async () => {
  const { preview, row, key } = fixture(async () => { row.share_token = null })
  await assert.rejects(preview.image(id, '1', await key()), { status: 404 })
})

test('rendering produces a PNG with authorized gallery data and ignores remote URLs', async () => {
  const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#ff00ff' } }).png().toBuffer()
  const calls = []
  const load = async key => { calls.push(key); return { mime: 'image/png', data: image } }
  const sample = { id: 'a', position: { x: -300, y: 200 }, block: { name: 'Test', function: 'image', ports: [], image: '/api/images/' + id + '/content' },
    annotation: { kind: 'image', width: 140, height: 140 } }
  const png = await renderDiagram({ ...doc, nodes: [sample] }, load)
  const meta = await sharp(png).metadata()
  assert.deepEqual([meta.format, meta.width, meta.height], ['png',1200,630])
  const center = await sharp(png).extract({ left: 600, top: 370, width: 1, height: 1 }).removeAlpha().raw().toBuffer()
  assert.ok(center[0] > 240 && center[1] < 10 && center[2] > 240)
  sample.block.image = 'https://example.invalid/remote.png'
  await renderDiagram({ ...doc, nodes: [sample] }, load)
  assert.deepEqual(calls, [id])
})

test('card thumbnails use live user permissions independently of sharing and cache state', async () => {
  const owner = { id: 'owner', role: 'dev' }, member = { id: 'reader', role: 'view' }
  const row = { id, revision: 1, visibility: 'private', created_by: owner.id, yaml: stringify(doc) }
  const repo = { access: async () => row, find: async () => row, previewAccess: async () => null }
  const images = { content: async (_, user) => user.id }
  let generated = 0
  const preview = createProjectPreview(repo, images, origin, async (_, load) => {
    generated++
    return load('picture')
  })
  assert.equal(await preview.card(id, '1', owner), owner.id)
  assert.equal(await preview.card(id, '1', owner), owner.id)
  assert.equal(generated, 1)
  await assert.rejects(preview.image(id, '1'), { status: 404 })
  await assert.rejects(preview.card(id, '1', member), { status: 403 })
  row.member_role = 'reader'
  assert.equal(await preview.card(id, '1', member), member.id)
  delete row.member_role
  await assert.rejects(preview.card(id, '1', member), { status: 403 })
  row.revision++
  await assert.rejects(preview.card(id, '1', owner), { status: 404 })
  assert.equal(await preview.card(id, '2', owner), owner.id)
})
