import test from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import YAML from 'yaml'

// Explicit opt-in: disposable API installation only. Fictional people and projects (#67).
const url = process.env.API_TEST_URL
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWNQaHjQAMIMMAYARRIIAU62oz0AAAAASUVORK5CYII='

test('two collaborators recognize who created each board text', { skip: !url }, async t => {
  const suffix = crypto.randomUUID().slice(0, 8), password = 'isolated-authorship-password'
  async function req(path, cookie, method = 'GET', body) {
    const res = await fetch(url + '/api' + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined })
    const json = (res.headers.get('content-type') || '').includes('json')
    return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], body: json ? await res.json() : await res.text() }
  }
  const admin = (await req('/login', null, 'POST', { email: 'admin@local', password: 'local-icons-verification-password' })).cookie
  const people = {}
  for (const [name, role] of [['ana', 'dev'], ['ben', 'dev'], ['reader', 'view'], ['visitor', 'dev']]) {
    const email = `author-${name}-${suffix}@local`
    const created = await req('/users', admin, 'POST', { email, password, role }); assert.equal(created.status, 201)
    people[name] = { id: created.body.id, email, cookie: (await req('/login', null, 'POST', { email, password })).cookie }
  }
  const { ana, ben, reader, visitor } = people
  await req('/me', ana.cookie, 'PATCH', { displayName: 'Ana Ficticia' })
  assert.equal((await req('/me/avatar', ana.cookie, 'PUT', { mime: 'image/png', data: png })).status, 200)

  const text = (id, extra = {}, x = 0) => ({ id, position: { x, y: 0 }, block: { name: 'Texto', function: 'annotation', ports: [] },
    annotation: { kind: 'text', text: 'Revisar la alimentación de VCC', width: 240, height: 114, fontSize: 22, fontWeight: 500, color: '', italic: false, align: 'left', ...extra } })
  const id = (await req('/projects', ana.cookie, 'POST', { yaml: YAML.stringify({ name: 'Autoría ' + suffix, nodes: [], edges: [] }) })).body.id
  for (const [person, role] of [[ben, 'editor'], [reader, 'reader']]) assert.equal((await req(`/projects/${id}/members`, ana.cookie, 'PUT', { email: person.email, role })).status, 200)
  const open = async person => (await req('/projects/' + id, person.cookie)).body
  const nodes = async (person = ana) => YAML.parse((await open(person)).yaml).nodes
  const author = async node => (await nodes()).find(n => n.id === node)?.annotation.author
  const save = async (person, ...list) => req('/projects/' + id, person.cookie, 'PUT', { yaml: YAML.stringify({ name: 'Autoría ' + suffix, nodes: list, edges: [] }), expectedRevision: (await open(ana)).revision })
  const note = crypto.randomUUID(), second = crypto.randomUUID()

  await t.test('one node with its signature reaches the other person', async () => {
    assert.equal((await save(ana, text(note, { showAuthor: true }))).status, 200)
    const seen = await open(ben), [node, ...rest] = YAML.parse(seen.yaml).nodes
    assert.equal(rest.length, 0); assert.equal(node.annotation.author, ana.id); assert.equal(node.annotation.showAuthor, true)
    assert.equal(seen.text_authors[ana.id].name, 'Ana Ficticia'); assert.match(seen.text_authors[ana.id].avatar, /^data:image\/webp/)
    assert.equal(seen.text_authors[ben.id].name, null)
    assert.equal(JSON.stringify(seen).includes(ana.email) || JSON.stringify(seen.text_authors).includes('@'), false)
  })
  await t.test('editing keeps the author, a second text is theirs and claims are ignored', async () => {
    const edited = text(note, { text: 'Editado', width: 300, author: ben.id, showAuthor: false }, 90)
    assert.equal((await save(ben, edited, text(second, { author: ana.id }))).status, 200)
    assert.equal(await author(note), ana.id); assert.equal(await author(second), ben.id)
    const [stored] = await nodes()
    assert.deepEqual(stored, { ...edited, annotation: { ...edited.annotation, author: ana.id } })
  })
  await t.test('deleting, undoing after a save and restoring keep the original author', async () => {
    await save(ben, text(second)); assert.equal((await nodes()).length, 1)
    await save(ben, text(second), text(note, { author: ana.id })); assert.equal(await author(note), ana.id)
    const restored = await req(`/projects/${id}/restore`, ben.cookie, 'POST', { revision: 2, expectedRevision: (await open(ana)).revision })
    assert.equal(restored.status, 200); assert.equal((await nodes()).length, 1); assert.equal(await author(note), ana.id)
  })
  await t.test('readers see the signature without editing', async () => {
    assert.equal((await open(reader)).text_authors[ana.id].name, 'Ana Ficticia')
    assert.equal((await save(reader, text(note))).status, 403)
    assert.equal((await req('/projects/' + id, visitor.cookie)).status, 403)
  })
  await t.test('links, public views, visitors and exports keep the text without author data', async () => {
    const link = new URL('http://test' + (await req(`/projects/${id}/share`, ana.cookie, 'POST')).body.path).searchParams.get('share')
    const outside = [await req('/shared/' + link), await req(`/projects/${id}/export`, ana.cookie)]
    assert.equal((await req(`/projects/${id}/settings`, ana.cookie, 'PATCH', { visibility: 'public', expectedSettingsVersion: 1 })).status, 200)
    outside.push(await req('/public/projects/' + id), await req('/projects/' + id, visitor.cookie),
      await req(`/projects/${id}/revisions/2`, visitor.cookie), await req(`/projects/${id}/diff?from=1&to=2`, visitor.cookie))
    for (const { status, body } of outside) {
      const content = typeof body === 'string' ? body : body.yaml
      assert.equal(status, 200); assert.ok(content.includes('Revisar la alimentación de VCC'))
      assert.equal(content.includes(ana.id) || content.includes('author:'), false)
      assert.equal(typeof body === 'object' && 'text_authors' in body, false)
    }
  })
  await t.test('name changes, photo removal and account closure apply to existing texts', async () => {
    await save(ben, text(note), text(second)); await req('/me', ben.cookie, 'PATCH', { displayName: 'Ben Ficticio' })
    assert.equal((await req('/me/avatar', ben.cookie, 'PUT', { mime: 'image/png', data: png })).status, 200)
    const before = (await open(ana)).text_authors[ben.id]
    assert.equal(before.name, 'Ben Ficticio'); assert.ok(before.avatar)
    await req('/me/avatar', ben.cookie, 'DELETE')
    assert.equal((await open(ana)).text_authors[ben.id].avatar, null)
    await req('/me/avatar', ben.cookie, 'PUT', { mime: 'image/png', data: png })
    assert.equal((await req('/me/close', ben.cookie, 'POST', { currentPassword: password, confirm: ben.email })).status, 200)
    assert.deepEqual((await open(ana)).text_authors[ben.id], { name: null, avatar: null, tag: before.tag })
    assert.equal((await save(ana, text(note), text(second))).status, 200); assert.equal(await author(second), ben.id)
  })
})
