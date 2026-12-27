import test from 'node:test'
import assert from 'node:assert/strict'
import YAML from 'yaml'
import { parseYaml, stringify, validateProject } from '../model.js'
import { createProjectService } from './service.js'
import { withoutTextAuthors } from './text-authorship.js'

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const ana = { id: id(1), role: 'dev' }, ben = { id: id(2), role: 'dev' }, reader = { id: id(3), role: 'view' }
const visitor = { id: id(4), role: 'dev' }, admin = { id: id(5), role: 'Admin' }
const block = { name: 'Texto', function: 'annotation', ports: [] }
const text = (node, extra = {}, position = { x: 0, y: 0 }) => ({ id: node, position, block,
  annotation: { kind: 'text', text: 'Revisar VCC', width: 240, height: 88, fontSize: 22, fontWeight: 500, color: '', italic: false, align: 'left', ...extra } })
const picture = node => ({ id: node, position: { x: 9, y: 9 }, block: { ...block, image: `/api/images/${id(9)}/content` }, annotation: { kind: 'image', width: 90, height: 90, author: ben.id } })
const doc = (...nodes) => stringify({ name: 'Demo', nodes, edges: [] })

// In-memory repository with the same transaction and revision contract as PostgreSQL.
function fixture({ visibility = 'private', yaml = doc(), repository = null } = {}) {
  const people = { [ana.id]: { display_name: 'Ana Ruiz', avatar: 'data:image/webp;base64,AAAA' }, [ben.id]: { display_name: null } }
  const project = { id: 'p', name: 'Demo', revision: 1, yaml, visibility, created_by: ana.id, creator_id: ana.id, creator_email: 'ana@example.invalid', sync_repository: repository, sync_branch: 'main' }
  const members = { [ben.id]: 'editor', [reader.id]: 'reader' }, revisions = [{ revision: 1, yaml }], jobs = []
  const projects = {
    find: async (_id, userId) => ({ ...project, member_role: members[userId] ?? null }),
    public: async () => project, shared: async () => project,
    create: async (_id, name, content) => Object.assign(project, { name, yaml: content, revision: 1 }),
    save: async (_id, expected, name, content) => {
      if (expected !== project.revision) return
      Object.assign(project, { name, yaml: content, revision: expected + 1 })
      return { revision: project.revision }
    },
    settings: async () => { project.sync_repository = 'owner/repo'; return project },
    addSettingsHistory: async () => {}, skipPendingSync: async () => {},
    addRevision: async (_id, revision, content) => { revisions.push({ revision, yaml: content }) },
    revision: async (_id, revision) => revisions.find(r => r.revision === +revision),
    comparison: async () => revisions,
    revisionMentioning: async (_id, node) => [...revisions].reverse().find(r => r.yaml.includes(node)),
    textAuthors: async ids => ids.filter(key => people[key]).map(key => ({ id: key, closed: false, avatar: null, ...people[key] })),
  }
  const service = createProjectService({ projects, transaction: fn => fn(async () => {}), categoryIcons: async () => ({}),
    replaceEmbeddedImages: async content => content, enqueue: async (...args) => { jobs.push(args[3]) } })
  const save = (user, ...nodes) => service.save('p', user, { yaml: typeof nodes[0] === 'string' ? nodes[0] : doc(...nodes), expectedRevision: project.revision })
  const nodes = () => parseYaml(project.yaml).nodes
  const author = node => nodes().find(n => n.id === node).annotation.author
  return { service, project, people, members, revisions, jobs, save, nodes, author }
}

test('a new text belongs to the session user; other people keep it when they move, edit or save', async () => {
  const f = fixture()
  await f.save(ana, text('note', { showAuthor: true }))
  assert.equal(f.nodes().length, 1); assert.equal(f.author('note'), ana.id)
  const edited = text('note', { text: 'Otro', width: 300, height: 120, fontSize: 30, showAuthor: false }, { x: 70, y: 80 })
  const saved = await f.save(ben, edited, text('second'))
  assert.deepEqual(saved.annotation_authors, { note: ana.id, second: ben.id })
  assert.deepEqual(f.nodes()[0], { ...edited, annotation: { ...edited.annotation, author: ana.id } })
  assert.equal(f.author('second'), ben.id)
})

test('claims in the YAML never change the author', async () => {
  const f = fixture()
  await f.save(ana, text('note'))
  await f.save(ben, text('note', { author: ben.id }), text('forged', { author: ana.id }), text('unknown', { author: id(77) }), text('empty', { author: null }), text('odd', { author: 'Ana Ruiz' }))
  assert.equal(f.author('note'), ana.id)
  for (const node of ['forged', 'unknown', 'empty', 'odd']) assert.equal(f.author(node), ben.id, node)
  // A renamed node is a new text, not the original.
  await f.save(ben, text('renamed', { author: ana.id }))
  assert.equal(f.author('renamed'), ben.id)
  await assert.rejects(f.save(ben, text('x', { showAuthor: 'yes' })), { status: 400 })
  await assert.rejects(f.save(ben, text('x', { author: { id: ana.id } })), { status: 400 })
})

test('texts older than authorship stay valid and unsigned', async () => {
  const f = fixture({ yaml: doc(text('old')) })
  await f.save(ben, text('old', { text: 'Editado', author: ben.id, showAuthor: true }))
  assert.equal('author' in f.nodes()[0].annotation, false)
  // Deleting and undoing after a save does not attribute it either.
  await f.save(ben)
  await f.save(ben, text('old'))
  assert.equal('author' in f.nodes()[0].annotation, false)
})

test('undoing a saved deletion and restoring a revision return the original author', async () => {
  const f = fixture()
  await f.save(ana, text('note'))
  await f.save(ben)
  await f.save(ben, text('note', { author: ana.id }))
  assert.equal(f.author('note'), ana.id)
  await f.save(ben, text('later'))
  await f.service.restore('p', ben, { revision: 2, expectedRevision: f.project.revision })
  assert.equal(f.nodes().length, 1); assert.equal(f.author('note'), ana.id)
  await f.save(ben, text('note'))
  assert.equal(f.author('note'), ana.id)
})

test('an imported file is attributed to whoever imports it', async () => {
  const f = fixture()
  await f.service.create(ben, { yaml: doc(text('note', { author: ana.id }), text('plain')) })
  assert.equal(f.author('note'), ben.id); assert.equal(f.author('plain'), ben.id)
})

test('image annotations carry no author and formatting or aliases in hand-written YAML survive', async () => {
  const f = fixture()
  await f.save(ana, picture('image'))
  assert.equal('author' in f.nodes()[0].annotation, false)
  await f.save(ana, '# Mi nota\n' + doc(text('note')))
  assert.match(f.project.yaml, /^# Mi nota\n/)
  // Two nodes sharing one aliased annotation still get independent authors.
  const aliased = YAML.stringify({ name: 'Demo', nodes: [text('note')], edges: [] })
    .replace('annotation:\n', 'annotation: &shared\n').replace('edges: []', '') +
    `  - ${YAML.stringify({ id: 'copy', position: { x: 1, y: 1 }, block }).trim().replace(/\n/g, '\n    ')}\n    annotation: *shared\nedges: []\n`
  validateProject(aliased)
  await f.save(ben, aliased)
  assert.equal(f.author('note'), ana.id); assert.equal(f.author('copy'), ben.id)
})

test('only editors sign and only the project team receives author data', async () => {
  const f = fixture({ visibility: 'public' })
  await f.save(ana, text('note', { showAuthor: true }))
  await assert.rejects(f.save(reader, text('mine')), { status: 403 })
  await assert.rejects(f.save(visitor, text('mine')), { status: 403 })
  for (const user of [ana, ben, reader, admin]) {
    const project = await f.service.open('p', user)
    assert.ok(project.yaml.includes(ana.id))
    assert.deepEqual(Object.keys(project.text_authors[ana.id]).sort(), ['avatar', 'name', 'tag'])
    assert.equal(project.text_authors[ana.id].name, 'Ana Ruiz')
    assert.equal(JSON.stringify(project.text_authors).includes('@'), false)
  }
  const outside = [await f.service.open('p', visitor), await f.service.public('p'), await f.service.shared('a'.repeat(43)),
    await f.service.revision('p', visitor, 2), await f.service.diff('p', visitor, { from: 1, to: 2 }), await f.service.exported('p', ana)]
  for (const value of outside) {
    const content = JSON.stringify(value)
    assert.ok(content.includes('Revisar VCC')); assert.ok(content.includes('showAuthor'))
    assert.equal(content.includes('"author') || content.includes('author:'), false)
    assert.equal(content.includes('text_authors') || content.includes('base64'), false)
  }
})

test('profiles follow the current account and tell unnamed people apart without private data', async () => {
  const f = fixture()
  await f.save(ana, text('note')); await f.save(ben, text('note'), text('second'))
  const read = async () => (await f.service.open('p', reader)).text_authors
  const first = await read()
  assert.equal(first[ben.id].name, null); assert.match(first[ben.id].tag, /^[0-9A-F]{5}$/)
  assert.notEqual(first[ben.id].tag, first[ana.id].tag)
  f.people[ana.id] = { display_name: 'Ana R.', avatar: null }
  assert.deepEqual((await read())[ana.id], { name: 'Ana R.', avatar: null, tag: first[ana.id].tag })
  f.people[ana.id] = { display_name: 'Ana R.', avatar: 'data:image/webp;base64,AAAA', closed: true }
  assert.deepEqual((await read())[ana.id], { name: null, avatar: null, tag: first[ana.id].tag })
  delete f.people[ana.id]
  assert.equal((await read())[ana.id], undefined)
})

test('GitHub receives the text without author IDs', async () => {
  const f = fixture({ repository: 'owner/repo' })
  await f.save(ana, text('note', { showAuthor: true }))
  await f.service.restore('p', ana, { revision: 2, expectedRevision: 2 })
  await f.service.settings('p', ana, { visibility: 'private', sync_repository: 'owner/other', sync_branch: 'main', expectedSettingsVersion: 1 })
  assert.equal(f.jobs.length, 3)
  for (const yaml of f.jobs) { assert.ok(yaml.includes('Revisar VCC')); assert.equal(yaml.includes('author:'), false) }
  assert.equal(withoutTextAuthors('name: author\nnodes: []\n'), 'name: author\nnodes: []\n')
})

test('a stale save conflicts before touching authors', async () => {
  const f = fixture()
  await f.save(ana, text('note'))
  await assert.rejects(f.service.save('p', ben, { yaml: doc(text('note')), expectedRevision: 1 }), { status: 409 })
  assert.equal(f.author('note'), ana.id); assert.equal(f.revisions.length, 2)
})
